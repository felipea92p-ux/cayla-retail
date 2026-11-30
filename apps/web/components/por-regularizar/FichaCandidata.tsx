"use client";

import { Check, X } from "lucide-react";
import { diferenciasDe, rotuloDeDiferencia, veredictoDe, visitosDe, type Candidata, type VentaParaCalzar } from "@/lib/por-regularizar-mesa";
import { Modal } from "@/components/ui/Modal";
import { Boton } from "@/components/ui/campos";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { MosaicoDePrenda, soles } from "./piezas";

/**
 * «Ver ficha» de una prenda candidata (Felipe 2026-11-30: «que se pueda ver a detalle las prendas que vas a seleccionar… ver más grande la
 * foto y todo el detalle»; innovación ventas-sin-registrar#7). La foto real en grande, sus datos, cuántas hay libres en la tienda de la venta
 * y, dato por dato, qué calza con lo que anotó caja y qué no (precio incluido). «Es esta» la elige (no guarda: une la prenda a la venta, como
 * tocar la tarjeta). No enlaza a Productos: quien regulariza puede no ver ese módulo.
 *
 * No reusa la vista rápida de Productos: esa hoja edita, desactiva y fusiona, y pide el stock y los permisos del catálogo; aquí solo se
 * reconoce una prenda. Las piezas sí son las del sistema (`<Modal>`, `ImagenDePrenda`, `<ParDato>`, `<Boton>`).
 */
export function FichaCandidata({
  candidata,
  venta,
  sede,
  sugerida,
  elegida,
  onElegir,
  onClose,
}: {
  candidata: Candidata;
  venta: VentaParaCalzar;
  /** La tienda de la venta, corta («TRU»). */
  sede: string;
  sugerida: boolean;
  elegida: boolean;
  onElegir: () => void;
  onClose: () => void;
}) {
  const { prenda: p, calce, disponible, diferencia } = candidata;
  const v = veredictoDe(calce);
  const contra = diferenciasDe(venta, p);
  const sinFoto = (
    <div className="absolute inset-0">
      <MosaicoDePrenda prenda={p} />
    </div>
  );
  return (
    <Modal conCerrar titulo={p.nombre} subtitulo={p.codigo} onClose={onClose} tamano="ancha">
      <div className="vsr-ficha">
        <div className="vsr-ficha-foto" data-color-dato>
          {p.fotoUrl ? <ImagenDePrenda src={p.fotoUrl} alt={p.nombre} fill sizes="(max-width: 640px) 90vw, 340px" className="object-cover" fondo={p.colorHex} fallback={sinFoto} /> : sinFoto}
          {sugerida && <span className="vsr-sug">Sugerida</span>}
        </div>
        <div className="vsr-ficha-datos">
          <p className="vsr-ficha-veredicto vsr-veredicto" data-tono={v.tono}>
            {v.texto}
          </p>
          <Pares>
            <ParDato rotulo="Prenda" grande>
              {p.categoria || "—"}
            </ParDato>
            <ParDato rotulo="Talla" grande>
              {p.talla || "—"}
            </ParDato>
            <ParDato rotulo="Color" grande>
              {p.color || "—"}
            </ParDato>
          </Pares>
          <Pares>
            <ParDato rotulo={`Precio en ${sede}`} grande>
              {soles(p.precio)}
            </ParDato>
            <ParDato rotulo="Se cobró" grande tono={diferencia === 0 ? "tinta" : "ambar"}>
              {soles(venta.precioCobrado)}
            </ParDato>
            <ParDato rotulo="Diferencia" grande tono={diferencia === 0 ? "verde" : "ambar"}>
              {rotuloDeDiferencia(diferencia)}
            </ParDato>
            <ParDato rotulo={`Libres en ${sede}`} grande tono={disponible === 0 ? "ambar" : "tinta"}>
              {disponible === null ? "No se pudo leer" : disponible}
            </ParDato>
          </Pares>
          <ul className="vsr-ficha-calce" aria-label="Qué calza con lo que anotó caja">
            {visitosDe(calce).map((x) => (
              <li key={x.etiqueta} data-no={x.coincide ? undefined : ""}>
                {x.coincide ? <Check aria-hidden className="h-4 w-4" /> : <X aria-hidden className="h-4 w-4" />}
                <span>
                  {x.etiqueta}: {x.coincide ? "calza" : "no calza"}
                </span>
              </li>
            ))}
          </ul>
          {contra.length > 0 && (
            <ul className="vsr-ficha-contra">
              {contra.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="pie-acciones mt-5">
        <Boton
          type="button"
          peso="primario"
          onClick={() => {
            onElegir();
            onClose();
          }}
        >
          {elegida ? "Elegida" : "Es esta"}
        </Boton>
      </div>
    </Modal>
  );
}
