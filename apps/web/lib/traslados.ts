import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { exigir, exigirOpcional, tolerar } from "@/lib/resultado";
import { fotosDelTraslado, type FotoCruda, type FotoTraslado } from "@/lib/producto-fotos-reglas";
import { conteoDelTraslado, contarRequierenAccion, etiquetaDePrenda, separarVacios } from "@/lib/traslados-reglas";
import { codigoDeEtiqueta } from "@/lib/prenda-reglas";
import { getAparienciaVariantes } from "@/lib/apariencia-variantes";
import { getPedidosPorAtender } from "@/lib/pedidos-entre-sedes";
import { numeroDelMenuTraslados } from "@/lib/pedidos-por-atender-reglas";
import type { FirmaVigente } from "@/lib/firma-heredada";
import { esEstadoSobrante, type SobranteTraslado } from "@/lib/traslados-sobrantes-reglas";
import { unstable_rethrow } from "next/navigation";

// Traslados en dos fases (20260916150000): envío → en tránsito →
// confirmación en destino. Las RPC de escritura (iniciar_traslado,
// registrar_recepcion_traslado, confirmar_traslado,
// cerrar_traslado_con_diferencia) se llaman directo desde los componentes
// cliente (mismo patrón que `abrir_conteo`/`conteo_contar` en ConteoPanel.tsx)
// — este archivo solo trae lecturas server-side.

export type TrasladoResumen = {
  id: string;
  /** Número corrido (20260916200000): «Traslado 12» — lo que se dice por
   *  WhatsApp, en vez del uuid. */
  numero: number;
  ubicacionOrigenId: string;
  ubicacionOrigenNombre: string;
  ubicacionDestinoId: string;
  ubicacionDestinoNombre: string;
  estado: string;
  fechaEstimadaLlegada: string | null;
  creadoEn: string;
  confirmadoEn: string | null;
  cerradoEn: string | null;
  nota: string | null;
  unidadesEnviadas: number;
  /** Cuántas variantes distintas (talla/color) van — lo que la pantalla dice «3 variantes». Es una
   *  línea por variante: `transferencia_items` tiene índice único (transferencia_id, variante_id),
   *  así que el mismo par no se repite y contar líneas ES contar variantes. */
  lineas: number;
  /** Los productos que van, por nombre y sin repetir — para leer «Blusa Camila + 2 más»
   *  sin abrir el detalle. */
  referencias: string[];
  /** Los códigos de las variantes que van: solo para que el buscador encuentre por código. */
  skus: string[];
  /** Hasta 3 miniaturas REALES (ver `fotosDelTraslado`). `[]` = ninguna prenda tiene foto, no se
   *  pidieron (`getTrasladosDeLaSede` es la única que las trae) o la lectura de fotos falló:
   *  la pantalla dibuja el marcador «sin foto», nunca una imagen rota. */
  fotos: FotoTraslado[];
  /** Hasta 3 colores (`#rrggbb`) de lo que va, sin repetir: la muestra que se dibuja cuando ninguna
   *  prenda tiene foto todavía (rediseño 2026-09-22). Los colores que no son un color (Estampado,
   *  Multicolor) no traen hex y no entran. */
  colores: string[];
  /** Cerrado, pero lo contado no coincidió con lo enviado: la lista dice «Cerrado con diferencia», no «Cerrado» en
   *  verde (hallazgo 15). Sale de comparar `transferencia_items` con `transferencia_recepciones` en la MISMA consulta. */
  cerradoConDiferencia: boolean;
  /** Cuántas prendas enviadas ya tienen su conteo guardado (ADR-0239: se guarda casilla por casilla). > 0 = la
   *  recepción empezó y ya no se puede anular. */
  lineasContadas: number;
  /** Solo de un anulado (ADR-0239 D-132); `null` en los demás (y en las lecturas que no traen anulados). */
  anuladoEn: string | null;
  motivoAnulacion: string | null;
  /** Lo contado y guardado de todas las prendas (suma de lo recibido). El pase dice «faltó 1» con esto. */
  unidadesRecibidas: number;
  /** Quién envió la caja (el pase dice «Envía Marco A.»). Solo lo trae `getTrasladosDeLaSede`; `null` en las demás lecturas o si
   *  el nombre no se pudo leer. */
  creadoPorNombre: string | null;
  /** Unidades contadas de más que esperan revisión, fuera del stock (ADR-0404). Solo lo trae `getTrasladosDeLaSede`; 0 en las
   *  demás lecturas o si no se pudo leer. */
  sobrantesPorRevisar: number;
};

export type { FotoTraslado };

const SELECT_RESUMEN = `id, numero, ubicacion_origen_id, ubicacion_destino_id, estado, fecha_estimada_llegada, created_at, confirmado_en, cerrado_en, nota, creado_por,
  origen:ubicaciones!transferencias_ubicacion_origen_id_fkey ( nombre ),
  destino:ubicaciones!transferencias_ubicacion_destino_id_fkey ( nombre ),
  transferencia_items ( cantidad, variante_id, variante:variantes ( sku, codigo, color_codigo, producto_id, color:colores ( hex ), producto:productos ( referencia ) ) ),
  transferencia_recepciones ( variante_id, cantidad_recibida )`;

// Los anulados solo pueden estar entre los terminados: las columnas de anulación (ADR-0239) se piden solo ahí. Así
// Existencias (`getTrasladosEnCurso`) no depende de ellas.
const SELECT_TERMINADOS = `${SELECT_RESUMEN}, anulado_en, motivo_anulacion`;

type FilaResumen = {
  id: string;
  numero: number;
  ubicacion_origen_id: string;
  ubicacion_destino_id: string;
  estado: string;
  fecha_estimada_llegada: string | null;
  created_at: string;
  confirmado_en: string | null;
  cerrado_en: string | null;
  nota: string | null;
  creado_por?: string | null;
  origen: { nombre: string } | null;
  destino: { nombre: string } | null;
  transferencia_items:
    | {
        cantidad: number;
        variante_id: string;
        variante: {
          sku: string | null;
          codigo: string | null;
          color_codigo: string | null;
          producto_id: string;
          color: { hex: string | null } | null;
          producto: { referencia: string } | null;
        } | null;
      }[]
    | null;
  transferencia_recepciones: { variante_id: string; cantidad_recibida: number }[] | null;
  anulado_en?: string | null;
  motivo_anulacion?: string | null;
};

type Cliente = Awaited<ReturnType<typeof createClient>>;

function aResumen(
  f: FilaResumen,
  fotosPorProducto: Map<string, FotoCruda[]> = new Map(),
  nombres: Map<string, string> = new Map(),
  sobrantes: Map<string, SobrantesDeUnTraslado> = new Map()
): TrasladoResumen {
  const items = f.transferencia_items ?? [];
  // Un producto con tres tallas en el mismo traslado se nombra una vez.
  const referencias = Array.from(new Set(items.map((i) => i.variante?.producto?.referencia).filter((r): r is string => !!r)));
  // El código de la etiqueta (`codigo`), no la columna vieja `sku`: en producción casi todas las variantes la tienen vacía (ADR-0058) y buscar un
  // traslado por el código impreso no encontraba nada (recorrido del Taller, ADR-0732).
  const skus = Array.from(new Set(items.map((i) => (i.variante ? codigoDeEtiqueta(i.variante) : "")).filter((c) => !!c)));
  const colores = Array.from(new Set(items.map((i) => i.variante?.color?.hex).filter((c): c is string => !!c))).slice(0, 3);
  const conteo = conteoDelTraslado(
    items.map((i) => ({ varianteId: i.variante_id, cantidad: i.cantidad })),
    (f.transferencia_recepciones ?? []).map((r) => ({ varianteId: r.variante_id, cantidadRecibida: r.cantidad_recibida }))
  );
  return {
    id: f.id,
    numero: f.numero,
    ubicacionOrigenId: f.ubicacion_origen_id,
    ubicacionOrigenNombre: f.origen?.nombre ?? "—",
    ubicacionDestinoId: f.ubicacion_destino_id,
    ubicacionDestinoNombre: f.destino?.nombre ?? "—",
    estado: f.estado,
    fechaEstimadaLlegada: f.fecha_estimada_llegada,
    creadoEn: f.created_at,
    confirmadoEn: f.confirmado_en,
    cerradoEn: f.cerrado_en,
    nota: f.nota,
    unidadesEnviadas: items.reduce((acc, i) => acc + i.cantidad, 0),
    lineas: items.length,
    referencias,
    skus,
    fotos: fotosDelTraslado(
      items.map((i) => ({
        cantidad: i.cantidad,
        productoId: i.variante?.producto_id ?? null,
        colorCodigo: i.variante?.color_codigo ?? null,
        referencia: i.variante?.producto?.referencia ?? null,
      })),
      fotosPorProducto
    ),
    colores,
    // Solo un traslado CERRADO puede ser «cerrado con diferencia»: en uno abierto el conteo está a medias.
    cerradoConDiferencia: f.estado === "cerrada" && conteo.huboDiferencia,
    lineasContadas: conteo.contadas,
    anuladoEn: f.anulado_en ?? null,
    motivoAnulacion: f.motivo_anulacion ?? null,
    unidadesRecibidas: (f.transferencia_recepciones ?? []).reduce((acc, r) => acc + r.cantidad_recibida, 0),
    creadoPorNombre: f.creado_por ? (nombres.get(f.creado_por) ?? null) : null,
    sobrantesPorRevisar: sobrantes.get(f.id)?.unidades ?? 0,
  };
}

type SobrantesDeUnTraslado = { unidades: number; recibe: boolean };

/** Lo contado de más que espera revisión en la sede (ADR-0404), por traslado. Tolerante: si la lectura falla (o la función todavía
 *  no está en la base), vacío y el pase se lee como antes; el error queda en el log.
 *  `cache()` (ADR-0764): el contador del menú (el marco de toda pantalla) y la billetera de Traslados la piden en la misma petición
 *  para la misma sede; eran dos idas a la base por lo mismo. Por eso crea su cliente y recibe solo la sede: `cache()` compara los
 *  argumentos, y un cliente distinto por cada lector no dejaba compartirla. */
const leerSobrantesPorRevisar = cache(async (ubicacionId: string): Promise<Map<string, SobrantesDeUnTraslado>> => {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("fn_sobrantes_por_revisar" as never, { p_ubicacion_id: ubicacionId } as never);
    if (error || !Array.isArray(data)) {
      if (error) console.error("Sobrantes por revisar:", error.message);
      return new Map();
    }
    return new Map(
      (data as { transferencia_id: string; unidades: number; recibe: boolean }[]).map((r) => [r.transferencia_id, { unidades: r.unidades, recibe: r.recibe === true }] as const)
    );
  } catch (e) {
    unstable_rethrow(e);
    console.error("Sobrantes por revisar:", e);
    return new Map();
  }
});

/** Los traslados con algo por revisar que quedaron fuera del historial reciente: tienen que seguir a la vista hasta revisarse. */
async function filasPorIds(supabase: Cliente, ids: string[]): Promise<FilaResumen[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("transferencias").select(SELECT_TERMINADOS).in("id", ids.slice(0, IDS_POR_CONSULTA));
  if (error || !data) {
    console.error("Traslados con algo de más por revisar:", error?.message);
    return [];
  }
  return data as FilaResumen[];
}

/** Los nombres de quienes enviaron. Decorativo: si la lectura falla, el pase sale sin «Envía…», nunca sin pase. */
async function leerNombres(supabase: Cliente, ids: string[]): Promise<Map<string, string>> {
  const unicos = Array.from(new Set(ids));
  if (unicos.length === 0) return new Map();
  try {
    const { data, error } = await supabase.rpc("fn_nombres_personas", { p_ids: unicos });
    if (error || !data) {
      console.error("Nombres de quienes enviaron:", error?.message);
      return new Map();
    }
    return new Map((data as { id: string; nombre: string }[]).map((n) => [n.id, n.nombre] as const));
  } catch (e) {
    console.error("Nombres de quienes enviaron:", e);
    return new Map();
  }
}

async function filasEnCurso(supabase: Cliente, ubicacionId: string): Promise<FilaResumen[]> {
  const filas = exigir(
    await supabase
      .from("transferencias")
      .select(SELECT_RESUMEN)
      .or(`ubicacion_origen_id.eq.${ubicacionId},ubicacion_destino_id.eq.${ubicacionId}`)
      .in("estado", ["en_transito", "recibido_con_diferencia"])
      .order("fecha_estimada_llegada", { ascending: true }),
    "los traslados en curso"
  );
  return filas as FilaResumen[];
}

async function filasCerradas(supabase: Cliente, ubicacionId: string, limite: number): Promise<FilaResumen[]> {
  const filas = exigir(
    await supabase
      .from("transferencias")
      .select(SELECT_TERMINADOS)
      .or(`ubicacion_origen_id.eq.${ubicacionId},ubicacion_destino_id.eq.${ubicacionId}`)
      .in("estado", ["cerrada", "completada", "anulada"])
      .order("created_at", { ascending: false })
      .limit(limite),
    "los traslados anteriores"
  );
  return filas as FilaResumen[];
}

/** Traslados que no han terminado: en tránsito o con diferencia pendiente de
 *  líder. Bilateral — sale tanto si la ubicación es origen como destino.
 *  Sin fotos a propósito: la usan Existencias y otras pantallas que solo
 *  necesitan conteos y fechas (para las miniaturas, `getTrasladosDeLaSede`). */
export async function getTrasladosEnCurso(ubicacionId: string): Promise<TrasladoResumen[]> {
  const supabase = await createClient();
  return separarVacios((await filasEnCurso(supabase, ubicacionId)).map((f) => aResumen(f))).conPrendas;
}

/** Las fotos de los productos que van en estos traslados, en UNA consulta por lote de 100
 *  productos (100 uuids caben cómodos en la URL). Son decorativas: si la lectura falla, la
 *  pantalla sigue con el marcador «sin foto» — nunca `exigir`, una miniatura no puede tumbar
 *  la pantalla donde se confirman recepciones. */
async function leerFotosPorProducto(supabase: Cliente, productoIds: string[]): Promise<Map<string, FotoCruda[]>> {
  const mapa = new Map<string, FotoCruda[]>();
  const ids = Array.from(new Set(productoIds));
  const tandas: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) tandas.push(ids.slice(i, i + 100));
  // Las tandas no dependen una de otra: salen juntas (ADR-0764; antes, una detrás de otra). Cada producto está en una sola tanda,
  // así que sus fotos quedan en el orden en que las devuelve la base, como antes.
  await Promise.all(
    tandas.map(async (tanda) => {
      try {
        const res = await supabase.from("producto_fotos").select("producto_id, url, orden, es_principal, color_codigo").in("producto_id", tanda);
        const { datos, fallo } = tolerar(res, "las fotos de las prendas");
        if (fallo || !datos) {
          // `tolerar` devuelve el aviso para la persona; la causa real (Postgres) es para quien lea el log.
          console.error("Miniaturas de traslados:", res.error?.message ?? fallo);
          return;
        }
        for (const f of datos) {
          const lista = mapa.get(f.producto_id) ?? [];
          lista.push({ url: f.url, orden: f.orden, es_principal: f.es_principal, color_codigo: f.color_codigo });
          mapa.set(f.producto_id, lista);
        }
      } catch (e) {
        console.error("Miniaturas de traslados:", e);
      }
    }),
  );
  return mapa;
}

/** Todo lo que la pantalla Traslados necesita, en un solo viaje: los en curso (todos), los últimos
 *  cerrados (`limiteCerrados`) y las miniaturas de ambos con UNA sola consulta de fotos.
 *  Los traslados sin prendas (`esTrasladoVacio`) salen de las dos listas; `vacios` dice cuántos se
 *  apartaron, para avisarlo en la pantalla en vez de esconderlos en silencio. */
export async function getTrasladosDeLaSede(
  ubicacionId: string,
  limiteCerrados = 30
): Promise<{ enCurso: TrasladoResumen[]; cerrados: TrasladoResumen[]; vacios: number; cerradosLeidos: number }> {
  const supabase = await createClient();
  const [abiertas, cerradasRecientes, sobrantes] = await Promise.all([
    filasEnCurso(supabase, ubicacionId),
    filasCerradas(supabase, ubicacionId, limiteCerrados),
    leerSobrantesPorRevisar(ubicacionId),
  ]);
  const leidos = new Set([...abiertas, ...cerradasRecientes].map((f) => f.id));
  const viejosPorRevisar = await filasPorIds(supabase, [...sobrantes.keys()].filter((id) => !leidos.has(id)));
  const cerradas = [...cerradasRecientes, ...viejosPorRevisar];
  const productoIds = [...abiertas, ...cerradas].flatMap((f) => (f.transferencia_items ?? []).map((i) => i.variante?.producto_id).filter((id): id is string => !!id));
  const [fotos, nombres] = await Promise.all([
    leerFotosPorProducto(supabase, productoIds),
    leerNombres(supabase, [...abiertas, ...cerradas].flatMap((f) => (f.creado_por ? [f.creado_por] : []))),
  ]);
  const enCurso = separarVacios(abiertas.map((f) => aResumen(f, fotos, nombres, sobrantes)));
  const cerrados = separarVacios(cerradas.map((f) => aResumen(f, fotos, nombres, sobrantes)));
  // `cerradosLeidos` cuenta también los vacíos: es lo que dice si la consulta llegó al tope de `limiteCerrados`.
  return { enCurso: enCurso.conPrendas, cerrados: cerrados.conPrendas, vacios: enCurso.vacios + cerrados.vacios, cerradosLeidos: cerradasRecientes.length };
}

/** Cuántos ids viajan por consulta: van en la URL (`.in("id", …)`), y con cientos de uuid de 36 letras se pasaría del largo
 *  que aguanta el camino hasta la base. */
const IDS_POR_CONSULTA = 80;

/**
 * El nombre de cada prenda («Blusa Emma · L · Beige»), por id, para listar lo que otra tienda puede ofrecer («Pedir a otra
 * sede» desde Traslados). Pide los ids por tandas y en paralelo. A diferencia de las lecturas de apoyo de este archivo,
 * FALLA en voz alta: una tanda que se pierde en silencio dejaría una lista incompleta que parece completa («esa tienda no
 * tiene la talla M») y la persona dejaría de pedir lo que sí hay.
 */
export async function getEtiquetasDeVariantes(ids: readonly string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return new Map();
  const supabase = await createClient();
  const tandas: string[][] = [];
  for (let i = 0; i < unicos.length; i += IDS_POR_CONSULTA) tandas.push(unicos.slice(i, i + IDS_POR_CONSULTA));
  const respuestas = await Promise.all(
    tandas.map(async (tanda) =>
      exigir(
        await supabase.from("variantes").select("id, talla:tallas ( valor ), color:colores ( nombre ), producto:productos ( referencia )").in("id", tanda),
        "los nombres de las prendas"
      )
    )
  );
  return new Map(
    respuestas.flat().map((v) => [v.id, etiquetaDePrenda({ referencia: v.producto?.referencia ?? "", talla: v.talla?.valor ?? null, color: v.color?.nombre ?? null })] as const)
  );
}

/**
 * El WhatsApp de cada sede (solo las tiendas lo tienen: `ubicaciones.whatsapp_numero`, 9 dígitos), para que, al enviar un
 * traslado, el aviso a la sede destino abra su chat directo. Tolerante (principio 9): si la lectura falla —la columna
 * todavía no existe en esa base, la red— devuelve vacío y el aviso se arma igual, solo que WhatsApp pregunta a quién.
 */
export async function getWhatsappDeSedes(): Promise<Map<string, string>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("ubicaciones").select("id, whatsapp_numero").not("whatsapp_numero", "is", null);
    if (error || !data) {
      console.error("WhatsApp de las sedes:", error?.message);
      return new Map();
    }
    return new Map(data.flatMap((u) => (u.whatsapp_numero ? [[u.id, u.whatsapp_numero] as const] : [])));
  } catch (e) {
    unstable_rethrow(e);
    console.error("WhatsApp de las sedes:", e);
    return new Map();
  }
}

type FilaContador = {
  estado: string;
  ubicacion_origen_id: string;
  ubicacion_destino_id: string;
  fecha_estimada_llegada: string | null;
  confirmado_en: string | null;
};

/**
 * El número junto a «Traslados» en el menú: cuántos traslados le piden una acción a quien mira,
 * AHORA. Usa la misma regla que la franja «Atención hoy» de la pantalla (`contarRequierenAccion`),
 * así que el menú y la pantalla no pueden discrepar.
 *
 * Total: nunca lanza. Devuelve `null` si algo falla y el menú sale sin número — este cálculo
 * corre dentro del layout de toda la app, y una excepción ahí (que no tiene `error.tsx` propio)
 * dejaría sin pantalla hasta Vender y Caja por un contador. Un contador que falta es un
 * inconveniente; una app caída por un contador es un incidente.
 *
 * Solo mira lo que llega a la sede (las dos acciones que existen —recibir, cerrar una diferencia— se hacen
 * en el destino). Todo lo que viene en camino hacia acá cuenta, llegue cuando llegue: la hora estimada ya no
 * decide (ADR-0239), así que el número aparece desde que el traslado sale. Una lectura liviana: sin ítems ni joins. `cache()` la
 * comparte entre los dos layouts que la piden dentro del mismo request; los argumentos son
 * primitivos justamente para que la deduplicación funcione.
 *
 * `transferencia_items!inner`: un traslado sin prendas (las cabeceras vacías de la limpieza de datos,
 * ver `esTrasladoVacio`) no cuenta — si no, la sede destino tendría un «por recibir» de nada.
 *
 * Es lo que LLEGA: Conteo («recíbelos primero») y Caja («traslados por recibir») lo usan solo. El número del menú le suma
 * los pedidos de otras sedes: `getNumeroDelMenuTraslados`.
 */
export const getTrasladosPorAtender = cache(async (ubicacionId: string, puedeCerrarDiferencia: boolean): Promise<number | null> => {
  try {
    const supabase = await createClient();
    // Lo de más por revisar (ADR-0404) va en paralelo con los traslados: no depende de ellos, y este contador corre en el marco
    // de TODA pantalla (antes eran dos idas a la base en serie antes de pintar).
    const deMasP = puedeCerrarDiferencia ? leerSobrantesPorRevisar(ubicacionId) : null;
    const { data, error } = await supabase
      .from("transferencias")
      .select("estado, ubicacion_origen_id, ubicacion_destino_id, fecha_estimada_llegada, confirmado_en, transferencia_items!inner ( variante_id )")
      .eq("ubicacion_destino_id", ubicacionId)
      .in("estado", ["en_transito", "recibido_con_diferencia"]);
    if (error || !data) {
      console.error("Contador de traslados:", error?.message);
      return null;
    }
    const porRecibir = contarRequierenAccion(
      (data as FilaContador[]).map((f) => ({
        estado: f.estado,
        ubicacionOrigenId: f.ubicacion_origen_id,
        ubicacionDestinoId: f.ubicacion_destino_id,
        fechaEstimadaLlegada: f.fecha_estimada_llegada,
        confirmadoEn: f.confirmado_en,
      })),
      { miUbicacionId: ubicacionId, puedeCerrarDiferencia, ahoraIso: new Date().toISOString() }
    );
    // ADR-0404: lo de más que me toca revisar (la sede que recibió y quien puede cerrar la diferencia), con la misma regla del pase.
    const deMas = deMasP ? [...(await deMasP).values()].filter((x) => x.recibe).length : 0;
    return porRecibir + deMas;
  } catch (e) {
    unstable_rethrow(e);
    console.error("Contador de traslados:", e);
    return null;
  }
});

/**
 * El número junto a «Traslados» en el menú y en el aviso «Traslados» del Inicio (ADR-0328 act. 17, Felipe: «"Te piden"
 * lleva número en el menú desde que llega el pedido»): lo que llega por recibir (`getTrasladosPorAtender`) más lo que
 * otras sedes le pidieron a esta y todavía no sale (`fn_pedidos_por_atender`). La suma es `numeroDelMenuTraslados`.
 * «Para enviar» NO suma aquí (decisión del 2026-10-04): es un paso que la sede se debe a sí misma, y lo que lleva más de
 * 3 días se avisa en su Inicio (`paraEnviarAtrasadas`).
 * Total como su vecina: nunca lanza. `cache()`: el layout y el Inicio lo piden en el mismo request.
 */
export const getNumeroDelMenuTraslados = cache(async (ubicacionId: string, puedeCerrarDiferencia: boolean): Promise<number | null> => {
  const [porRecibir, pedidos] = await Promise.all([getTrasladosPorAtender(ubicacionId, puedeCerrarDiferencia), getPedidosPorAtender(ubicacionId)]);
  return numeroDelMenuTraslados(porRecibir, pedidos);
});

export type LineaTraslado = {
  varianteId: string;
  sku: string;
  referencia: string;
  talla: string | null;
  color: string | null;
  /** El código de barras de la etiqueta (ADR-0239): lo que se escanea y se lee colgado en la prenda. `null` si no tiene. */
  codigo: string | null;
  cantidadEnviada: number | null;
  /** `null` = todavía nadie la contó (la casilla se ve vacía, no en 0). */
  cantidadRecibida: number | null;
  diferencia: number | null;
  /** Esa prenda ya entró al stock (ADR-0239 D-129): no se vuelve a contar. */
  ingresado: boolean;
  /** `#rrggbb`, `null` (no es un color: Estampado…) o `undefined` (no se pudo leer). */
  colorHex: string | null | undefined;
  fotoUrl: string | null;
};

export type TrasladoDetalle = {
  id: string;
  numero: number;
  ubicacionOrigenId: string;
  ubicacionOrigenNombre: string;
  ubicacionDestinoId: string;
  ubicacionDestinoNombre: string;
  estado: string;
  fechaEstimadaLlegada: string | null;
  creadoEn: string;
  /** Cuándo alguien apretó «Confirmar recepción» (desde ADR-0239, contar una casilla ya no lo marca) y cuándo se cerró. */
  confirmadoEn: string | null;
  cerradoEn: string | null;
  nota: string | null;
  notaCierre: string | null;
  creadoPorNombre: string;
  /** Quién confirmó la recepción y quién cerró (con diferencia): el recorrido del detalle dice los dos. */
  confirmadoPorNombre: string | null;
  cerradoPorNombre: string | null;
  /** Dónde se dejó lo que llegó (piso de venta o almacén, ADR-0239 D-131); `null` antes de confirmar o en lo viejo. */
  sububicacionDestinoId: string | null;
  /** Solo de un traslado anulado (ADR-0239 D-132): cuándo, quién y por qué. */
  anuladoEn: string | null;
  anuladoPorNombre: string | null;
  motivoAnulacion: string | null;
  lineas: LineaTraslado[];
  /** Lo contado de más al recibir (ADR-0404): por revisar (fuera del stock) o ya revisado. Vacío si la lectura falla. */
  sobrantes: SobranteTraslado[];
};

type FilaSobrante = {
  id: string;
  variante_id: string;
  cantidad: number;
  estado: string;
  creado_en: string;
  revisado_en: string | null;
  revisado_por: string | null;
  nota_revision: string | null;
};

/** Los sobrantes de un traslado. Decorativo para el resto del pase: si la lectura falla, el pase sale sin la sección (nunca
 *  sin pase) y el error queda en el log. */
async function leerSobrantes(supabase: Cliente, id: string): Promise<FilaSobrante[]> {
  try {
    const { data, error } = await supabase.rpc("fn_sobrantes_de_traslado" as never, { p_transferencia_id: id } as never);
    if (error || !Array.isArray(data)) {
      if (error) console.error("Sobrantes del traslado:", error.message);
      return [];
    }
    return data as FilaSobrante[];
  } catch (e) {
    console.error("Sobrantes del traslado:", e);
    return [];
  }
}

/**
 * La firma vigente de la recepción de un traslado (ADR-0328): quién firmó por última vez un paso de recibir, si fue hoy (lo dice la
 * base, en día de Lima) y si sigue de turno en la sede que recibe. Con ella una terminal sabe ANTES de contar si tiene que preguntar quién recibe o si la base ya lo pone. Es un
 * dato de apoyo: si la función no está todavía en la base o falla, devuelve `null` y la pantalla no adivina (se recibe sin nombre y,
 * si la base lo pide, se pregunta).
 */
export async function getFirmaRecepcion(id: string): Promise<FirmaVigente> {
  const supabase = await createClient();
  const res = await supabase.rpc("fn_traslado_firma_recepcion", { p_transferencia_id: id });
  if (res.error) {
    console.warn(`fn_traslado_firma_recepcion no respondió; la recepción pregunta el nombre solo si la base lo pide. ${res.error.message}`);
    return null;
  }
  const j = res.data;
  if (typeof j !== "object" || j === null || Array.isArray(j)) return null;
  const o = j as { persona_id?: unknown; nombre?: unknown; de_hoy?: unknown; presente?: unknown };
  return {
    personaId: typeof o.persona_id === "string" ? o.persona_id : null,
    nombre: typeof o.nombre === "string" ? o.nombre : null,
    deHoy: o.de_hoy === true,
    // Si ya marcó su salida, la base no hereda su firma: la pantalla pregunta desde ya. Sin el dato, decide la base.
    presente: typeof o.presente === "boolean" ? o.presente : null,
  };
}

/**
 * La fila del traslado, con el nombre de sus dos sedes. `cache()` (ADR-0764): el pase la pide para saber de qué sedes es (y leer sus
 * lugares y sus precios) mientras `getTrasladoDetalle` sigue con las prendas; en la misma petición se lee una vez.
 */
const leerCabeceraDeTraslado = cache(async (id: string) => {
  const supabase = await createClient();
  const res = await supabase
    .from("transferencias")
    .select(
      `id, numero, ubicacion_origen_id, ubicacion_destino_id, estado, fecha_estimada_llegada, created_at, confirmado_en, cerrado_en, nota, nota_cierre, creado_por, confirmado_por, cerrado_por,
       sububicacion_destino_id, anulado_en, anulado_por, motivo_anulacion,
       origen:ubicaciones!transferencias_ubicacion_origen_id_fkey ( nombre ),
       destino:ubicaciones!transferencias_ubicacion_destino_id_fkey ( nombre )`
    )
    .eq("id", id)
    .maybeSingle();
  return exigirOpcional(res, "el traslado");
});

/** De qué sede sale y a cuál llega un traslado; `null` si no existe o esa cuenta no lo ve. Es la misma lectura con que empieza `getTrasladoDetalle`. */
export async function getSedesDelTraslado(id: string): Promise<{ origenId: string; destinoId: string } | null> {
  const t = await leerCabeceraDeTraslado(id);
  return t ? { origenId: t.ubicacion_origen_id, destinoId: t.ubicacion_destino_id } : null;
}

/** El color y la foto de cada prenda del detalle, por variante. */
export type AparienciaDeLineas = ReadonlyMap<string, { colorHex: string | null; fotoUrl: string | null }>;

/**
 * `opciones.apariencia`: de dónde salen el color y la foto de cada prenda. Sin ella, se leen de la base (`getAparienciaVariantes`). El
 * pase de Traslados ya tiene el catálogo entero en la mano (lo lee para escanear) y los saca de ahí: son las mismas tablas con la
 * misma regla (`colores.hex` y `fotoPrincipal`), y era una consulta más por pase. Decorativa en los dos casos: si no llega, la celda
 * cae al nombre del color en texto, nunca tumba la pantalla donde se confirma una recepción.
 */
export async function getTrasladoDetalle(
  id: string,
  opciones: { apariencia?: (varianteIds: string[]) => Promise<AparienciaDeLineas> } = {},
): Promise<TrasladoDetalle | null> {
  const supabase = await createClient();
  const t = await leerCabeceraDeTraslado(id);
  if (!t) return null;

  const ids = Array.from(new Set([t.creado_por, t.confirmado_por, t.cerrado_por, t.anulado_por].filter((x): x is string => !!x)));
  const [lineasRes, nombreRes, filasSobrantes] = await Promise.all([
    supabase.rpc("fn_traslado_lineas", { p_transferencia_id: id }),
    ids.length > 0 ? supabase.rpc("fn_nombres_personas", { p_ids: ids }) : Promise.resolve({ data: [], error: null }),
    leerSobrantes(supabase, id),
  ]);
  const lineas = exigir(lineasRes, "las líneas del traslado");
  const nombres = exigir(nombreRes, "los nombres de quienes enviaron y recibieron");
  const nombre = (pid: string | null) => (pid ? (nombres.find((n) => n.id === pid)?.nombre ?? null) : null);
  // Color y foto de cada prenda, y quién revisó cada sobrante. Decorativos los dos, y no dependen uno del otro: salen juntos
  // (ADR-0764; antes, uno detrás del otro).
  const varianteIds = lineas.map((l) => l.variante_id);
  const [apariencia, revisores] = await Promise.all([
    opciones.apariencia
      ? opciones.apariencia(varianteIds).catch((e: unknown): AparienciaDeLineas => {
          console.error("Traslado: el color y la foto de las prendas:", e);
          return new Map();
        })
      : getAparienciaVariantes(supabase, varianteIds),
    leerNombres(supabase, filasSobrantes.map((f) => f.revisado_por).filter((x): x is string => !!x)),
  ]);

  return {
    id: t.id,
    numero: t.numero,
    ubicacionOrigenId: t.ubicacion_origen_id,
    ubicacionOrigenNombre: t.origen?.nombre ?? "—",
    ubicacionDestinoId: t.ubicacion_destino_id,
    ubicacionDestinoNombre: t.destino?.nombre ?? "—",
    estado: t.estado,
    fechaEstimadaLlegada: t.fecha_estimada_llegada,
    creadoEn: t.created_at,
    confirmadoEn: t.confirmado_en,
    cerradoEn: t.cerrado_en,
    nota: t.nota,
    notaCierre: t.nota_cierre,
    creadoPorNombre: nombre(t.creado_por) ?? "—",
    confirmadoPorNombre: nombre(t.confirmado_por),
    cerradoPorNombre: nombre(t.cerrado_por),
    sububicacionDestinoId: t.sububicacion_destino_id,
    anuladoEn: t.anulado_en,
    anuladoPorNombre: nombre(t.anulado_por),
    motivoAnulacion: t.motivo_anulacion,
    lineas: lineas.map((l) => ({
      varianteId: l.variante_id,
      sku: l.sku,
      referencia: l.referencia,
      talla: l.talla,
      color: l.color,
      codigo: l.codigo ?? null,
      cantidadEnviada: l.cantidad_enviada,
      cantidadRecibida: l.cantidad_recibida,
      diferencia: l.diferencia,
      ingresado: l.ingresado === true,
      colorHex: apariencia.has(l.variante_id) ? apariencia.get(l.variante_id)!.colorHex : undefined,
      fotoUrl: apariencia.get(l.variante_id)?.fotoUrl ?? null,
    })),
    sobrantes: filasSobrantes
      .filter((f) => esEstadoSobrante(f.estado))
      .map((f) => ({
        id: f.id,
        varianteId: f.variante_id,
        cantidad: f.cantidad,
        estado: f.estado as SobranteTraslado["estado"],
        creadoEn: f.creado_en,
        revisadoEn: f.revisado_en,
        revisadoPorNombre: f.revisado_por ? (revisores.get(f.revisado_por) ?? null) : null,
        nota: f.nota_revision,
      })),
  };
}
