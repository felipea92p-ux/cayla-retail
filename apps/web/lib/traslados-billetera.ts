import { cache } from "react";
import { getTrasladosDeLaSede, type TrasladoResumen } from "@/lib/traslados";
import { getUbicaciones } from "@/lib/ubicaciones";
import { getParaEnviar, getPedidosConCliente, getPedidosEntreSedes, getPedidosPorAtender } from "@/lib/pedidos-entre-sedes";
import { contarTePiden } from "@/lib/pedidos-por-atender-reglas";
import { juntarPedidos } from "@/lib/pedidos-con-cliente-reglas";
import { agruparPorDestino, type GrupoParaEnviar } from "@/lib/para-enviar-reglas";
import type { PedidoEntreSedes } from "@/lib/pedidos-entre-sedes-reglas";
import { codigoDeSede, datosDeResumen } from "@/lib/traslados-pases-reglas";
import { componerBilletera, type Billetera, type CodigosDeSede } from "@/lib/traslados-billetera-reglas";
import type { ContextoTraslados } from "@/lib/traslados-reglas";
import { unstable_rethrow } from "next/navigation";

// La billetera de Traslados (ADR-0355): lo que la columna izquierda necesita, leído en el servidor con un solo «ahora» y armado
// con `componerBilletera` (pura: el navegador la reacomoda con las mismas reglas al sellar un pase).
// `cache()`: el layout (la billetera) y la página (el pase grande) la piden en el mismo request y se lee una sola vez.

/** Cuántas terminadas se muestran (las más recientes). La lista de antes usaba el mismo tope. */
export const LIMITE_TERMINADAS = 30;

/** Cómo se escribe cada sede en el pase (TRU, LIM, AQP; el Taller entero), con el tipo de la tabla de ubicaciones; y su nombre. */
export async function getCodigosDeSede(): Promise<CodigosDeSede> {
  let sedes = new Map<string, { nombre: string; tipo: string }>();
  try {
    sedes = new Map((await getUbicaciones()).map((u) => [u.id, { nombre: u.nombre, tipo: u.tipo }] as const));
  } catch (e) {
    unstable_rethrow(e);
    console.error("Traslados: tipos de sede:", e);
  }
  const codigo = (u: { id: string; nombre: string }) => codigoDeSede({ nombre: u.nombre, tipo: sedes.get(u.id)?.tipo ?? null });
  return Object.assign(codigo, { nombreDe: (id: string) => sedes.get(id)?.nombre ?? "Tu sede" });
}

/** Lo que la sede manda o pidió fuera de las cajas: los pedidos entre sedes (reposición y para un cliente) y lo que subió para
 *  enviar. `cache()`: la billetera y el pase abierto lo piden en el mismo request. Cada lectura falla sola (devuelve vacío). */
export const getEnviosDeLaSede = cache(async (ubicacionId: string): Promise<{ pedidos: PedidoEntreSedes[]; paraEnviar: GrupoParaEnviar[] }> => {
  const [reposicion, conCliente, paraEnviar] = await Promise.all([
    getPedidosEntreSedes(ubicacionId),
    getPedidosConCliente(ubicacionId),
    getParaEnviar(ubicacionId),
  ]);
  return { pedidos: juntarPedidos(reposicion, conCliente), paraEnviar: agruparPorDestino(paraEnviar) };
});

export const getBilleteraDeLaSede = cache(async (ubicacionId: string, puedeCerrarDiferencia: boolean): Promise<Billetera> => {
  const ahoraIso = new Date().toISOString();
  const ctx: ContextoTraslados = { miUbicacionId: ubicacionId, puedeCerrarDiferencia, ahoraIso };
  const [{ enCurso, cerrados, vacios, cerradosLeidos }, pedidos, codigo, envios] = await Promise.all([
    getTrasladosDeLaSede(ubicacionId, LIMITE_TERMINADAS),
    getPedidosPorAtender(ubicacionId),
    getCodigosDeSede(),
    getEnviosDeLaSede(ubicacionId),
  ]);
  // Las dos lecturas son dos fotos de la base: un traslado que se cerró entre ellas sale en ambas. Gana la más nueva (cerrados).
  const porId = new Map<string, TrasladoResumen>();
  for (const t of [...enCurso, ...cerrados]) porId.set(t.id, t);
  return componerBilletera({
    cajas: Array.from(porId.values()).map(datosDeResumen),
    pedidos: envios.pedidos,
    paraEnviar: envios.paraEnviar,
    tePiden: pedidos ? contarTePiden(pedidos) : 0,
    ctx,
    codigo,
    vacios,
    terminadasAcotadas: cerradosLeidos >= LIMITE_TERMINADAS,
  });
});
