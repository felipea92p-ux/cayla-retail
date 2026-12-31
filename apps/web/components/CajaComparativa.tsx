"use client";

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Anillo } from "@/components/ui/Anillo";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { BarrasTiempo } from "@/components/ui/BarrasTiempo";
import { Linea } from "@/components/ui/Linea";
import { useAnchoDe } from "@/components/ui/useAnchoDe";
import { useCountUp } from "@/lib/useCountUp";
import { ChartColumn, Wallet } from "lucide-react";
import { Vacio } from "@/components/ui/Vacio";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import {
  curvaAcumulada,
  horaEnPunto,
  horaTexto,
  horasComparadas,
  mejorYPeorHora,
  metodosComparados,
  valorEn,
  veredicto,
  type HoraComparada,
  type PagoDelDia,
} from "@/lib/caja-comparativa-reglas";

// Caja compara hoy contra ayer (ADR-0319), con el orden y las medidas de «Caja más clara» (ADR-0785; maqueta
// `docs/maquetas/caja-clara-2026-12/`): cada cifra sale una sola vez, el dinero del cajón y sus movimientos van arriba y los gráficos
// al final. Solo dibuja: toda la cuenta vive en `lib/caja-comparativa-reglas.ts`. `ahoraMin` (minuto del día en Lima) lo renueva el
// panel cada minuto, y con él se recalcula TODO: el titular, el anillo, el punto del gráfico y la hora en curso. Movimiento (ADR-0136):
// cada efecto responde a algo (cifras que cuentan al cambiar, línea que se revela al abrir, barras que crecen); nada en bucle.

const soles = (n: number) => "S/\u00a0" + Math.round(n).toLocaleString("es-PE");
const COLOR_METODO: Record<string, string> = {
  efectivo: "var(--color-metodo-efectivo)",
  yape: "var(--color-metodo-yape)",
  qr: "var(--color-metodo-qr)",
  tarjeta: "var(--color-metodo-tarjeta)",
  plin: "var(--color-metodo-plin)",
  transferencia: "var(--color-metodo-transferencia)",
};
const NOMBRE_METODO: Record<string, string> = { efectivo: "Efectivo", yape: "Yape", tarjeta: "Tarjeta", plin: "Plin", transferencia: "Transferencia", qr: "QR" };

type Props = { hoy: readonly PagoDelDia[]; ayer: readonly PagoDelDia[]; ahoraMin: number; horaCierreMin: number | null };

function Cuenta({ valor, formato }: { valor: number; formato: (n: number) => string }) {
  return <>{formato(useCountUp(valor))}</>;
}

/** El titular: lo primero que se lee. Contra el día COMPLETO de ayer (sin metas diarias, Felipe 2026-10-02). */
function VeredictoCaja({ hoy, ayer, ahoraMin }: Omit<Props, "horaCierreMin">) {
  const v = useMemo(() => veredicto(hoy, ayer, ahoraMin), [hoy, ayer, ahoraMin]);
  const pct = Math.min(100, v.pctDelDiaDeAyer);
  // Una sola idea, en soles y hablándole a quien vende: cuánto falta para igualar ayer y cómo va a esta hora. Sin dos porcentajes
  // distintos (el del día y el de la hora) que se lean como una contradicción.
  const difHora = Math.round(v.hoy - v.ayerAEstaHora);
  return (
    <section data-guia="caja.veredicto" className="cmp-heroe anim-sube" style={{ "--i": 0 } as CSSProperties} aria-label="Cómo vas contra ayer">
      <div className="min-w-0">
        <p className="cmp-sobre">Hoy contra ayer, a las {horaTexto(ahoraMin)}</p>
        <h2 className="cmp-frase">
          {v.ayerDia === 0 ? (
            <>Ayer no hubo ventas para comparar</>
          ) : v.superado ? (
            <>
              Ya <em>superaste</em> lo que vendiste ayer
            </>
          ) : (
            <>
              Te faltan <em><Cuenta valor={v.falta} formato={soles} /></em> para igualar ayer
            </>
          )}
        </h2>
        {/* Cuánto vendió ayer en todo el día ya lo dice el anillo: aquí solo a esta hora. Y si ayer a esta hora ya no vendía más, lo que
            falta es la misma diferencia: repetirla sería decir dos veces el mismo número. */}
        {v.ayerDia > 0 && (
          <p className="cmp-det">
            {v.superado ? (
              <>
                Llevas <b>{soles(v.hoy - v.ayerDia)} más</b> que en todo el día de ayer.
              </>
            ) : v.ayerAEstaHoraEs === "completo" ? (
              <>Ayer a esta hora ya no entraban más ventas.</>
            ) : v.ayerAEstaHoraEs === "nada" ? (
              <>El día recién empieza.</>
            ) : (
              <>
                Ayer a esta hora llevabas <b>{soles(v.ayerAEstaHora)}</b>. Hoy vas{" "}
                <b>{difHora === 0 ? "igual" : `${soles(Math.abs(difHora))} ${difHora > 0 ? "por encima" : "por debajo"}`}</b>.
              </>
            )}
          </p>
        )}
      </div>
      {/* Lo vendido hoy, una sola vez: en el anillo del sistema (ronda 13) donde hay ancho, y en una barra con su cifra en el celular. */}
      <div className="cmp-anillo">
        <Anillo pct={pct} tamano="grande" sobreTinta className="cmp-anillo-aro" etiqueta={v.ayerDia > 0 ? `Llevas ${soles(v.hoy)} de los ${soles(v.ayerDia)} de ayer` : `Llevas ${soles(v.hoy)}`}>
          <b className="cmp-anillo-monto"><Cuenta valor={v.hoy} formato={soles} /></b>
          <span className="cmp-anillo-de">{v.ayerDia > 0 ? <>de {soles(v.ayerDia)} de ayer</> : <>vendido hoy</>}</span>
        </Anillo>
      </div>
      <div className="cmp-avance">
        <BarraAvance pct={pct} sobreTinta decorativa />
        <p>
          <b className="cmp-anillo-monto"><Cuenta valor={v.hoy} formato={soles} /></b> <span>{v.ayerDia > 0 ? <>de {soles(v.ayerDia)} de ayer</> : <>vendido hoy</>}</span>
        </p>
      </div>
    </section>
  );
}

/** Clientes y ticket: qué mueve la diferencia. Sin ventas de ayer a esta hora no hay contra qué comparar y no se dice nada de ayer. */
function ClientesYTicket({ hoy, ayer, ahoraMin }: Omit<Props, "horaCierreMin">) {
  const v = useMemo(() => veredicto(hoy, ayer, ahoraMin), [hoy, ayer, ahoraMin]);
  const tpAyer = v.ticketsAyerAEstaHora > 0 ? v.ayerAEstaHora / v.ticketsAyerAEstaHora : 0;
  const compara = v.ticketsAyerAEstaHora > 0;
  return (
    <section data-guia="caja.ventas-hechas" className="cmp-ventas card-cayla anim-sube p-5 max-sm:p-4" style={{ "--i": 2 } as CSSProperties}>
      <TituloSeccion dato={compara ? "Contra ayer a esta hora" : undefined}>Ventas hechas</TituloSeccion>
      <dl className="cmp-par mt-3">
        <DatoComparado rotulo="Número de ventas" valor={<Cuenta valor={v.ticketsHoy} formato={(n) => String(Math.round(n))} />} hoy={v.ticketsHoy} ayer={v.ticketsAyerAEstaHora} dichoAyer={String(v.ticketsAyerAEstaHora)} />
        <DatoComparado rotulo="Cuánto vale cada venta" valor={<Cuenta valor={v.ticketPromedio} formato={soles} />} hoy={v.ticketPromedio} ayer={tpAyer} dichoAyer={soles(tpAyer)} />
      </dl>
    </section>
  );
}

/** Una cifra con su diferencia al lado y lo de ayer debajo. */
function DatoComparado({ rotulo, valor, hoy, ayer, dichoAyer }: { rotulo: string; valor: ReactNode; hoy: number; ayer: number; dichoAyer: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-detalle text-secundario">{rotulo}</dt>
      <dd className="cmp-cifra">
        <span className="font-display">{valor}</span>
        <Delta a={hoy} b={ayer} />
      </dd>
      {ayer > 0 && <dd className="text-detalle tabular-nums text-secundario">Ayer {dichoAyer}</dd>}
    </div>
  );
}

/** ▲ verde si sube, ▼ ámbar si baja. «Aún no llegas» no es «vas mal»: por eso ámbar y no rojo. */
function Delta({ a, b }: { a: number; b: number }) {
  if (!b) return null;
  const p = ((a - b) / b) * 100;
  const r = Math.round(Math.abs(p));
  if (r < 1) return <span className="cmp-delta cmp-delta-eq">Igual</span>;
  return (
    <span className={`cmp-delta ${p > 0 ? "cmp-delta-sube" : "cmp-delta-baja"}`}>
      <span aria-hidden>{p > 0 ? "▲" : "▼"}</span>
      <span className="sr-only">{p > 0 ? "Sube" : "Baja"}</span> {r}{"\u00a0"}%
    </span>
  );
}

/** El ancho y el alto (px) del hueco donde va el gráfico, al día: crece con su vecina para no dejar un vacío abajo. `0` hasta medirlo. */
function useHueco(ref: RefObject<HTMLElement | null>): { ancho: number; alto: number } {
  const [hueco, setHueco] = useState({ ancho: 0, alto: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => {
      const ancho = el.clientWidth;
      const alto = el.clientHeight;
      setHueco((h) => (h.ancho === ancho && h.alto === alto ? h : { ancho, alto }));
    };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref]);
  return hueco;
}

/** Venta acumulada del día: hoy (hasta ahora) contra ayer (día completo), con un cursor que lee cada minuto. Es la línea del sistema
 *  (ronda 14 de /unificar). Las dos se llaman por su nombre en la punta, así que no hace falta leyenda; el monto de hoy ya lo dice el
 *  cuadro oscuro y no se repite (ADR-0785). */
function GraficoAcumulado({ hoy, ayer, ahoraMin, horaCierreMin }: Props) {
  const curva = useMemo(() => curvaAcumulada(hoy, ayer, ahoraMin, horaCierreMin), [hoy, ayer, ahoraMin, horaCierreMin]);
  const lineaHoy = useMemo(() => curva.hoy.map((p) => ({ x: p.minuto, y: p.monto })), [curva]);
  const lineaAyer = useMemo(() => curva.ayer.map((p) => ({ x: p.minuto, y: p.monto })), [curva]);
  const max = Math.max(4000, Math.ceil(Math.max(...curva.hoy.map((p) => p.monto), ...curva.ayer.map((p) => p.monto), 1) / 2000) * 2000);
  const hueco = useRef<HTMLDivElement>(null);
  const { ancho, alto } = useHueco(hueco);
  // Cada cuántas horas se escribe una marca: «10 a. m.» pide unos 72 px con su aire; en un teléfono van de cuatro en cuatro.
  const tramo = curva.hastaMin - curva.desdeMin;
  const paso = [120, 180, 240].find((p) => (Math.max(ancho - 108, 1) * p) / tramo >= 72) ?? 360;
  const horas: number[] = [];
  for (let m = curva.desdeMin; m <= curva.hastaMin; m += paso) horas.push(m);

  return (
    <section data-guia="caja.acumulada" className="card-cayla anim-sube flex flex-col p-5 max-sm:p-4" style={{ "--i": 6 } as CSSProperties}>
      <TituloSeccion>Venta acumulada del día</TituloSeccion>
      <div ref={hueco} className="cmp-linea">
        {/* Fuera de flujo: el gráfico toma el alto que le deja su vecina y nunca la estira a ella. */}
        <div className="absolute inset-0">
        <Linea
          serie={lineaHoy}
          referencia={lineaAyer}
          desde={curva.desdeMin}
          hasta={curva.hastaMin}
          maxY={max}
          marcasX={horas.map((m) => ({ x: m, texto: horaEnPunto(m / 60) }))}
          ahora={{ x: ahoraMin, texto: "" }}
          cifra={hoy.length > 0 ? "Hoy" : null}
          cifraReferencia={ayer.length > 0 ? { valor: "Ayer", texto: "" } : null}
          continuo
          guiaHasta={ahoraMin}
          leer={(m) => {
            const cH = valorEn(curva.hoy, m);
            const cA = valorEn(curva.ayer, m);
            return (
              <>
                <span className="block opacity-85">Hasta las {horaTexto(m)}</span>
                <span className="block">Hoy <b>{soles(cH)}</b></span>
                <span className="block">Ayer <b>{soles(cA)}</b></span>
                <b className={`block ${cH >= cA ? "cmp-tip-sube" : "cmp-tip-baja"}`}>{cH >= cA ? "▲ +" : "▼ −"}{soles(Math.abs(cH - cA))}</b>
              </>
            );
          }}
          alto={Math.max(alto, 208)}
          etiqueta="Venta acumulada por hora, hoy contra ayer"
        />
        </div>
      </div>
    </section>
  );
}

/** Cómo te pagaron: la barra es hoy; la marca es lo que vendió ayer en TODO el día con ese medio. */
function ComoTePagaron({ hoy, ayer }: Pick<Props, "hoy" | "ayer">) {
  const filas = useMemo(() => metodosComparados(hoy, ayer), [hoy, ayer]);
  const mx = Math.max(1, ...filas.map((f) => Math.max(f.hoy, f.ayerDia))) * 1.04;
  return (
    <section data-guia="caja.como-pagaron" className="card-cayla anim-sube p-5 max-sm:p-4" style={{ "--i": 5 } as CSSProperties}>
      <TituloSeccion ayuda="La barra es lo de hoy; la rayita marca dónde terminó ayer cada medio." dato={filas.length > 0 ? "Hoy contra todo ayer" : undefined}>
        Cómo te pagaron
      </TituloSeccion>
      {filas.length === 0 ? (
        <Vacio tamano="chico" alinear="izquierda" className="mt-2 px-0" icono={<Wallet />}>Sin ventas todavía.</Vacio>
      ) : (
        <ul className="mt-2 divide-y divide-sand">
          {filas.map((f, i) => {
            const color = COLOR_METODO[f.metodo] ?? "var(--color-taupe)";
            return (
              <li key={f.metodo} className="cmp-metodo">
                <span className="flex min-w-0 items-center gap-2 text-tinta">
                  <i aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
                  {NOMBRE_METODO[f.metodo] ?? f.metodo}
                </span>
                <b className="cmp-metodo-monto">{soles(f.hoy)}</b>
                <span aria-hidden className="cmp-carril" style={{ "--i": i } as CSSProperties}>
                  <span className="cmp-carril-barra" style={{ width: `${(f.hoy / mx) * 100}%`, background: color }} />
                  <span className="cmp-carril-marca" style={{ left: `${(f.ayerDia / mx) * 100}%` }} />
                </span>
                <span className="cmp-metodo-monto text-detalle text-secundario">ayer {soles(f.ayerDia)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** El ancho (px) que una hora necesita para escribir su diferencia: «+1,240» a 13 px con aire. Con menos, solo la mejor y la más floja. */
const ANCHO_HORA = 38;
/** Y el que necesita su nombre: «10 a. m.». Con menos, se escribe cada dos o tres horas, contando desde la de ahora. */
const ANCHO_NOMBRE_HORA = 54;

/** Dónde ganas y dónde pierdes: cada hora de hoy menos la misma hora de ayer. La hora en curso va rayada y se compara por minutos. */
function DondeGanasYPierdes({ hoy, ayer, ahoraMin }: Omit<Props, "horaCierreMin">) {
  const filas = useMemo(() => horasComparadas(hoy, ayer, ahoraMin), [hoy, ayer, ahoraMin]);
  const { mejor, peor } = mejorYPeorHora(filas);
  const zona = useRef<HTMLDivElement>(null);
  const ancho = useAnchoDe(zona);
  const porHora = filas.length > 0 ? ancho / filas.length : 0;
  const aprieta = porHora < ANCHO_HORA;
  const cada = porHora > 0 ? Math.ceil(ANCHO_NOMBRE_HORA / porHora) : 1;
  const rotulo = (f: HoraComparada) => `De ${horaEnPunto(f.hora)} a ${f.enCurso ? horaTexto(ahoraMin) : horaEnPunto(f.hora + 1)}`;
  return (
    <section data-guia="caja.donde-ganas" className="card-cayla anim-sube p-5 max-sm:p-4" style={{ "--i": 7 } as CSSProperties}>
      <TituloSeccion
        ayuda="Cada barra es una hora: lo vendido hoy menos lo de ayer a esa hora. La barra rayada es la hora en curso y se compara hasta el mismo minuto de ayer."
        dato={hoy.length > 0 ? "Hora por hora, contra ayer" : undefined}
      >
        Dónde ganas y dónde pierdes
      </TituloSeccion>
      {hoy.length === 0 || filas.length === 0 ? (
        <Vacio tamano="chico" icono={<ChartColumn />}>Se llena con la primera venta del día.</Vacio>
      ) : (
        <div className="cmp-horas">
          {/* Las barras por tiempo del sistema (ronda 14): hacia arriba en verde lo que vendiste de más, hacia abajo en ámbar lo de menos. */}
          <div ref={zona} className="min-w-0">
            <BarrasTiempo
              alto={156}
              cifras="todas"
              barras={filas.map((f, i) => ({
                clave: String(f.hora),
                valor: f.diferencia,
                etiqueta: (filas.length - 1 - i) % cada === 0 ? horaEnPunto(f.hora) : "",
                fuerte: f.enCurso,
                tono: f.diferencia >= 0 ? "verde" : "ambar",
                rayada: f.enCurso,
                cifra: aprieta && f !== mejor && f !== peor ? "" : diferenciaCorta(f.diferencia),
                tip: (
                  <>
                    <span className="block opacity-85">{rotulo(f)}</span>
                    <span className="block">Hoy <b>{soles(f.hoy)}</b></span>
                    <span className="block">Ayer <b>{soles(f.ayer)}</b></span>
                  </>
                ),
              }))}
              etiqueta="Dónde ganas y dónde pierdes: cada hora de hoy menos la misma hora de ayer"
            />
          </div>
          <dl className="cmp-extremos">
            <HoraExtrema rotulo="Tu mejor hora" fila={mejor} sinNada="Ninguna supera a ayer" />
            <HoraExtrema rotulo="La más floja" fila={peor} sinNada="Ninguna bajo ayer" />
          </dl>
        </div>
      )}
    </section>
  );
}

const diferenciaCorta = (n: number) => {
  const r = Math.round(n);
  return r === 0 ? "Igual" : `${r > 0 ? "+" : "−"}${Math.abs(r).toLocaleString("es-PE")}`;
};

function HoraExtrema({ rotulo, fila, sinNada }: { rotulo: string; fila: HoraComparada | null; sinNada: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-detalle text-secundario">{rotulo}</dt>
      <dd className="cmp-cifra">
        <span className="font-display">{fila ? horaEnPunto(fila.hora) : "—"}</span>
      </dd>
      <dd className="text-detalle tabular-nums text-secundario">{fila ? `${soles(Math.abs(fila.diferencia))} ${fila.diferencia > 0 ? "más" : "menos"} que ayer` : sinNada}</dd>
    </div>
  );
}

/**
 * Caja con «hoy contra ayer», en el orden de ADR-0785: el titular; a la izquierda el cajón y las ventas, a la derecha los movimientos con
 * los que se cuadra; y al final los gráficos. Las dos filas de dos columnas comparten la misma línea del medio.
 */
export function ComparativaCaja({
  hoy,
  ayer,
  ahoraMin,
  horaCierreMin,
  cajon,
  movimientos,
  reparto = null,
}: Props & { cajon: ReactNode; movimientos: ReactNode; /** De quién es lo vendido (ADR-0532), solo en Lima. */ reparto?: ReactNode }) {
  return (
    <>
      <VeredictoCaja hoy={hoy} ayer={ayer} ahoraMin={ahoraMin} />
      <div className="cmp-dosc">
        <div className="cmp-izq">
          {cajon}
          <ClientesYTicket hoy={hoy} ayer={ayer} ahoraMin={ahoraMin} />
          {reparto}
        </div>
        {movimientos}
      </div>
      <div className="cmp-dosc">
        <ComoTePagaron hoy={hoy} ayer={ayer} />
        <GraficoAcumulado hoy={hoy} ayer={ayer} ahoraMin={ahoraMin} horaCierreMin={horaCierreMin} />
      </div>
      <DondeGanasYPierdes hoy={hoy} ayer={ayer} ahoraMin={ahoraMin} />
    </>
  );
}
