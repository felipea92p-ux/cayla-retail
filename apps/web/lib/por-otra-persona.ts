import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { RPC_ANOTACIONES, RPC_POR_QUIEN, COOKIE_POR_OTRA, leerAnotaciones, leerPorQuien, leerValorPorOtra, personaElegida } from "./por-otra-persona-reglas";
import type { Persona } from "./propietarios-reglas";

type Respuesta = { data: unknown; error: { message: string } | null };

export type ModoPorOtra = {
  /** La persona de la cuenta que entró: el modo se recuerda a su nombre. */
  yo: string | null;
  /** Por quién puede anotar quien mira. `null` = no es Propietario: no se ofrece nada. */
  candidatos: Persona[] | null;
  /** La persona cuyas compras se están mirando; `null` = las propias. */
  elegida: Persona | null;
};

/** ADR-0741. Una vez por pedido: lo usan el marco de Mis compras y cada página suya. */
export const getModoPorOtra = cache(async (): Promise<ModoPorOtra> => {
  const persona = await requirePersonaActualV2();
  const yo = persona.personaId;
  // Un Propietario siempre es Líder: a los demás no se les pregunta nada.
  if (persona.rol !== "lider") return { yo, candidatos: null, elegida: null };
  const cookie = (await cookies()).get(COOKIE_POR_OTRA)?.value;
  const supabase = await createClient();
  const r = (await supabase.rpc(RPC_POR_QUIEN as never)) as unknown as Respuesta;
  if (r.error) {
    // Con una persona ya elegida no se vuelve a lo propio en silencio: lo siguiente que se anotara quedaría a nombre de quien mira.
    if (leerValorPorOtra(cookie, yo)) throw new Error(`No se pudo comprobar por quién estás anotando: ${r.error.message}`);
    // Sin nadie elegido, se ve lo propio y no se ofrece el selector.
    console.error(`por quién anotar: ${r.error.message}`);
    return { yo, candidatos: null, elegida: null };
  }
  const candidatos = leerPorQuien(r.data);
  return { yo, candidatos, elegida: personaElegida(cookie, candidatos, yo) };
});

/** Qué filas de Mis compras anotó otra persona. Si no se pueden leer, la lista sale sin la marca. */
export async function getAnotaciones(porCuentaDe: string | null = null): Promise<Map<string, string>> {
  const supabase = await createClient({ porCuentaDe });
  const r = (await supabase.rpc(RPC_ANOTACIONES as never)) as unknown as Respuesta;
  if (r.error) {
    console.error(`anotado por otra persona: ${r.error.message}`);
    return new Map();
  }
  return leerAnotaciones(r.data);
}
