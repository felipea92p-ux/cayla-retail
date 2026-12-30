"use client";

import { useRef, useState } from "react";
import { FileText } from "lucide-react";
import { BotonEditar } from "@/components/ui/BotonEditar";
import { Boton } from "@/components/ui/campos";
import { Chip } from "@/components/ui/Chip";
import { textoSticker } from "@/lib/compra-bolsas-reglas";
import { MEDIOS_PAGO_COMPRA, TIPOS_PAPEL, nombreCortoTienda, nombreSinSociedad, type TipoPapel } from "@/lib/compra-rapida-reglas";
import { soles } from "@/lib/compras-reglas";
import type { MarcasDeCompras } from "@/lib/marcas-de-compras-reglas";
import { horaDeMovimiento, siglaTienda, type CompraAnotada } from "@/lib/mi-plata-reglas";
import type { FilaMovimiento } from "@/lib/mis-compras-lista-reglas";
import { cuandoSeAnoto } from "@/lib/mis-compras-mesa-reglas";
import { prendasDichas, type Voz } from "@/lib/mis-compras-portada-reglas";
import { ESTADO_ENVIO, type EnvioMio } from "@/lib/mis-envios-reglas";
import { EtiquetaDeEnvio, PapelDeCompra } from "../EtiquetaBolsa";
import { HojaCorregirCompra } from "../HojaCorregirCompra";
import { HojaEnvio } from "../HojaEnvio";
import { alTitulo } from "./alTitulo";
import { QueSeCorrigio } from "./QueSeCorrigio";

// Una compra ya anotada, en la mesa (ADR-0782): cuánto fue, qué se pagó, qué papel dieron y dónde está cada bolsa. Solo se lee; mientras Compras no la
// complete, «Corregir» abre el mismo formulario ya lleno o, si se anotó prenda por prenda, la hoja de siempre.

type Destino = { clave: string; tienda: string; sticker: string | null; prendas: number; monto: number | null; envio: string | null; falta: boolean };

/** Cada bolsa con su sticker; una compra anotada prenda por prenda no tiene bolsas, y entonces es una fila por tienda. */
function destinosDe(c: CompraAnotada): Destino[] {
  if (c.bolsas.length > 0) {
    return c.bolsas.map((b) => ({ clave: b.id, tienda: b.tienda, sticker: textoSticker(b.sticker), prendas: b.prendas, monto: c.bolsas.length > 1 ? b.monto : null, envio: b.envio, falta: b.envio === null }));
  }
  return c.tiendas.map((t) => ({ clave: t, tienda: t, sticker: null, prendas: c.tiendas.length === 1 ? c.prendas : 0, monto: null, envio: null, falta: c.porMandar.includes(t) }));
}

export function VerCompra({
  c,
  fila,
  compras,
  marcas,
  envios,
  hoy,
  voz,
  onCorregir,
}: {
  c: CompraAnotada;
  fila: FilaMovimiento;
  /** Las compras a la vista: un envío lleva bolsas de varias. */
  compras: CompraAnotada[];
  marcas?: MarcasDeCompras;
  envios: readonly EnvioMio[];
  hoy: string;
  voz: Voz;
  /** Corregir una compra por bolsa en el formulario de la mesa. `null`: la base todavía no sabe (20261230022000 sin aplicar). */
  onCorregir: (() => Promise<void>) | null;
}) {
  const [abriendo, setAbriendo] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [envio, setEnvio] = useState<EnvioMio | null>(null);
  // Quien abrió la hoja recibe el foco al cerrarla.
  const origen = useRef<HTMLElement | null>(null);
  const corregir = useRef<HTMLSpanElement>(null);
  const debe = Math.round((c.monto - c.pagado) * 100) / 100;
  const medio = MEDIOS_PAGO_COMPRA.find((m) => m.clave === c.medioPago)?.etiqueta;
  const pendiente = fila.m.estado.pendiente;
  const porBolsas = c.bolsas.length > 0;
  // Si la base no sabe corregir una compra por bolsa, se dice qué hacer: nunca un botón que falla.
  const corregible = pendiente && (!porBolsas || onCorregir !== null);
  const papel = c.tipo in TIPOS_PAPEL ? TIPOS_PAPEL[c.tipo as TipoPapel].nombre : c.tipo;

  return (
    <article className="mcm-ver" aria-label={`Compra de ${fila.titulo}`}>
      <header className="mcm-tit">
        <h2 tabIndex={-1} ref={alTitulo}>
          {fila.titulo}
        </h2>
        <p className="mcm-datos">
          {nombreSinSociedad(c.proveedor) !== fila.titulo && <span>{nombreSinSociedad(c.proveedor)}</span>}
          <span>{cuandoSeAnoto(c.creadoEn, hoy, horaDeMovimiento(fila.m))}</span>
          <QueSeCorrigio papelId={c.id} compra={fila.titulo} hoy={hoy} />
        </p>
      </header>
      <div className="mcm-cuerpo">
        <div className="mcm-nueva">
          <div className="mcm-foto">
            {c.conFoto === false || c.tipo === "sin_comprobante" ? (
              <span className="mcm-camara" data-quieta>
                <FileText aria-hidden className="mcm-camara-icono" />
                <span>{c.tipo === "sin_comprobante" ? "No dieron papel" : "Sin foto del papel"}</span>
              </span>
            ) : (
              <span className="mcm-papelote">
                <PapelDeCompra conFoto />
              </span>
            )}
          </div>
          <div className="mcm-campos">
            <p className="mcm-total">
              <strong>{soles(c.monto)}</strong>
              <span>{c.prendas > 0 ? `${prendasDichas(c.prendas)}, ${soles(c.monto / c.prendas)} cada una` : ""}</span>
            </p>
            <dl className="mcm-cuentas">
              <dt>{voz.tuya ? "Pagaste" : "Pagó"}</dt>
              <dd>{c.pagado > 0 ? `${soles(c.pagado)}${medio ? ` por ${medio}` : ""}` : "Todavía nada"}</dd>
              {debe > 0 && (
                <>
                  <dt>Le falta</dt>
                  <dd data-falta>{soles(debe)}, lo paga Compras</dd>
                </>
              )}
              <dt>Papel</dt>
              <dd>{papel}</dd>
              {fila.m.delDia && (
                <>
                  <dt>Compra del</dt>
                  <dd>{fila.m.delDia}</dd>
                </>
              )}
            </dl>
            <ul className="mcm-destinos">
              {destinosDe(c).map((d) => {
                const suyo = d.envio ? envios.find((e) => e.numero === d.envio) : undefined;
                return (
                  <li key={d.clave}>
                    <EtiquetaDeEnvio sigla={siglaTienda(d.tienda)} prendas={d.sticker ?? "—"} />
                    <span className="mcm-destino">
                      <b>{nombreCortoTienda(d.tienda)}</b>
                      {d.prendas > 0 && <span>{d.monto === null ? prendasDichas(d.prendas) : `${prendasDichas(d.prendas)}, ${soles(d.monto)}`}</span>}
                    </span>
                    {suyo ? (
                      <Boton
                        type="button"
                        onClick={(e) => {
                          origen.current = e.currentTarget;
                          setEnvio(suyo);
                        }}
                      >
                        {ESTADO_ENVIO[suyo.estado].texto}
                      </Boton>
                    ) : (
                      <Chip tono={d.falta ? "ambar" : "verde"} versalitas={false}>
                        {d.falta ? "Falta mandar" : "Ya salió"}
                      </Chip>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
      <footer className="mcm-pie">
        <p>{!pendiente ? "Compras ya la revisó: si algo está mal, avísale." : corregible ? "" : "Si algo está mal, avísale a Compras: todavía no la completa."}</p>
        {corregible && (
          <span ref={corregir}>
            <BotonEditar
              guia="mesa.corregir"
              cargando={abriendo}
              textoCargando="Abriendo…"
              onClick={() => {
                if (porBolsas && onCorregir) {
                  setAbriendo(true);
                  return void onCorregir().finally(() => setAbriendo(false));
                }
                origen.current = corregir.current?.querySelector("button") ?? null;
                setCorrigiendo(true);
              }}
            >
              Corregir
            </BotonEditar>
          </span>
        )}
      </footer>
      {corrigiendo && <HojaCorregirCompra papelId={c.id} onClose={() => setCorrigiendo(false)} volverA={origen} />}
      {envio && <HojaEnvio e={envio} hoy={hoy} compras={compras} marcas={marcas} onClose={() => setEnvio(null)} volverA={origen} />}
    </article>
  );
}
