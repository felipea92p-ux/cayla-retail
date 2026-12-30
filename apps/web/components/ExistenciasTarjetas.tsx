"use client";

import { useRef, useState } from "react";
import { fotoQueDistingue } from "@/lib/color-estampado-reglas";
import { MuestraEstampado } from "@/components/ui/MuestraEstampado";
import { Check } from "lucide-react";
import { MenuAcciones } from "@/components/ui/MenuAcciones";
import { Chip } from "@/components/ui/Chip";
import { precargarFotoFija, precargarMiniaturas } from "@/components/ui/precargar-miniaturas";
import { FOTO_PANEL_TALLA, SIZES_MINIATURA_EXISTENCIAS } from "@/lib/fotos-tamanos";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { PieTarjeta } from "@/components/existencias/PieTarjeta";
import { SinFoto, categoriaDe } from "@/components/ui/PrendaCelda";
import { queHacerPrenda, tallaParaReponer, textoTallasRecortadas, type PrendaAgrupada } from "@/lib/existencias-prendas";
import { celdaTarjeta, coloresDeChapa, destinoDeTalla, colorDeEntrada, filoDeTarjeta, lineaGuardadas, tallaDeEntrada as tallaDeEntradaDe, tallasAgotadas, tallasSinColgar } from "@/lib/existencias-tarjeta-compacta";
import type { FilaExistencias } from "@/lib/inventario-v2";
import { textoHoyDePrenda } from "@/lib/existencias-hoy";
import { botonDeTarjeta, opcionesDeMas, type ClaveAccion } from "@/lib/existencias-acciones";
import { mejorOrigen } from "@/lib/existencias-flujos";
import { tallasQueFaltan } from "@/lib/reponer-prenda-reglas";
import type { MarcaDelFiltro } from "@/components/existencias/PanelTalla";
import type { ModeloPrendas } from "@/lib/existencias-tarjetas";
import { fondoDelPunto } from "@/lib/color-combinado";

/* ====================================================================
   Existencias en tarjetas (maqueta `docs/maquetas/existencias-tarjetas-2026-09/`)

   Una tarjeta por MODELO: foto, nombre, el riel de tallas y lo que la prenda pide hoy, del color que se está viendo. Los puntos de
   color cambian ese color en la propia tarjeta (foto, cifras y pastilla cambian con él). Es la lista de entrada; «Ver detalle»
   (en `InventarioPanel`) cambia a la tabla de siempre, donde vive el cajón de la prenda: las tarjetas no lo abren.
   Con un caso de «Hoy» elegido, la tarjeta es de una PRENDA (modelo + color, un solo punto): la lista es la de trabajo y la suma de
   sus pastillas tiene que dar la cifra de «Para hoy» (`lib/existencias-tarjetas.ts`, ADR-0331 act. c). Qué junta cada tarjeta y en
   qué orden van lo decide esa lógica, no este componente.

   LA VITRINA (2026-10-31, ADR-0589, maqueta `existencias-tarjetas-profundidad-2026-10`, opción B): la prenda manda. La foto va a
   todo el alto a la izquierda (104 px, antes una miniatura de 40) con sus colores en una chapa de vidrio encima; a la derecha nombre y
   precio, el color y la tira de tallas hundida; el pie, a todo el ancho debajo (al lado de la foto no cabía «Colgar en el piso · 3 tallas»). La tarjeta tiene sombra en reposo y sube al pasar el mouse (la única superficie
   pegada al fondo con sombra, `app/estilos/existencias-vitrina.css`), y un filo rojo o ámbar en el canto dice desde lejos cuáles piden
   algo (`filoDeTarjeta`). Hasta 5 colores se ven todos; con más, 3 y «+N», que abre el modal de la prenda con todos (`coloresDeChapa`):
   la tarjeta nunca cambia de forma. Lo de adentro (qué dice cada talla, el pie, qué abre cada toque) no cambió.

   LA TARJETA COMPACTA (2026-10-07, maqueta `existencias-tarjeta-cajon-2026-10`, contrato en su `LOGICA.md`): una columna por talla
   con lo LIBRE. Desde el 2026-10-12 (ADR-0391, maqueta `existencias-almacen-cajon-2026-10`) cada columna lleva lo COLGADO en grande
   y debajo «+N guardadas» (`lineaGuardadas`): antes eran dos filas de 13 px con rótulos a la izquierda, y para que se leyeran nació
   un selector «Piso · Almacén · Ambos» que se guardaba por computadora y escondía el otro lugar; se fue. La columna que falta colgar va
   en ámbar; la AGOTADA (nada libre en la sede) en rojo suave. Lo dañado y lo apartado van en dos insignias junto al color. TODA la
   tarjeta abre el cajón en la talla de entrada; tocar una talla con algo en almacén lo abre listo para colgar esa talla
   (`lib/existencias-tarjeta-compacta.ts`). Reemplaza los botones de talla con «N piso» (ADR-0344, 2026-10-05), que no decían cuánto quedaba atrás.

   EL PIE (2026-10-07): lo que toca con su NOMBRE a la vista («Colgar en el piso», que abre siempre «Colgar varias»; «Se acabó: L»;
   «✓ Todo en el piso») y «Más ⌄», un menú que se abre con un clic (`PieTarjeta`, `lib/existencias-acciones.ts`). Reemplaza la percha
   sola con su ventana al pasar el mouse (2026-10-05), que no decía qué hacía y con el dedo no se abría.

   SIN indicador de estado: la pastilla «3 tallas por colgar» repetía lo que ya dicen las etiquetas ámbar del riel y se quitó (Felipe,
   2026-10-05: «está de más»). Sigue dicha para quien usa lector de pantalla (`EstadoParaLector`), y la cifra que trae a la persona
   desde «Para hoy» sigue arriba, en la línea del conteo («6 prendas · 15 tallas por colgar»).

   CON UN FILTRO («Hoy» o «Condición», 2026-10-06, maqueta): la tarjeta muestra TODAS las tallas del color; las que cumplen llevan un
   punto del tono del filtro, la que más se vende además un aro, y las demás se atenúan. Los colores que cumplen también llevan su punto.
   El icono pasa a «Ver» la talla que más importa (salvo «Por colgar», que sigue siendo colgar). Sin filtro y sin nada por colgar, si el
   color está agotado y otra tienda lo tiene, el icono es «Pedir». La cabecera entera abre el panel de la talla.

   No decide nada nuevo: las cifras son las LIBRES de `PrendaAgrupada` (las mismas de la tabla), el estado de cada talla es
   `estadoTalla` y las acciones las arma `filasDeAcciones`. Cada acción abre el panel de la talla ya en su paso (`PanelTalla`).
   ==================================================================== */

/** El diagnóstico de la prenda (`queHacerPrenda`), dicho solo para el lector de pantalla: las MISMAS palabras del filtro «Hoy»
 *  («3 tallas por colgar»). A la vista ya no se pinta: lo dicen las etiquetas del riel. Donde no se separa piso y almacén no hay
 *  diagnóstico. */
function EstadoParaLector({ prenda }: { prenda: PrendaAgrupada<FilaExistencias> }) {
  const q = queHacerPrenda(prenda.tallas);
  if (!q) return null;
  return <span className="sr-only">{textoHoyDePrenda(q.tipo, q.n)}</span>;
}

/** Con un filtro («Hoy» o «Condición»): la talla que lo cumple lleva la insignia del filtro en su cabecera; la que más se vende,
 *  además, el nombre subrayado; las demás se atenúan. */
type MarcaTalla = "cumple" | "principal" | "tenue" | null;

const TONO_PUNTO = { ambar: "bg-ambar", pizarra: "bg-pizarra", tinta: "bg-tinta" } as const;
/** La insignia de la talla (maqueta): un círculo de papel con el símbolo del filtro, del tono del filtro. Se entiende sin depender del color. */
const TONO_INSIGNIA = { ambar: "text-ambar", pizarra: "text-pizarra", tinta: "text-tinta" } as const;
type SimboloFiltro = NonNullable<MarcaDelFiltro["simbolo"]>;

/** Las columnas de la tarjeta (ADR-0391): una por talla, con el nombre, lo COLGADO en grande y debajo «+N en almacén»
 *  (`lineaGuardadas`). Ámbar = falta colgar (0 colgadas, algo guardado); rojo = se acabó en la sede. Cada columna es un botón: abre la
 *  talla (lista para colgar si tiene algo guardado). Donde la sede no separa piso y almacén, el número grande es lo disponible y no hay
 *  línea chica. */
function ColumnasTallas({
  tallas,
  separa,
  marcaDe,
  marcaDelFiltro,
  onTalla,
}: {
  tallas: readonly FilaExistencias[];
  separa: boolean;
  marcaDe: (f: FilaExistencias) => MarcaTalla;
  marcaDelFiltro: MarcaDelFiltro | null;
  onTalla: (f: FilaExistencias) => void;
}) {
  const Simbolo: SimboloFiltro | undefined = marcaDelFiltro?.simbolo;
  const tono = marcaDelFiltro?.tono ?? "ambar";
  return (
    <div data-guia="existencias.tallas" role="group" aria-label="Tallas" className="vitrina-tira">
      {/* En el celular cada fila lleva su nombre: ahí la leyenda del pie quedaba a varias pantallas (2026-12-23). El lector ya oye cada talla. */}
      <span aria-hidden className="vitrina-rotulos text-xs text-secundario">
        <span>Talla</span>
        <span>{separa ? "Piso" : "Stock"}</span>
        {separa && <span>Almacén</span>}
      </span>
      {tallas.map((f) => {
        const c = celdaTarjeta(f, separa);
        const nombre = f.talla ?? "Única";
        const marca = marcaDe(f);
        const linea = lineaGuardadas(c, tallas.length);
        const lectura = separa
          ? `Talla ${nombre}: ${c.piso} en piso y ${c.almacen} en almacén${c.estado === "agotada" ? ", se acabó en esta sede" : c.estado === "falta" ? ", falta colgar" : c.noHaceFalta ? ", no hace falta colgarla" : ""}`
          : `Talla ${nombre}: ${c.piso} disponibles`;
        // La columna entera dice su estado: rojo suave si se acabó, ámbar si falta colgar; las demás, sin fondo.
        const fondo =
          c.estado === "agotada"
            ? "border-rojo/25 bg-rojo/[0.10] text-rojo-profundo"
            : c.estado === "falta"
              ? "border-ambar/30 bg-ambar/[0.13] text-ambar-profundo"
              : "border-transparent text-tinta hover:bg-papel";
        // «+2 en almacén»: el número en negrita, las palabras en taupe; en ámbar y en rojo toda la línea lleva el color de la columna.
        const [numero, ...palabra] = linea.texto.split(" ");
        return (
          <button
            key={f.varianteId}
            type="button"
            onClick={(e) => {
              // La columna abre la talla y el clic no sigue a la tarjeta (que abriría otra talla encima).
              e.stopPropagation();
              onTalla(f);
            }}
            title={c.estado === "falta" ? `0 en el piso · ${c.almacen} en el almacén: puedes colgarlas` : lectura}
            data-estado={c.estado}
            aria-label={`${lectura}${marca === "cumple" || marca === "principal" ? `. ${marcaDelFiltro?.etiqueta ?? ""}` : ""}${marca === "principal" ? ", la que más se vende" : ""}`}
            className={`vitrina-talla grid min-w-0 cursor-pointer gap-px rounded-md border px-0.5 pb-1 pt-1 text-center transition-[background-color,outline-color,transform] duration-(--t-cambio) ease-[var(--ease-cayla)] hover:-translate-y-px hover:outline hover:outline-[1.5px] hover:outline-tinta/30 motion-reduce:transition-none ${fondo} ${marca === "tenue" ? "opacity-40" : ""}`}
          >
            {/* En ámbar o en rojo, el nombre toma el color de su celda: el taupe sobre el ámbar daba 3,8:1 (`tema:auditar`, 2026-10-31). */}
            <span className={`inline-flex min-w-0 items-center justify-center gap-1 truncate text-xs font-semibold tracking-[0.04em] ${c.estado === "normal" ? "text-taupe" : ""} ${marca === "principal" ? "underline decoration-2 underline-offset-2" : ""}`}>
              {nombre}
              {/* 0 colgadas y algo en almacén, pero el motor del piso decidió que no hace falta (una talla de las puntas que no se vende):
                  el visto verde del modal («No hace falta»), para que no se lea como una que falta colgar (Felipe 2026-10-31, opción A). */}
              {c.noHaceFalta && !marca && <Check aria-hidden className="max-sm:hidden h-3 w-3 shrink-0 text-verde" />}
              {(marca === "cumple" || marca === "principal") &&
                (Simbolo ? (
                  <span aria-hidden className={`grid h-3.5 w-3.5 place-items-center rounded-full bg-papel shadow-[0_0_0_1.25px_currentColor] ${TONO_INSIGNIA[tono]}`}>
                    <Simbolo /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ aria-hidden className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                ) : (
                  <i aria-hidden className={`h-1.5 w-1.5 rounded-full ${TONO_PUNTO[tono]}`} />
                ))}
            </span>
            <span className={`text-lg leading-[1.1] tabular-nums ${c.estado === "agotada" ? "font-medium" : c.estado === "falta" ? "font-semibold" : c.piso === 0 ? "font-normal text-taupe" : "font-semibold"}`}>
              {c.estado === "agotada" ? (
                <>
                  <span className="sm:hidden">0</span>
                  <span className="max-sm:hidden">—</span>
                </>
              ) : (
                c.piso
              )}
            </span>
            {separa && (
              <span className={`truncate whitespace-nowrap text-sm tabular-nums ${c.estado !== "normal" ? "font-semibold" : "text-taupe"}`}>
                {/* En el celular, solo el número: su fila ya dice «Almacén». */}
                <span className={`sm:hidden ${c.estado === "normal" && c.almacen > 0 ? "font-semibold text-tinta" : ""}`}>{c.almacen}</span>
                <span className="max-sm:hidden">
                  {c.estado === "normal" && !linea.cero ? (
                    <>
                      <b className="font-bold text-tinta">{numero}</b>
                      {palabra.length > 0 ? ` ${palabra.join(" ")}` : ""}
                    </>
                  ) : (
                    linea.texto
                  )}
                </span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** La rejilla de las tarjetas: tantas columnas como caben (cada tarjeta pide 20 rem). La usa también el lugar que guarda la lista mientras el
 *  plan del piso llega (Existencias en dos tiempos), para que las tarjetas reales caigan donde estaba su sombra. */
export const REJILLA_TARJETAS = "grid gap-3.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,20rem),1fr))]";

/** El alto de una tarjeta con su pie (foto de 151 px, nombre y botones), medido a 1440 px: el de su sombra mientras llega el plan. */
export const ALTO_TARJETA = "h-[13.75rem]";

export function ExistenciasTarjetas({
  modelos,
  separa,
  puedeReponer,
  mostrarMarca,
  tallasDePrenda,
  onColgarVarias,
  onSubir,
  puedeAjustar = false,
  onAjustar,
  onFicha,
  puedeEnviar = false,
  onEnviar,
  puedePedir = false,
  sedesParaPedir = [],
  onPedir,
  marcaDelFiltro = null,
  tallasCompletas,
  onAbrirTalla,
  onColgarTalla,
}: {
  modelos: ModeloPrendas<FilaExistencias>[];
  separa: boolean;
  puedeReponer: boolean;
  mostrarMarca: boolean;
  /** Cuántas tallas tiene cada prenda (modelo + color) en la sede sin filtros (`tallasPorPrenda`): si la tarjeta muestra menos,
   *  lo dice («Solo M · L (de 4 tallas)»), porque sus cifras suman solo las que se ven. */
  tallasDePrenda?: ReadonlyMap<string, number>;
  /** «Colgar en el piso» del pie: abre el panel ya en «Colgar varias» (la tabla del modelo). */
  onColgarVarias: (prenda: PrendaAgrupada<FilaExistencias>) => void;
  /** «Ajustar stock» del menú «Más», solo si el rol puede: abre el panel de la talla de entrada ya en su paso. */
  puedeAjustar?: boolean;
  onAjustar?: (prenda: PrendaAgrupada<FilaExistencias>, fila: FilaExistencias) => void;
  /** «Ver ficha» del menú «Más»: abre el modal de la prenda (la foto cruza desde la miniatura, `origen`). */
  onFicha?: (prenda: PrendaAgrupada<FilaExistencias>, origen?: HTMLElement | null) => void;
  /** «Subir a almacén»: igual, del lado contrario. */
  onSubir: (prenda: PrendaAgrupada<FilaExistencias>, origen: HTMLElement) => void;
  /** «Enviar a otra sede», solo para quien ve Traslados. */
  puedeEnviar?: boolean;
  /** Recibe las tallas del modelo con algo que enviar y el color que se mira (el panel abre en ese color). */
  onEnviar?: (tallas: readonly FilaExistencias[], prenda?: PrendaAgrupada<FilaExistencias>) => void;
  /** «Pedir a otra sede» como icono principal: el color está agotado aquí y una tienda lo tiene. */
  puedePedir?: boolean;
  sedesParaPedir?: readonly { id: string; nombre: string }[];
  onPedir?: (prenda: PrendaAgrupada<FilaExistencias>, fila: FilaExistencias) => void;
  /** El filtro «Hoy» o «Condición» de la lista: marca sus tallas y el icono pasa a «Ver» (salvo «Por colgar», que es colgar). */
  marcaDelFiltro?: MarcaDelFiltro | null;
  /** Con solo «Hoy» o «Condición» puestos, TODAS las tallas del color (las que no cumplen se atenúan, como la maqueta) en vez de
   *  solo las que cumplen. Sin ella, la tarjeta muestra las tallas que dejan los filtros. */
  tallasCompletas?: (prenda: PrendaAgrupada<FilaExistencias>) => FilaExistencias[];
  /** Tocar la tarjeta (o una talla sin nada en almacén): abre el modal de ESA talla. `origen` es la miniatura, para que la foto cruce. */
  onAbrirTalla: (prenda: PrendaAgrupada<FilaExistencias>, fila: FilaExistencias, origen?: HTMLElement | null) => void;
  /** Tocar una talla con algo en almacén: abre el modal de ESA talla ya en el paso «Colgar en el piso». */
  onColgarTalla?: (prenda: PrendaAgrupada<FilaExistencias>, fila: FilaExistencias, origen?: HTMLElement | null) => void;
}) {
  // El color que se ve en cada tarjeta. Sin elegir, el primero de la lista; si el elegido ya no está (un filtro, un guardado), también.
  const [elegida, setElegida] = useState<Record<string, string>>({});
  // El color que el mouse está mirando, en UNA tarjeta a la vez: la tarjeta lo muestra mientras el mouse esté sobre su punto y vuelve al
  // elegido al salir (como la vista previa de Vender). Un clic lo deja fijo (`elegida`). Con el dedo no hay «pasar por encima».
  const [mirando, setMirando] = useState<{ modelo: string; color: string } | null>(null);
  // La tarjeta, para devolverle el foco al cerrar una ventana abierta desde el menú «⋯» (el menú no deja un botón al que volver).
  const tarjetas = useRef(new Map<string, HTMLElement>());
  const sinFotoDe = (p: PrendaAgrupada<FilaExistencias>) => <SinFoto tamano="h-full w-full" colorHex={p.colorHex} {...categoriaDe(p)} />;
  const muestraDe = (h: PrendaAgrupada<FilaExistencias>) => (
    <i
      aria-hidden
      data-color-dato
      className="h-3.5 w-3.5 shrink-0 rounded-full border border-borde-control"
      style={{ background: fondoDelPunto(h.colorHex, h.colorTonos) ?? "var(--color-papel)" }}
    />
  );
  const ventas = (f: FilaExistencias) => (f.ritmoReciente?.tipo === "medida" ? f.ritmoReciente.unidadesDia : 0);

  return (
    // Tantas columnas como caben (cada tarjeta pide 20 rem: la foto de 104 px y la tira al lado), dos en un laptop de 1024 px, tres o
    // cuatro en una computadora, una en el celular.
    <div className={REJILLA_TARJETAS}>
      {modelos.map((m) => {
        const faltanModelo = tallasQueFaltan(m.colores);
        // Sin elegir, el color que importa (`colorDeEntrada`), no el primero: uno agotado dejaba la tarjeta vacía.
        const pFijo = m.colores.find((c) => c.clave === elegida[m.clave]) ?? colorDeEntrada(m.colores, faltanModelo) ?? m.colores[0];
        // `p` es el color que se VE (el mirado, si el mouse está sobre un punto de esta tarjeta); `pFijo`, el elegido: los puntos marcan el
        // elegido para que no se muevan ni cambien de tamaño bajo el mouse (si no, el punto crecería y se correría de debajo del puntero).
        const p = (mirando?.modelo === m.clave ? m.colores.find((c) => c.clave === mirando.color) : undefined) ?? pFijo;
        const tallasVista = tallasCompletas?.(p) ?? p.tallas;
        // Lo que el filtro marca en este color, la que más se vende primero (la «principal» lleva el aro).
        const cumplen = marcaDelFiltro ? [...tallasVista.filter(marcaDelFiltro.coincide)].sort((a, b) => ventas(b) - ventas(a)) : [];
        const marcaDe = (f: FilaExistencias): MarcaTalla =>
          !marcaDelFiltro ? null : f.varianteId === cumplen[0]?.varianteId ? "principal" : cumplen.some((c) => c.varianteId === f.varianteId) ? "cumple" : "tenue";
        // Colgar abre el MODELO entero: se ofrece si ALGÚN color tiene algo que mover, no solo el que se está viendo.
        const hayQueBajar = puedeReponer && m.colores.some((c) => tallaParaReponer(c.tallas) !== null);
        // Subir: alguna talla de algún color con algo LIBRE en el piso (lo apartado para una clienta no se sube).
        const hayEnElPiso = m.colores.some((c) => c.tallas.some((t) => (t.pisoDisponible ?? 0) > 0));
        const etiqueta = `${p.referencia}${p.color ? ` ${p.color}` : ""}`;
        // La chapa de colores sobre la foto: hasta 5 todos; con más, 3 (el que se ve entre ellos) y «+N», que abre el modal.
        const chapa = coloresDeChapa(m.colores, pFijo.clave);
        const filo = separa ? filoDeTarjeta(tallasVista, separa) : null;
        // Las mismas cifras libres de la tira, sumadas (la pastilla del celular).
        const unidades = tallasVista.reduce((s, f) => {
          const c = celdaTarjeta(f, separa);
          return s + c.piso + c.almacen;
        }, 0);
        // Con un filtro, cuántas tallas de un color lo cumplen (el punto del color lleva la marca; «+N» la lleva si la cumple uno escondido).
        const cumplenDe = (h: PrendaAgrupada<FilaExistencias>) => (marcaDelFiltro ? (tallasCompletas?.(h) ?? h.tallas).filter(marcaDelFiltro.coincide).length : 0);
        const ocultosCumplen = chapa.ocultos > 0 ? m.colores.filter((h) => !chapa.visibles.includes(h) && cumplenDe(h) > 0).length : 0;
        const recortada = tallasCompletas
          ? null
          : textoTallasRecortadas(
              p.tallas.map((f) => f.talla),
              tallasDePrenda?.get(p.clave) ?? p.tallas.length
            );
        const origen = () => tarjetas.current.get(m.clave) ?? document.body;
        // La miniatura de la tarjeta: la foto del modal cruza desde ahí (ADR-0391).
        const miniatura = () => tarjetas.current.get(m.clave)?.querySelector<HTMLElement>("[data-miniatura]") ?? null;
        // Algo libre en el almacén de algún color para mandar a otra sede (el traslado sale del almacén; `lineasParaTrasladar`).
        const tallasDelModelo = m.colores.flatMap((c) => c.tallas);
        const hayEnAlmacen = tallasDelModelo.some((t) => (t.almacenDisponible ?? t.disponible) > 0);
        const entrada = tallaDeEntradaDe(tallasVista, cumplen[0]);
        // El pie (`lib/existencias-acciones.ts`): lo que toca con su nombre a la vista y «Más ⌄». Pedir: la primera talla agotada de
        // este color que otra tienda tiene.
        const agotadaPedible = puedePedir && onPedir ? tallasVista.find((t) => t.disponible <= 0 && mejorOrigen(t.enRed, sedesParaPedir) !== null) : undefined;
        const boton = botonDeTarjeta({
          puedeReponer,
          tallasPorColgar: faltanModelo.size,
          tallasSinColgar: tallasSinColgar(m.colores),
          tallasDelColor: Math.max(p.tallas.filter((t) => faltanModelo.has(t.varianteId)).length, tallasSinColgar([p])),
          hayQueBajar,
          verTalla: marcaDelFiltro && !marcaDelFiltro.esColgar && cumplen.length > 0 ? (cumplen[0].talla ?? "Única") : null,
          agotadas: tallasAgotadas(tallasVista),
        });
        const opciones = opcionesDeMas({
          puedeReponer,
          puedeEnviar: puedeEnviar && !!onEnviar,
          puedePedir: puedePedir && !!onPedir,
          puedeAjustar: puedeAjustar && !!onAjustar,
          hayEnElPiso,
          hayEnAlmacen,
          pedible: agotadaPedible ? (agotadaPedible.talla ?? "Única") : null,
        });
        const alBoton = () => (boton.tipo === "colgar" ? onColgarVarias(p) : cumplen[0] && onAbrirTalla(p, cumplen[0], miniatura()));
        const alElegir = (clave: ClaveAccion) => {
          switch (clave) {
            case "subir":
              return onSubir(p, origen());
            case "enviar":
              return onEnviar?.(tallasDelModelo, p);
            case "pedir":
              return agotadaPedible && onPedir?.(p, agotadaPedible);
            case "ajustar":
              return entrada && onAjustar?.(p, entrada);
            case "ficha":
              return onFicha?.(p, miniatura());
          }
        };
        // Un toque en cualquier parte de la tarjeta abre el cajón en la talla que más importa (la del filtro, o la primera que falta
        // en el piso, o la primera agotada, o la primera). Tocar una TALLA abre el cajón listo para colgar esa talla (`destinoDeTalla`).
        const abrirEntrada = () => entrada && onAbrirTalla(p, entrada, miniatura());
        const alTocarTalla = (f: FilaExistencias) =>
          destinoDeTalla(f, { separa, puedeReponer }) === "colgar" && onColgarTalla ? onColgarTalla(p, f, miniatura()) : onAbrirTalla(p, f, miniatura());
        return (
          <article
            key={m.clave}
            ref={(el) => {
              if (el) tarjetas.current.set(m.clave, el);
              else tarjetas.current.delete(m.clave);
            }}
            tabIndex={0}
            data-guia="existencias.prenda"
            aria-label={`${etiqueta}. Enter abre el detalle`}
            // Con el mouse encima, las fotos de los otros colores empiezan a bajar: al pasar por un punto la foto ya está.
            onPointerEnter={(e) => {
              if (e.pointerType !== "mouse") return;
              // La foto del panel de talla (la del color que se ve) se adelanta: tocar la tarjeta lo abre con la foto ya lista.
              precargarFotoFija(p.fotoUrl, FOTO_PANEL_TALLA.width, FOTO_PANEL_TALLA.height);
              precargarMiniaturas(m.colores.map((c) => c.fotoUrl), SIZES_MINIATURA_EXISTENCIAS);
            }}
            // Toda la tarjeta abre el cajón (Felipe, 2026-10-07). Los controles de adentro (colores, tallas, acciones) hacen lo suyo;
            // un clic que no nació en el DOM de la tarjeta (un modal abierto desde ella sube por React) se ignora (CLAUDE.md, ADR-0128).
            onClick={(e) => {
              const t = e.target as HTMLElement;
              if (!e.currentTarget.contains(t) || t.closest("button, a, input, [role='menu']")) return;
              abrirEntrada();
            }}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                abrirEntrada();
              }
            }}
            data-estado={filo ?? undefined}
            className="tarjeta-vitrina min-w-0 cursor-pointer"
          >
            {/* La foto a todo el alto (o su categoría sobre su color), con los colores en la chapa de vidrio encima. */}
            <span data-miniatura className="vitrina-foto">
              <span className="vitrina-foto-img">
                {/* La foto pasa por el optimizador (`ImagenDePrenda`): una foto real pesa ~200 KB y aquí se ve a 104 px (ADR-0168). */}
                {p.fotoUrl ? <ImagenDePrenda src={p.fotoUrl} alt="" fill sizes={SIZES_MINIATURA_EXISTENCIAS} className="object-cover" fondo={p.colorHex} fallback={sinFotoDe(p)} /> : sinFotoDe(p)}
              </span>
              <span className="vitrina-chapa" role="radiogroup" aria-label={`Color de ${p.referencia}`} onPointerLeave={() => setMirando(null)}>
                {chapa.visibles.map((h) => {
                  const propia = h.clave === pFijo.clave;
                  const n = cumplenDe(h);
                  return (
                    <button
                      key={h.clave}
                      type="button"
                      role="radio"
                      onPointerEnter={(e) => {
                        if (e.pointerType !== "mouse") return;
                        setMirando({ modelo: m.clave, color: h.clave });
                        precargarFotoFija(h.fotoUrl, FOTO_PANEL_TALLA.width, FOTO_PANEL_TALLA.height);
                      }}
                      onClick={() => setElegida((previa) => ({ ...previa, [m.clave]: h.clave }))}
                      title={`${h.color ?? "Sin color"}${propia ? " (el que ves)" : " · ver este color"}`}
                      aria-label={`${h.color ?? "Sin color"}${n ? `: ${n} ${n === 1 ? "talla" : "tallas"} ${marcaDelFiltro?.etiqueta.toLocaleLowerCase("es") ?? ""}` : ""}`}
                      aria-checked={propia}
                      // Con mouse el área para tocar crece sin que el círculo (24 px); en la chapa caben 5 puntos en 86 px. Con el dedo,
                      // `.vitrina-punto` lo DIBUJA de 44 px (tacto.css, decisión 2B de Felipe, 2026-11-16) y la chapa se desliza de lado.
                      // El color que se ve, bien distinto (Felipe, 2026-10-07): más grande, con aro oscuro separado.
                      className={`vitrina-punto relative shrink-0 cursor-pointer rounded-full outline transition-[transform,width,height] duration-(--t-cambio) after:absolute after:-inset-1.5 after:content-[''] hover:scale-110 focus-visible:outline-2 focus-visible:outline-tinta focus-visible:outline-offset-[3px] ${
                        propia ? "onda-color h-4 w-4 outline-[1.5px] outline-offset-[1.5px] outline-tinta" : "h-3 w-3 outline-1 outline-tinta/40"
                      }`}
                      style={{ background: fondoDelPunto(h.colorHex, h.colorTonos) ?? "conic-gradient(from 20deg, #C0272D, #F2C14E, #3E7A4E, #1B2A4A, #5B3A78, #C0272D)" }}
                    >
                      {/* Un estampado se reconoce por su foto (ADR-0634). En su propia caja: recortar el botón se llevaría su área de toque. */}
                      {h.colorEstampado && fotoQueDistingue(h.fotoUrl, m.colores.map((x) => x.fotoUrl)) && (
                        <span className="absolute inset-0 overflow-hidden rounded-full">
                          <MuestraEstampado fotoUrl={h.fotoUrl!} hex={h.colorHex} />
                        </span>
                      )}
                      {n > 0 && marcaDelFiltro && <i aria-hidden className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-[1.5px] border-papel ${TONO_PUNTO[marcaDelFiltro.tono]}`} />}
                    </button>
                  );
                })}
                {chapa.ocultos > 0 && (
                  // «+N» abre el modal de la prenda, que muestra todos los colores (Felipe 2026-10-31): la chapa nunca se abre.
                  <button
                    type="button"
                    data-guia="existencias.mas-colores"
                    onClick={abrirEntrada}
                    title={`Ver los ${m.colores.length} colores`}
                    aria-label={`Ver los ${m.colores.length} colores de ${p.referencia}${ocultosCumplen ? `: ${ocultosCumplen} con tallas ${marcaDelFiltro?.etiqueta.toLocaleLowerCase("es") ?? ""}` : ""}`}
                    className="vitrina-mas-colores relative cursor-pointer"
                  >
                    +{chapa.ocultos}
                    {ocultosCumplen > 0 && marcaDelFiltro && <i aria-hidden className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-[1.5px] border-papel ${TONO_PUNTO[marcaDelFiltro.tono]}`} />}
                  </button>
                )}
              </span>
            </span>

            {/* A la derecha: nombre y precio; el color (y lo dañado o apartado); la tira de tallas. */}
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_1fr] gap-y-1 pt-1">
              <div className="flex min-w-0 items-baseline justify-between gap-2">
                <span data-guia="existencias.prenda-nombre" className="min-w-0 truncate font-display text-lg leading-tight text-tinta" title={[p.referencia, mostrarMarca ? p.marca : null, p.categoria].filter(Boolean).join(" · ")}>
                  {p.referencia}
                </span>
                {p.precio != null && (
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="font-display text-sm tabular-nums text-tinta">S/&nbsp;{p.precio.toFixed(2)}</span>
                    {/* Precio propio de esta sede (Felipe 2026-10-09): distinto del de las demás tiendas. */}
                    {p.precioDeSede && <span className="whitespace-nowrap text-sm font-semibold text-ambar-profundo">Precio de esta tienda</span>}
                  </span>
                )}
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                {/* En el celular el color se elige aquí, por su nombre: dos puntos de 44 px tapaban media foto (2026-12-23). */}
                <span className="flex min-w-0 flex-1 items-center sm:hidden">
                  {m.colores.length > 1 ? (
                    <MenuAcciones
                      etiqueta={`Color de ${p.referencia}: ${p.color ?? "sin color"}`}
                      guia="existencias.color"
                      cara={{
                        clase: "area-dedo -ml-1 inline-flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-sm px-1 text-sm font-semibold text-tinta",
                        contenido: (
                          <>
                            {muestraDe(p)}
                            <span className="min-w-0 truncate">{p.color ?? "Sin color"}</span>
                          </>
                        ),
                      }}
                      items={m.colores.map((h) => ({
                        clave: h.clave,
                        etiqueta: h.color ?? "Sin color",
                        icono: muestraDe(h),
                        elegida: h.clave === pFijo.clave,
                        n: cumplenDe(h),
                        queCuenta: marcaDelFiltro ? `tallas ${marcaDelFiltro.etiqueta.toLocaleLowerCase("es")}` : undefined,
                        onSelect: () => setElegida((previa) => ({ ...previa, [m.clave]: h.clave })),
                      }))}
                    />
                  ) : (
                    <span className="flex h-8 min-w-0 items-center gap-1.5 text-sm font-semibold text-tinta">
                      {muestraDe(p)}
                      <span className="min-w-0 truncate">{p.color ?? "Sin color"}</span>
                    </span>
                  )}
                </span>
                {/* Solo el color que se ve: las cifras de la tira son de él, y los otros colores ya están en los puntos de la foto. «Beige · 2
                    colores» hacía dudar de qué color era el número (Formidable 2026-10-31, prueba ciega). */}
                <span className="min-w-0 truncate text-sm font-semibold text-tinta max-sm:hidden">{p.color ?? "Sin color"}</span>
                {/* Cuántas quedan de este color, de una mirada: rojo si se acabó, ámbar si alguna talla pide algo, verde si está bien. */}
                <Chip versalitas={false} tono={unidades === 0 ? "rojo" : filo ? "ambar" : "verde"} className="shrink-0 sm:hidden">
                  {unidades === 0 ? "Agotado" : `${unidades} ${unidades === 1 ? "ud." : "uds."}`}
                </Chip>
                {p.danado > 0 && <Chip tono="rojo" className="shrink-0">{p.danado} {p.danado === 1 ? "dañada" : "dañadas"}</Chip>}
                {p.apartado > 0 && <Chip tono="pizarra" className="shrink-0">{p.apartado} {p.apartado === 1 ? "apartada" : "apartadas"}</Chip>}
              </div>
              <span className="sr-only">{separa && <EstadoParaLector prenda={p} />}</span>

              {/* Las columnas: una por talla, lo colgado en grande y «+N en almacén» debajo. Ámbar = falta colgar; rojo = se acabó. */}
              <div className="grid content-center gap-1 py-1">
                <ColumnasTallas tallas={tallasVista} separa={separa} marcaDe={marcaDe} marcaDelFiltro={marcaDelFiltro} onTalla={alTocarTalla} />
                {/* Un filtro dejó solo algunas tallas y las cifras suman solo esas. */}
                {recortada && (
                  <p className="text-sm leading-snug text-taupe" title="Las cifras de esta tarjeta suman solo estas tallas: las que dejan los filtros. Quita Talla o el texto buscado para ver todas.">
                    {recortada}
                  </p>
                )}
              </div>
            </div>

            {/* El pie, a todo el ancho (debajo de la foto y de la tira): lo que toca con su nombre y «Más». */}
            {/* En el celular solo con «Por colgar» puesto, que es la lista de trabajo: mirando, tocar la tarjeta abre todo eso (2026-12-23). */}
            <div className={`vitrina-pie col-span-2 grid min-w-0 ${marcaDelFiltro?.esColgar ? "" : "max-sm:hidden"}`}>
              <PieTarjeta etiqueta={etiqueta} boton={boton} opciones={opciones} onBoton={alBoton} onOpcion={alElegir} />
            </div>
          </article>
        );
      })}
    </div>
  );
}
