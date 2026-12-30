import type { CSSProperties, ReactNode } from "react";
import { ArrowDown, ArrowUpDown } from "lucide-react";
// Ruta relativa a propósito: `lib/perdidas-vista.test.ts` carga este archivo sin el alias `@/`.
import { corteDePlantilla } from "../../lib/tabla-corte-reglas";

/* ====================================================================
   Tabla · listados con encabezado (2026-09-12, módulo de Compras)

   Por qué existe: las listas del sistema eran filas `flex` con anchos
   fijos por celda, sin fila de títulos — quien la miraba tenía que
   adivinar qué era cada número. Poner un encabezado "a ojo" repitiendo
   los anchos en otro `div` es garantía de que un día se desalineen.

   Acá la plantilla de columnas se declara UNA vez (`plantilla`, un
   `grid-template-columns` de Tailwind) y la usan tanto el encabezado
   como cada fila: si cambia una columna, cambia en los dos lugares a la
   vez. En celular (< sm) el encabezado se oculta y cada fila apila sus
   celdas — una tabla de 6 columnas no cabe en 400px, y la fila sigue
   leyéndose porque cada dato lleva su contexto.
   ==================================================================== */

type Alineacion = "izq" | "der" | "centro";

export type Columna = {
  titulo: ReactNode;
  alinear?: Alineacion;
  /** Solo desde sm: oculta en celular. */
  soloEscritorio?: boolean;
  /** Solo desde lg: para una columna prescindible cuando la plantilla `sm:` no
   *  la incluye (la fila debe ocultar esa celda con `hidden lg:block` también). */
  desdeLg?: boolean;
  /** Solo desde xl (1280): la columna que a menos ancho se apila dentro de otra celda (la fila
   *  debe ocultar su celda propia con `hidden xl:block` y mostrar el contenido en la otra con
   *  `xl:hidden`). */
  desdeXl?: boolean;
  /** Segunda línea del encabezado, en minúscula y más tenue («en 30 d», «A → B»): la unidad o el
   *  contexto de la cifra. Es contenido, no adorno. */
  subtitulo?: string;
  /** Texto que explica la columna al pasar el mouse (`title`). */
  ayuda?: string;
  /** Clases extra del título: para mostrarlo solo desde cierto ancho de la TABLA (`hidden @min-[1070px]:block`, con
   *  `@container` en la `Tabla`), la misma condición que esconde la celda de cada fila. */
  clase?: string;
  /** Con `orden` y `onOrden` en `Encabezado`, el título se vuelve un botón que ordena la tabla por este campo. Sin `campo`, la columna
   *  no ordena (la de acciones, una que no tiene un valor que comparar). */
  campo?: string;
};

/** Cómo está ordenada una tabla: por qué campo y hacia dónde. */
export type OrdenTabla = { campo: string; dir: "asc" | "desc" };

const ALINEAR: Record<Alineacion, string> = { izq: "text-left", der: "text-right", centro: "text-center" };

/** Las clases de toda tabla de Inventario (2026-09-21; la referencia de estilo es Existencias). Una sola
 *  fuente: `Tabla`, `Encabezado` y `fila` las usan, y las tablas que arman su propia rejilla (Traslados, las
 *  de Análisis) las importan en vez de copiarlas — así un cambio de padding o de tono llega a todas a la vez. */
// Guía oficial (2026-09-22, ADR-0169): cabecera en sand con los títulos en taupe, peso normal y SIN
// versalitas (una tabla se lee, no se grita); divisiones en sand; zebra en hueso (`fila-cayla`, globals.css).
export const TABLA = {
  contenedor: "tabla-cayla card-cayla divide-y divide-sand overflow-x-auto",
  encabezado: "encabezado-tabla-cayla gap-x-4 px-5 py-2",
  titulo: "text-xs font-normal text-taupe",
  fila: "fila-cayla gap-x-4 gap-y-1 px-5 py-3",
  /** El renglón de pie (cuántas se muestran, exportar, paginar). A 14 px desde el 2026-12-07 (Felipe; ADR-0691: «Mostrando 1–20 de 84» se lee). */
  pie: "px-5 py-2.5 text-detalle text-secundario",
  // Sin resultados: ya no hay una clase aquí. Un vacío es <Vacio tamano="chico"> (ADR-0358, ronda 5).
} as const;

// `overflow-x-auto`: encontrado el 2026-09-15 al centrar Inventario — con
// columnas fijas angostas (rem) + una sola `1fr`, una ventana más angosta
// que la suma de las fijas deja a la columna flexible en 0px, invisible,
// en vez de desbordar. Con `overflow-x-auto` acá (una vez, para las tres
// tablas que usan este componente) la fila se desborda hacia un scroll
// horizontal de la tarjeta — nunca una columna que desaparece sin avisar.
// Desde el 2026-11-05 lo normal es que no llegue a correr de lado: bajo lo que piden sus columnas, la fila
// pasa a su forma de celular (`corteDePlantilla`, app/estilos/tabla-corte.css). El scroll queda para lo que
// no tiene otra forma, como una matriz (`siempre`).
export function Tabla({ children, className = "", style, guia }: { children: ReactNode; className?: string; style?: CSSProperties; /** Ancla de la guía (ADR-0389). */ guia?: string }) {
  return (
    <div data-guia={guia} className={`${TABLA.contenedor} ${className}`} style={style}>
      {children}
    </div>
  );
}

/** La fila de títulos. `plantilla` debe ser la misma que reciben las filas.
 *  `siempre`: para las tablas anchas que se desplazan dentro de su tarjeta en vez de apilarse en celular
 *  (las de Análisis): el encabezado no se esconde bajo `sm` y los títulos de una y de dos líneas se
 *  alinean por abajo. */
export function Encabezado({
  columnas,
  plantilla,
  siempre = false,
  visible = "hidden sm:grid",
  grande = false,
  orden,
  onOrden,
}: {
  columnas: Columna[];
  plantilla: string;
  siempre?: boolean;
  /** Desde qué ancho se ve (por defecto, desde `sm`). Una tabla que decide su forma por el ancho de su TARJETA (`@container`) pasa
   *  su propio corte: `hidden @min-[560px]:grid` (Clientes). */
  visible?: string;
  /** El orden vigente y quién lo cambia: las columnas que declaran `campo` ordenan al tocarse (la flecha dice hacia dónde y gira al
   *  invertir; `aria-sort` para el lector de pantalla). Las filas se ordenan en quien llama, no aquí. */
  orden?: OrdenTabla;
  onOrden?: (campo: string) => void;
  /** Un poco más de alto y la segunda línea del mismo tamaño que el título: las listas de Existencias del diseño aprobado
   *  (2026-09-28). Las demás tablas siguen con el encabezado chico de siempre. */
  grande?: boolean;
}) {
  return (
    <div className={`${siempre ? "grid items-end" : `${visible} ${corteDePlantilla(plantilla)}`} ${grande ? "encabezado-tabla-cayla items-center gap-x-4 px-5 py-[11px]" : TABLA.encabezado} ${plantilla}`} role="row">
      {columnas.map((c, i) => (
        <span
          key={i}
          title={c.ayuda}
          className={`${grande ? "text-xs font-normal leading-snug text-taupe" : TABLA.titulo} ${siempre ? "block min-w-0" : ""} ${ALINEAR[c.alinear ?? "izq"]} ${c.desdeLg ? "hidden lg:block" : ""} ${c.desdeXl ? "hidden xl:block" : ""} ${c.clase ?? ""}`}
          role="columnheader"
          aria-sort={c.campo && onOrden ? (orden?.campo === c.campo ? (orden.dir === "desc" ? "descending" : "ascending") : "none") : undefined}
        >
          {c.campo && onOrden ? (
            <button
              type="button"
              onClick={() => onOrden(c.campo!)}
              className={`inline-flex max-w-full items-center gap-1 transition-colors hover:text-rojo ${orden?.campo === c.campo ? "text-tinta" : ""} ${c.alinear === "der" ? "flex-row-reverse" : ""}`}
            >
              <span className="truncate">{c.titulo}</span>
              {/* La misma flecha de TablaViva: ↕ si se puede ordenar por aquí, ↓ o ↑ si ya está ordenada. */}
              {orden?.campo === c.campo ? (
                <ArrowDown aria-hidden className={`h-3 w-3 shrink-0 transition-transform duration-(--t-cambio) ease-cayla ${orden.dir === "asc" ? "rotate-180" : ""}`} />
              ) : (
                <ArrowUpDown aria-hidden className="h-3 w-3 shrink-0 opacity-50" />
              )}
            </button>
          ) : (
            c.titulo
          )}
          {c.subtitulo && <span className={`block truncate text-xs text-taupe`}>{c.subtitulo}</span>}
        </span>
      ))}
    </div>
  );
}

/** Clases para una fila de datos con la misma plantilla que el encabezado. */
export function fila(plantilla: string, extra = ""): string {
  return `grid ${TABLA.fila} sm:items-baseline ${corteDePlantilla(plantilla)} ${plantilla} ${extra}`;
}

/** Clases para una celda: alineación en escritorio; en celular todo va a la izquierda.
    Las celdas a la derecha son cifras: no envuelven nunca (una cifra partida
    en dos líneas se lee como dos cifras). El ancho lo fija la plantilla, no
    el contenido — por eso ninguna plantilla usa `auto`: con `auto` cada fila
    calcularía su propio ancho y las columnas se descuadran entre filas. */
export function celda(alinear: Alineacion = "izq", extra = ""): string {
  return `min-w-0 ${alinear === "der" ? "sm:text-right whitespace-nowrap tabular-nums" : alinear === "centro" ? "sm:text-center truncate" : "truncate"} ${extra}`;
}
