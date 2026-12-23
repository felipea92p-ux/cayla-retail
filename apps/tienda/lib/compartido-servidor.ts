import "server-only";
import { unstable_cache } from "next/cache";
import { base } from "./base";
import { PAUSA_TRAS_FALLO_MS, unaALaVez } from "./una-a-la-vez";

// Lo que la tienda lee de la base y es IGUAL para todos los que miran (la campaña, las tiendas de la web, los plazos de ayuda, los
// looks): se guarda unos segundos en la caché de datos y se comparte entre visitas, como el catálogo (`catalogo-servidor.ts`). Cien
// clientes abriendo el Inicio a la vez son una consulta a la base, no cien: la conexión de la tienda tiene pocas, y la base es la misma
// del ERP y de Dynamic. Medido en producción el 2026-10-16 (`pg_stat_statements`): `tienda_looks` tardaba 1,6 s de media porque arma el
// catálogo entero por dentro, y se pedía en CADA Inicio y en CADA ficha (por «Combínalo con»). Lo que es de una persona (su cuenta, sus
// favoritos, su bolsa) nunca pasa por aquí.
//
// Se guarda el JSON crudo de la base y se interpreta afuera (una versión nueva de la tienda nunca recibe una copia armada por otra).
// Un fallo NO se guarda: se lanza adentro y quien llama responde su respaldo (o la caché sigue sirviendo la copia vieja).
//
// Pero «la visita siguiente lo vuelve a intentar» no puede ser CADA visita (2026-11-07, la avalancha del probador: 139 cortes en 25
// minutos): al vencer la copia, cada visita lanzaba su propia relectura; con una lectura cara y la base de 2 núcleos, ~5 a la vez pasaban
// de 5 s, ninguna llenaba la caché y cada visita sumaba otra. Por eso toda lectura compartida pasa por `unaALaVez`: una sola en vuelo por
// proceso y argumentos, y tras un fallo, `PAUSA_TRAS_FALLO_MS` sin volver a pedirla desde ese proceso.

/** Una función `retail.tienda_*` sin datos de nadie, guardada `segundos` y compartida entre visitas. */
export function lecturaCompartida<A extends readonly (string | null)[]>(
  clave: string,
  segundos: number,
  consulta: (...args: A) => Promise<unknown>,
): (...args: A) => Promise<unknown> {
  return unstable_cache(unaALaVez(clave, consulta, { pausaMs: PAUSA_TRAS_FALLO_MS }), [clave], { revalidate: segundos });
}

/** La conexión de la tienda, para las consultas de `lecturaCompartida` (la misma puerta angosta de `base.ts`). */
export const db = () => base();

// ---------------------------------------------------------------- La lectura por huella (cambiar-de-modulo#11, 2026-11-13; ADR-0760, 2026-12-22)
//
// El catálogo, los filtros, el probador, los looks y la ficha son lo más caro que la tienda le pide a la base que comparte con el ERP, y
// `lecturaCompartida` los volvía a pedir cada medio minuto aunque nada hubiera cambiado, también de noche. La tienda pregunta primero la
// HUELLA, que cambia con lo que esas lecturas muestran, y solo si cambió vuelve a pedir la lectura cara.
//
// Son DOS huellas (ADR-0760), preguntadas juntas en un viaje:
//   · la ESTABLE (`retail.tienda_huella_estable()`): todo lo que la tienda muestra y no es un nivel de stock (prendas, fotos, precios,
//     campañas, la Vitrina, los looks; cambia también con el día de Lima). Una venta no la mueve.
//   · la del STOCK (`retail.tienda_huella_stock()`): los niveles que la tienda muestra. Cambia cuando una talla pasa de 3 a 2 o de 1 a 0
//     en una tienda de la web; no cuando pasa de 9 a 8, ni con una venta de algo sin publicar, ni con un movimiento del Taller.
// Cada lectura dice con cuál se guarda: `"estable"` (el catálogo y el probador, que no se rearman con una venta: su stock lo pone
// `tienda_niveles`, ver `lecturaConNiveles`) o `"completa"` (las dos juntas: los niveles, los filtros, los looks y la ficha, que
// dependen del stock por dentro). Antes había una sola huella (`tienda_catalogo_version`) que contaba los movimientos de inventario:
// cualquier venta o traslado de cualquier sede rearmaba todo (medido en producción el 2026-12-22: el catálogo, ~780 veces al día).
//
// Dos copias, una AL LADO de la otra (Next se salta la caché de una `unstable_cache` llamada desde dentro de otra: así fallaba la primera
// versión, medido en local):
//   · las huellas de ahora, las mismas para todas las lecturas y tiendas, cada `segundos` (el medio minuto de siempre: nada se ve más tarde);
//   · la lectura armada, por huella y argumentos. La base la arma JUNTO con su huella, en la misma consulta (la misma foto de la base), y se
//     guarda solo bajo la huella con que se armó: nunca queda guardado algo bajo una huella que no es la suya.
// Si algo cambió entre la pregunta y la lectura, la lectura es más nueva que la huella que se tenía: se sirve, se guarda bajo SU huella y, en
// este proceso, la huella vieja se desvía a la nueva hasta que la copia de la huella se renueve (`desvios`); sin eso, cada visita de ese medio
// minuto volvería a armarla.
//
// La lectura armada vive mientras su huella no cambie. Hasta el 2026-12-22 se rehacía además cada 10 minutos, por lo único que la huella
// no sigue a propósito: «Más vendidos» (el puesto sale de las ventas de 30 días). Ese tope rearmaba todo 6 veces por hora y por tienda,
// también de madrugada, para un ranking que no cambia de minuto a minuto; ahora su copia dura lo que la huella estable, que lleva el día
// de Lima: se rehace al menos una vez al día (Felipe, 2026-12-22). Sin huellas (las funciones todavía no están en la base, o fallan), se
// arma como antes de las huellas: cada `segundos`.

/** Con qué huella se guarda una lectura: la estable sola, o la estable y la del stock juntas. */
type CualHuella = "estable" | "completa";
type Huellas = Record<CualHuella, string>;

/** Lo que devuelve la consulta de una lectura por huella: el dato y las huellas que la base leyó EN LA MISMA CONSULTA (`estable` siempre
 *  que se pidió con huella; `stock`, además, si la lectura se guarda con la completa). */
type ArmadaConHuella = { dato: unknown; estable?: unknown; stock?: unknown };

const esHuella = (x: unknown): x is string => typeof x === "string" && x !== "";
const completa = (estable: string, stock: string) => `${estable}:${stock}`;

/** La huella con que la base armó una lectura, o `null` si no la mandó (se pidió sin ella, o respondió algo raro). */
function huellaDeLaLectura(lectura: ArmadaConHuella, cual: CualHuella): string | null {
  if (!esHuella(lectura.estable)) return null;
  if (cual === "estable") return lectura.estable;
  return esHuella(lectura.stock) ? completa(lectura.estable, lectura.stock) : null;
}

/** La base armó la lectura con otra huella que la pedida (algo cambió entre la pregunta y la lectura): no se guarda bajo la pedida. */
class HuellaCorrida extends Error {
  readonly dato: unknown;
  readonly huella: string | null;
  constructor(dato: unknown, huella: string | null) {
    super("la huella cambió mientras se armaba la lectura");
    this.name = "HuellaCorrida";
    this.dato = dato;
    this.huella = huella;
  }
}

/** Las huellas de ahora, o `null` si la base no las da (las funciones no existen, fallan o responden algo raro). Una sola pregunta en vuelo. */
const huellasDeLaBase = unaALaVez(
  "tienda-huellas-v2",
  async (): Promise<Huellas | null> => {
    const [fila] = await base()`select retail.tienda_huella_estable() as estable, retail.tienda_huella_stock() as stock`;
    return esHuella(fila?.estable) && esHuella(fila?.stock) ? { estable: fila.estable, completa: completa(fila.estable, fila.stock) } : null;
  },
  { pausaMs: PAUSA_TRAS_FALLO_MS },
);

// Sin huellas la tienda funciona como antes de tenerlas, así que el fallo se anota UNA vez cada 10 minutos por proceso: mientras las
// funciones no estén en producción, una línea cada medio minuto taparía el resto del registro. Solo el evento y lo que dijo la base.
const AVISO_SIN_HUELLA_CADA_MS = 600_000;
let ultimoAvisoSinHuella = -Infinity;
async function huellasAhora(): Promise<Huellas | null> {
  try {
    return await huellasDeLaBase();
  } catch (error) {
    const ahora = Date.now();
    if (ahora - ultimoAvisoSinHuella >= AVISO_SIN_HUELLA_CADA_MS) {
      ultimoAvisoSinHuella = ahora;
      console.error(JSON.stringify({ evento: "tienda_huella_fallo", mensaje: error instanceof Error ? error.message : String(error) }));
    }
    return null;
  }
}

/** La copia de las huellas, una por cada `segundos` que se use (hoy todas las lecturas usan el mismo medio minuto: una sola). */
const huellasCompartidas = new Map<number, () => Promise<Huellas | null>>();
function huellasGuardadas(segundos: number): Promise<Huellas | null> {
  let copia = huellasCompartidas.get(segundos);
  if (!copia) {
    copia = unstable_cache(huellasAhora, ["tienda-huellas-v2", String(segundos)], { revalidate: segundos });
    huellasCompartidas.set(segundos, copia);
  }
  return copia();
}

/** Las dos formas de pedir una lectura: con las huellas de ahora ya leídas (`conHuellas`: la copia no vence sola) o, sin huellas, cada
 *  `segundos` (`sinHuella`). */
type PorHuella<A extends readonly (string | null)[]> = {
  conHuellas: (pedidas: Huellas, ...args: A) => Promise<unknown>;
  sinHuella: (...args: A) => Promise<unknown>;
};

function armarPorHuella<A extends readonly (string | null)[]>(
  clave: string,
  segundos: number,
  cual: CualHuella,
  consulta: (conHuella: boolean, ...args: A) => Promise<ArmadaConHuella>,
): PorHuella<A> {
  // Una sola lectura cara en vuelo por proceso y argumentos (la pidan con la huella vieja o con la nueva), y la pausa tras un fallo.
  const armar = unaALaVez(`${clave}:armar`, (conHuella: boolean, ...args: A) => consulta(conHuella, ...args), { pausaMs: PAUSA_TRAS_FALLO_MS });
  const sinHuella = unstable_cache(async (...args: A) => (await armar(false, ...args)).dato, [`${clave}:sin-huella`], { revalidate: segundos });
  // Lo que se armó con otra huella, para guardarlo bajo la suya sin volver a la base (se consume al instante), y la huella vieja → la nueva.
  const recienArmadas = new Map<string, unknown>();
  const desvios = new Map<string, { huella: string; hasta: number }>();
  const armada = unstable_cache(
    async (huella: string, ...args: A): Promise<unknown> => {
      const llave = JSON.stringify([huella, ...args]);
      if (recienArmadas.has(llave)) return recienArmadas.get(llave);
      const lectura = await armar(true, ...args);
      const suya = huellaDeLaLectura(lectura, cual);
      if (suya !== huella) throw new HuellaCorrida(lectura.dato, suya);
      return lectura.dato;
    },
    [`${clave}:armada`],
    { revalidate: false },
  );
  const conHuellas = async (pedidas: Huellas, ...args: A): Promise<unknown> => {
    const pedida = pedidas[cual];
    const ahora = Date.now();
    const llaveDesvio = JSON.stringify([pedida, ...args]);
    const desvio = desvios.get(llaveDesvio);
    if (desvio && desvio.hasta <= ahora) desvios.delete(llaveDesvio);
    const huella = desvio && desvio.hasta > ahora ? desvio.huella : pedida;
    try {
      return await armada(huella, ...args);
    } catch (error) {
      if (!(error instanceof HuellaCorrida) || error.huella === null) throw error;
      const llave = JSON.stringify([error.huella, ...args]);
      recienArmadas.set(llave, error.dato);
      try {
        await armada(error.huella, ...args);
      } finally {
        recienArmadas.delete(llave);
      }
      desvios.set(llaveDesvio, { huella: error.huella, hasta: ahora + segundos * 1000 });
      return error.dato;
    }
  };
  return { conHuellas, sinHuella };
}

/** Una lectura cara `retail.tienda_*` sin datos de nadie, compartida entre visitas, que se vuelve a pedir a la base solo si cambió su
 *  huella (`cual`, revisada cada `segundos`). `consulta(conHuella, ...args)` pide el dato y, con `conHuella`, también las huellas EN LA
 *  MISMA CONSULTA: `select retail.tienda_x($1) as dato, retail.tienda_huella_estable() as estable` y, si se guarda con la completa,
 *  además `retail.tienda_huella_stock() as stock`. */
export function lecturaPorHuella<A extends readonly (string | null)[]>(
  clave: string,
  segundos: number,
  cual: CualHuella,
  consulta: (conHuella: boolean, ...args: A) => Promise<ArmadaConHuella>,
): (...args: A) => Promise<unknown> {
  const lectura = armarPorHuella(clave, segundos, cual, consulta);
  return async (...args: A): Promise<unknown> => {
    const pedidas = await huellasGuardadas(segundos);
    return pedidas === null ? lectura.sinHuella(...args) : lectura.conHuellas(pedidas, ...args);
  };
}

/** Los niveles de stock de lo publicado (`retail.tienda_niveles(sede)`, ADR-0760), por tienda. Una sola copia para el catálogo y para el
 *  probador de esa tienda (una por cada `segundos` que se use: hoy, el mismo medio minuto); se vuelve a pedir cuando cambia un nivel (o lo
 *  estable). */
const nivelesGuardados = new Map<number, PorHuella<[string | null]>>();
function nivelesPorHuella(segundos: number): PorHuella<[string | null]> {
  let copia = nivelesGuardados.get(segundos);
  if (!copia) {
    copia = armarPorHuella("tienda-niveles-v1", segundos, "completa", async (conHuella, sedeId: string | null) => {
      const [fila] = conHuella
        ? await base()`select retail.tienda_niveles(${sedeId}::uuid) as dato, retail.tienda_huella_estable() as estable, retail.tienda_huella_stock() as stock`
        : await base()`select retail.tienda_niveles(${sedeId}::uuid) as dato`;
      return { dato: fila?.dato ?? null, estable: fila?.estable, stock: fila?.stock };
    });
    nivelesGuardados.set(segundos, copia);
  }
  return copia;
}

/**
 * Una lectura pesada de una tienda (el catálogo, el probador) cuyo stock se pone al día aparte: la pesada se guarda bajo la huella ESTABLE
 * (una venta no la rearma) y `poner(pesada, niveles)` le pone los niveles de ahora, que se guardan bajo las dos huellas y son baratos de
 * volver a pedir. Lo que sale es lo mismo que la base armaría entera en ese momento.
 *
 * Sin huellas (las funciones todavía no están en la base, o fallan) no hay con qué saber si los niveles guardados siguen valiendo: se
 * sirve la lectura pesada tal como la arma la base, cada `segundos`, con el stock que ella trae. Si los niveles fallan, la lectura falla
 * (quien la llama responde su respaldo y se reintenta): nunca se muestra el stock de cuando se armó la copia pesada.
 */
export function lecturaConNiveles(
  clave: string,
  segundos: number,
  consulta: (conHuella: boolean, sedeId: string | null) => Promise<ArmadaConHuella>,
  poner: (pesada: unknown, niveles: unknown) => unknown,
): (sedeId: string | null) => Promise<unknown> {
  const pesada = armarPorHuella(clave, segundos, "estable", consulta);
  const niveles = nivelesPorHuella(segundos);
  return async (sedeId: string | null): Promise<unknown> => {
    // Las huellas se leen UNA vez para las dos partes: la pesada y sus niveles se piden con la misma foto de «qué hay ahora».
    const pedidas = await huellasGuardadas(segundos);
    if (pedidas === null) return pesada.sinHuella(sedeId);
    const [dato, losNiveles] = await Promise.all([pesada.conHuellas(pedidas, sedeId), niveles.conHuellas(pedidas, sedeId)]);
    return poner(dato, losNiveles);
  };
}
