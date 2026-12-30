import { clasificarFalloDeSubida, traducirError, type ErrorEscritura } from "./error-escritura";
import { ventaTrasFallo, type VentaEncolada } from "./ventas-offline";

/** Lo que la subida necesita de afuera: el navegador y la base entran por parámetro, y así se prueba sin ninguno de los dos. */
export type SubidaDeVentas = {
  leer: () => VentaEncolada[];
  /** La venta ya está en la base: sale de la cola. */
  quitar: (venta: VentaEncolada) => void;
  /** La base dijo que no: queda esperando a una persona. */
  rechazar: (venta: VentaEncolada) => void;
  haySesion: () => Promise<boolean>;
  registrar: (venta: VentaEncolada) => PromiseLike<{ data: string | null; error: ErrorEscritura; status?: number | null }>;
  alSubir: (ventaId: string) => void;
};

/**
 * Una pasada de subida de la cola de ventas sin conexión (ADR-0063, ADR-0780). Devuelve si algo cambió en la cola.
 *
 * Sube en el orden en que se vendió. Cada resultado se escribe APENAS se sabe, venta por venta: si la pestaña se cierra a la mitad, lo que
 * ya entró no vuelve a mandarse. Antes de cada una se mira la sesión: con el pase vencido y el servicio de acceso caído, el pedido salía sin
 * nombre, la base contestaba «sin permiso» y la venta quedaba rechazada para siempre (auditoría del 2026-12-29). Sin sesión no se manda
 * nada: se espera la próxima pasada.
 */
export async function subirColaVentas(d: SubidaDeVentas): Promise<boolean> {
  let cambio = false;
  for (const venta of d.leer().filter((v) => v.rechazo === null)) {
    if (!(await d.haySesion())) return cambio;
    const { data, error, status } = await d.registrar(venta);
    if (!error) {
      d.quitar(venta);
      cambio = true;
      if (data) d.alSubir(data);
      continue;
    }
    // Solo es rechazo si la base RESPONDIÓ con un veredicto que no es «intenta de nuevo» ni «falta la sesión o la caja». Un corte de red, un
    // 502/504 del camino, un deadlock o un 5xx dejan la venta en la cola tal cual: pudo haberse guardado, y marcarla «rechazada» invita a
    // cobrarla otra vez a mano (dos ventas, dos comprobantes, el stock baja dos veces).
    const siguiente = ventaTrasFallo(venta, clasificarFalloDeSubida(error, status), traducirError(error, "subir la venta guardada sin conexión"));
    if (siguiente) {
      d.rechazar(siguiente);
      cambio = true;
    }
  }
  return cambio;
}
