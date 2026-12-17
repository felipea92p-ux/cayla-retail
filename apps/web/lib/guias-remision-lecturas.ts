// Rutas relativas (sin `@/`): lo prueba `transmitir-guia.test.ts` en vitest, que no tiene el alias.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@cayla-retail/database";
import type { GuiaRemision } from "./guias-remision-reglas";

// Las lecturas de la guía de remisión de un traslado (ADR-0745): lo que la pantalla pide a la base. La base decide quién ve qué: la sede
// que envía y los líderes leen la guía; la que recibe no (cuenta a ciegas, ADR-0239). Aquí no se reintenta nada ni se esconde un fallo:
// quien llama decide qué hacer con `error`.
//
// Los tipos generados todavía no conocen estas funciones (nacieron en 20261215200000): se llaman por `rpcLibre`. Cuando se regeneren, se quita.

export type Cliente = SupabaseClient<Database, "retail">;
export type ErrorRpc = { code?: string; hint?: string; message: string } | null;
type RpcLibre = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: ErrorRpc }>;
export const rpcLibre = (c: Cliente): RpcLibre => c.rpc.bind(c) as unknown as RpcLibre;

/** La guía de un traslado tal como la ve quien la pide, o null si no tiene (o si esa cuenta no puede verla). */
export async function leerGuiaDelTraslado(supabase: Cliente, transferenciaId: string): Promise<{ guia: GuiaRemision | null; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_guia_del_traslado", { p_transferencia_id: transferenciaId });
  if (error) return { guia: null, error: error.message };
  const filas = (data as GuiaRemision[] | null) ?? [];
  return { guia: filas[0] ?? null, error: null };
}

/** Una empresa de transporte que se ofrece en la hoja de la guía. */
export type TransportistaOpcion = {
  ruc: string;
  razon_social: string;
  numero_registro_mtc: string | null;
  numero_autorizacion: string | null;
  codigo_entidad_autorizadora: string | null;
  predeterminado: boolean;
};

/** Los transportistas activos, el predeterminado primero. Si la lectura falla, la lista llega vacía y `error` dice por qué. */
export async function leerTransportistas(supabase: Cliente): Promise<{ transportistas: TransportistaOpcion[]; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_transportistas_para_guia");
  if (error) return { transportistas: [], error: error.message };
  return { transportistas: (data as TransportistaOpcion[] | null) ?? [], error: null };
}

/** Un traslado que salió y todavía no tiene guía. */
export type TrasladoSinGuia = { transferencia_id: string; numero: number; ubicacion_origen_id: string; ubicacion_destino_id: string; created_at: string };

export async function leerTrasladosSinGuia(supabase: Cliente): Promise<{ traslados: TrasladoSinGuia[]; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_traslados_sin_guia");
  if (error) return { traslados: [], error: error.message };
  return { traslados: (data as TrasladoSinGuia[] | null) ?? [], error: null };
}

/** Una guía por su id (con traslado o sin él), o null si no existe o esa cuenta no puede verla (ADR-0748). */
export async function leerGuia(supabase: Cliente, guiaId: string): Promise<{ guia: GuiaRemision | null; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_guia_remision", { p_guia_id: guiaId });
  if (error) return { guia: null, error: error.message };
  const filas = (data as GuiaRemision[] | null) ?? [];
  return { guia: filas[0] ?? null, error: null };
}

/** Una fila de la lista de guías. `traslado_numero` es null en una guía sin traslado. */
export type GuiaEnLista = {
  id: string;
  serie: string;
  numero: number;
  estado: GuiaRemision["estado"];
  entorno_transmision: GuiaRemision["entorno_transmision"];
  fecha_emision: string;
  modalidad_transporte: GuiaRemision["modalidad_transporte"];
  transferencia_id: string | null;
  traslado_numero: number | null;
  origen: string;
  destino: string;
  unidades: number;
  created_at: string;
};

export async function leerGuias(supabase: Cliente, limite = 100): Promise<{ guias: GuiaEnLista[]; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_guias_remision", { p_limite: limite });
  if (error) return { guias: [], error: error.message };
  return { guias: (data as GuiaEnLista[] | null) ?? [], error: null };
}

/** Un vehículo propio que se ofrece en la hoja (transporte privado). */
export type VehiculoOpcion = { placa: string; descripcion: string | null; categoria_m1_l: boolean };
/** Quien maneja el vehículo propio. */
export type ConductorOpcion = { numero_documento: string; tipo_documento: string; nombres: string; apellidos: string; licencia: string };

export async function leerVehiculosYConductores(
  supabase: Cliente,
): Promise<{ vehiculos: VehiculoOpcion[]; conductores: ConductorOpcion[]; error: string | null }> {
  const [v, c] = await Promise.all([rpcLibre(supabase)("fn_vehiculos_para_guia"), rpcLibre(supabase)("fn_conductores_para_guia")]);
  return {
    vehiculos: (v.data as VehiculoOpcion[] | null) ?? [],
    conductores: (c.data as ConductorOpcion[] | null) ?? [],
    error: v.error?.message ?? c.error?.message ?? null,
  };
}

/** Una sede que puede salir o llegar en una guía (tiene dirección, ubigeo y código de establecimiento). `serie` null: no puede enviar guías. */
export type SedeParaGuia = { ubicacion_id: string; nombre: string; tipo: string; ubigeo: string; serie: string | null; puede_enviar: boolean };

export async function leerSedesParaGuia(supabase: Cliente): Promise<{ sedes: SedeParaGuia[]; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_sedes_para_guia");
  if (error) return { sedes: [], error: error.message };
  return { sedes: (data as SedeParaGuia[] | null) ?? [], error: null };
}

/** Las categorías que se declaran en una guía sin traslado (Felipe 2026-12-16: SUNAT no pide el modelo, basta la categoría). */
export type CategoriaParaGuia = { id: string; nombre: string; prefijo: string | null };

export async function leerCategoriasParaGuia(supabase: Cliente): Promise<{ categorias: CategoriaParaGuia[]; error: string | null }> {
  const { data, error } = await supabase.from("categorias").select("id, nombre, prefijo").eq("activo", true).order("nombre");
  if (error) return { categorias: [], error: error.message };
  return { categorias: (data as CategoriaParaGuia[] | null) ?? [], error: null };
}

/** La empresa que emite (y recibe: es la misma, motivo 04), para el borrador de la guía. */
export type EmpresaParaGuia = { ruc: string; razon_social: string };
/** Dónde está cada sede ante SUNAT (su anexo), para el borrador de la guía. */
export type FiscalDeSede = { ubicacion_id: string; direccion: string | null; ubigeo: string | null; codigo_establecimiento: string | null };

type Leer = (t: string) => {
  select: (c: string) => PromiseLike<{ data: unknown; error: { message: string } | null }> & {
    maybeSingle: () => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  };
};

/** El RUC y la razón social de la empresa y la dirección de cada sede ante SUNAT: lo que el borrador muestra antes de emitir (2026-12-17).
 *  Sin la lectura, el borrador dice «—» en esos datos: nunca los inventa, y la guía igual sale con lo que tiene la base. */
export async function leerPapelDeGuia(supabase: Cliente): Promise<{ empresa: EmpresaParaGuia | null; fiscales: FiscalDeSede[]; error: string | null }> {
  // Los tipos generados todavía no conocen `codigo_establecimiento` (20261215200000): se lee sin ellos, como las RPC de arriba.
  const leer = supabase.from.bind(supabase) as unknown as Leer;
  const [e, f] = await Promise.all([
    leer("configuracion_empresa").select("ruc, razon_social").maybeSingle(),
    leer("ubicacion_datos_fiscales").select("ubicacion_id, direccion, ubigeo, codigo_establecimiento"),
  ]);
  return {
    empresa: (e.data as EmpresaParaGuia | null) ?? null,
    fiscales: (f.data as FiscalDeSede[] | null) ?? [],
    error: e.error?.message ?? f.error?.message ?? null,
  };
}

/** Lo que la hoja necesita para emitir o corregir: lo guardado y, para una guía sin traslado, las sedes y las categorías; y, para el borrador,
 *  la empresa y la dirección de cada sede. */
export type DatosParaHoja = {
  transportistas: TransportistaOpcion[];
  vehiculos: VehiculoOpcion[];
  conductores: ConductorOpcion[];
  sedes: SedeParaGuia[];
  categorias: CategoriaParaGuia[];
  empresa: EmpresaParaGuia | null;
  fiscales: FiscalDeSede[];
};

/** Todo lo de `DatosParaHoja` de una vez. Una lectura que falla deja su lista vacía: la hoja dice «Agrega…» en vez de caerse. */
export async function leerDatosParaHoja(supabase: Cliente): Promise<DatosParaHoja> {
  const [t, vc, s, c, p] = await Promise.all([
    leerTransportistas(supabase),
    leerVehiculosYConductores(supabase),
    leerSedesParaGuia(supabase),
    leerCategoriasParaGuia(supabase),
    leerPapelDeGuia(supabase),
  ]);
  return {
    transportistas: t.transportistas,
    vehiculos: vc.vehiculos,
    conductores: vc.conductores,
    sedes: s.sedes,
    categorias: c.categorias,
    empresa: p.empresa,
    fiscales: p.fiscales,
  };
}
