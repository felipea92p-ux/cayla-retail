"use client";

import { useMemo, useState, type ReactNode, type Ref } from "react";
import { Banknote, Check, ChevronDown, History, ReceiptText, SearchX, SlidersHorizontal, Tag, TriangleAlert, Truck } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Boton } from "@/components/ui/campos";
import { Buscador } from "@/components/ui/Buscador";
import { Chip } from "@/components/ui/Chip";
import { DesplegablePildora } from "@/components/ui/FiltrosPildora";
import { BotonLimpiar, FiltroPuesto } from "@/components/ui/FiltrosPuestos";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { Vacio } from "@/components/ui/Vacio";
import { BotonVerMas } from "@/components/ui/VerMas";
import {
  POR_VEZ,
  cortar,
  diasPlegados,
  filtrarEnviosMios,
  filtrarMovimientos,
  filtrarRondas,
  filtrosDeEnvios,
  filtrosDeMovimientos,
  filtrosDeRondas,
  nombreDelFiltro,
  porDia,
  type DiaDeCompras,
  type EntradaRonda,
  type FilaDeEnvioMio,
  type FilaDeRonda,
  type FilaMovimiento,
  type OpcionDeFiltro,
  type VistaDeLaLista,
} from "@/lib/mis-compras-lista-reglas";
import { prendasDichas, type Voz } from "@/lib/mis-compras-portada-reglas";
import type { EnvioMio } from "@/lib/mis-envios-reglas";
import { partesDelModelo, proveedorEnElNombre, type ModeloPorDefinir } from "@/lib/por-definir-reglas";
import type { MovimientoCompradora } from "@/lib/mi-plata-reglas";
import { EtiquetaDeEnvio, PapelDeCompra } from "./EtiquetaBolsa";
import { ICONO_GASTO } from "./iconos";

// La lista única de Mis compras (ADR-0782, docs/maquetas/mis-compras-mesa-2026-12): lo de esta ronda por día, los envíos, las rondas anteriores y las
// prendas por completar, en UNA tarjeta con pestañas. Antes eran tres pantallas («Mis envíos», «Historial de rondas») y una columna. Qué dice cada
// fila, cómo se busca y cómo se filtra lo decide lib/mis-compras-lista-reglas.ts; las hojas que abren son las de siempre.

/** Lo que se abre al tocar una fila; la portada tiene la hoja. */
export type QueSeAbre =
  | { que: "movimiento"; m: MovimientoCompradora }
  | { que: "envio"; e: EnvioMio }
  | { que: "ronda"; e: EntradaRonda }
  | { que: "definir"; modelo: ModeloPorDefinir };
type Abrir = (que: QueSeAbre, origen: HTMLElement) => void;

const BUSCA: Record<Exclude<VistaDeLaLista, "definir">, { ejemplo: string; etiqueta: string }> = {
  ronda: { ejemplo: "Marca, proveedor o sticker", etiqueta: "Buscar en lo anotado por marca, proveedor o sticker" },
  envios: { ejemplo: "Código, tienda o sticker", etiqueta: "Buscar un envío por código, tienda o sticker" },
  rondas: { ejemplo: "Número o fecha", etiqueta: "Buscar una ronda por número o fecha" },
};
const CUENTA: Record<VistaDeLaLista, { uno: string; varios: string }> = {
  ronda: { uno: "movimiento", varios: "movimientos" },
  envios: { uno: "envío", varios: "envíos" },
  rondas: { uno: "ronda", varios: "rondas" },
  definir: { uno: "prenda", varios: "prendas" },
};

export type PestanaDeLaLista = { clave: VistaDeLaLista; etiqueta: string; conteo: number | undefined; guia: string };
export type EstadoDeLaLista = { vista: VistaDeLaLista; filtros: string[]; q: string };

export function ListaDeMisCompras({
  estado,
  onEstado,
  pestanas,
  movimientos,
  conRonda,
  envios,
  rondaId,
  stickers,
  rondas,
  porDefinir,
  hoy,
  voz,
  onAbrir,
  ref,
}: {
  estado: EstadoDeLaLista;
  onEstado: (cambio: Partial<EstadoDeLaLista>) => void;
  pestanas: PestanaDeLaLista[];
  movimientos: readonly FilaMovimiento[];
  conRonda: boolean;
  /** `null`: no se pudieron leer, y se dice. */
  envios: readonly FilaDeEnvioMio[] | null;
  rondaId: string | null;
  stickers: ReadonlyMap<string, readonly string[]>;
  rondas: readonly FilaDeRonda[];
  porDefinir: readonly ModeloPorDefinir[];
  hoy: string;
  voz: Voz;
  onAbrir: Abrir;
  ref?: Ref<HTMLElement>;
}) {
  const { vista, filtros, q } = estado;
  const opciones: OpcionDeFiltro[] = useMemo(
    () => (vista === "ronda" ? filtrosDeMovimientos(movimientos) : vista === "envios" ? filtrosDeEnvios(envios ?? [], rondaId) : vista === "rondas" ? filtrosDeRondas(rondas) : []),
    [vista, movimientos, envios, rondaId, rondas],
  );
  const buscando = q.trim() !== "" || filtros.length > 0;
  const nada = (texto: string, icono: ReactNode) =>
    buscando ? <Vacio icono={<SearchX aria-hidden />} titulo={q.trim() ? `Nada con «${q.trim()}»` : "Nada con esos filtros"} /> : <Vacio icono={icono} titulo={texto} />;

  let filas: ReactNode;
  if (vista === "envios") {
    const lista = filtrarEnviosMios(envios ?? [], filtros, q, rondaId, stickers);
    filas =
      envios === null ? (
        <div className="p-4">
          <Aviso tono="atencion" titulo={voz.tuya ? "No se pudieron leer tus envíos" : "No se pudieron leer sus envíos"}>
            Recarga la página en un momento. Lo demás sí está al día.
          </Aviso>
        </div>
      ) : lista.length > 0 ? (
        <DeADoce key={`${q}|${filtros.join()}`} filas={lista} fila={(f) => <FilaDeEnvio key={f.e.id} f={f} onAbrir={onAbrir} />} />
      ) : (
        nada("Aquí salen los envíos que mandes a las tiendas", <Truck aria-hidden />)
      );
  } else if (vista === "rondas") {
    const lista = filtrarRondas(rondas, filtros, q);
    filas =
      lista.length > 0 ? (
        <DeADoce
          key={`${q}|${filtros.join()}`}
          filas={lista}
          fila={(f) => (f.tipo === "ronda" ? <FilaRonda key={f.clave} f={f} onAbrir={onAbrir} /> : <FilaDelMovimiento key={f.clave} f={f.fila} conFecha onAbrir={onAbrir} />)}
        />
      ) : (
        nada(voz.tuya ? "Tus rondas cerradas quedan aquí" : "Sus rondas cerradas quedan aquí", <History aria-hidden />)
      );
  } else if (vista === "definir") {
    filas = (
      <>
        <p className="mcs-intro">Falta decir qué es o a cuánto se vende. Si no lo sabes, lo completa Compras o la tienda.</p>
        <DeADoce filas={porDefinir} fila={(m) => <FilaPorDefinir key={m.ids.join(",")} m={m} onAbrir={onAbrir} />} />
      </>
    );
  } else {
    const lista = filtrarMovimientos(movimientos, filtros, q);
    filas = lista.length > 0 ? <PorDias key={buscando ? "busca" : "todo"} dias={porDia(lista, hoy)} buscando={buscando} voz={voz} onAbrir={onAbrir} /> : nada("Lo que anotes sale aquí", <ReceiptText aria-hidden />);
  }

  return (
    <section ref={ref} className="mcs-lista" aria-label={conRonda ? "Lo de la ronda y lo de antes" : "Lo de antes"}>
      <div className="mcs-herr">
        <div className="min-w-0 max-w-full" data-guia="mi-plata.pestanas">
          <SegmentoDeslizante
            forma="modo"
            etiqueta="Qué ver"
            valor={vista}
            onCambio={(v) => onEstado({ vista: v as VistaDeLaLista, filtros: [], q: "" })}
            opciones={pestanas}
          />
        </div>
        {vista !== "definir" && (
          <div className="mcs-busca">
            <Buscador
              valor={q}
              onCambio={(v) => onEstado({ q: v })}
              placeholder={BUSCA[vista].ejemplo}
              etiqueta={BUSCA[vista].etiqueta}
              guia="mi-plata.buscar"
            />
            {opciones.length > 0 && (
              <div className="mcs-filtros" data-guia="mi-plata.filtro">
                <DesplegablePildora
                  icono={SlidersHorizontal}
                  etiqueta="Filtros"
                  opciones={opciones}
                  queCuenta={CUENTA[vista]}
                  anchoMinimo={290}
                  varias={{ valores: filtros, onValores: (f) => onEstado({ filtros: f }) }}
                />
                {filtros.length > 0 && (
                  <span aria-hidden className="mcs-filtros-n">
                    {filtros.length}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {filtros.length > 0 && (
        <div className="mcs-puestos">
          {filtros.map((f) => (
            <FiltroPuesto key={f} onQuitar={() => onEstado({ filtros: filtros.filter((x) => x !== f) })} etiqueta={`Quitar ${nombreDelFiltro(f)}`}>
              {nombreDelFiltro(f)}
            </FiltroPuesto>
          ))}
          <BotonLimpiar onClick={() => onEstado({ filtros: [] })}>Limpiar filtros</BotonLimpiar>
        </div>
      )}
      <div data-guia={vista === "ronda" ? "mi-plata.hoy" : vista === "envios" ? "mi-plata.envios" : vista === "rondas" ? "mi-plata.antes" : "mi-plata.por-definir"}>{filas}</div>
    </section>
  );
}

/** Una lista que se ve de a doce. */
function DeADoce<T>({ filas, fila }: { filas: readonly T[]; fila: (f: T) => ReactNode }) {
  const [cuantas, setCuantas] = useState(POR_VEZ);
  const { ver, quedan } = cortar(filas, cuantas);
  return (
    <>
      <ul>{ver.map(fila)}</ul>
      <VerMas quedan={quedan} onMas={() => setCuantas((n) => n + POR_VEZ)} />
    </>
  );
}

function VerMas({ quedan, onMas }: { quedan: number; onMas: () => void }) {
  if (quedan === 0) return null;
  return <BotonVerMas abierto={false} onCambiar={onMas} texto={quedan > POR_VEZ ? `Ver ${POR_VEZ} más de ${quedan}` : `Ver ${quedan} más`} />;
}

function PorDias({ dias, buscando, voz, onAbrir }: { dias: DiaDeCompras[]; buscando: boolean; voz: Voz; onAbrir: Abrir }) {
  // Lo que la persona abrió o plegó; lo que no tocó sigue como nace. Buscando, todo abierto: lo que se busca no puede quedar escondido.
  const [tocados, setTocados] = useState<Record<string, boolean>>({});
  const nacen = buscando ? [] : diasPlegados(dias);
  return (
    <ul>
      {dias.map((d) => {
        const abierto = tocados[d.fecha] ?? !nacen.includes(d.fecha);
        return (
          <li key={d.fecha}>
            <button type="button" className="mcs-dia" aria-expanded={abierto} aria-controls={`dia-${d.fecha}`} onClick={() => setTocados((t) => ({ ...t, [d.fecha]: !abierto }))}>
              <ChevronDown aria-hidden />
              <b>{d.nombre}</b>
              <span>{d.resumen}</span>
              {d.salio && (
                <strong>
                  <span className="sr-only">Salió </span>
                  {d.salio}
                </strong>
              )}
            </button>
            {abierto && (
              <div id={`dia-${d.fecha}`}>
                <DeADoce
                  filas={d.filas}
                  fila={(f) => (f.tipo === "una" ? <FilaDelMovimiento key={f.clave} f={f.fila} onAbrir={onAbrir} /> : <PlatasJuntas key={f.clave} filas={f.filas} total={f.total} voz={voz} onAbrir={onAbrir} />)}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Tres platas o más del mismo día, en una sola fila que se abre. */
function PlatasJuntas({ filas, total, voz, onAbrir }: { filas: readonly FilaMovimiento[]; total: string; voz: Voz; onAbrir: Abrir }) {
  const [abiertas, setAbiertas] = useState(false);
  return (
    <>
      <li>
        <div className="mcs-fila" data-de="movimiento">
          <span className="mcs-icono">
            <span className="mcs-moneda">
              <Banknote aria-hidden />
            </span>
          </span>
          <span className="mcs-que">
            <button type="button" className="mcs-nombre" aria-expanded={abiertas} onClick={() => setAbiertas((x) => !x)}>
              {voz.tuya ? "Te" : "Le"} dieron plata {filas.length} veces
            </button>
            <span className="mcs-sub">{abiertas ? "Toca para juntarlas" : "Toca para verlas"}</span>
          </span>
          <span className="mcs-cuando" />
          <span className="mcs-va" />
          <span className="mcs-monto" data-entra>
            <b>{total}</b>
          </span>
        </div>
      </li>
      {abiertas && filas.map((f) => <FilaDelMovimiento key={f.clave} f={f} onAbrir={onAbrir} />)}
    </>
  );
}

/** Una compra, un gasto o una plata. `conFecha`: fuera de su día (la plata anotada entre dos rondas). */
function FilaDelMovimiento({ f, conFecha = false, onAbrir }: { f: FilaMovimiento; conFecha?: boolean; onAbrir: Abrir }) {
  const { m } = f;
  const Icono = m.tipo === "gasto" && m.icono !== "compra" && m.icono !== "plata" ? ICONO_GASTO[m.icono] : Banknote;
  return (
    <li>
      <div className="mcs-fila" data-de={conFecha ? "ronda" : "movimiento"}>
        <span className="mcs-icono">
          {m.tipo === "compra" ? (
            <PapelDeCompra conFoto={f.conFoto} />
          ) : (
            <span className="mcs-moneda">
              <Icono aria-hidden />
            </span>
          )}
        </span>
        <span className="mcs-que">
          <button type="button" className="mcs-nombre" aria-haspopup="dialog" onClick={(e) => onAbrir({ que: "movimiento", m }, e.currentTarget)}>
            {f.titulo}
          </button>
          {f.detalle && <span className="mcs-sub">{f.detalle}</span>}
        </span>
        <span className="mcs-cuando">
          {conFecha ? f.dia : f.cuantas}
          {f.adonde && <span className="mcs-sub">{f.adonde}</span>}
        </span>
        <span className="mcs-va">
          {f.stickers.length > 0 && (
            <span className="mcs-stickers">
              {f.stickers.slice(0, 3).map((s) => (
                <span key={s.texto} data-salio={s.salio || undefined} title={s.salio ? "Ya salió" : "Falta mandar"}>
                  <span className="sr-only">Sticker </span>
                  {s.texto}
                </span>
              ))}
              {f.stickers.length > 3 && <em className="mcs-sub">y {f.stickers.length - 3} más</em>}
            </span>
          )}
          {f.faltaMandar && <Chip tono="ambar">Falta mandar</Chip>}
          {f.porConfirmar && <Chip tono="pizarra">Compras la confirma</Chip>}
        </span>
        <span className="mcs-monto" data-entra={m.entra || undefined}>
          <b>{f.monto}</b>
          {f.saldo && <span className="mcs-sub">{f.saldo}</span>}
        </span>
      </div>
    </li>
  );
}

function FilaDeEnvio({ f, onAbrir }: { f: FilaDeEnvioMio; onAbrir: Abrir }) {
  const { e } = f;
  return (
    <li>
      <div className="mcs-fila" data-de="envio">
        <span className="mcs-icono">
          <EtiquetaDeEnvio sigla={f.sigla} prendas={e.prendas} />
        </span>
        <span className="mcs-que">
          <button type="button" className="mcs-nombre" aria-haspopup="dialog" onClick={(ev) => onAbrir({ que: "envio", e }, ev.currentTarget)}>
            {f.tienda}
            <span className="sr-only">, {prendasDichas(e.prendas)}</span>
          </button>
          <span className="mcs-sub tabular-nums">{e.numero}</span>
        </span>
        <span className="mcs-cuando">
          {f.salio}
          <span className="mcs-sub">{f.fardos}</span>
        </span>
        <span className="mcs-va">
          {f.aviso ? (
            <span className="mcs-aviso">
              <TriangleAlert aria-hidden />
              {f.aviso}
            </span>
          ) : f.contando ? (
            <>
              <BarraAvance pct={f.contando.pct} tono="ambar" decorativa />
              <span>{f.contando.texto}</span>
            </>
          ) : (
            <Chip tono={f.estado.tono}>
              {e.estado === "cerrado" && <Check aria-hidden />}
              {f.estado.texto}
            </Chip>
          )}
        </span>
        <span className="mcs-boton" data-ver>
          <Boton type="button" peso="discreto" aria-haspopup="dialog" aria-label={`Ver ${e.numero}`} onClick={(ev) => onAbrir({ que: "envio", e }, ev.currentTarget)}>
            Ver
          </Boton>
        </span>
      </div>
    </li>
  );
}

function FilaRonda({ f, onAbrir }: { f: Extract<FilaDeRonda, { tipo: "ronda" }>; onAbrir: Abrir }) {
  return (
    <li>
      <div className="mcs-fila" data-de="ronda">
        <span className="mcs-icono">
          <span className="mcs-hueco">
            <History aria-hidden />
          </span>
        </span>
        <span className="mcs-que">
          <button type="button" className="mcs-nombre" aria-haspopup="dialog" onClick={(ev) => onAbrir({ que: "ronda", e: f.e }, ev.currentTarget)}>
            {f.titulo}
          </button>
          <span className="mcs-sub tabular-nums">{f.codigo}</span>
        </span>
        <span className="mcs-cuando">
          {f.compras}
          {f.prendas && <span className="mcs-sub">{f.prendas}</span>}
        </span>
        <span className="mcs-va">
          {f.enRevision ? <Chip tono="pizarra">Compras la revisa</Chip> : f.cierre && <span>{f.cierre}</span>}
        </span>
        <span className="mcs-monto">
          <b>{f.monto}</b>
        </span>
      </div>
    </li>
  );
}

function FilaPorDefinir({ m, onAbrir }: { m: ModeloPorDefinir; onAbrir: Abrir }) {
  // El proveedor se calla si ya está en el nombre («Chompas navideñas Temu»).
  const partes = partesDelModelo(m).filter((d) => d !== m.proveedor || !proveedorEnElNombre(m));
  return (
    <li>
      <div className="mcs-fila" data-de="definir">
        <span className="mcs-icono">
          <span className="mcs-hueco">
            <Tag aria-hidden />
          </span>
        </span>
        <span className="mcs-que">
          <button type="button" className="mcs-nombre" aria-haspopup="dialog" onClick={(ev) => onAbrir({ que: "definir", modelo: m }, ev.currentTarget)}>
            {m.nombre}
          </button>
          {partes.length > 0 && <span className="mcs-sub">{partes.join(", ")}</span>}
        </span>
        <span className="mcs-cuando">{prendasDichas(m.cantidad)}</span>
        <span className="mcs-va">
          {m.categoriaPorDefinir && <Chip tono="ambar">Sin categoría</Chip>}
          {m.precioPorDefinir && <Chip tono="ambar">Sin precio</Chip>}
        </span>
        <span className="mcs-boton">
          <Boton type="button" aria-haspopup="dialog" aria-label={`Completar ${m.nombre}`} onClick={(ev) => onAbrir({ que: "definir", modelo: m }, ev.currentTarget)}>
            Completar
          </Boton>
        </span>
      </div>
    </li>
  );
}
