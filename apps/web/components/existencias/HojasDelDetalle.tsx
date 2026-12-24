"use client";

import { useRef, useState, type ComponentType, type ReactNode, type RefObject } from "react";
import { Archive, ArrowLeftRight, Bandage, Check, ChevronRight, Layers, PencilLine } from "lucide-react";
import { Boton } from "@/components/ui/campos";
import { IconoPercha } from "@/components/ui/IconoPercha";
import { Modal } from "@/components/ui/Modal";
import { lecturaDeCelda, lecturaDeFila, sumaDicha, type CapaDeStock, type CeldaDeMatriz, type MatrizDelModelo, type TablaDeTallas } from "@/lib/existencias-detalle-celular";
import type { AccionTalla, ClaveAccionTalla } from "@/lib/existencias-panel-talla";

/* ====================================================================
   Las tres hojas que abre el detalle de la prenda en el celular (2026-12-23): «Todas las tallas», «Otras sedes» y «Acciones de stock».
   Suben sobre el detalle y, al cerrarlas, el detalle sigue donde estaba. No guardan nada: miran o eligen.
   ==================================================================== */

/** Cómo se pinta un color del modelo en «Todas las tallas». */
export type ColorDeMatriz = { clave: string; nombre: string; fondo: string | undefined };

/** Las tres miradas de «Todas las tallas»: cada casilla es su cifra, su filtro y la leyenda del ícono que llevan las celdas. */
const MIRADAS = [
  { capa: null, rotulo: "Todo", Ico: Layers, tono: "text-tinta" },
  { capa: "piso", rotulo: "Piso", Ico: IconoPercha, tono: "text-verde" },
  { capa: "almacen", rotulo: "Almacén", Ico: Archive, tono: "text-pizarra" },
] as const;

/** «Ver todas»: la matriz color × talla de «Todas» (ADR-0391), doblada para el celular. Cada color es un bloque con el ancho entero para sus
 *  tallas, así los números van en grande sin correr la hoja de lado; arriba, tres casillas dejan ver todo, solo el piso o solo el almacén.
 *  Tocar una celda lleva a esa talla. */
export function HojaTodasLasTallas({
  prenda,
  sedeCorta,
  matriz,
  colores,
  separa,
  capa,
  onCapa,
  elegida,
  onElegir,
  colgarVarias,
  onColgarVarias,
  raiz,
  onCerrar,
}: {
  prenda: string;
  sedeCorta: string;
  matriz: MatrizDelModelo;
  /** Cada color de la matriz, en su mismo orden. */
  colores: readonly ColorDeMatriz[];
  separa: boolean;
  capa: CapaDeStock;
  onCapa: (capa: CapaDeStock) => void;
  /** La talla de la que se viene (su `varianteId`). */
  elegida: string;
  onElegir: (varianteId: string) => void;
  /** Cuánto pide el modelo colgar varias tallas de una vez. `null`: aquí no se puede. */
  colgarVarias: { urge: boolean } | null;
  onColgarVarias: () => void;
  raiz: RefObject<HTMLElement | null>;
  onCerrar: () => void;
}) {
  const vuelta = useVuelta(raiz);
  const grupo = useRef<HTMLDivElement>(null);
  // Con más de seis tallas, dos filas parejas (cada celda lleva su talla escrita): los números no bajan de tamaño ni la hoja corre de lado.
  const n = matriz.tallas.length > 6 ? Math.ceil(matriz.tallas.length / 2) : matriz.tallas.length;
  const columnas = { gridTemplateColumns: `repeat(auto-fill, minmax(max(2.875rem, calc((100% - ${(n - 1) * 0.375}rem) / ${n})), 1fr))` };
  return (
    <Modal titulo="Todas las tallas" subtitulo={`${prenda} en ${sedeCorta}`} conCerrar focoEnLaHoja alCerrarEnfocar={vuelta.ref} onClose={onCerrar}>
      {(cerrar) => (
        <>
          <div className="grid gap-3">
            {separa && (
              <div
                ref={grupo}
                role="radiogroup"
                aria-label="Qué se mira"
                className="grid grid-cols-3 gap-2"
                onKeyDown={(e) => {
                  const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? 2 : 0;
                  if (!paso) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const destino = (MIRADAS.findIndex((m) => m.capa === capa) + paso) % MIRADAS.length;
                  onCapa(MIRADAS[destino].capa);
                  grupo.current?.querySelectorAll<HTMLElement>('[role="radio"]')[destino]?.focus();
                }}
              >
                {MIRADAS.map(({ capa: cual, rotulo, Ico, tono }) => {
                  const puesta = cual === capa;
                  return (
                    <button
                      key={rotulo}
                      type="button"
                      role="radio"
                      aria-checked={puesta}
                      tabIndex={puesta ? 0 : -1}
                      onClick={() => onCapa(cual)}
                      className={`grid min-h-16 content-center gap-1.5 rounded-campo border px-2.5 py-2 text-left ${puesta ? "ficha-talla-puesta" : "border-borde-control vd-gota text-tinta"}`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Ico aria-hidden className={`h-4 w-4 shrink-0 ${puesta ? "" : tono}`} />
                        <b className="font-display text-[30px] font-medium leading-none lining-nums tabular-nums">{cual === "piso" ? matriz.piso : cual === "almacen" ? matriz.almacen : matriz.piso + matriz.almacen}</b>
                      </span>
                      <span className="whitespace-nowrap text-detalle font-medium leading-none">{rotulo}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {matriz.colores.map((c, i) => (
              <section key={c.clave} aria-label={colores[i].nombre} className="rounded-tarjeta vd-placa p-3">
                <CabezaDeBloque nombre={colores[i].nombre} suma={sumaDicha(c, capa, separa)}>
                  <i aria-hidden data-color-dato className="h-4 w-4 shrink-0 rounded-full border border-borde-control" style={{ background: colores[i].fondo ?? "var(--color-papel)" }} />
                </CabezaDeBloque>
                <div style={columnas} className="mt-2.5 grid gap-1.5">
                  {c.celdas.map((celda, j) =>
                    celda ? (
                      <Celda
                        key={celda.varianteId}
                        celda={celda}
                        capa={capa}
                        separa={separa}
                        tallas={n}
                        puesta={celda.varianteId === elegida}
                        lectura={lecturaDeCelda(colores[i].nombre, celda, capa, separa)}
                        onClick={() => {
                          onElegir(celda.varianteId);
                          cerrar();
                        }}
                      />
                    ) : (
                      // Este color no viene en esa talla: el lugar se guarda para que las columnas sigan alineadas.
                      <div key={matriz.tallas[j]} aria-hidden className="grid content-start justify-items-center gap-1 text-tenue">
                        <span className="text-detalle font-semibold leading-6">{matriz.tallas[j]}</span>
                        <span className={`grid place-items-center ${separa ? "h-24" : "h-14"}`}>—</span>
                      </div>
                    )
                  )}
                </div>
              </section>
            ))}

            {/* Con un solo color, la suma por talla repetiría sus mismas cifras. */}
            {matriz.colores.length > 1 && (
              <section aria-label="Todos los colores" className="rounded-tarjeta vd-hundido p-3">
                <CabezaDeBloque nombre="Todos los colores" suma={sumaDicha(matriz, capa, separa)} />
                <ul style={columnas} className="mt-2.5 grid gap-1.5">
                  {matriz.porTalla.map((t) => (
                    <li key={t.talla} className="grid justify-items-center gap-1">
                      <span className="text-detalle font-semibold leading-6 text-secundario">{t.talla}</span>
                      <b className="text-xl font-semibold leading-none tabular-nums text-tinta">{capa === "piso" ? t.piso : capa === "almacen" ? t.almacen : t.piso + t.almacen}</b>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          {colgarVarias && (
            <div className="pie-hoja-fijo mt-4 pt-2">
              <Boton
                peso={colgarVarias.urge ? "primario" : "fantasma"}
                className="w-full"
                onClick={() => {
                  vuelta.alPanel();
                  onColgarVarias();
                  cerrar();
                }}
              >
                <span className="inline-flex items-center gap-2">
                  <IconoPercha aria-hidden className="h-4 w-4" />
                  Colgar varias
                </span>
              </Boton>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

/** El título de un bloque: el color y, a la derecha, cuánto suma en lo que se está mirando. */
function CabezaDeBloque({ nombre, suma, children }: { nombre: string; suma: string; children?: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-tinta">
      {children}
      <span className="min-w-0 flex-1 truncate" title={nombre}>
        {nombre}
      </span>
      <span className="whitespace-nowrap text-detalle font-medium tabular-nums text-secundario">{suma}</span>
    </p>
  );
}

/** Una talla de un color: su nombre arriba y sus dos mitades, el piso y el almacén, con el ícono de su casilla. Con una capa puesta, solo esa
 *  mitad y el número más grande; el alto es el mismo, así cambiar de mirada no mueve nada. La que falta colgar lo dice con su palabra: el
 *  ámbar solo se confundía con una prenda beige. Su fondo es opaco: translúcido sobre la gota, en oscuro el texto daba 2,9:1. `tallas`: cuántas van en la fila; con más de 3 la celda es angosta y con más de 4, mínima. */
function Celda({ celda, capa, separa, tallas, puesta, lectura, onClick }: { celda: CeldaDeMatriz; capa: CapaDeStock; separa: boolean; tallas: number; puesta: boolean; lectura: string; onClick: () => void }) {
  const falta = celda.estado === "falta";
  const agotada = celda.estado === "agotada";
  const sola = !separa || capa !== null;
  const estrecha = tallas > 3;
  const justa = tallas > 4;
  const numero = sola ? "text-2xl" : justa ? "text-lg" : "text-xl";
  const icono = justa ? "h-3.5 w-3.5" : "h-4 w-4";
  const separacion = justa ? "gap-0.5" : "gap-1.5";
  return (
    <button type="button" aria-current={puesta || undefined} aria-label={lectura} onClick={onClick} className="grid content-start justify-items-center gap-1 text-center">
      <span className={`min-w-6 rounded-full px-1.5 text-detalle font-semibold leading-6 ${puesta ? "bg-tinta text-crema" : "text-secundario"}`}>{celda.talla}</span>
      <span className={`flex w-full flex-col ${separa ? "h-24" : "h-14"} overflow-hidden rounded-md border font-semibold leading-none tabular-nums ${agotada ? "border-rojo/45 bg-rojo/[0.08] text-rojo-profundo" : "vd-gota"} ${puesta ? "border-tinta ring-1 ring-tinta" : agotada ? "" : "border-borde-control"}`}>
        {agotada ? (
          <span className="grid flex-1 content-center justify-items-center gap-1">
            <b className={`font-semibold ${numero}`}>0</b>
            <small className="text-xs font-medium">acabó</small>
          </span>
        ) : (
          <>
            {(!separa || capa !== "almacen") && (
              <span className={`grid flex-1 content-center justify-items-center gap-0.5 ${falta ? "bg-[color-mix(in_srgb,var(--color-ambar)_18%,var(--color-papel))] text-ambar-profundo" : celda.piso === 0 ? "text-tenue" : "text-tinta"}`}>
                <span className={`flex items-center ${separacion} ${numero}`}>
                  {separa && <IconoPercha aria-hidden className={`${icono} shrink-0 ${falta || celda.piso === 0 ? "" : "text-verde"}`} />}
                  {celda.piso}
                </span>
                {falta && <small className="text-xs font-semibold leading-none">falta</small>}
              </span>
            )}
            {separa && capa !== "piso" && (
              <span className={`flex flex-1 items-center justify-center ${separacion} ${numero} ${capa === null ? "border-t border-sand" : ""} ${celda.almacen === 0 ? "text-tenue" : "text-tinta"}`}>
                <Archive aria-hidden className={`${icono} shrink-0 ${celda.almacen === 0 ? "" : "text-pizarra"}`} />
                {celda.almacen}
              </span>
            )}
          </>
        )}
      </span>
      {/* La dañada de esta talla, debajo y aparte: no cuenta en piso ni en almacén (ADR-0640), y sobre la celda tapaba el nombre de la talla. */}
      {celda.danado > 0 && (
        <span className="inline-flex items-center gap-1 text-xs font-semibold leading-5 text-rojo-profundo">
          <Bandage aria-hidden className="h-3.5 w-3.5" />
          {celda.danado}
          {!estrecha && ` ${celda.danado === 1 ? "dañada" : "dañadas"}`}
        </span>
      )}
    </button>
  );
}

/** Cuánto tiene cada sede, talla por talla: una fila por talla y una columna por sede. No se toca: aquí no hay otra talla que abrir. */
function TablaPorSede({ tabla, elegida }: { tabla: TablaDeTallas; elegida: string }) {
  const conTotal = tabla.columnas.length > 1;
  const columnas = { gridTemplateColumns: `minmax(3rem, 1fr) repeat(${tabla.columnas.length + (conTotal ? 1 : 0)}, minmax(0, 1fr))` };
  const base = "grid items-center gap-x-2 px-4 tabular-nums";
  return (
    <div className="overflow-hidden rounded-tarjeta vd-placa">
      <div aria-hidden style={columnas} className={`${base} border-b border-sand py-2.5 text-detalle font-medium text-secundario`}>
        <span>Talla</span>
        {tabla.columnas.map((c) => (
          <span key={c.rotulo} className="truncate text-right" title={c.rotulo}>
            {c.rotulo}
          </span>
        ))}
        {conTotal && <span className="text-right">Total</span>}
      </div>
      <ul className="divide-y divide-sand">
        {tabla.filas.map((f) => (
          <li key={f.varianteId} style={columnas} className={`${base} min-h-13 ${f.varianteId === elegida ? "vd-marca" : ""}`}>
            <span className="sr-only">{lecturaDeFila(tabla, f)}</span>
            <span aria-hidden className="contents">
              <b className="truncate text-sm font-semibold text-tinta">{f.talla}</b>
              {f.valores.map((v, i) => (
                <span key={tabla.columnas[i].rotulo} className={`text-right text-lg ${v === 0 ? "text-tenue" : "font-semibold text-tinta"}`}>
                  {v}
                </span>
              ))}
              {conTotal && <b className="text-right text-lg font-semibold text-tinta">{f.total}</b>}
            </span>
          </li>
        ))}
      </ul>
      {tabla.filas.length > 1 && (
        <div style={columnas} className={`${base} min-h-13 border-t border-borde-control text-lg font-semibold text-tinta`}>
          <span className="text-sm">Total</span>
          {tabla.totales.map((n, i) => (
            <span key={tabla.columnas[i].rotulo} className="text-right">
              {n}
            </span>
          ))}
          {conTotal && <span className="text-right">{tabla.total}</span>}
        </div>
      )}
    </div>
  );
}

/** «Otras sedes»: cuánto tiene cada una, talla por talla. Si se le puede pedir a una, el botón va aquí, donde se decide. */
export function HojaOtrasSedes({ prenda, tabla, elegida, onPedir, raiz, onCerrar }: { prenda: string; tabla: TablaDeTallas; elegida: string; onPedir?: () => void; raiz: RefObject<HTMLElement | null>; onCerrar: () => void }) {
  const vuelta = useVuelta(raiz);
  return (
    <Modal titulo="Otras sedes" subtitulo={prenda} conCerrar focoEnLaHoja alCerrarEnfocar={vuelta.ref} onClose={onCerrar}>
      {(cerrar) => (
        <div className="grid gap-4">
          <TablaPorSede tabla={tabla} elegida={elegida} />
          {onPedir && (
            <Boton
              peso="primario"
              className="w-full"
              onClick={() => {
                vuelta.alPanel();
                onPedir();
                cerrar();
              }}
            >
              <span className="inline-flex items-center gap-2">
                <ArrowLeftRight aria-hidden className="h-4 w-4" />
                Pedir a otra sede
              </span>
            </Boton>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Todo lo que hoy se puede hacer con esta talla, con su nombre y lo que hay: primero lo que el sistema sugiere. Lo que no se puede no se lista. */
export function HojaAcciones({
  prenda,
  acciones,
  iconos,
  notaDeColgar,
  onAccion,
  onAjustar,
  arreglable,
  onArreglar,
  raiz,
  onCerrar,
}: {
  prenda: string;
  acciones: readonly AccionTalla[];
  iconos: Record<ClaveAccionTalla, ComponentType<{ className?: string; "aria-hidden"?: boolean }>>;
  /** Con el piso en pausa, lo que hay que mirar antes de colgar: va en ámbar en su fila. */
  notaDeColgar: string | null;
  onAccion: (clave: ClaveAccionTalla) => void;
  onAjustar?: () => void;
  /** Cuántas dañadas de esta talla pueden volver a la venta. 0: no se ofrece. */
  arreglable: number;
  onArreglar: () => void;
  raiz: RefObject<HTMLElement | null>;
  onCerrar: () => void;
}) {
  const vuelta = useVuelta(raiz);
  return (
    <Modal titulo="Acciones de stock" subtitulo={prenda} focoEnLaHoja alCerrarEnfocar={vuelta.ref} onClose={onCerrar}>
      {(cerrar) => {
        const yCerrar = (hacer: () => void) => () => {
          vuelta.alPanel();
          hacer();
          cerrar();
        };
        return (
          <>
            <ul className="divide-y divide-sand overflow-hidden rounded-tarjeta vd-placa">
              {/* ADR-0640: con una dañada de esta talla, lo primero es devolverla a la venta. Abre su lista: no cierra la hoja a mano. */}
              {arreglable > 0 && <Opcion Ico={Check} titulo="Volvió arreglada" nota={arreglable === 1 ? "1 dañada de esta talla" : `${arreglable} dañadas de esta talla`} onClick={onArreglar} />}
              {acciones.map((a) => {
                const pausa = a.clave === "colgar" ? notaDeColgar : null;
                return (
                  <Opcion
                    key={a.clave}
                    Ico={iconos[a.clave]}
                    titulo={a.texto}
                    nota={pausa ?? a.sub}
                    aviso={pausa !== null}
                    // Apartar sale a Vender: la hoja se queda hasta que la pantalla cambie (cerrarla a la vez movería el historial dos veces).
                    onClick={a.clave === "apartar" ? () => onAccion(a.clave) : yCerrar(() => onAccion(a.clave))}
                  />
                );
              })}
              {onAjustar && <Opcion Ico={PencilLine} titulo="Ajustar stock" nota="Si lo que contaste no coincide" onClick={yCerrar(onAjustar)} />}
            </ul>
            <div className="pie-hoja-fijo mt-4 pt-2">
              <Boton peso="fantasma" onClick={cerrar} className="w-full">
                Cancelar
              </Boton>
            </div>
          </>
        );
      }}
    </Modal>
  );
}

function Opcion({ Ico, titulo, nota, aviso = false, onClick }: { Ico: ComponentType<{ className?: string; "aria-hidden"?: boolean }>; titulo: string; nota: string; aviso?: boolean; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="vd-pasa flex min-h-16 w-full items-center gap-3 px-3.5 py-2.5 text-left">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md vd-lente text-tinta">
          <Ico aria-hidden className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block text-sm font-semibold leading-snug text-tinta">{titulo}</b>
          <small className={`block text-detalle leading-snug ${aviso ? "text-ambar-profundo" : "text-secundario"}`}>{nota}</small>
        </span>
        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-secundario" />
      </button>
    </li>
  );
}

/** A dónde va el foco al cerrar la hoja: a quien la abrió (lo de siempre) o, si se eligió una acción, al panel: el botón que la abrió ya no
 *  está, porque el detalle pasó a ser esa acción. */
function useVuelta(raiz: RefObject<HTMLElement | null>) {
  const [abridor] = useState(() => (typeof document !== "undefined" && document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : raiz.current));
  const destino = useRef<HTMLElement | null>(abridor);
  return { ref: destino, alPanel: () => void (destino.current = raiz.current) };
}
