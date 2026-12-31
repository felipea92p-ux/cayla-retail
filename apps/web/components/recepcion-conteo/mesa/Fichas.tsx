import type { ReactNode, RefObject } from "react";
import { ChevronDown, Plus, X } from "lucide-react";

/** Lo elegido de una lista, cada uno con su «×», y al final el botón que la abre (ADR-0781). Vacío, es un campo como los demás. */
export function Fichas({
  items,
  onQuitar,
  boton,
  marcador,
  otro,
  abierta,
  onAbrir,
  deshabilitado = false,
  guia,
  onTodos,
}: {
  items: readonly { clave: string; texto: string; muestra?: ReactNode }[];
  onQuitar: (clave: string) => void;
  boton: RefObject<HTMLButtonElement | null>;
  /** Sin nada elegido: «Elige las tallas». */
  marcador: string;
  /** Con algo elegido: «Talla». */
  otro: string;
  abierta: boolean;
  onAbrir: () => void;
  deshabilitado?: boolean;
  guia?: string;
  /** «Todos», al final del campo: abre la lista con la carta completa ya a la vista. */
  onTodos?: () => void;
}) {
  const vacia = items.length === 0;
  const campo = (
    <div className="rq-fichas" data-vacia={vacia ? "" : undefined}>
      {items.map((i) => (
        <span key={i.clave} className="rq-ficha">
          {i.muestra}
          <span>{i.texto}</span>
          <button type="button" aria-label={`Quitar ${i.texto}`} disabled={deshabilitado} onClick={() => onQuitar(i.clave)}>
            <X aria-hidden className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      <button ref={boton} type="button" className={vacia ? "rq-elige" : "rq-otra"} aria-haspopup="dialog" aria-expanded={abierta} aria-label={vacia ? undefined : `Agregar ${otro.toLocaleLowerCase("es")}`} disabled={deshabilitado} data-guia={guia} onClick={onAbrir}>
        {vacia ? <span data-vacio="">{marcador}</span> : <Plus aria-hidden className="h-4 w-4 shrink-0" />}
        {!vacia ? otro : onTodos ? null : <ChevronDown aria-hidden className="h-4 w-4 shrink-0" />}
      </button>
    </div>
  );
  if (!onTodos) return campo;
  return (
    <div className="rq-con-todos" data-vacia={vacia ? "" : undefined}>
      {campo}
      <button type="button" className="rf-todos" aria-label={`Ver todos: ${otro.toLocaleLowerCase("es")}`} aria-haspopup="dialog" disabled={deshabilitado} onClick={onTodos}>
        Todos
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0" />
      </button>
    </div>
  );
}
