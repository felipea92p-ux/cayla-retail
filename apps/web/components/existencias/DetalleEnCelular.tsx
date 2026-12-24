"use client";

import { useLayoutEffect, useRef, type ComponentType, type ReactNode } from "react";
import { Archive, Bandage, Barcode, ChevronRight, ChevronUp, LayoutGrid, MapPin, PackageOpen, ShoppingBag, Truck } from "lucide-react";
import { avisar } from "@/components/ui/Avisos";
import { Aviso } from "@/components/ui/Aviso";
import { BotonCopiar } from "@/components/ui/BotonCopiar";
import { Boton } from "@/components/ui/campos";
import { Chip } from "@/components/ui/Chip";
import { CifraQueCuenta } from "@/components/ui/CifraQueCuenta";
import { IconoPercha } from "@/components/ui/IconoPercha";
import { insigniaDisponibles, quienLaTiene } from "@/lib/existencias-detalle-celular";
import type { AccionTalla, TonoInsignia } from "@/lib/existencias-panel-talla";
import { celdaTarjeta, type EstadoColumna } from "@/lib/existencias-tarjeta-compacta";
import type { FilaExistencias } from "@/lib/inventario-v2";

type Icono = ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;

/** Una talla para elegir, ya resuelta por el panel (las mismas marcas y la misma lectura que en la computadora). */
export type TallaParaElegir = { fila: FilaExistencias; elegida: boolean; clase: string; lectura: string; marca: { Simbolo: Icono; tono: string } | null };

/** El aviso del estado dice lo mismo que la insignia de la computadora: ámbar lo que se hace aquí, pizarra lo que informa. */
const TONO_DEL_AVISO = { rojo: "atencion", ambar: "atencion", pizarra: "info" } as const;

/** La tecla de una talla: una gota que se toca, con el borde de lo que se toca; en ámbar si falta colgarla y en rojo si se acabó. Con la regla
 *  de la tarjeta de la que se viene (`celdaTarjeta`: manda lo físico, ADR-0589 act. c), que es también la de «Todas las tallas». */
const TECLA_DE_TALLA: Record<EstadoColumna, string> = {
  normal: "border-borde-control vd-gota text-tinta",
  falta: "border-ambar/60 bg-ambar/[0.14] text-ambar-profundo",
  agotada: "border-rojo/45 bg-rojo/[0.08] text-rojo-profundo",
};

/* ====================================================================
   El detalle de una prenda en el celular (2026-12-23, tres imágenes de referencia del equipo)

   Dos tarjetas de vidrio claro sobre el Lienzo, en el orden de las preguntas, y un botón al pie:
     1. ¿Cuál? — la foto, el nombre, el precio, el color, la talla y su código. Es lo que se elige.
     2. ¿Cuánto hay y dónde? — hundidas y en grande, las dos que se venden (piso y almacén: cada una abre «Todas las tallas» en lo suyo; el
        Taller tiene una sola);
        debajo las que no se venden, las otras sedes y, si pasa algo, el aviso con su botón.
     3. ¿Qué hago? — UN botón, siempre a la vista al pie, que abre las acciones con su nombre.

   Nada de lo de arriba cambia de lugar al pasar de una talla o un color a otro (Felipe 2026-12-23): lo que solo a veces aparece (de quién es,
   el aviso, lo recién hecho) va al final de la segunda tarjeta, lo que cambia de largo (el color, la categoría) ocupa siempre una línea, y la
   ficha no se acorta (`useAltoQueNoBaja`).
   No decide nada: los números, los estados y las acciones son los de `PanelTalla` (`lib/existencias-panel-talla.ts`).
   ==================================================================== */
export function DetalleEnCelular({
  foto,
  nombre,
  queEs,
  ayuda,
  precio,
  precioDeSede,
  fila,
  sedeCorta,
  separa,
  color,
  puntosDeColor,
  tallas,
  onTalla,
  onVerTallas,
  codigo,
  antes,
  hecho,
  insignia,
  frase,
  sugerida,
  onSugerida,
  ritmo,
  verApartadas,
  verDanadas,
  duenos,
  onOtrasSedes,
  hayAcciones,
  onAcciones,
}: {
  foto: ReactNode;
  nombre: string;
  /** La categoría y la marca, en una línea. */
  queEs: string;
  /** El «?» con la descripción de la prenda. */
  ayuda: ReactNode;
  precio: string | null;
  /** ¿Esta tienda la vende a un precio distinto del de las demás? */
  precioDeSede: boolean;
  fila: FilaExistencias;
  sedeCorta: string;
  /** ¿La sede separa piso y almacén? El Taller no: su cifra es una sola. */
  separa: boolean;
  color: string | null;
  puntosDeColor: ReactNode;
  tallas: readonly TallaParaElegir[];
  onTalla: (t: FilaExistencias) => void;
  /** «Todas las tallas», entera o solo lo del piso o del almacén. `undefined` si el modelo tiene una sola talla y un solo color. */
  onVerTallas?: (capa: "piso" | "almacen" | null) => void;
  codigo: string | null;
  /** Las cifras de antes de ajustar el stock: cuentan desde ellas hasta las nuevas. */
  antes: { piso: number; almacen: number; disponible: number } | null;
  hecho: string | null;
  insignia: { tono: TonoInsignia; texto: string };
  frase: string | null;
  sugerida: AccionTalla | null;
  onSugerida: () => void;
  /** «Cómo se vende», detrás de su «?». */
  ritmo: ReactNode;
  verApartadas?: () => void;
  verDanadas?: () => void;
  duenos: ReactNode;
  /** Abre lo de cada sede por talla. `undefined` si ninguna otra sede tiene este color. */
  onOtrasSedes?: () => void;
  hayAcciones: boolean;
  onAcciones: () => void;
}) {
  const piso = Math.max(0, fila.pisoDisponible ?? 0);
  const almacen = Math.max(0, fila.almacenDisponible ?? 0);
  const disponibles = insigniaDisponibles(piso + almacen);
  const danado = fila.danado ?? 0;
  const una = tallas.length === 1;
  const caja = useAltoQueNoBaja();
  return (
    <div ref={caja} className="grid grid-cols-1 content-start gap-3">
      <section aria-label="La prenda" className="ficha-bloque">
        <div className="flex gap-3">
          <div className="w-[6.5rem] shrink-0">{foto}</div>
          <div className="flex min-w-0 flex-1 flex-col">
            {/* El lector ya oyó el nombre: es el título de la pantalla. */}
            <p aria-hidden className="line-clamp-3 font-display text-2xl leading-[1.1] text-tinta">
              {nombre}
            </p>
            <p className="mt-1 flex min-w-0 items-center gap-0.5 text-detalle leading-snug text-secundario">
              <span className="truncate" title={queEs}>
                {queEs}
              </span>
              {ayuda}
            </p>
            {precio && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <b className="text-lg font-semibold leading-none tabular-nums text-tinta">{precio}</b>
                {precioDeSede && (
                  <Chip tono="ambar" versalitas={false}>
                    precio de esta tienda
                  </Chip>
                )}
              </p>
            )}
            <div className="mt-auto grid gap-1.5 pt-2">
              {color && <span className="-my-0.5 truncate text-detalle leading-5 text-secundario">{color}</span>}
              {puntosDeColor}
            </div>
          </div>
        </div>

        <div className="mt-3 border-t border-sand pt-2">
          <div className="flex min-h-9 items-center justify-between gap-3">
            <span className="text-sm font-semibold text-tinta">{una ? `Talla ${tallas[0].fila.talla ?? "Única"}` : "Talla"}</span>
            {onVerTallas && (
              <button type="button" aria-haspopup="dialog" data-guia="existencias.ficha-ver-tallas" onClick={() => onVerTallas(null)} className="btn-cayla btn-sutil btn-chico -my-1 -mr-3 inline-flex border-transparent! items-center gap-1.5">
                <LayoutGrid aria-hidden className="h-4 w-4" />
                Ver todas
                <ChevronRight aria-hidden className="h-4 w-4" />
              </button>
            )}
          </div>
          {!una && (
            <div role="group" aria-label="Talla" data-guia="existencias.cajon-tallas" className="mt-1 grid auto-cols-fr grid-cols-[repeat(auto-fit,minmax(3rem,1fr))] gap-2">
              {tallas.map(({ fila: t, elegida, lectura, marca }) => (
                <button
                  key={t.varianteId}
                  type="button"
                  aria-pressed={elegida}
                  aria-label={lectura}
                  onClick={() => onTalla(t)}
                  className={`relative grid min-h-12 place-items-center rounded-md border px-1 text-lg font-semibold ${elegida ? "ficha-talla-puesta" : TECLA_DE_TALLA[celdaTarjeta(t, separa).estado]}`}
                >
                  {t.talla ?? "Única"}
                  {marca && (
                    <span aria-hidden className={`absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-papel shadow-[0_0_0_1.5px_currentColor] ${marca.tono}`}>
                      <marca.Simbolo aria-hidden className="h-3 w-3" />
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
          {codigo && (
            <p data-guia="existencias.cajon-codigo" className="-mb-1.5 mt-1 flex min-h-9 items-center gap-1.5 text-detalle text-secundario">
              <Barcode aria-hidden className="h-4 w-4 shrink-0" />
              <span className="sr-only">Código</span>
              <b className="min-w-0 truncate font-mono text-detalle font-medium text-tinta select-all">{codigo}</b>
              <BotonCopiar forma="icono" texto={codigo} que="el código de esta talla" alCopiar={() => avisar.exito(`Código copiado: ${codigo}`)} className="-my-1.5 ml-auto" />
            </p>
          )}
        </div>
      </section>

      <section aria-label={`Stock en ${sedeCorta}`} data-guia="existencias.ficha-stock" className="ficha-bloque">
        <div className="flex min-h-7 items-center justify-between gap-3">
          <span className="text-sm font-semibold text-tinta">
            Stock en {sedeCorta}
            {ritmo}
          </span>
          {separa && (
            <Chip tono={disponibles.tono} versalitas={false}>
              {disponibles.texto}
            </Chip>
          )}
        </div>
        {!separa ? (
          <div className="mt-2.5">
            <Lugar Ico={Archive} tono="text-pizarra" n={Math.max(0, fila.disponible)} rotulo="Disponibles" desde={antes?.disponible} abre={onVerTallas && (() => onVerTallas(null))} />
          </div>
        ) : (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <Lugar Ico={IconoPercha} tono="text-verde" n={piso} rotulo="En piso" desde={antes?.piso} falta={celdaTarjeta(fila, separa).estado === "falta"} abre={onVerTallas && (() => onVerTallas("piso"))} />
            <Lugar Ico={Archive} tono="text-pizarra" n={almacen} rotulo="En almacén" desde={antes?.almacen} abre={onVerTallas && (() => onVerTallas("almacen"))} />
          </div>
        )}
        <div className="mt-2 grid grid-cols-3 divide-x divide-sand">
          <Aparte Ico={ShoppingBag} n={fila.apartado} rotulo={fila.apartado === 1 ? "Apartada" : "Apartadas"} abre={verApartadas} />
          <Aparte Ico={Bandage} n={danado} rotulo={danado === 1 ? "Dañada" : "Dañadas"} abre={verDanadas} />
          <Aparte Ico={Truck} n={Math.max(0, fila.enTransito ?? 0)} rotulo="En camino" />
        </div>
        <OtrasSedes valor={quienLaTiene(fila.enRed)} onAbrir={onOtrasSedes} />
        {duenos && <div className="mt-2">{duenos}</div>}
        {/* Solo si pasa algo: «Todo bien» no se escribe (lo normal no se escribe, Felipe 2026-11-30). Va al final: aparecer no corre nada. */}
        {insignia.tono !== "verde" && (
          <Aviso
            className="mt-2.5"
            tono={TONO_DEL_AVISO[insignia.tono]}
            titulo={insignia.texto}
            accion={
              sugerida && (
                <button type="button" onClick={onSugerida} className="min-h-11">
                  {sugerida.texto}
                </button>
              )
            }
          >
            {frase && `${frase.charAt(0).toLocaleUpperCase("es")}${frase.slice(1)}`}
          </Aviso>
        )}
        {hecho && <Aviso className="mt-2.5" tono="exito" chico titulo={hecho} />}
      </section>

      {hayAcciones && (
        <div className="pie-hoja-fijo pie-accion-roja">
          <Boton peso="primario" aria-haspopup="dialog" data-guia="existencias.ficha-acciones" onClick={onAcciones} className="w-full">
            <span className="inline-flex items-center gap-2">
              <PackageOpen aria-hidden className="h-4 w-4" />
              Acciones de stock
              <ChevronUp aria-hidden className="h-4 w-4" />
            </span>
          </Boton>
        </div>
      )}
    </div>
  );
}

/** La ficha conserva el alto mayor que haya tenido: con la vista bajada, pasar a una talla sin aviso la acortaba y el navegador subía todo
 *  57 px bajo el dedo (medido a 375 px). Si cambia de ancho (el teléfono girado), empieza de nuevo. */
function useAltoQueNoBaja() {
  const caja = useRef<HTMLDivElement>(null);
  const visto = useRef({ ancho: 0, alto: 0 });
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    if (el.clientWidth !== visto.current.ancho) {
      el.style.minHeight = "";
      visto.current = { ancho: el.clientWidth, alto: 0 };
    }
    visto.current.alto = Math.max(visto.current.alto, el.offsetHeight);
    el.style.minHeight = `${visto.current.alto}px`;
  });
  return caja;
}

/** Dónde están las que se venden: el lugar con su ícono y, en grande, cuántas. Con `abre`, lleva a «Todas las tallas» de ese lugar. */
function Lugar({ Ico, tono, n, rotulo, desde, falta = false, abre }: { Ico: Icono; tono: string; n: number; rotulo: string; desde?: number; falta?: boolean; abre?: () => void }) {
  const cuerpo = (
    <>
      <span className={`flex items-center gap-1 text-detalle font-medium ${falta ? "text-ambar-profundo" : "text-secundario"}`}>
        <Ico aria-hidden className={`h-4 w-4 shrink-0 ${falta ? "" : tono}`} />
        <span className="flex-1 truncate">{rotulo}</span>
        {abre && <ChevronRight aria-hidden className="-mr-1 h-4 w-4 shrink-0" />}
      </span>
      <b className={`font-display text-[36px] font-medium leading-none lining-nums tabular-nums ${falta ? "text-ambar-profundo" : n === 0 ? "text-tenue" : "text-tinta"}`}>{desde === undefined ? n : <CifraQueCuenta valor={n} desde={desde} />}</b>
    </>
  );
  const base = `grid w-full grid-cols-1 gap-1.5 rounded-md px-2.5 pb-3 pt-2.5 text-left ${falta ? "border border-ambar/45 bg-ambar/[0.12]" : "vd-hundido"}`;
  return abre ? (
    <button type="button" aria-haspopup="dialog" onClick={abre} aria-label={`${n} ${rotulo.toLocaleLowerCase("es")}: ver todas las tallas`} className={base}>
      {cuerpo}
    </button>
  ) : (
    <div className={base}>{cuerpo}</div>
  );
}

/** Las que no se venden hoy. Con `abre`, dice cuáles son. */
function Aparte({ Ico, n, rotulo, abre }: { Ico: Icono; n: number; rotulo: string; abre?: () => void }) {
  const cuerpo = (
    <>
      <span className={`flex items-center gap-1.5 ${n === 0 ? "text-tenue" : "text-tinta"}`}>
        <Ico aria-hidden className="h-4 w-4 shrink-0" />
        <b className="text-lg font-semibold leading-none tabular-nums">{n}</b>
      </span>
      <span className="inline-flex items-center text-xs text-secundario">
        {rotulo}
        {abre && <ChevronRight aria-hidden className="-mr-1 h-3.5 w-3.5" />}
      </span>
    </>
  );
  const base = "grid min-h-14 w-full content-center justify-items-center gap-1.5 px-1";
  // La raya entre una y otra la pone la caja, no el botón: con sus esquinas redondas salía curva.
  return (
    <div>
      {abre ? (
        <button type="button" onClick={abre} aria-label={`${n} ${rotulo.toLocaleLowerCase("es")}: ver cuáles`} className={`vd-pasa ${base}`}>
          {cuerpo}
        </button>
      ) : (
        <div className={base}>{cuerpo}</div>
      )}
    </div>
  );
}

function OtrasSedes({ valor, onAbrir }: { valor: string; onAbrir?: () => void }) {
  const cuerpo = (
    <>
      <MapPin aria-hidden className="h-4 w-4 shrink-0 text-secundario" />
      <span className="whitespace-nowrap text-detalle font-medium text-tinta">Otras sedes</span>
      <span className="min-w-0 flex-1 truncate text-right text-detalle font-semibold tabular-nums text-tinta">{valor}</span>
      {onAbrir && <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-secundario" />}
    </>
  );
  const base = "flex min-h-11 w-full items-center gap-2 text-left";
  return (
    <div className="mt-2 border-t border-sand pt-1">
      {onAbrir ? (
        <button type="button" aria-haspopup="dialog" onClick={onAbrir} className={base}>
          {cuerpo}
        </button>
      ) : (
        <p className={base}>{cuerpo}</p>
      )}
    </div>
  );
}
