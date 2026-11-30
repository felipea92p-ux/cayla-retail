"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronRight, HandCoins, SearchX } from "lucide-react";
import { Buscador } from "@/components/ui/Buscador";
import { Chip } from "@/components/ui/Chip";
import { Encabezado, Tabla, celda, fila, type Columna } from "@/components/ui/Tabla";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Vacio } from "@/components/ui/Vacio";
import { soles } from "@/lib/compras-reglas";
import {
  coincideConLaBusqueda,
  cuentasDeLaLista,
  diasConCifras,
  diasDeLaLista,
  filtrarLista,
  horaDeMovimiento,
  type DiaDeLaLista,
  type FilaDeLaLista,
  type FiltroLista,
  type MovimientoCompradora,
} from "@/lib/mi-plata-reglas";
import { DetalleDeFila } from "./DetalleDeFila";
import { ICONO_MOVIMIENTO } from "./iconos";

// «En esta ronda» por día (maqueta docs/maquetas/mis-compras-compacto-2026-11/, Felipe 2026-11-30): la misma lista de lo que compró, gastó y le
// dieron, agrupada por día con lo que compró y le dieron ese día; un filtro de píldoras (todo, compras, plata, gastos); la plata que le dieron
// varias veces seguidas en una fila que se abre; y lo que paga Compras dicho bajo el monto, en vez de «− S/ 0.00» y un texto cortado. Con
// muchas filas, el buscador y los días de antes plegados con su cuenta. En PC (`lg`) es la tabla del sistema; en el celular, una lista. Al
// tocar una fila se abre la misma hoja de siempre (`DetalleDeFila`). El agrupado es `diasDeLaLista`: aquí solo se dibuja.

/** Desde cuántas filas aparecen el buscador y los días de antes plegados. */
const MUCHAS = 15;

const FILTROS: { clave: FiltroLista; texto: string }[] = [
  { clave: "todo", texto: "Todo" },
  { clave: "compras", texto: "Compras" },
  { clave: "plata", texto: "Plata" },
  { clave: "gastos", texto: "Gastos" },
];

const COLUMNAS: Columna[] = [{ titulo: "Hora" }, { titulo: "Movimiento" }, { titulo: "Estado" }, { titulo: "Monto", alinear: "der" }];
const PLANTILLA = "lg:grid-cols-[4rem_minmax(0,1.6fr)_minmax(0,1.3fr)_10rem]";

/**
 * El monto con su signo (+ en verde lo que entra). Si Compras paga algo, se dice debajo; si lo paga todo, ese es el monto, sin un
 * «S/ 0.00» encima (palabras precisas, Felipe 2026-11-30).
 */
function Monto({ m }: { m: MovimientoCompradora }) {
  if (m.valor === 0 && m.pagaCompras) {
    return (
      <span className="flex flex-col items-end">
        {/* Sin signo y en tono tenue: no sale de su plata ni entra en «Compraste» (la prueba ciega preguntaba quién la pagaba). */}
        <span className="whitespace-nowrap font-semibold tabular-nums text-tenue">{m.pagaCompras}</span>
        {/* «La paga Compras» (Felipe 2026-11-30): «No sale de tu plata» dejaba la pregunta «¿quién la paga, entonces?». */}
        <span className="whitespace-nowrap text-detalle font-normal text-tenue">La paga Compras</span>
      </span>
    );
  }
  const signo = m.valor === 0 ? "" : m.entra ? "+ " : "− ";
  return (
    <span className="flex flex-col items-end">
      <span className={`whitespace-nowrap font-semibold tabular-nums ${m.entra ? "text-verde" : "text-tinta"}`}>
        {signo}
        {m.monto}
      </span>
      {m.pagaCompras && <span className="whitespace-nowrap text-detalle font-normal tabular-nums text-tenue">Compras paga {m.pagaCompras}</span>}
    </span>
  );
}

/** Solo lo que falta o se mueve: lo que ya está en los libros o confirmado no lleva chip (lo normal no se escribe). */
function Estados({ m }: { m: MovimientoCompradora }) {
  return (
    <>
      {m.envio && <Chip tono={m.envio.tono}>{m.envio.corto}</Chip>}
      {m.estado.pendiente && (
        <Chip tono="pizarra" title={m.estado.detalle}>
          {m.estado.texto}
        </Chip>
      )}
    </>
  );
}

/** Las piezas del resumen con espacio entre ellas, sin «·» (ADR-0716). En el celular, la hora va primero. */
function Partes({ m, conHora }: { m: MovimientoCompradora; conHora?: boolean }) {
  const hora = conHora ? horaDeMovimiento(m) : null;
  return (
    <span className="flex flex-wrap gap-x-3 text-detalle text-secundario">
      {hora && <span className="tabular-nums">{hora}</span>}
      {m.partes.map((p) => (
        <span key={p}>{p}</span>
      ))}
    </span>
  );
}

/** Un movimiento: en la tabla (PC) o en la lista (celular). Se toca y abre su hoja. `adentro`: una plata de las juntas, ya abiertas. */
function FilaMovimiento({ m, enTabla, adentro = false }: { m: MovimientoCompradora; enTabla: boolean; adentro?: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const origen = useRef<HTMLButtonElement>(null);
  const Icono = ICONO_MOVIMIENTO[m.icono];
  const icono = (
    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full vd-lente ${m.entra ? "text-verde" : "text-tinta"}`}>
      <Icono className="h-4 w-4" aria-hidden />
    </span>
  );
  const boton = enTabla ? (
    <button ref={origen} type="button" aria-haspopup="dialog" onClick={() => setAbierta(true)} className={`${fila(PLANTILLA, "w-full items-center text-left")} text-sm text-tinta`}>
      <span className={celda("izq", "text-detalle tabular-nums text-tenue")}>{horaDeMovimiento(m) ?? "—"}</span>
      <span className={celda("izq", `flex items-center gap-3 overflow-visible ${adentro ? "pl-6" : ""}`)}>
        {icono}
        <span className="min-w-0">
          <span className="block truncate font-medium">{m.titulo}</span>
          <Partes m={m} />
        </span>
      </span>
      <span className={celda("izq", "flex flex-wrap items-center gap-1.5 overflow-visible")}>
        <Estados m={m} />
      </span>
      <span className={celda("der", "overflow-visible whitespace-normal")}>
        <Monto m={m} />
      </span>
    </button>
  ) : (
    <button
      ref={origen}
      type="button"
      aria-haspopup="dialog"
      onClick={() => setAbierta(true)}
      className={`grid w-full grid-cols-[36px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1.5 px-4 py-3 text-left ${adentro ? "pl-8" : ""}`}
    >
      {icono}
      <span className="min-w-0">
        <span className="line-clamp-2 block text-sm font-medium text-tinta">{m.titulo}</span>
        <Partes m={m} conHora />
      </span>
      <span className="max-w-36 text-sm">
        <Monto m={m} />
      </span>
      {(m.envio || m.estado.pendiente) && (
        <span className="col-span-2 col-start-2 flex flex-wrap gap-1.5">
          <Estados m={m} />
        </span>
      )}
    </button>
  );
  return (
    <>
      {boton}
      {abierta && <DetalleDeFila m={m} onClose={() => setAbierta(false)} volverA={origen} />}
    </>
  );
}

/** Varias platas seguidas del mismo día en una fila («Te transfirieron 5 veces»): se abre en su lugar y muestra cada una. */
function FilaPlataJunta({ f, enTabla }: { f: Extract<FilaDeLaLista, { tipo: "plata-junta" }>; enTabla: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const primera = f.movimientos[0]!;
  const titulo = `${primera.titulo} ${f.movimientos.length} veces`;
  const Flecha = abierta ? ChevronDown : ChevronRight;
  const chip = f.confirmadas ? null : <Chip tono="pizarra">Compras las confirma</Chip>;
  const icono = (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full vd-lente text-verde">
      <HandCoins className="h-4 w-4" aria-hidden />
    </span>
  );
  const abrir = (
    <span className="inline-flex items-center gap-1 text-detalle font-semibold text-rojo">
      {abierta ? "Ocultar" : "Ver cada una"}
      <Flecha className="h-3.5 w-3.5" aria-hidden />
    </span>
  );
  const monto = <span className="whitespace-nowrap font-semibold tabular-nums text-verde">+ {soles(f.total)}</span>;
  return (
    <>
      {enTabla ? (
        <button type="button" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)} className={`${fila(PLANTILLA, "w-full items-center text-left")} text-sm text-tinta`}>
          <span className={celda("izq", "text-detalle tabular-nums text-tenue")}>{horaDeMovimiento(primera) ?? "—"}</span>
          <span className={celda("izq", "flex items-center gap-3 overflow-visible")}>
            {icono}
            <span className="min-w-0">
              <span className="block truncate font-medium">{titulo}</span>
              {abrir}
            </span>
          </span>
          <span className={celda("izq", "flex flex-wrap items-center gap-1.5 overflow-visible")}>{chip}</span>
          <span className={celda("der")}>{monto}</span>
        </button>
      ) : (
        <button type="button" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)} className="grid w-full grid-cols-[36px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1.5 px-4 py-3 text-left">
          {icono}
          <span className="min-w-0">
            <span className="block text-sm font-medium text-tinta">{titulo}</span>
            {abrir}
          </span>
          <span className="text-sm">{monto}</span>
          {chip && <span className="col-span-2 col-start-2 flex flex-wrap gap-1.5">{chip}</span>}
        </button>
      )}
      {abierta && f.movimientos.map((m) => <FilaMovimiento key={m.clave} m={m} enTabla={enTabla} adentro />)}
    </>
  );
}

/** La cabecera de un día: su nombre y lo que compró, le dieron y gastó ese día. Se toca y pliega el día. */
function CabeceraDelDia({ d, abierto, onCambiar, conCifras }: { d: DiaDeLaLista; abierto: boolean; onCambiar: () => void; conCifras: boolean }) {
  const cifras = !conCifras ? [] : [
    d.compraste > 0 ? { clave: "c", nombre: "Compraste", monto: d.compraste } : null,
    d.teDieron > 0 ? { clave: "d", nombre: "Te dieron", monto: d.teDieron } : null,
    d.gastaste > 0 ? { clave: "g", nombre: "Otros gastos", monto: d.gastaste } : null,
  ].filter((x) => x !== null);
  const Flecha = abierto ? ChevronDown : ChevronRight;
  return (
    <button type="button" aria-expanded={abierto} onClick={onCambiar} className="vd-pegado flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2.5 text-left lg:px-5">
      <b className="text-detalle font-semibold text-tinta">{d.nombre}</b>
      <span className="flex items-center gap-4 text-detalle text-secundario">
        {!abierto && <span className="max-lg:hidden">{d.movimientos === 1 ? "1 movimiento" : `${d.movimientos} movimientos`}</span>}
        {cifras.map((c, i) => (
          <span key={c.clave} className={i > 0 ? "max-lg:hidden" : ""}>
            {c.nombre} <b className="font-semibold tabular-nums text-tinta">{soles(c.monto)}</b>
          </span>
        ))}
        <Flecha className="h-4 w-4 shrink-0 text-tenue" aria-hidden />
      </span>
    </button>
  );
}

export function ListaPorDia({ actuales, hoy, desde }: { actuales: MovimientoCompradora[]; hoy: string; desde?: string | null }) {
  const [filtro, setFiltro] = useState<FiltroLista>("todo");
  const [busqueda, setBusqueda] = useState("");
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const muchas = actuales.length > MUCHAS;
  const cuentas = cuentasDeLaLista(actuales);
  const dias = diasDeLaLista(
    filtrarLista(actuales, filtro).filter((m) => coincideConLaBusqueda(m, busqueda)),
    hoy,
  );
  // Las cifras de cada día, solo si la plata se movió en más de un día de la ronda (si no, repiten la tarjeta de plata).
  const conCifras = diasConCifras(diasDeLaLista(actuales, hoy));
  // Con pocas filas, todos los días abiertos; con muchas, solo el más nuevo (y todos mientras se busca).
  const estaAbierto = (d: DiaDeLaLista, i: number) => abiertos[d.fecha] ?? (!muchas || busqueda.trim() !== "" || i === 0);
  const alternar = (d: DiaDeLaLista, i: number) => setAbiertos((a) => ({ ...a, [d.fecha]: !estaAbierto(d, i) }));
  const cuerpo = (enTabla: boolean) =>
    dias.map((d, i) => (
      <div key={d.fecha} className={enTabla ? "" : "divide-y divide-sand"}>
        <CabeceraDelDia d={d} abierto={estaAbierto(d, i)} onCambiar={() => alternar(d, i)} conCifras={conCifras} />
        {estaAbierto(d, i) &&
          d.filas.map((f) => (f.tipo === "uno" ? <FilaMovimiento key={f.clave} m={f.m} enTabla={enTabla} /> : <FilaPlataJunta key={f.clave} f={f} enTabla={enTabla} />))}
      </div>
    ));
  return (
    <section className="flex min-w-0 flex-col gap-2.5" data-guia="mi-plata.hoy">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <TituloSeccion cuenta={actuales.length} dato={desde ?? undefined}>
          En esta ronda
        </TituloSeccion>
        {actuales.length > 0 && (
          <nav aria-label="Qué ver" className="flex gap-1.5 overflow-x-auto max-lg:w-full" data-guia="mi-plata.filtro">
            {FILTROS.filter((f) => f.clave === "todo" || cuentas[f.clave] > 0).map((f) => (
              <button key={f.clave} type="button" className="pildora-cayla shrink-0" aria-pressed={filtro === f.clave} onClick={() => setFiltro(f.clave)}>
                {f.texto}
                {/* «Todo» no repite la cuenta del título. */}
                {f.clave !== "todo" && <span className="ml-1.5 font-medium tabular-nums">{cuentas[f.clave]}</span>}
              </button>
            ))}
          </nav>
        )}
      </div>
      {muchas && (
        <Buscador
          valor={busqueda}
          onCambio={setBusqueda}
          etiqueta="Buscar en esta ronda"
          placeholder="Busca una marca, un proveedor o un monto" // sugerir-fijo: dice dónde busca, no da un ejemplo que dependa de lo elegido
        />
      )}
      {actuales.length === 0 ? (
        <Vacio icono={<HandCoins aria-hidden />} titulo="Todavía no anotas nada" tamano="chico">
          Lo que anotes aparece aquí.
        </Vacio>
      ) : dias.length === 0 ? (
        <Vacio
          tamano="chico"
          icono={<SearchX />}
          accion={busqueda.trim() ? { texto: "Borrar la búsqueda", onClick: () => setBusqueda("") } : undefined}
        >
          {busqueda.trim() ? `Nada de esta ronda coincide con «${busqueda.trim()}»` : "Nada de esta ronda con este filtro"}
        </Vacio>
      ) : (
        <>
          <Tabla className="max-lg:hidden">
            <Encabezado columnas={COLUMNAS} plantilla={PLANTILLA} visible="hidden lg:grid" />
            {cuerpo(true)}
          </Tabla>
          <div className="card-cayla overflow-hidden lg:hidden">{cuerpo(false)}</div>
        </>
      )}
    </section>
  );
}
