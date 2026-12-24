import { createClient } from "@/lib/supabase/server";
import { RPC_OFERTAS_DE_LA_SEDE, leerOfertasDeLaSede } from "@/lib/reparto-taller-reglas";
import { recibirContandoDisponible } from "@/lib/recepcion-conteo";
import { getCajaAbierta, getVentasMismaHoraSemanaAnterior } from "@/lib/caja";
import { getUbicaciones } from "@/lib/ubicaciones";
import { getParametrosCaja } from "@/lib/configuracion";
import { hoyLima } from "@/lib/fechas-lima";
import { getAliadasConCuenta } from "@/lib/cuenta-claure";
import { quienDeVarias } from "@/lib/empresas-aliadas-reglas";
import { fuenteVentasDeHoy, leerClaureDeHoy, nombreDiaLima, semanaSinClaure, sinClaure } from "@/lib/inicio-reglas";
import { armarEquipo, resumirApartados, type FuentesAvisos, type MiembroEquipo } from "@/lib/inicio-avisos";
import { armarMiMeta, rangoDeMiLectura, type MiMeta } from "@/lib/mi-meta-reglas";
import { getApartadosAbiertos } from "@/lib/apartados";
import { getDeudaPorVencimiento } from "@/lib/compras-indicadores";
import { getAvisoPerdidas } from "@/lib/perdidas";
import { DIAS_AVISO_DANADA } from "@/lib/danadas-arreglo";
import type { ClaveModulo } from "@/lib/modulos";
import { getPedidosPorAtender, leerParaEnviar, leerPedidosConCliente } from "@/lib/pedidos-entre-sedes";
import { paraEnviarAtrasadas } from "@/lib/para-enviar-reglas";
import { ahoraSinRespuesta, leAvisaSinRespuesta, pedidosSinRespuesta, textoSinRespuesta } from "@/lib/pedidos-por-atender-reglas";
import { resumenParaElInicio } from "@/lib/pedidos-con-cliente-reglas";
import { getCuentasBancariasCambiadas } from "@/lib/proveedores";
import { getIgvEnEspera } from "@/lib/igv-en-espera";
import { getPlanillaParaElInicio } from "@/lib/cuentas-dinero";
import { RPC_COMPRAS_POR_DEFINIR, leerPorDefinir, type ModeloPorDefinir } from "@/lib/por-definir-reglas";

// Lecturas del bloque «Hoy» del Inicio. La líder reutiliza las MISMAS fuentes que Caja (`fn_ventas_del_dia`,
// `getVentasMismaHoraSemanaAnterior`, `fn_parametros_caja` — antes `ubicaciones.meta_venta_diaria`) para que las dos pantallas nunca
// discrepen en qué es «hoy» (docs/datos/11-KPIS.md, «Qué lo rompe» a: dos fuentes que nada obliga a cuadrar). Una integrante
// lee `fn_mis_ventas_del_dia`: solo lo que ella atendió, no el día de toda la tienda (`fuenteVentasDeHoy`).
//
// Cada pieza falla POR SEPARADO y devuelve null: «Hoy» es un dato secundario del que nadie decide plata
// mirando un solo número, pero un cero mudo sí engañaría — por eso la pantalla distingue «0 ventas» de
// «no se pudo leer». Sin `exigir`: si una pieza cae, las demás se muestran igual.

export type HoyDeLaSede = {
  /** null = no se pudo leer (no es lo mismo que «cerrada»). */
  cajaAbierta: boolean | null;
  /** El `total` de cada venta del día: las de TODA la sede para la líder, solo las que atendió ella para una integrante
   *  (`fuenteVentasDeHoy`). null = falló. */
  totales: number[] | null;
  /** Solo la líder ve el comparativo y la meta: son cifras de toda la sede. null = no aplica o falló. */
  semanaAnterior: number | null;
  metaVentaDiaria: number | null;
  /** Cuánto de lo vendido hoy es de una aliada y se dejó fuera de `totales` y de la comparación (solo la líder; 0 si la sede no tiene). ADR-0560, ADR-0683. */
  deClaure: number;
  /** Cómo se nombra a las aliadas en la nota («CLAURE», o «las empresas aliadas» si hay varias). */
  nombreAliadas: string;
  /** «viernes»: el día de hoy en Lima, para decir «vs. viernes pasado». Se calcula acá (no en el componente) porque
   *  `Date.now()` es impuro y un componente no debe llamarlo. */
  nombreDia: string;
};

export async function tolerarLectura<T>(que: string, leer: () => Promise<T>): Promise<T | null> {
  try {
    return await leer();
  } catch (e) {
    console.error(`Inicio · no se pudo leer ${que}:`, e);
    return null;
  }
}

export async function getHoyDeLaSede(ubicacionId: string, esLider: boolean): Promise<HoyDeLaSede> {
  const supabase = await createClient();
  const [caja, ventas, claure, semanaAnterior, ubicaciones, parametros, aliadas] = await Promise.all([
    // `getCajaAbierta` devuelve null cuando NO hay caja abierta: no es un fallo. Un fallo real (lanza) se vuelve null
    // acá, y por eso se separan: abierta = true, cerrada = false, no se pudo leer = null.
    getCajaAbierta(ubicacionId).then(
      (caja): boolean | null => caja !== null,
      (e): boolean | null => {
        console.error("Inicio · no se pudo leer la caja:", e);
        return null;
      }
    ),
    tolerarLectura("las ventas de hoy", async () => {
      // Sin caer al día de la tienda si la función personal no existe todavía: el número de otra persona sería peor que ninguno.
      const res =
        fuenteVentasDeHoy(esLider) === "fn_ventas_del_dia"
          ? await supabase.rpc("fn_ventas_del_dia", { p_ubicacion_id: ubicacionId })
          : await supabase.rpc("fn_mis_ventas_del_dia");
      if (res.error) throw new Error(res.error.message);
      return (res.data ?? []).map((v) => ({ id: v.venta_id, total: Number(v.total) }));
    }),
    // Lo de CLAURE que Caja sí cuenta y el «Hoy» no (ADR-0560, 6a). Si no se puede leer, el «Hoy» sale como antes, con todo lo cobrado: es un dato de apoyo.
    esLider
      ? tolerarLectura("lo de CLAURE de hoy", async () => {
          const res = await supabase.rpc("fn_claure_de_hoy" as never, { p_ubicacion_id: ubicacionId } as never);
          if (res.error) throw new Error(res.error.message);
          return leerClaureDeHoy(res.data);
        })
      : Promise.resolve(null),
    esLider ? tolerarLectura("las ventas de la semana pasada", () => getVentasMismaHoraSemanaAnterior(ubicacionId)) : Promise.resolve(null),
    esLider ? tolerarLectura("la meta de la sede", () => getUbicaciones()) : Promise.resolve(null),
    // La meta de hoy con las campañas (ADR-0195 F1): la misma regla que Caja. `null` = base sin fn_parametros_caja.
    esLider ? getParametrosCaja(ubicacionId, hoyLima()) : Promise.resolve(null),
    esLider ? getAliadasConCuenta() : Promise.resolve(null),
  ]);

  // Solo la líder lee el día de toda la sede (donde está lo de CLAURE): una integrante lee lo que ella atendió.
  const deCasa = ventas === null ? null : esLider ? sinClaure(ventas, claure) : { totales: ventas.map((v) => v.total), excluido: 0 };

  return {
    cajaAbierta: caja,
    totales: deCasa === null ? null : deCasa.totales,
    deClaure: deCasa === null ? 0 : deCasa.excluido,
    nombreAliadas: quienDeVarias(aliadas).nombre,
    semanaAnterior: esLider ? semanaSinClaure(semanaAnterior, claure) : semanaAnterior,
    metaVentaDiaria: parametros ? parametros.meta : (ubicaciones?.find((u) => u.id === ubicacionId)?.metaVentaDiaria ?? null),
    nombreDia: nombreDiaLima(Date.now()),
  };
}

/**
 * Mi meta (ADR-0325): SU meta de hoy y del mes y SUS ventas de cada día, para el Inicio de una integrante. Todo por funciones de
 * «solo lo mío» (`fn_mi_meta`, `fn_mis_ventas_por_dia`): nunca lo de otra persona. `null` = no hay nada que mostrar: la tienda no
 * tiene meta cargada, ella no tiene horas ni asistencia, la base todavía no tiene las funciones o no respondió; en cualquiera de esos
 * casos el Inicio queda como estaba, sin «0 %» ni cifras inventadas (principio 9: una lectura secundaria no tumba la pantalla).
 */
export async function getMiMeta(): Promise<MiMeta | null> {
  return tolerarLectura("su meta", async () => {
    const supabase = await createClient();
    const hoy = hoyLima();
    const { desde, hasta } = rangoDeMiLectura(hoy);
    const [meta, ventas] = await Promise.all([
      supabase.rpc("fn_mi_meta"),
      supabase.rpc("fn_mis_ventas_por_dia", { p_desde: desde, p_hasta: hasta }),
    ]);
    if (meta.error) throw new Error(meta.error.message);
    if (ventas.error) throw new Error(ventas.error.message);
    return armarMiMeta(hoy, meta.data ?? [], ventas.data ?? []);
  });
}

// ── «Te toca» y «Equipo de hoy» (spike docs/maquetas/inicio-movil-roles-2026-09/, Felipe 2026-09-26) ─────────────────
// Cada cola se lee SOLO si quien mira ve su módulo (ADR-0161): lo que no le toca viene `undefined` y el aviso no
// existe. Cada una falla sola y vuelve `null` («no se pudo leer»), nunca un 0. Las reglas viven en `inicio-avisos.ts`.

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Cuenta filas sin traerlas. `null` si falla. */
export async function contar(que: string, consulta: PromiseLike<{ count: number | null; error: { message: string } | null }>): Promise<number | null> {
  return tolerarLectura(que, async () => {
    const { count, error } = await consulta;
    if (error) throw new Error(error.message);
    return count ?? 0;
  });
}

type CuentaDelInicio = { ubicacionId: string; sedePropiaId: string | null; esLider: boolean; esTerminal: boolean; ve: (m: ClaveModulo) => boolean; pagaCompras: boolean };
/** Lo que el Inicio ya leyó por su cuenta (el número de Traslados, que comparte con el menú, y las tres colas del líder). */
type FuentesYaLeidas = Omit<FuentesAvisos, "apartados" | "devoluciones" | "pedidos" | "conteoAbierto" | "porPagar" | "perdidas" | "danadasViejas" | "pedidosSinRespuesta" | "pedidosCliente" | "paraEnviar" | "recibidoPorTerminar" | "prendasSinLlegar" | "planillaSalidas" | "porDefinir" | "ofertasTaller">;

/**
 * Todo lo que alimenta «Te toca». `base` puede llegar como PROMESA: las lecturas de aquí no dependen de esas cuentas (solo se juntan
 * al final), así que arrancan ya, a la par, en vez de esperar a que respondan (ADR-0765: una ronda menos antes de dibujar el Inicio).
 * Si `base` falla, falla esto, igual que antes.
 */
export function getFuentesAvisos(cuenta: CuentaDelInicio, base: FuentesYaLeidas | Promise<FuentesYaLeidas>): Promise<FuentesAvisos> {
  // Las dos promesas se juntan en la misma línea en que nacen: ninguna queda sin quien la espere si la otra falla primero.
  return Promise.all([base, leerAvisosDeLaSede(cuenta)]).then(([yaLeidas, deLaSede]) => ({ ...yaLeidas, ...deLaSede }));
}

/** Las lecturas de «Te toca» que dependen solo de la cuenta y de su sede. Cada una falla sola (ver arriba). */
async function leerAvisosDeLaSede(cuenta: CuentaDelInicio) {
  const supabase: Supabase = await createClient();
  const { ubicacionId, ve } = cuenta;
  const [apartados, devoluciones, pedidos, conteoAbierto, porPagar, perdidas, danadasViejas, pedidosSinRespuestaLeidos, pedidosCliente, paraEnviar, cuentasBancarias, recibidoPorTerminar, igv, planillaLeida, porDefinir, ofertasTaller] = await Promise.all([
    ve("apartados")
      ? tolerarLectura("los apartados", async () => resumirApartados(await getApartadosAbiertos(ubicacionId, { esTerminal: cuenta.esTerminal }), hoyLima()))
      : undefined,
    ve("devoluciones")
      ? contar("las devoluciones pendientes", supabase.from("devoluciones").select("id", { count: "exact", head: true }).eq("ubicacion_id", ubicacionId).eq("estado", "pendiente"))
      : undefined,
    // Solo «buscó y no había»: «se la probó y no la llevó» (misma tabla, ADR-0288 D-6) es demanda, no un pedido que alguien espera.
    ve("vender")
      ? contar("los pedidos no atendidos", supabase.from("pedidos_no_atendidos").select("id", { count: "exact", head: true }).eq("ubicacion_id", ubicacionId).eq("resuelto", false).eq("motivo", "no_habia_talla"))
      : undefined,
    ve("conteos")
      ? contar("el conteo abierto", supabase.from("conteos").select("id", { count: "exact", head: true }).eq("ubicacion_id", ubicacionId).eq("estado", "abierto")).then((n) => (n === null ? null : n > 0))
      : undefined,
    ve("por_pagar") && cuenta.pagaCompras
      ? tolerarLectura("lo que vence por pagar", async () => {
          const tramos = await getDeudaPorVencimiento();
          const de = (t: string) => tramos.find((x) => x.tramo === t) ?? { comprobantes: 0, monto: 0 };
          return { vencidas: de("vencida").comprobantes, montoVencido: de("vencida").monto, semana: de("0_7").comprobantes, montoSemana: de("0_7").monto };
        })
      : undefined,
    // ADR-0328 act. 14: «se repite», solo del líder y con el módulo de la pestaña a la que lleva (Movimientos).
    cuenta.esLider && ve("movimientos") ? tolerarLectura("las pérdidas que se repiten", () => getAvisoPerdidas(ubicacionId)) : undefined,
    // ADR-0564: las dañadas que llevan 7 días o más sin que nadie las saque a arreglar ni decida: solo del líder, en el Inicio de su sede, y con
    // el módulo de la pantalla a la que lleva (Existencias).
    cuenta.esLider && ve("existencias") ? tolerarLectura("las dañadas sin decidir", () => contarDanadasViejasDeSede(supabase, ubicacionId)) : undefined,
    // ADR-0328 act. 17: a las 48 h sin respuesta, aviso a los líderes de las DOS sedes (la que pidió y la que debe enviar),
    // cada uno en el Inicio de SU sede (decisión del 2026-10-04: «los que tienen esa sede»; un líder parado en otra no lo
    // recibe por ella). El Admin los ve todos en el Observatorio.
    leAvisaSinRespuesta(cuenta, ubicacionId)
      ? getPedidosPorAtender(ubicacionId).then((filas) => {
          if (filas === null) return null;
          const ahoraIso = new Date().toISOString();
          const s = pedidosSinRespuesta(filas, ahoraIso);
          return { tePiden: s.tePiden.length, pediste: s.pediste.length, detalle: textoSinRespuesta(s, ahoraIso), ahora: ahoraSinRespuesta(s) };
        })
      : undefined,
    // ADR-0328 act. 17 (decisión del 2026-10-04): lo que la tienda pidió para un cliente y hay que avisarle (llegó o no va a
    // llegar) y por qué pedidos hay que preguntar si siguen en pie (7 días). Para quien ve Vender: el aviso lleva a su franja.
    ve("vender") ? leerPedidosConCliente(ubicacionId).then((p) => (p === null ? null : resumenParaElInicio(p, new Date().toISOString()))) : undefined,
    // ADR-0328 act. 17 (decisión del 2026-10-04): lo subido «para enviar» que lleva más de 3 días, en el Inicio de esa sede
    // (para quien ve Traslados, donde está la lista y «Armar el envío»). No suma al número del menú.
    ve("traslados") ? leerParaEnviar(ubicacionId).then((f) => (f === null ? null : paraEnviarAtrasadas(f, new Date().toISOString()))) : undefined,
    // Felipe 2026-10-13: el aviso de cuentas bancarias que cambiaron es para el líder, y lleva a Proveedores.
    cuenta.esLider && ve("proveedores") ? getCuentasBancariasCambiadas() : undefined,
    // ADR-0393 (decisión 4): lo recibido que todavía no está en el stock, para quien ve Recibir. Si la base todavía no cuenta primero
    // (sin sus migraciones), el aviso no existe; si no responde, «no se pudo leer».
    ve("recibir") ? recibirContandoDisponible(ubicacionId).then((r) => (r.disponible ? r.pendientes : undefined)) : undefined,
    // ADR-0362 fase 5b, actividad 4: el IGV de lo que no llegó. Una lectura para los dos avisos; la base manda nula la parte que no le
    // toca a quien mira. Sin la función (la base sin su migración), los avisos no existen.
    ve("proveedores") ? tolerarLectura("el IGV en espera", () => getIgvEnEspera()) : undefined,
    // ADR-0567: la planilla que Dynamic pagó y no dice de qué banco salió, para el líder que ve Cuentas y dinero. Sin nada que registrar (o sin
    // la función en la base), el aviso no existe.
    cuenta.esLider && ve("cuentas_dinero") ? tolerarLectura("la planilla por registrar", () => getPlanillaParaElInicio()) : undefined,
    // ADR-0660: lo que espera su categoría o su precio, para quien lo define en «Revisar compras». Sin la función (la base sin su migración),
    // el aviso no existe; si no responde, «no se pudo leer».
    ve("fondos") ? leerPorDefinirParaElInicio(supabase) : undefined,
    // ADR-0738 (7a): lo que el Taller le ofrece a esta tienda y espera respuesta, para quien ve Traslados (ahí se responde). Sin la función en la
    // base, el aviso no existe; si no responde, «no se pudo leer».
    ve("traslados") ? leerOfertasDelTallerParaElInicio(supabase, ubicacionId) : undefined,
  ]);
  const planillaSalidas = planillaLeida === null ? null : (planillaLeida ?? undefined);
  const prendasSinLlegar =
    !ve("proveedores") || igv === undefined ? undefined
      : igv === null ? null
        : igv.faltantes
          ? { prendas: igv.faltantes.prendas, facturas: igv.faltantes.facturas, igv: igv.faltantes.igv, proveedores: igv.faltantes.proveedores, proveedorId: igv.faltantes.proveedorId }
          : undefined;
  return { apartados, devoluciones, pedidos, conteoAbierto, porPagar, perdidas, danadasViejas, pedidosSinRespuesta: pedidosSinRespuestaLeidos, pedidosCliente, paraEnviar, cuentasBancarias, recibidoPorTerminar, prendasSinLlegar, planillaSalidas, porDefinir, ofertasTaller };
}

/** ADR-0738 (7a): cuántas ofertas del Taller esperan respuesta en esta tienda y cuántas prendas suman. `undefined` sin la función en la base. */
async function leerOfertasDelTallerParaElInicio(supabase: Supabase, ubicacionId: string): Promise<{ ofertas: number; prendas: number } | null | undefined> {
  const { data, error } = (await supabase.rpc(RPC_OFERTAS_DE_LA_SEDE as never, { p_ubicacion_id: ubicacionId } as never)) as unknown as {
    data: unknown;
    error: { code?: string; message: string } | null;
  };
  if (error) {
    if (error.code === "PGRST202") return undefined;
    console.error(`Inicio · no se pudo leer lo que ofrece el Taller: ${error.message}`);
    return null;
  }
  const ofertas = leerOfertasDeLaSede(data);
  return ofertas === null ? null : { ofertas: ofertas.length, prendas: ofertas.reduce((a, o) => a + o.total, 0) };
}

/** ADR-0660: `fn_compras_por_definir`, para el aviso. `undefined` si la base todavía no tiene la función; `null` si no respondió. */
async function leerPorDefinirParaElInicio(supabase: Supabase): Promise<ModeloPorDefinir[] | null | undefined> {
  const { data, error } = (await supabase.rpc(RPC_COMPRAS_POR_DEFINIR as never)) as unknown as { data: unknown; error: { code?: string; message: string } | null };
  if (error) {
    if (error.code === "PGRST202") return undefined;
    console.error(`Inicio · no se pudo leer lo que espera definirse: ${error.message}`);
    return null;
  }
  return leerPorDefinir(data);
}

/**
 * Cuántas dañadas de la sede llevan `DIAS_AVISO_DANADA` días o más en la cuarentena SIN haber salido a arreglar (ADR-0564). Sin la columna de la
 * salida (la web publicada antes que su migración) cuenta todas las de ese tiempo; lanza solo si la base de verdad no responde.
 */
async function contarDanadasViejasDeSede(supabase: Supabase, ubicacionId: string): Promise<number> {
  const limite = new Date(Date.now() - DIAS_AVISO_DANADA * 86_400_000).toISOString();
  const base = () => supabase.from("prendas_danadas").select("id", { count: "exact", head: true }).eq("ubicacion_id", ubicacionId).eq("estado", "en_cuarentena").lte("created_at", limite);
  const con = await base().is("en_arreglo_desde", null);
  if (!con.error) return con.count ?? 0;
  if (con.error.code !== "42703") throw new Error(con.error.message);
  const sin = await base();
  if (sin.error) throw new Error(sin.error.message);
  return sin.count ?? 0;
}

/** Lo que entrega `fn_actividad` por llamada (su tope duro) y cuántas llamadas como máximo se hacen para recorrer el día (2.000 filas). */
const FILAS_DE_ACTIVIDAD = 200;
const PAGINAS_DE_ACTIVIDAD = 10;

/** Quién está hoy en la sede (asistencia de Dynamic) y, si la cuenta ve la actividad (ADR-0207), qué hizo cada una. */
export async function getEquipoDeHoy(ubicacionId: string, veActividad: boolean): Promise<MiembroEquipo[] | null> {
  const supabase: Supabase = await createClient();
  const [turno, actividad] = await Promise.all([
    tolerarLectura("quién está de turno", async () => {
      const res = await supabase.rpc("fn_asesoras_de_turno", { p_ubicacion_id: ubicacionId });
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    }),
    veActividad
      ? tolerarLectura("la actividad de hoy", async () => {
          // Desde la medianoche de Lima (UTC−5 fijo, como `nombreDiaLima`).
          const desde = new Date(`${hoyLima()}T05:00:00Z`).toISOString();
          // `fn_actividad` entrega 200 filas como máximo por llamada y TRU ya tuvo días de 245: con una sola, las ventas y el monto de cada
          // asesora salían de menos en un día intenso (se perdía lo de la mañana). Se recorre el día con su cursor (`p_antes_at`, `p_antes_id`).
          const filas: (Parameters<typeof armarEquipo>[1] & object)[number][] = [];
          let antes: { ocurrio_at: string; id: number } | null = null;
          for (let pagina = 0; pagina < PAGINAS_DE_ACTIVIDAD; pagina++) {
            const res = (await supabase.rpc(
              "fn_actividad" as never,
              { p_ubicacion_id: ubicacionId, p_desde: desde, p_limite: FILAS_DE_ACTIVIDAD, p_antes_at: antes?.ocurrio_at ?? null, p_antes_id: antes?.id ?? null } as never,
            )) as unknown as { data: { ocurrio_at: string; id: number }[] | null; error: { message: string } | null };
            if (res.error) throw new Error(res.error.message);
            const lote = res.data ?? [];
            filas.push(...(lote as unknown as typeof filas));
            if (lote.length < FILAS_DE_ACTIVIDAD) break;
            antes = lote[lote.length - 1];
          }
          return filas as Parameters<typeof armarEquipo>[1] & object;
        })
      : Promise.resolve(null),
  ]);
  if (turno === null && actividad === null) return null;
  return armarEquipo(turno ?? [], actividad);
}
