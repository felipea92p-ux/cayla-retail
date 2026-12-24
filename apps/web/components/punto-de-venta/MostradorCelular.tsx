"use client";

import Link from "next/link";
import { useState, type ReactNode, type Ref, type RefObject } from "react";
import { ArrowRight, Bookmark, CirclePause, LayoutGrid, Percent, Search, Send, ShoppingBag, ShoppingCart, Star, StickyNote, Tag, Ticket, UserRound, Wallet, X } from "lucide-react";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import type { ItemCarrito } from "@/components/PuntoDeVenta";
import { IconoQr } from "@/components/PuntoDeVentaCatalogo";
import { BolsaCayla } from "@/components/punto-de-venta/BolsaCayla";
import { LineaDelMostrador } from "@/components/punto-de-venta/LineaDelMostrador";
import { Aviso } from "@/components/ui/Aviso";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { TEXTO_PIE_CUPON } from "@/lib/club-puntos-reglas";
import { duenosParaElegir, type UnidadesDeDueno } from "@/lib/dueno-reglas";
import { lineaSinSuRebaja, type GrupoEnTicket } from "@/lib/ofertas-de-grupo";
import type { DetalleVariante } from "@/lib/ticket-linea-reglas";

/* ====================================================================
   MostradorCelular · la pantalla principal del Punto de venta en el celular (ADR-0773, Felipe 2026-12-23)

   Bajo 640 px, el ticket ES la pantalla: las prendas de esta venta a la vista, y un panel fijo abajo con las cuatro formas de agregar
   una prenda, «Cobrar» y a dónde más se va. Antes el celular abría en el catálogo y el ticket vivía detrás de una barra.

   Solo dibuja: el carrito, el cobro y cada acción siguen siendo de `PuntoDeVenta`, con las mismas funciones que usa la computadora.
   Cobro, descuento y tickets en espera se abren en la hoja del ticket de siempre. Estilos: app/estilos/vidrio/vender-celular.css.
   ==================================================================== */

const CANTIDAD_DE_LINEA = reglaDeEntero();
const NOTA_MAX = 200;
const ICONO_CHIP = "h-4 w-4 shrink-0";
const ICONO_ACCION = "h-5 w-5 shrink-0";

const miles = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** «S/ 2,450.00», con el espacio que no se corta (ADR-0413). */
const soles = (n: number) => `S/\u00a0${miles.format(n)}`;
const cuantas = (n: number) => `${n} ${n === 1 ? "prenda" : "prendas"}`;

type Acciones = {
  quitar: (claveLinea: string) => void;
  cantidad: (claveLinea: string, valor: number) => void;
  dueno: (varianteId: string, empresaId: string) => void;
  /** `null` = todo el ticket. */
  descuento: (claves: string[] | null) => void;
  escanear: () => void;
  buscar: () => void;
  catalogo: () => void;
  sinRegistrar: () => void;
  cobrar: () => void;
  cliente: () => void;
  cupon: () => void;
  quitarCupon: () => void;
  enEspera: () => void;
  verEspera: () => void;
  verDelPiso: () => void;
  /** Ausentes = esta tienda o esta cuenta no lo tiene, y no se dibuja. */
  bolsa?: () => void;
  mandarACaja?: () => void;
  apartar?: () => void;
  /** Quién atiende: ausente cuando la cuenta firma sola (admin, terminal con respaldo). */
  atiende?: () => void;
};

export function MostradorCelular({
  bloqueado,
  carrito,
  grupos,
  detalles,
  tambienEn,
  duenosPorVariante,
  duenoElegido,
  listaRef,
  frenoCantidades,
  total,
  prendas,
  vale,
  gana,
  nota,
  onNota,
  aviso,
  motivo,
  hayCliente,
  esperando,
  delPiso,
  mandando,
  catalogoAbierto,
  quienAtiende,
  hoy,
  avisos,
  cliente,
  mas,
  verApartados,
  verCaja,
  hacer,
}: {
  bloqueado: boolean;
  carrito: ItemCarrito[];
  grupos: ReadonlyMap<string, GrupoEnTicket>;
  detalles: ReadonlyMap<string, DetalleVariante>;
  tambienEn: ReadonlyMap<string, readonly string[]>;
  duenosPorVariante?: Readonly<Record<string, readonly UnidadesDeDueno[]>> | null;
  duenoElegido: Readonly<Record<string, string>>;
  /** Las líneas son hijas directas: el padre las anima con `Flip`. */
  listaRef: RefObject<HTMLDivElement | null>;
  frenoCantidades: Ref<() => boolean>;
  total: number;
  prendas: number;
  vale: { monto: number; cupon: { codigo: string; detalle: string; ayuda: string } } | null;
  gana: { nombre: string; puntos: number; regalo: number } | null;
  nota: string;
  onNota: (v: string) => void;
  /** Lo que dice la última lectura con la pistola que no encontró nada. */
  aviso: string | null;
  /** Por qué todavía no se puede cobrar (o null). Quién atiende no cuenta: se elige dentro del cobro. */
  motivo: string | null;
  hayCliente: boolean;
  esperando: number;
  delPiso: number;
  mandando: boolean;
  catalogoAbierto: boolean;
  /** El nombre corto de quien atiende, si ya se eligió. */
  quienAtiende: string | null;
  hoy: ReactNode;
  avisos: ReactNode;
  cliente: ReactNode;
  mas: ReactNode;
  verApartados: boolean;
  verCaja: boolean;
  hacer: Acciones;
}) {
  const escrita = useCantidadEscrita(CANTIDAD_DE_LINEA, frenoCantidades);
  const [notaAbierta, setNotaAbierta] = useState(false);
  const vacio = carrito.length === 0;
  const conNota = !vacio && (notaAbierta || nota !== "");
  const descontado =
    (Math.round(carrito.reduce((acc, it) => acc + it.cantidad * it.descuentoUnitario, 0) * 100) + [...grupos.values()].reduce((acc, g) => acc + Math.round(g.ahorro * 100), 0)) / 100;

  const pendientes = (esperando > 0 || delPiso > 0) && (
    <div className="flex flex-wrap gap-2 pt-3">
      {esperando > 0 && (
        <button type="button" onClick={hacer.verEspera} className="mv-chip">
          <CirclePause className={ICONO_CHIP} aria-hidden />
          {esperando} en espera
        </button>
      )}
      {delPiso > 0 && (
        <button type="button" onClick={hacer.verDelPiso} data-guia="vender.del-piso-chip" className="mv-chip">
          <Send className={ICONO_CHIP} aria-hidden />
          {delPiso} del piso
        </button>
      )}
    </div>
  );

  return (
    <div className="mv" inert={bloqueado}>
      <h1 className="mv-titulo">Nueva venta</h1>
      <div data-guia="vender.hoy">{hoy}</div>
      {avisos}
      {pendientes}
      {aviso && (
        <p key={aviso} role="status" className="pt-3 text-detalle text-ambar-profundo">
          {aviso}
        </p>
      )}
      {/* Siempre en el mismo lugar del árbol: su hoja no se desmonta a mitad del cierre al elegir a alguien. Sin cliente no dibuja nada. */}
      <div className={hayCliente ? "pt-4" : undefined}>{cliente}</div>

      <section aria-label="Prendas de esta venta" data-guia="vender.ticket">
        {vacio ? (
          <div className="mv-vacio">
            <BolsaCayla />
            <p className="mt-3 text-xl font-semibold">Agrega tu primera prenda</p>
            <p className="mt-1 text-sm text-secundario">Escanea el QR o busca en el catálogo</p>
          </div>
        ) : (
          <>
            <div className="flex min-h-11 items-center justify-between gap-3 pt-3">
              <h2 className="text-lg font-semibold">{/* unificar-fijo: es la cuenta de prendas, un dato */}{cuantas(prendas)}</h2>
              {hacer.atiende && (
                <button type="button" onClick={hacer.atiende} data-guia="vender.responsable" className="min-h-11 text-detalle text-secundario">
                  {quienAtiende ? (
                    <>
                      Atiende <b className="font-semibold text-tinta">{quienAtiende}</b>
                    </>
                  ) : (
                    <span className="underline underline-offset-4">¿Quién atiende?</span>
                  )}
                </button>
              )}
            </div>
            <div ref={listaRef} data-sin-reserva>
              {carrito.map((it) => (
                <LineaDelMostrador
                  key={it.claveLinea}
                  linea={lineaSinSuRebaja(it, grupos.get(it.claveLinea))}
                  detalle={detalles.get(it.varianteId)}
                  grupo={grupos.get(it.claveLinea)}
                  tambienEn={tambienEn.get(it.claveLinea)}
                  duenos={duenosParaElegir(duenosPorVariante?.[it.varianteId])}
                  duenoElegido={duenoElegido[it.varianteId]}
                  onDueno={hacer.dueno}
                  bloqueado={bloqueado}
                  escrita={escrita}
                  soles={soles}
                  onQuitar={hacer.quitar}
                  onCantidad={hacer.cantidad}
                  onDescuento={(clave) => hacer.descuento([clave])}
                />
              ))}
            </div>
            {/* Con pocas prendas, el total y sus acciones bajan hasta el panel: lo que sobra queda debajo de la lista, no en medio. */}
            <div className="mv-pie pt-3" data-guia="vender.ticket-pie">
              {descontado > 0 && (
                <p className="flex justify-between gap-3 pb-1.5 text-detalle">
                  <span className="text-secundario">Descuento</span>
                  <span className="font-semibold tabular-nums text-rojo-profundo">−{soles(descontado)}</span>
                </p>
              )}
              {vale && vale.monto > 0 && (
                <div className="flex items-center gap-2 text-detalle">
                  <span className="min-w-0 flex-1 text-secundario" title={vale.cupon.ayuda}>
                    {TEXTO_PIE_CUPON} <span className="font-mono text-tinta">{vale.cupon.codigo}</span>
                    <span className="block">{vale.cupon.detalle}</span>
                  </span>
                  <span className="font-semibold tabular-nums">−{soles(vale.monto)}</span>
                  <button type="button" onClick={hacer.quitarCupon} aria-label="Quitar el cupón" className="-mr-3 grid h-11 w-11 place-items-center text-secundario">
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </div>
              )}
              {gana && gana.puntos + gana.regalo > 0 && (
                <p className="flex items-start gap-1.5 pb-1.5 text-detalle text-secundario" data-guia="vender.gana-puntos">
                  <Star className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span>
                    {gana.nombre} gana <b className="font-semibold text-tinta">{gana.puntos.toLocaleString("es-PE")} puntos</b> con esta compra
                    {gana.regalo > 0 && ` y ${gana.regalo} de regalo de cumpleaños`}
                  </span>
                </p>
              )}
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-sm text-secundario">Total</span>
                <strong className="text-xl font-bold tabular-nums">{soles(total)}</strong>
              </p>
            </div>
            <div className="mv-acciones">
              {!hayCliente && (
                <button type="button" onClick={hacer.cliente} data-guia="vender.cliente" className="mv-accion">
                  <UserRound className={ICONO_ACCION} aria-hidden />
                  Cliente
                </button>
              )}
              <button type="button" onClick={() => hacer.descuento(null)} className="mv-accion">
                <Percent className={ICONO_ACCION} aria-hidden />
                Descuento
              </button>
              {hacer.bolsa && (
                <button type="button" onClick={hacer.bolsa} data-guia="vender.bolsas" className="mv-accion">
                  <ShoppingBag className={ICONO_ACCION} aria-hidden />
                  Bolsa
                </button>
              )}
              {hacer.mandarACaja && (
                <button type="button" onClick={hacer.mandarACaja} disabled={mandando} aria-label="Mandar a la caja" aria-busy={mandando || undefined} data-guia="vender.mandar-a-caja" className="mv-accion">
                  <Send className={ICONO_ACCION} aria-hidden />
                  {mandando ? "Mandando…" : "A la caja"}
                </button>
              )}
              {hacer.apartar && (
                <button type="button" onClick={hacer.apartar} data-guia="vender.apartados" className="mv-accion">
                  <Bookmark className={ICONO_ACCION} aria-hidden />
                  Apartar
                </button>
              )}
              <button type="button" onClick={hacer.enEspera} className="mv-accion">
                <CirclePause className={ICONO_ACCION} aria-hidden />
                En espera
              </button>
              {!vale && (
                <button type="button" onClick={hacer.cupon} data-guia="vender.codigo-cupon-boton" className="mv-accion">
                  <Ticket className={ICONO_ACCION} aria-hidden />
                  Cupón
                </button>
              )}
              {!conNota && (
                <button type="button" onClick={() => setNotaAbierta(true)} className="mv-accion">
                  <StickyNote className={ICONO_ACCION} aria-hidden />
                  Nota
                </button>
              )}
            </div>
            {conNota && (
              <label className="mv-nota block pb-4">
                <span className="text-detalle text-secundario">Nota para esta venta (opcional)</span>
                <input
                  type="text"
                  maxLength={NOTA_MAX}
                  value={nota}
                  onChange={(e) => onNota(e.target.value)}
                  autoFocus={notaAbierta && nota === ""}
                  placeholder="Lo recoge el sábado" // sugerir-fijo: una nota libre sirve igual para cualquier prenda o cliente
                  autoComplete="off"
                  className="caja-campo-input mt-1 w-full text-sm"
                />
              </label>
            )}
          </>
        )}
      </section>

      <div className="mv-panel">
        <div className="grid grid-cols-3 gap-2.5">
          <button type="button" onClick={hacer.buscar} data-guia="vender.buscar-por-nombre" className="mv-loseta">
            <Search aria-hidden /> {/* unificar-fijo: la loseta del mostrador lleva su dibujo arriba y abre una hoja, no es la lupa de un campo (ADR-0773) */}
            Buscar
          </button>
          <button type="button" onClick={hacer.catalogo} data-guia="vender.ver-catalogo" aria-haspopup="dialog" aria-expanded={catalogoAbierto} className="mv-loseta">
            <LayoutGrid aria-hidden />
            Catálogo
          </button>
          <button type="button" onClick={hacer.sinRegistrar} data-guia="vender.sin-registrar" className="mv-loseta">
            <Tag aria-hidden />
            Sin registrar
          </button>
        </div>
        {(escrita.problema || (!vacio && motivo)) && (
          <Aviso tono={escrita.problema ? "error" : "atencion"} chico className="mv-motivo mt-2.5">
            {escrita.problema ?? motivo}
          </Aviso>
        )}
        <button type="button" onClick={hacer.escanear} data-guia="vender.escanear" className="mv-grande mt-2.5">
          <IconoQr className="h-5 w-5" />
          Escanear QR
        </button>
        <button type="button" onClick={hacer.cobrar} disabled={vacio || motivo !== null} data-guia="vender.cobrar" className="mv-grande mt-2.5">
          <span>Cobrar</span>
          <span className="tabular-nums">{soles(total)}</span>
          {!vacio && motivo === null && <ArrowRight className="h-5 w-5" aria-hidden />}
        </button>
        <nav aria-label="La tienda" className="mv-barra">
          <span aria-current="page" className="mv-destino">
            <ShoppingCart className="h-5 w-5" aria-hidden />
            Venta
          </span>
          {verApartados && (
            <Link href="/vender/apartados" className="mv-destino" data-guia={vacio ? "vender.apartados" : undefined}>
              <Bookmark className="h-5 w-5" aria-hidden />
              Apartados
            </Link>
          )}
          {verCaja && (
            <Link href="/caja" className="mv-destino">
              <Wallet className="h-5 w-5" aria-hidden />
              Caja
            </Link>
          )}
          {mas}
        </nav>
      </div>
    </div>
  );
}
