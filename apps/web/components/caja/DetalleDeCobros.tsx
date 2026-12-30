"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown, Receipt, ReceiptText } from "lucide-react";
import { imprimirBoleta, useDespertarAyudante } from "@/components/impresion/imprimirBoleta";
import { TicketCobros } from "@/components/caja/TicketCobros";
import type { LecturaDeCobros } from "@/components/caja/useCobrosDeCaja";
import { Aviso } from "@/components/ui/Aviso";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { Chip } from "@/components/ui/Chip";
import { CampoMonto } from "@/components/ui/campos";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { useValidarAlSalir } from "@/components/ui/useValidarAlSalir";
import { Vacio } from "@/components/ui/Vacio";
import { FilasDeMas } from "@/components/ui/VerMas";
import { guardar, leer } from "@/lib/almacen-local";
import {
  compararConElPapel,
  cuandoFue,
  documentoDeCobro,
  enOrden,
  problemaDelPapel,
  resumenDeCobros,
  textoCobros,
  textoPrendas,
  tituloDelGrupo,
  type CobroDeCaja,
  type GrupoDeCobros,
  type OrdenCobros,
  type ResultadoCuadre,
} from "@/lib/cobros-caja-reglas";

const money = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** El orden que este aparato eligió para cada medio: Izipay y Vendemás pueden imprimir al revés uno del otro. */
const CLAVE_ORDEN = "cayla:caja:orden-cobros";
const esOrden = (v: unknown): v is OrdenCobros => v === "primero" || v === "ultimo";

/**
 * Los cobros de una caja, por medio de pago (ADR-0740): cada grupo se abre y enseña su lista en el orden del papel de la máquina, con su
 * ticket para imprimir. Con `escritos` (Cerrar caja) deja anotar el total del papel y dice al momento si cuadra; sin él, solo se lee y
 * muestra el total que se anotó al cerrar.
 */
export function DetalleDeCobros({
  lectura,
  escritos,
  alEscribir,
}: {
  lectura: LecturaDeCobros;
  escritos?: Readonly<Record<string, string>>;
  alEscribir?: (clave: string, texto: string) => void;
}) {
  const { estado, datos, grupos } = lectura;
  const [abierto, setAbierto] = useState<string | null>(null);
  const [ordenes, setOrdenes] = useState<Record<string, unknown>>(() => leer<Record<string, unknown>>(CLAVE_ORDEN, {}));
  const [papel, setPapel] = useState<{ clave: string; impresoEn: string } | null>(null);
  useDespertarAyudante();

  const ordenDe = (clave: string): OrdenCobros => (esOrden(ordenes[clave]) ? ordenes[clave] : "primero");
  function cambiarOrden(clave: string, orden: string) {
    if (!esOrden(orden)) return;
    const siguiente = { ...ordenes, [clave]: orden };
    setOrdenes(siguiente);
    guardar(CLAVE_ORDEN, siguiente);
  }

  // El ticket se monta, se imprime y se va: mientras está en la página, un Ctrl+P sacaría ese papel y no la pantalla.
  useEffect(() => {
    if (!papel) return;
    let vigente = true;
    void imprimirBoleta().finally(() => {
      if (vigente) setPapel(null);
    });
    return () => {
      vigente = false;
    };
  }, [papel]);

  if (estado === "sin-funcion") return null;
  if (estado === "fallo") {
    return (
      <Aviso tono="error" accion={<button type="button" className="btn-cayla btn-enlace" onClick={lectura.releer}>Reintentar</button>}>
        No se pudieron leer los cobros.
      </Aviso>
    );
  }
  if (estado === "leyendo" || !datos) return <p role="status" className="texto-detalle py-3">Leyendo los cobros…</p>;
  if (grupos.length === 0) {
    return (
      <Vacio tamano="chico" icono={<Receipt />}>
        Esta caja no tiene cobros.
      </Vacio>
    );
  }

  const enPapel = papel ? (grupos.find((g) => g.clave === papel.clave) ?? null) : null;
  return (
    <div className="space-y-2">
      {grupos.map((g) => (
        <Grupo
          key={g.clave}
          grupo={g}
          abierto={abierto === g.clave}
          alAbrir={() => setAbierto(abierto === g.clave ? null : g.clave)}
          orden={ordenDe(g.clave)}
          alOrdenar={(o) => cambiarOrden(g.clave, o)}
          imprimiendo={papel?.clave === g.clave}
          alImprimir={() => setPapel({ clave: g.clave, impresoEn: new Date().toISOString() })}
          escrito={escritos ? (escritos[g.clave] ?? "") : null}
          alEscribir={(t) => alEscribir?.(g.clave, t)}
        />
      ))}
      {papel && enPapel && <TicketCobros datos={datos} grupo={enPapel} orden={ordenDe(enPapel.clave)} impresoEn={papel.impresoEn} />}
    </div>
  );
}

/** La puerta al detalle en «Cerrar caja»: cuántos cobros hay y cuánto suman, en una fila que se toca entera. */
export function FilaVerCobros({ grupos, abierto, alAbrir, controla }: { grupos: readonly GrupoDeCobros[]; abierto: boolean; alAbrir: () => void; controla: string }) {
  const resumen = resumenDeCobros(grupos);
  return (
    <button type="button" aria-expanded={abierto} aria-controls={controla} onClick={alAbrir} className="mov-boton vd-gota flex min-h-14 w-full items-center gap-3 rounded-campo border border-borde-control px-4 py-3 text-left">
      <ReceiptText aria-hidden className="h-5 w-5 shrink-0 text-tinta" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-tinta">{abierto ? "Ocultar los cobros" : "Ver todos los cobros"}</span>
        <span className="texto-detalle block">Compáralos con el papel del POS</span>
      </span>
      {resumen.cobros > 0 && (
        <span className="shrink-0 text-right">
          <span className="block whitespace-nowrap text-sm font-semibold tabular-nums text-tinta">{money(resumen.total)}</span>
          <span className="texto-detalle block whitespace-nowrap">{textoCobros(resumen.cobros)}</span>
        </span>
      )}
      <ChevronDown aria-hidden className={`h-5 w-5 shrink-0 text-tinta transition-transform duration-(--t-cambio) ease-cayla ${abierto ? "rotate-180" : ""}`} />
    </button>
  );
}

/** «Cuadra», o cuánto se separan el papel y CAYLA. */
export function ChipCuadre({ resultado }: { resultado: ResultadoCuadre }) {
  if (resultado.estado === "cuadra") return <Chip tono="verde">Cuadra</Chip>;
  return (
    <Chip tono="ambar">
      El papel trae {money(resultado.diferencia)} {resultado.estado === "papel_mayor" ? "más" : "menos"}
    </Chip>
  );
}

function Grupo({
  grupo: g,
  abierto,
  alAbrir,
  orden,
  alOrdenar,
  imprimiendo,
  alImprimir,
  escrito,
  alEscribir,
}: {
  grupo: GrupoDeCobros;
  abierto: boolean;
  alAbrir: () => void;
  orden: OrdenCobros;
  alOrdenar: (orden: string) => void;
  imprimiendo: boolean;
  alImprimir: () => void;
  /** Lo tecleado del total del papel; `null` si aquí no se anota. */
  escrito: string | null;
  alEscribir: (texto: string) => void;
}) {
  const id = useId();
  const resultado = escrito !== null ? compararConElPapel(escrito, g.total) : g.cuadre ? compararConElPapel(g.cuadre.montoPos, g.total) : null;
  const aviso = useValidarAlSalir(escrito !== null ? problemaDelPapel(escrito) : null);
  const titulo = tituloDelGrupo(g);
  const todos = [...g.cobros, ...g.anulados];
  return (
    <section aria-label={titulo} className="vd-placa rounded-campo">
      <button type="button" aria-expanded={abierto} aria-controls={id} onClick={alAbrir} className="flex min-h-11 w-full items-center gap-3 px-3.5 py-2.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-tinta">{titulo}</span>
          <span className="texto-detalle block">{textoCobros(g.cobros.length)}</span>
          {(resultado || aviso.motivo) && (
            <span className="mt-1 block">{resultado ? <ChipCuadre resultado={resultado} /> : <Chip tono="rojo">Revisa el total del papel</Chip>}</span>
          )}
        </span>
        <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-tinta">{money(g.total)}</span>
        <ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-secundario transition-transform duration-(--t-cambio) ease-cayla ${abierto ? "rotate-180" : ""}`} />
      </button>
      <FilasDeMas abierto={abierto} id={id} alEncontrar={alAbrir}>
        <div className="space-y-3 px-3.5 pb-3.5">
          {g.cobros.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="texto-detalle" aria-hidden>
                    Arriba
                  </span>
                  <SegmentoDeslizante
                    forma="modo"
                    etiqueta={`Qué cobro va arriba en ${titulo}`}
                    valor={orden}
                    onCambio={alOrdenar}
                    opciones={[
                      { clave: "primero", etiqueta: "Primero", ayuda: "El primer cobro del turno va arriba" },
                      { clave: "ultimo", etiqueta: "Último", ayuda: "El último cobro del turno va arriba" },
                    ]}
                  />
                </div>
                <BotonImprimir chico onClick={alImprimir} cargando={imprimiendo}>
                  Imprimir ticket
                </BotonImprimir>
              </div>
              <ol className="divide-y divide-sand">
                {enOrden(g.cobros, orden).map(({ n, cobro }) => (
                  <Fila key={cobro.pagoId} n={n} cobro={cobro} todos={todos} />
                ))}
              </ol>
              <p className="flex items-baseline justify-between gap-3 border-t border-sand pt-2 text-sm font-semibold text-tinta">
                <span>Total de {textoPrendas(g.prendas)}</span>
                <span className="whitespace-nowrap tabular-nums">{money(g.total)}</span>
              </p>
            </>
          )}
          {g.anulados.length > 0 && (
            <div>
              <p className="label-cayla text-xs text-secundario">Anuladas, no suman</p>
              <ol className="divide-y divide-sand">
                {g.anulados.map((c) => (
                  <Fila key={c.pagoId} n={null} cobro={c} todos={todos} />
                ))}
              </ol>
            </div>
          )}
          {g.maquina && escrito !== null && (
            <CampoMonto
              etiqueta={`Total en el papel de ${g.maquina} (opcional)`}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={escrito}
              onChange={(e) => alEscribir(e.target.value)}
              // Enter aquí no pasa de paso: todavía se está comparando.
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              onBlur={aviso.alSalir}
              pie={aviso.motivo ?? (resultado ? fraseDelCuadre(resultado) : undefined)}
              tono={aviso.motivo ? "error" : resultado ? (resultado.estado === "cuadra" ? "ok" : "aviso") : undefined}
            />
          )}
          {g.maquina && escrito === null && g.cuadre && (
            <p className="flex items-baseline justify-between gap-3 text-sm text-secundario">
              <span>Total en el papel de {g.maquina}</span>
              <span className="whitespace-nowrap tabular-nums text-tinta">{money(g.cuadre.montoPos)}</span>
            </p>
          )}
        </div>
      </FilasDeMas>
    </section>
  );
}

function fraseDelCuadre(r: ResultadoCuadre): string {
  if (r.estado === "cuadra") return "Cuadra con lo cobrado.";
  return r.estado === "papel_mayor"
    ? `El papel trae ${money(r.diferencia)} más: busca el cobro que falta aquí.`
    : `El papel trae ${money(r.diferencia)} menos: busca el cobro que no está en él.`;
}

function Fila({ n, cobro, todos }: { n: number | null; cobro: CobroDeCaja; todos: readonly CobroDeCaja[] }) {
  return (
    <li className="grid grid-cols-[1.75rem_1fr_auto] items-baseline gap-x-2 py-2">
      <span className="text-detalle tabular-nums text-tenue">{n ?? "—"}</span>
      <span className="min-w-0">
        <span className="block break-words text-sm text-tinta">{documentoDeCobro(cobro)}</span>
        <span className="texto-detalle flex gap-3 tabular-nums">
          <span>{cuandoFue(cobro.hora, todos)}</span>
          <span>{textoPrendas(cobro.prendas)}</span>
        </span>
      </span>
      <span className={`whitespace-nowrap text-sm tabular-nums ${cobro.anulada ? "text-tenue line-through" : "text-tinta"}`}>{money(cobro.monto)}</span>
    </li>
  );
}
