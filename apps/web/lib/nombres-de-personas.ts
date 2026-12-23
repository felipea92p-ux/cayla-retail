import { createClient } from "@/lib/supabase/server";

// Los nombres de las personas, en UNA ida a la base por pantalla (ADR-0764).
//
// EL PROBLEMA QUE RESUELVE. `personas` vive en Dynamic (`public.personas`) y PostgREST no embebe entre schemas: cada lectura que
// muestra «quién lo hizo» trae sus filas y después le pregunta los nombres a `fn_nombres_personas`. Caja lo hacía seis veces al
// abrir (quién abrió la caja, quién registró cada movimiento, cada cambio y devolución, cada cierre, cada venta y cada devolución
// pendiente): seis peticiones a una base de 2 núcleos para una tabla de decenas de filas.
//
// CÓMO. Una lectura que necesita nombres se parte en dos: primero trae sus filas y dice qué personas le faltan (`ids`); cuando
// llegan los nombres, termina de armarse (`armar`). Quien carga la pantalla junta los `ids` de todas, pregunta UNA vez y le pasa la
// misma respuesta a cada una. La respuesta viaja con la forma de supabase-js (`{ data, error }`) para que cada lectura conserve SU
// regla: la que antes exigía los nombres (`exigir`: sin ellos la pantalla no se dibuja) los sigue exigiendo, y la que los toleraba
// (la fila sale con «—») los sigue tolerando.
//
// `fn_nombres_personas` responde por cada id sin mirar los demás (`where id = any(p_ids)`), con la misma cuenta: pedir la unión
// devuelve la unión de lo que devolvía cada pedido suelto.

/** Lo que responde `fn_nombres_personas`, con la forma de supabase-js: quien lo usa decide si lo exige o lo tolera. */
export type NombresLeidos = { data: { id: string; nombre: string }[] | null; error: { message: string } | null };

/** Una lectura a la que solo le faltan los nombres de unas personas para terminar de armarse. */
export type ConNombres<T> = {
  /** Las personas cuyo nombre necesita. Vacío = no necesita ninguno (y `armar` no mira la respuesta). */
  ids: readonly string[];
  armar: (nombres: NombresLeidos) => T;
};

/** Los nombres de estas personas, en una sola consulta. Sin ids no le pregunta nada a la base. */
async function leerNombresDePersonas(ids: readonly string[]): Promise<NombresLeidos> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return { data: [], error: null };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_nombres_personas", { p_ids: unicos });
  return { data, error };
}

/** Lo que queda de cada lectura una vez armada, en su mismo lugar de la lista. */
type Armadas<T extends readonly ConNombres<unknown>[]> = { -readonly [K in keyof T]: T[K] extends ConNombres<infer R> ? R : never };

/** Termina de armar varias lecturas con UNA pregunta de nombres para todas. Devuelve cada una en su lugar. */
export async function conLosMismosNombres<const T extends readonly ConNombres<unknown>[]>(lecturas: T): Promise<Armadas<T>> {
  const nombres = await leerNombresDePersonas(lecturas.flatMap((l) => l.ids));
  return lecturas.map((l) => l.armar(nombres)) as unknown as Armadas<T>;
}

/** Lo mismo para una lectura sola: la que se pide fuera de una pantalla que junta varias. */
export async function conSusNombres<T>(lectura: ConNombres<T>): Promise<T> {
  return lectura.armar(await leerNombresDePersonas(lectura.ids));
}
