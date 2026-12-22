// Prendas en consignación (ADR-0751): lo que la pantalla lee en el servidor. Las funciones de la base (`fn_consignantes`,
// `fn_prendas_consignadas`) cuidan los permisos: sin Recibir mercadería o sin operar la sede devuelven una lista vacía.
//
// Si la base todavía no tiene las funciones (la web se publicó antes de pegar la migración `20261222013000`), se devuelve `null` y la
// pantalla lo dice (principio 9). Cualquier otro error revienta (`exigir`): una lista vacía por un error diría «no hay prendas de BHKM en
// tienda» cuando sí las hay, y alguien las volvería a etiquetar.
import { createClient } from "./supabase/server";
import { esFuncionAusente } from "./compras-reglas";
import { exigir } from "./resultado";
import { aPrendaConsignada, type Consignante, type PrendaConsignada } from "./consignacion-reglas";

/** Los dueños activos; `null` si la base todavía no los conoce. */
export async function getConsignantes(): Promise<Consignante[] | null> {
  const supabase = await createClient();
  const respuesta = await supabase.rpc("fn_consignantes" as never);
  if (esFuncionAusente(respuesta.error)) return null;
  const filas = exigir(respuesta as { data: { id: string; nombre: string; sigla: string }[] | null; error: { message: string } | null }, "los dueños en consignación");
  return filas.map((c) => ({ id: c.id, nombre: c.nombre, sigla: c.sigla }));
}

/** Las prendas en tienda de una sede, la más nueva primero; `null` si la base todavía no las conoce. */
export async function getPrendasConsignadas(ubicacionId: string): Promise<PrendaConsignada[] | null> {
  const supabase = await createClient();
  const respuesta = await supabase.rpc("fn_prendas_consignadas" as never, { p_ubicacion_id: ubicacionId } as never);
  if (esFuncionAusente(respuesta.error)) return null;
  const filas = exigir(respuesta as { data: Record<string, unknown>[] | null; error: { message: string } | null }, "las prendas en consignación");
  return filas.map(aPrendaConsignada);
}
