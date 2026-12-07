// ===========================================================================
// La billetera de Traslados armada sin leer nada (ADR-0355): los pases de cada pestaña en su orden, el contador de cada una y el
// anillo del día. El servidor la arma con lo que leyó (`getBilleteraDeLaSede`); el navegador la reacomoda con estas MISMAS
// funciones cuando se sella un pase, así la billetera de antes y la de después de la página nueva no se contradicen.
// ===========================================================================

import type { GrupoParaEnviar } from "./para-enviar-reglas";
import type { PedidoEntreSedes } from "./pedidos-entre-sedes-reglas";
import type { TrasladoDetalle } from "./traslados";
import {
  buscableDelPedido,
  buscableParaEnviar,
  idPasePedido,
  pedidoTrasRespuesta,
  pestanaDelPedido,
  selloDeLaRespuesta,
  vistaDelPedido,
  vistaParaEnviar,
  type CodigosDePedido,
  type RespuestaPedido,
} from "./traslados-pedidos-pases-reglas";
import {
  anilloDelDia,
  buscableDelPase,
  esHechaHoy,
  paseAlSellar,
  PESTANAS,
  vistaDelPase,
  type Anillo,
  type DatosPase,
  type DesenlacePase,
  type PestanaPase,
  type TonoPase,
  type VistaPase,
} from "./traslados-pases-reglas";
import { claveDeOrden, compararClaves, ordenarTraslados, type ContextoTraslados, type TrasladoBuscable } from "./traslados-reglas";

/** Un pase de la billetera: lo que dibuja, lo que el buscador mira, su lugar en la lista y si cuenta como hecho hoy. */
export type PaseDeBilletera = VistaPase & {
  buscable: TrasladoBuscable;
  /** Su lugar dentro de su tramo de la pestaña (`ordenarBilletera`): en una caja, la clave de `ordenarTraslados`; en un pedido,
   *  cuándo se pidió; en «Para enviar», el orden de las sedes de destino. */
  orden: number[];
  /** Suma en «Ya hiciste N» del anillo (`esHechaHoy`). Un pedido respondido no tiene fecha de respuesta en la lista: nunca. */
  hechaHoy: boolean;
};

export type Billetera = {
  pases: Record<PestanaPase, PaseDeBilletera[]>;
  /** Lo que le toca a quien mira en cada pestaña: el contador ámbar (suma lo mismo que el anillo y el menú). */
  porHacer: Record<PestanaPase, number>;
  anillo: Anillo;
  /** Traslados sin prendas (cabeceras vacías de la limpieza de datos): solo se le avisa a quien puede ajustar inventario. */
  vacios: number;
  terminadasAcotadas: boolean;
  ahoraIso: string;
};

/** Cómo se escribe cada sede en el pase (TRU, LIM, AQP; el Taller entero) y su nombre. Lo arma el servidor (`getCodigosDeSede`). */
export type CodigosDeSede = ((u: { id: string; nombre: string }) => string) & { nombreDe: (id: string) => string };

/** Los códigos que un pase de pedido necesita: el de esta sede, el de la otra y el nombre de esta. */
export function codigosParaPedido(codigo: CodigosDeSede, miUbicacionId: string, otra: { id: string; nombre: string }): CodigosDePedido {
  const miNombre = codigo.nombreDe(miUbicacionId);
  return { mio: codigo({ id: miUbicacionId, nombre: miNombre }), otra: codigo(otra), miNombre };
}

/** Los dos códigos grandes de una caja (TRU → LIM). */
function codigosDeCaja(t: DatosPase, codigo: CodigosDeSede): { origen: string; destino: string } {
  return {
    origen: codigo({ id: t.ubicacionOrigenId, nombre: t.ubicacionOrigenNombre }),
    destino: codigo({ id: t.ubicacionDestinoId, nombre: t.ubicacionDestinoNombre }),
  };
}

export function vistaConCodigos(t: DatosPase, ctx: ContextoTraslados, codigo: CodigosDeSede): VistaPase {
  return vistaDelPase(t, ctx, codigosDeCaja(t, codigo));
}

/** El pase de una caja en la billetera. */
export function paseDeCaja(t: DatosPase, ctx: ContextoTraslados, codigos: { origen: string; destino: string }): PaseDeBilletera {
  return { ...vistaDelPase(t, ctx, codigos), buscable: buscableDelPase(t, codigos), orden: claveDeOrden(t, ctx), hechaHoy: esHechaHoy(t, ctx) };
}

/** El pase de un pedido en la billetera; `null` si no se dibuja (lo que te pidieron y ya salió: es una caja en camino). */
export function paseDePedido(p: PedidoEntreSedes, ctx: { miUbicacionId: string; ahoraIso: string }, codigos: CodigosDePedido): PaseDeBilletera | null {
  if (!pestanaDelPedido(p, ctx.ahoraIso)) return null;
  // Lo que espera hace más, arriba. Sin fecha legible, primero (como lo ordenaba el texto vacío).
  return { ...vistaDelPedido(p, ctx, codigos), buscable: buscableDelPedido(p, codigos), orden: [Date.parse(p.creadoEn) || 0], hechaHoy: false };
}

function paseParaEnviar(g: GrupoParaEnviar, lugar: number, ctx: { ahoraIso: string }, codigos: CodigosDePedido): PaseDeBilletera {
  return { ...vistaParaEnviar(g, ctx, codigos), buscable: buscableParaEnviar(g, codigos), orden: [lugar], hechaHoy: false };
}

/**
 * El tramo de su pestaña en que va un pase. Te llegan: primero las cajas que te toca recibir o revisar, después lo que pediste y
 * al final las demás cajas. Envías: primero lo que te piden (es lo que te toca), después lo que subiste para enviar y al final las
 * cajas que mandaste. Terminadas: las cajas y después los pedidos.
 */
function tramo(p: Pick<PaseDeBilletera, "pestana" | "clase" | "porHacer">): number {
  if (p.pestana === "llegan") return p.clase === "pedido" ? 1 : p.porHacer ? 0 : 2;
  if (p.pestana === "envias") return p.clase === "pedido" ? 0 : p.clase === "para-enviar" ? 1 : 2;
  return p.clase === "pedido" ? 1 : 0;
}

/** Los pases de una pestaña en su orden: por tramo y, dentro del tramo, por `orden`. Estable: a igual lugar, quedan como venían. */
export function ordenarBilletera<T extends Pick<PaseDeBilletera, "pestana" | "clase" | "porHacer" | "orden">>(pases: readonly T[]): T[] {
  return [...pases].sort((a, b) => tramo(a) - tramo(b) || compararClaves(a.orden, b.orden));
}

/** Reparte los pases en sus pestañas (la de cada pase: `pestana`) y los ordena. */
function enPestanas(pases: readonly PaseDeBilletera[]): Record<PestanaPase, PaseDeBilletera[]> {
  const out = Object.fromEntries(PESTANAS.map(({ id }) => [id, [] as PaseDeBilletera[]])) as Record<PestanaPase, PaseDeBilletera[]>;
  for (const p of pases) out[p.pestana].push(p);
  for (const { id } of PESTANAS) out[id] = ordenarBilletera(out[id]);
  return out;
}

/** El contador de cada pestaña y el anillo, contados sobre los pases. `tePiden` viene de su propia lectura (`contarTePiden`): es el
 *  mismo número del menú. */
function cuentas(pases: Record<PestanaPase, PaseDeBilletera[]>, tePiden: number): Pick<Billetera, "porHacer" | "anillo"> {
  const porRecibir = pases.llegan.filter((p) => p.clase === "traslado" && p.porHacer).length;
  const hechas = PESTANAS.reduce((n, { id }) => n + pases[id].filter((p) => p.hechaHoy).length, 0);
  return { porHacer: { llegan: porRecibir, envias: tePiden, terminadas: 0 }, anillo: anilloDelDia({ porRecibir, tePiden, hechas }) };
}

/** La billetera entera con lo que se leyó de la base (la arma el servidor: `getBilleteraDeLaSede`). */
export function componerBilletera(e: {
  cajas: readonly DatosPase[];
  pedidos: readonly PedidoEntreSedes[];
  paraEnviar: readonly GrupoParaEnviar[];
  /** Lo que otras sedes te piden y todavía no sale (`contarTePiden`). */
  tePiden: number;
  ctx: ContextoTraslados;
  codigo: CodigosDeSede;
  vacios: number;
  terminadasAcotadas: boolean;
}): Billetera {
  const { ctx, codigo } = e;
  const deMiSede = (otra: { id: string; nombre: string }) => codigosParaPedido(codigo, ctx.miUbicacionId, otra);
  const cajas = ordenarTraslados([...e.cajas], ctx).map((t) => paseDeCaja(t, ctx, codigosDeCaja(t, codigo)));
  const pedidos = [...e.pedidos]
    .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn))
    .flatMap((p) => {
      const pase = paseDePedido(p, ctx, deMiSede({ id: p.otraSedeId, nombre: p.otraSede }));
      return pase ? [pase] : [];
    });
  const paraEnviar = e.paraEnviar.map((g, i) => paseParaEnviar(g, i, ctx, deMiSede({ id: g.destinoId, nombre: g.destino })));
  const pases = enPestanas([...cajas, ...pedidos, ...paraEnviar]);
  return { pases, ...cuentas(pases, e.tePiden), vacios: e.vacios, terminadasAcotadas: e.terminadasAcotadas, ahoraIso: ctx.ahoraIso };
}

// --- Al sellar un pase ---------------------------------------------------------
// El 2026-12-05 el pase grande dejó de contradecir a su sello; la billetera seguía diciendo «Viene hacia ti» en Te llegan y el
// anillo no contaba la caja hasta la página nueva (0,4 s sin animaciones, 2,3 s con ellas, más la red). Ahora el pase sellado
// entra a la billetera con las mismas reglas con que el servidor la arma, y la página nueva la reemplaza entera.

/** Lo que cambia en la billetera al sellar un pase: el pase de ese id queda así, o sale de la billetera (`null`). */
export type PaseSellado = { id: string; pase: PaseDeBilletera | null };

type Sello = { texto: string; tono: TonoPase };

/** La caja recién sellada: cómo quedó (`traslado`, para el reverso), su frente, su sello y su lugar en la billetera de quien mira
 *  (una caja de otras sedes, abierta por su enlace, no está en ella). */
export function cajaAlSellar(
  t: TrasladoDetalle,
  d: DesenlacePase,
  ctx: ContextoTraslados,
  codigos: { origen: string; destino: string },
): { traslado: TrasladoDetalle; frente: VistaPase; sello: Sello; billetera: PaseSellado } {
  const { traslado, datos, frente, sello } = paseAlSellar(t, d, ctx, codigos);
  const pase = paseDeCaja(datos, ctx, codigos);
  return { traslado, frente, sello, billetera: { id: t.id, pase: pase.soyOrigen || pase.soyDestino ? pase : null } };
}

/** El pedido recién respondido: cómo quedó, su frente, su sello y su lugar en la billetera (lo que te pidieron y ya salió, o lo
 *  que pediste y se canceló hace más de una semana, sale de ella). */
export function pedidoAlSellar(
  p: PedidoEntreSedes,
  r: RespuestaPedido,
  ctx: { miUbicacionId: string; ahoraIso: string },
  codigos: CodigosDePedido,
): { pedido: PedidoEntreSedes; frente: VistaPase; sello: Sello; billetera: PaseSellado } {
  const pedido = pedidoTrasRespuesta(p, r);
  return {
    pedido,
    frente: vistaDelPedido(pedido, ctx, codigos),
    sello: selloDeLaRespuesta(p, r),
    billetera: { id: idPasePedido(p.grupoId), pase: paseDePedido(pedido, ctx, codigos) },
  };
}

const pidePorHacer = (p: PaseDeBilletera | null) => (p?.clase === "pedido" && p.porHacer ? 1 : 0);

/**
 * La billetera con un pase recién sellado: sale de donde estaba y, si sigue a la vista, entra donde le toca, ordenada y contada
 * como en `componerBilletera`. Lo que el buscador mira no cambia al sellar (se queda el de la billetera: la lista y el pase abierto
 * no leen igual los códigos de las prendas). «Te piden» viene de su propia lectura: se le resta el pedido que se respondió.
 */
export function billeteraAlSellar(b: Billetera, s: PaseSellado): Billetera {
  const todos = PESTANAS.flatMap(({ id }) => b.pases[id]);
  const antes = todos.find((p) => p.id === s.id) ?? null;
  const nuevo = s.pase && { ...s.pase, buscable: antes?.buscable ?? s.pase.buscable };
  const pases = enPestanas([...todos.filter((p) => p.id !== s.id), ...(nuevo ? [nuevo] : [])]);
  const tePiden = Math.max(0, b.anillo.tePiden - pidePorHacer(antes) + pidePorHacer(nuevo));
  return { ...b, pases, ...cuentas(pases, tePiden) };
}
