"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Chip } from "@/components/ui/Chip";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { useRouter } from "next/navigation";
import { BadgePercent, Check, MessageCircle } from "lucide-react";
import { METODOS_PAGO, type MetodoPago } from "@cayla-retail/shared";
import { EntradaMonto } from "@/components/ui/CampoMonto";
import { codigoPrenda } from "@/lib/prenda-reglas";
import { RAZON_CAMPANA, descuentoDeCampana, totalDeLineas } from "@/lib/vender-reglas";
import {
  descuentoParaGuardar,
  descuentosVigentes,
  lineaDescontada,
  quitarDelApartado,
  totalDescontado,
  type DescuentoManual,
} from "@/lib/apartar-descuento-reglas";
import { DescuentoApartado } from "@/components/apartados/DescuentoApartado";
import type { PrendaApartable } from "@/components/apartados/ApartarVista";
import { Modal, botonCancelar, campoEtiqueta, campoTexto } from "@/components/ui/Modal";
import { avisar } from "@/components/ui/Avisos";
import { money } from "@/lib/money";
import type { ItemCarrito } from "@/components/PuntoDeVenta";
import { LineaDelTicket } from "@/components/punto-de-venta/LineaDelTicket";
import { PieDeGrupo } from "@/components/punto-de-venta/PieDeGrupo";
import type { GrupoEnTicket } from "@/lib/ofertas-de-grupo";

/** Una fila de `previsualizar_edicion_separacion` (20261114032000): lo de antes por su id y lo que se suma como «nueva-…», con su parte del
 *  grupo y cuántas le faltan. */
type VistaDeLinea = { ref: string; variante_id: string; cantidad: number | string; descuento_grupo_unitario: number | string; faltan: number | string | null };
import { ICONO_METODO } from "@/components/punto-de-venta/iconoMetodo";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { diaLima, hoyLima } from "@/lib/fechas-lima";
import {
  FUNCIONES_APARTADOS,
  PRESETS_APARTADOS,
  avisoDeAbono,
  diasEsperaPorAbono,
  presetDe,
  type FuncionApartados,
  type PedidoApartado,
  enlaceWhatsapp,
  esConstancia,
  estadoVisible,
  formatoCelular,
  mensajeLiberacion,
  mensajeWhatsapp,
  paraQuienPedido,
  type MotivoLiberacion,
  soloDigitos,
  sumarDiasIso,
  textoDevolucion,
  type Apartado,
  type MedioDevolucionReal,
} from "@/lib/separaciones-reglas";
import { NOMBRE_CORTO, NOMBRE_METODO, TEXTO_REDONDEO } from "@/lib/recibo-reglas";
import { EstadoChip, ReciboApartado, fechaCorta } from "@/components/apartados/piezas";
import { comoDevolver, comoPagoAlEntregar, hoyPor, loQueDejo, pasosConLaPrenda, siNoViene } from "@/lib/apartados-hojas";
import { prendaDicha } from "@/lib/lista-dicha";
import { TicketDeEntrega, useReciboDeApartado } from "@/components/apartados/useReciboDeApartado";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useResponsable } from "@/lib/useResponsable";
import { useTituloDeImpresion } from "@/lib/useTituloDeImpresion";
import { firmar } from "@/lib/responsable-reglas";
import { useIntento } from "@/lib/useIntento";
import { huellaDe } from "@/lib/intento-reglas";
import { AvisoIntentoIncierto, avisarCongelado } from "@/components/ui/AvisoIntentoIncierto";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { useCuentasParaElegir } from "@/components/finanzas/CampoCuenta";
import { ayudaCuenta, cuentaEfectiva, hayCuentasPara, opcionesDeCuenta } from "@/lib/cuenta-sellada-reglas";
import { CampoSelect, Boton } from "@/components/ui/campos";
import { Aviso } from "@/components/ui/Aviso";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { Buscador } from "@/components/ui/Buscador";
import { Casilla } from "@/components/ui/Casilla";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { imprimirBoleta, useDespertarAyudante } from "@/components/impresion/imprimirBoleta";

const CANTIDAD_DE_LINEA = reglaDeEntero();

/** La tienda del apartado: el combo «Responsable» lista a quien está de turno AHÍ, no en otra sede activa. */
export type UbicacionApartado = { ubicacionId: string; etiqueta: string };

/** Imprime y cierra cuando el navegador avisa que terminó (mismo criterio que «Venta registrada»). */
function imprimirYSeguir(cerrar: () => void) {
  return imprimirBoleta().then((fin) => {
    if (fin !== "frenada") cerrar();
  });
}

/** Los botones van en un pie pegado al fondo de la hoja: con la pantalla baja (captura de Felipe, 2026-09-26) quedaban
 *  debajo del borde y se cortaban. Desde la Mínima (ADR-0720) son dos: imprimir el papel o seguir sin imprimir («Solo imprimir» se fue:
 *  una pregunta, una respuesta); Enter imprime y Esc sigue, sin escribirlo (dos ciegas: «hablan de teclas, pero yo uso el mouse»). Es el pie del sistema (`pie-hoja-fijo`, globals.css): él
 *  compensa el relleno de `<Modal>`, pinta el vidrio y baja lo que la hoja reserve (ADR-0185, act. 2026-11-18). Antes era
 *  un `sticky -bottom-6` propio: en la hoja de vidrio quedaba 4 px corto y, con una reserva, a media hoja. Lo suyo es la
 *  línea de arriba y el aire entre sus filas. */
function Botones({ cerrar, principal }: { cerrar: () => void; principal: string }) {
  // Un doble clic (o Enter, Enter) imprimía dos veces (/chaos 2026-11-28): mientras la impresión está en marcha, otro toque no hace nada.
  const imprimiendo = useRef(false);
  return (
    <div className="pie-hoja-fijo space-y-2 border-t border-sand pt-3">
      <BotonImprimir
        peso="primario"
        autoFocus
        onClick={() => {
          if (imprimiendo.current) return;
          imprimiendo.current = true;
          void imprimirYSeguir(cerrar).finally(() => {
            imprimiendo.current = false;
          });
        }}
        className="w-full"
      >
        {principal}
      </BotonImprimir>
      <button type="button" onClick={cerrar} className={`${botonCancelar} w-full`}>
        Sin imprimir
      </button>
    </div>
  );
}

/** El código del apartado y un celular no se parten al final de una línea («APT-TRU-» arriba y «0042» abajo no se lee). */
function sinPartir(texto: string) {
  return texto.split(/(APT-[A-Z]+-\d+|\d{3} \d{3} \d{3})/).map((parte, i) =>
    i % 2 ? (
      <span key={i} className="whitespace-nowrap">
        {parte}
      </span>
    ) : (
      parte
    ),
  );
}

/** «Apartado registrado» (la Mínima, ADR-0720): primero lo que hay que hacer con la prenda en la mano (era lo único que había que HACER y
 *  quedaba al final, bajo el borde); después lo que dejó hoy, el vuelto y el papel. La fecha límite ya se dijo en el cobro y sale en la
 *  constancia. */
export function ApartadoRegistradoModal({ apartado, vuelto, sede, onClose }: { apartado: Apartado; vuelto: number; sede: string; onClose: () => void }) {
  // Despierta al ayudante de la Mac: al imprimir, la boleta sale en 0,5 s y no en 1,1 (ADR-0670).
  useDespertarAyudante();
  const a = apartado;
  useTituloDeImpresion(a.codigo); // el PDF sale como «APT-TRU-0004.pdf», no «Retail - CAYLA.pdf»
  const [hechos, setHechos] = useState<boolean[]>([false, false, false]);
  const pasos = pasosConLaPrenda(a, esConstancia(a));
  const dejo = loQueDejo(a);
  return (
    <Modal titulo="Apartado registrado" subtitulo={`Apartado ${a.codigo}`} onClose={onClose}>
      {(cerrar) => (
        <div className="space-y-4">
          <fieldset className="card-cayla space-y-2 p-4">
            <legend className="sr-only">Con la prenda en la mano</legend>
            <p className="label-cayla text-xs text-tinta/60">Ahora, con la prenda en la mano</p>
            {pasos.map((t, i) => (
              <label key={i} className="flex cursor-pointer items-start gap-2.5 text-sm">
                <Casilla marcada={hechos[i]} onCambio={() => setHechos((h) => h.map((x, j) => (j === i ? !x : x)))} etiqueta={t} className="mt-0.5 shrink-0" />
                <span className={hechos[i] ? "text-tinta/50 line-through" : "text-tinta"}>{sinPartir(t)}</span>
              </label>
            ))}
          </fieldset>
          <div className="card-cayla p-5 text-center">
            <p className="label-cayla text-xs text-verde-profundo">Dejó hoy</p>
            <p className="font-display mt-2 text-3xl tabular-nums text-tinta">{money(dejo.monto)}</p>
            <p className="mt-1 text-sm text-tinta/70">{dejo.detalle}</p>
          </div>
          {vuelto > 0 && (
            <div className="flex items-baseline justify-between rounded-xl border border-tinta/15 bg-papel px-4 py-3">
              <span className="label-cayla text-xs text-tinta/70">Entregar vuelto</span>
              <span className="font-display text-3xl tabular-nums text-tinta">{money(vuelto)}</span>
            </div>
          )}
          <div className="card-cayla space-y-2.5 p-4 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              {esConstancia(a) ? (
                <>
                  <span className="whitespace-nowrap text-tinta">
                    Constancia <span className="font-mono">{a.codigo}</span>
                  </span>
                  <span className="text-sm text-tinta/60">No es comprobante de pago</span>
                </>
              ) : (
                <>
                  <span className="text-tinta">
                    Boleta de anticipo <span className="whitespace-nowrap font-mono">{a.comprobanteAnticipo}</span>
                  </span>
                  <span className="text-sm text-tinta/60">Pendiente de enviar</span>
                </>
              )}
            </div>
            <div className="space-y-0.5 border-t border-sand pt-2.5 text-sm text-tinta/80">
              {a.pagos.map((p, i) => (
                <p key={i} className="flex justify-between tabular-nums">
                  <span>{NOMBRE_METODO[p.metodo] ?? p.metodo}</span>
                  <span>{money(p.monto)}</span>
                </p>
              ))}
            </div>
            <p className="break-words border-t border-sand pt-2.5 text-sm text-tinta/70">
              Cliente: <span className="text-tinta">{a.nombres} {a.apellidos}</span>. {sinPartir(siNoViene(a))}
            </p>
          </div>
          <Botones cerrar={cerrar} principal={esConstancia(a) ? "Imprimir constancia" : "Imprimir boleta"} />
          <ReciboApartado apartado={a} tipo="anticipo" sede={sede} />
        </div>
      )}
    </Modal>
  );
}

export function ApartadoEntregadoModal({ apartado, pagadoHoy, vuelto, redondeo = 0, sede, onClose }: { apartado: Apartado; pagadoHoy: { metodo: string; monto: number }[]; vuelto: number; /** Lo que no se cobró por llevar el efectivo del saldo a S/ 0.10 (ADR-0311). */ redondeo?: number; sede: string; onClose: () => void }) {
  // Despierta al ayudante de la Mac: al imprimir, la boleta sale en 0,5 s y no en 1,1 (ADR-0670).
  useDespertarAyudante();
  const a = apartado;
  useTituloDeImpresion(a.codigo);
  // Un apartado nuevo imprime LA boleta o factura de siempre (con su QR y su número); uno viejo, su ticket de antes (ADR-0399).
  const recibo = useReciboDeApartado(a, sede, redondeo, esConstancia(a));
  return (
    <Modal titulo="Apartado entregado" subtitulo={`Apartado ${a.codigo}`} onClose={onClose}>
      {(cerrar) => (
        <div className="space-y-4">
          <div className="card-cayla p-5 text-center">
            <p className="label-cayla text-xs text-verde-profundo">Liquidado</p>
            <p className="font-display mt-2 text-3xl tabular-nums text-tinta">{money(a.total)}</p>
            <p className="mt-1 text-sm text-tinta/70">{comoPagoAlEntregar(a, pagadoHoy)}</p>
          </div>
          {vuelto > 0 && (
            <div className="flex items-baseline justify-between rounded-xl border border-tinta/15 bg-papel px-4 py-3">
              <span className="label-cayla text-xs text-tinta/70">Entregar vuelto</span>
              <span className="font-display text-3xl text-tinta">{money(vuelto)}</span>
            </div>
          )}
          <div className="card-cayla space-y-2 p-4 text-sm text-tinta/80">
            <p className="flex justify-between tabular-nums"><span>Total de las prendas</span><span>{money(a.total)}</span></p>
            <p className="flex justify-between tabular-nums"><span>(−) {esConstancia(a) ? "Adelanto" : a.pagos.some((p) => p.abono) ? "Anticipos (apartado y abonos)" : `Anticipo ${a.comprobanteAnticipo}`}</span><span>−{money(a.adelanto)}</span></p>
            {pagadoHoy.map((p, i) => (
              <p key={i} className="flex justify-between tabular-nums text-tinta"><span>{hoyPor(p.metodo)}</span><span>{money(p.monto)}</span></p>
            ))}
            {redondeo > 0 && (
              <p className="flex justify-between tabular-nums text-tinta/70" data-redondeo><span>{TEXTO_REDONDEO}</span><span>{money(redondeo)}</span></p>
            )}
          </div>
          <Botones cerrar={cerrar} principal={recibo?.tipo === "factura" ? "Imprimir factura" : esConstancia(a) ? "Imprimir boleta" : "Imprimir ticket"} />
          {recibo ? <TicketDeEntrega recibo={recibo} codigo={a.codigo} /> : <ReciboApartado apartado={a} tipo="final" sede={sede} pagadoHoy={pagadoHoy} redondeo={redondeo} />}
        </div>
      )}
    </Modal>
  );
}

/**
 * «Reimprimir» (ADR-0367, Felipe 2026-10-09): el ticket de un apartado ya registrado, desde el Historial. Sale con «COPIA»
 * para que nadie lo confunda con uno nuevo. Un apartado entregado tiene dos: el del anticipo y el final; se elige cuál.
 * No escribe nada: solo vuelve a dibujar lo que la base ya tiene.
 */
export function ReimprimirApartadoModal({ apartado, sede, onClose }: { apartado: Apartado; sede: string; onClose: () => void }) {
  // Despierta al ayudante de la Mac: al imprimir, la boleta sale en 0,5 s y no en 1,1 (ADR-0670).
  useDespertarAyudante();
  const a = apartado;
  const conFinal = a.estado === "entregada" && !!a.comprobanteFinal;
  const constancia = esConstancia(a);
  const [cual, setCual] = useState<"anticipo" | "final">(conFinal ? "final" : "anticipo");
  const reciboFinal = useReciboDeApartado(a, sede, 0, constancia && conFinal);
  const numero = cual === "final" ? a.comprobanteFinal : constancia ? a.codigo : a.comprobanteAnticipo;
  useTituloDeImpresion(`${a.codigo}${cual === "final" ? "-final" : ""}`);
  return (
    <Modal titulo={conFinal ? "Reimprimir" : constancia ? "Reimprimir constancia" : "Reimprimir boleta"} subtitulo={`Apartado ${a.codigo}`} onClose={onClose} conCerrar>
      {() => (
        <div className="space-y-4">
          {conFinal && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Qué ticket imprimir">
              <button type="button" aria-pressed={cual === "final"} onClick={() => setCual("final")} className="pildora-cayla">{constancia ? "Boleta o factura" : "Boleta final"}</button>
              <button type="button" aria-pressed={cual === "anticipo"} onClick={() => setCual("anticipo")} className="pildora-cayla">{constancia ? "Constancia" : "Anticipo"}</button>
            </div>
          )}
          <div className="card-cayla space-y-1.5 p-4 text-sm">
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-tinta">
                {cual === "anticipo" && constancia ? "Constancia" : "Boleta"} <span className="font-mono">{numero ?? "—"}</span>
              </span>
              <span className="text-sm text-tinta/60">{cual === "final" ? (constancia ? "por el total" : "final") : constancia ? "no es comprobante de pago" : "anticipo"}</span>
            </p>
            <p className="text-sm text-tinta/70">
              {a.nombres} {a.apellidos} {cual === "final" ? `pagó ${money(a.total)} en total` : `dejó ${money(a.adelanto)} de ${money(a.total)}`}
            </p>
            <p className="text-sm text-tinta/60">Apartado el {fechaCorta(diaLima(a.creadaEn))}. Sale marcado como COPIA.</p>
          </div>
          <BotonImprimir peso="primario" autoFocus onClick={() => void imprimirBoleta()} className="w-full">
            Imprimir la copia
          </BotonImprimir>
          {cual === "final" && reciboFinal ? <TicketDeEntrega recibo={reciboFinal} codigo={a.codigo} /> : <ReciboApartado key={cual} apartado={a} tipo={cual} sede={sede} copia />}
        </div>
      )}
    </Modal>
  );
}

/**
 * Liberar = cancelar el apartado. Al quedar liberado, la hoja no se cierra: ofrece avisarle al cliente por WhatsApp
 * (Felipe 2026-11-16), con un mensaje según el motivo. El chat se abre en el toque de «Avisar por WhatsApp» (el navegador
 * no deja abrir una ventana después de esperar a la base) y lo envía la persona; no se anota nada más en la base.
 */
export function LiberarModal({ apartado, ubicacion, onClose }: { apartado: Apartado; ubicacion: UbicacionApartado; onClose: () => void }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [motivo, setMotivo] = useState<MotivoLiberacion | null>(null);
  const [liberado, setLiberado] = useState(false);
  // Liberar guarda en la tienda (las prendas vuelven a venderse): pide Responsable (ADR-0161), vacío al abrir.
  const responsable = useResponsable(ubicacion, { modo: "atencion" }); // módulo Punto de venta: «¿Quién está atendiendo?», vacío al abrir
  async function liberar(cerrar: () => void) {
    if (!motivo || !responsable.listo) return;
    setEnviando(true);
    const { error } = await firmar(
      createClient().rpc("liberar_separacion", { p_separacion_id: apartado.id, p_motivo: motivo }),
      responsable.firma(),
    );
    setEnviando(false);
    responsable.despues(error);
    if (error) return avisar.error(traducirError(error, "cancelar el apartado"));
    avisar.exito("Apartado cancelado", { detalle: `Falta devolverle ${money(apartado.adelanto)} a ${apartado.nombres}.` });
    router.refresh();
    // Sin celular (ADR-0367) no hay a quién escribirle: se cierra como siempre.
    if (!apartado.celular) return cerrar();
    setLiberado(true);
  }
  const mensaje = motivo ? mensajeLiberacion(apartado, ubicacion.etiqueta, motivo) : "";
  const opciones: { id: NonNullable<typeof motivo>; texto: string }[] = [
    { id: "vencio", texto: "Venció y no vino" },
    { id: "clienta_desistio", texto: "El cliente desistió" },
    { id: "error_de_carga", texto: "Fue un error al apartar" },
  ];
  return (
    <Modal
      titulo={liberado ? `Avisarle a ${apartado.nombres}` : "¿Cancelar el apartado?"}
      subtitulo={liberado ? `Apartado ${apartado.codigo}, WhatsApp ${formatoCelular(apartado.celular)}` : `Apartado ${apartado.codigo} de ${apartado.nombres} ${apartado.apellidos}`}
      onClose={onClose}
    >
      {(cerrar) =>
        liberado ? (
          <AvisoDeCancelacion apartado={apartado} mensaje={mensaje} cerrar={cerrar} />
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-tinta/80">
              Las prendas vuelven a estar disponibles para vender. El adelanto de <b>{money(apartado.adelanto)}</b> queda por devolver, por {textoDevolucion(apartado)}.
            </p>
            <div role="radiogroup" aria-label="Por qué se cancela" className="grid gap-1.5">
              {opciones.map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={motivo === o.id} onClick={() => setMotivo(o.id)} className={`rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ${motivo === o.id ? "border-tinta bg-tinta text-papel" : "border-sand hover:border-tinta/40"}`}>
                  {o.texto}
                </button>
              ))}
            </div>
            <ComboResponsable control={responsable} deshabilitado={enviando} />
            <div className="pie-acciones pie-hoja-fijo">
              <button type="button" onClick={cerrar} className="btn-cayla btn-secundario">Mejor no</button>
              <Boton peso="primario" cargando={enviando} textoCargando="Cancelando…"
                type="button"
                disabled={!motivo || enviando || !responsable.listo}
                title={!motivo ? "Elige por qué se cancela." : (responsable.motivo ?? undefined)}
                onClick={() => liberar(cerrar)}
              >
                Sí, cancelar apartado
              </Boton>
            </div>
          </div>
        )
      }
    </Modal>
  );
}

/** El mensaje de «apartado cancelado» y su botón: lo comparten la hoja de liberar (al terminar) y la fila de un apartado liberado.
 *  El chat se abre en el mismo toque (el navegador no deja abrir una ventana después de esperar) y lo envía la persona. */
function AvisoDeCancelacion({ apartado, mensaje, cerrar }: { apartado: Apartado; mensaje: string; cerrar: () => void }) {
  return (
    <div className="space-y-4">
      <div className="card-cayla space-y-2 p-4">
        <p className="label-cayla text-xs text-tinta/60">Mensaje para {apartado.nombres}</p>
        <p className="rounded-xl rounded-bl-sm vd-placa px-3.5 py-3 text-sm text-tinta">{sinPartir(mensaje)}</p>
      </div>
      <div className="pie-acciones pie-hoja-fijo">
        <button type="button" onClick={cerrar} className="btn-cayla btn-secundario">Ahora no</button>
        <Boton
          type="button"
          peso="primario"
          autoFocus
          onClick={() => {
            window.open(enlaceWhatsapp(apartado.celular, mensaje), "_blank", "noopener,noreferrer");
            cerrar();
          }}
        >
          <span className="flex items-center justify-center gap-2">
            <MessageCircle className="-my-1 h-4 w-4" aria-hidden />
            Avisar por WhatsApp
          </span>
        </Boton>
      </div>
    </div>
  );
}

/**
 * Avisar desde la fila de un apartado liberado (Felipe 2026-11-16): para el que «se liberó solo» al vencer su gracia, que nunca pasó
 * por la hoja de liberar, y para el que se liberó con «Ahora no». La fila no trae el motivo: el que se liberó solo venció; del otro,
 * el mensaje solo dice que se canceló. No anota nada en la base.
 */
export function AvisoCancelacionModal({ apartado, ubicacion, onClose }: { apartado: Apartado; ubicacion: UbicacionApartado; onClose: () => void }) {
  const mensaje = mensajeLiberacion(apartado, ubicacion.etiqueta, apartado.liberadaSola ? "vencio" : null);
  return (
    <Modal titulo={`Avisarle a ${apartado.nombres}`} subtitulo={`Apartado ${apartado.codigo}, WhatsApp ${formatoCelular(apartado.celular)}`} onClose={onClose}>
      {(cerrar) => <AvisoDeCancelacion apartado={apartado} mensaje={mensaje} cerrar={cerrar} />}
    </Modal>
  );
}

/** Devolver el adelanto (D4): por el medio que la clienta dejó anotado; efectivo solo si vino a la tienda. */
export function DevolverModal({
  apartado,
  ubicacion,
  cajaAbierta,
  onClose,
  onAvisar,
}: {
  apartado: Apartado;
  ubicacion: UbicacionApartado;
  cajaAbierta: boolean;
  onClose: () => void;
  /** Desde Pendientes (ADR-0720), donde la fila lleva un solo botón: avisarle por WhatsApp que se canceló queda aquí, junto a lo que se le devuelve. */
  onAvisar?: () => void;
}) {
  const router = useRouter();
  const [medio, setMedio] = useState<MedioDevolucionReal>(apartado.devolucionMedio);
  // El medio que pidió el cliente ya está elegido; los cinco se abren con «Lo devuelvo por otro medio».
  const [otroMedio, setOtroMedio] = useState(false);
  const [operacion, setOperacion] = useState("");
  const [cci, setCci] = useState("");
  const [intento, setIntento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const faltaOperacion = medio !== "efectivo" && !operacion.trim();
  const cciMalo = cci !== "" && soloDigitos(cci).length !== 20;
  const sinCaja = medio === "efectivo" && !cajaAbierta;
  // Registrar la devolución mueve dinero de la tienda: pide Responsable (ADR-0161), vacío al abrir.
  const responsable = useResponsable(ubicacion, { modo: "atencion" }); // módulo Punto de venta: «¿Quién está atendiendo?», vacío al abrir
  // «Sale de» (ADR-0195 F3b, situación 10): con Yape, Plin, transferencia o tarjeta se propone la cuenta de esta tienda para
  // ese medio; en efectivo sale del cajón, como siempre.
  const cuentas = useCuentasParaElegir("cobro", ubicacion.ubicacionId);
  const [cuentaElegida, setCuentaElegida] = useState<string | null>(null);
  const hayCuentas = medio !== "efectivo" && cuentas.listo && hayCuentasPara(cuentas.cuentas, "cobro", medio);
  const cuentaSale = hayCuentas ? cuentaEfectiva(cuentas.cuentas, "cobro", medio, cuentaElegida) : null;

  async function devolver(cerrar: () => void) {
    setIntento(true);
    if (faltaOperacion || cciMalo || sinCaja || !responsable.listo) return;
    setEnviando(true);
    const { data, error } = await firmar(
      createClient().rpc("registrar_devolucion_separacion", {
        p_separacion_id: apartado.id,
        p_medio: medio,
        p_operacion: operacion.trim() || undefined,
        p_cci: cci ? soloDigitos(cci) : undefined,
        p_cuenta_id: cuentaSale ?? undefined,
      } as never),
      responsable.firma(),
    );
    setEnviando(false);
    responsable.despues(error);
    if (error) return avisar.error(traducirError(error, "registrar la devolución", { confirmarAntesDeRepetir: true }));
    const aviso = (data as { aviso?: string | null } | null)?.aviso;
    avisar.exito("Devolución registrada", { detalle: aviso ?? `${money(apartado.adelanto)} a ${apartado.nombres}. Ya está en Historial.` });
    router.refresh();
    cerrar();
  }

  const medios: MedioDevolucionReal[] = ["yape", "plin", "transferencia", "efectivo", "tarjeta"];
  const como = comoDevolver(medio, { numero: apartado.devolucionNumero, celular: apartado.celular, adelanto: apartado.adelanto });
  return (
    <Modal titulo="Devolver el adelanto" subtitulo={`Apartado ${apartado.codigo} de ${apartado.nombres} ${apartado.apellidos}`} onClose={onClose}>
      {(cerrar) => (
        <div className="space-y-4">
          <div className="card-cayla p-4 text-center">
            <p className="label-cayla text-xs text-rojo-profundo">A devolver</p>{/* unificar-fijo: el rótulo de una cifra que sale de caja, no un aviso de error */}
            <p className="font-display mt-1 text-3xl text-tinta">{money(apartado.adelanto)}</p>
            <p className="mt-1 text-sm text-tinta/70">
              {como.antes}
              {como.destaque && <b className="whitespace-nowrap text-tinta">{como.destaque}</b>}
              {como.despues}
            </p>
            {onAvisar && apartado.celular !== "" && (
              <button type="button" onClick={onAvisar} className="btn-enlace mt-1 text-sm">
                Avisarle por WhatsApp que se canceló
              </button>
            )}
          </div>
          {!otroMedio ? (
            <button type="button" onClick={() => setOtroMedio(true)} className="btn-enlace text-sm">
              Lo devuelvo por otro medio
            </button>
          ) : (
          <div className="grid grid-cols-3 gap-1 rounded-xl vd-hundido p-1 sm:grid-cols-5">
            {medios.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={medio === m}
                onClick={() => setMedio(m)}
                style={medio === m ? { backgroundColor: "var(--ct)", color: "var(--cd)" } : undefined}
                className={`metodo-${m} flex h-14 flex-col items-center justify-center gap-1 rounded-lg text-sm capitalize transition-colors ${medio === m ? "shadow-sm" : "text-tinta/60 hover:bg-papel/60"}`}
              >
                {ICONO_METODO[m]}
                <span className="max-w-full truncate">{NOMBRE_CORTO[m] ?? m}</span>
              </button>
            ))}
          </div>
          )}
          {medio === "efectivo" ? (
            <p className={`rounded-lg border px-3 py-2 text-sm ${sinCaja ? "border-rojo/30 text-rojo-profundo" : "border-sand bg-crema text-tinta/75"}`}>
              {sinCaja ? "Para devolver en efectivo abre primero la caja de la tienda." : "Solo si el cliente vino a la tienda. Sale del cajón como «Devolución de apartado»."}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {medio === "transferencia" && (
                <label className="block">
                  <span className={campoEtiqueta}>CCI (si cambió)</span>
                  <input value={cci} onChange={(e) => setCci(e.target.value)} inputMode="numeric" placeholder={apartado.devolucionCciFinal ? `…${apartado.devolucionCciFinal}` : "20 dígitos"} className={`${campoTexto} font-mono`} />
                  {intento && cciMalo && <span className="text-sm text-rojo-profundo">El CCI tiene 20 dígitos.</span>}
                </label>
              )}
              <label className="block">
                <span className={campoEtiqueta}>N.º de operación</span>
                <input value={operacion} onChange={(e) => setOperacion(e.target.value)} autoFocus placeholder={como.operacion ?? "Obligatorio"} className={`${campoTexto} font-mono`} />
                {intento && faltaOperacion && <span className="text-sm text-rojo-profundo">Anótalo: es la prueba de que se devolvió.</span>}
              </label>
              <div className="sm:col-span-2">
                <CampoSelect
                  etiqueta="Lo mandas desde"
                  valor={cuentaSale ?? ""}
                  onValor={setCuentaElegida}
                  opciones={hayCuentas ? opcionesDeCuenta(cuentas.cuentas, "cobro", medio) : []}
                  marcador={!cuentas.listo ? "…" : hayCuentas ? undefined : "Sin cuenta configurada para este medio"}
                  deshabilitado={!hayCuentas}
                  pie={hayCuentas ? ayudaCuenta(cuentas.cuentas.find((c) => c.id === cuentaSale) ?? null, "sale", "cobro") : "Queda «sin cuenta» hasta que el líder la configure; se registra igual."}
                />
              </div>
            </div>
          )}
          {/* Con constancia no hay comprobante que anular: no se dice nada («correlativo» es palabra de contabilidad). Un apartado viejo sí. */}
          {!esConstancia(apartado) && (
            <p className="text-sm text-tinta/60">Se intentará la nota de crédito sobre la boleta {apartado.comprobanteAnticipo}; si SUNAT aún no la aceptó, queda pendiente con aviso.</p>
          )}
          <ComboResponsable control={responsable} deshabilitado={enviando} />
          <div className="pie-acciones pie-hoja-fijo">
            <button type="button" onClick={cerrar} className="btn-cayla btn-secundario">Mejor no</button>
            <Boton peso="primario" cargando={enviando} textoCargando="Registrando…" type="button" disabled={enviando || !responsable.listo} title={responsable.motivo ?? undefined} onClick={() => devolver(cerrar)}>
              Registrar devolución
            </Boton>
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * Recordar (Apartados v2, paso 1 — 20260926233000): escribirle a la clienta por WhatsApp y dejar constancia. Con varias
 * clientas es la cola del día, una tras otra; desde el botón de una fila, esa sola. El chat se abre ANTES de hablar con
 * la base: el navegador solo deja abrir una ventana en el mismo toque, no después de esperar una respuesta. Lo envía la
 * persona desde el WhatsApp de la tienda; el sistema no manda nada solo.
 */
export function RecordarModal({
  cola,
  ubicacion,
  hoy,
  onAvisada,
  onClose,
}: {
  cola: Apartado[];
  ubicacion: UbicacionApartado;
  hoy: string;
  onAvisada: (id: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pos, setPos] = useState(0);
  const [hechas, setHechas] = useState<ReadonlySet<string>>(() => new Set());
  const [enviando, setEnviando] = useState(false);
  // Avisar va sin responsable (Felipe, 2026-09-29): el aviso queda a nombre de la cuenta, sin combo.
  const actual = cola[Math.min(pos, cola.length - 1)];
  const mensaje = mensajeWhatsapp(actual, ubicacion.etiqueta, hoy);

  async function escribir(cerrar: () => void) {
    if (enviando) return;
    window.open(enlaceWhatsapp(actual.celular, mensaje), "_blank", "noopener,noreferrer");
    setEnviando(true);
    const { error } = await firmar(createClient().rpc("registrar_aviso_separacion", { p_separacion_id: actual.id }), firmaOmitida("aviso_apartado"));
    setEnviando(false);
    if (error) {
      return avisar.error(traducirError(error, "anotar el aviso"), { detalle: "El chat se abrió, pero el aviso no quedó anotado: vuelve a intentarlo." });
    }
    const nuevas = new Set([...hechas, actual.id]);
    setHechas(nuevas);
    onAvisada(actual.id);
    const siguiente = cola.findIndex((a) => !nuevas.has(a.id));
    if (siguiente >= 0) return setPos(siguiente);
    avisar.exito(nuevas.size === 1 ? `Aviso a ${actual.nombres} anotado` : `${nuevas.size} avisos anotados`);
    router.refresh();
    cerrar();
  }

  function saltar() {
    const resto = cola.map((_, i) => (pos + 1 + i) % cola.length).find((i) => !hechas.has(cola[i].id) && i !== pos);
    if (resto !== undefined) setPos(resto);
  }

  const varias = cola.length > 1;
  return (
    <Modal
      titulo={varias ? `Escribirles a los ${cola.length}` : `Escribirle a ${actual.nombres}`}
      subtitulo={varias ? `${hechas.size} de ${cola.length} avisados, desde el WhatsApp de ${ubicacion.etiqueta}` : `Apartado ${actual.codigo}, WhatsApp ${formatoCelular(actual.celular)}`}
      onClose={() => {
        if (hechas.size) router.refresh();
        onClose();
      }}
      tamano="mediana"
    >
      {(cerrar) => (
        <div className="space-y-4">
          {varias && (
            <>
              <BarraAvance pct={(hechas.size / cola.length) * 100} decorativa />
              <ul className="divide-y divide-sand overflow-hidden rounded-xl border border-sand">
                {cola.map((a, i) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => setPos(i)}
                      aria-current={a.id === actual.id ? "true" : undefined}
                      className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-left text-sm transition-colors ${a.id === actual.id ? "bg-crema" : "hover:bg-crema/60"}`}
                    >
                      <span className="min-w-0 flex-1 max-sm:basis-full">
                        <b className="font-semibold">{a.nombres} {a.apellidos}</b>{" "}
                        <span className="text-sm text-tinta/55 tabular-nums">{formatoCelular(a.celular)}</span>
                      </span>
                      {hechas.has(a.id) ? (
                        <span className="flex items-center gap-1 text-sm text-verde-profundo"><Check className="h-3.5 w-3.5" aria-hidden /> Avisado</span>
                      ) : (
                        <EstadoChip {...estadoVisible(a, hoy)} />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="card-cayla space-y-2 p-4">
            <p className="label-cayla text-xs text-tinta/60">Mensaje para {actual.nombres}</p>
            <p className="rounded-xl rounded-bl-sm vd-placa px-3.5 py-3 text-sm text-tinta">{sinPartir(mensaje)}</p>
            <p className="text-sm text-tinta/60">Se abre WhatsApp con este texto y lo envías tú. Al volver, queda anotado quién le escribió y cuándo.</p>
          </div>
          <div className="pie-acciones pie-hoja-fijo">
            {varias ? (
              <button type="button" onClick={saltar} disabled={cola.length - hechas.size <= 1} className="btn-cayla btn-secundario">
                Saltar
              </button>
            ) : (
              <button type="button" onClick={cerrar} className="btn-cayla btn-secundario">
                Mejor no
              </button>
            )}
            <Boton type="button" peso="primario" cargando={enviando} textoCargando="Anotando…" disabled={hechas.has(actual.id)} onClick={() => escribir(cerrar)} className="flex-1">
              <span className="flex items-center justify-center gap-2">
                <MessageCircle className="-my-1 h-4 w-4" aria-hidden />
                {varias ? "Abrir WhatsApp y seguir" : "Abrir WhatsApp"}
              </span>
            </Boton>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** El precio de hoy de una prenda del catálogo, con la campaña vigente (misma regla que la caja y `separar_prendas`). */
const descuentoHoy = (p: PrendaApartable) => (p.campana ? descuentoDeCampana(p.precio, p.campana.pct) : 0);
/** «Hueso, talla S (BLU-0001)»: el color y la talla dichos, y el código entre paréntesis (ADR-0716). */
const detalleVariante = (p: { color: string | null; talla: string | null; codigo: string | null; sku: string | null }) => {
  const dicho = prendaDicha({ color: p.color, talla: p.talla });
  const codigo = codigoPrenda(p);
  return dicho ? `${dicho}${codigo ? ` (${codigo})` : ""}` : codigo;
};

/**
 * Abonar a cuenta (Apartados v2, paso 2 — 20260927100000): la clienta paga una parte y la prenda sigue guardada. Desde ADR-0399 el abono
 * no emite comprobante (antes sacaba su boleta de anticipo y la final los descontaba); al recoger sale una boleta o factura por el total.
 * El plazo no cambia solo: se puede elegir esperarla
 * 2 días más, o 3 si el abono cubre la mitad o más de lo que le faltaba (Felipe, 2026-09-26).
 */
export function AbonarModal({ apartado, ubicacion, cajaAbierta, onClose }: { apartado: Apartado; ubicacion: UbicacionApartado; cajaAbierta: boolean; onClose: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  return (
    <Modal titulo="Abonar a cuenta" subtitulo={`Apartado ${apartado.codigo} de ${apartado.nombres} ${apartado.apellidos}`} onClose={onClose} bloqueado={ocupado}>
      {(cerrar) => <AbonarFormulario apartado={apartado} ubicacion={ubicacion} cajaAbierta={cajaAbierta} onListo={cerrar} onCancelar={cerrar} onOcupado={setOcupado} />}
    </Modal>
  );
}

/**
 * El cuerpo de «Abonar a cuenta», sin su hoja: lo usa `AbonarModal` y el detalle del apartado (ADR-0414), que lo muestra dentro de su
 * propia hoja. `onOcupado` avisa mientras el abono va en camino o quedó en duda, para que la hoja no se cierre con el dinero en el aire.
 */
export function AbonarFormulario({
  apartado,
  ubicacion,
  cajaAbierta,
  onListo,
  onCancelar,
  onOcupado,
}: {
  apartado: Apartado;
  ubicacion: UbicacionApartado;
  cajaAbierta: boolean;
  onListo: () => void;
  onCancelar: () => void;
  onOcupado?: (ocupado: boolean) => void;
}) {
  const router = useRouter();
  const [metodo, setMetodo] = useState<MetodoPago>("yape");
  const [monto, setMonto] = useState(0);
  const [esperar, setEsperar] = useState(false);
  // La marca del envío sigue a lo que se manda (/chaos 2026-10-13): si la respuesta se pierde, la hoja se congela hasta saber si
  // el abono quedó; cambiar el monto y reenviar con la marca vieja devolvía el abono anterior.
  const envio = useIntento("abonar_separacion");
  const enviando = envio.enviando;
  const [revisando, setRevisando] = useState(false);
  const ocupado = enviando || envio.incierto;
  useEffect(() => {
    onOcupado?.(ocupado);
  }, [ocupado, onOcupado]);
  const responsable = useResponsable(ubicacion, { modo: "atencion" });
  const saldo = apartado.saldo;
  const dias = diasEsperaPorAbono(monto, saldo);
  const hoy = hoyLima();
  const nuevaFecha = sumarDiasIso(apartado.venceEl < hoy ? hoy : apartado.venceEl, dias);
  const valido = monto > 0 && monto <= saldo;
  const rapidos = [20, 50].filter((x) => x < saldo);

  async function abonar(cerrar: () => void) {
    if (!valido || !responsable.listo || !cajaAbierta) return;
    const params = { p_separacion_id: apartado.id, p_pagos: [{ metodo, monto }], p_esperar: esperar };
    const res = await envio.enviar(huellaDe(params), (token, senal) =>
      firmar(createClient().rpc("abonar_separacion", { ...params, p_token: token }), responsable.firma()).abortSignal(senal),
    );
    if (res.tipo === "ocupado") return;
    if (res.tipo === "congelado") return avisarCongelado(avisar);
    responsable.despues(res.tipo === "error" || res.tipo === "incierto" ? res.error : null);
    // En duda: la hoja lo dice sobre los botones y se congela hasta saber qué pasó.
    if (res.tipo === "incierto") return;
    if (res.tipo === "error") return avisar.error(traducirError(res.error, "registrar el abono"));
    abonado((res.tipo === "ok" ? res.data : res.datos) as { vence_el?: string; saldo?: number } | null, cerrar);
  }

  async function revisar(cerrar: () => void) {
    setRevisando(true);
    const res = await envio.revisar();
    setRevisando(false);
    if (res.tipo === "hecho") return abonado(res.datos as { vence_el?: string; saldo?: number }, cerrar);
    if (res.tipo === "no_llego") {
      avisar.aviso("El abono no se registró", { detalle: "No se cobró nada. Revisa el monto y vuelve a registrarlo." });
      return;
    }
    if (res.tipo === "sin_respuesta") avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
  }

  function abonado(datos: { vence_el?: string; saldo?: number } | null, cerrar: () => void) {
    const r = datos ?? {};
    avisar.exito(`Abono de ${money(monto)} anotado`, {
      detalle: avisoDeAbono(apartado, { saldo: Number(r.saldo ?? saldo - monto), venceEl: esperar && r.vence_el ? r.vence_el : null }),
    });
    router.refresh();
    cerrar();
  }

  const cerrar = onListo;
  return (
    <div className="space-y-4">
      {/* En duda, nada se toca: otro monto reenviado podría cobrar el abono dos veces. */}
      <fieldset disabled={envio.incierto} className="min-w-0 space-y-4">
      <div className="card-cayla flex items-baseline justify-between p-4">
        <span className="text-sm text-tinta/70">Le falta</span>
        <span className="font-display text-2xl tabular-nums">{money(saldo)}</span>
      </div>
      <div className="grid grid-cols-3 gap-1 rounded-xl vd-hundido p-1 sm:grid-cols-5" role="radiogroup" aria-label="Cómo paga el abono">
        {METODOS_PAGO.map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={metodo === m}
            onClick={() => setMetodo(m)}
            style={metodo === m ? { backgroundColor: "var(--ct)", color: "var(--cd)" } : undefined}
            className={`metodo-${m} flex h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-sm capitalize transition-colors ${metodo === m ? "shadow-sm" : "text-tinta/60 hover:bg-papel/60"}`}
          >
            {ICONO_METODO[m]}
            <span className="max-w-full truncate">{NOMBRE_CORTO[m] ?? m}</span>
          </button>
        ))}
      </div>
      <label className="flex items-center justify-between gap-3 rounded-xl border border-sand bg-papel px-4 py-3">
        <span className="text-sm">Abona</span>
        <span className="flex items-center gap-1 border-b border-tinta/20 text-lg">
          <span className="text-tinta/50">S/</span>
          <EntradaMonto aria-label="Monto del abono" valor={monto} onCambio={setMonto} className="w-24 bg-transparent py-1 text-right tabular-nums outline-none" />
        </span>
      </label>
      <div className="flex flex-wrap gap-1.5">
        {rapidos.map((x) => (
          <button key={x} type="button" onClick={() => setMonto(x)} className="rounded-full border border-sand px-3 py-1 text-sm tabular-nums hover:border-taupe">
            {money(x)}
          </button>
        ))}
        <button type="button" onClick={() => setMonto(saldo)} className="rounded-full border border-sand px-3 py-1 text-sm tabular-nums hover:border-taupe">
          Todo: {money(saldo)}
        </button>
      </div>
      <BarraAvance pct={((apartado.adelanto + Math.max(0, monto)) / apartado.total) * 100} decorativa />
      <p className="flex justify-between text-sm text-tinta/60 tabular-nums">
        <span>Con este abono: {money(apartado.adelanto + Math.max(0, monto))} de {money(apartado.total)}</span>
        <b className="text-tinta">Le faltará {money(Math.max(0, saldo - monto))}</b>
      </p>
      {monto > saldo && <Aviso tono="error" chico>El abono no puede pasar lo que falta ({money(saldo)}).</Aviso>}
      <label className="flex cursor-pointer items-start gap-2.5 text-sm text-tinta/85">
        <Casilla marcada={esperar} onCambio={() => setEsperar(!esperar)} etiqueta={`Darle ${dias} días más`} className="mt-0.5 shrink-0" />
        <span>
          Darle {dias} días más: recoge hasta el <b>{fechaCorta(nuevaFecha)}</b>
        </span>
      </label>
      {/* Con constancia el abono no emite nada y eso no cambia qué se hace: no se dice. Un apartado viejo saca su boleta de anticipo. */}
      {!esConstancia(apartado) && <p className="rounded-xl vd-placa px-3.5 py-2.5 text-sm text-tinta/75">Sale una boleta de anticipo por el abono. Al recoger, la boleta final descuenta todos los anticipos.</p>}
      <ComboResponsable control={responsable} deshabilitado={enviando} />
      </fieldset>
      {envio.incierto && <AvisoIntentoIncierto onRevisar={() => revisar(cerrar)} revisando={revisando} />}
      <div className="pie-acciones pie-hoja-fijo">
        <button type="button" onClick={onCancelar} disabled={envio.incierto} className="btn-cayla btn-secundario">Mejor no</button>
        <Boton peso="primario" cargando={enviando}
          type="button"
          disabled={!valido || enviando || revisando || !responsable.listo || !cajaAbierta}
          title={!cajaAbierta ? "Abre la caja para cobrar el abono." : (responsable.motivo ?? undefined)}
          onClick={() => abonar(cerrar)}
        >
          {envio.incierto ? "Volver a intentar" : `Registrar abono de ${money(Math.max(0, monto))}`}
        </Boton>
      </div>
    </div>
  );
}

/**
 * Editar las prendas de un apartado abierto (paso 4 — 20260927120000): quitar, sumar o cambiar la talla, todo o nada.
 * Lo nuevo entra con el precio y la campaña de HOY; el adelanto ya recibido no cambia. Si el nuevo total quedara por
 * debajo de lo que ya pagó, la base lo rechaza (qué hacer con esa diferencia lo decide Felipe).
 * Lo que se suma puede llevar un descuento a mano (ADR-0584, Felipe 2026-10-30), con la misma hoja y las mismas cuentas que Apartar;
 * lo que ya estaba conserva el suyo y no se toca.
 */
export function EditarApartadoModal({
  apartado,
  prendas,
  ubicacion,
  onClose,
}: {
  apartado: Apartado;
  prendas: PrendaApartable[];
  ubicacion: UbicacionApartado;
  onClose: () => void;
}) {
  const router = useRouter();
  const porId = useMemo(() => new Map(prendas.map((p) => [p.varianteId, p])), [prendas]);
  const escrita = useCantidadEscrita(CANTIDAD_DE_LINEA);
  const [quitar, setQuitar] = useState<ReadonlySet<string>>(() => new Set());
  const [sumar, setSumar] = useState<{ varianteId: string; cantidad: number }[]>([]);
  const [texto, setTexto] = useState("");
  // ADR-0584: los descuentos a mano de lo que se suma, por variante, y la hoja abierta (con las prendas que arrancan marcadas).
  const [descuentos, setDescuentos] = useState<Record<string, DescuentoManual>>({});
  const [hojaDescuento, setHojaDescuento] = useState<string[] | null>(null);
  // La marca del envío sigue a lo que se manda (/chaos 2026-10-13): si la respuesta se pierde, la hoja se congela hasta saber si
  // la edición quedó.
  const envio = useIntento("editar_separacion");
  const enviando = envio.enviando;
  const [revisando, setRevisando] = useState(false);
  const responsable = useResponsable(ubicacion, { modo: "atencion" });

  const quedan = apartado.prendas.filter((p) => !quitar.has(p.itemId));
  // Lo que se suma, con el descuento que de verdad lleva: el puesto a mano si supera a su campaña; si no, la campaña (ADR-0584).
  const conDescuento = descuentosVigentes(descuentos, sumar.map((l) => l.varianteId));
  const lineasNuevas = sumar.flatMap((l) => {
    const p = porId.get(l.varianteId);
    return p ? [lineaDescontada(p, l.cantidad, conDescuento[l.varianteId])] : [];
  });
  const nuevaDe = new Map(lineasNuevas.map((l) => [l.varianteId, l]));
  const descontadoNuevo = totalDescontado(lineasNuevas);
  const totalQuedan = quedan.reduce((t, p) => t + (p.precioUnitario - p.descuentoUnitario) * p.cantidad, 0);
  // ADR-0655 (parte 4): con una oferta de grupo en juego (lo apartado o lo que se suma), los grupos se vuelven a armar con el trato que el
  // apartado guardó, y el total lo da la base (`previsualizar_edicion_separacion`): la hoja no lo adivina. Sin grupos, como siempre.
  const cambio = quitar.size > 0 || sumar.length > 0;
  const conGrupos = apartado.prendas.some((p) => p.ofertaGrupo) || sumar.some((l) => porId.get(l.varianteId)?.ofertaGrupo);
  const paraLaBase = {
    p_separacion_id: apartado.id,
    p_quitar: [...quitar],
    p_agregar: lineasNuevas.map((l) => ({
      variante_id: l.varianteId,
      cantidad: l.cantidad,
      precio_unitario: l.precioUnitario,
      ...descuentoParaGuardar(l),
    })),
  };
  const claveVista = cambio && conGrupos ? JSON.stringify(paraLaBase) : null;
  const [vista, setVista] = useState<{ clave: string; total: number; lineas: VistaDeLinea[] } | { clave: string; error: string } | null>(null);
  useEffect(() => {
    if (!claveVista) return;
    let vigente = true;
    const espera = window.setTimeout(async () => {
      const { data, error } = await createClient().rpc("previsualizar_edicion_separacion" as never, JSON.parse(claveVista) as never);
      if (!vigente) return;
      if (error || !data) return setVista({ clave: claveVista, error: traducirError(error, "calcular el total con la oferta", { lectura: true }) });
      const d = data as { total: number | string; lineas?: VistaDeLinea[] };
      setVista({ clave: claveVista, total: Number(d.total), lineas: d.lineas ?? [] });
    }, 300);
    return () => {
      vigente = false;
      window.clearTimeout(espera);
    };
  }, [claveVista]);
  const vistaAlDia = vista && claveVista && vista.clave === claveVista ? vista : null;
  const totalVista = vistaAlDia && "total" in vistaAlDia ? vistaAlDia.total : null;
  const calculando = claveVista !== null && !vistaAlDia;
  const totalNuevo = claveVista ? (totalVista ?? totalQuedan + totalDeLineas(lineasNuevas)) : totalQuedan + totalDeLineas(lineasNuevas);
  /** Lo que la vista previa dice de cada fila (por su id; lo nuevo, por prenda), como lo dice el ticket. */
  const grupoDeFila = (ref: string | null, varianteId: string, oferta: { titular: string; nombre: string } | null | undefined): GrupoEnTicket | null => {
    if (!oferta) return null;
    const filas = (vistaAlDia && "lineas" in vistaAlDia ? vistaAlDia.lineas : []).filter((x) => (ref ? x.ref === ref : x.ref.startsWith("nueva-") && x.variante_id === varianteId));
    if (filas.length === 0) return null;
    const ahorro = filas.reduce((a, x) => a + Math.round(Number(x.descuento_grupo_unitario) * Number(x.cantidad) * 100), 0) / 100;
    return { titular: oferta.titular, nombre: oferta.nombre, ahorro, faltan: Math.max(...filas.map((x) => Number(x.faltan ?? 0))) };
  };
  const debajo = totalNuevo < apartado.adelanto;
  const sinPrendas = quedan.length + sumar.length === 0;
  const sinId = apartado.prendas.some((p) => !p.itemId);

  const disponibleParaSumar = (id: string) => (porId.get(id)?.stockAqui ?? 0) - (sumar.find((l) => l.varianteId === id)?.cantidad ?? 0);
  /** Deja de sumar una prenda y, con ella, su descuento a mano (si vuelve, vuelve sin él). */
  function noSumar(varianteId: string) {
    setSumar((ls) => ls.filter((x) => x.varianteId !== varianteId));
    setDescuentos((d) => quitarDelApartado(d, [varianteId]));
  }
  function agregar(varianteId: string) {
    if (disponibleParaSumar(varianteId) <= 0) return avisar.error("No queda disponible para apartar en esta tienda.");
    setSumar((ls) => (ls.some((l) => l.varianteId === varianteId) ? ls.map((l) => (l.varianteId === varianteId ? { ...l, cantidad: l.cantidad + 1 } : l)) : [...ls, { varianteId, cantidad: 1 }]));
    setTexto("");
  }
  /** Cambiar la talla = sacar esta fila y apartar la otra, en la misma edición. */
  function cambiarTalla(itemId: string, varianteId: string) {
    setQuitar((q) => new Set([...q, itemId]));
    agregar(varianteId);
  }
  const buscados = useMemo(() => {
    const t = texto.trim().toLowerCase();
    if (!t) return [];
    return prendas
      .filter((p) => p.stockAqui > 0 && `${p.referencia} ${p.color ?? ""} ${p.talla ?? ""} ${codigoPrenda(p)}`.toLowerCase().includes(t))
      .slice(0, 6);
  }, [texto, prendas]);

  async function guardar(cerrar: () => void) {
    // Lo escrito en una cantidad no valió: antes de guardar lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (escrita.frenar()) return;
    if (!cambio || debajo || sinPrendas || !responsable.listo || calculando || (claveVista && totalVista === null)) return;
    const params = paraLaBase;
    // ADR-0655: con grupos, se guarda solo si el total es el que se vio (`editar_separacion_con_total`); la marca es la de `editar_separacion`,
    // que es quien la anota.
    const res = await envio.enviar(huellaDe(params), (token, senal) =>
      firmar(
        claveVista
          ? createClient().rpc("editar_separacion_con_total" as never, { ...params, p_token: token, p_total_esperado: totalVista } as never)
          : createClient().rpc("editar_separacion", { ...params, p_token: token }),
        responsable.firma(),
      ).abortSignal(senal),
    );
    if (res.tipo === "ocupado") return;
    if (res.tipo === "congelado") return avisarCongelado(avisar);
    responsable.despues(res.tipo === "error" || res.tipo === "incierto" ? res.error : null);
    // En duda: la hoja lo dice sobre los botones y se congela hasta saber qué pasó.
    if (res.tipo === "incierto") return;
    if (res.tipo === "error") return avisar.error(traducirError(res.error, "editar el apartado"));
    editado(cerrar);
  }

  async function revisar(cerrar: () => void) {
    setRevisando(true);
    const res = await envio.revisar();
    setRevisando(false);
    if (res.tipo === "hecho") return editado(cerrar);
    if (res.tipo === "no_llego") {
      avisar.aviso("La edición no se guardó", { detalle: "El apartado sigue como estaba. Revisa los cambios y vuelve a guardar." });
      return;
    }
    if (res.tipo === "sin_respuesta") avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
  }

  function editado(cerrar: () => void) {
    avisar.exito("Apartado editado", { detalle: `${apartado.codigo}: total ${money(totalNuevo)}, le falta ${money(totalNuevo - apartado.adelanto)}. La fecha no cambia.` });
    router.refresh();
    cerrar();
  }

  return (
    <Modal titulo="Editar prendas del apartado" subtitulo={`Apartado ${apartado.codigo} de ${apartado.nombres} ${apartado.apellidos}. La fecha límite no cambia.`} onClose={onClose} tamano="mediana" bloqueado={enviando || envio.incierto}>
      {(cerrar) => (
        <div className="space-y-4">
          {/* En duda, nada se toca: otra edición reenviada podría mover prendas dos veces. */}
          <fieldset disabled={envio.incierto} className="min-w-0 space-y-4">
          {sinId && <Aviso tono="atencion" chico>Para editar hace falta la actualización de la base de este paso: todavía no está aplicada.</Aviso>}
          <ul className="divide-y divide-sand overflow-hidden rounded-xl border border-sand">
            {/* Cada prenda es la fila del ticket de Vender (`LineaDelTicket`). Las que ya estaban apartadas van de solo lectura
                (su cantidad y su descuento no se tocan aquí): se pueden quitar —con «Deshacer»— o cambiar de talla; las que se suman
                llevan su «− 1 +» y su descuento, como en Apartar. */}
            {apartado.prendas.map((pr) => {
              const v = porId.get(pr.varianteId);
              const fuera = quitar.has(pr.itemId);
              const hermanas = v ? prendas.filter((h) => h.referencia === v.referencia && h.color === v.color) : [];
              // ADR-0655: su grupo como queda con la edición (la vista previa) o, sin cambios, como se apartó.
              const grupo = fuera
                ? null
                : (grupoDeFila(pr.itemId, pr.varianteId, pr.ofertaGrupo) ??
                  (pr.descuentoGrupoUnitario > 0 && pr.ofertaGrupo ? { ...pr.ofertaGrupo, ahorro: Math.round(pr.descuentoGrupoUnitario * pr.cantidad * 100) / 100, faltan: 0 } : null));
              const linea: ItemCarrito = {
                claveLinea: pr.itemId || pr.varianteId,
                varianteId: pr.varianteId,
                referencia: pr.referencia,
                sku: pr.sku,
                codigo: v?.codigo ?? null,
                cantidad: pr.cantidad,
                precioUnitario: pr.precioUnitario,
                // ADR-0655: la fila dice su propio descuento; la parte de la oferta de grupo va debajo, con el grupo armado de nuevo.
                descuentoUnitario: pr.descuentoUnitario - pr.descuentoGrupoUnitario,
                stockAqui: v?.stockAqui ?? 0,
                razonDescuento: pr.motivoDescuento ?? (pr.descuentoUnitario - pr.descuentoGrupoUnitario > 0 ? RAZON_CAMPANA : ""),
                razonDescuentoOtro: pr.motivoDescuentoDetalle ?? "",
                argumentoDescuento: pr.argumentoDescuento ?? "",
                campana: null,
              };
              return (
                <li key={pr.itemId || pr.varianteId} className={fuera ? "bg-crema/70" : ""}>
                  <LineaDelTicket
                    linea={linea}
                    detalle={v ? { color: v.color, talla: v.talla } : undefined}
                    bloqueado={enviando}
                    soloLectura
                    quitada={fuera}
                    onQuitar={() => {
                      if (!pr.itemId) return;
                      setQuitar((q) => (q.has(pr.itemId) ? new Set([...q].filter((x) => x !== pr.itemId)) : new Set([...q, pr.itemId])));
                    }}
                    onCantidad={() => {}}
                    escrita={escrita}
                    onDescuento={() => {}}
                    pie={
                      <>
                      {grupo && <PieDeGrupo g={grupo} />}
                      {!fuera && hermanas.length > 1 ? (
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Cambiar la talla">
                          <span>Cambiar talla</span>
                          {hermanas.map((h) => (
                            <button
                              key={h.varianteId}
                              type="button"
                              disabled={h.varianteId !== pr.varianteId && h.stockAqui <= 0}
                              onClick={() => h.varianteId !== pr.varianteId && cambiarTalla(pr.itemId, h.varianteId)}
                              className={`h-7 min-w-7 rounded-lg border px-2 text-xs font-semibold disabled:opacity-35 ${h.varianteId === pr.varianteId ? "border-tinta bg-tinta text-papel" : "border-sand hover:border-tinta/40"}`}
                            >
                              {h.talla ?? "—"}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      </>
                    }
                  />
                </li>
              );
            })}
            {sumar.map((l) => {
              const p = porId.get(l.varianteId)!;
              const nueva = nuevaDe.get(l.varianteId);
              if (!nueva) return null;
              const linea: ItemCarrito = {
                claveLinea: l.varianteId,
                varianteId: l.varianteId,
                referencia: p.referencia,
                sku: p.sku,
                codigo: p.codigo,
                cantidad: l.cantidad,
                precioUnitario: nueva.precioUnitario,
                descuentoUnitario: nueva.descuentoUnitario,
                stockAqui: p.stockAqui,
                razonDescuento: nueva.razonDescuento,
                razonDescuentoOtro: nueva.razonDescuentoOtro,
                argumentoDescuento: nueva.argumentoDescuento,
                campana: nueva.campana,
              };
              return (
                <li key={`n-${l.varianteId}`} className="bg-verde/5">
                  <LineaDelTicket
                    linea={linea}
                    detalle={{ color: p.color, talla: p.talla }}
                    bloqueado={enviando}
                    onQuitar={noSumar}
                    onCantidad={(clave, valor) => {
                      if (!Number.isFinite(valor) || valor < 1) return;
                      // Subir de a una pasa por `agregar` (avisa si ya no queda); un número escrito se topa con el stock.
                      if (valor === l.cantidad + 1) agregar(clave);
                      else setSumar((ls) => ls.map((x) => (x.varianteId === clave ? { ...x, cantidad: Math.min(Math.floor(valor), p.stockAqui) } : x)));
                    }}
                    escrita={escrita}
                    onDescuento={(clave) => setHojaDescuento([clave])}
                    pie={
                      <>
                        {grupoDeFila(null, l.varianteId, p.ofertaGrupo) && <PieDeGrupo g={grupoDeFila(null, l.varianteId, p.ofertaGrupo)!} />}
                        <span className="text-verde-profundo">Se suma al apartado</span>
                      </>
                    }
                  />
                </li>
              );
            })}
          </ul>
          {escrita.problema && (
            <Aviso tono="error" chico>
              {escrita.problema}
            </Aviso>
          )}
          {/* El descuento a mano de lo que se suma (ADR-0584): el mismo de Apartar y de la venta. Lo que ya estaba conserva el suyo. */}
          {sumar.length > 0 && (
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => setHojaDescuento(sumar.map((l) => l.varianteId))} className="btn-cayla btn-secundario btn-chico">
                <BadgePercent className="h-4 w-4" aria-hidden /> Descuento a lo nuevo
              </button>
              {descontadoNuevo > 0 && <span className="text-sm tabular-nums text-tinta/70">Descuento −{money(descontadoNuevo)}</span>}
            </div>
          )}
          <div className="relative">
            {/* sugerir-fijo: dice por qué se puede buscar una prenda; no depende de nada elegido antes */}
            <Buscador valor={texto} onCambio={setTexto} placeholder="Sumar una prenda: nombre, color o código" />
            {buscados.length > 0 && (
              <ul className="mt-1.5 divide-y divide-sand overflow-hidden rounded-xl border border-sand bg-papel">
                {buscados.map((p) => (
                  <li key={p.varianteId}>
                    <button type="button" onClick={() => agregar(p.varianteId)} className="flex w-full items-center gap-3 px-3.5 py-2 text-left text-sm hover:bg-crema/60">
                      <span className="min-w-0 flex-1"><b className="font-semibold">{p.referencia}</b> <span className="text-sm text-tinta/60">{detalleVariante(p)}</span></span>
                      <span className="text-sm tabular-nums">{money(p.precio - descuentoHoy(p))}, {p.stockAqui} disp.</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="card-cayla space-y-1 p-4 text-sm tabular-nums">
            <p className="flex justify-between"><span className="text-tinta/60">Total antes</span><span>{money(apartado.total)}</span></p>
            <p className="flex justify-between"><span className="text-tinta/60">Total ahora</span><b>{calculando ? "Calculando…" : money(totalNuevo)}</b></p>
            <p className="flex justify-between"><span className="text-tinta/60">Ya pagó</span><span>−{money(apartado.adelanto)}</span></p>
            <p className="flex justify-between border-t border-sand pt-2 text-base"><span>Saldo al recoger</span><b>{calculando ? "…" : money(Math.max(0, totalNuevo - apartado.adelanto))}</b></p>
          </div>
          {vistaAlDia && "error" in vistaAlDia && <Aviso tono="error" chico>{vistaAlDia.error}</Aviso>}
          {/* ADR-0655: por qué el total puede subir al quitar una prenda de un 3x2. */}
          {conGrupos && cambio && <p className="text-sm text-tinta/65">Con una oferta de grupo, el grupo se vuelve a armar con el trato del día en que se apartó.</p>}
          {debajo && !sinPrendas && <Aviso tono="error" chico>El nuevo total queda por debajo de lo que ya pagó ({money(apartado.adelanto)}): suma otra prenda o libera el apartado.</Aviso>}
          {sinPrendas && <Aviso tono="error" chico>El apartado no puede quedarse sin prendas: si ya no quiere nada, libéralo.</Aviso>}
          <p className="rounded-xl vd-placa px-3.5 py-2.5 text-sm text-tinta/75">Se guarda todo junto o nada: lo que sale vuelve a la tienda, lo nuevo se aparta con el precio de hoy (y su descuento, si le pones uno); lo que ya estaba conserva el suyo. El adelanto ya recibido sigue valiendo.</p>
          <ComboResponsable control={responsable} deshabilitado={enviando} />
          </fieldset>
          {envio.incierto && <AvisoIntentoIncierto onRevisar={() => revisar(cerrar)} revisando={revisando} />}
          <div className="pie-acciones">
            <button type="button" onClick={cerrar} disabled={envio.incierto} className="btn-cayla btn-secundario">Mejor no</button>
            <Boton peso="primario" cargando={enviando}
              type="button"
              disabled={!cambio || debajo || sinPrendas || enviando || revisando || !responsable.listo || sinId || calculando || (claveVista !== null && totalVista === null)}
              title={responsable.motivo ?? undefined}
              onClick={() => guardar(cerrar)}
            >
              {envio.incierto ? "Volver a intentar" : "Guardar cambios"}
            </Boton>
          </div>
          {hojaDescuento && (
            <DescuentoApartado
              lineas={lineasNuevas}
              prendas={porId}
              nombreDe={(id) => {
                const p = porId.get(id);
                return p ? prendaDicha({ nombre: p.referencia, color: p.color, talla: p.talla }) : "Prenda";
              }}
              elegidasAlAbrir={hojaDescuento}
              totalAparte={totalQuedan}
              onAplicar={setDescuentos}
              onQuitar={(ids) => setDescuentos((d) => quitarDelApartado(d, ids))}
              onClose={() => setHojaDescuento(null)}
            />
          )}
        </div>
      )}
    </Modal>
  );
}

/**
 * «Opciones» de Apartados (paso 5 — 20260927130000): qué funciones usa esta tienda. Solo el líder. De fábrica, Completo.
 * Son opciones de PANTALLA: apagar una esconde sus botones; lo ya hecho (un abono, un estante) sigue valiendo.
 */
export function OpcionesApartadosModal({ ubicacion, apagadas: inicial, onClose }: { ubicacion: UbicacionApartado; apagadas: string[]; onClose: () => void }) {
  const router = useRouter();
  const [apagadas, setApagadas] = useState<string[]>(inicial);
  const [enviando, setEnviando] = useState(false);
  const responsable = useResponsable(ubicacion, { modo: "atencion" });
  const preset = presetDe(apagadas);
  const grupos = [...new Set(FUNCIONES_APARTADOS.map((f) => f.grupo))];
  const alternar = (c: FuncionApartados) => setApagadas((a) => (a.includes(c) ? a.filter((x) => x !== c) : [...a, c]));
  const elegirPreset = (k: keyof typeof PRESETS_APARTADOS) =>
    setApagadas(FUNCIONES_APARTADOS.map((f) => f.clave).filter((c) => !PRESETS_APARTADOS[k].encendidas.includes(c)));

  async function guardar(cerrar: () => void) {
    if (!responsable.listo) return;
    setEnviando(true);
    const { error } = await firmar(createClient().rpc("guardar_opciones_apartados", { p_ubicacion_id: ubicacion.ubicacionId, p_apagadas: apagadas }), responsable.firma());
    setEnviando(false);
    responsable.despues(error);
    if (error) return avisar.error(traducirError(error, "guardar las opciones"));
    avisar.exito("Opciones de Apartados guardadas", { detalle: `${ubicacion.etiqueta}: ${preset ? PRESETS_APARTADOS[preset].titulo : "a medida"}.` });
    router.refresh();
    cerrar();
  }

  return (
    <Modal titulo="Opciones de Apartados" subtitulo={`${ubicacion.etiqueta}: elige un punto de partida y ajusta función por función`} onClose={onClose} tamano="mediana">
      {(cerrar) => (
        <div className="space-y-4">
          <div className="grid gap-2" role="radiogroup" aria-label="Punto de partida">
            {(Object.keys(PRESETS_APARTADOS) as (keyof typeof PRESETS_APARTADOS)[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={preset === k}
                onClick={() => elegirPreset(k)}
                className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${preset === k ? "border-tinta bg-papel" : "border-sand hover:border-tinta/40"}`}
              >
                <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border-[1.5px] border-tinta`}>{preset === k && <span className="h-2 w-2 rounded-full bg-tinta" />}</span>
                <span>
                  <b className="text-sm">{PRESETS_APARTADOS[k].titulo}</b>
                  {k === "completo" && <Chip tono="pizarra" versalitas={false} className="ml-2">de fábrica</Chip>}
                  <span className="block text-sm text-tinta/60">{PRESETS_APARTADOS[k].texto}</span>
                </span>
              </button>
            ))}
          </div>
          {grupos.map((g) => (
            <div key={g}>
              <p className="label-cayla mb-1 text-xs text-tinta/55">{g}</p>
              <ul className="divide-y divide-sand">
                {FUNCIONES_APARTADOS.filter((f) => f.grupo === g).map((f) => {
                  const on = !apagadas.includes(f.clave);
                  return (
                    <li key={f.clave} className="flex items-center gap-3 py-2.5">
                      <span className="min-w-0 flex-1">
                        <b className="block text-sm font-medium">{f.titulo}</b>
                        <span className="text-sm text-tinta/60">{f.texto}</span>
                      </span>
                      <button
                        type="button"
                        role="switch" // unificar-fijo: la cara del interruptor del sistema, con su texto a la izquierda en la fila
                        aria-checked={on}
                        aria-label={f.titulo}
                        onClick={() => alternar(f.clave)}
                        className="interruptor"
                      >
                        <span aria-hidden className="interruptor-perilla" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="rounded-xl vd-placa px-3.5 py-2.5 text-sm text-tinta/75">Apagar una función esconde sus botones en esta tienda. Lo que ya se hizo con ella (un abono, un estante) sigue contando.</p>
          <ComboResponsable control={responsable} deshabilitado={enviando} />
          <div className="pie-acciones">
            <button type="button" onClick={cerrar} className="btn-cayla btn-secundario">Mejor no</button>
            <Boton peso="primario" cargando={enviando} type="button" disabled={enviando || !responsable.listo} title={responsable.motivo ?? undefined} onClick={() => guardar(cerrar)}>
              Guardar opciones
            </Boton>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** La otra tienda envía lo que le pidieron: es el traslado de siempre, con la clienta en la nota. */
export function EnviarPedidoModal({ pedido, prenda, ubicacion, onClose }: { pedido: PedidoApartado; prenda: PrendaApartable | undefined; ubicacion: UbicacionApartado; onClose: () => void }) {
  const router = useRouter();
  const manana = sumarDiasIso(hoyLima(), 1);
  const [llega, setLlega] = useState(manana);
  // La marca del envío sigue a lo que se manda (/chaos 2026-10-13): el pedido y la fecha. Si la respuesta se pierde, la hoja se
  // congela hasta saber si el traslado salió.
  const envio = useIntento("enviar_pedido_para_apartar");
  const enviando = envio.enviando;
  const [revisando, setRevisando] = useState(false);
  const responsable = useResponsable(ubicacion, { modo: "atencion" });

  async function enviar(cerrar: () => void) {
    if (!responsable.listo || !llega) return;
    const params = { p_pedido_id: pedido.id, p_fecha_estimada_llegada: `${llega}T12:00:00-05:00` };
    const res = await envio.enviar(huellaDe(params), (token, senal) =>
      firmar(createClient().rpc("enviar_pedido_para_apartar", { ...params, p_token: token }), responsable.firma()).abortSignal(senal),
    );
    if (res.tipo === "ocupado") return;
    if (res.tipo === "congelado") return avisarCongelado(avisar);
    responsable.despues(res.tipo === "error" || res.tipo === "incierto" ? res.error : null);
    // En duda: la hoja lo dice sobre los botones y se congela hasta saber qué pasó.
    if (res.tipo === "incierto") return;
    if (res.tipo === "error") return avisar.error(traducirError(res.error, "enviar la prenda"));
    enviado(cerrar);
  }

  async function revisar(cerrar: () => void) {
    setRevisando(true);
    const res = await envio.revisar();
    setRevisando(false);
    if (res.tipo === "hecho") return enviado(cerrar);
    if (res.tipo === "no_llego") {
      avisar.aviso("La prenda no salió", { detalle: "No se armó ningún traslado. Revisa la fecha y vuelve a enviarla." });
      return;
    }
    if (res.tipo === "sin_respuesta") avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
  }

  function enviado(cerrar: () => void) {
    avisar.exito(`Enviado a ${pedido.otraSede}`, { detalle: "Salió como traslado: sepárala y mándala con la nota del cliente." });
    router.refresh();
    cerrar();
  }

  return (
    <Modal titulo={`Enviar a ${pedido.otraSede}`} subtitulo={paraQuienPedido(pedido)} onClose={onClose} bloqueado={enviando || envio.incierto}>
      {(cerrar) => (
        <div className="space-y-4">
          {/* En duda, nada se toca: otra fecha reenviada podría armar dos traslados. */}
          <fieldset disabled={envio.incierto} className="min-w-0 space-y-4">
          <div className="card-cayla p-4 text-sm">
            <p className="font-semibold">
                {prenda?.referencia ?? "Prenda"}, {pedido.cantidad} {pedido.cantidad === 1 ? "unidad" : "unidades"}
              </p>
            <p className="text-sm text-tinta/60">{prenda ? detalleVariante(prenda) : ""}</p>
            {pedido.nota && <p className="mt-2 text-sm text-tinta/70">Nota: {pedido.nota}</p>}
          </div>
          <label className="block">
            <span className={campoEtiqueta}>¿Cuándo llega?</span>
            <input type="date" value={llega} min={manana.slice(0, 10)} onChange={(e) => setLlega(e.target.value)} className={campoTexto} />
          </label>
          <p className="rounded-xl vd-placa px-3.5 py-2.5 text-sm text-tinta/75">Sale de tu almacén como un traslado más; Traslados lo muestra en camino hasta que {pedido.otraSede} lo reciba.</p>
          <ComboResponsable control={responsable} deshabilitado={enviando} />
          </fieldset>
          {envio.incierto && <AvisoIntentoIncierto onRevisar={() => revisar(cerrar)} revisando={revisando} />}
          <div className="pie-acciones">
            <button type="button" onClick={cerrar} disabled={envio.incierto} className="btn-cayla btn-secundario">Mejor no</button>
            <Boton peso="primario" cargando={enviando} textoCargando="Enviando…" type="button" disabled={enviando || revisando || !responsable.listo || !llega} title={responsable.motivo ?? undefined} onClick={() => enviar(cerrar)}>
              {envio.incierto ? "Volver a intentar" : "Enviar por traslado"}
            </Boton>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Cancelar un pedido (cualquiera de las dos tiendas, antes de apartarlo con adelanto). Si ya llegó, suelta la reserva. */
export function CancelarPedidoModal({ pedido, ubicacion, onClose }: { pedido: PedidoApartado; ubicacion: UbicacionApartado; onClose: () => void }) {
  const router = useRouter();
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const responsable = useResponsable(ubicacion, { modo: "atencion" });
  async function cancelar(cerrar: () => void) {
    if (!responsable.listo) return;
    setEnviando(true);
    const { error } = await firmar(createClient().rpc("cancelar_pedido_para_apartar", { p_pedido_id: pedido.id, p_motivo: motivo.trim() || undefined }), responsable.firma());
    setEnviando(false);
    responsable.despues(error);
    if (error) return avisar.error(traducirError(error, "cancelar el pedido"));
    avisar.exito("Pedido cancelado", { detalle: pedido.estado === "llego" ? "La prenda quedó libre para vender." : `Se le avisa a ${pedido.otraSede} al ver su lista.` });
    router.refresh();
    cerrar();
  }
  return (
    <Modal titulo="¿Cancelar el pedido?" subtitulo={paraQuienPedido(pedido)} onClose={onClose}>
      {(cerrar) => (
        <div className="space-y-4">
          <label className="block">
            <span className={campoEtiqueta}>Por qué (opcional)</span>
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={120} placeholder={pedido.direccion === "me_piden" ? "Ya no la tenemos" : "El cliente ya no la quiere"} className={campoTexto} />
          </label>
          <ComboResponsable control={responsable} deshabilitado={enviando} />
          <div className="pie-acciones">
            <button type="button" onClick={cerrar} className="btn-cayla btn-secundario">Mejor no</button>
            <Boton peso="primario" cargando={enviando} textoCargando="Cancelando…" type="button" disabled={enviando || !responsable.listo} title={responsable.motivo ?? undefined} onClick={() => cancelar(cerrar)}>
              Cancelar pedido
            </Boton>
          </div>
        </div>
      )}
    </Modal>
  );
}

