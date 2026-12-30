"use client";

import type { CSSProperties, ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Clock, ReceiptText, SearchX, ShoppingBag } from "lucide-react";
import { Boton } from "@/components/ui/campos";
import { Vacio } from "@/components/ui/Vacio";
import { Chip } from "@/components/ui/Chip";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import type { LineaVentaReciente } from "@/lib/ventas-v2";
import { agruparPorCompra, agruparPorDia, varianteLegible, type EstadoVisual } from "@/lib/cambios-reglas";
import { soles } from "@/lib/compras-reglas";
import { valorPagado } from "@/lib/devoluciones-reglas";
import { codigoPrenda } from "@/lib/prenda-reglas";

// La lista de compras que comparten Cambios y Devoluciones (2026-09-18). La unidad es la
// COMPRA —la clienta trae UNA boleta—, pero dentro de ella manda la prenda: su nombre es
// lo más grande de la fila; la boleta, la hora y la vendedora van una sola vez, arriba y
// chicas. Sin bordes entre filas: espacio y un fondo al pasar el mouse separan igual.
// Cada pantalla pone lo suyo en los huecos de la fila: el detalle (qué cambios o
// devoluciones ya tiene) y la acción ("Iniciar cambio", "Iniciar devolución").

export function formatearHora(iso: string) {
  return new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** El estado de una prenda vendida, siempre con palabra e ícono cuando ayuda — nunca solo color. */
export function ChipEstado({ estado }: { estado: EstadoVisual }) {
  return (
    <Chip tono={estado.tono} versalitas={false}>
      {estado.icono === "check" && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
      {estado.icono === "reloj" && <Clock className="h-3.5 w-3.5" aria-hidden />}
      {estado.icono === "alerta" && <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}
      {estado.texto}
    </Chip>
  );
}

/** La línea de datos de una compra: qué comprobante y cuándo (lo que la colaboradora
 *  cruza con el papel), y después quién vendió y a quién. En celular el segundo grupo
 *  va apilado: con separadores en fila, un "·" quedaba colgando al final del renglón.
 *  `derecha` es para una acción de la compra entera (ej. "Anular venta"). */
export function MetaCompra({ compra, dia, derecha }: { compra: LineaVentaReciente; dia?: string; derecha?: ReactNode }) {
  const detalles = [compra.vendedorNombre && `Vendido por ${compra.vendedorNombre}`, compra.clienta, compra.sedeVenta].filter(
    (d): d is string => !!d
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-tinta/70">
      <span className="flex items-center gap-2">
        {compra.comprobante ? (
          <span className="font-semibold text-tinta">{compra.comprobante}</span>
        ) : (
          <Chip tono="neutro" versalitas={false}>
            <ReceiptText className="h-3.5 w-3.5" aria-hidden />
            Sin comprobante
          </Chip>
        )}
        <span aria-hidden>·</span>
        <span className="whitespace-nowrap">
          {dia ? `${dia} ` : ""}
          {formatearHora(compra.creadoEn)}
        </span>
      </span>
      {detalles.length > 0 && (
        <span className="flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2">
          {detalles.map((d, i) => (
            <span key={d} className="flex items-center gap-2">
              {i > 0 && (
                <span aria-hidden className="hidden sm:inline">
                  ·
                </span>
              )}
              {d}
            </span>
          ))}
        </span>
      )}
      {compra.anulada && (
        <Chip tono="apagado" versalitas={false}>
          Venta anulada
        </Chip>
      )}
      {derecha && <span className="ml-auto">{derecha}</span>}
    </div>
  );
}

/** Una compra ya agrupada: todas las líneas de una misma venta. */
export type CompraAgrupada = { ventaId: string; lineas: LineaVentaReciente[] };

/** Las compras agrupadas por día y, dentro de cada día, por compra. `accionCompra` pone
 *  algo a la derecha del encabezado de una compra (ej. "Anular venta"). El cuerpo de cada
 *  tarjeta es UNO de dos modos, nunca los dos: `renderFila` pinta cada prenda por su
 *  cuenta (Cambios, y la búsqueda de Devoluciones); `renderCompra` pinta un resumen único
 *  de toda la venta (Actividad reciente de Devoluciones, 2026-09-22 — una tarjeta por
 *  venta, no una fila por prenda). */
export function ComprasAgrupadas({
  lineas,
  ahora,
  accionCompra,
  ...modo
}: {
  lineas: LineaVentaReciente[];
  ahora: Date;
  accionCompra?: (compra: LineaVentaReciente) => ReactNode;
} & ({ renderFila: (linea: LineaVentaReciente) => ReactNode; renderCompra?: undefined } | { renderCompra: (compra: CompraAgrupada) => ReactNode; renderFila?: undefined })) {
  return (
    // El hilo (Atelier, 2026-09-19): una línea taupe que baja por la izquierda y se dibuja al
    // entrar; cada día es un nudo sobre ella y sus compras cuelgan a la derecha.
    <div data-guia="posventa.compras" className="relative pl-8 sm:pl-11">
      <span aria-hidden className="hilo-vertical absolute bottom-0 left-[11px] top-1.5 w-[1.5px] bg-gradient-to-b from-taupe to-taupe/15" />
      <div className="space-y-8">
        {agruparPorDia(lineas, ahora).map((dia, d) => (
          <section key={dia.etiqueta} aria-label={dia.etiqueta} className="space-y-3.5">
            <h3 className="relative text-xs font-semibold uppercase tracking-[0.16em] text-taupe-profundo">
              <span aria-hidden className="absolute -left-7 -top-px flex h-3.5 w-3.5 items-center justify-center rounded-full bg-crema ring-[1.5px] ring-taupe sm:-left-10">
                <span className="h-1.5 w-1.5 rounded-full bg-taupe" />
              </span>
              {dia.etiqueta}
            </h3>
            {/* Las compras en columnas de 34rem como mínimo: en una pantalla ancha se reparten a lo
                ancho (una fila de prenda a 1500px dejaba un vacío enorme entre el nombre y el botón);
                en una angosta o en el celular, una sola columna. `auto-fill` y no `auto-fit`: una
                compra sola no se estira a todo el ancho. */}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,34rem),1fr))] items-start gap-3.5">
              {agruparPorCompra(dia.lineas).map((compra, c) => (
                <article
                  key={compra.ventaId}
                  data-guia="posventa.compra"
                  style={{ "--i": Math.min(d * 2 + c + 2, 12) } as CSSProperties}
                  // `@container`: la fila de cada prenda (FilaPrendaVenta) se pone en fila según el ancho de ESTA tarjeta, no el de la
                  // ventana. A 768 px con el menú abierto la tarjeta mide ~390 px y el nombre quedaba en ~80 px junto al botón.
                  className="@container anim-sube rounded-tarjeta bg-papel ring-1 ring-tinta/[0.07] transition-[transform,box-shadow] duration-(--t-hoja) ease-[var(--ease-cayla)] hover:-translate-y-0.5 hover:shadow-[0_24px_44px_-30px_color-mix(in_srgb,var(--color-sombra)_55%,transparent)]"
                >
                  <header className="px-6 pb-1 pt-4">
                    <MetaCompra compra={compra.lineas[0]!} derecha={accionCompra?.(compra.lineas[0]!)} />
                  </header>
                  {modo.renderCompra ? (
                    <div className="px-6 pb-5 pt-2">{modo.renderCompra(compra)}</div>
                  ) : (
                    <ul className="px-1.5 pb-2">{compra.lineas.map((l) => modo.renderFila(l))}</ul>
                  )}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Una prenda de una compra: foto, nombre (lo más grande), variante, código y precio; a la
 *  derecha su estado y la acción. `detalle` son las líneas de historia de la prenda ("Cambiada
 *  por…", "Devolución pendiente…"). */
export function FilaPrendaVenta({
  linea,
  estado,
  detalle,
  accion,
}: {
  linea: LineaVentaReciente;
  estado: EstadoVisual;
  detalle?: ReactNode;
  accion?: ReactNode;
}) {
  return (
    <li
      className={`group flex flex-col gap-3 rounded-2xl px-4 py-3.5 transition-colors duration-(--t-resp) @lg:flex-row @lg:items-center @lg:gap-4 [&+&]:border-t [&+&]:border-dashed [&+&]:border-tinta/10 ${
        linea.coincideConBusqueda ? "bg-crema/80" : ""
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-4">
        {/* La foto se ladea un poco al pasar el mouse por la fila: se siente tocable. */}
        <span className="shrink-0 transition-transform duration-(--t-momento) ease-[var(--ease-cayla)] group-hover:-rotate-6 group-hover:scale-105">
          <MiniaturaPrenda fotoUrl={linea.fotoUrl} colorHex={linea.colorHex} tamano="lg" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[23px] leading-tight text-tinta">
            {linea.referencia}
            {linea.coincideConBusqueda && <span className="sr-only"> (la prenda buscada)</span>}
          </p>
          <p className="text-sm text-tinta/75">{varianteLegible(linea)}</p>
          <p className="mt-1 text-sm text-tinta/70">
            <span className="font-mono">{codigoPrenda(linea)}</span> · {soles(valorPagado(linea, 1))}
            {linea.cantidad > 1 && ` · compró ${linea.cantidad}`}
          </p>
          {detalle}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 pl-16 @lg:flex-col @lg:flex-nowrap @lg:items-end @lg:justify-center @lg:pl-0">
        <ChipEstado estado={estado} />
        {accion}
      </div>
    </li>
  );
}

/** El botón de la fila: "Iniciar cambio →", "Iniciar devolución →". */
export const CLASE_BOTON_FILA =
  "btn-cayla btn-primario inline-flex h-11 items-center gap-2 whitespace-nowrap";

/** Los filtros de la actividad: píldoras con cuántas compras hay en cada una.
 *  Dejan menos compras en la MISMA lista, así que van con la píldora de filtro del sistema (ADR-0358, «Pestañas y segmentos»,
 *  2026-10-06), como el filtro de Devoluciones (ADR-0232 D3). Antes usaban la pista tinta/5 que en Devoluciones cambia la
 *  pantalla: la misma cara hacía dos cosas en el mostrador. En el celular la fila se desliza (deja aire para el anillo de foco). */
export function FiltrosActividad<T extends string>({
  valor,
  opciones,
  onCambio,
}: {
  valor: T;
  opciones: readonly { valor: T; texto: string; cuantas: number }[];
  onCambio: (v: T) => void;
}) {
  return (
    // `suppressHydrationWarning`: `FilasQueSeDeslizan` (app/layout.tsx) le pone `data-mas-izq`/`data-mas-der` desde afuera de React.
    <div role="group" aria-label="Filtrar la actividad" data-guia="cambios.filtros" className="pildoras-desliza gap-2 sm:flex-wrap" suppressHydrationWarning>
      {opciones.map((f) => (
        <button key={f.valor} type="button" aria-pressed={valor === f.valor} onClick={() => onCambio(f.valor)} className="pildora-cayla shrink-0">
          {f.texto} <span className="pildora-cayla__n">{f.cuantas}</span>
        </button>
      ))}
    </div>
  );
}

/** Lleva la vista y el foco al título de la actividad (tras "Sin comprobante"). */
export function mostrarActividad(titulo: HTMLHeadingElement | null) {
  titulo?.scrollIntoView({ behavior: "smooth", block: "start" });
  titulo?.focus({ preventScroll: true });
}

export function EsqueletoBusqueda() {
  return (
    <div className="space-y-3 pt-2" aria-label="Buscando" role="status">
      {[0, 1].map((i) => (
        <div key={i} className="animate-pulse rounded-xl bg-papel p-5 ring-1 ring-tinta/[0.05]">
          <div /* beige-fijo: esqueleto de carga que espera datos */ className="h-3 w-48 rounded-sm bg-sand/70" />
          <div className="mt-5 flex items-center gap-4">
            <div /* beige-fijo: esqueleto de carga que espera datos */ className="h-12 w-12 rounded-md bg-sand/60" />
            <div className="flex-1 space-y-2">
              <div /* beige-fijo: esqueleto de carga que espera datos */ className="h-3.5 w-40 rounded-sm bg-sand/70" />
              <div /* beige-fijo: esqueleto de carga que espera datos */ className="h-3 w-24 rounded-sm bg-sand/50" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** El vacío del mostrador (Cambios, Devoluciones, Historial): la pieza única <Vacio> (ADR-0358, ronda 5). */
export function EstadoVacio({ titulo, detalle, icono = <ShoppingBag />, acciones }: { titulo: string; detalle: string; icono?: ReactNode; acciones?: ReactNode }) {
  return (
    <Vacio icono={icono} titulo={titulo} acciones={acciones}>
      {detalle}
    </Vacio>
  );
}

export function SinResultadosVentas({
  busqueda,
  todasLasSedes,
  puedeVerTodas,
  sede,
  onBuscarEnTodas,
}: {
  busqueda: string;
  todasLasSedes: boolean;
  puedeVerTodas: boolean;
  sede: string;
  onBuscarEnTodas: () => void;
}) {
  return (
    <Vacio
      icono={<SearchX />}
      titulo={`No encontramos ventas con «${busqueda}»${todasLasSedes ? " en ninguna tienda" : ` en ${sede}`}`}
      acciones={
        puedeVerTodas && !todasLasSedes ? (
          <Boton peso="fantasma" onClick={onBuscarEnTodas} className="h-11">
            Buscar en todas las tiendas
          </Boton>
        ) : null
      }
    >
      Prueba con el número de boleta, el DNI del cliente, o escanea la etiqueta de la prenda.
    </Vacio>
  );
}
