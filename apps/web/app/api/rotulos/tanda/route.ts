import { unstable_rethrow } from "next/navigation";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getRotulosDeLaTanda } from "@/lib/rotulos";
import { idsDeParam } from "@/lib/etiqueta-precio-reglas";

// GET /api/rotulos/tanda?productos=<id>,<id>&marcas=<id> → los modelos (nombre, marca y tallas activas) y las marcas de una tanda de
// rótulos que se pidió desde el celular (2026-12-21, `pedir_rotulos`). La pide la estación de etiquetas del almacén para imprimirla.
//
// PROMETE: solo lectura, y lo MISMO que dibuja la pantalla de Rótulos para esos modelos (`leerModelos`): el rótulo sale igual se imprima
//   desde donde se imprima.
// ASUME: una sesión con acceso al ERP; lo que se lee lo decide la base (RLS), como en la pantalla. Los ids pasan por `idsDeParam`.
// SE DEGRADA: si la base no responde, 500 con un mensaje: la estación devuelve la tanda a la cola y la reintenta.
//
// Es un GET a /api: no abre el loader global (`clasificarPeticion`).
export async function GET(request: Request) {
  await requirePersonaActualV2();
  const url = new URL(request.url);
  const productos = idsDeParam(url.searchParams.get("productos") ?? undefined).slice(0, 400);
  const marcas = idsDeParam(url.searchParams.get("marcas") ?? undefined).slice(0, 100);
  try {
    return Response.json(await getRotulosDeLaTanda(productos, marcas));
  } catch (e) {
    unstable_rethrow(e);
    console.error("No se pudieron leer los rótulos de la tanda", e);
    return Response.json({ error: "No pudimos preparar los rótulos." }, { status: 500 });
  }
}
