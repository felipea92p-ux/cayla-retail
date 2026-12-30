import { FileText } from "lucide-react";
import { prendasDichas } from "@/lib/mis-compras-portada-reglas";

// Los dos objetos de Mis compras (ADR-0782, docs/maquetas/mis-compras-mesa-2026-12): la etiqueta que se pega en la bolsa y el papel de la compra.
// Son papel de verdad: `papel-fijo`, no se oscurecen. Sus medidas viven en estilos/vidrio/mis-compras.css.

/** La etiqueta de una bolsa: a qué tienda va, su sticker y de qué marca es. Sin sticker (anotada prenda por prenda), cuántas prendas son. */
export function EtiquetaBolsa({ sigla, sticker, prendas, marca }: { sigla: string; sticker: string | null; prendas: number; marca: string }) {
  return (
    <span className="mcs-etq papel-fijo">
      <em>{sigla}</em>
      {sticker ? <b>{sticker}</b> : <b data-cuenta>{prendasDichas(prendas)}</b>}
      <span>{marca}</span>
    </span>
  );
}

/** La misma, en chico: en la fila de un envío, la tienda y cuántas prendas lleva; en una compra, la tienda y el sticker de esa bolsa. */
export function EtiquetaDeEnvio({ sigla, prendas }: { sigla: string; prendas: number | string }) {
  return (
    <span className="mcs-etq papel-fijo" data-talla="mini" aria-hidden>
      <em>{sigla}</em>
      <b>{prendas}</b>
    </span>
  );
}

/** El papel de una compra, dentado abajo. Sin su foto, el hueco punteado que lo dice. */
export function PapelDeCompra({ conFoto }: { conFoto: boolean | null }) {
  if (conFoto === false) {
    return (
      <span className="mcs-hueco" title="Sin foto del papel">
        <FileText aria-hidden />
        <span className="sr-only">Sin foto del papel</span>
      </span>
    );
  }
  return (
    <span className="mcs-papel papel-fijo" aria-hidden>
      <i />
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
