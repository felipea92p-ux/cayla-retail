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
//   · la respuesta a «¿qué huellas hay ahora?», la misma para todas las lecturas y tiendas, cada `segundos` (el medio minuto de siempre).
//     Lleva el instante en que se preguntó (`leidas`), que es el nombre de ESA copia. Una copia vencida Next la sirve igual mientras la
//     rehace por detrás, tenga la edad que tenga: la primera visita de la mañana veía lo de anoche. Aquí se espera esa misma pregunta (una
//     sola viaja a la base): ninguna lectura usa huellas de más de `segundos`, haya gente en la tienda o no;
//   · la lectura armada, por huella y argumentos. La base la arma JUNTO con su huella, en la misma consulta (la misma foto de la base), y se
//     guarda solo bajo la huella con que se armó: nunca queda guardado algo bajo una huella que no es la suya.
// Si algo cambió entre la pregunta y la lectura, la lectura es más nueva que la huella que se tenía: se sirve, se guarda bajo SU huella y, en
// este proceso, la huella vieja se desvía a la nueva mientras esa copia de las huellas siga siendo la misma (`desvios`); sin eso, cada visita
// de ese medio minuto volvería a armarla.
//
// La lectura armada vive mientras su huella no cambie. Hasta el 2026-12-22 se rehacía además cada 10 minutos, por lo único que la huella
// no sigue a propósito: «Más vendidos» (el puesto sale de las ventas de 30 días). Ese tope rearmaba todo 6 veces por hora y por tienda,
// también de madrugada, para un ranking que no cambia de minuto a minuto; ahora su copia dura lo que la huella estable, que lleva el día
// de Lima: se rehace al menos una vez al día (Felipe, 2026-12-22).
//
// CUANDO LA PREGUNTA FALLA, hay dos casos, y en ninguno se muestra algo más viejo que la última pregunta que la base contestó:
//   · la base CONTESTÓ que no las da (las funciones todavía no están, o la pregunta se cortó por tiempo): se le piden las lecturas directo,
//     una vez por cada pregunta sin huellas. Esa copia se guarda bajo el instante de la pregunta, y no bajo un nombre fijo: Next sirve una
//     copia vencida mientras la rehace, y con un nombre fijo un tropiezo de hoy mostraba lo que se armó en el tropiezo anterior, con el
//     precio y las tallas de hace días (medido en simulación el 2026-12-23: 3 días).
//   · la base NO CONTESTÓ (sin conexión, reiniciando, sin lugar para una conexión más): nadie puede decir algo más nuevo. Se lanza y Next
//     sigue sirviendo la copia de las huellas que había, así que se ve lo último que la base dijo, y no se le suma trabajo mientras vuelve.
//
// La hora sale de `performance` y nunca de `Date.now()`: Next no deja leer el reloj mientras arma una página por adelantado (cache
// components, ADR-0432; ver `hoy-servidor.ts`), y `/sitemap.xml` pide los looks así. Lo vigila `compartido-frescura.test.ts`, que también
// mide cuánto tarda en verse cada cambio con la caché de Next tal como se porta de verdad.

/** Con qué huella se guarda una lectura: la estable sola, o la estable y la del stock juntas. */
type CualHuella = "estable" | "completa";
type Huellas = Record<CualHuella, string>;

/** Lo que la base contestó a «¿qué huellas hay ahora?» y el instante en que se le preguntó. `huellas: null`: contestó, pero no las da. */
type Pregunta = { leidas: number; huellas: Huellas | null };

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

/** ¿La base contestó, aunque fuera con un error (la función no existe, se cortó por tiempo)? Lo dice su SQLSTATE. No contestó si el error
 *  nació antes de llegar a ella (sin conexión, en pausa tras un fallo) o dice que no puede atender: 08 (conexión), 53 (sin lugar para una
 *  más), 57P (apagándose o arrancando) y XX (el pooler). */
function laBaseContesto(error: unknown): boolean {
  const codigo = String((error as { code?: unknown } | null)?.code ?? "");
  return /^(?:[0-5][0-9A-Z]{4}|P0\d{3})$/.test(codigo) && !/^(?:08|53|57P)/.test(codigo);
}

/** La hora, como Next mide la edad de sus copias: se puede leer también mientras se arma una página por adelantado. */
const ahora = () => performance.timeOrigin + performance.now();

// El fallo se anota UNA vez cada 10 minutos por proceso: mientras las funciones no estén en producción, una línea cada medio minuto taparía
// el resto del registro. Solo el evento y lo que dijo la base.
const AVISO_SIN_HUELLA_CADA_MS = 600_000;
let ultimoAvisoSinHuella = -Infinity;
/** Le pregunta las huellas a la base. Una sola pregunta en vuelo: la que Next manda por detrás y la de quien la espera son la misma. */
const preguntarHuellas = unaALaVez(
  "tienda-huellas-v2",
  async (): Promise<Pregunta> => {
    const leidas = ahora();
    try {
      const [fila] = await base()`select retail.tienda_huella_estable() as estable, retail.tienda_huella_stock() as stock`;
      const huellas = esHuella(fila?.estable) && esHuella(fila?.stock) ? { estable: fila.estable, completa: completa(fila.estable, fila.stock) } : null;
      return { leidas, huellas };
    } catch (error) {
      if (leidas - ultimoAvisoSinHuella >= AVISO_SIN_HUELLA_CADA_MS) {
        ultimoAvisoSinHuella = leidas;
        console.error(JSON.stringify({ evento: "tienda_huella_fallo", mensaje: error instanceof Error ? error.message : String(error) }));
      }
      if (!laBaseContesto(error)) throw error;
      return { leidas, huellas: null };
    }
  },
  { pausaMs: PAUSA_TRAS_FALLO_MS, ahora },
);

/** La copia de las huellas, una por cada `segundos` que se use (hoy todas las lecturas usan el mismo medio minuto: una sola). */
const huellasCompartidas = new Map<number, () => Promise<Pregunta>>();
async function huellasDeAhora(segundos: number): Promise<Pregunta> {
  let guardadas = huellasCompartidas.get(segundos);
  if (!guardadas) {
    guardadas = unstable_cache(preguntarHuellas, ["tienda-huellas-v2", String(segundos)], { revalidate: segundos });
    huellasCompartidas.set(segundos, guardadas);
  }
  const copia = await guardadas();
  if (ahora() - copia.leidas <= segundos * 1000) return copia;
  // Vencida: se espera la pregunta que Next ya mandó por detrás. Si la base no contesta, lo último que dijo.
  return preguntarHuellas().catch(() => copia);
}

/** Una lectura cara guardada por huella: recibe la pregunta de las huellas ya contestada. Ninguna de sus copias vence sola: la llave dice
 *  de cuándo es (la huella o, si la base no las dio, el instante de esa pregunta). */
function armarPorHuella<A extends readonly (string | null)[]>(
  clave: string,
  cual: CualHuella,
  consulta: (conHuella: boolean, ...args: A) => Promise<ArmadaConHuella>,
): (pregunta: Pregunta, ...args: A) => Promise<unknown> {
  // Una sola lectura cara en vuelo por proceso y argumentos (la pidan con la huella vieja o con la nueva), y la pausa tras un fallo.
  const armar = unaALaVez(`${clave}:armar`, (conHuella: boolean, ...args: A) => consulta(conHuella, ...args), { pausaMs: PAUSA_TRAS_FALLO_MS });
  // `leidas` no se usa adentro: está para que sea parte de la llave (ver «CUANDO LA PREGUNTA FALLA», arriba).
  const sinHuella = unstable_cache(async (leidas: number, ...args: A) => (await armar(false, ...args)).dato, [`${clave}:sin-huella`], { revalidate: false });
  // Lo que se armó con otra huella, para guardarlo bajo la suya sin volver a la base (se consume al instante), y la huella vieja → la nueva,
  // que vale solo para la copia de las huellas en que se vio (`leidas`).
  const recienArmadas = new Map<string, unknown>();
  const desvios = new Map<string, { huella: string; leidas: number }>();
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
  return async ({ leidas, huellas }: Pregunta, ...args: A): Promise<unknown> => {
    if (huellas === null) return sinHuella(leidas, ...args);
    const pedida = huellas[cual];
    const llaveDesvio = JSON.stringify([leidas, pedida, ...args]);
    try {
      return await armada(desvios.get(llaveDesvio)?.huella ?? pedida, ...args);
    } catch (error) {
      if (!(error instanceof HuellaCorrida) || error.huella === null) throw error;
      const llave = JSON.stringify([error.huella, ...args]);
      recienArmadas.set(llave, error.dato);
      try {
        await armada(error.huella, ...args);
      } finally {
        recienArmadas.delete(llave);
      }
      for (const [vieja, desvio] of desvios) if (desvio.leidas < leidas) desvios.delete(vieja);
      desvios.set(llaveDesvio, { huella: error.huella, leidas });
      return error.dato;
    }
  };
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
  const lectura = armarPorHuella(clave, cual, consulta);
  return async (...args: A): Promise<unknown> => lectura(await huellasDeAhora(segundos), ...args);
}

/** Los niveles de stock de lo publicado (`retail.tienda_niveles(sede)`, ADR-0760), por tienda. Una sola copia para el catálogo y para el
 *  probador de esa tienda; se vuelve a pedir cuando cambia un nivel (o lo estable). */
const nivelesDeLaTienda = armarPorHuella("tienda-niveles-v1", "completa", async (conHuella, sedeId: string | null) => {
  const [fila] = conHuella
    ? await base()`select retail.tienda_niveles(${sedeId}::uuid) as dato, retail.tienda_huella_estable() as estable, retail.tienda_huella_stock() as stock`
    : await base()`select retail.tienda_niveles(${sedeId}::uuid) as dato`;
  return { dato: fila?.dato ?? null, estable: fila?.estable, stock: fila?.stock };
});

/**
 * Una lectura pesada de una tienda (el catálogo, el probador) cuyo stock se pone al día aparte: la pesada se guarda bajo la huella ESTABLE
 * (una venta no la rearma) y `poner(pesada, niveles)` le pone los niveles de ahora, que se guardan bajo las dos huellas y son baratos de
 * volver a pedir. Lo que sale es lo mismo que la base armaría entera en ese momento.
 *
 * Sin huellas (la base contestó que no las da) no hay con qué saber si los niveles guardados siguen valiendo: se sirve la lectura pesada tal
 * como la arma la base, con el stock que ella trae. Si los niveles fallan, la lectura falla (quien la llama responde su respaldo y se
 * reintenta): nunca se muestra el stock de cuando se armó la copia pesada.
 */
export function lecturaConNiveles(
  clave: string,
  segundos: number,
  consulta: (conHuella: boolean, sedeId: string | null) => Promise<ArmadaConHuella>,
  poner: (pesada: unknown, niveles: unknown) => unknown,
): (sedeId: string | null) => Promise<unknown> {
  const pesada = armarPorHuella(clave, "estable", consulta);
  return async (sedeId: string | null): Promise<unknown> => {
    // Las huellas se leen UNA vez para las dos partes: la pesada y sus niveles se piden con la misma foto de «qué hay ahora».
    const pregunta = await huellasDeAhora(segundos);
    if (pregunta.huellas === null) return pesada(pregunta, sedeId);
    const [dato, losNiveles] = await Promise.all([pesada(pregunta, sedeId), nivelesDeLaTienda(pregunta, sedeId)]);
    return poner(dato, losNiveles);
  };
}
