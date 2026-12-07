"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, PackageOpen } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { avisar } from "@/components/ui/Avisos";
import { Volver } from "@/components/ui/Volver";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { AvisarAlClienteModal, SigueEnPieModal, SubirPedidoAlAlmacenModal } from "@/components/PedidoClienteModales";
import { YaNoLaEnvioModal } from "@/components/ParaEnviar";
import { PaseTraslado, usePase } from "@/components/traslados-pases/PaseTraslado";
import { RUTA_TRASLADOS } from "@/components/traslados-pases/Billetera";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { useIntento } from "@/lib/useIntento";
import { huellaDe } from "@/lib/intento-reglas";
import { AvisoIntentoIncierto, avisarCongelado } from "@/components/ui/AvisoIntentoIncierto";
import { hoyLima } from "@/lib/fechas-lima";
import {
  etiquetaLinea,
  faltaEnOrigen,
  llegadaIso,
  motivoCancelacion,
  opcionesLlegada,
  textoPrendas,
  totalPrendas,
  type OpcionLlegada,
  type PedidoEntreSedes,
} from "@/lib/pedidos-entre-sedes-reglas";
import { accionesDe, avisoAlCliente, estadoVisibleConCliente, paraSubirDe, type ClientePedido } from "@/lib/pedidos-con-cliente-reglas";
import { estadoVisiblePedido } from "@/lib/pedidos-entre-sedes-reglas";
import { avisoNoEstaCompleta, esperaParaEnviar, etiquetaParaEnviar, noEstaCompleta, urlArmarEnvio, type GrupoParaEnviar, type PrendaParaEnviar } from "@/lib/para-enviar-reglas";
import { camposDelPedido, type CodigosDePedido, type RespuestaPedido } from "@/lib/traslados-pedidos-pases-reglas";
import { pedidoAlSellar } from "@/lib/traslados-billetera-reglas";
import type { VistaPase } from "@/lib/traslados-pases-reglas";
import { Boton } from "@/components/ui/campos";

// Un pedido entre sedes como pase (ADR-0355, actividad 4; maqueta D: «LIM te pide una prenda»). Al frente, de quién a quién y
// los botones de siempre (`accionesDe`): «No la tengo» y «Enviar», «Subir al almacén», «Avisar al cliente», «¿Sigue en pie?». Al
// reverso, lo que antes eran las ventanas «Enviar» y «No la tengo»: la lista, cuándo llega y quién lo hace. Al terminar, el sello
// (ENVIADO, NO LA TENGO) y la siguiente caja que te toca. Las RPC son las mismas que usaba la tarjeta «Pedidos y envíos entre sedes».
// Desde el sello, el pedido se dibuja como lo dejó la respuesta (`pedidoAlSellar`, la cuenta de la página nueva): el frente ya no
// ofrece «No la tengo» ni «Enviar» y la billetera lo cuenta, hasta que llega la página (2026-12-07).

type Sede = { ubicacionId: string; etiqueta: string };
type Modo = "enviar" | "cancelar" | "ver";
const conCliente = (p: PedidoEntreSedes): p is PedidoEntreSedes & { cliente: ClientePedido } => !!p.cliente;

export function PasePedido({
  pedido: pedidoDeLaPagina,
  vista: vistaDeLaPagina,
  sede,
  codigos,
  ahoraIso,
}: {
  pedido: PedidoEntreSedes;
  vista: VistaPase;
  sede: Sede;
  /** Los códigos de las dos sedes, con los que el servidor armó `vista`: al sellar, el frente se arma igual. */
  codigos: CodigosDePedido;
  ahoraIso: string;
}) {
  const [modo, setModo] = useState<Modo>("ver");
  const [ventana, setVentana] = useState<null | "subir" | "avisar" | "sigue">(null);
  // El pedido como lo dejó la respuesta, mientras la página siga siendo la de antes; la nueva trae otro pedido, y manda ella.
  const [sellado, setSellado] = useState<{ sobre: PedidoEntreSedes; pedido: PedidoEntreSedes; vista: VistaPase } | null>(null);
  const vigente = sellado?.sobre === pedidoDeLaPagina ? sellado : null;
  const p = vigente?.pedido ?? pedidoDeLaPagina;
  const vista = vigente?.vista ?? vistaDeLaPagina;
  const aviso = avisoAlCliente(p);
  /** La cuenta del sello: el pedido, su frente, el sello y su lugar en la billetera, con lo que respondió la base. */
  function alResponder(r: RespuestaPedido) {
    const s = pedidoAlSellar(p, r, { miUbicacionId: sede.ubicacionId, ahoraIso: new Date().toISOString() }, codigos);
    setSellado({ sobre: pedidoDeLaPagina, pedido: s.pedido, vista: s.frente });
    return s;
  }
  return (
    <>
      <PaseTraslado
        key={vistaDeLaPagina.id}
        vista={vistaDeLaPagina}
        accion={<FrentePedido pedido={p} vista={vista} ahoraIso={ahoraIso} onModo={setModo} onVentana={setVentana} />}
        reverso={<ReversoPedido pedido={p} modo={modo} sede={sede} onModo={setModo} onResponder={alResponder} />}
      />
      {ventana === "subir" && conCliente(p) && <SubirPedidoAlAlmacenModal pedido={paraSubirDe(p)} ubicacion={sede} onClose={() => setVentana(null)} />}
      {ventana === "avisar" && conCliente(p) && aviso && <AvisarAlClienteModal pedido={p} aviso={aviso} sede={sede} onClose={() => setVentana(null)} />}
      {ventana === "sigue" && conCliente(p) && <SigueEnPieModal pedido={p} sede={sede} ahoraIso={ahoraIso} onClose={() => setVentana(null)} />}
    </>
  );
}

/** Los botones del frente. El principal lleva `tp-boton` (a él vuelve el foco al girar de vuelta). */
function FrentePedido({
  pedido: p,
  vista,
  ahoraIso,
  onModo,
  onVentana,
}: {
  pedido: PedidoEntreSedes;
  vista: VistaPase;
  ahoraIso: string;
  onModo: (m: Modo) => void;
  onVentana: (v: "subir" | "avisar" | "sigue") => void;
}) {
  const pase = usePase();
  const a = accionesDe(p, ahoraIso);
  const girarA = (m: Modo) => {
    onModo(m);
    pase.girar(true);
  };
  const flecha = <ArrowRight aria-hidden className="h-4 w-4" strokeWidth={1.8} />;
  const botones: ReactNode[] = [];
  if (a.noLaTengo) {
    botones.push(
      <button key="no" type="button" onClick={() => girarA("cancelar")} className="btn-cayla btn-secundario">
        No la tengo
      </button>,
    );
  }
  if (a.subirAlAlmacen) {
    botones.push(
      <button key="subir" type="button" onClick={() => onVentana("subir")} className={`btn-cayla ${a.enviar ? "btn-secundario" : "btn-primario tp-boton"} `}>
        Subir al almacén
      </button>,
    );
  }
  if (a.enviar) {
    botones.push(
      <button key="enviar" type="button" onClick={() => girarA("enviar")} className="btn-cayla btn-primario tp-boton">
        {vista.boton.texto} {flecha}
      </button>,
    );
  }
  if (a.sigueEnPie) {
    botones.push(
      <button key="sigue" type="button" onClick={() => onVentana("sigue")} className="btn-cayla btn-primario tp-boton">
        ¿Sigue en pie?
      </button>,
    );
  }
  if (a.avisar) {
    botones.push(
      <button key="avisar" type="button" onClick={() => onVentana("avisar")} className={`btn-cayla ${p.cliente?.avisadoEn ? "btn-secundario" : "btn-primario"} ${a.sigueEnPie ? "" : "tp-boton"}`}>
        {p.cliente?.avisadoEn ? "Avisar otra vez" : avisoAlCliente(p) === "no_llego" ? "Avisar que no llegó" : "Avisar al cliente"}
      </button>,
    );
  }
  if (!a.enviar && !a.noLaTengo && !a.subirAlAlmacen) {
    botones.push(
      <button key="ver" type="button" onClick={() => girarA("ver")} className={`btn-cayla btn-secundario ${botones.length === 0 ? "tp-boton" : ""}`}>
        {p.direccion === "pedi" ? "Ver lo que pediste" : "Ver el pedido"} {flecha}
      </button>,
    );
  }
  if (a.verTraslado && p.trasladoId) {
    botones.push(
      <Link key="caja" href={`${RUTA_TRASLADOS}/${p.trasladoId}`} scroll={false} className="btn-cayla btn-enlace">
        {p.trasladoNumero != null ? `Caja Nº ${p.trasladoNumero}` : "Ver la caja"}
      </Link>,
    );
  }
  return <div className="tp-acciones">{botones}</div>;
}

/** El traslado en que salió el pedido, según lo que guardó la base: `enviar_pedido_*` devuelve su id y la revisión de un envío en
 *  duda, `transferencia_id` (`fn_resolver_intento`). */
const trasladoQueSalio = (datos: unknown): string | null =>
  typeof datos === "string" ? datos : datos && typeof datos === "object" && "transferencia_id" in datos && typeof datos.transferencia_id === "string" ? datos.transferencia_id : null;

/** El reverso: enviar (la lista, cuándo llega, quién), cancelar («No la tengo» / «Ya no la necesito») o mirar el pedido. */
function ReversoPedido({
  pedido: p,
  modo,
  sede,
  onModo,
  onResponder,
}: {
  pedido: PedidoEntreSedes;
  modo: Modo;
  sede: Sede;
  onModo: (m: Modo) => void;
  onResponder: (r: RespuestaPedido) => ReturnType<typeof pedidoAlSellar>;
}) {
  const pase = usePase();
  const opciones = opcionesLlegada(hoyLima());
  const [llegada, setLlegada] = useState<OpcionLlegada>(opciones[1]);
  const [trabajando, setTrabajando] = useState(false);
  const [revisando, setRevisando] = useState(false);
  // La marca del envío sigue a lo que se manda (ADR-0398/0401): el doble clic o el reintento con lo mismo no arman dos traslados, y
  // si la respuesta se pierde el pase se congela hasta reenviar lo mismo o preguntar si salió (antes, cambiar la fecha tras un corte
  // con el mismo token devolvía el traslado viejo o un error sin salida).
  const intento = useIntento(p.cliente ? "enviar_pedido_para_apartar" : "enviar_pedido_a_otra_sede");
  const ocupado = trabajando || intento.enviando || intento.incierto;
  const responsable = useResponsable(sede);
  const guia = useGuiaCampos(modo === "ver" ? [] : camposDelPedido(responsable.listo, responsable.motivo), { enModal: false });
  const total = totalPrendas(p);
  const mePiden = p.direccion === "me_piden";
  const faltan = p.lineas.filter(faltaEnOrigen);
  const motivo = p.cliente && !mePiden ? "El cliente ya no la quiere" : motivoCancelacion(p.direccion);
  const estado = conCliente(p) ? estadoVisibleConCliente(p) : estadoVisiblePedido(p);
  const a = accionesDe(p);

  async function enviar() {
    if (!responsable.listo) return;
    const supabase = createClient();
    const fecha = llegadaIso(llegada.fecha);
    const r = await intento.enviar(huellaDe({ grupo: p.grupoId, fecha }), (token, senal) =>
      firmar(
        p.cliente
          ? supabase.rpc("enviar_pedido_para_apartar", { p_pedido_id: p.grupoId, p_fecha_estimada_llegada: fecha, p_token: token })
          : supabase.rpc("enviar_pedido_a_otra_sede", { p_grupo_id: p.grupoId, p_fecha_estimada_llegada: fecha, p_token: token }),
        responsable.firma(),
      ).abortSignal(senal),
    );
    if (r.tipo === "ocupado") return;
    if (r.tipo === "congelado") return avisarCongelado(avisar);
    responsable.despues(r.tipo === "error" || r.tipo === "incierto" ? r.error : null);
    // En duda: el pase lo dice sobre los botones y se congela hasta saber qué pasó.
    if (r.tipo === "incierto") return;
    if (r.tipo === "error") return avisar.error(traducirError(r.error, "enviar el pedido", { confirmarAntesDeRepetir: true }));
    enviado(trasladoQueSalio(r.tipo === "ok" ? r.data : r.datos));
  }

  /** Cae el sello con el pedido como quedó: el frente, el sello y la billetera salen de la misma cuenta (`pedidoAlSellar`). */
  function sellar(respuesta: RespuestaPedido) {
    const s = onResponder(respuesta);
    pase.sellar(s.sello.texto, s.sello.tono, { luego: RUTA_TRASLADOS, frente: s.frente, billetera: s.billetera });
  }

  function enviado(trasladoId: string | null) {
    avisar.exito(`Enviado a ${p.otraSede}`, { detalle: `Salió como traslado: ${textoPrendas(total)}, llega ${llegada.etiqueta.toLowerCase()}.` });
    sellar({ accion: "enviar", trasladoId });
  }

  /** «Revisar si se guardó»: le pregunta a la base por el envío en duda. */
  async function revisar() {
    setRevisando(true);
    const res = await intento.revisar();
    setRevisando(false);
    if (res.tipo === "hecho") return enviado(trasladoQueSalio(res.datos));
    if (res.tipo === "no_llego") {
      avisar.aviso("El pedido no se envió", { detalle: "No salió nada de tu almacén. Vuelve a enviarlo." });
      return;
    }
    avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
  }

  async function cancelar() {
    if (!responsable.listo) return;
    setTrabajando(true);
    const supabase = createClient();
    const { error } = await firmar(
      p.cliente
        ? supabase.rpc("cancelar_pedido_para_apartar", { p_pedido_id: p.grupoId, p_motivo: motivo })
        : supabase.rpc("cancelar_pedido_a_otra_sede", { p_grupo_id: p.grupoId, p_motivo: motivo }),
      responsable.firma(),
    );
    setTrabajando(false);
    responsable.despues(error);
    if (error) return avisar.error(traducirError(error, "cancelar el pedido"));
    avisar.exito("Pedido cancelado", { detalle: `${p.otraSede} lo verá como «${motivo}».` });
    sellar({ accion: "cancelar", motivo });
  }

  const titulo =
    modo === "enviar" ? `Enviar a ${p.otraSede}` : modo === "cancelar" ? (mePiden ? "¿No la tienes?" : "¿Ya no la necesitas?") : mePiden ? "Lo que te piden" : "Lo que pediste";

  return (
    <>
      <header className="tp-banda tp-banda-atras">
        <Volver onClick={() => pase.girar(false)} a="Volver al frente del pase" datos={{ "data-foco-reverso": true }} />
        <span className="tp-banda-nombre" role="heading" aria-level={2}>
          {titulo}
        </span>
        <span className="tp-banda-num">{textoPrendas(total)}</span>
      </header>
      <div className="tp-reverso-cuerpo">
        <ul className="tp-prendas" aria-label="Prendas del pedido">
          {p.lineas.map((l) => (
            <li key={l.pedidoId || l.varianteId} className="tp-prenda-fila">
              <div className="tp-prenda tp-prenda-sin-foto">
                <span className="tp-prenda-nombre">
                  <b>{etiquetaLinea(l)}</b>
                  <span>{[l.sku, mePiden && faltaEnOrigen(l) ? `te ${l.disponibleEnOrigen === 1 ? "queda 1" : `quedan ${l.disponibleEnOrigen}`}` : null].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="tp-llegaron">{l.cantidad}</span>
              </div>
            </li>
          ))}
        </ul>
        {p.nota && (
          <blockquote className="tp-cita">
            “{p.nota}”<cite>{p.creadoPorNombre ? `${p.creadoPorNombre}, al pedirla` : "Al pedirla"}</cite>
          </blockquote>
        )}
        {modo === "ver" && (
          <p className="tp-dato">
            {estado.texto}
            {p.canceladoMotivo ? ` · ${p.canceladoMotivo}` : ""}
          </p>
        )}
        {modo === "enviar" && (
          <>
            {faltan.length > 0 && (
              <p className="tp-cita" data-error>
                <AlertTriangle aria-hidden className="mr-1 inline h-3.5 w-3.5" strokeWidth={1.75} />
                Ya no tienes libre todo lo pedido de {faltan.map(etiquetaLinea).join(", ")}. Si no puedes enviarlo completo, vuelve y usa «No la tengo».
              </p>
            )}
            <div>
              <p className="mb-1.5 text-sm font-semibold text-tinta">¿Cuándo llega?</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="¿Cuándo llega?">
                {opciones.map((o) => (
                  <button key={o.clave} type="button" className="pildora-cayla" aria-pressed={llegada.clave === o.clave} onClick={() => setLlegada(o)} disabled={ocupado}>
                    {o.etiqueta}
                  </button>
                ))}
              </div>
            </div>
            <p className="tp-dato">
              {p.cliente
                ? `Está apartada para el pedido de ${p.otraSede}: sale de tu almacén como una caja más y, al llegar, ${p.otraSede} la tiene guardada para su cliente.`
                : `Sale de tu stock como una caja más; queda en camino hasta que ${p.otraSede} la reciba.`}
            </p>
          </>
        )}
        {modo === "cancelar" && (
          <p className="tp-dato">{mePiden ? `Se le avisa a ${p.otraSede} que no se enviará.` : `Se cancela el pedido a ${p.otraSede}.`}</p>
        )}
        {modo !== "ver" && (
          <CampoGuiado id="responsable-pedido" guia={guia} titulo="¿Quién lo hace?">
            <ComboResponsable control={responsable} deshabilitado={ocupado} compacto className="w-full" />
          </CampoGuiado>
        )}
      </div>
      {modo === "ver" ? (
        a.yaNoLaNecesito ? (
          <div className="tp-reverso-pie">
            <button type="button" onClick={() => onModo("cancelar")} className="btn-cayla btn-secundario">
              {p.cliente ? "Ya no la quiere" : "Ya no la necesito"}
            </button>
          </div>
        ) : null
      ) : (
        <div className="tp-reverso-pie">
          <PieGuia guia={guia} listo="Listo." />
          {modo === "enviar" && intento.incierto && <AvisoIntentoIncierto onRevisar={revisar} revisando={revisando} />}
          <div className="tp-fila">
            <button type="button" onClick={() => (mePiden || modo === "enviar" ? pase.girar(false) : onModo("ver"))} disabled={ocupado} className="btn-cayla btn-secundario">
              Mejor no
            </button>
            <Boton
              type="button"
              peso="primario"
              cargando={Boolean(trabajando || intento.enviando)}
              textoCargando={modo === "enviar" ? "Enviando…" : "Cancelando…"}
              onClick={() => void (modo === "enviar" ? enviar() : cancelar())}
              disabled={revisando} confirma={guia}
              title={guia.frase ?? undefined}
              className={`tp-grande ${guia.claseConfirmar}`}
            >
              {modo === "enviar" ? (intento.incierto ? "Volver a intentar" : "Enviar por traslado") : motivo}
            </Boton>
          </div>
        </div>
      )}
    </>
  );
}

/** «Para enviar a LIM» como pase: al frente, armar el envío (Nuevo traslado ya cargado); al reverso, lo que subiste, cada prenda con
 *  cuánto lleva esperando y «Ya no la envío». */
export function PaseParaEnviar({ grupo: g, vista, sede, ahoraIso }: { grupo: GrupoParaEnviar; vista: VistaPase; sede: Sede; ahoraIso: string }) {
  const [yaNo, setYaNo] = useState<PrendaParaEnviar | null>(null);
  const url = urlArmarEnvio(g);
  return (
    <>
      <PaseTraslado key={vista.id} vista={vista} accion={<FrenteParaEnviar url={url} vista={vista} />} reverso={<ReversoParaEnviar grupo={g} url={url} ahoraIso={ahoraIso} onYaNo={setYaNo} />} />
      {yaNo && <YaNoLaEnvioModal prenda={yaNo} ubicacion={sede} onClose={() => setYaNo(null)} />}
    </>
  );
}

function FrenteParaEnviar({ url, vista }: { url: string | null; vista: VistaPase }) {
  const pase = usePase();
  return (
    <div className="tp-acciones">
      <button type="button" onClick={() => pase.girar(true)} className={`btn-cayla btn-secundario ${url ? "" : "tp-boton"}`}>
        Ver lo que subiste
      </button>
      {url && (
        <Link href={url} className="btn-cayla btn-primario tp-boton">
          <PackageOpen aria-hidden className="h-4 w-4" strokeWidth={1.75} /> {vista.boton.texto}
        </Link>
      )}
    </div>
  );
}

function ReversoParaEnviar({ grupo: g, url, ahoraIso, onYaNo }: { grupo: GrupoParaEnviar; url: string | null; ahoraIso: string; onYaNo: (p: PrendaParaEnviar) => void }) {
  const pase = usePase();
  return (
    <>
      <header className="tp-banda tp-banda-atras">
        <Volver onClick={() => pase.girar(false)} a="Volver al frente del pase" datos={{ "data-foco-reverso": true }} />
        <span className="tp-banda-nombre" role="heading" aria-level={2}>
          Lo que subiste para {g.destino}
        </span>
        <span className="tp-banda-num">{textoPrendas(g.total)}</span>
      </header>
      <div className="tp-reverso-cuerpo">
        <p className="tp-dato">Sale de esta lista cuando sale la caja. Si una ya no va, dilo aquí: sigue en tu almacén.</p>
        <ul className="tp-prendas" aria-label="Prendas para enviar">
          {g.prendas.map((p) => {
            const espera = esperaParaEnviar(p.creadoEn, ahoraIso);
            return (
              <li key={p.id} className="tp-prenda-fila">
                <div className="tp-prenda tp-prenda-sin-foto">
                  <span className="tp-prenda-nombre">
                    <b>{etiquetaParaEnviar(p)}</b>
                    <span data-tarde={espera.tarde ? "" : undefined}>
                      {[espera.texto, p.creadoPorNombre ? `por ${p.creadoPorNombre}` : null, p.sku, p.nota].filter(Boolean).join(" · ")}
                    </span>
                    {noEstaCompleta(p) && <span className="tp-aviso-prenda">{avisoNoEstaCompleta(p)}</span>}
                  </span>
                  <span className="tp-derecha">
                    <span className="tp-llegaron">{p.falta}</span>
                    <button type="button" onClick={() => onYaNo(p)} className="btn-cayla btn-enlace btn-chico">
                      Ya no la envío
                    </button>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="tp-reverso-pie">
        {url ? (
          <Link href={url} className="btn-cayla btn-primario tp-grande">
            <PackageOpen aria-hidden className="h-4 w-4" strokeWidth={1.75} /> Armar el envío a {g.destino}
          </Link>
        ) : (
          <p className="tp-dato">Nada de esto está libre en tu almacén hoy.</p>
        )}
      </div>
    </>
  );
}
