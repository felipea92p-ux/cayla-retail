/* ====================================================================
   consultas-por-peticion · cuántas consultas le hace a la base cada petición del servidor, y cuáles (ADR-0767)

   EL PROBLEMA. Cada pantalla del ERP le hace decenas de consultas a una base de 2 núcleos (medido el 2026-12-22: Inicio ~42, Caja ~38,
   Vender ~35) y nada lo contaba: el número salió de leer el código a mano. Sin contarlas, una pantalla pasa de 30 a 40 y nadie lo ve.

   QUÉ HACE. `crearMedicion()` devuelve un `fetch` para el cliente de Supabase del servidor (`lib/supabase/server.ts`). Por cada petición
   a PostgREST anota su NOMBRE (la tabla o la función), cuántas van, cuántas hubo en vuelo a la vez y cuánto duró el tramo. Con eso se
   arma una línea: en desarrollo, una por petición («cajas ×5» se ve al instante); en producción, solo si la petición pasa de un umbral.

   QUÉ NO LLEVA (ADR-0424). Solo nombres de tabla o de función, cuentas y milisegundos. Nunca los argumentos, los filtros, un id, un
   DNI ni una búsqueda: de la dirección se toma el tramo que nombra la tabla y se descarta todo lo que va detrás del «?».

   QUÉ NO CAMBIA. La consulta sale igual: mismo `fetch`, mismos argumentos, la misma promesa de vuelta. No se espera nada nuevo ni se
   lee el cuerpo de ninguna respuesta. Si contar falla, la consulta sigue.

   Lógica pura: no importa Next. Lo de Next (a qué petición pertenece cada consulta y cuándo se escribe la línea) vive en
   `consultas-por-peticion-servidor.ts`.
   ==================================================================== */

/** El nombre de la línea en el registro del servidor: `vercel logs --query consultas_por_peticion`. */
export const EVENTO_CONSULTAS = "consultas_por_peticion";

/** En producción, una petición deja su línea cuando llega a esta cantidad de consultas (se cambia con `CONSULTAS_AVISO_DESDE`). Es la
 *  misma vara del informe del 2026-12-22: «30 o más peticiones del servidor en el mismo segundo». */
export const AVISO_DESDE_EN_PRODUCCION = 30;

const TRAMO_DE_LA_BASE = "/rest/v1/";
const NOMBRE_LIMPIO = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * El nombre con que se cuenta una petición a PostgREST, o `null` si la dirección no es de la base (Auth, Storage): esas ni se cuentan
 * ni se tocan.
 *   `…/rest/v1/cajas?select=…&id=eq.…`  →  `cajas`          (leer una tabla)
 *   `…/rest/v1/rpc/fn_mi_sesion`         →  `fn_mi_sesion`   (una función, con el verbo que sea)
 *   `PATCH …/rest/v1/cajas?id=eq.…`      →  `PATCH cajas`    (escribir en una tabla)
 * Un tramo que no parece un nombre (algo raro en la dirección) se cuenta como `?`: nunca se copia texto libre a la línea.
 */
export function nombreDeLaConsulta(url: string, metodo: string): string | null {
  const inicio = url.indexOf(TRAMO_DE_LA_BASE);
  if (inicio === -1) return null;
  const desde = inicio + TRAMO_DE_LA_BASE.length;
  const corte = url.indexOf("?", desde);
  const camino = corte === -1 ? url.slice(desde) : url.slice(desde, corte);
  if (camino.startsWith("rpc/")) {
    const funcion = camino.slice(4);
    return NOMBRE_LIMPIO.test(funcion) ? funcion : "?";
  }
  const tabla = NOMBRE_LIMPIO.test(camino) ? camino : "?";
  return metodo === "GET" ? tabla : `${metodo} ${tabla}`;
}

/** Lo contado de una petición. */
export type FotoDeConsultas = {
  /** Las consultas que viajaron a la base. */
  total: number;
  /** Cuántas veces viajó cada una, por nombre, de la que más a la que menos. */
  porNombre: Record<string, number>;
  /**
   * Lecturas IDÉNTICAS a otra de la misma petición (misma dirección, mismos encabezados) que no viajaron: mientras arma una pantalla,
   * Next responde la segunda con lo que trajo la primera (`next/dist/server/lib/dedupe-fetch.js`). No le cuestan nada a la base, pero
   * dicen que el código pidió dos veces lo mismo. En una ruta `/api` o en una acción Next no las junta: ahí viajan y se cuentan.
   */
  identicas: number;
  /** El máximo de consultas en vuelo en el mismo instante. */
  aLaVez: number;
  /** Milisegundos desde que salió la primera hasta que volvió la última. `null` sin consultas o con alguna todavía en vuelo. */
  ms: number | null;
};

export type OpcionesDeMedicion = {
  /** El `fetch` de verdad. Sin él, el global en el momento de CADA consulta, igual que hace supabase-js: Next lo cambia por el suyo al
   *  arrancar, y guardarlo antes de tiempo se saltaría su caché. */
  fetch?: typeof fetch;
  /** El reloj, en milisegundos. En el servidor, `performance.now()`; en la prueba, uno que se mueve a mano. */
  reloj?: () => number;
  /** ¿Next está juntando ahora las lecturas idénticas? Solo mientras arma una pantalla. Sin esto, todas cuentan. */
  juntaIdenticas?: () => boolean;
  /** Se llama después de anotar cada consulta que viaja, con el total hasta ahí. Lo usa el servidor para programar la línea. */
  alContar?: (total: number) => void;
};

export type Medicion = {
  /** El `fetch` que se le da al cliente de Supabase. */
  fetch: typeof fetch;
  /** Lo contado hasta ahora. */
  foto(): FotoDeConsultas;
};

function direccionDe(entrada: RequestInfo | URL): string {
  if (typeof entrada === "string") return entrada;
  return entrada instanceof URL ? entrada.href : entrada.url;
}

function metodoDe(entrada: RequestInfo | URL, init: RequestInit | undefined): string {
  const deLaEntrada = typeof entrada === "object" && "method" in entrada ? entrada.method : undefined;
  return (init?.method ?? deLaEntrada ?? "GET").toUpperCase();
}

/** Una medición nueva: una por petición del servidor. */
export function crearMedicion(opciones: OpcionesDeMedicion = {}): Medicion {
  const reloj = opciones.reloj ?? (() => performance.now());
  const porNombre = new Map<string, number>();
  const leidas = new Set<string>();
  let total = 0;
  let identicas = 0;
  let enVuelo = 0;
  let aLaVez = 0;
  let salioLaPrimera: number | null = null;
  let volvioLaUltima = 0;

  /**
   * Anota una consulta que está por salir. Devuelve qué hacer cuando vuelva, o `null` si no hay nada que anotar: la dirección no es de
   * la base, o es una lectura idéntica a otra que Next va a responder sin viajar.
   */
  function anotar(entrada: RequestInfo | URL, init: RequestInit | undefined): (() => void) | null {
    const url = direccionDe(entrada);
    const metodo = metodoDe(entrada, init);
    const nombre = nombreDeLaConsulta(url, metodo);
    if (nombre === null) return null;

    // Next solo junta lecturas (GET y HEAD) sin señal propia, y las distingue por dirección y encabezados: la misma regla aquí.
    if ((metodo === "GET" || metodo === "HEAD") && !init?.signal) {
      const clave = `${metodo} ${url}\n${JSON.stringify([...new Headers(init?.headers)])}`;
      if (leidas.has(clave)) {
        if (opciones.juntaIdenticas?.()) {
          identicas += 1;
          return null;
        }
      } else {
        leidas.add(clave);
      }
    }

    total += 1;
    porNombre.set(nombre, (porNombre.get(nombre) ?? 0) + 1);
    enVuelo += 1;
    if (enVuelo > aLaVez) aLaVez = enVuelo;
    if (salioLaPrimera === null) salioLaPrimera = reloj();
    let volvio = false;
    return () => {
      if (volvio) return;
      volvio = true;
      enVuelo -= 1;
      volvioLaUltima = reloj();
    };
  }

  const fetchContado: typeof fetch = (entrada, init) => {
    let alVolver: (() => void) | null = null;
    try {
      alVolver = anotar(entrada, init);
      if (alVolver) opciones.alContar?.(total);
    } catch {
      // Contar nunca rompe una consulta: si algo falla al anotarla, sale igual y solo se pierde de la cuenta.
    }
    let respuesta: Promise<Response>;
    try {
      respuesta = (opciones.fetch ?? globalThis.fetch)(entrada, init);
    } catch (error) {
      alVolver?.();
      throw error;
    }
    // La misma promesa de vuelta. El `then` solo mira cuándo llegó (con respuesta o con error): no lee el cuerpo ni la cambia.
    if (alVolver) Promise.resolve(respuesta).then(alVolver, alVolver);
    return respuesta;
  };

  return {
    fetch: fetchContado,
    foto() {
      // De la que más a la que menos; a igual cuenta, por nombre (orden fijo: no depende del idioma de la máquina).
      const ordenado = [...porNombre].sort(([a, n], [b, m]) => m - n || (a < b ? -1 : a > b ? 1 : 0));
      return {
        total,
        porNombre: Object.fromEntries(ordenado),
        identicas,
        aLaVez,
        ms: salioLaPrimera === null || enVuelo > 0 ? null : Math.round(volvioLaUltima - salioLaPrimera),
      };
    },
  };
}

// Los tramos fijos de `app/` son solo letras minúsculas y guiones (el más largo tiene 22): un uuid, un número o un nombre de archivo
// siempre traen otra cosa.
const TRAMO_DE_RUTA = /^[a-z][a-z-]{0,39}$/;

/**
 * La pantalla que se pidió, sin nada que pueda ser un dato: sin lo que va detrás del «?» (ahí viajan las búsquedas) y con cada tramo
 * que no es un nombre de ruta cambiado por `[id]` (un uuid, un número, un texto codificado). Lista blanca, como la limpieza de ADR-0424:
 * lo que no se reconoce no sale. `?` si no se supo qué pantalla era.
 */
export function rutaSinDatos(ruta: string | null | undefined): string {
  if (!ruta || !ruta.startsWith("/")) return "?";
  const corte = ruta.search(/[?#]/);
  const camino = corte === -1 ? ruta : ruta.slice(0, corte);
  const tramos = camino.split("/").filter(Boolean);
  return `/${tramos.map((t) => (TRAMO_DE_RUTA.test(t) ? t : "[id]")).join("/")}`;
}

/**
 * La línea de desarrollo: la pantalla, cuántas consultas viajaron y cuáles se repitieron.
 *   `consultas /caja: 38 a la base (14 a la vez, 412 ms); repetidas: cajas ×5, fn_nombres_personas ×5; idénticas que no viajaron: 3`
 */
export function lineaDeDesarrollo(ruta: string | null | undefined, foto: FotoDeConsultas): string {
  const detalle = [`${foto.aLaVez} a la vez`, ...(foto.ms === null ? [] : [`${foto.ms} ms`])].join(", ");
  const repetidas = Object.entries(foto.porNombre)
    .filter(([, veces]) => veces > 1)
    .map(([nombre, veces]) => `${nombre} ×${veces}`);
  const partes = [`consultas ${rutaSinDatos(ruta)}: ${foto.total} a la base (${detalle})`];
  if (repetidas.length > 0) partes.push(`repetidas: ${repetidas.join(", ")}`);
  if (foto.identicas > 0) partes.push(`idénticas que no viajaron: ${foto.identicas}`);
  return partes.join("; ");
}

/** La línea del registro de producción. Solo nombres y números (su prueba exige que no se cuele otra cosa). */
export type LineaDeConsultas = {
  evento: typeof EVENTO_CONSULTAS;
  ruta: string;
  total: number;
  identicas: number;
  a_la_vez: number;
  ms: number | null;
  consultas: Record<string, number>;
};

export function lineaDeRegistro(ruta: string | null | undefined, foto: FotoDeConsultas): LineaDeConsultas {
  return {
    evento: EVENTO_CONSULTAS,
    ruta: rutaSinDatos(ruta),
    total: foto.total,
    identicas: foto.identicas,
    a_la_vez: foto.aLaVez,
    ms: foto.ms,
    consultas: { ...foto.porNombre },
  };
}

/** Lo que el servidor lee del entorno. */
export type EntornoDeConsultas = {
  /** `process.env.NODE_ENV`. */
  entorno?: string;
  /** `CONSULTAS_AVISO_DESDE`: desde cuántas consultas una petición deja su línea. `0` apaga la cuenta. */
  avisoDesde?: string;
};

function enteroNoNegativo(texto: string | undefined): number | null {
  if (texto === undefined || !/^\d+$/.test(texto.trim())) return null;
  return Number(texto.trim());
}

/**
 * Cómo se cuenta en este entorno. En desarrollo, una línea por petición que consulte algo, escrita para leerse; en producción, una
 * línea de registro solo desde `AVISO_DESDE_EN_PRODUCCION` consultas. `CONSULTAS_AVISO_DESDE` cambia el umbral en los dos (un valor
 * que no es un entero se ignora); en `0` no se cuenta nada y el cliente de Supabase queda como si esto no existiera.
 */
export function opcionesDelEntorno(e: EntornoDeConsultas): { avisoDesde: number; formato: "desarrollo" | "registro" } {
  const desarrollo = e.entorno === "development";
  return {
    avisoDesde: enteroNoNegativo(e.avisoDesde) ?? (desarrollo ? 1 : AVISO_DESDE_EN_PRODUCCION),
    formato: desarrollo ? "desarrollo" : "registro",
  };
}
