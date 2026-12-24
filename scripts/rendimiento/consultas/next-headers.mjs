// `next/headers` al medir una pantalla (ADR-0767). Como en Next: el mismo almacén de cookies durante toda la petición, y fuera de una
// petición o dentro de una copia guardada (`unstable_cache`), lanza.
import { dentroDeUnaCopia, peticionEnCurso } from "./peticion.mjs";

function laPeticion(que) {
  const peticion = peticionEnCurso();
  if (!peticion) throw new Error(`\`${que}\` was called outside a request scope.`);
  if (dentroDeUnaCopia.getStore()) throw new Error(`Route used \`${que}()\` inside a function cached with \`unstable_cache()\`.`);
  return peticion;
}

export function cookies() {
  return laPeticion("cookies").cookies;
}

export function headers() {
  return laPeticion("headers").encabezados;
}

export async function draftMode() {
  return { isEnabled: false };
}
