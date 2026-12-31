"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Ban, Boxes, Check, MessageSquarePlus, Plus, Printer, SearchX, SlidersHorizontal, Tag, Trash2, Undo2 } from "lucide-react";
import { Buscador } from "@/components/ui/Buscador";
import { Boton } from "@/components/ui/campos";
import { DesplegablePildora } from "@/components/ui/FiltrosPildora";
import { BotonLimpiar, FiltroPuesto } from "@/components/ui/FiltrosPuestos";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { esCategoriaPorDefinir } from "@/lib/recepcion-envio-reglas";
import { ID_CAMPO_AGREGAR } from "@/lib/recepcion-conteo-reglas";
import { conservaLaCifra } from "@/lib/recepcion-numero-reglas";
import {
  alTocarOpcion,
  conBuscador,
  filasEnOrden,
  loQueLeFalta,
  marcadasEnLaLista,
  vaSuelta,
  type FilaDeLaLista,
  type FilaEnElStock,
  type ListaDelEnvioRepartida,
  type OpcionDeLaLista,
  type OrdenDeLaLista,
} from "@/lib/recepcion-lista-reglas";
import {
  conMiles,
  contadorDeParada,
  filtrosPuestos,
  hayFiltro,
  idCampoCategoria,
  idCampoParada,
  modeloSeQuita,
  nombreDeParada,
  sePuedeQuitarCategoria,
  SIN_FILTRO,
  tipoDeParada,
  type CategoriaDelEnvio,
  type FiltroDelConteo,
  type ParadaDelConteo,
} from "@/lib/recepcion-modelos-reglas";
import type { SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import { useFilaActivaALaVista } from "../useFilaActivaALaVista";
import { Parte, ParteEnElStock } from "./PartesDeLaLista";
import { Tela } from "./Tela";

// Lo que trae el envío, a la izquierda de la mesa (ADR-0781): «+ Otra prenda», lo que falta terminar arriba y suelto, y lo que ya está en el stock junto por
// categoría. Una fila dice qué prenda es, qué le falta y cuántas son; lo que se le puede hacer va en su «⋯». Medidas: app/estilos/vidrio/recibir-lista.css.

/** Lo que ya entró de una prenda, con su tanda (para corregirla) y sus etiquetas. */
export type EnElStockDeLaMesa = FilaEnElStock & { parada: ParadaDelConteo | null; salida: SalidaDelEnvio | null; etiquetas: string | null };

const categoriaDe = (c: CategoriaDelEnvio) => c.categoria ?? null;
const icono = (Icono: typeof Check) => <Icono aria-hidden className="h-4 w-4" />;

type Acciones = {
  onElegir: (p: ParadaDelConteo) => void;
  /** «Llegaron las 18» o «No llegó nada»: si ya había algo contado, el aviso ofrece deshacerlo. */
  onPoner: (p: ParadaDelConteo, n: number) => void;
  onNota: (p: ParadaDelConteo) => void;
  onQuitar: (p: ParadaDelConteo) => void;
  onQuitarCategoria: (c: CategoriaDelEnvio) => void;
  /** Otra prenda de esa categoría; `null`, de cualquiera. */
  onOtra: (categoria: string | null) => void;
  /** Una categoría que vino sin sus modelos y no llegó. */
  onNoLlego: (c: CategoriaDelEnvio) => void;
};

function FilaDeParada({ f, p, activa, foto, marca, laCuenta, porCorregir, conNota, onElegir, onPoner, onNota, onQuitar, onQuitarCategoria, onOtra }: { f: FilaDeLaLista; p: ParadaDelConteo; activa: boolean; foto: string | null; marca: string | null; laCuenta: string | null; porCorregir: boolean; conNota: boolean } & Acciones) {
  const m = p.modelo;
  const cat = p.grupo.principal.categoria;
  const nombre = nombreDeParada(p);
  // El mismo número que el tablero de tallas (`contadorDeParada`).
  const contadas = contadorDeParada(p);
  // Lo contado sin decir cuál también se quita, como desde su panel.
  const seQuita = m ? modeloSeQuita(m) : true;
  // Una prenda que llegó «por definir» (ADR-0660) no se cuenta hasta decir qué es: la base rechaza el conteo.
  const porDefinir = !!cat && esCategoriaPorDefinir(cat);
  // Lo anotado y todavía sin contar se confirma de un toque, sin ir al contador (reunión del 13-nov, punto 2).
  const llegaron = !porDefinir && !seQuita && m && m.estado === "por-contar" && m.esperadas != null && m.esperadas > 0 ? m.esperadas : null;
  const nueva = tipoDeParada(p) === "nuevo" && !m?.productoId;
  const items: ItemMenu[] = [];
  // También en lo que se marcó «No llegó» por error: es la vuelta de ese toque.
  const todas = llegaron ?? (!porDefinir && m?.estado === "no-llego" && m.esperadas ? m.esperadas : null);
  if (todas != null) items.push({ clave: "llegaron", etiqueta: `Llegaron las ${conMiles(todas)}`, icono: icono(Check), onSelect: () => onPoner(p, todas) });
  if (!porDefinir && m?.anotada && m.enStock === 0 && !(m.contado && contadas === 0)) items.push({ clave: "no-llego", etiqueta: "No llegó nada", icono: icono(Ban), onSelect: () => onPoner(p, 0) });
  items.push({ clave: "nota", etiqueta: "Nota", icono: icono(MessageSquarePlus), onSelect: () => onNota(p) });
  if (cat && !porDefinir) items.push({ clave: "otra", etiqueta: `Otra de ${cat.nombre}`, icono: icono(Plus), onSelect: () => onOtra(f.categoria.clave) });
  if (seQuita) items.push({ clave: "quitar", etiqueta: "Quitar del envío", icono: icono(Trash2), peligro: true, onSelect: () => onQuitar(p) });
  if (f.categoria.paradas.length > 1 && sePuedeQuitarCategoria(f.categoria)) items.push({ clave: "quitar-todo", etiqueta: `Quitar todo ${f.nombre === cat?.nombre ? "" : (cat?.nombre ?? "")}`.trim(), icono: icono(Trash2), peligro: true, onSelect: () => onQuitarCategoria(f.categoria) });
  return (
    <li className="rl-mod-f" data-activa={activa ? "" : undefined}>
      <button
        type="button"
        className="rl-mod"
        data-campo={idCampoParada(p)}
        data-guia="recepcion.fila"
        aria-current={activa ? "true" : undefined}
        // Tocar la fila del modelo que se está contando no corta la cifra a medio escribir: la caja del número se queda con el cursor (`conservaLaCifra`).
        onMouseDown={(e) => {
          if (conservaLaCifra({ filaActiva: activa, numeroAbierto: !!document.activeElement?.matches("input[data-variante]"), botonPrincipal: e.button === 0 })) e.preventDefault();
        }}
        onClick={() => onElegir(p)}
      >
        <Tela foto={foto} categoria={cat} ancho={40} hueca={!m || (!m.productoId && !foto)} />
        <span className="rl-que">
          <b title={nombre}>{nombre}</b>
          <small title={m?.nota ?? undefined}>
            {nueva && contadas === 0 ? "Es nueva" : loQueLeFalta(f, { marca, laCuenta, porCorregir })}
            {(conNota || m?.nota) && <MessageSquarePlus aria-label="Tiene una nota" className="h-3 w-3" />}
          </small>
        </span>
        <span className="rl-n" data-difiere={f.difiere ? "" : undefined}>
          {conMiles(f.n)}
        </span>
        {llegaron == null && <span aria-hidden className="rl-es" data-falta />}
      </button>
      {llegaron != null && (
        <button
          type="button"
          className="rl-llegaron"
          data-guia="recepcion.llegaron"
          aria-label={`Llegaron las ${conMiles(llegaron)} de ${nombre}`}
          title={`Llegaron las ${conMiles(llegaron)}`}
          onClick={(e) => {
            // El ✓ desaparece al tocarlo: el foco pasa al ✓ siguiente (o a su propia fila), para seguir confirmando con el teclado.
            const todos = [...document.querySelectorAll<HTMLButtonElement>(".rl-llegaron")];
            const siguiente = todos[todos.indexOf(e.currentTarget) + 1] ?? null;
            const fila = e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(".rl-mod") ?? null;
            onPoner(p, llegaron);
            requestAnimationFrame(() => (siguiente ?? fila)?.focus());
          }}
        >
          <Check aria-hidden className="h-4 w-4" />
        </button>
      )}
      <MenuAcciones etiqueta={`Más acciones de ${nombre}`} items={items} />
    </li>
  );
}

/** Una categoría que la compra anunció sin decir qué modelos: se dice cuál es, no llegó, o se quita. */
function FilaDeCategoria({ f, onOtra, onNoLlego, onQuitarCategoria }: { f: FilaDeLaLista } & Acciones) {
  const c = f.categoria;
  const items: ItemMenu[] = [{ clave: "cual", etiqueta: "Decir cuál es", icono: icono(Plus), onSelect: () => onOtra(c.clave) }];
  if (!c.hayConteo && c.grupos.some((g) => g.principal.linea)) items.push({ clave: "no-llego", etiqueta: "No llegó nada", icono: icono(Ban), onSelect: () => onNoLlego(c) });
  if (sePuedeQuitarCategoria(c)) items.push({ clave: "quitar", etiqueta: "Quitar del envío", icono: icono(Trash2), peligro: true, onSelect: () => onQuitarCategoria(c) });
  return (
    <li className="rl-mod-f">
      <button type="button" className="rl-mod" data-campo={idCampoCategoria(c.clave)} onClick={() => onOtra(c.clave)}>
        <Tela foto={null} categoria={categoriaDe(c)} ancho={40} hueca />
        <span className="rl-que">
          <b title={f.nombre}>{f.nombre}</b>
          <small>{loQueLeFalta(f, { marca: null })}</small>
        </span>
        <span className="rl-n">{conMiles(f.n)}</span>
        <span aria-hidden className="rl-es" data-falta />
      </button>
      <MenuAcciones etiqueta={`Más acciones de ${f.nombre}`} items={items} />
    </li>
  );
}

export function ListaDeLaMesa({
  categorias,
  lista,
  enStock,
  modelos,
  enFoco,
  buscando,
  viendo,
  recien,
  fotos,
  tomadas,
  marcaDe,
  laCuenta,
  tieneNota,
  porCorregir,
  filtro,
  orden,
  opciones,
  veExistencias,
  onVerSolo,
  onElegirPrimero,
  onVer,
  onCorregir,
  onEtiquetas,
  cierre,
  cerrarEsLoQueToca,
  ...acciones
}: {
  /** Todas las del envío: el orden y la clave de cada grupo de «En el stock» salen de aquí, no de lo que deja el filtro. */
  categorias: readonly CategoriaDelEnvio[];
  /** Lo que se ve de lo que falta y de lo que no llegó, ya filtrado. */
  lista: ListaDelEnvioRepartida;
  /** Lo que se ve de lo que ya entró, ya filtrado y en orden. */
  enStock: readonly EnElStockDeLaMesa[];
  /** Cuántos modelos tiene el envío entero: con pocos no hace falta buscar. */
  modelos: number;
  /** La parada que se tiene en la mano (`null` si se está mirando una que ya entró). */
  enFoco: string | null;
  /** «Otra prenda» está abierta al lado. */
  buscando: boolean;
  viendo: string | null;
  /** La categoría que acaba de recibir una prenda: se ilumina una vez. */
  recien: string | null;
  fotos: ReadonlyMap<string, string | null>;
  /** La foto que se tomó al contar algo que todavía no es prenda, por parada. */
  tomadas: ReadonlyMap<string, string>;
  marcaDe: (p: ParadaDelConteo) => string | null;
  laCuenta: (p: ParadaDelConteo) => string | null;
  tieneNota: (p: ParadaDelConteo) => boolean;
  /** Volvió del stock con «Corregir» y espera su cambio. */
  porCorregir: (p: ParadaDelConteo) => boolean;
  filtro: FiltroDelConteo;
  orden: OrdenDeLaLista;
  opciones: readonly OpcionDeLaLista[];
  /** Quien no ve Existencias no recibe el enlace que lleva allá. */
  veExistencias: boolean;
  onVerSolo: (filtro: FiltroDelConteo, orden: OrdenDeLaLista) => void;
  /** Enter en el buscador: a contar lo primero que se encontró. */
  onElegirPrimero: () => void;
  onVer: (clave: string) => void;
  onCorregir: (s: SalidaDelEnvio) => void;
  /** «Elegir etiquetas» de una que ya entró. */
  onEtiquetas: (y: EnElStockDeLaMesa) => void;
  /** «Cerrar envío», al pie en el celular (en la computadora está en la cabecera). */
  cierre: ReactNode;
  /** Ya no queda nada por contar: el negro es «Cerrar envío». */
  cerrarEsLoQueToca: boolean;
} & Acciones) {
  const router = useRouter();
  const caja = useFilaActivaALaVista<HTMLDivElement>(enFoco, viendo);
  const puestos = filtrosPuestos(filtro);
  const nada = lista.porTerminar.length + lista.noLlegaron.length + enStock.length === 0;

  const fila = (f: FilaDeLaLista) =>
    f.parada ? (
      <FilaDeParada
        key={f.clave}
        f={f}
        p={f.parada}
        activa={f.clave === enFoco}
        foto={(f.parada.modelo?.productoId ? fotos.get(f.parada.modelo.productoId) : null) ?? tomadas.get(f.clave) ?? null}
        marca={marcaDe(f.parada)}
        laCuenta={laCuenta(f.parada)}
        conNota={tieneNota(f.parada)}
        porCorregir={porCorregir(f.parada)}
        {...acciones}
      />
    ) : (
      <FilaDeCategoria key={f.clave} f={f} {...acciones} />
    );
  const accionesDeLoQueEntro = (y: EnElStockDeLaMesa): ItemMenu[] => {
    const { salida, etiquetas, parada, prenda } = y;
    const items: ItemMenu[] = [];
    if (parada) items.push({ clave: "nota", etiqueta: "Nota", icono: icono(MessageSquarePlus), onSelect: () => acciones.onNota(parada) });
    if (etiquetas) items.push({ clave: "etiquetas", etiqueta: "Imprimir etiquetas", icono: icono(Printer), onSelect: () => router.push(etiquetas) });
    if (etiquetas) items.push({ clave: "elegir-etiquetas", etiqueta: "Elegir etiquetas", icono: icono(Tag), onSelect: () => onEtiquetas(y) });
    if (salida) items.push({ clave: "corregir", etiqueta: "Corregir", icono: icono(Undo2), onSelect: () => onCorregir(salida) });
    else if (veExistencias) items.push({ clave: "ajustar", etiqueta: "Ajustar stock", icono: icono(Boxes), onSelect: () => router.push(`/inventario?q=${encodeURIComponent(prenda)}`) });
    return items;
  };
  const alBuscar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !filtro.texto.trim()) return;
    e.preventDefault();
    onElegirPrimero();
  };

  return (
    <section className="rc-panel rl-lista" aria-label="Lo que trae el envío">
      <div className="rl-cab">
        <Boton type="button" peso="fantasma" className="rl-otra" data-activa={buscando ? "" : undefined} data-guia="recepcion.agregar" data-campo={categorias.length === 0 ? ID_CAMPO_AGREGAR : undefined} onClick={() => acciones.onOtra(null)}>
          <span className="inline-flex items-center gap-2">
            <Plus aria-hidden className="h-4 w-4" />
            Otra prenda
          </span>
        </Boton>
        {(conBuscador(modelos) || hayFiltro(filtro)) && (
          <div className="rl-busca">
            <Buscador
              atajo
              valor={filtro.texto}
              onCambio={(texto) => onVerSolo({ ...filtro, texto }, orden)}
              onKeyDown={alBuscar}
              etiqueta="Buscar una prenda de este envío por nombre, código, categoría o marca"
              placeholder="Buscar en este envío" // sugerir-fijo: dice dónde busca, no depende de nada elegido antes
              guia="recepcion.buscar"
            />
            <div className="rp-filtros rl-filtros" data-puestos={puestos > 0 ? "" : undefined} data-guia="recepcion.filtros">
              <DesplegablePildora
                icono={SlidersHorizontal}
                etiqueta="Filtrar y ordenar"
                opciones={opciones}
                anchoMinimo={290}
                varias={{
                  valores: marcadasEnLaLista(filtro, orden),
                  // Lo que se tocó, solo: qué queda puesto lo decide `alTocarOpcion` (de cada apartado, una).
                  alternar: (_, valor) => [valor],
                  onValores: ([valor]) => {
                    if (!valor) return onVerSolo({ ...SIN_FILTRO, texto: filtro.texto }, orden);
                    const r = alTocarOpcion(filtro, orden, valor);
                    onVerSolo(r.filtro, r.orden);
                  },
                }}
              />
              {puestos > 0 && (
                <span aria-hidden className="rp-filtros-n">
                  {puestos}
                </span>
              )}
            </div>
          </div>
        )}
        {puestos > 0 && (
          <div className="rl-puestos">
            {marcadasEnLaLista(filtro, orden)
              .filter((v) => !v.startsWith("orden:"))
              .map((v) => {
                const texto = opciones.find((o) => o.valor === v)?.texto ?? "Un filtro";
                return (
                  <FiltroPuesto
                    key={v}
                    etiqueta={`Quitar ${texto}`}
                    onQuitar={() => {
                      const r = alTocarOpcion(filtro, orden, v);
                      onVerSolo(r.filtro, r.orden);
                    }}
                  >
                    {texto}
                  </FiltroPuesto>
                );
              })}
            {puestos > 1 && <BotonLimpiar onClick={() => onVerSolo({ ...SIN_FILTRO, texto: filtro.texto }, orden)}>Limpiar filtros</BotonLimpiar>}
          </div>
        )}
      </div>

      <div ref={caja} className="rl-corre scroll-cayla" data-guia="recepcion.categorias">
        {nada ? (
          hayFiltro(filtro) ? (
            <div className="rl-vacio">
              <SearchX aria-hidden className="h-5 w-5" />
              <span>Ninguna prenda así</span>
              <button type="button" className="btn-cayla btn-enlace" onClick={() => onVerSolo(SIN_FILTRO, orden)}>
                Ver todo
              </button>
            </div>
          ) : (
            <div className="rl-vacio">
              <span>Saca la primera prenda de la caja</span>
            </div>
          )
        ) : (
          <>
            <Parte titulo="Por terminar" unidades={lista.faltan} filas={filasEnOrden(lista.porTerminar, orden)} fila={fila} guia="recepcion.por-terminar" />
            <ParteEnElStock
              filas={enStock}
              categorias={categorias}
              suelta={vaSuelta(filtro, orden)}
              viendo={viendo}
              recien={recien}
              fotos={fotos}
              acciones={accionesDeLoQueEntro}
              onVer={onVer}
              onOtra={(clave) => (
                <button type="button" className="btn-cayla btn-enlace rl-mas-m" onClick={() => acciones.onOtra(clave)}>
                  <Plus aria-hidden className="h-4 w-4" />
                  Otra de {categorias.find((c) => c.clave === clave)?.categoria?.nombre ?? "esta categoría"}
                </button>
              )}
            />
            <Parte titulo="No llegaron" unidades={0} filas={filasEnOrden(lista.noLlegaron, orden)} fila={fila} />
          </>
        )}
      </div>

      <div className="rl-pie">
        {cierre}
        <Boton type="button" peso={cerrarEsLoQueToca ? "fantasma" : "primario"} data-guia="recepcion.agregar" onClick={() => acciones.onOtra(null)}>
          <span className="inline-flex items-center gap-2">
            <Plus aria-hidden className="h-4 w-4" />
            Otra prenda
          </span>
        </Boton>
      </div>
    </section>
  );
}
