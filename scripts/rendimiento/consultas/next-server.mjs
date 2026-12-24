// `next/server` al medir una pantalla (ADR-0767). `after()` guarda la tarea para cuando la respuesta ya salió (`cerrar` de `peticion.mjs`), y
// fuera de una petición lanza, como en Next. Lo demás existe para que un archivo que lo importe cargue: una pantalla no lo usa.
import { peticionEnCurso } from "./peticion.mjs";

export function after(tarea) {
  const peticion = peticionEnCurso();
  if (!peticion) throw new Error("`after` was called outside a request scope.");
  peticion.despues.push(typeof tarea === "function" ? tarea : () => tarea);
}

export class NextRequest extends Request {}
export class NextResponse extends Response {
  static json(cuerpo, init) {
    return Response.json(cuerpo, init);
  }
}
export async function connection() {}
