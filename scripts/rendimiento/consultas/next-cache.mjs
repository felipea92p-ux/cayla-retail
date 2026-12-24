// `next/cache` al medir una pantalla (ADR-0767). `unstable_cache` guarda entre visitas, como la caché de Vercel: la primera vez corre
// la lectura y la guarda por su llave; después responde lo guardado sin consultar. Lo que lanza no se guarda. Quien mide decide si la
// pantalla entra con la copia vacía o ya llena (`copia.vaciar()`).
import { copia, dentroDeUnaCopia } from "./peticion.mjs";

export function unstable_cache(leer, partes = []) {
  return async (...argumentos) => {
    const llave = JSON.stringify([partes, argumentos]);
    if (copia.tiene(llave)) return copia.leer(llave);
    const valor = await dentroDeUnaCopia.run(true, () => leer(...argumentos));
    copia.guardar(llave, valor);
    return valor;
  };
}

export function revalidatePath() {}
export function revalidateTag() {}
export function updateTag() {}
export function unstable_noStore() {}
