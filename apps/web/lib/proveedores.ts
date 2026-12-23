import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { leerMarcas, leerProveedores } from "@/lib/vocabularios";
import { activas } from "@/lib/vocabularios-reglas";
import { exigir, exigirOpcional } from "@/lib/resultado";
import { hoyLima } from "@/lib/fechas-lima";
import { marcasPorProveedor, rubrosConConteo, serie12Meses, esDeServicios, type MarcasDeProveedor, type TipoProveedor } from "@/lib/proveedores-reglas";
import type { PrendaDeProveedor, RendimientoProveedor } from "@/lib/proveedor-prendas-reglas";
import type { PrendaConProveedor } from "@/lib/proveedor-analisis-reglas";
import { celdaDeFila, type CeldaTallaSede } from "@/lib/proveedor-tallas-sedes-reglas";

// Lectura pura (principio del repo: lib/ nunca escribe). Alta, edición y archivo
// pasan por las RPC directo desde el componente cliente (registrar_proveedor /
// actualizar_proveedor / archivar_proveedor,
// 20260914150000_proveedores_administrables.sql).
export type Proveedor = {
  id: string;
  nombre: string;
  ruc: string | null;
  contacto: string | null;
  /** El WhatsApp por el que se pacta el fardo. Desde ADR-0134 ya NO es el Yape: ese es `celular_billetera`. */
  telefono: string | null;
  banco: string | null;
  /** Número de cuenta del banco (texto libre). El interbancario vive en `cci` (ADR-0134). */
  cuenta_bancaria: string | null;
  /** Código de Cuenta Interbancario: 20 dígitos, solo números (ADR-0134). */
  cci: string | null;
  /** El celular al que se yapea/plinea (9 dígitos, sin +51). NO es `telefono`, que es el WhatsApp. */
  celular_billetera: string | null;
  /** Qué app tiene ese celular: `yape`, `plin` o ambas. `null` si no hay billetera. */
  billeteras: string[] | null;
  /** El nombre que muestra el banco/Yape al pagar; quien paga lo compara antes de confirmar. */
  titular_cuenta: string | null;
  activo: boolean;
  /**
   * Lo financiero (facturas, total_facturado, saldo, ultima_compra,
   * facturas_vencidas, facturas_recibidas_completas,
   * facturas_con_recepcion_pendiente, facturas_atrasadas, y desde ADR-0111
   * facturado_12m, saldo_vencido, dias_desde_ultima_compra, entregas_por_recibir)
   * llega `null` si quien pregunta no es líder — corrección de D-27, 2026-09-17
   * (20260917240000_proveedores_lista_indicadores_y_candado_sede.sql). No es
   * "todavía no se cargó": es que a esta persona no le corresponde verlo. El
   * directorio (nombre/ruc/contacto/telefono/banco/cuenta/rubros/plazo/forma
   * de pago) sí es para cualquiera con cuenta.
   */
  facturas: number | null;
  total_facturado: number | null;
  saldo: number | null;
  ultima_compra: string | null;
  facturas_vencidas: number | null;
  facturas_recibidas_completas: number | null;
  facturas_con_recepcion_pendiente: number | null;
  facturas_atrasadas: number | null;
  /** Todo lo que vende (Polos, Casacas…), texto libre; `[]` = sin rubro, nunca null (ADR-0213). */
  rubros: string[];
  /** Mercadería (ropa) o servicios (Entel, luz, agua, alquiler): `proveedores.tipo`, 20261024222000. */
  tipo: TipoProveedor;
  plazo_credito_dias: number | null;
  forma_pago_preferida: string | null;
  /** Facturado en los últimos 12 meses (la lista dejó de mostrar «desde siempre»). */
  facturado_12m: number | null;
  /** Lo que ya venció y sigue sin pagarse. */
  saldo_vencido: number | null;
  dias_desde_ultima_compra: number | null;
  /** Comprobantes vigentes con mercadería aún por llegar. */
  entregas_por_recibir: number | null;
  /** Lo que el proveedor le debe a CAYLA (nota de crédito que superó su deuda); se descuenta al pagar. `null` si no es líder. */
  saldo_favor: number | null;
};

async function leerTipos(supabase: Awaited<ReturnType<typeof createClient>>, soloId?: string): Promise<Map<string, TipoProveedor>> {
  const consulta = supabase.from("proveedores").select("id, tipo");
  const { data, error } = await (soloId ? consulta.eq("id", soloId) : consulta);
  if (error) {
    console.error("[proveedores] no se pudo leer el tipo; se infiere del rubro «Gastos»:", error.message);
    return new Map();
  }
  return new Map((data ?? []).map((f) => [f.id, f.tipo === "servicios" ? "servicios" : "mercaderia"] as const));
}

export async function getProveedores(): Promise<Proveedor[]> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedores"), "el directorio de proveedores");
  // El tipo se lee aparte (la función de la lista no cambia de forma). Secundario: si la base todavía no tiene la columna (20261024222000
  // se pega aparte del despliegue), todos salen como «mercadería» y las reglas caen a «solo Gastos» (esDeServicios).
  const tipos = await leerTipos(supabase);
  // Los `numeric` de Postgres viajan como texto por JSON — se normalizan acá, preservando `null` tal
  // cual (Number(null) da 0, que acá significaría «sin deuda» en vez de «no te corresponde verlo»: son
  // cosas distintas, no se pueden confundir).
  const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));
  return filas.map((p) => ({
    ...p,
    tipo: tipos.get(p.id) ?? (esDeServicios(p) ? "servicios" : "mercaderia"),
    saldo: num(p.saldo),
    total_facturado: num(p.total_facturado),
    facturado_12m: num(p.facturado_12m),
    saldo_vencido: num(p.saldo_vencido),
    dias_desde_ultima_compra: num(p.dias_desde_ultima_compra),
    entregas_por_recibir: num(p.entregas_por_recibir),
    saldo_favor: num(p.saldo_favor),
  }));
}

// Lo facturado por proveedor y mes, últimos 12 meses (fn_proveedores_serie_12m, ADR-0128): la forma
// detrás de «Facturado 12 m». Devuelve, por id de proveedor, doce montos del mes más antiguo al actual;
// un proveedor sin compras en la ventana no aparece (quien la pinta lo trata como doce ceros).
//
// Es un ADORNO de la lista, no un dato del que dependa nada: si la función todavía no existe en la base
// (la migración 20260919150000 se pega en producción aparte del despliegue) o falla, devuelve `null` y
// la lista se pinta igual, sin tendencias — principio 9: una lectura secundaria nunca tumba la pantalla.
// A quien no es líder la base no le devuelve filas.
export async function getProveedoresSerie(): Promise<Record<string, number[]> | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_proveedores_serie_12m");
  if (error) {
    console.error("[proveedores] no se pudo leer la serie mensual; la lista se muestra sin tendencias:", error.message);
    return null;
  }
  const porProveedor = new Map<string, { mes: string; monto: number }[]>();
  for (const f of data ?? []) {
    const filas = porProveedor.get(f.proveedor_id) ?? [];
    filas.push({ mes: f.mes, monto: Number(f.monto) });
    porProveedor.set(f.proveedor_id, filas);
  }
  const hoy = hoyLima();
  return Object.fromEntries([...porProveedor].map(([id, filas]) => [id, serie12Meses(filas, hoy)]));
}

// Las marcas con que se conoce a cada proveedor (ADR-0140): el nombre es la razón social, pero el equipo busca
// por «Kero», no por «Textil Ejemplo SAC». Devuelve, por id de proveedor, sus marcas activas. Lee las mismas dos
// tablas que el catálogo (`marcas` y `marca_proveedores`, abiertas a cualquiera con cuenta), sin RPC ni migración.
//
// Es un ADORNO de la lista, no un dato del que dependa nada: si la lectura falla devuelve `null` y la pantalla se
// pinta igual, sin marcas ni búsqueda por marca — principio 9: una lectura secundaria nunca tumba la pantalla.
// El tope por defecto de PostgREST (`max_rows` en supabase/config.toml).
const TOPE_FILAS = 1000;
const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Los rubros que ya usan los proveedores activos: los botones de «Registrar proveedor» (así «Tela», «tela» y «Telas» no
// terminan siendo tres rubros). Para quien registra desde fuera de Proveedores (Recibir mercadería). Secundaria: si la
// lectura falla devuelve `[]` y el formulario se abre igual, con el rubro escrito a mano.
export async function getRubrosEnUso(): Promise<string[]> {
  try {
    // De la copia guardada de los proveedores (ADR-0765): la misma lista que ya pide quien los elige.
    return rubrosConConteo(activas(await leerProveedores())).map((r) => r.etiqueta);
  } catch (e) {
    unstable_rethrow(e);
    console.error("[proveedores] no se pudieron leer los rubros en uso; el formulario se abre sin sugerencias:", mensajeDe(e));
    return [];
  }
}

export async function getMarcasPorProveedor(): Promise<MarcasDeProveedor | null> {
  const supabase = await createClient();
  const [marcas, resVinculos] = await Promise.all([
    // De la copia guardada de las marcas (ADR-0765). Se lee por páginas: a ella el tope de abajo no la recorta.
    leerMarcas().catch((e: unknown) => {
      unstable_rethrow(e);
      console.error("[proveedores] no se pudieron leer las marcas; la lista se muestra sin ellas:", mensajeDe(e));
      return null;
    }),
    supabase.from("marca_proveedores").select("marca_id, proveedor_id"),
  ]);
  if (!marcas) return null;
  if (resVinculos.error) {
    console.error("[proveedores] no se pudieron leer las marcas; la lista se muestra sin ellas:", resVinculos.error.message);
    return null;
  }
  // PostgREST corta en silencio a TOPE_FILAS (200 OK, sin error): un mapa recortado se vería igual que uno completo y
  // algunos proveedores aparecerían «sin marcas». Es preferible degradar a `null` (que se nota) que mostrar a medias.
  if ((resVinculos.data?.length ?? 0) >= TOPE_FILAS) {
    console.error(`[proveedores] las marcas llegaron al tope de ${TOPE_FILAS} filas; se muestra la lista sin ellas hasta paginar la lectura.`);
    return null;
  }
  return marcasPorProveedor(marcas, resVinculos.data ?? []);
}

// Las cifras de la cabecera de la lista (ADR-0111): activos, deuda total con proveedores,
// concentración (qué parte de la deuda está en un solo proveedor) y quiénes llevan más de 90 días
// sin comprar. Todo `null` para quien no es líder, salvo los conteos del directorio.
export type ResumenProveedores = {
  activos: number;
  desactivados: number;
  deudaTotal: number | null;
  conSaldo: number | null;
  conVencidas: number | null;
  topProveedorId: string | null;
  topProveedorNombre: string | null;
  topPct: number | null;
  top3Pct: number | null;
  sinCompras90d: number | null;
  /** Suma del saldo a favor de todos los proveedores y a cuántos les corresponde. */
  saldoFavorTotal: number | null;
  conSaldoFavor: number | null;
};

export async function getProveedoresResumen(): Promise<ResumenProveedores> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedores_resumen"), "el resumen de proveedores");
  const r = filas[0];
  if (!r) throw new Error("No se pudo leer el resumen de proveedores: la función no devolvió filas.");
  const num = (v: number | string | null | undefined) => (v == null ? null : Number(v));
  return {
    activos: Number(r.activos ?? 0),
    desactivados: Number(r.desactivados ?? 0),
    deudaTotal: num(r.deuda_total),
    conSaldo: num(r.con_saldo),
    conVencidas: num(r.con_vencidas),
    topProveedorId: r.top_proveedor_id,
    topProveedorNombre: r.top_proveedor_nombre,
    topPct: num(r.top_pct),
    top3Pct: num(r.top3_pct),
    sinCompras90d: num(r.sin_compras_90d),
    saldoFavorTotal: num(r.saldo_favor_total),
    conSaldoFavor: num(r.con_saldo_favor),
  };
}

// Ficha de un proveedor (pantalla de detalle,
// 20260917220000_proveedores_rubro_plazo_forma_pago.sql). Consulta directa
// —no RPC—: no agrega nada por encima de la tabla, mismo estilo que
// `getProveedoresActivos()` en compras.ts. `null` si no existe: la página
// hace `notFound()`, no es un error de lectura.
export type ProveedorFicha = {
  id: string;
  /** Mercadería o servicios (20261024222000). */
  tipo: TipoProveedor;
  nombre: string;
  ruc: string | null;
  contacto: string | null;
  telefono: string | null;
  banco: string | null;
  cuenta_bancaria: string | null;
  cci: string | null;
  celular_billetera: string | null;
  billeteras: string[] | null;
  titular_cuenta: string | null;
  activo: boolean;
  rubros: string[];
  plazo_credito_dias: number | null;
  forma_pago_preferida: string | null;
  /** `false` = la base no le entregó los datos bancarios a esta cuenta (no tiene permiso): los seis campos vienen en null por eso, NO
   *  porque el proveedor no tenga cuenta. Las pantallas de pago lo dicen («no puedes verlos»), nunca «no tiene cuenta». */
  bancarios_visibles: boolean;
};

// Los datos bancarios ya no se leen de la tabla (20261013161000, Felipe 2026-10-13): solo los ve quien ve Proveedores, Por
// pagar o Cuentas y dinero, y la base los entrega por `fn_proveedor_datos_bancarios` (cero filas a quien no puede verlos:
// la ficha queda «sin datos para pagar», nunca rota).
const SIN_DATOS_BANCARIOS = { banco: null, cuenta_bancaria: null, cci: null, celular_billetera: null, billeteras: null, titular_cuenta: null };

export async function getProveedor(id: string): Promise<ProveedorFicha | null> {
  const supabase = await createClient();
  const [general, bancarios] = await Promise.all([
    supabase
      .from("proveedores")
      .select("id, nombre, ruc, contacto, telefono, activo, rubros, plazo_credito_dias, forma_pago_preferida")
      .eq("id", id)
      .maybeSingle(),
    supabase.rpc("fn_proveedor_datos_bancarios", { p_proveedor_id: id }),
  ]);
  const generalFicha = exigirOpcional(general, "la ficha del proveedor");
  if (!generalFicha) return null;
  // El tipo se lee aparte y sin tumbar la ficha: si la base todavía no tiene la columna, vale la regla de «solo Gastos».
  const tipoLeido = (await leerTipos(supabase, id)).get(id);
  const ficha = { ...generalFicha, tipo: tipoLeido ?? (esDeServicios(generalFicha) ? ("servicios" as const) : ("mercaderia" as const)) };
  // La web se publica ANTES de pegar la migración (20261013161000): mientras la función no exista en esa base (PGRST202), la cuenta
  // se lee de la tabla como siempre. Nunca `SIN_DATOS_BANCARIOS` por un error: la edición mandaría la cuenta en blanco al guardar
  // y `actualizar_proveedor` borraría la real.
  if (bancarios.error?.code === "PGRST202") {
    const comoAntes = await supabase
      .from("proveedores")
      .select("banco, cuenta_bancaria, cci, celular_billetera, billeteras, titular_cuenta")
      .eq("id", id)
      .maybeSingle();
    return { ...ficha, ...(exigirOpcional(comoAntes, "los datos para pagar del proveedor") ?? SIN_DATOS_BANCARIOS), bancarios_visibles: true };
  }
  // Cero filas = la cuenta no puede verlos (`fn_proveedor_datos_bancarios` no devuelve nada sin permiso); una fila con todo en null =
  // sí puede y el proveedor no tiene cuenta cargada. Son dos cosas distintas y la pantalla las dice distinto.
  const fila = exigir(bancarios, "los datos para pagar del proveedor")[0];
  return { ...ficha, ...(fila ?? SIN_DATOS_BANCARIOS), bancarios_visibles: fila !== undefined };
}

/**
 * Lo que necesita el aviso del Inicio del líder (Felipe 2026-10-13): cuántos proveedores cambiaron su cuenta bancaria en los
 * últimos 7 días y cuál fue el último. `null` si no se pudo leer (el aviso dice «no se pudo leer», nunca «al día»).
 */
export async function getCuentasBancariasCambiadas(): Promise<{
  cambios: number;
  proveedores: number;
  ultimoProveedorId: string | null;
  ultimoProveedor: string | null;
  ultimoEn: string | null;
  primeroEn: string | null;
} | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_cuentas_bancarias_cambiadas", { p_dias: 7 });
  // Sin la migración todavía (PGRST202) no hay historial: nada cambió que se haya podido anotar.
  if (error?.code === "PGRST202") return { cambios: 0, proveedores: 0, ultimoProveedorId: null, ultimoProveedor: null, ultimoEn: null, primeroEn: null };
  if (error || !data || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as { cambios?: number; proveedores?: number; ultimo_proveedor_id?: string | null; ultimo_proveedor?: string | null; ultimo_en?: string | null; primero_en?: string | null };
  return {
    cambios: Number(d.cambios ?? 0),
    proveedores: Number(d.proveedores ?? 0),
    ultimoProveedorId: d.ultimo_proveedor_id ?? null,
    ultimoProveedor: d.ultimo_proveedor ?? null,
    ultimoEn: d.ultimo_en ?? null,
    primeroEn: d.primero_en ?? null,
  };
}

/** Un cambio del CCI, la cuenta, el Yape o el titular (el historial de 20261013161000), del más nuevo al más viejo. */
export type CambioBancario = { campo: string; antes: string | null; despues: string | null; cambiadoPor: string | null; cambiadoEn: string };

/** Los últimos 50 cambios de cuenta de un proveedor. Vacío para quien no puede ver datos bancarios. */
export async function getCambiosBancarios(id: string): Promise<CambioBancario[]> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedor_cambios_bancarios", { p_proveedor_id: id }), "los cambios de cuenta del proveedor");
  return filas.map((f) => ({ campo: f.campo, antes: f.antes, despues: f.despues, cambiadoPor: f.cambiado_por_nombre, cambiadoEn: f.cambiado_en }));
}

// Prenda terminada, vía `compras` (fn_proveedor_metricas_compras,
// 20260917230000_proveedor_metricas_compras_e_insumos.sql). Nunca se suma con
// MetricasInsumos en la pantalla — son negocios distintos aunque compartan
// la misma ficha de proveedor (decisión de Felipe, ver la migración).
//
// Los promedios llegan CON su muestra (ADR-0111): «11 días» de una sola entrega no es una tendencia, y
// la pantalla lo dice. `diasPagoRealPromedio` es `null` con menos de 2 comprobantes pagados por completo.
export type MetricasCompras = {
  facturas_vigentes: number;
  total_facturado: number;
  saldo: number;
  ultima_compra: string | null;
  facturas_vencidas: number;
  facturas_recibidas_completas: number;
  facturas_con_recepcion_pendiente: number;
  facturas_atrasadas: number;
  facturado_12m: number;
  monto_vencido: number;
  /** 0–100: de los comprobantes vigentes, cuántos llegaron completos. `null` sin comprobantes. */
  entregado_completo_pct: number | null;
  dias_entrega_promedio: number | null;
  dias_entrega_muestra: number;
  dias_pago_real_promedio: number | null;
  dias_pago_muestra: number;
};

export async function getProveedorMetricasCompras(id: string): Promise<MetricasCompras> {
  const supabase = await createClient();
  const res = await supabase.rpc("fn_proveedor_metricas_compras", { p_proveedor_id: id });
  // La función devuelve una sola fila (son agregados sin GROUP BY), pero PostgREST igual la entrega como
  // lista de 1 — de ahí el `[0]`. Sus `numeric` viajan como texto, igual que `saldo` en fn_proveedores().
  const f = exigir(res, "las métricas de compras del proveedor")[0];
  const n = (v: number | string | null | undefined) => (v == null ? null : Number(v));
  return {
    facturas_vigentes: Number(f.facturas_vigentes),
    total_facturado: Number(f.total_facturado),
    saldo: Number(f.saldo),
    ultima_compra: f.ultima_compra,
    facturas_vencidas: Number(f.facturas_vencidas),
    facturas_recibidas_completas: Number(f.facturas_recibidas_completas),
    facturas_con_recepcion_pendiente: Number(f.facturas_con_recepcion_pendiente),
    facturas_atrasadas: Number(f.facturas_atrasadas),
    facturado_12m: Number(f.facturado_12m),
    monto_vencido: Number(f.monto_vencido),
    entregado_completo_pct: n(f.entregado_completo_pct),
    dias_entrega_promedio: n(f.dias_entrega_promedio),
    dias_entrega_muestra: Number(f.dias_entrega_muestra ?? 0),
    dias_pago_real_promedio: n(f.dias_pago_real_promedio),
    dias_pago_muestra: Number(f.dias_pago_muestra ?? 0),
  };
}

// Lo que cobra ESTE proveedor por la prenda que más se le compra, compra a compra
// (fn_proveedor_costo_evolucion). Sale de `compra_items`, no de `costo_historial`: ése mezcla
// proveedores. `null` si nunca se le compró nada.
export type EvolucionCosto = { referencia: string; puntos: { fecha: string; documento: string; costo: number }[] };

export async function getProveedorCostoEvolucion(id: string): Promise<EvolucionCosto | null> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedor_costo_evolucion", { p_proveedor_id: id }), "la evolución del costo del proveedor");
  if (filas.length === 0) return null;
  return { referencia: filas[0].referencia, puntos: filas.map((f) => ({ fecha: f.fecha, documento: f.documento, costo: Number(f.costo_unitario) })) };
}

// Unidades devueltas a este proveedor desde cuarentena (ADR-0094).
export type DevolucionesProveedor = { unidades: number; ultima: string | null };

export async function getProveedorDevoluciones(id: string): Promise<DevolucionesProveedor> {
  const supabase = await createClient();
  const f = exigir(await supabase.rpc("fn_proveedor_devoluciones", { p_proveedor_id: id }), "las devoluciones al proveedor")[0];
  return { unidades: Number(f?.unidades ?? 0), ultima: f?.ultima ?? null };
}

// Insumos del Taller (tela/avíos), vía `insumo_lotes`
// (fn_proveedor_metricas_insumos). Hoy `insumo_lotes` está vacía en toda la
// base: ceros esperados, no un bug de esta pantalla.
export type MetricasInsumos = {
  lotes: number;
  total_comprado: number;
  ultima_entrega: string | null;
};

export async function getProveedorMetricasInsumos(id: string): Promise<MetricasInsumos> {
  const supabase = await createClient();
  const res = await supabase.rpc("fn_proveedor_metricas_insumos", { p_proveedor_id: id });
  const fila = exigir(res, "las métricas de insumos del proveedor")[0] as unknown as Omit<MetricasInsumos, "total_comprado"> & {
    total_comprado: string | number;
  };
  return { ...fila, total_comprado: Number(fila.total_comprado) };
}

// Lo que se le compró a ESTE proveedor, prenda por prenda (fn_proveedor_prendas, 20261024221000): unidades y gasto
// salen de las entradas de inventario al costo de la prenda (las líneas de factura mandan cuando existen); lo vendido,
// de las ventas completadas. Solo lectura. Las reglas que lo agrupan y lo interpretan viven en `proveedor-prendas-reglas.ts`.
export async function getProveedorPrendas(id: string): Promise<PrendaDeProveedor[]> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedor_prendas", { p_proveedor_id: id }), "las prendas compradas al proveedor");
  return filas.map((f) => ({
    productoId: f.producto_id,
    referencia: f.referencia,
    codigo: f.codigo,
    marca: f.marca,
    categoria: f.categoria,
    unidadesCompradas: Number(f.unidades_compradas),
    unidadesCompras: Number(f.unidades_compras),
    unidadesSinFactura: Number(f.unidades_sin_factura),
    unidadesCarga: Number(f.unidades_carga),
    unidadesEstimadas: Number(f.unidades_estimadas),
    gasto: Number(f.gasto),
    gastoCompras: Number(f.gasto_compras),
    gastoCarga: Number(f.gasto_carga),
    costoPromedio: f.costo_promedio == null ? null : Number(f.costo_promedio),
    unidadesVendidas: Number(f.unidades_vendidas),
    ingresoVendido: Number(f.ingreso_vendido),
    costoVendido: Number(f.costo_vendido),
    stockActual: Number(f.stock_actual),
    primeraEntrada: f.primera_entrada,
    ultimaVenta: f.ultima_venta,
    conFactura: f.con_factura,
  }));
}

// Las tallas y las sedes de un proveedor (fn_proveedor_tallas_sedes, 20261026193000): una fila por prenda, talla y sede. Las cuentas las hace
// `proveedor-tallas-sedes-reglas.ts`.
export async function getProveedorTallasSedes(id: string): Promise<CeldaTallaSede[]> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedor_tallas_sedes", { p_proveedor_id: id }), "las tallas y las sedes del proveedor");
  return filas.map(celdaDeFila);
}

// El ranking de la lista (fn_proveedores_rendimiento): lo comprado, lo vendido y lo parado de cada proveedor al que se le compró algo.
// Las ventas por día de cada proveedor (fn_proveedores_ventas_diarias, 20261026172000, ADR-0521): la línea chica de cada fila del ranking. Solo
// los días con ventas; la web rellena el resto con cero (`seriesDeVentas`). Misma llave que el rendimiento.
export async function getProveedoresVentasDiarias(dias = 28): Promise<{ proveedor_id: string; dia: string; vendidas: number }[]> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedores_ventas_diarias", { p_dias: dias }), "las ventas por día de los proveedores");
  return filas.map((f) => ({ proveedor_id: f.proveedor_id, dia: f.dia, vendidas: Number(f.vendidas) }));
}

export async function getProveedoresRendimiento(): Promise<RendimientoProveedor[]> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedores_rendimiento"), "el rendimiento de los proveedores");
  return filas.map((f) => ({
    proveedorId: f.proveedor_id,
    nombre: f.nombre,
    esTaller: f.es_taller,
    prendas: Number(f.prendas),
    unidadesCompradas: Number(f.unidades_compradas),
    unidadesCompras: Number(f.unidades_compras),
    unidadesSinFactura: Number(f.unidades_sin_factura),
    unidadesCarga: Number(f.unidades_carga),
    unidadesEstimadas: Number(f.unidades_estimadas),
    gasto: Number(f.gasto),
    gastoCompras: Number(f.gasto_compras),
    gastoCarga: Number(f.gasto_carga),
    unidadesVendidas: Number(f.unidades_vendidas),
    ingresoVendido: Number(f.ingreso_vendido),
    costoVendido: Number(f.costo_vendido),
    plataEnStock: Number(f.plata_en_stock),
    prendasSinVenta: Number(f.prendas_sin_venta),
    plataSinVenta: Number(f.plata_sin_venta),
    // Con la base de antes de 20261024234000 estas dos no llegan: el veredicto no puede medir el ritmo y cae a lo demás (no se rompe nada).
    primeraEntrada: f.primera_entrada ?? null,
    unidadesEnEstantes: Number(f.unidades_en_estantes ?? 0),
  }));
}

// Todas las prendas de todos los proveedores (fn_proveedores_prendas): la materia prima del análisis «Lo que quizá no ves».
export async function getProveedoresPrendas(): Promise<PrendaConProveedor[]> {
  const supabase = await createClient();
  const filas = exigir(await supabase.rpc("fn_proveedores_prendas"), "las prendas compradas a los proveedores");
  return filas.map((f) => ({
    proveedorId: f.proveedor_id,
    proveedorNombre: f.proveedor,
    esTaller: f.es_taller,
    productoId: f.producto_id,
    referencia: f.referencia,
    codigo: f.codigo,
    marca: f.marca,
    categoria: f.categoria,
    unidadesCompradas: Number(f.unidades_compradas),
    unidadesCompras: Number(f.unidades_compras),
    unidadesSinFactura: Number(f.unidades_sin_factura),
    unidadesCarga: Number(f.unidades_carga),
    unidadesEstimadas: Number(f.unidades_estimadas),
    gasto: Number(f.gasto),
    gastoCompras: Number(f.gasto_compras),
    gastoCarga: Number(f.gasto_carga),
    costoPromedio: f.costo_promedio == null ? null : Number(f.costo_promedio),
    unidadesVendidas: Number(f.unidades_vendidas),
    ingresoVendido: Number(f.ingreso_vendido),
    costoVendido: Number(f.costo_vendido),
    stockActual: Number(f.stock_actual),
    primeraEntrada: f.primera_entrada,
    ultimaVenta: f.ultima_venta,
    conFactura: f.con_factura,
  }));
}

// Lo que se le PAGA a un proveedor de servicios (Entel, luz, agua, alquiler): los comprobantes de gasto
// (fn_proveedor_servicio_resumen, 20261024222000). Las métricas de mercadería no los cuentan.
export type ResumenServicio = {
  comprobantes: number;
  total: number;
  total12m: number;
  mesesConPago12m: number;
  saldo: number;
  vencido: number;
  ultimaFecha: string | null;
  meses: { mes: string; monto: number }[];
  ultimos: { id: string; documento: string | null; fecha: string; total: number; saldo: number; estado: string }[];
};

export async function getProveedorServicioResumen(id: string): Promise<ResumenServicio> {
  const supabase = await createClient();
  const f = exigir(await supabase.rpc("fn_proveedor_servicio_resumen", { p_proveedor_id: id }), "lo que se le paga al proveedor") as unknown as Record<string, unknown>;
  const n = (v: unknown) => Number(v ?? 0);
  const lista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    comprobantes: n(f.comprobantes),
    total: n(f.total),
    total12m: n(f.total_12m),
    mesesConPago12m: n(f.meses_con_pago_12m),
    saldo: n(f.saldo),
    vencido: n(f.vencido),
    ultimaFecha: (f.ultima_fecha as string | null) ?? null,
    meses: lista<{ mes: string; monto: unknown }>(f.meses).map((m) => ({ mes: m.mes, monto: n(m.monto) })),
    ultimos: lista<{ id: string; documento: string | null; fecha: string; total: unknown; saldo: unknown; estado: string }>(f.ultimos).map((u) => ({ ...u, total: n(u.total), saldo: n(u.saldo) })),
  };
}
