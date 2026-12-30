"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, Boxes, FileText, ListChecks, SearchX, Tag } from "lucide-react";
import { Buscador } from "@/components/ui/Buscador";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { buscarEnElCerrado, type FilaDelCerrado, type LoQueNoCuadro, type PorHacer } from "@/lib/recepcion-cerrado-reglas";
import type { LineaParaContar } from "@/lib/recepcion-conteo-reglas";
import { conBuscador, enElStockQueSeVe, ordenDeFabrica, vaSuelta, type FilaEnElStock } from "@/lib/recepcion-lista-reglas";
import { conMiles, SIN_FILTRO, type CategoriaDelEnvio } from "@/lib/recepcion-modelos-reglas";
import type { SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import { Parte, ParteEnElStock } from "./PartesDeLaLista";
import { Tela } from "./Tela";

// Lo que trajo un envío ya cerrado, a la izquierda de la mesa (ADR-0781): la misma lista de cuando se contaba, sin lo que agrega ni quita. Lo que queda por
// terminar, lo que entró y lo que no llegó. Medidas: app/estilos/vidrio/recibir-lista.css.

/** Lo que ya entró de una prenda, con su tanda, sus etiquetas y las líneas por las que entró. */
export type EnElStockDelCerrado = FilaEnElStock & { salida: SalidaDelEnvio | null; etiquetas: string | null; bajar: string | null; /** Las líneas por las que entró: de ahí sale lo que anotó Compras. */ deLineas: readonly LineaParaContar[] };

const icono = (Icono: typeof Boxes) => <Icono aria-hidden className="h-4 w-4" />;
const deCompras = (lineas: readonly (LineaParaContar | null | undefined)[]) => lineas.some((l) => l?.linea);

function Fila({ f, n, dice, difiere = false, foto, items, onTocar }: { f: FilaDelCerrado; n: number; dice: string; difiere?: boolean; foto: string | null; items: ItemMenu[]; onTocar?: () => void }) {
  const dentro: ReactNode = (
    <>
      <Tela foto={foto} categoria={f.categoria} ancho={40} hueca={!f.productoId} />
      <span className="rl-que">
        <b title={f.nombre}>{f.nombre}</b>
        <small>{dice}</small>
      </span>
      <span className="rl-n" data-difiere={difiere ? "" : undefined}>
        {conMiles(n)}
      </span>
      <span aria-hidden className="rl-es" data-falta />
    </>
  );
  return (
    <li className="rl-mod-f">
      {onTocar ? (
        <button type="button" className="rl-mod" onClick={onTocar}>
          {dentro}
        </button>
      ) : (
        <div className="rl-mod">{dentro}</div>
      )}
      {items.length > 0 && <MenuAcciones etiqueta={`Más acciones de ${f.nombre}`} items={items} />}
    </li>
  );
}

export function ListaDelCerrado({
  porTerminar,
  enStock,
  noLlegaron,
  categorias,
  fotos,
  viendo,
  veExistencias,
  onHacer,
  onVer,
  onEtiquetas,
  onCompras,
}: {
  porTerminar: readonly PorHacer[];
  enStock: readonly EnElStockDelCerrado[];
  noLlegaron: readonly LoQueNoCuadro[];
  categorias: readonly Pick<CategoriaDelEnvio, "clave" | "categoria">[];
  fotos: ReadonlyMap<string, string | null>;
  viendo: string | null;
  /** Quien no ve Existencias no recibe el enlace que lleva allá. */
  veExistencias: boolean;
  onHacer: (p: PorHacer) => void;
  onVer: (clave: string) => void;
  onEtiquetas: (y: EnElStockDelCerrado) => void;
  onCompras: (f: FilaDelCerrado, lineas: readonly LineaParaContar[]) => void;
}) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const filtro = { ...SIN_FILTRO, texto };
  const orden = ordenDeFabrica(enStock.length);
  const faltan = buscarEnElCerrado(porTerminar, texto);
  const entraron = enElStockQueSeVe(enStock, filtro, orden, []);
  const no = buscarEnElCerrado(noLlegaron, texto);
  const fotoDe = (f: FilaDelCerrado) => (f.productoId ? (fotos.get(f.productoId) ?? null) : null);
  const suma = (filas: readonly { cantidad: number }[]) => filas.reduce((a, f) => a + f.cantidad, 0);
  const verCompra = (f: FilaDelCerrado, lineas: readonly LineaParaContar[]): ItemMenu[] =>
    deCompras(lineas) ? [{ clave: "compras", etiqueta: "Lo que anotó Compras", icono: icono(FileText), onSelect: () => onCompras(f, lineas) }] : [];
  const accionesDe = (y: EnElStockDelCerrado): ItemMenu[] => [
    ...verCompra({ clave: y.prenda, nombre: y.prenda, marca: y.marca, categoria: categorias.find((c) => c.categoria?.nombre === y.categoria)?.categoria ?? null, productoId: y.productoId }, y.deLineas),
    ...(y.etiquetas ? [{ clave: "etiquetas", etiqueta: "Elegir etiquetas", icono: icono(Tag), onSelect: () => onEtiquetas(y) }] : []),
    ...(y.bajar ? [{ clave: "bajar", etiqueta: "Bajar al piso", icono: icono(ArrowDownToLine), onSelect: () => router.push(y.bajar as string) }] : []),
    ...(veExistencias ? [{ clave: "ajustar", etiqueta: "Ajustar stock", icono: icono(Boxes), onSelect: () => router.push(`/inventario?q=${encodeURIComponent(y.prenda)}`) }] : []),
  ];
  const buscar = conBuscador(porTerminar.length + enStock.length + noLlegaron.length);
  const nada = faltan.length + entraron.length + no.length === 0;
  return (
    <section className="rc-panel rl-lista" aria-label="Lo que trajo el envío">
      {buscar && (
        <div className="rl-cab">
          <div className="rl-busca">
            <Buscador
              atajo
              valor={texto}
              onCambio={setTexto}
              etiqueta="Buscar una prenda de este envío por nombre, categoría o marca"
              placeholder="Buscar en este envío" // sugerir-fijo: dice dónde busca, no depende de nada elegido antes
              guia="recepcion.buscar"
            />
          </div>
        </div>
      )}
      <div className="rl-corre scroll-cayla">
        <Parte
          titulo="Por terminar"
          unidades={suma(faltan)}
          filas={faltan}
          guia="recepcion.por-terminar"
          fila={(p) => {
            const linea = p.linea ? [p.linea] : [];
            return (
              <Fila
                key={p.clave}
                f={p}
                n={p.cantidad}
                dice={p.falta}
                foto={fotoDe(p)}
                onTocar={() => onHacer(p)}
                items={[{ clave: "hacer", etiqueta: "Hacer ahora", icono: icono(ListChecks), onSelect: () => onHacer(p) }, ...verCompra(p, linea)]}
              />
            );
          }}
        />
        <ParteEnElStock filas={entraron} categorias={categorias} suelta={vaSuelta(filtro, orden)} viendo={viendo} fotos={fotos} acciones={accionesDe} onVer={onVer} />
        <Parte
          titulo="No llegaron"
          unidades={suma(no)}
          filas={no}
          fila={(f) => {
            const lineas = f.linea ? [f.linea] : [];
            const compra = verCompra(f, lineas);
            return <Fila key={f.clave} f={f} n={0} difiere dice={f.causa} foto={fotoDe(f)} onTocar={compra.length > 0 ? () => onCompras(f, lineas) : undefined} items={compra} />;
          }}
        />
        {nada && (
          <p className="rl-vacio">
            {texto.trim() ? (
              <>
                <SearchX aria-hidden className="h-5 w-5" />
                Ninguna prenda así
                <button type="button" className="btn-cayla btn-enlace" onClick={() => setTexto("")} /* unificar-fijo: vacía el buscador, no borra nada guardado */>
                  Borrar la búsqueda
                </button>
              </>
            ) : (
              "No se contó ninguna prenda"
            )}
          </p>
        )}
      </div>
    </section>
  );
}
