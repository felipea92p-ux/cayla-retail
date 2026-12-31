import { useId, type ReactNode } from "react";
import type { GrupoDeCampo } from "@/lib/recepcion-campo-lista-reglas";

/** «Todos» en un campo que se reconoce mirando (el tejido, el patrón): cada opción con su muestra grande y su nombre, por grupos (ADR-0781). Como la carta de colores. */
export function CartaDeMuestras({ grupos, elegido, muestra, onTocar, nada, children }: { grupos: readonly GrupoDeCampo[]; elegido: string; muestra: (valor: string) => ReactNode; onTocar: (valor: string) => void; nada: string; children?: ReactNode }) {
  const id = useId();
  return (
    <div className="rf-telas">
      {grupos.length === 0 && <p className="rf-nada">{nada}</p>}
      {grupos.map((g, i) => (
        <div key={g.titulo || i} role="group" aria-labelledby={`${id}-${i}`}>
          <p id={`${id}-${i}`} className="rf-titulo">
            {g.titulo}
          </p>
          <div className="rf-telas-fila">
            {g.opciones.map((o) => (
              <button key={o.valor} type="button" data-op aria-pressed={o.valor === elegido} disabled={!!o.motivo} title={o.motivo ?? o.ayuda} className="rf-tela" onClick={() => onTocar(o.valor)}>
                {muestra(o.valor)}
                <span>{o.texto}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {children}
    </div>
  );
}
