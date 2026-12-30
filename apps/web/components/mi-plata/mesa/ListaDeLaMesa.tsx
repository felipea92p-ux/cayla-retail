"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus, ReceiptText, SearchX, SlidersHorizontal, Truck } from "lucide-react";
import { Buscador } from "@/components/ui/Buscador";
import { DesplegablePildora } from "@/components/ui/FiltrosPildora";
import { Boton } from "@/components/ui/campos";
import { Vacio } from "@/components/ui/Vacio";
import { BotonVerMas } from "@/components/ui/VerMas";
import { cortar, filtrarMovimientos, filtrosDeMovimientos, type FilaMovimiento } from "@/lib/mis-compras-lista-reglas";
import { detalleEnLaMesa, loAnotadoEnLaMesa, type DiaQueSalio } from "@/lib/mis-compras-mesa-reglas";
import { prendasDichas } from "@/lib/mis-compras-portada-reglas";
import { PapelDeCompra } from "../EtiquetaBolsa";

// Lo anotado en la ronda, a la izquierda de la mesa (ADR-0782): lo que falta mandar, suelto y arriba; lo que ya salió, plegado por día. Tocar una
// compra la abre a la derecha. El buscador y los filtros salen recién cuando la lista ya no se abarca de un vistazo.

const CON_BUSCADOR = 5;
const POR_VEZ = 20;

export function ListaDeLaMesa({
  compras,
  hoy,
  elegida,
  anotando,
  nueva,
  porMandar,
  onVer,
  onOtra,
  onMandar,
}: {
  compras: readonly FilaMovimiento[];
  hoy: string;
  /** El papel que se está mirando a la derecha. */
  elegida: string | null;
  anotando: boolean;
  /** El papel recién guardado: su fila se enciende una vez. */
  nueva: string | null;
  /** Cuántas prendas faltan mandar. */
  porMandar: number;
  onVer: (papelId: string) => void;
  onOtra: () => void;
  onMandar: () => void;
}) {
  const [q, setQ] = useState("");
  const [filtros, setFiltros] = useState<string[]>([]);
  const opciones = useMemo(() => filtrosDeMovimientos(compras).filter((o) => o.apartado === "Cómo va" || o.apartado === "Tienda"), [compras]);
  const buscando = q.trim() !== "" || filtros.length > 0;
  const lista = buscando ? filtrarMovimientos(compras, filtros, q) : compras;
  const { porMandar: faltan, yaSalio } = loAnotadoEnLaMesa(lista, hoy);
  const salieron = yaSalio.flatMap((d) => d.filas);
  const limpiar = () => {
    setQ("");
    setFiltros([]);
  };
  const fila = (f: FilaMovimiento) => (
    <Fila key={f.clave} f={f} actual={f.m.compraId === elegida} nueva={f.m.compraId === nueva} onVer={onVer} />
  );
  const corta = `${q}|${filtros.join()}`;

  return (
    <section className="mcm-panel mcm-lista" aria-label="Lo que anotaste en esta ronda" data-guia="mesa.lista">
      <div className="mcm-lista-cab">
        <Boton type="button" className="mcm-otra" onClick={onOtra} aria-current={anotando || undefined}>
          <span className="inline-flex items-center gap-2">
            <Plus aria-hidden className="h-4 w-4" />
            Otra compra
          </span>
        </Boton>
        {compras.length > CON_BUSCADOR && (
          <div className="mcs-busca mcm-busca">
            {/* sugerir-fijo: dice por qué se busca; no depende de nada elegido antes */}
            <Buscador valor={q} onCambio={setQ} placeholder="Marca o sticker" etiqueta="Buscar en lo anotado por marca o sticker" />
            <div className="mcs-filtros">
              <DesplegablePildora
                icono={SlidersHorizontal}
                etiqueta="Filtros"
                opciones={opciones}
                queCuenta={{ uno: "compra", varios: "compras" }}
                anchoMinimo={270}
                varias={{ valores: filtros, onValores: setFiltros }}
              />
              {filtros.length > 0 && (
                <span aria-hidden className="mcs-filtros-n">
                  {filtros.length}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="mcm-corre">
        {compras.length === 0 ? (
          <Vacio icono={<ReceiptText aria-hidden />} titulo="Lo que anotes sale aquí" />
        ) : lista.length === 0 ? (
          <Vacio icono={<SearchX aria-hidden />} titulo={q.trim() ? `Nada con «${q.trim()}»` : "Nada con esos filtros"}>
            <button type="button" className="btn-cayla btn-enlace" onClick={limpiar}>
              Ver todo
            </button>
          </Vacio>
        ) : (
          <>
            {faltan.length > 0 && (
              <>
                {/* La cifra es la de la base, la misma del botón: una compra anotada prenda por prenda no dice cuántas de las suyas ya salieron. */}
                <Titulo nombre="Por mandar" prendas={buscando ? faltan.reduce((s, f) => s + f.prendasPorMandar, 0) : porMandar} />
                <DeAVeinte key={`falta|${corta}`} filas={faltan} fila={fila} />
              </>
            )}
            {salieron.length > 0 && (
              <>
                <Titulo nombre="Ya salió" prendas={salieron.reduce((s, f) => s + f.prendas, 0)} />
                {buscando ? (
                  <DeAVeinte key={`salio|${corta}`} filas={salieron} fila={fila} />
                ) : (
                  yaSalio.map((d) => <Dia key={d.fecha} d={d} conElegida={d.filas.some((f) => f.m.compraId === elegida)} fila={fila} />)
                )}
              </>
            )}
          </>
        )}
      </div>
      <div className="mcm-lista-pie">
        {compras.length > 0 && (
          <Boton type="button" onClick={onMandar} disabled={porMandar === 0} data-guia="mesa.mandar">
            <span className="inline-flex items-center gap-2">
              <Truck aria-hidden className="h-4 w-4" />
              {porMandar > 0 ? `Mandar ${prendasDichas(porMandar)}` : "Todo mandado"}
            </span>
          </Boton>
        )}
        <Boton type="button" peso="primario" onClick={onOtra}>
          <span className="inline-flex items-center gap-2">
            <Plus aria-hidden className="h-4 w-4" />
            Otra compra
          </span>
        </Boton>
      </div>
    </section>
  );
}

function Titulo({ nombre, prendas }: { nombre: string; prendas: number }) {
  return (
    <p className="mcm-sec">
      <b>{nombre}</b>
      <span>{prendasDichas(prendas)}</span>
    </p>
  );
}

function DeAVeinte({ filas, fila }: { filas: readonly FilaMovimiento[]; fila: (f: FilaMovimiento) => ReactNode }) {
  const [tope, setTope] = useState(POR_VEZ);
  const { ver, quedan } = cortar(filas, tope);
  return (
    <>
      <ul>{ver.map(fila)}</ul>
      {quedan > 0 && <BotonVerMas forma="enlace" abierto={false} onCambiar={() => setTope((t) => t + POR_VEZ)} texto={`Ver más, quedan ${quedan}`} className="mcm-mas" />}
    </>
  );
}

function Fila({ f, actual, nueva, onVer }: { f: FilaMovimiento; actual: boolean; nueva: boolean; onVer: (papelId: string) => void }) {
  const cuantas = f.faltaMandar ? f.prendasPorMandar : f.prendas;
  // Una parte ya salió: se dice de cuántas, o las cuentas de la portada («44 de 94 ya salieron») no calzan con esta lista.
  const deCuantas = cuantas < f.prendas ? f.prendas : null;
  return (
    <li>
      <button type="button" className="mcm-fila" aria-current={actual || undefined} data-nueva={nueva || undefined} onClick={() => f.m.compraId && onVer(f.m.compraId)} data-guia="mesa.una">
        <PapelDeCompra conFoto={f.conFoto} />
        <span className="mcm-fila-que">
          <b>{f.titulo}</b>
          <span>{detalleEnLaMesa(f)}</span>
        </span>
        <span className="mcm-fila-n" aria-label={deCuantas ? `${cuantas} de ${prendasDichas(deCuantas)}` : prendasDichas(cuantas)}>
          {cuantas}
          {deCuantas && <small>de {deCuantas}</small>}
        </span>
        {/* Solo la que ya salió lleva marca. Lo que falta mandar lo dice el título de su grupo: un círculo vacío parecía una casilla para marcar. */}
        {f.faltaMandar ? (
          <span className="sr-only">Falta mandar</span>
        ) : (
          <span className="mcm-estado" title="Ya salió">
            <Check aria-hidden />
            <span className="sr-only">Ya salió</span>
          </span>
        )}
      </button>
    </li>
  );
}

function Dia({ d, conElegida, fila }: { d: DiaQueSalio; conElegida: boolean; fila: (f: FilaMovimiento) => ReactNode }) {
  const [tocado, setTocado] = useState<boolean | null>(null);
  // Se abre solo si adentro está la compra que se mira; lo que toca la persona manda.
  const abierto = tocado ?? conElegida;
  return (
    <div>
      <button type="button" className="mcm-dia" aria-expanded={abierto} onClick={() => setTocado(!abierto)}>
        <PapelDeCompra conFoto={d.filas[0]?.conFoto ?? null} />
        <span className="mcm-fila-que">
          <b>{d.nombre}</b>
          <span>{d.filas.length === 1 ? "1 compra" : `${d.filas.length} compras`}</span>
        </span>
        <span className="mcm-fila-n" aria-label={prendasDichas(d.prendas)}>
          {d.prendas}
        </span>
        <ChevronDown aria-hidden />
      </button>
      {abierto && <DeAVeinte filas={d.filas} fila={fila} />}
    </div>
  );
}
