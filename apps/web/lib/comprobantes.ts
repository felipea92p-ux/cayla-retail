import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { exigir, leerPorTandasDeIds, leerTodas, tolerar, LECTURA_GRANDE } from "@/lib/resultado";
import { resumenPorEnviar, type ResumenPorEnviar } from "@/lib/facturacion-reglas";
import { HORAS_REINTENTO_AUTOMATICO } from "@/lib/transmision-reglas";
import type { Comprobante, EstadoComprobante, SerieComprobante } from "@/lib/comprobantes-reglas";
import { armarExtras, documentosDeLosCambios, type CandidatoOriginal, type ExtraComprobante, type NotaLeida } from "@/lib/comprobantes-cambio-reglas";

// Tipos y reglas puras (lo que un componente cliente puede necesitar como
// VALOR: constantes, `tipoDocumentoDeCliente`) viven en comprobantes-reglas.ts,
// no acá — ver ese archivo para el porqué. Este archivo es solo lectura de
// servidor (principio del repo: lib/ nunca escribe; la emisión pasa por RPC
// desde el componente cliente).
export type { Comprobante, SerieComprobante } from "@/lib/comprobantes-reglas";
export type { ExtraComprobante } from "@/lib/comprobantes-cambio-reglas";

export async function getComprobantesMes(desde: string, hasta: string): Promise<Comprobante[]> {
  const supabase = await createClient();
  // Un comprobante que no se ve es un comprobante que se vuelve a emitir. Si esta
  // consulta falla y la pantalla dibuja "sin comprobantes", alguien re-emite una boleta
  // que ya existe —y eso ya es un problema con SUNAT, no de pantalla. Falla en duro.
  // Por páginas (`leerTodas`): un mes ya pasa de 1.000 comprobantes (sep-2026: 1.406; jul: 2.809) y PostgREST corta
  // en 1.000 SIN error — las tarjetas sumaban S/ 131 mil de los S/ 189 mil del mes (medido 2026-09-23). `id` desempata.
  const [res, resCambios] = await Promise.all([
    leerTodas((d, h) =>
      supabase
        .from("comprobantes")
        .select(
          "id, tipo, serie, numero, cliente_tipo_doc, cliente_num_doc, cliente_nombre, total, estado, entorno_transmision, motivo_rechazo, motivo_anulacion, motivo_no_emitido, anulacion_solicitada_at, created_at, ubicacion_id, respuesta_sunat, venta_id, comprobante_original_id"
        )
        // Facturación es lo que va (o fue) a SUNAT: la nota de venta es interna (ADR-0164) y vive en Vender e Historial.
        .neq("tipo", "nota_venta")
        .gte("created_at", desde)
        .lt("created_at", hasta)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(d, h),
      LECTURA_GRANDE,
    ),
    // ADR-0671: de qué cambio sale cada documento, aparte y TOLERANTE: si la web sale antes que la migración, la columna no existe
    // (42703) y Facturación se ve como antes. Trae solo las filas que salen de un cambio (pocas). Si falla por otra causa, la fila
    // pierde su «Cambio de …» y podría ofrecer Anular o Liberar: la base los rechaza (`documento_de_un_cambio`) y la ruta de la baja
    // lo vuelve a mirar antes de llamar a Lucode.
    leerTodas((d, h) =>
      supabase
        .from("comprobantes")
        .select("id, cambio_id")
        .not("cambio_id", "is", null)
        .neq("tipo", "nota_venta")
        .gte("created_at", desde)
        .lt("created_at", hasta)
        .order("id")
        .range(d, h)
    ),
  ]);
  const filas = exigir(res, "los comprobantes del mes");
  if (resCambios.error && resCambios.error.code !== "42703") {
    console.error("Facturación: no se pudo leer de qué cambio sale cada comprobante:", resCambios.error.message);
  }
  const cambioDe = new Map((resCambios.data ?? []).map((c) => [c.id, c.cambio_id]));
  // `respuesta_sunat` es el `ResultadoLucode` completo tal como lo guardó
  // `/api/lucode/emitir` (lib/lucode.ts) — jsonb sin tipo propio en el
  // esquema, así que se lee con cuidado en vez de confiar en el cast de
  // abajo para estos 3 campos.
  // `respuesta_sunat` NO viaja al navegador: de ese JSON la pantalla solo usa las 3 URLs.
  return filas.map(({ respuesta_sunat, ...f }) => {
    const r = respuesta_sunat as { pdfUrl?: unknown; xmlUrl?: unknown; cdrUrl?: unknown } | null;
    return {
      ...f,
      cambio_id: cambioDe.get(f.id) ?? null,
      pdfUrl: typeof r?.pdfUrl === "string" ? r.pdfUrl : null,
      xmlUrl: typeof r?.xmlUrl === "string" ? r.xmlUrl : null,
      cdrUrl: typeof r?.cdrUrl === "string" ? r.cdrUrl : null,
    };
  }) as Comprobante[];
}

// `cache`: el layout de Facturación la pide para el modal de emitir y la vista
// Comprobantes para su tabla, en la misma petición — se lee una sola vez.
export const getSeriesComprobantes = cache(async (): Promise<SerieComprobante[]> => {
  const supabase = await createClient();
  // Sin series, la pantalla avisa "esta ubicación no tiene serie configurada" y nadie
  // puede emitir. Si eso sale de una consulta fallida en vez de la realidad, se manda a
  // Felipe a configurar algo que ya estaba configurado.
  const resSeries = await supabase
    .from("series_comprobantes")
    .select("id, ubicacion_id, tipo, serie, siguiente_numero")
    // Solo las activas: una archivada ya no reserva números (D-60 paso 4) y nadie debe ofrecerla.
    .is("archivada_at", null)
    .order("tipo");
  return exigir(resSeries, "las series de comprobantes") as SerieComprobante[];
});

export type SerieArchivada = SerieComprobante & { archivada_at: string; motivo_archivo: string };

/** Las series archivadas, para que la vista Series muestre su historial. `null` si la consulta falla:
 *  es secundaria (`tolerar`), las activas sí se exigen. */
export async function getSeriesArchivadas(): Promise<SerieArchivada[] | null> {
  const supabase = await createClient();
  const res = await supabase
    .from("series_comprobantes")
    .select("id, ubicacion_id, tipo, serie, siguiente_numero, archivada_at, motivo_archivo")
    .not("archivada_at", "is", null)
    .order("archivada_at", { ascending: false });
  return tolerar(res, "las series archivadas").datos as SerieArchivada[] | null;
}

/** Cuándo salió el último comprobante de cada serie activa, por id de serie. Se busca exacto (serie +
 *  número `siguiente_numero − 1`), no escaneando el historial: una fila por serie como mucho. Si ese
 *  número quedó en hueco (se liberó), la serie no trae fecha y la tarjeta no la dice. `null` si falla:
 *  es un dato de adorno de la vista Series (`tolerar`). */
export async function getUltimoPorSerie(series: SerieComprobante[]): Promise<Record<string, string> | null> {
  const usadas = series.filter((s) => s.siguiente_numero > 1);
  if (usadas.length === 0) return {};
  const supabase = await createClient();
  const res = await supabase
    .from("comprobantes")
    .select("ubicacion_id, serie, numero, created_at")
    .or(usadas.map((s) => `and(serie.eq.${s.serie},numero.eq.${s.siguiente_numero - 1})`).join(","));
  const { datos } = tolerar(res, "el último comprobante de cada serie");
  if (!datos) return null;
  const porSerie: Record<string, string> = {};
  for (const s of usadas) {
    const fila = datos.find((c) => c.serie === s.serie && c.ubicacion_id === s.ubicacion_id && c.numero === s.siguiente_numero - 1);
    if (fila) porSerie[s.id] = fila.created_at;
  }
  return porSerie;
}

/** PL-114: cuántos comprobantes llevan más de `HORAS_REINTENTO_AUTOMATICO` sin llegar a SUNAT — el trabajo
 *  programado ya los soltó (PL-113) y le toca a una persona leer el error. Es la cifra del aviso del Inicio del
 *  líder. Nunca lanza: si no se puede leer, el Inicio lo dice en la tarjeta en vez de dibujar un 0. */
export async function contarComprobantesAtascados(ahora = Date.now()): Promise<number | null> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("comprobantes")
    .select("id", { count: "exact", head: true })
    .in("estado", ["pendiente", "pendiente_reintento"])
    .lt("created_at", new Date(ahora - HORAS_REINTENTO_AUTOMATICO * 3_600_000).toISOString());
  if (error) console.error("Inicio: no se pudo contar los comprobantes sin llegar a SUNAT:", error.message);
  return error ? null : (count ?? 0);
}

/** Cuántos comprobantes esperan un envío a SUNAT ahora mismo, para el contador de la pestaña.
 *  SIN filtro de mes: son una cola, no un historial. `null` si la consulta falla: es un dato
 *  secundario (`tolerar` — sin contador, nunca uno inventado); la lista de verdad, que sí
 *  usa `exigir`, vive en la vista Comprobantes.
 *
 *  `cache`: el layout la pide para el contador de la pestaña y el Resumen para su tarjeta
 *  «Por enviar», en la misma petición — se lee una sola vez y las dos cifras no pueden diferir. */
export const getResumenPorEnviar = cache(async (): Promise<ResumenPorEnviar | null> => {
  const supabase = await createClient();
  const res = await supabase.from("comprobantes").select("estado, created_at").in("estado", ["pendiente", "pendiente_reintento", "rechazado"]);
  const { datos, fallo } = tolerar(res, "los comprobantes por enviar");
  // `fallo` es el aviso para la persona; la causa real (Postgres) es para quien lea el log.
  if (fallo) console.error("Facturación: no se pudo leer la cola «por enviar» (contador de la pestaña Comprobantes):", res.error?.message);
  return datos ? resumenPorEnviar(datos as { estado: EstadoComprobante; created_at: string }[]) : null;
});

export type FilaColaReintento = {
  comprobante_id: string;
  ubicacion_id: string;
  tipo: string;
  serie: string;
  numero: number;
  intentos_transmision: number;
  ultimo_intento_transmision_at: string | null;
  ultimo_error_transmision: string | null;
  /** Horas desde que se EMITIÓ (ADR-0378). La RPC de la cola la trae desde el último intento, y `getPorEnviar` la
   *  reemplaza: así un comprobante que se reintenta seguido no entra y sale del aviso «más de 1 hora sin llegar». */
  horas_esperando: number | null;
  /** De dónde sale la fila: la cola de reintento (`pendiente_reintento`), una que nunca se intentó
   *  (`pendiente`) o una que SUNAT rechazó (`rechazado`). Sin él, es de la cola (la RPC no lo trae). */
  estado?: "pendiente_reintento" | "pendiente" | "rechazado";
};

/** Cuándo se emitió cada comprobante de la cola (la RPC de la cola no lo trae): el plazo de SUNAT cuenta
 *  desde ahí. `null` si falla: el plazo es un dato de más en «Por reintentar», no se inventa. */
export async function getFechasDeEmision(ids: string[]): Promise<Record<string, string> | null> {
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const res = await supabase.from("comprobantes").select("id, created_at").in("id", ids);
  const { datos } = tolerar(res, "la fecha de emisión de la cola");
  return datos ? Object.fromEntries(datos.map((c) => [c.id, c.created_at])) : null;
}

/** La cola de SUNAT (D-60): lo que Lucode no aceptó y espera su reintento, de la más vieja a la más
 *  nueva. `ubicacionId` `null` = todas las sedes (solo líder, la RPC lo exige). `cache`: el layout la
 *  pide para el contador y el aviso, y la vista «Por reintentar» para la lista, en la misma petición.
 *  `null` si falla: el marco la tolera, la vista la exige (`exigirColaReintento`). */
export const getColaReintento = cache(async (ubicacionId: string | null): Promise<FilaColaReintento[] | null> => {
  const supabase = await createClient();
  const res = await supabase.rpc("fn_comprobantes_cola_reintento", { p_ubicacion_id: ubicacionId ?? undefined });
  const { datos, fallo } = tolerar(res, "la cola de reintento");
  if (fallo) console.error("Comprobantes: no se pudo leer la cola de reintento:", res.error?.message);
  return (datos as FilaColaReintento[] | null) ?? null;
});

/** «Por enviar» (2026-09-26): TODO lo que no llegó a SUNAT, no solo la cola de reintento. La RPC de la cola
 *  lista `pendiente_reintento`; un `pendiente` que nunca se intentó (o que el barrido tomó y no llegó a
 *  intentar) y un `rechazado` no salían en ninguna lista, y la pestaña decía «todo llegó» con boletas sin
 *  enviar (visto en producción el 2026-09-26: 3 boletas con 0 intentos). Se juntan acá, de la más vieja a la más
 *  nueva. `null` si falla la cola: el marco lo tolera, la vista lo exige. La nota de venta no va a SUNAT. */
export const getPorEnviar = cache(async (ubicacionId: string | null): Promise<FilaColaReintento[] | null> => {
  const cola = await getColaReintento(ubicacionId);
  if (!cola) return null;
  const supabase = await createClient();
  let consulta = supabase
    .from("comprobantes")
    .select("id, ubicacion_id, tipo, serie, numero, estado, intentos_transmision, ultimo_intento_transmision_at, ultimo_error_transmision, motivo_rechazo, created_at")
    // También los de la cola, solo por su fecha de emisión (ver abajo): la RPC no la trae.
    .in("estado", ["pendiente", "rechazado", "pendiente_reintento"])
    .neq("tipo", "nota_venta");
  if (ubicacionId) consulta = consulta.eq("ubicacion_id", ubicacionId);
  const res = await consulta.order("created_at", { ascending: true }).limit(500);
  const { datos, fallo } = tolerar(res, "los comprobantes sin enviar");
  if (fallo) console.error("Comprobantes: no se pudo leer los pendientes y rechazados:", res.error?.message);
  const ahora = Date.now();
  // Los tipos generados son anteriores a las columnas de transmisión (D-60): se leen con su forma real.
  type Suelto = {
    id: string; ubicacion_id: string; tipo: string; serie: string; numero: number; estado: string;
    intentos_transmision: number | null; ultimo_intento_transmision_at: string | null; ultimo_error_transmision: string | null;
    motivo_rechazo: string | null; created_at: string;
  };
  const leidos = (datos ?? []) as unknown as Suelto[];
  const emitido = new Map(leidos.map((c) => [c.id, c.created_at]));
  const sueltos: FilaColaReintento[] = leidos.filter((c) => c.estado !== "pendiente_reintento").map((c) => ({
    comprobante_id: c.id,
    ubicacion_id: c.ubicacion_id,
    tipo: c.tipo,
    serie: c.serie,
    numero: c.numero,
    intentos_transmision: c.intentos_transmision ?? 0,
    ultimo_intento_transmision_at: c.ultimo_intento_transmision_at,
    ultimo_error_transmision: c.estado === "rechazado" ? (c.motivo_rechazo ?? c.ultimo_error_transmision) : c.ultimo_error_transmision,
    horas_esperando: (ahora - Date.parse(c.created_at)) / 3_600_000,
    estado: c.estado as "pendiente" | "rechazado",
  }));
  // «Más de 1 hora sin llegar a SUNAT» cuenta desde la emisión, como dice el aviso (ADR-0378): la RPC lo medía desde el
  // último intento, y un comprobante que se reintentaba cada 15 minutos nunca llegaba a la hora aunque llevara días.
  // Si la fecha no se pudo leer, queda la de la RPC (mejor un aviso tardío que ninguno).
  const deLaCola = cola.map((f) => {
    const creado = emitido.get(f.comprobante_id);
    return { ...f, estado: "pendiente_reintento" as const, horas_esperando: creado ? (ahora - Date.parse(creado)) / 3_600_000 : f.horas_esperando };
  });
  return [...deLaCola, ...sueltos].sort((a, b) => (b.horas_esperando ?? 0) - (a.horas_esperando ?? 0));
});

/** Se lee DESPUÉS de los comprobantes y nunca tumba la pantalla: si una de estas lecturas falla, la fila solo
 *  pierde su enlace (`tolerar`), el comprobante se sigue viendo. El WhatsApp sale de la ficha de clienta, que solo lee
 *  la cuenta con el módulo «Clientas» (política `clientas_select`, ADR-0249 act. 2026-09-28): sin él, 0 filas y el
 *  comprobante queda sin el botón de WhatsApp, sin error. Los documentos de un cambio (ADR-0671) se enlazan con su original
 *  y su venta; cómo se lee cada cosa lo decide `armarExtras` (`comprobantes-cambio-reglas.ts`, con su prueba). */
export async function getExtrasDeComprobantes(filas: Comprobante[]): Promise<Record<string, ExtraComprobante>> {
  if (filas.length === 0) return {};
  const supabase = await createClient();
  const ids = filas.map((c) => c.id);
  const dnis = [...new Set(filas.filter((c) => c.cliente_tipo_doc === "dni" && c.cliente_num_doc).map((c) => c.cliente_num_doc as string))];
  const originales = [...new Set(filas.map((c) => c.comprobante_original_id).filter((x): x is string => !!x))];
  const notasDelMes = filas.filter((c) => c.tipo === "nota_credito").map((c) => c.id);
  const cambios = [...new Set(filas.map((c) => c.cambio_id).filter((x): x is string => !!x))];

  const [resClientas, resNotas, resOriginales, resDevoluciones, resNotasDeCambios, resCambios] = await Promise.all([
    // El comprobante solo guarda DNI (y RUC), así que solo una ficha con DNI puede ser su dueña: un carné o un pasaporte
    // con los mismos dígitos es otra persona (ADR-0288 D-2).
    dnis.length
      ? supabase.from("clientas").select("documento_numero, telefono_whatsapp").eq("documento_tipo", "dni").in("documento_numero", dnis)
      : Promise.resolve(null),
    // Las tres por tandas de ids: un mes tiene ~1.100 comprobantes y mil ids en la dirección (40 KB) no caben (`leerPorTandasDeIds`); si el
    // API la rechaza, `tolerar` lo traga y la fila pierde en silencio su enlace a la nota de crédito y a la devolución.
    leerNotasDe(supabase, ids),
    originales.length ? leerPorTandasDeIds(originales, (tanda) => supabase.from("comprobantes").select("id, serie, numero").in("id", tanda)) : Promise.resolve(null),
    leerPorTandasDeIds([...notasDelMes, ...ids], (tanda) => supabase.from("devoluciones").select("id, nota_credito_id").not("nota_credito_id", "is", null).in("nota_credito_id", tanda)),
    // ADR-0671: la nota de cada cambio de la lista (su original es de donde sale el cambio), aunque sea de otro mes, y la venta del cambio
    // (para «Ver la venta» y para encontrar la original cuando la nota todavía no sale). Solo si alguna fila sale de un cambio.
    cambios.length
      ? leerPorTandasDeIds(cambios, (tanda) => supabase.from("comprobantes").select("cambio_id, comprobante_original_id").eq("tipo", "nota_credito").in("cambio_id", tanda))
      : Promise.resolve(null),
    cambios.length ? leerPorTandasDeIds(cambios, (tanda) => supabase.from("cambios").select("id, venta_items(venta_id)").in("id", tanda)) : Promise.resolve(null),
  ]);
  const telefonos = new Map<string, string>();
  for (const cl of (resClientas ? tolerar(resClientas, "el WhatsApp de los clientes").datos : null) ?? []) {
    if (cl.documento_numero && cl.telefono_whatsapp) telefonos.set(cl.documento_numero, cl.telefono_whatsapp);
  }
  const devolucionDeNota = new Map<string, string>();
  for (const d of tolerar(resDevoluciones, "las devoluciones").datos ?? []) if (d.nota_credito_id) devolucionDeNota.set(d.nota_credito_id, d.id);

  const notasDeLosCambios = (resNotasDeCambios ? tolerar(resNotasDeCambios, "las notas de los cambios").datos : null) ?? [];
  const ventaDelCambio = new Map<string, string>();
  for (const c of (resCambios ? tolerar(resCambios, "los cambios").datos : null) ?? []) {
    const ventaId = c.venta_items?.venta_id;
    if (ventaId) ventaDelCambio.set(c.id, ventaId);
  }
  const candidatos = cambios.length ? await leerOriginalesDeCambios(supabase, cambios, notasDeLosCambios, ventaDelCambio) : [];

  return armarExtras(filas, {
    telefonos,
    notas: tolerar(resNotas, "las notas de crédito").datos ?? [],
    originales: (resOriginales ? tolerar(resOriginales, "los comprobantes corregidos").datos : null) ?? [],
    devolucionDeNota,
    cambios: documentosDeLosCambios(cambios, notasDeLosCambios, ventaDelCambio, candidatos),
  });
}

type Cliente = Awaited<ReturnType<typeof createClient>>;

/** Las notas de crédito que corrigen a los comprobantes de la lista, con `cambio_id` para separar las de un cambio de las de una
 *  devolución. Si la web sale antes que la migración (ADR-0671), la columna no existe (42703): se leen como antes, todas sin cambio. */
async function leerNotasDe(supabase: Cliente, ids: string[]): Promise<{ data: NotaLeida[] | null; error: { message: string } | null }> {
  const conCambio = await leerPorTandasDeIds(ids, (tanda) =>
    supabase.from("comprobantes").select("id, serie, numero, comprobante_original_id, cambio_id").eq("tipo", "nota_credito").in("comprobante_original_id", tanda)
  );
  if (conCambio.error?.code !== "42703") return conCambio;
  const sinCambio = await leerPorTandasDeIds(ids, (tanda) =>
    supabase.from("comprobantes").select("id, serie, numero, comprobante_original_id").eq("tipo", "nota_credito").in("comprobante_original_id", tanda)
  );
  return { data: sinCambio.data?.map((n) => ({ ...n, cambio_id: null })) ?? null, error: sinCambio.error };
}

/** Los comprobantes donde puede estar la original de cada cambio: el que corrige su nota y, si la nota todavía no sale, los de la venta
 *  del cambio (`originalDeLaVenta` elige). Su sede es la de la venta («Ver la venta»). Si la lectura falla, la fila dice «De un cambio» sin
 *  número: nunca tumba la vista. */
async function leerOriginalesDeCambios(
  supabase: Cliente,
  cambios: string[],
  notasDeLosCambios: { cambio_id: string | null; comprobante_original_id: string | null }[],
  ventaDelCambio: Map<string, string>,
): Promise<CandidatoOriginal[]> {
  const conNota = new Set(notasDeLosCambios.map((n) => n.cambio_id));
  const porId = [...new Set(notasDeLosCambios.map((n) => n.comprobante_original_id).filter((x): x is string => !!x))];
  const porVenta = [...new Set(cambios.filter((c) => !conNota.has(c)).map((c) => ventaDelCambio.get(c)).filter((x): x is string => !!x))];
  const [resPorId, resPorVenta] = await Promise.all([
    porId.length ? leerPorTandasDeIds(porId, (tanda) => supabase.from("comprobantes").select("id, serie, numero, venta_id, ubicacion_id").in("id", tanda)) : Promise.resolve(null),
    porVenta.length
      ? leerPorTandasDeIds(porVenta, (tanda) =>
          supabase
            .from("comprobantes")
            // `es_anticipo` no está en los tipos generados (son anteriores a los apartados): se lee con su forma real, abajo.
            .select("id, serie, numero, venta_id, ubicacion_id, tipo, estado, created_at, es_anticipo")
            .in("tipo", ["boleta", "factura", "nota_venta"])
            .in("venta_id", tanda)
        )
      : Promise.resolve(null),
  ]);
  return [
    ...((resPorId ? tolerar(resPorId, "los comprobantes de los cambios").datos : null) ?? []),
    ...(((resPorVenta ? tolerar(resPorVenta, "las ventas de los cambios").datos : null) ?? []) as unknown as CandidatoOriginal[]),
  ];
}
