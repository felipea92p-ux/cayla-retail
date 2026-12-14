// ===========================================================================
// Los pedidos entre sedes y «Para enviar» como PASES de la billetera de Traslados (ADR-0355, actividad 4).
//
// La maqueta D dibujó «LIM te pide una prenda» en Envías, con «No la tengo» y «Enviar». Aquí se le da forma de pase a TODO lo
// que antes vivía en la tarjeta «Pedidos y envíos entre sedes», sin cambiar ninguna regla de pedidos (las acciones salen de
// `accionesDe`, los chips de `estadoVisible*`, la espera de `esperaVisible`):
//   · Envías: lo que otra sede te pide y no salió («te pide»: por hacer, cuenta en el anillo y en el menú) y lo que subiste al
//     almacén para mandar («Para enviar», un pase por sede de destino; se ve, pero no es un pedido de nadie y no suma).
//   · Te llegan: lo que tú pediste mientras siga abierto o te pida algo (avisar al cliente, ¿sigue en pie?).
//   · Terminadas: lo que pediste y ya terminó (llegó, se canceló y está avisado).
// Lo que te pidieron y ya salió no se repite: ya es una caja en camino.
// ===========================================================================

import type { CampoDeGuia } from "./guia-campos";
import { accionesDe, estadoVisibleConCliente, noLlego, paraQuien, type ClientePedido } from "./pedidos-con-cliente-reglas";
import { estadoVisiblePedido, etiquetaLinea, textoPrendas, totalPrendas, type PedidoEntreSedes } from "./pedidos-entre-sedes-reglas";
import { esperaVisible } from "./pedidos-por-atender-reglas";
import { esperaParaEnviar, etiquetaParaEnviar, type GrupoParaEnviar } from "./para-enviar-reglas";
import { diaHora, type TrasladoBuscable } from "./traslados-reglas";
import { esUuid } from "./club-registro-reglas";
import type { PestanaPase, TonoPase, VistaPase } from "./traslados-pases-reglas";

export const PREFIJO_PEDIDO = "pedido-";
export const PREFIJO_PARA_ENVIAR = "enviar-";
export const idPasePedido = (grupoId: string) => `${PREFIJO_PEDIDO}${grupoId}`;
export const idPaseParaEnviar = (destinoId: string) => `${PREFIJO_PARA_ENVIAR}${destinoId}`;

/** Qué pase abre una dirección: una caja, un pedido o lo que hay para enviar a una sede. */
export function claseDelId(id: string): { clase: VistaPase["clase"]; ref: string } {
  if (id.startsWith(PREFIJO_PEDIDO)) return { clase: "pedido", ref: id.slice(PREFIJO_PEDIDO.length) };
  if (id.startsWith(PREFIJO_PARA_ENVIAR)) return { clase: "para-enviar", ref: id.slice(PREFIJO_PARA_ENVIAR.length) };
  return { clase: "traslado", ref: id };
}

/** Una dirección de Traslados que se le pregunta a la base: el id de una caja, o `pedido-`/`enviar-` seguido del uuid del pedido
 *  o de la sede de destino. Lo demás es 404 sin ir a la base (/chaos 2026-10-14). Del 2026-10-14 al 2026-12-07 la página miraba
 *  la dirección entera y no lo que sigue al prefijo: un pedido y «Para enviar» daban 404 al abrirlos desde la billetera. */
export function esDireccionDePase(id: string): boolean {
  return esUuid(claseDelId(id).ref);
}

const conCliente = (p: PedidoEntreSedes): p is PedidoEntreSedes & { cliente: ClientePedido } => !!p.cliente;

/** Cuántos días se sigue viendo un pedido cancelado: `fn_pedidos_entre_sedes` y `fn_pedidos_con_cliente` devuelven lo creado en
 *  los últimos 7 días. El que no llegó y espera que se le avise al cliente no se cae por viejo (decisión del 2026-10-04). */
const DIAS_CANCELADO_A_LA_VISTA = 7;

function canceladoALaVista(p: PedidoEntreSedes, ahoraIso: string): boolean {
  if (p.cliente && noLlego(p.cliente) && !p.cliente.avisadoEn) return true;
  return Date.parse(ahoraIso) - Date.parse(p.creadoEn) < DIAS_CANCELADO_A_LA_VISTA * 86_400_000;
}

/** En qué pestaña va un pedido; `null` si no se dibuja: lo que te pidieron y ya salió (es una caja en camino) o se canceló, y lo
 *  que pediste y se canceló hace más de una semana (la base ya no lo devuelve; el mismo corte, para el pedido recién cancelado). */
export function pestanaDelPedido(p: PedidoEntreSedes, ahoraIso: string): PestanaPase | null {
  if (p.direccion === "me_piden") return p.estado === "pedido" ? "envias" : null;
  if (p.estado === "cancelado" && !canceladoALaVista(p, ahoraIso)) return null;
  const a = accionesDe(p, ahoraIso);
  if (p.estado === "pedido" || a.avisar || a.sigueEnPie) return "llegan";
  return "terminadas";
}

/** «Pedido · te pide»: lo que espera tu respuesta. Es lo mismo que cuenta el número del menú (`contarTePiden`). */
export const pedidoPorHacer = (p: PedidoEntreSedes) => p.direccion === "me_piden" && p.estado === "pedido";

/** Cómo se escribe cada sede en el pase de un pedido: la que mira (`mio`, con su nombre) y la otra. */
export type CodigosDePedido = { mio: string; otra: string; miNombre: string };

/** El texto del botón del frente de un pedido: lo que toca hacer con él. */
export function botonDelPedido(p: PedidoEntreSedes, ahoraIso: string, codigoOtra: string): VistaPase["boton"] {
  const a = accionesDe(p, ahoraIso);
  if (a.enviar) return { texto: `Enviar a ${codigoOtra}`, principal: true };
  if (a.subirAlAlmacen) return { texto: "Subir al almacén", principal: true };
  if (a.avisar) return { texto: "Avisar al cliente", principal: true };
  if (a.sigueEnPie) return { texto: "¿Sigue en pie?", principal: true };
  if (a.yaNoLaNecesito) return { texto: "Ver lo que pediste", principal: false };
  return { texto: "Ver el pedido", principal: false };
}

const SELLO_PEDIDO: Record<Exclude<PedidoEntreSedes["estado"], "pedido">, { texto: string; tono: TonoPase }> = {
  en_camino: { texto: "ENVIADO", tono: "sale" },
  recibido: { texto: "LLEGÓ", tono: "cerrado" },
  cancelado: { texto: "CANCELADO", tono: "anulado" },
};

export function vistaDelPedido(p: PedidoEntreSedes, ctx: { miUbicacionId: string; ahoraIso: string }, codigos: CodigosDePedido): VistaPase {
  const mePiden = p.direccion === "me_piden";
  const total = totalPrendas(p);
  const estado = conCliente(p) ? estadoVisibleConCliente(p, ctx.ahoraIso) : estadoVisiblePedido(p);
  const espera = p.estado === "pedido" ? esperaVisible(p.creadoEn, ctx.ahoraIso) : null;
  // «para un cliente» del lado que envía; «para Ana Lozano» del que pidió (privacidad: `paraQuien`, decisión del 2026-10-04).
  const paraQue = conCliente(p) ? paraQuien(p) : "para reponer";
  const sello = p.estado === "pedido" ? null : SELLO_PEDIDO[p.estado];
  return {
    id: idPasePedido(p.grupoId),
    numero: 0,
    clase: "pedido",
    rotulo: "Pedido",
    tono: espera?.tarde ? "atraso" : "pedido",
    pestana: pestanaDelPedido(p, ctx.ahoraIso) ?? "terminadas",
    nombre: mePiden ? `${codigos.otra} te pide ${conCliente(p) ? paraQuien(p) : textoPrendas(total)}` : estado.texto,
    // Del lado que envía, la caja sale de mí; del lado que pidió, viene hacia mí.
    codigoOrigen: mePiden ? codigos.mio : codigos.otra,
    codigoDestino: mePiden ? codigos.otra : codigos.mio,
    sedeOrigen: mePiden ? codigos.miNombre : p.otraSede,
    sedeDestino: mePiden ? p.otraSede : codigos.miNombre,
    soyOrigen: mePiden,
    soyDestino: !mePiden,
    progreso: p.estado === "en_camino" ? 0.5 : p.estado === "recibido" ? 1 : 0,
    conCamion: false,
    tarde: espera?.tarde ?? false,
    ciego: false,
    campos: [
      { etiqueta: mePiden ? "Te pidió" : "Pediste", valor: diaHora(p.creadoEn, ctx.ahoraIso), detalle: p.creadoPorNombre },
      { etiqueta: "Prendas", valor: textoPrendas(total), detalle: paraQue },
      espera
        ? { etiqueta: "Espera", valor: espera.texto.replace(/^(Espera|Sin respuesta) /, ""), detalle: espera.tarde ? "sin respuesta" : "tu respuesta", tarde: espera.tarde }
        : { etiqueta: "Estado", valor: estado.texto, detalle: p.trasladoNumero != null ? `Caja Nº ${p.trasladoNumero}` : null },
    ],
    cifra: { grande: String(total), chica: total === 1 ? "prenda" : "prendas", tarde: espera?.tarde ?? false },
    boton: botonDelPedido(p, ctx.ahoraIso, codigos.otra),
    sello: sello ? { ...sello, fecha: "" } : null,
    porHacer: pedidoPorHacer(p),
    // Quien pidió ya está en «Te pidió»: el pie del pase no lo repite como si hubiera enviado algo.
    enviaNombre: null,
    conGuia: false,
    nota: p.nota,
    // Un pedido no es una caja todavía: ninguna falla vuelve en un pedido.
    falla: false,
    fotos: [],
    colores: [],
  };
}

// --- Al responder un pedido ------------------------------------------------------
// Como la caja al sellarse (ADR-0355, 2026-12-07): el pedido respondido se dibuja como lo dejó la base desde que cae el sello, no
// con el frente de antes («No la tengo», «Enviar») hasta que llega la página nueva.

/** Lo que se respondió desde el pase: enviarlo (sale en la caja `trasladoId`, si la base la devolvió) o cancelarlo con su motivo. */
export type RespuestaPedido = { accion: "enviar"; trasladoId: string | null } | { accion: "cancelar"; motivo: string };

/** El estado de un pedido es el de sus prendas, en este orden (`fn_pedidos_entre_sedes`). */
const ESTADO_DEL_GRUPO: readonly PedidoEntreSedes["estado"][] = ["pedido", "en_camino", "recibido", "cancelado"];

/**
 * El pedido como lo dejan en la base `enviar_pedido_a_otra_sede` / `enviar_pedido_para_apartar` y `cancelar_pedido_a_otra_sede`
 * / `cancelar_pedido_para_apartar`, sin volver a leerlo: las prendas que esperaban salen en la caja o se cancelan (lo que ya había
 * salido o terminado no cambia) y el pedido toma el estado de sus prendas. Al cancelar, la base anota de qué lado se cerró
 * (`fn_lado_del_pedido`): la sede que envía dijo «No la tengo»; la que pidió, que ya no la necesita. El número de la caja nueva
 * no se sabe hasta la página nueva.
 */
export function pedidoTrasRespuesta(p: PedidoEntreSedes, r: RespuestaPedido): PedidoEntreSedes {
  const nuevo: "en_camino" | "cancelado" = r.accion === "enviar" ? "en_camino" : "cancelado";
  const lineas = p.lineas.map((l) => (l.estado === "pedido" ? { ...l, estado: nuevo } : l));
  const trasladoId = p.trasladoId ?? (r.accion === "enviar" ? r.trasladoId : null);
  return {
    ...p,
    estado: ESTADO_DEL_GRUPO.find((e) => lineas.some((l) => l.estado === e)) ?? nuevo,
    lineas,
    trasladoId,
    trasladoNumero: trasladoId === p.trasladoId ? p.trasladoNumero : null,
    canceladoMotivo: p.canceladoMotivo ?? (r.accion === "cancelar" ? r.motivo.trim().slice(0, 200) : null),
    cliente: p.cliente && {
      ...p.cliente,
      estado: nuevo,
      // Ya no espera en el origen: la lista no dice dónde quedó apartada.
      reservaEn: null,
      canceladoDesde: r.accion === "cancelar" ? (p.direccion === "me_piden" ? "envia" : "pidio") : p.cliente.canceladoDesde,
    },
  };
}

/** El sello que le cae al responder: ENVIADO o CANCELADO; del lado que envía, «NO LA TENGO», como lo dijo su botón. */
export function selloDeLaRespuesta(p: Pick<PedidoEntreSedes, "direccion">, r: RespuestaPedido): { texto: string; tono: TonoPase } {
  if (r.accion === "enviar") return SELLO_PEDIDO.en_camino;
  return p.direccion === "me_piden" ? { texto: "NO LA TENGO", tono: "anulado" } : SELLO_PEDIDO.cancelado;
}

/** «Para enviar a LIM»: lo que esta sede subió al almacén para mandarlo, un pase por sede de destino. */
export function vistaParaEnviar(g: GrupoParaEnviar, ctx: { ahoraIso: string }, codigos: CodigosDePedido): VistaPase {
  const masVieja = g.prendas.reduce((a, p) => (p.creadoEn < a ? p.creadoEn : a), g.prendas[0]?.creadoEn ?? ctx.ahoraIso);
  const espera = esperaParaEnviar(masVieja, ctx.ahoraIso);
  return {
    id: idPaseParaEnviar(g.destinoId),
    numero: 0,
    clase: "para-enviar",
    rotulo: "Para enviar",
    tono: espera.tarde ? "atraso" : "sale",
    pestana: "envias",
    nombre: `Para enviar a ${codigos.otra}`,
    codigoOrigen: codigos.mio,
    codigoDestino: codigos.otra,
    sedeOrigen: codigos.miNombre,
    sedeDestino: g.destino,
    soyOrigen: true,
    soyDestino: false,
    progreso: 0,
    conCamion: false,
    tarde: espera.tarde,
    ciego: false,
    campos: [
      { etiqueta: "Subiste", valor: espera.texto.replace(/^Subida /, ""), detalle: "al almacén", tarde: espera.tarde },
      { etiqueta: "Prendas", valor: textoPrendas(g.total), detalle: `${g.prendas.length === 1 ? "1 tipo" : `${g.prendas.length} tipos`}` },
      { etiqueta: "Caben hoy", valor: textoPrendas(g.enviables), detalle: g.enviables < g.total ? "lo libre en tu almacén" : "todo está libre" },
    ],
    cifra: { grande: String(g.total), chica: g.total === 1 ? "prenda" : "prendas", tarde: espera.tarde },
    boton: g.enviables > 0 ? { texto: `Armar el envío a ${codigos.otra}`, principal: true } : { texto: "Ver lo que subiste", principal: false },
    sello: null,
    porHacer: false,
    enviaNombre: null,
    conGuia: false,
    nota: null,
    falla: false,
    fotos: [],
    colores: [],
  };
}

/** Lo que el buscador mira de un pedido: la otra sede, sus prendas y códigos, y la palabra «pedido». */
export function buscableDelPedido(p: PedidoEntreSedes, codigos: CodigosDePedido): TrasladoBuscable {
  return {
    numero: p.trasladoNumero ?? 0,
    ubicacionOrigenNombre: `pedido ${p.otraSede} ${codigos.otra}`,
    ubicacionDestinoNombre: codigos.miNombre,
    nota: p.nota,
    referencias: p.lineas.map(etiquetaLinea),
    skus: p.lineas.flatMap((l) => (l.sku ? [l.sku] : [])),
  };
}

export function buscableParaEnviar(g: GrupoParaEnviar, codigos: CodigosDePedido): TrasladoBuscable {
  return {
    numero: 0,
    ubicacionOrigenNombre: `para enviar ${codigos.miNombre}`,
    ubicacionDestinoNombre: `${g.destino} ${codigos.otra}`,
    nota: null,
    referencias: g.prendas.map(etiquetaParaEnviar),
    skus: g.prendas.flatMap((p) => (p.sku ? [p.sku] : [])),
  };
}

/** La guía de foco del reverso de un pedido (enviar o cancelar): lo único que la base exige es quién lo hace (ADR-0161). La
 *  llegada viene marcada («Mañana») y no es «falta». */
export function camposDelPedido(responsableListo: boolean, motivoResponsable: string | null): CampoDeGuia[] {
  return [{ id: "responsable-pedido", nombre: "Quién lo hace", requerido: true, hecho: responsableListo, pendiente: motivoResponsable ?? "Elige quién lo hace." }];
}
