"use client";

import { useEffect, useLayoutEffect, type ReactNode, type RefObject } from "react";
import { Anillo } from "@/components/ui/Anillo";
import { AlertTriangle, Check, Clock } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { Volver } from "@/components/ui/Volver";
import { ImpactoVista, ListaValidaciones } from "@/components/CambioResumen";
import type { ImpactoOperacion, Validacion } from "@/lib/cambios-reglas";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { HiloEnEspera, PalabraEnEspera } from "@/components/ui/campos";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { esperaOcupada, suscribirEspera } from "@/lib/espera-estado";

// Las piezas que Cambios y Devoluciones comparten (2026-09-18): las dos son un flujo
// guiado en la misma página —sin modal, ADR-0044— con "Paso X de N", validaciones en vivo
// y los mismos botones. Vivían dentro de `CambiosFlujo`; se extraen al armar Devoluciones
// para no mantener dos copias que se desalineen.

/** Las opciones de un campo de elección (motivo, talla, estado): elegido = tinta, no rojo —
 *  un paso marca varias a la vez y varios rojos juntos pasan el tope de
 *  `MAX_ROJO_POR_PANTALLA` (design-tokens.ts).
 *  Su cara es vidrio (Felipe 2026-11-02, docs/maquetas/posventa-vidrio-2026-11/): la gota suelta; la elegida, la gota ahumada
 *  (`posv-opcion-puesta`); la que no hay aquí, el hueco punteado (`posv-opcion-hueco`). La pinta vidrio/posventa.css. */
export const OPCION =
  "min-h-11 rounded-campo border px-[17px] py-2 text-detalle font-medium transition-[background-color,border-color,color,transform] duration-(--t-cambio) hover:-translate-y-px disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0";
export const OPCION_INACTIVA = `${OPCION} posv-opcion`;
export const OPCION_ACTIVA = `${OPCION} posv-opcion posv-opcion-puesta`;

/** Enfoca apenas se pueda: con el loader a la vista la página está `inert` y `focus()` no hace nada (lo normal al guardar: la respuesta pasa de 200 ms),
 *  así que espera a que se libere, como `TrasladoEnviado` (ADR-0149). Devuelve con qué dejar de esperar. */
function enfocarAlLiberarse(enfocar: () => void): (() => void) | undefined {
  if (!esperaOcupada()) {
    enfocar();
    return undefined;
  }
  const dejarDeEscuchar = suscribirEspera(() => {
    if (esperaOcupada()) return;
    dejarDeEscuchar();
    enfocar();
  });
  return dejarDeEscuchar;
}

/** El foco va adonde está pasando algo (el aviso de un error, al lado del botón), y lo trae a la vista. */
export function useFocoAlCambiarDePaso(ref: RefObject<HTMLElement | null>, paso: unknown) {
  useEffect(() => enfocarAlLiberarse(() => ref.current?.focus()), [ref, paso]);
}

/** Entrar al flujo, cambiar de paso y salir es cambiar de VISTA, no un bloque que se encogió. Antes de pintar se suelta <PaginaEstable> (ADR-0185) y la vista
 *  arranca en el inicio del flujo, bajo la cabecera fija; el título recibe el foco sin moverla, para quien navega con teclado o lector de pantalla.
 *  No basta con `focus()`: Safari da por visto un título a 0 px, escondido bajo la cabecera (iPhone de 375 × 667, 2026-11-05). Tampoco con un viaje suave: se corta cuando la página se acorta. */
export function useVistaDelPaso(paso: unknown, raiz: RefObject<HTMLElement | null>, titulo: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    soltarPaginaEstable();
    raiz.current?.scrollIntoView({ block: "start", behavior: "instant" });
    return soltarPaginaEstable;
  }, [paso, raiz]);
  useEffect(() => enfocarAlLiberarse(() => titulo.current?.focus({ preventScroll: true })), [titulo, paso]);
}

/** Escape retrocede un paso. Dentro de un campo (input, select, textarea) Escape es del
 *  campo —borrar, cerrar su lista—, no del flujo; y mientras se guarda o en la pantalla
 *  de éxito no hace nada. */
export function useEscapeRetrocede(retroceder: () => void, activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    function alTeclado(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const destino = e.target as HTMLElement | null;
      if (destino && ["INPUT", "SELECT", "TEXTAREA"].includes(destino.tagName)) return;
      retroceder();
    }
    document.addEventListener("keydown", alTeclado);
    return () => document.removeEventListener("keydown", alTeclado);
  }, [retroceder, activo]);
}

/**
 * Lo primero de cada paso: cómo salir, "Paso X de N", la barra de pasos y el título.
 * `actual` va de 1 (la búsqueda, ya hecha al entrar) a `pasos.length`.
 */
export function EncabezadoFlujo({
  volverA,
  onVolver,
  deshabilitado,
  pasos,
  actual,
  onIrAPaso,
  titulo,
  refTitulo,
}: {
  volverA: string;
  onVolver: () => void;
  deshabilitado: boolean;
  pasos: readonly string[];
  actual: number;
  onIrAPaso: (n: number) => void;
  titulo: string;
  refTitulo: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <div data-guia="posventa.flujo-volver" className="flex flex-wrap items-center justify-between gap-3">
        {/* La salida del flujo es la vuelta de siempre (ADR-0358): cierra el estado, por eso va en su forma de botón. */}
        <Volver onClick={onVolver} deshabilitado={deshabilitado} a={volverA} />
        <p className="text-sm text-tinta/70" aria-live="polite">
          Paso {actual} de {pasos.length} · <span className="font-semibold text-tinta">{pasos[actual - 1]}</span>
        </p>
      </div>
      <Pasos pasos={pasos} actual={actual} onIr={onIrAPaso} />
      <h2 ref={refTitulo} tabIndex={-1} className="font-display scroll-mt-12 text-2xl text-tinta outline-none">{/* unificar-fijo: el título del paso, que recibe el foco al avanzar */}
        {titulo}
      </h2>
    </>
  );
}

/** Los pasos son un hilo (Atelier, 2026-09-19): una ranura de nudo a nudo, y encima
 *  el tramo ya cosido, en tinta, que se dibuja al entrar y avanza al cambiar de paso; una
 *  chispa de luz lo recorre de vez en cuando. Los nudos hechos son botones: se puede volver.
 *  Su cara es «A · Hilo de vidrio» (Felipe 2026-11-02, docs/maquetas/posventa-vidrio-2026-11/): la ranura tallada, el nudo hecho
 *  en la gota ahumada y el de ahora en la gota clara con su halo. La pintan `posv-pasos-ranura` y `posv-nudo` (vidrio/posventa.css). */
function Pasos({ pasos, actual, onIr }: { pasos: readonly string[]; actual: number; onIr: (n: number) => void }) {
  const total = pasos.length;
  // Cada nudo está al centro de su columna: el hilo va del primero al último.
  const inicio = 50 / total;
  const largo = 100 - 100 / total;
  const avance = ((actual - 1) / (total - 1)) * largo;
  return (
    <ol data-guia="posventa.pasos" className="relative grid pt-0.5" style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))` }} aria-label="Pasos">
      <span aria-hidden className="posv-pasos-ranura absolute rounded-full" style={{ left: `${inicio}%`, width: `${largo}%` }} />
      <span
        aria-hidden
        className="hilo-dibuja absolute top-[17px] h-0.5 rounded-full bg-tinta transition-[width] duration-(--t-momento) ease-[var(--ease-cayla)]"
        style={{ left: `${inicio}%`, width: `${avance}%` }}
      />
      <span aria-hidden className="pointer-events-none absolute top-3 h-3 transition-[width] duration-(--t-momento)" style={{ left: `${inicio}%`, width: `${avance}%` }}>
        <i className="aguja-hilo absolute top-0 -ml-1.5 h-3 w-3 rounded-full bg-[radial-gradient(circle,var(--color-crema-fija),transparent_70%)]" />
      </span>
      {pasos.map((nombre, i) => {
        const n = i + 1;
        const hecho = n < actual;
        const esActual = n === actual;
        return (
          <li key={nombre} className="relative flex justify-center">
            <button
              type="button"
              disabled={!hecho}
              onClick={() => onIr(n)}
              aria-current={esActual ? "step" : undefined}
              title={hecho ? `Volver a «${nombre}»` : undefined}
              className="group flex flex-col items-center gap-2.5 rounded-md disabled:cursor-default"
            >
              <span
                style={hecho ? { animationDelay: `${i * 260 + 500}ms` } : undefined}
                // El vidrio del nudo (fondo, filo, halo) lo pone `posv-nudo` según `data-estado` (vidrio/posventa.css); aquí, la letra.
                data-estado={hecho ? "hecho" : esActual ? "actual" : "pendiente"}
                className={`posv-nudo flex h-[34px] w-[34px] items-center justify-center rounded-full border text-sm font-semibold ${
                  hecho ? "anim-pop text-crema" : esActual ? "text-tinta" : "text-tinta/65"
                }`}
              >
                {hecho ? <Check className="h-4 w-4" aria-hidden /> : n}
              </span>
              <span className={`text-sm ${esActual ? "font-semibold text-tinta" : `hidden sm:inline ${hecho ? "text-tinta/80 group-hover:underline" : "text-tinta/65"}`}`}>
                {nombre}
              </span>
              <span className="sr-only">{hecho ? `${nombre}, hecho` : esActual ? `${nombre}, paso actual` : `${nombre}, pendiente`}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** "Lo que el sistema revisa": las validaciones en vivo, pegadas al costado en escritorio.
 *  Arriba, un anillo con cuántas van cumplidas (un aviso —como el plazo vencido en una
 *  devolución— no frena, así que cuenta como revisado) y el plazo de la compra, verde o
 *  rojo. Con `impacto`, debajo una segunda tarjeta con lo que va a pasar en el inventario
 *  y en la caja: se ve mientras se elige, no solo al final. */
export function PanelValidaciones({ validaciones, impacto, guia }: { validaciones: readonly Validacion[]; impacto?: ImpactoOperacion | null; /** Ancla de la guía (ADR-0389). */ guia?: string }) {
  const total = validaciones.length;
  const cumplidas = validaciones.filter((v) => v.estado === "ok" || v.estado === "aviso").length;
  const plazo = validaciones.find((v) => v.clave === "plazo");
  return (
    <aside data-guia={guia} className="grid gap-4 self-start lg:sticky lg:top-24">
      {/* Las dos tarjetas son la placa Serena (`posv-placa`, vidrio/posventa.css). */}
      <div className="posv-placa p-6">
        <div className="mb-5 flex items-center gap-4">
          {/* El anillo del sistema (ronda 13): en tinta mientras faltan revisiones y verde cuando están todas. */}
          <Anillo pct={total ? (cumplidas / total) * 100 : 0} tamano="mediano" etiqueta={`${cumplidas} de ${total} revisiones cumplidas`}>
            <span className="font-display text-xl font-normal">
              {cumplidas}/{total}
            </span>
          </Anillo>
          <div className="min-w-0 space-y-1.5">
            <TituloSeccion nivel={3}>Lo que revisa el sistema</TituloSeccion>
            {plazo &&
              (plazo.tono === "rojo" ? (
                <Chip tono="rojo" versalitas={false}>
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                  Fuera del plazo
                </Chip>
              ) : (
                <Chip tono="verde" versalitas={false}>
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  Dentro del plazo
                </Chip>
              ))}
          </div>
        </div>
        <ListaValidaciones validaciones={validaciones} />
      </div>
      {impacto && (
        <div className="posv-placa p-6">
          <TituloSeccion nivel={3} className="mb-4">Impacto</TituloSeccion>
          <ImpactoVista impacto={impacto} compacto />
        </div>
      )}
    </aside>
  );
}

/** Un dato con su título arriba — para los resúmenes de confirmación y de éxito. */
export function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-tinta/70">{titulo}</dt>
      <dd className="mt-0.5 text-tinta">{children}</dd>
    </div>
  );
}

/** Los botones del paso, y debajo —pegado a ellos— el motivo por el que no se puede seguir. */
export function PieDelPaso({ aviso, children, guia }: { aviso: string | null; children: ReactNode; /** Ancla de la guía (ADR-0389). */ guia?: string }) {
  return (
    <div data-guia={guia} className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">{children}</div>
      {aviso && (
        <p className="anim-revelar flex items-start justify-end gap-1.5 text-sm text-ambar-profundo" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {aviso}
        </p>
      )}
    </div>
  );
}

// Los botones son los de «Cobrar» de Vender (PuntoDeVentaTicket): la etiqueta en mayúsculas chicas
// con aire entre las letras (`label-cayla`) y, si hay un monto, a la derecha y en la serif de la
// casa — la etiqueta dice qué se hace; el monto, cuánto. Sin monto, la etiqueta va centrada.
// Su cara es vidrio en píldora (Felipe 2026-11-02, docs/maquetas/posventa-vidrio-2026-11/): el principal, el ahumado de
// `btn-primario` (vidrio/campos-y-botones.css), también en el paso que mueve stock o plata de verdad (Felipe 2026-11-05: antes, un botón rojo).
// Mientras espera (ADR-0358, ronda 12): la etiqueta pasa a `textoCargando` sin cambiar el ancho, corre el hilo y el botón se apaga, como en
// todo botón que guarda (`Boton`); el monto se queda a la vista.
type Espera = { cargando?: boolean; textoCargando?: string };
function ContenidoBoton({ children, monto, cargando, textoCargando }: { children: ReactNode; monto?: string } & Espera) {
  const etiqueta = <span className="label-cayla flex items-center gap-2 text-xs">{children}</span>;
  return (
    <>
      {cargando !== undefined ? (
        <PalabraEnEspera cargando={cargando} texto={textoCargando}>
          {etiqueta}
        </PalabraEnEspera>
      ) : (
        etiqueta
      )}
      {monto && <strong className="font-display text-lg">{monto}</strong>}
      {cargando && <HiloEnEspera claro />}
    </>
  );
}

export function BotonPrincipal({ onClick, children, disabled = false, monto, guia, cargando, textoCargando }: { onClick: () => void; children: ReactNode; disabled?: boolean; monto?: string; /** Ancla de la guía (ADR-0389). */ guia?: string } & Espera) {
  return (
    <button
      type="button"
      data-guia={guia}
      onClick={onClick}
      disabled={disabled || cargando}
      aria-busy={cargando || undefined}
      className={`btn-primario mov-boton relative flex h-12 items-center gap-8 rounded-full border px-6 text-crema disabled:opacity-60 ${monto ? "justify-between" : "justify-center"}`}
    >
      <ContenidoBoton monto={monto} cargando={cargando} textoCargando={textoCargando}>
        {children}
      </ContenidoBoton>
    </button>
  );
}

export function BotonSecundario({ onClick, children, disabled = false }: { onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      // El secundario del sistema (ADR-0358, ronda 11: «Cancelar» y sus vecinos hablan en letra normal), con el alto de 48 px del flujo.
      className="btn-cayla btn-secundario h-12 gap-2 px-5"
    >
      {children}
    </button>
  );
}

