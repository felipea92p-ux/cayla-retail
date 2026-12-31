import { useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { categoriaDeLoQueSeMira, claveEnElStock, cuantasFilas, porCategoria, type FilaEnElStock } from "@/lib/recepcion-lista-reglas";
import { buenasDe, conMiles, textoDanadasAparte, type CategoriaDelEnvio } from "@/lib/recepcion-modelos-reglas";
import { Tela, type CategoriaDeLaTela } from "./Tela";

// Las partes de la lista de un envío (ADR-0781): las comparten la que se cuenta (`ListaDeLaMesa`) y la de un envío ya cerrado (`ListaDelCerrado`).

const prendas = (n: number): string => `${conMiles(n)} ${n === 1 ? "prenda" : "prendas"}`;
const llano = (t: string): string => t.trim().toLocaleLowerCase("es");

export function TituloDeParte({ titulo, unidades }: { titulo: string; unidades: number }) {
  return (
    <h2 className="rl-sec">
      <b>{titulo}</b>
      {unidades > 0 && <small>{prendas(unidades)}</small>}
    </h2>
  );
}

/** Una parte de la lista: su título, cuántas prendas y sus filas, de a veinte. */
export function Parte<T>({ titulo, unidades, filas, fila, guia }: { titulo: string; unidades: number; filas: readonly T[]; fila: (x: T) => ReactNode; guia?: string }) {
  if (filas.length === 0) return null;
  return (
    <section aria-label={titulo} data-guia={guia}>
      <TituloDeParte titulo={titulo} unidades={unidades} />
      <Filas filas={filas} fila={fila} />
    </section>
  );
}

export function Filas<T>({ filas, fila, pie }: { filas: readonly T[]; fila: (x: T) => ReactNode; pie?: ReactNode }) {
  const [todas, setTodas] = useState(false);
  const cuantas = cuantasFilas(filas.length, todas);
  return (
    <>
      <ul>{filas.slice(0, cuantas).map(fila)}</ul>
      {cuantas < filas.length && (
        <button type="button" className="btn-cayla btn-enlace rl-mas-m" onClick={() => setTodas(true)}>
          Ver más, quedan {conMiles(filas.length - cuantas)}
        </button>
      )}
      {pie}
    </>
  );
}

/** Una prenda que ya entró: tocarla la abre al lado; lo que se le puede hacer va en su «⋯». */
export function FilaEnStock({ y, activa, foto, categoria, conCategoria, items, onVer }: { y: FilaEnElStock; activa: boolean; foto: string | null; categoria: CategoriaDeLaTela; /** Fuera de su categoría, la fila la dice. */ conCategoria: boolean; items: ItemMenu[]; onVer: (clave: string) => void }) {
  return (
    <li className="rl-mod-f" data-activa={activa ? "" : undefined}>
      <button type="button" className="rl-mod" data-guia="recepcion.fila-en-stock" aria-current={activa ? "true" : undefined} onClick={() => onVer(claveEnElStock(y))}>
        <Tela foto={foto} categoria={categoria} ancho={40} />
        <span className="rl-que">
          <b title={y.prenda}>{y.prenda}</b>
          <small>{y.danadas > 0 ? textoDanadasAparte(y.danadas) : ((conCategoria ? y.categoria : null) ?? y.marca ?? "En el stock")}</small>
        </span>
        <span className="rl-n">{conMiles(buenasDe(y))}</span>
        <span className="rl-es" role="img" aria-label="En el stock">
          <Check aria-hidden className="h-3 w-3" />
        </span>
      </button>
      {items.length > 0 && <MenuAcciones etiqueta={`Más acciones de ${y.prenda}`} items={items} />}
    </li>
  );
}

/** Lo que ya entró: junto por categoría, una fila que se abre, o suelto si se busca, se filtra o se pidió otro orden. */
export function ParteEnElStock<T extends FilaEnElStock>({
  filas,
  categorias,
  suelta,
  viendo,
  recien = null,
  fotos,
  acciones,
  onVer,
  onOtra,
}: {
  /** Ya filtradas y en orden. */
  filas: readonly T[];
  /** Las del envío: su orden es el de los grupos. */
  categorias: readonly Pick<CategoriaDelEnvio, "clave" | "categoria">[];
  suelta: boolean;
  viendo: string | null;
  /** La categoría que acaba de recibir una prenda: se ilumina una vez. */
  recien?: string | null;
  fotos: ReadonlyMap<string, string | null>;
  acciones: (y: T) => ItemMenu[];
  onVer: (clave: string) => void;
  /** «Otra de Blusas». Sin ella, el envío ya no recibe más. */
  onOtra?: (categoria: string) => ReactNode;
}) {
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  // La última prenda mirada cuya categoría ya se abrió sola: así se abre una vez, y no cada vez que se dibuja.
  const [llevada, setLlevada] = useState<string | null>(null);
  const grupos = porCategoria(filas, categorias);
  // Mirar una prenda abre su categoría, pero no la deja clavada: antes seguía abierta mientras se mirara una suya y el toque no la cerraba.
  const deLaVista = categoriaDeLoQueSeMira(grupos, viendo);
  const mirada = deLaVista ? `${viendo}|${deLaVista}` : null;
  if (mirada !== llevada) {
    setLlevada(mirada);
    if (deLaVista && !abiertas.has(deLaVista)) setAbiertas(new Set(abiertas).add(deLaVista));
  }
  if (filas.length === 0) return null;
  const porNombre = new Map(categorias.flatMap((c) => (c.categoria ? [[llano(c.categoria.nombre), c.categoria] as const] : [])));
  const categoriaDe = (y: T): CategoriaDeLaTela => (y.categoria ? (porNombre.get(llano(y.categoria)) ?? { nombre: y.categoria, prefijo: null, familia: null }) : null);
  const fotoDe = (y: T) => (y.productoId ? (fotos.get(y.productoId) ?? null) : null);
  const unidades = filas.reduce((a, y) => a + buenasDe(y), 0);
  const dibujar = (y: T, conCategoria: boolean) => (
    <FilaEnStock key={claveEnElStock(y)} y={y} activa={claveEnElStock(y) === viendo} foto={fotoDe(y)} categoria={categoriaDe(y)} conCategoria={conCategoria} items={acciones(y)} onVer={onVer} />
  );
  if (suelta) return <Parte titulo="En el stock" unidades={unidades} filas={filas} fila={(y) => dibujar(y, true)} guia="recepcion.ya-en-stock" />;
  const alternar = (nombre: string) =>
    setAbiertas((a) => {
      const n = new Set(a);
      if (!n.delete(nombre)) n.add(nombre);
      return n;
    });
  return (
    <section aria-label="En el stock" data-guia="recepcion.ya-en-stock">
      <TituloDeParte titulo="En el stock" unidades={unidades} />
      {grupos.map((g) => {
        const abierta = abiertas.has(g.nombre);
        return (
          <div key={g.nombre} className="rl-cat" data-abierta={abierta ? "" : undefined} data-recien={g.nombre === recien ? "" : undefined}>
            <button type="button" className="rl-cat-f" data-guia="recepcion.categoria-en-stock" aria-expanded={abierta} onClick={() => alternar(g.nombre)}>
              {/* Sin foto (Felipe 2026-12-30): repetía la de su primera prenda y la categoría parecía una prenda más. */}
              <span className="rl-que">
                <b>{g.nombre}</b>
                <small>
                  {conMiles(g.filas.length)} {g.filas.length === 1 ? "modelo" : "modelos"}
                </small>
              </span>
              <span className="rl-n">{conMiles(g.unidades)}</span>
              <ChevronDown aria-hidden className="h-4 w-4" />
            </button>
            {abierta && (
              <div className="rl-cat-d">
                <Filas filas={g.filas} fila={(y) => dibujar(y, false)} pie={g.clave && onOtra?.(g.clave)} />
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
