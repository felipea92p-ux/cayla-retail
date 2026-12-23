import "server-only";
import { createClient } from "@/lib/supabase/server";
import { RPC_LLEGADAS_POR_CONFIRMAR, leerLlegadasPorConfirmar, type LlegadaPorConfirmar } from "@/lib/llegadas-por-confirmar-reglas";

/** Lo que Compras tiene que completar. Si falla (la web publicada antes que la migración, o la base caída), `null`: el aviso no sale y Compras sigue igual. */
export async function getLlegadasPorConfirmar(): Promise<LlegadaPorConfirmar[] | null> {
  const supabase = await createClient();
  const r = (await supabase.rpc(RPC_LLEGADAS_POR_CONFIRMAR as never)) as unknown as { data: unknown; error: { message: string } | null };
  if (r.error) {
    console.error(`llegadas por confirmar: ${r.error.message}`);
    return null;
  }
  return leerLlegadasPorConfirmar(r.data);
}
