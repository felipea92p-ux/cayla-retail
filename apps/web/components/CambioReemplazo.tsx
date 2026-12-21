"use client";

import { useEffect, useRef, type ReactNode, type Ref, type RefObject } from "react";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { CLASE_MONTO_ILEGIBLE } from "@/components/ui/CampoMonto";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import Link from "next/link";
import { Plus, ScanLine, X } from "lucide-react";
import { ComboBuscable, type OpcionCombo } from "@/components/ui/ComboBuscable";
import { Desplegable } from "@/components/ui/campos";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { Aviso, type TonoAvisoLinea } from "@/components/ui/Aviso";
import { Casilla } from "@/components/ui/Casilla";
import { ComparacionPrendas } from "@/components/CambioResumen";
import { CambioSalidas } from "@/components/CambioSalidas";
import type { ControlResponsable } from "@/lib/useResponsable";
import type { SedeConId } from "@/lib/cambios-atajos-reglas";
import { OPCION, OPCION_ACTIVA, OPCION_INACTIVA } from "@/components/FlujoGuiado";
import type { LineaVentaReciente } from "@/lib/ventas-v2";
import { unidadesDisponibles, metodosDiferencia, MOTIVOS_CAMBIO } from "@/lib/cambios-reglas";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { MAX_PRENDAS_EXTRA, extrasDe, textoPagoConDescuento, type PrendaExtra, type Reemplazo, type Seleccion, type TotalesDelCambio } from "@/lib/cambio-reemplazo-reglas";

/** Talla que no queda en esta sede: se puede tocar igual — así se ve dónde más hay. Es el hueco punteado del vidrio
 *  (`posv-opcion-hueco`, vidrio/posventa.css), lo mismo que una talla agotada en Vender. */
const CANTIDAD_A_CAMBIAR = reglaDeEntero();
const OPCION_SIN_STOCK = `${OPCION} posv-opcion posv-opcion-hueco`;

function Pregunta({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <legend id={id} className="text-sm font-semibold text-tinta">
      {children}
    </legend>
  );
}

/**
 * Las tallas y los colores de la prenda elegida, con cuántas hay en el piso de cada una. Lo usan la primera prenda que se lleva y cada
 * prenda EXTRA (ADR-0470): el mismo marcado, para que elegir la segunda se sienta igual que la primera.
 */
function ElegirTallaYColor({ r, linea, onCambio }: { r: Reemplazo; linea: LineaVentaReciente; onCambio: (cambio: { talla?: string; color?: string }) => void }) {
  return (
    <>
  {r.tallas.length > 1 && (
    <fieldset className="mt-6">
      <legend className="text-sm font-semibold text-tinta/70">
        Talla{r.esLaMisma && linea.talla ? ` · compró ${linea.talla}` : ""}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {r.tallas.map((t) => {
          const hay = r.hayAqui(t, r.colorEfectivo);
          const subtitulo = r.esLaMisma && t === linea.talla ? "compró esta" : hay ? `${r.stockAqui(t, r.colorEfectivo)} en piso` : r.sinStockTexto(t, r.colorEfectivo);
          return (
            <button
              key={t}
              type="button"
              aria-pressed={t === r.tallaEfectiva}
              aria-label={hay ? `Talla ${t}, ${subtitulo}` : `Talla ${t}, ${r.sinStockTexto(t, r.colorEfectivo)}`}
              className={`min-w-16 ${t === r.tallaEfectiva ? OPCION_ACTIVA : hay ? OPCION_INACTIVA : OPCION_SIN_STOCK}`}
              onClick={() => onCambio({ talla: t })}
            >
              {t}
              <span className="block text-sm font-normal opacity-70 dark:opacity-85">{subtitulo}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  )}

  {r.colores.length > 1 && (
    <fieldset className="mt-5">
      <legend className="text-sm font-semibold text-tinta/70">
        Color{r.esLaMisma && linea.color ? ` · compró ${linea.color}` : ""}
      </legend>
      <div className="mt-2 flex flex-wrap items-center gap-2.5">
        {r.colores.map(([nombre, hex]) => {
          const hay = r.hayAqui(r.tallaEfectiva, nombre);
          const elegido = nombre === r.colorEfectivo;
          const sinStock = r.sinStockTexto(r.tallaEfectiva, nombre);
          return (
            <button
              key={nombre}
              type="button"
              title={hay ? nombre : `${nombre} · ${sinStock}`}
              aria-label={hay ? `Color ${nombre}` : `Color ${nombre}, ${sinStock}`}
              aria-pressed={elegido}
              onClick={() => onCambio({ color: nombre })}
              className={`h-10 w-10 rounded-full border-2 transition-[box-shadow,transform] duration-300 ${
                elegido ? "border-tinta shadow-[0_0_0_2px_var(--color-papel),0_0_0_4px_var(--color-tinta)]" : "border-tinta/15 hover:border-tinta/40"
              } ${hay ? "" : "opacity-40"}`}
              /* beige-fijo: color de prenda sin dato */ style={{ background: hex ?? "var(--color-sand)" }}
            />
          );
        })}
        {r.colorEfectivo && <span className="ml-1 text-sm text-tinta/75">{r.colorEfectivo}</span>}
      </div>
    </fieldset>
  )}
    </>
  );
}

/**
 * Paso 3 del flujo de Cambios: "¿Por qué la cambia? ¿Qué se lleva? ¿Cómo vuelve la que
 * trae?" — controlado: el estado vive en `CambiosFlujo`, que también lo necesita para
 * validar y confirmar.
 */
export function CambioReemplazo({
  linea,
  seleccion: s,
  r,
  opcionesPrenda,
  refMotivo,
  refPrenda,
  refMetodo,
  onCambio,
  frenoCantidad,
  refCantidad,
  salidas,
  campoPrenda,
  onEscanear,
  lectura,
  aceptaQr,
  totales,
  extrasR,
  opcionesOtraPrenda,
  onExtra,
  onAgregarExtra,
  onQuitarExtra,
  arriba,
  ocultarMetodo = false,
  sinReemplazo = null,
}: {
  linea: LineaVentaReciente;
  seleccion: Seleccion;
  r: Reemplazo;
  opcionesPrenda: OpcionCombo<string>[];
  /** Los tres ref, para llevar el foco al campo que falta cuando se aprieta "Continuar". */
  refMotivo: RefObject<HTMLFieldSetElement | null>;
  refPrenda: RefObject<HTMLDivElement | null>;
  refMetodo: RefObject<HTMLButtonElement | null>;
  onCambio: (cambio: Partial<Seleccion>) => void;
  /** Para el botón que sigue: `true` = todavía no, lo escrito en «¿Cuántas cambia?» no valió y hay que leer por qué. */
  frenoCantidad: Ref<() => boolean>;
  refCantidad: RefObject<HTMLInputElement | null>;
  /** Lo que necesitan las salidas cuando la talla no está aquí (`CambioSalidas`). */
  salidas: { sedes: SedeConId[]; ubicacionId: string; sede: string; esLider: boolean; responsable: ControlResponsable };
  /** El input del combo de prenda: lo que la pistola escribe ahí es una lectura, no una búsqueda. */
  campoPrenda: RefObject<HTMLInputElement | null>;
  /** «Escanear»: abre la cámara, solo para quien no tiene pistola (pantalla táctil). La pistola lee sin tocar nada. */
  onEscanear: () => void;
  /** Lo que dijo la última lectura («Leímos …» o «No encontramos …»). */
  lectura: { tono: TonoAvisoLinea; texto: string } | null;
  /** La base ya acepta el QR como medio de la diferencia (`fn_acepta_qr_en_cambios`): sin eso, el combo no lo ofrece. */
  aceptaQr: boolean;
  /** Lo que se lleva en total y lo que cuesta (`totalesDelCambio`): la diferencia que se cobra es esta, no la de una sola prenda. */
  totales: TotalesDelCambio;
  /** Lo derivado de cada prenda EXTRA, en el mismo orden que `seleccion.extras`. */
  extrasR: readonly Reemplazo[];
  /** Qué prendas se ofrecen como otra más (`opcionesDeOtraPrenda`). */
  opcionesOtraPrenda: (elegidoId: string) => OpcionCombo<string>[];
  onExtra: (id: string, cambio: Partial<PrendaExtra>) => void;
  onAgregarExtra: () => void;
  onQuitarExtra: (id: string) => void;
  /** Lo que va encima de todo: en una tanda (ADR-0747), los turnos «Prenda 1 de 2» y, si la persona llegó a una sola prenda de una compra de varias, el aviso que propone cambiarlas todas. */
  arriba?: ReactNode;
  /** En una tanda la diferencia se cobra una sola vez, para todas las prendas: el medio se elige al confirmar, no en cada turno. */
  ocultarMetodo?: boolean;
  /** Una tanda (ADR-0747): esta prenda puede volver SIN llevarse otra por ella, y su valor se resta de la cuenta. `puede`: otra prenda de la tanda sí se
   *  lleva algo (si no, nadie se lleva nada y es una devolución). Sin tanda, `null`. */
  sinReemplazo?: { activo: boolean; puede: boolean; onCambiar: (activo: boolean) => void } | null;
}) {
  const escrita = useCantidadEscrita(CANTIDAD_A_CAMBIAR, frenoCantidad);
  const refProceso = useRef<HTMLDivElement>(null);
  // Cada lectura que sumó una prenda (pistola o cámara) deja a la vista lo que está pasando: si la banda ya se ve no se mueve nada («nearest»);
  // si la persona había bajado a elegir talla o color, vuelve a ella. Quieto, sin deslizarse.
  useEffect(() => {
    if (lectura?.tono !== "exito") return;
    refProceso.current?.scrollIntoView({ block: "nearest", behavior: prefiereQuieto() ? "auto" : "smooth" });
  }, [lectura]);
  const disponible = unidadesDisponibles(linea);
  const idBase = `cambio-${linea.ventaItemId}`;
  const extras = extrasDe(s);
  // Una prenda que vuelve sin reemplazo no elige nada: ni prenda, ni talla, ni color, ni otras prendas. Solo su motivo, cómo vuelve y cuántas.
  const sinNada = sinReemplazo?.activo === true;

  return (
    <div className="space-y-9">
      {arriba}

      <div ref={refPrenda}>
        {/* Con una prenda ya elegida el campo muestra su nombre, no «Escanea o busca…»: el código de barras del campo y esta frase dicen que la
            pistola sigue escuchando y cada lectura suma una prenda. */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
          <label htmlFor={`${idBase}-prenda`} className="text-sm font-semibold text-tinta">
            ¿Qué se lleva?
          </label>
          {!sinNada && <span className="text-sm text-secundario">Escanea para sumar prendas</span>}
        </div>
        {sinReemplazo && (sinReemplazo.puede || sinReemplazo.activo) && (
          <label data-guia="cambios.sin-reemplazo" className="area-dedo mt-3 flex w-fit cursor-pointer items-center gap-2.5 text-sm text-tinta">
            <Casilla marcada={sinReemplazo.activo} onCambio={() => sinReemplazo.onCambiar(!sinReemplazo.activo)} etiqueta="No se lleva otra prenda por esta" />
            No se lleva otra por esta
          </label>
        )}
        {!sinNada && (
          <>
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          {/* `data-campo-prenda`: lo que la pistola escribe en este combo, o en el de cualquier «otra prenda», es una lectura (`usePistola.tambien`). */}
          <div data-campo-prenda className="flex w-full max-w-md items-end gap-2">
            <ComboBuscable
              id={`${idBase}-prenda`}
              campoRef={campoPrenda}
              valor={s.productoId}
              onValor={(productoId) => onCambio({ productoId, talla: null, color: null })}
              opciones={opcionesPrenda}
              etiquetaAccesible="Prenda que se lleva"
              marcador="Escanea o busca la prenda"
              icono="barras"
              className="min-w-0 flex-1"
            />
            {/* El escáner siempre escucha (Felipe 2026-12-15): este botón solo queda donde no hay pistola, para abrir la cámara. */}
            <button type="button" onClick={onEscanear} className="btn-cayla btn-secundario h-10 shrink-0 gap-2 pointer-fine:hidden">
              <ScanLine className="h-4 w-4" aria-hidden />
              Escanear
            </button>
          </div>
          <Link
            href={`/devoluciones?item=${linea.ventaItemId}`}
            className="btn-enlace text-sm"
          >
            ¿Nada de su agrado? Pasar a devolución
          </Link>
        </div>
        {lectura && (
          <Aviso key={lectura.texto} tono={lectura.tono} chico className="mt-3 max-w-md">
            {lectura.texto}
          </Aviso>
        )}
          </>
        )}

        {/* Lo que está pasando, pegado al escáner (Felipe 2026-12-15): lo que trae, lo que se lleva y cuánto queda de diferencia, a la vista
            mientras se escanea y sin tener que bajar. Con cada lectura la vista vuelve aquí si se había ido (`refProceso`). */}
        <div ref={refProceso} data-guia="cambios.proceso" className="mt-6 scroll-mt-24 space-y-4 rounded-tarjeta vd-placa p-4 sm:p-5">
          <ComparacionPrendas
            compacta
            devuelta={{ referencia: linea.referencia, talla: linea.talla, color: linea.color, colorHex: linea.colorHex, fotoUrl: linea.fotoUrl, precio: r.pagadoUnitario, detalle: textoPagoConDescuento(linea) }}
            credito={sinNada}
            vacia={sinNada ? "Nada: su valor resta de la cuenta." : undefined}
            nueva={
              !sinNada && r.varianteNueva && !r.sinStockAqui
                ? {
                    referencia: r.varianteNueva.referencia,
                    talla: r.varianteNueva.talla,
                    color: r.varianteNueva.color,
                    colorHex: r.varianteNueva.colorHex,
                    fotoUrl: r.varianteNueva.fotoUrl,
                    // El precio con que se calcula la diferencia: la misma prenda vale lo que pagó por la devuelta (ADR-0655); otra, su
                    // precio de cambio (`precioParaCambio`).
                    precio: r.precioNueva ?? r.varianteNueva.precio,
                    detalle: r.detalleNueva,
                  }
                : null
            }
            cantidad={s.cantidad}
            diferencia={totales.diferencia}
            otras={totales.salidas.slice(1).map((x) => ({
              referencia: x.variante.referencia,
              talla: x.variante.talla,
              color: x.variante.color,
              colorHex: x.variante.colorHex,
              fotoUrl: x.variante.fotoUrl,
              precio: x.precio,
              cantidad: x.cantidad,
            }))}
          />

          {!ocultarMetodo && r.varianteNueva && !r.sinStockAqui && totales.diferencia !== 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-1">
              <label htmlFor={`${idBase}-metodo`} className="text-sm text-tinta/75">
                {totales.diferencia > 0 ? "¿Cómo paga la diferencia?" : "¿Cómo se le devuelve?"}
              </label>
              {/* El combo del sistema en caja (ADR-0209); `ref` es su botón, al que Cambios lleva el foco si falta la caja. */}
              <Desplegable
                ref={refMetodo}
                id={`${idBase}-metodo`}
                forma="campo"
                className="w-56 max-w-full"
                valor={s.metodo}
                onValor={(metodo) => onCambio({ metodo })}
                opciones={metodosDiferencia(aceptaQr).map((m) => ({ valor: m.valor, texto: m.etiqueta }))}
              />
            </div>
          )}
        </div>

        {!sinNada && <ElegirTallaYColor r={r} linea={linea} onCambio={onCambio} />}

        {!sinNada && r.avisoSinStock && r.varianteNueva && (
          <CambioSalidas
            key={r.varianteNueva.varianteId}
            aviso={r.avisoSinStock}
            referencia={r.varianteNueva.referencia}
            color={r.varianteNueva.color}
            talla={r.varianteNueva.talla}
            varianteId={r.varianteNueva.varianteId}
            otrasSedes={r.varianteNueva.stockOtrasSedes}
            ventaItemId={linea.ventaItemId}
            {...salidas}
          />
        )}

        {!sinNada && r.varianteNueva && !r.sinStockAqui && (
          <div data-guia="cambios.otras-prendas" className="mt-8 space-y-5">
            {extras.map((extra, i) => {
              const er = extrasR[i];
              if (!er) return null;
              const cual = `${i + 2}.ª`;
              return (
                <div key={extra.id} className="space-y-4 rounded-2xl vd-placa p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-tinta/65">Otra prenda · la {cual}</p>
                    <button
                      type="button"
                      onClick={() => onQuitarExtra(extra.id)}
                      aria-label={`Quitar la ${cual} prenda`}
                      title={`Quitar la ${cual} prenda`}
                      className="btn-cayla btn-sutil grid h-8 w-8 place-items-center p-0"
                    >
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                  <div data-campo-prenda className="flex flex-wrap items-end gap-3">
                    <ComboBuscable
                      id={`${idBase}-extra-${extra.id}`}
                      valor={extra.productoId}
                      onValor={(productoId) => onExtra(extra.id, { productoId, talla: null, color: null })}
                      opciones={opcionesOtraPrenda(extra.productoId)}
                      etiquetaAccesible={`Prenda ${cual} que se lleva`}
                      marcador="Escanea o busca la prenda"
                      icono="barras"
                      className="min-w-[11rem] flex-1 sm:max-w-md"
                    />
                    <PasoCantidad
                      menos={{ onClick: () => onExtra(extra.id, { cantidad: Math.max(1, extra.cantidad - 1) }), deshabilitado: extra.cantidad <= 1, etiqueta: `Una menos de la ${cual} prenda` }}
                      mas={{ onClick: () => onExtra(extra.id, { cantidad: Math.min(99, extra.cantidad + 1) }), deshabilitado: extra.cantidad >= 99, etiqueta: `Una más de la ${cual} prenda` }}
                    >
                      {extra.cantidad}
                    </PasoCantidad>
                  </div>
                  <ElegirTallaYColor r={er} linea={linea} onCambio={(cambio) => onExtra(extra.id, cambio)} />
                  {er.avisoSinStock && (
                    <Aviso tono="atencion" chico>
                      {er.avisoSinStock}
                    </Aviso>
                  )}
                </div>
              );
            })}
            {extras.length < MAX_PRENDAS_EXTRA && (
              <button type="button" onClick={onAgregarExtra} className="btn-cayla btn-secundario gap-2">
                <Plus className="h-4 w-4" aria-hidden />
                {extras.length === 0 ? "Se lleva otra prenda más" : "Agregar otra prenda"}
              </button>
            )}
          </div>
        )}
      </div>

      <fieldset ref={refMotivo}>
        <Pregunta>¿Por qué la cambia?</Pregunta>
        <div className="mt-3 flex flex-wrap gap-2">
          {MOTIVOS_CAMBIO.map((m) => (
            <button
              key={m.valor}
              type="button"
              aria-pressed={s.motivo === m.valor}
              className={s.motivo === m.valor ? OPCION_ACTIVA : OPCION_INACTIVA}
              onClick={() => onCambio({ motivo: m.valor })}
            >
              {m.etiqueta}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <Pregunta>¿Cómo vuelve la prenda que trae?</Pregunta>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(
            [
              { valor: "vendible", titulo: "Impecable", detalle: "Vuelve al piso de venta." },
              { valor: "no_vendible", titulo: "Con defecto o uso", detalle: "Va a cuarentena: ahí se decide si se repara, se dona o vuelve al proveedor." },
            ] as const
          ).map((o) => {
            const activa = r.condicion === o.valor;
            return (
              <button
                key={o.valor}
                type="button"
                aria-pressed={activa}
                disabled={r.condicionFija !== null && o.valor !== r.condicionFija}
                onClick={() => onCambio({ condicionElegida: o.valor })}
                // La tarjeta de opción es una gota; la elegida lleva el filo de tinta (`posv-tarjeta-opcion`, vidrio/posventa.css).
                className="posv-tarjeta-opcion rounded-2xl border px-[18px] py-4 text-left text-tinta transition-colors duration-300 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span className="block text-sm font-semibold">{o.titulo}</span>
                <span className="mt-0.5 block text-sm text-tinta/70">{o.detalle}</span>
              </button>
            );
          })}
        </div>
        {r.condicionFija && <p className="mt-2 text-sm text-tinta/70">Una prenda con defecto no puede volver al piso: va a cuarentena sí o sí.</p>}
      </fieldset>

      {disponible > 1 && (
        <div>
          <label htmlFor={`${idBase}-cantidad`} className="text-sm font-semibold text-tinta">
            ¿Cuántas cambia?
          </label>
          <p className="text-sm text-tinta/70">Compró {linea.cantidad}; quedan {disponible} por cambiar.</p>
          <input
            id={`${idBase}-cantidad`}
            ref={refCantidad}
            {...escrita.campo("cantidad", String(s.cantidad), (v) => onCambio({ cantidad: Math.max(1, Math.min(disponible, Number(v) || 1)) }), disponible)}
            className={`caja-campo-input mt-2 w-24 text-sm ${CLASE_MONTO_ILEGIBLE}`}
          />
          {escrita.problema && (
            <Aviso tono="error" chico className="mt-2">
              {escrita.problema}
            </Aviso>
          )}
        </div>
      )}
    </div>
  );
}
