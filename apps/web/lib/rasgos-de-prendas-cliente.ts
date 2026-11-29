"use client";

import { createClient } from "@/lib/supabase/client";
import { leerRasgosPorPrenda, type Rasgo } from "@/lib/margen-por-rasgos";

// ADR-0700 en Recibir: lo que tiene cada prenda que ya existe (sus casillas, con la tela por su tejido y la marca por la lista del Admin), para medir
// su margen contra SU objetivo y no contra la base sola. Cada fila del conteo pide la suya; las que se piden en el mismo momento viajan juntas en una
// sola consulta (`fn_rasgos_de_productos`, hasta 200 por vez) y lo leído se guarda mientras la pantalla vive. Si la consulta falla, la prenda se mide
// con la base, como antes de esta regla: nada se cae y nada se bloquea.

const TOPE_POR_CONSULTA = 200;
const leidos = new Map<string, Promise<Rasgo[]>>();
let pendientes: { id: string; resolver: (r: Rasgo[]) => void }[] = [];
let programado = false;

async function consultar(lote: typeof pendientes): Promise<void> {
  const ids = [...new Set(lote.map((p) => p.id))];
  let mapa = new Map<string, Rasgo[]>();
  try {
    const { data, error } = await createClient().rpc("fn_rasgos_de_productos" as never, { p_ids: ids } as never);
    if (error) throw error;
    mapa = leerRasgosPorPrenda(data);
  } catch {
    // relleno-a-proposito: sin respuesta, cada prenda se mide con la base del Admin (lo de antes); el próximo ingreso a la pantalla vuelve a preguntar.
    for (const id of ids) leidos.delete(id);
  }
  for (const p of lote) p.resolver(mapa.get(p.id) ?? []);
}

function despachar(): void {
  programado = false;
  const todos = pendientes;
  pendientes = [];
  for (let i = 0; i < todos.length; i += TOPE_POR_CONSULTA) void consultar(todos.slice(i, i + TOPE_POR_CONSULTA));
}

/** Lo que tiene la prenda en efecto, en el orden de la hoja. Las pedidas en el mismo momento van en una sola consulta. */
export function pedirRasgosDePrenda(productoId: string): Promise<Rasgo[]> {
  const ya = leidos.get(productoId);
  if (ya) return ya;
  const promesa = new Promise<Rasgo[]>((resolver) => {
    pendientes.push({ id: productoId, resolver });
    if (!programado) {
      programado = true;
      setTimeout(despachar, 0);
    }
  });
  leidos.set(productoId, promesa);
  return promesa;
}
