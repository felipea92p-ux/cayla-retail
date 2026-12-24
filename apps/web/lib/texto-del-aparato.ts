/**
 * Un texto guardado en ESTE aparato (un borrador), sin que un almacenamiento bloqueado rompa la pantalla: en modo privado, con la
 * cuota llena o con el sitio bloqueado, leer da `null` y guardar dice `false`; quien llama decide qué avisar.
 */
export function leerTexto(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    // relleno-a-proposito: almacenamiento bloqueado: es como si no hubiera borrador
    return null;
  }
}

export function guardarTexto(clave: string, texto: string): boolean {
  try {
    window.localStorage.setItem(clave, texto);
    return true;
  } catch {
    // relleno-a-proposito: el `false` dice «no se guardó» y la pantalla lo avisa
    return false;
  }
}

export function borrarTexto(clave: string): void {
  try {
    window.localStorage.removeItem(clave);
  } catch {
    // relleno-a-proposito: si no se puede borrar, tampoco se pudo guardar.
  }
}
