import { Chip } from "@/components/ui/Chip";

/**
 * La insignia de una estación de impresión, una sola pieza para las dos (ADR-0358): la caja que imprime las boletas del piso
 * (`EstacionActiva`) y el almacén que imprime las etiquetas (`EstacionDeEtiquetasActiva`). Una computadora tiene una sola impresora
 * (ADR-0670), así que nunca salen las dos juntas.
 *
 * Flota abajo al centro, sobre lo que tenga la pantalla: a la izquierda tapaba la cuenta del menú lateral, a la derecha queda el «Cobrar»
 * del ticket, y los avisos salen arriba. Lo que flota lleva vidrio (vidrio/recetas.css), y como pasa por encima de cualquier cosa y su
 * letra es chica y de color, el suyo es el más tapado: `--vidrio-flota-letra-fondo`. Con el vidrio de siempre, una tarjeta oscura detrás
 * la bajaba a 3,2:1 (docs/milimetro/auditorias/2026-12-21-insignia-de-estacion.md); lo mide lib/vidrio-contraste.test.ts.
 *
 * Es un estado: la insignia con su punto (ADR-0358, `estado`), pizarra si trabaja y ámbar si no llega a su cola. La impresora es solo de
 * los botones que imprimen.
 */
export function InsigniaDeEstacion({ texto, sinCola }: { texto: string; sinCola: boolean }) {
  return (
    <div
      className="pointer-events-none fixed left-1/2 z-40 -translate-x-1/2 rounded-full px-1 py-1"
      style={{
        bottom: "max(12px, env(safe-area-inset-bottom, 0px))",
        background: "var(--vidrio-flota-letra-fondo)",
        backdropFilter: "var(--vidrio-flota-filtro)",
      }}
      role="status"
      aria-live="polite"
    >
      <Chip tono={sinCola ? "ambar" : "pizarra"}>{texto}</Chip>
    </div>
  );
}
