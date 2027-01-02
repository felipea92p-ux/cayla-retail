import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Candado de «los sondeos no insisten» (2026-12-30). El día que la base de producción dejó de responder, los sondeos del navegador
// siguieron preguntando al ritmo de siempre, sin tiempo de espera y sin mirar si la pregunta anterior había vuelto: quedaron colgados
// entre 20 y 90 s contra una base que ya no daba abasto. Las reglas viven en `pulso-de-pestana-reglas.ts` (`esperaDeRespaldo`), en el
// motor del pulso y en `sondeo-suelto.ts`, cada uno con sus pruebas. Los ganchos y componentes que los usan no se prueban con Vitest
// (importan el cliente de Supabase): este candado lee los fuentes y falla si una pieza vuelve a preguntar sin corte, vuelve a un
// `setInterval` propio, o se suscribe al pulso sin decirle cómo le fue con su pregunta.

const APP = join(__dirname, "..");
/** El código de un archivo, sin comentarios (un ejemplo en un comentario no cuenta como código). */
const fuente = (ruta: string) =>
  readFileSync(join(APP, ruta), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const veces = (texto: string, patron: RegExp) => [...texto.matchAll(new RegExp(patron.source, "g"))].length;
const archivos = (dir: string): string[] =>
  readdirSync(join(APP, dir)).flatMap((n) => {
    const ruta = `${dir}/${n}`;
    if (statSync(join(APP, ruta)).isDirectory()) return archivos(ruta);
    return /\.tsx?$/.test(n) && !n.includes(".test.") ? [ruta] : [];
  });

/**
 * Los ganchos que SOLO sondean: todo lo que le piden a la base es un pedido de sondeo, y cada uno lleva su corte. `pedidos` son las
 * veces que el archivo le pide algo a la base (`.rpc(`, `.from(`, `fetch(`): si alguien agrega uno, este número deja de calzar y
 * tiene que venir a declarar aquí con qué corte sale.
 */
const SOLO_SONDEAN: { archivo: string; pedidos: number; cadaUno: RegExp[] }[] = [
  {
    archivo: "lib/useStockEnVivo.ts",
    pedidos: 2,
    cadaUno: [
      // La huella, cortada a su tiempo de espera.
      /\.rpc\("fn_stock_huella",[^;]*\)\.abortSignal\(corteDeSondeo\(\)\)/,
      // Las filas: con corte y sin el reintento de supabase-js cuando las pide el sondeo.
      /deSondeo \? pagina\.abortSignal\(corteDeSondeo\(\)\)\.retry\(false\) : pagina/,
    ],
  },
  {
    archivo: "lib/usePreciosEnVivo.ts",
    pedidos: 3,
    cadaUno: [
      /\.from\("variantes"\)[^;]*\.abortSignal\(corteDeSondeo\(\)\)\.retry\(false\)/,
      /\.rpc\("fn_catalogo_version"\)\.abortSignal\(corteDeSondeo\(\)\)/,
      /\.rpc\("campanas_firma",[^;]*\)\.abortSignal\(corteDeSondeo\(\)\)/,
    ],
  },
  { archivo: "lib/useCajaEnVivo.ts", pedidos: 1, cadaUno: [/\.rpc\("fn_sello_caja",[^;]*\)\.abortSignal\(corteDeSondeo\(\)\)/] },
  // El marco (montado en todas las pantallas): su respaldo sin pulso. La lista de campañas, solo si la base no tiene la firma, con un
  // cliente que corta cada página.
  {
    archivo: "components/PreciosEnVivo.tsx",
    pedidos: 2,
    cadaUno: [
      /\.rpc\("fn_catalogo_version"\)\.abortSignal\(corteDeSondeo\(\)\)/,
      /\.rpc\("campanas_firma",[^;]*\)\.abortSignal\(corteDeSondeo\(\)\)/,
      /campanasDeLaLista\(conCorteEnCadaRpc\(supabase\), ubicacionId\)/,
      /pulso\.anotar\(!esFalloDeLaBase\(resVersion\) && !esFalloDeLaBase\(resFirma\) && \(!sinFirma \|\| lista !== null\)\)/,
    ],
  },
  { archivo: "lib/useDeTurno.ts", pedidos: 1, cadaUno: [/\.rpc\("fn_asesoras_de_turno",[^;]*\)\.abortSignal\(corteDeSondeo\(\)\)/] },
  // La lista de tickets la pide `listarTicketsCompartidos` (otro archivo): aquí se mira que salga con su señal y su tope.
  { archivo: "lib/useTicketsDelPiso.ts", pedidos: 0, cadaUno: [/listarTicketsCompartidos\(createClient\(\), ubicacionId, control\.signal\)/, /control\.abort\(\);\s*\}, MS_TOPE_DE_UN_SONDEO\)/] },
  { archivo: "lib/useOfertasAlDia.ts", pedidos: 0, cadaUno: [/leerCampanas\(ubicacionId\), leerOfertas\(ubicacionId\)/] },
];

/** El pedido de sondeo de cada componente que además hace otras cosas: se mira ese pedido, no el archivo entero. */
const SONDEO_DE_CADA_COMPONENTE: { archivo: string; pedido: RegExp }[] = [
  { archivo: "components/barrido-piso/BarridoPiso.tsx", pedido: /\.rpc\(RPC_ESTADO_BARRIDO as never,[^;]*\.abortSignal\(corteDeSondeo\(\)\)/ },
  { archivo: "components/observatorio/Observatorio.tsx", pedido: /fetch\("\/api\/observatorio", \{[^;]*signal: corteDeSondeo\(\)[^;]*\}\)/ },
  { archivo: "components/RecordatorioCierreCaja.tsx", pedido: /fetch\(`\/api\/caja\/recordatorio[^;]*signal: corteDeSondeo\(\)[^;]*\)/ },
];

describe("todo pedido de sondeo lleva su tiempo de espera", () => {
  it.each(SOLO_SONDEAN)("$archivo: cada pedido a la base sale con su corte", ({ archivo, pedidos, cadaUno }) => {
    const codigo = fuente(archivo);
    for (const patron of cadaUno) expect(codigo, `falta ${patron}`).toMatch(patron);
    const hoy = veces(codigo, /\.rpc\(|\.from\(|\bfetch\(/);
    expect(hoy, `${archivo} le pide ${hoy} cosas a la base y aquí hay ${pedidos} declaradas: la nueva sale con \`corteDeSondeo()\` y se declara en SOLO_SONDEAN`).toBe(pedidos);
  });

  it("las listas compartidas que lee Vender salen con un cliente que corta cada página", () => {
    const codigo = fuente("lib/usePreciosEnVivo.ts");
    // Cada `createClient()` del archivo, o pide algo con su corte (arriba), o va envuelto para las listas compartidas.
    expect(veces(codigo, /conCorteEnCadaRpc\(createClient\(\)\)/)).toBe(3);
    expect(veces(codigo, /createClient\(\)/)).toBe(3 + 3);
    for (const lectura of ["leerCampanasVigentes", "leerPreciosPropiosDeSede"]) expect(codigo).toMatch(new RegExp(`${lectura}\\(conCorteEnCadaRpc\\(createClient\\(\\)\\), ubicacionId\\)`));
  });

  it.each(SONDEO_DE_CADA_COMPONENTE)("$archivo: su sondeo sale con corte", ({ archivo, pedido }) => {
    expect(fuente(archivo)).toMatch(pedido);
  });

  it("tomar un trabajo de impresión NO lleva corte: cortar la espera en el navegador no cancela la toma en la base", () => {
    // `tomar_impresion` y `tomar_etiquetas` dejan el trabajo «tomado»: si el navegador deja de esperar, nadie lo imprime, vuelve a la
    // cola a los 2 minutos y a los 5 intentos se deja (`20261116204000_cola_de_impresion.sql`). Se espacian, no se cortan.
    for (const [archivo, funcion] of [
      ["components/impresion/EstacionActiva.tsx", "tomar_impresion"],
      ["components/impresion/EstacionDeEtiquetasActiva.tsx", "tomar_etiquetas"],
    ]) {
      const codigo = fuente(archivo);
      expect(codigo).toMatch(new RegExp(`\\.rpc\\("${funcion}" as never`));
      expect(codigo, `${archivo} no debe cortar ${funcion}`).not.toMatch(/corteDeSondeo|abortSignal/);
    }
  });

  it("CONTROL: el candado ve un pedido sin corte y no se confunde con un comentario", () => {
    const sinCorte = `const { data } = await createClient().rpc("fn_stock_huella", { p_ubicacion_id: ubicacionId });`;
    expect(sinCorte).not.toMatch(SOLO_SONDEAN[0].cadaUno[0]);
    const enComentario = `// antes: createClient().rpc("fn_x")\nconst a = 1; /* fetch("/api") */`;
    const limpio = enComentario.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
    expect(veces(limpio, /\.rpc\(|\.from\(|\bfetch\(/)).toBe(0);
    // …y no borra una dirección que lleva «//» dentro de un texto.
    expect(fuente("lib/sondear-la-base.ts")).toContain("/auth/v1/health");
  });
});

describe("ningún sondeo vuelve a un reloj propio que insiste", () => {
  it("el stock y el barrido preguntan con el sondeo suelto, no con un `setInterval`", () => {
    for (const archivo of ["lib/useStockEnVivo.ts", "components/barrido-piso/BarridoPiso.tsx"]) {
      const codigo = fuente(archivo);
      expect(codigo, archivo).toMatch(/sondeoSuelto\(\{/);
      expect(codigo, `${archivo} volvió a un setInterval`).not.toMatch(/setInterval\(/);
    }
  });

  it("el Observatorio lee con el sondeo suelto (su `setInterval` es el de «Repetir el día», que no va a la base)", () => {
    const codigo = fuente("components/observatorio/Observatorio.tsx");
    expect(codigo).toMatch(/sondeoSuelto\(\{ cadaMs: 30_000, vuelta: leer, puede, alArrancar: false \}\)/);
    expect(veces(codigo, /setInterval\(/)).toBe(1);
  });

  it("el recordatorio de cierre no le pide nada al servidor con la pestaña oculta, y su reloj no lanza una lectura si la anterior no volvió", () => {
    const codigo = fuente("components/RecordatorioCierreCaja.tsx");
    expect(codigo).toMatch(/if \(document\.visibilityState !== "visible"\) return;\s*if \(deSondeo && enCamino\.current > 0\) return;/);
    expect(codigo).toMatch(/setInterval\(\(\) => pedir\(false, true\), activo \? SONDEO_ACTIVO_MS : SONDEO_QUIETO_MS\)/);
  });

  it("los tickets del piso no cortan la pregunta anterior para lanzar otra: el sondeo espera a que vuelva", () => {
    const codigo = fuente("lib/useTicketsDelPiso.ts");
    expect(veces(codigo, /if \(!deLaCaja && enCurso\.current\) return;/)).toBe(2);
    expect(codigo).toMatch(/if \(lista === null\) return void preguntar\(false\);/);
    // …y lo que anota es cómo le fue al sondeo (cortado por tiempo o con error = falló), no a lo que pidió la caja con un toque.
    expect(codigo).toMatch(/if \(!deLaCaja\) delPulso\.current\?\.anotar\(r\.error === null && !tope\.vencio\);/);
  });
});

/**
 * Quien se suscribe al pulso y además le pregunta algo a la base por su cuenta, le dice al pulso cómo le fue (`anotar`): así la que
 * falla se espacia aunque el pulso ande bien. Las que no lo hacen están aquí, cada una con su porqué.
 */
const SIN_ANOTAR: Record<string, string> = {
  "lib/pulso-de-pestana-navegador.ts": "es quien arma el pulso, no una pieza",
  "lib/useCajaEnVivo.ts": "tiene su propio retroceso desde antes (salta vueltas: 2, 4, 8… hasta 12), el molde de esta regla",
};

describe("la pieza a la que le falla su propia pregunta se lo dice al pulso", () => {
  const suscritas = ["lib", "components"].flatMap(archivos).filter((a) => /suscribirAlPulso\(/.test(fuente(a)));

  it("toda pieza suscrita anota cómo le fue, o está declarada con su porqué", () => {
    expect(suscritas.length).toBeGreaterThanOrEqual(9);
    // El turno anota desde `turno-compartido.ts` (su reloj es la suscripción que arma `useDeTurno`).
    const anota = (archivo: string) => /\.anotar\(/.test(fuente(archivo)) || (archivo === "lib/useDeTurno.ts" && /sede\.reloj\?\.anotar\?\.\(filas !== null\)/.test(fuente("lib/turno-compartido.ts")));
    const sinDecir = suscritas.filter((a) => !anota(a) && !(a in SIN_ANOTAR));
    expect(sinDecir, `Se suscriben al pulso y no le dicen cómo les fue: ${sinDecir.join(", ")}. Llama a \`anotar(bien)\` después de tu pregunta, o declara aquí por qué no.`).toEqual([]);
  });

  it("la lista de excepciones no miente: cada una sigue suscrita y sigue sin anotar", () => {
    for (const archivo of Object.keys(SIN_ANOTAR)) {
      expect(suscritas, `${archivo} ya no se suscribe al pulso: sácalo de SIN_ANOTAR`).toContain(archivo);
      expect(fuente(archivo), `${archivo} ya anota: sácalo de SIN_ANOTAR`).not.toMatch(/\.anotar\(/);
    }
  });

  it("las dos estaciones de impresión anotan si la cola respondió: se espacian ante fallas, no se pausan", () => {
    for (const archivo of ["components/impresion/EstacionActiva.tsx", "components/impresion/EstacionDeEtiquetasActiva.tsx"]) {
      const codigo = fuente(archivo);
      expect(codigo, archivo).toMatch(/if \(error\) \{\s*colaCaida\.current = true;\s*setSinCola\(true\);\s*delPulso\.current\?\.anotar\(false\);\s*return;/);
      expect(codigo, archivo).toMatch(/colaCaida\.current = false;\s*setSinCola\(false\);\s*delPulso\.current\?\.anotar\(true\);/);
    }
    // La de la caja late siempre con la pestaña atrás; la de etiquetas, cuando el ayudante puede imprimir sin que la miren.
    expect(fuente("components/impresion/EstacionActiva.tsx")).toMatch(/segundoViaje: true, oculta: true \}/);
    expect(fuente("components/impresion/EstacionDeEtiquetasActiva.tsx")).toMatch(/segundoViaje: true, oculta: porAyudante \}/);
  });
});
