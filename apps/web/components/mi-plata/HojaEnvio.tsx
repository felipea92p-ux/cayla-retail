"use client";

import { useRef, useState, type RefObject } from "react";
import { Ban, Check } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { Modal } from "@/components/ui/Modal";
import { nombreCortoTienda } from "@/lib/compra-rapida-reglas";
import type { MarcasDeCompras } from "@/lib/marcas-de-compras-reglas";
import type { MiPlata } from "@/lib/mi-plata-reglas";
import { avisoDelEnvio, loQueLlevaElEnvio, pasosDelEnvio, resumenDelEnvio } from "@/lib/mis-compras-hojas-reglas";
import type { EnvioMio } from "@/lib/mis-envios-reglas";
import { sePuedeAnularEnvio } from "@/lib/envio-orden-reglas";
import { AnularEnvioModal } from "@/components/ordenes-compra/AnularEnvioModal";
import { primerNombreDe } from "@/lib/por-otra-persona-reglas";
import { useAnotadoPor } from "./PorOtra";
import { CodigoDeEnvio } from "./CodigoDeEnvio";
import { EtiquetaDeEnvio } from "./EtiquetaBolsa";

// Un envío (ADR-0782, parte 4): el código para la tienda, lo que pide hacer algo (nadie lo abrió hace días; la tienda contó otra cantidad), por dónde va y
// las bolsas que lleva, con el mismo sticker que tienen pegado. La abren la lista de envíos, una compra ya mandada y la ronda.
//
// Lo único que se hace aquí es «Anular envío», solo mientras va en camino (Felipe 2026-11-13): lo que llevaba vuelve a «Falta mandar» y sale otra vez con
// un código nuevo. La regla la cumple la base (`anular_envio` rechaza un envío que la sede ya abrió); la pantalla solo deja de ofrecerlo.
export function HojaEnvio({
  e,
  hoy,
  compras,
  marcas,
  onClose,
  volverA,
}: {
  e: EnvioMio;
  hoy: string;
  /** Las compras a la vista: de ahí salen la marca y el proveedor de cada bolsa. */
  compras: MiPlata["compras"];
  marcas?: MarcasDeCompras;
  onClose: () => void;
  volverA: RefObject<HTMLElement | null>;
}) {
  const [anulando, setAnulando] = useState(false);
  const anotadoPor = useAnotadoPor(e.id);
  // El botón que abrió «Anular»: al cancelar, el foco vuelve a él (`Boton` no pasa su ref).
  const botonAnular = useRef<HTMLElement | null>(null);
  const aviso = avisoDelEnvio(e, hoy);
  const lleva = loQueLlevaElEnvio(e, compras, marcas);
  return (
    <Modal titulo={nombreCortoTienda(e.destino)} subtitulo={<span className="block max-sm:pr-8">{resumenDelEnvio(e)}</span>} onClose={onClose} variante="hoja" tamano="mediana" conCerrar alCerrarEnfocar={volverA}>
      <div className="mch">
        <CodigoDeEnvio
          envio={{ numero: e.numero, destino: e.destino, prendas: e.prendas, fardos: e.fardos }}
          dice={e.estado === "en_camino" ? "La tienda lo busca con este código" : "Código del envío"}
          anulado={e.estado === "anulado"}
        />
        {aviso && (
          <Aviso tono="atencion" titulo={aviso.titulo}>
            {aviso.texto}
          </Aviso>
        )}
        <ol className="mch-pasos" aria-label="Por dónde va">
          {pasosDelEnvio(e, hoy, anotadoPor ? primerNombreDe(anotadoPor) : null).map((p) => (
            <li key={p.clave} data-falta={p.hecho ? undefined : ""}>
              <i aria-hidden>{p.hecho && <Check />}</i>
              <span>
                <b>{p.titulo}</b>
                <small>{p.detalle}</small>
              </span>
            </li>
          ))}
        </ol>
        {lleva.length > 0 && (
          <section>
            <h3 className="mch-t">{e.estado === "en_camino" || e.estado === "abierto" ? "Lo que lleva" : "Lo que llevaba"}</h3>
            <ul className="mch-filas">
              {lleva.map((l) => (
                <li key={l.clave}>
                  {l.sticker && <EtiquetaDeEnvio sigla={l.sigla} prendas={l.sticker} />}
                  <span className="mch-que">
                    <b>
                      {l.sticker && <span className="sr-only">Bolsa {l.sticker}, </span>}
                      {l.titulo}
                    </b>
                    {l.detalle && <span>{l.detalle}</span>}
                  </span>
                  <strong>
                    {l.cantidad}
                    <span className="sr-only"> {l.cantidad === 1 ? "prenda" : "prendas"}</span>
                  </strong>
                </li>
              ))}
            </ul>
          </section>
        )}
        {sePuedeAnularEnvio(e) && (
          <div className="pie-hoja-fijo pie-acciones">
            <Boton
              type="button"
              peso="peligro"
              onClick={(ev) => {
                botonAnular.current = ev.currentTarget;
                setAnulando(true);
              }}
            >
              <span className="inline-flex items-center gap-2">
                <Ban aria-hidden className="h-4 w-4" /> Anular envío
              </span>
            </Boton>
          </div>
        )}
        {anulando && (
          <AnularEnvioModal
            envio={{ id: e.id, numero: e.numero, sede: e.destino, unidades: e.prendas, version: null }}
            contexto={e.ronda ? `Ronda ${e.ronda}` : "Mis envíos"}
            queVuelve="vuelve a «Falta mandar»: corrige lo que haga falta y mándalo otra vez"
            onClose={() => setAnulando(false)}
            alAnular={onClose}
            volverA={botonAnular}
          />
        )}
      </div>
    </Modal>
  );
}
