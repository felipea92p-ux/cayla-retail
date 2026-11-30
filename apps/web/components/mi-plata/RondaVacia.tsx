import { Flag } from "lucide-react";
import { Vacio } from "@/components/ui/Vacio";

// Lo que se ve en PC cuando no hay nada que mostrar. La ronda recién abierta ya no tiene su bloque: desde la versión compacta (maqueta
// mis-compras-compacto-2026-11, Felipe 2026-11-30) la tarjeta «Lo que sigue» dice cómo sigue y la lista su vacío.

/** Sin ninguna ronda en su historia (una compradora nueva), en PC: dice qué es una ronda y por dónde empezar, en vez de dejar la columna en
 *  blanco (Felipe 2026-10-27). El camino de la izquierda ya cuenta los pasos: aquí no se repiten. */
export function PrimeraRonda() {
  return (
    <div className="card-cayla hidden p-6 lg:block">
      <Vacio icono={<Flag aria-hidden />} titulo="Aquí van a vivir tus rondas de compras">
        Cada salida a comprar es una ronda con su número; aquí queda la cuenta de cada una.
      </Vacio>
    </div>
  );
}
