import { CodigoQR } from "@/components/CodigoQR";
import { IconoEtiquetaPapel } from "@/components/IconoEtiquetaPapel";
import { LogoCayla } from "@/components/ui/LogoCayla";
import { campanaSaleEnLaFila, esTallaUnica, fechaVigencia, precioEtiqueta, type EtiquetaPrecio as DatosEtiqueta } from "@/lib/etiqueta-precio-reglas";

/** El QR, lo más grande que entra en 40,1 × 62 mm: 19 mm con o sin campaña (el lado incluye la zona muda, `lib/qr.ts`).
 *  Lo limita el ancho: el código de 16 caracteres tiene que caber ENTERO a su lado (con 22 mm salía «CMS-0011-NAR…»), y
 *  con campaña también el alto (el «−20 %» y el motivo encima). Supera los 18 mm verificados con la pistola Zebra el
 *  2026-09-10: 7,7 puntos de la Brother por módulo, el mínimo práctico son 4 (ADR-0180, «Legibilidad en la térmica»). */
const LADO_QR_MM = 19;

/**
 * La etiqueta de precio impresa: 40,1 × 62 mm, para el cartón de 5 × 8 cm (ADR-0180). Diseño «D · Editorial», arreglo
 * «QR abajo». Las medidas viven en `globals.css` (`.etiqueta-precio`) y son milímetros: esto es papel, no pantalla.
 *
 * Para la clienta: la empresa (CAYLA o CLAURE, con el colibrí solo CAYLA) arriba y la marca de la prenda al pie, en qué tallas viene el modelo con la suya marcada, prenda,
 * color, sus etiquetas comerciales (ícono + palabra, una fila que baja a 2 líneas si no caben juntas) y el precio. Con una
 * campaña vigente (paso 2), el precio de lista tachado con «Válido hasta el dd.mm» a su derecha, y el que cobra la caja con su
 * «−20 %» en negro. Para la colaboradora: el código escrito (si la pistola falla se teclea), la fecha de impresión (si conviven
 * dos etiquetas de la misma prenda, la más nueva manda) y el QR que lee la caja.
 */
export function EtiquetaPrecio({
  etiqueta: e,
  impreso,
  vistaPrevia = false,
}: {
  etiqueta: DatosEtiqueta;
  impreso: string;
  /** La etiqueta mientras se arma (Prendas en consignación): su código todavía no existe, así que en lugar del QR va un recuadro. */
  vistaPrevia?: boolean;
}) {
  const unica = e.tallasDelModelo.length === 1 && esTallaUnica(e.tallasDelModelo[0]);
  const cobra = precioEtiqueta(e.campana ? e.precio - e.campana.descuento : e.precio);
  // «1,136.90» (8 caracteres) con su % no entra a tamaño completo en 34 mm: un punto menos de letra.
  const claseCobra = cobra.length >= 8 ? "etq-precio etq-precio-largo" : "etq-precio";
  // ¿La campaña que rebaja el precio ya sale en la fila de etiquetas? Entonces no se repite su nombre en el bloque de abajo.
  const campanaEnFila = campanaSaleEnLaFila(e);
  return (
    <article data-papel className={e.campana ? "etiqueta-precio etq-con-campana" : "etiqueta-precio"} aria-label={`Etiqueta de precio de ${e.prenda}`}>
      <header className={e.consignacion ? "etq-cab etq-cab-sigla" : "etq-cab"}>
        {/* El logo oficial (ADR-0446), en vector y negro: el mismo dibujo del lateral, nunca «CAYLA» escrito con una letra del sistema
            (Felipe, 2026-10-26). En vector la Brother lo dibuja nítido a su resolución (el PNG salía serruchado, 2026-09-25).
            Es la marca de CAYLA: el papel de otra empresa (CLAURE) lleva solo su nombre (Felipe, 2026-10-20, ADR-0463), y el de una
            prenda en consignación, la sigla de su dueño en una banda negra (Felipe, 2026-12-21, ADR-0751). */}
        {e.consignacion ? (
          <b>{e.consignacion.sigla}</b>
        ) : e.empresa.conLogo ? (
          <>
            <LogoCayla tinta="negro" className="etq-logo" />
            <span className="sr-only">{e.empresa.nombre}</span>
          </>
        ) : (
          <b>{e.empresa.nombre}</b>
        )}
      </header>

      {e.tallasDelModelo.length > 0 && (
        <>
          <p className="etq-rot">{unica || e.consignacion ? "Talla" : e.tallasDelModelo.length === 1 ? "Talla del modelo" : "Tallas del modelo"}</p>
          {/* Desde 8 tallas (XXS…XXXL, 24…38) la fila baja un punto de letra para caber en 53 mm sin pegarse. Una prenda en consignación
              tiene una sola talla (no hay modelo): va chica, como la única, y no compite con la banda de la sigla (ADR-0751). */}
          <div className={unica || e.consignacion ? "etq-tallas etq-unica" : e.tallasDelModelo.length >= 8 ? "etq-tallas etq-muchas" : "etq-tallas"}>
            {unica ? (
              <span className="etq-si">Talla única</span>
            ) : (
              e.tallasDelModelo.map((t) => (
                <span key={t} className={t === e.talla ? "etq-si" : undefined}>
                  {t}
                </span>
              ))
            )}
          </div>
        </>
      )}

      <p className="etq-prenda">{e.prenda}</p>
      {e.color && <p className="etq-color">{e.color}</p>}
      {/* Las etiquetas comerciales de la prenda (Felipe, 2026-09-29), TODAS iguales —ícono + palabra, en una fila bajo el color—,
          traigan descuento o no: la que rebaja el precio (Para liquidar, Black Friday…) no se dibuja distinto. Un ícono solo no
          dice qué es, por eso lleva su palabra. Son de identificación: el descuento es uno solo, el de `campana`. */}
      {e.iconos.length > 0 && (
        <ul className="etq-etiquetas" aria-label="Etiquetas de la prenda">
          {e.iconos.map((i) => (
            <li key={i.icono} className="etq-etiqueta" title={i.nombre}>
              <IconoEtiquetaPapel icono={i.icono} nombre={i.nombre} decorativo />
              <span>{i.rotulo}</span>
            </li>
          ))}
        </ul>
      )}
      {e.campana ? (
        <>
          {/* La fecha de validez va en la misma línea que el precio tachado (a la derecha, donde no había nada): así el bloque de
              precio no necesita su franja de «Precio válido hasta…» y la fila de etiquetas puede usar 2 líneas también con campaña
              (Felipe, 2026-09-29: si dos etiquetas no caben juntas, una debajo de la otra). */}
          <p className="etq-antes">
            <s>S/&nbsp;{precioEtiqueta(e.precio)}</s>
            {e.campana.hasta && <span className="etq-vence">Válido hasta el {fechaVigencia(e.campana.hasta)}</span>}
          </p>
          <div className="etq-ahora">
            {/* El mismo descuento exacto que cobra la caja (ADR-0302): el papel nunca dice otro precio ni otro %. */}
            <p className={claseCobra}>
              <small>S/</small>
              {cobra}
            </p>
            <span className="etq-pct">−{e.campana.pct.toLocaleString("es-PE", { maximumFractionDigits: 2 })}%</span>
          </div>
          {/* El nombre de la campaña ya está en la fila de etiquetas (su ícono y su palabra). Solo si la campaña NO salió en la
              fila —una etiqueta armada sin íconos— se nombra aquí, como antes: la campaña nunca queda sin decir cuál es. */}
          {!campanaEnFila && (
            <div className="etq-motivo">
              <b>{e.campana.nombre}</b>
            </div>
          )}
        </>
      ) : (
        <p className={claseCobra}>
          <small>S/</small>
          {cobra}
        </p>
      )}

      <footer className="etq-pie">
        <div className="etq-datos">
          {/* La marca de la prenda (Felipe, 2026-09-29), arriba del código: en el pie, a la izquierda del QR, sobra ~7 mm de alto
              con y sin campaña. Sobre el nombre no cabe: con campaña quedan 1,4 mm y el QR se saldría de la etiqueta. */}
          {e.marca && <span className="etq-marca">{e.marca}</span>}
          <span className="etq-cod">{e.codigo}</span>
          <small>Impreso {impreso}</small>
          <small className="etq-web">{e.empresa.web}</small>
        </div>
        <div className="etq-qr">
          {vistaPrevia ? <span className="etq-qr-previo" aria-hidden /> : <CodigoQR texto={e.codigo} ladoMm={LADO_QR_MM} />}
        </div>
      </footer>
    </article>
  );
}
