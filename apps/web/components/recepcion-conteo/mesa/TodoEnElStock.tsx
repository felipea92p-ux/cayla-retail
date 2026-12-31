import type { ReactNode, Ref } from "react";
import { Check } from "lucide-react";
import { Boton } from "@/components/ui/campos";
import { textoDelCerrado } from "@/lib/recepcion-cerrado-reglas";
import type { cifrasDeLaCaja } from "@/lib/recepcion-cierre-reglas";

type Cifras = ReturnType<typeof cifrasDeLaCaja>;

/** El sello verde, qué quedó hecho y cuánto entró. Lo comparten «Todo está en el stock» y «Envío cerrado» (ADR-0781). */
export function Terminado({ titulo, dice, arriba = false, refTitulo, guia, children }: { titulo: string; dice: string | null; /** Pegado arriba, con más cosas debajo. */ arriba?: boolean; /** Para llevar ahí a quien usa lector al terminar. */ refTitulo?: Ref<HTMLHeadingElement>; /** El ancla de la guía, en sus botones. */ guia?: string; children: ReactNode }) {
  return (
    <div className={`rz-fin ${arriba ? "rz-fin-arriba" : ""}`}>
      <span className="rz-sello trazo-dibuja" aria-hidden>
        <Check className="h-[38px] w-[38px]" strokeWidth={2} /* unificar-fijo: el ✓ del sello, de 38 px (maqueta aprobada, ADR-0781) */ />
      </span>
      <h2 ref={refTitulo} tabIndex={refTitulo ? -1 : undefined} className="rz-fin-titulo">
        {titulo}
      </h2>
      {dice && <p className="rz-fin-dice">{dice}</p>}
      <div className="rz-fin-botones" data-guia={guia}>{children}</div>
    </div>
  );
}

/** No queda nada por contar, por decir ni por llevar: o hay algo más en la caja, o la caja quedó vacía. */
export function TodoEnElStock({ cifras, onOtra, onVacia }: { cifras: Cifras; onOtra: () => void; onVacia: () => void }) {
  return (
    <Terminado titulo="Todo está en el stock" dice={cifras.prendas > 0 ? textoDelCerrado(cifras, 0) : null}>
      <Boton type="button" peso="fantasma" className="rz-grande" onClick={onOtra}>
        + Queda otra prenda
      </Boton>
      <Boton type="button" peso="primario" className="rz-grande" data-guia="recepcion.caja-vacia" onClick={onVacia}>
        La caja quedó vacía
      </Boton>
    </Terminado>
  );
}
