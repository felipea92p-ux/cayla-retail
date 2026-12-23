/**
 * Cómo se leen los errores de Supabase en las pantallas.
 *
 * EL PROBLEMA QUE RESUELVE. El patrón `const { data } = await supabase...` descarta el
 * error de la consulta. Cuando falla, `data` viene `null`, el código hace `data ?? []`, y
 * la pantalla no muestra un error: muestra vacío. Auditado el 2026-09-09: 20 consultas así
 * contra 1 que revisaba el error.
 *
 * Lo grave no es que se caiga una pantalla — es que NO se caiga. Si falla la consulta de
 * `ventas`, el Estado de Resultados dibuja "S/0 en ventas" con cara de normalidad, y un
 * Líder mira su negocio y cree que no vendió nada. Una pantalla caída se nota; una
 * pantalla que miente, no. Eso es lo que el principio 9 llama no degradarse con gracia.
 *
 * DOS COMPORTAMIENTOS, decididos con Felipe el 2026-09-09, según lo que cuesta el error:
 *
 * - `exigir()` — para datos donde un número equivocado ES una decisión equivocada:
 *   plata, stock, catálogo. Revienta con contexto y lo atrapa el `error.tsx` de la
 *   sección. La pantalla no se dibuja. Preferimos no mostrar nada antes que mostrar algo
 *   falso.
 *
 * - `tolerar()` — para datos secundarios: un directorio, un listado de apoyo. La pantalla
 *   sigue viva con lo que sí cargó y avisa en el lugar del dato que falta, para que quien
 *   está en el mostrador con una clienta enfrente pueda seguir trabajando.
 *
 * La regla para elegir: pregúntate si alguien puede tomar una decisión de negocio mirando
 * ese dato. Si sí, `exigir()`.
 */

/** La forma que devuelve cualquier consulta de supabase-js, sin acoplarnos a su tipo. */
type ResultadoConsulta<T> = { data: T | null; error: { message: string } | null };

/**
 * Datos sin los cuales la pantalla no debe dibujarse. Lanza si la consulta falló, y de
 * paso estrecha el tipo: lo que devuelve ya no es `T | null`, así que desaparecen los
 * `?? []` que escondían el fallo.
 *
 * `que` describe el dato en el idioma del negocio ("las ventas del mes"), no la tabla:
 * termina en un log que alguien va a leer con prisa.
 */
export function exigir<T>(resultado: ResultadoConsulta<T>, que: string): T {
  if (resultado.error) {
    throw new Error(`No se pudo leer ${que}: ${resultado.error.message}`);
  }
  if (resultado.data === null) {
    // supabase-js devuelve [] —no null— cuando una consulta de lista sale bien, así que
    // llegar acá sin error es una anomalía real, no una lista vacía.
    throw new Error(`No se pudo leer ${que}: la consulta no devolvió datos.`);
  }
  return resultado.data;
}

/**
 * Como `exigir()`, pero para consultas donde "no hay fila" es una respuesta legítima y no
 * un fallo — las de `.maybeSingle()`: ¿hay una caja abierta ahora? ¿esta sede tiene almacén?
 *
 * La distinción importa más de lo que parece. Con `const { data }` a secas, un error de red
 * y un "no hay caja abierta" llegan idénticos: `data === null`. La pantalla dice "caja
 * cerrada" y alguien intenta abrir una segunda caja sobre una que sí estaba abierta. Acá el
 * fallo revienta y el vacío pasa, que son cosas distintas y deben tratarse distinto.
 */
export function exigirOpcional<T>(resultado: ResultadoConsulta<T>, que: string): T | null {
  if (resultado.error) {
    throw new Error(`No se pudo leer ${que}: ${resultado.error.message}`);
  }
  return resultado.data;
}

/** El `max_rows` de PostgREST en producción (y en `supabase/config.toml`). */
export const FILAS_POR_PAGINA = 1000;
// ponytail: tanda fija de 3 (= 3.000 filas en una vuelta); si una lectura pasa de ~10.000 filas, pedir el total
// con `count` y lanzar exactamente las páginas que faltan.
const PAGINAS_EN_PARALELO = 3;
/** Para la lectura que YA se sabe que pasa de 1.000 filas (el catálogo de variantes, el stock de una sede): de a 3 desde el inicio. */
export const LECTURA_GRANDE = { enParalelo: PAGINAS_EN_PARALELO } as const;
/** Para la lectura que hoy cabe en una página pero está por pasar de 1.000 (los 916 productos, dic-2026): hasta 2.000 en una vuelta. */
export const LECTURA_POR_CRECER = { enParalelo: 2 } as const;

/**
 * Lee TODAS las filas de una consulta que puede pasar de `FILAS_POR_PAGINA`.
 *
 * EL PROBLEMA QUE RESUELVE. PostgREST corta cualquier respuesta en 1.000 filas SIN error. Medido
 * el 2026-09-23 en producción: el catálogo tiene 1.295 variantes y la caja recibía 1.000 — la
 * «Chompa Cuello Redondo Lana» roja M, con 2 unidades en TRU, salía «No encontramos» al buscarla.
 * Cuáles faltaban era al azar (se ordenaba por `sku`, vacío en casi todas).
 *
 * `pagina(desde, hasta)` arma la consulta con `.range(desde, hasta)` y un orden ÚNICO y estable
 * (sin él, dos páginas pueden repetir o saltarse filas). Devuelve la misma forma que supabase-js,
 * así el que llama sigue eligiendo `exigir()` o `tolerar()`. Una página con error corta la lectura:
 * media lista nunca se entrega como lista entera.
 *
 * CUÁNTAS PÁGINAS A LA VEZ (ADR-0766). Hasta el 2026-12-22 pedía siempre 3 a la vez. Para una lectura que cabe en una
 * página —casi todas— eran dos peticiones de más contra una base de 2 núcleos; y cuando lo que se pagina es una RPC,
 * la función entera calculada TRES veces para traer lo mismo (`fn_diario` desde Finanzas, `fn_campanas_en_sede` desde
 * Etiquetas). Una página vacía NO es gratis: es otra petición con su sesión, sus políticas y su plan. Ahora:
 *   · sin opción: la primera página SOLA y, solo si vino llena, sigue de a 3. Una petición cuando cabe.
 *   · `LECTURA_GRANDE` (`enParalelo: 3`): de a 3 DESDE EL INICIO, como antes. Para la lectura que ya se sabe que pasa de
 *     1.000 filas: en serie, el stock de la red (2.927 filas) tardaba 1,3 s; así no paga una vuelta por averiguarlo.
 *   · `enParalelo: 1`: una por una, para una RPC que puede pasar de 1.000 (cada página la recalcula entera, ADR-0192).
 */
export async function leerTodas<T, E extends { message: string }>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
  /** Sin `enParalelo`: primera página sola, después de a 3. Con él: de a tantas desde el inicio (ver arriba). */
  opciones: { enParalelo?: number } = {},
): Promise<{ data: T[] | null; error: E | null }> {
  const fijo = opciones.enParalelo == null ? null : Math.max(1, opciones.enParalelo);
  const filas: T[] = [];
  for (let primera = 0, vuelta = 0; ; vuelta++) {
    const cuantas = fijo ?? (vuelta === 0 ? 1 : PAGINAS_EN_PARALELO);
    const tanda = primera;
    primera += cuantas;
    const respuestas = await Promise.all(
      Array.from({ length: cuantas }, (_, i) => {
        const desde = (tanda + i) * FILAS_POR_PAGINA;
        return pagina(desde, desde + FILAS_POR_PAGINA - 1);
      }),
    );
    for (const res of respuestas) {
      if (res.error || !res.data) return { data: null, error: res.error };
      filas.push(...res.data);
      if (res.data.length < FILAS_POR_PAGINA) return { data: filas, error: null };
    }
  }
}

/** Ids por consulta: viajan en la URL (37 caracteres cada uno) y el API rechaza una dirección larga — o la responde cortada —, así que mil
 *  ids de una vez (las ~1.100 prendas de una tienda, los ~1.100 comprobantes de un mes) no caben. Ver `leerPorTandasDeIds`. */
export const IDS_POR_TANDA = 100;

/**
 * Lo que `.in("id", ids)` no aguanta con muchos ids: parte la lista en tandas de `IDS_POR_TANDA` (o `tamano`), pide cada una y junta las filas.
 * Devuelve la misma forma que supabase-js; una tanda con error corta la lectura (media lista nunca se entrega como lista entera).
 *
 * `consulta(tanda)` arma la consulta de UNA tanda. Si cada id puede traer varias filas (las tallas de un modelo), esa consulta debe
 * paginar por dentro con `leerTodas`: una tanda de 100 modelos trae más de 1.000 variantes.
 */
export async function leerPorTandasDeIds<T, E extends { message: string }>(
  ids: readonly string[],
  consulta: (tanda: string[]) => PromiseLike<{ data: T[] | null; error: E | null }>,
  tamano: number = IDS_POR_TANDA,
): Promise<{ data: T[] | null; error: E | null }> {
  const unicos = [...new Set(ids)];
  const tandas: string[][] = [];
  for (let i = 0; i < unicos.length; i += tamano) tandas.push(unicos.slice(i, i + tamano));
  const respuestas = await Promise.all(tandas.map((t) => consulta(t)));
  const filas: T[] = [];
  for (const res of respuestas) {
    if (res.error || !res.data) return { data: null, error: res.error };
    filas.push(...res.data);
  }
  return { data: filas, error: null };
}

/** Lo que `tolerar()` entrega: los datos si llegaron, y el aviso para pintar si no. */
export type Tolerado<T> = { datos: T | null; fallo: string | null };

/**
 * Datos secundarios: si fallan, la pantalla sigue. Devuelve `fallo` con un mensaje ya
 * redactado para mostrarle a una Encargada — sin jerga de Postgres, que no le sirve de
 * nada y la asusta.
 */
export function tolerar<T>(resultado: ResultadoConsulta<T>, que: string): Tolerado<T> {
  if (resultado.error) {
    return { datos: null, fallo: `No se pudo cargar ${que}. Lo demás de esta pantalla sí está al día.` };
  }
  return { datos: resultado.data, fallo: null };
}

/**
 * Una lectura secundaria que puede LANZAR, no solo devolver `error`: `createClient()` fuera de un
 * request, un fallo de red que supabase-js no envuelve, un resumidor que revienta. `tolerar()` solo
 * ve el `error` de la consulta; esto atrapa lo demás. Si la lectura lanza, devuelve `null` y deja la
 * causa real en el log — la pantalla sigue con lo que sí cargó y quien lee el dato dice «no se pudo
 * leer» en vez de inventar una cifra. Para lo que no puede tumbar la vista: el marco de una pantalla
 * (`layout.tsx` de Facturación) y las tarjetas que no son plata.
 */
export async function opcional<T>(lectura: Promise<T>, que: string): Promise<T | null> {
  try {
    return await lectura;
  } catch (error) {
    console.error(`No se pudo leer ${que}:`, error);
    return null;
  }
}
