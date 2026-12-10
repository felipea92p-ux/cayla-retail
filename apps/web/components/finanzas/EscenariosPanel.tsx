"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { Chip } from "@/components/ui/Chip";
import { CabeceraReportes } from "@/components/finanzas/CabeceraReportes";
import { CabeceraBloque, InputFin, RadiosFin, SelectFin, Superficie } from "@/components/finanzas/kit";
import { GraficoSemanas } from "@/components/finanzas/GraficoSemanas";
import { descargarBlob } from "@/lib/exportar-csv";
import { sumarDias } from "@/lib/fechas-lima";
import { fechaCorta, parsearMonto, textoMes } from "@/lib/gastos-reglas";
import type { FilaER } from "@/lib/resultados-reglas";
import {
  PALANCAS_INICIALES,
  SIN_COMPRA_DE_CAMPANA,
  alquilerDePartida,
  cajaDiaria,
  conclusiones,
  csvEscenario,
  etiquetaMesBase,
  etiquetaSemana,
  etiquetasEje,
  hayCambios,
  proyectar,
  soles,
  tiendaInicial,
  textoSinAlquiler,
  tiendasDeLaProyeccion,
  utilidadConCambios,
  type EntregasDelTaller,
  type Palancas,
  type Parte,
  type Proyeccion,
} from "@/lib/flujo-caja-reglas";
import { BotonDescargar } from "@/components/ui/BotonDescargar";
import { ChartColumn } from "lucide-react";
import { Vacio } from "@/components/ui/Vacio";

// Finanzas ▸ Reportes ▸ Escenarios (ADR-0195 F6), dibujado como el spike aprobado (`vistaEscenarios`, «¿Qué pasa si…?»): a
// la izquierda las palancas; a la derecha qué pasaría, la utilidad de cada unidad y la caja de las próximas semanas. Es la
// MISMA cuenta del flujo de caja (`proyectar`, que sin palancas da las semanas de la base) y la del estado de resultados
// (F5), rehechas aquí con los valores movidos. Nada se guarda: al salir de la pantalla, vuelve a como está.

const entra = (i: number) => ({ className: "anim-entra", style: { ["--i" as string]: i } as CSSProperties });
const pintar = (partes: Parte[]): ReactNode => partes.map((p, i) => (typeof p === "string" ? <span key={i}>{p}</span> : <b key={i}>{p.b}</b>));
const pct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} %`;
const redondear = (v: number, paso: number) => Math.round(v / paso) * paso;
const MOVER = [-2, -1, 1, 2, 3] as const;
const textoMover = (n: number) => (n < 0 ? `${-n} ${n === -1 ? "semana" : "semanas"} antes` : `${n} ${n === 1 ? "semana" : "semanas"} después`);

export function EscenariosPanel({
  proyeccion,
  resultados,
  entregas = null,
  mesBase,
  hoy,
  vePlan = false,
  tiendaPedida = null,
}: {
  proyeccion: Proyeccion | null;
  /** El estado de resultados del último mes completo (F5). `null` si no se pudo leer. */
  resultados: FilaER[] | null;
  /** Lo que el Taller le entregó a cada tienda en el mes de partida (ADR-0739, 8c); sin dato, una sola tienda no le llega al Taller. */
  entregas?: EntregasDelTaller | null;
  mesBase: string;
  hoy: string;
  /** La cuenta ve el Plan de campaña (módulo `plan_compra`): la línea de la compra planeada lleva su enlace. */
  vePlan?: boolean;
  /** La sede que pide la URL (`?sede=`): si es una de estas tiendas, el simulador arranca en ella. La lleva el aviso de una tienda que perdió. */
  tiendaPedida?: string | null;
}) {
  const tiendas = useMemo(() => {
    const deProy = proyeccion ? tiendasDeLaProyeccion(proyeccion).map((t) => ({ id: t.id, nombre: t.nombre })) : [];
    const deER = (resultados ?? []).filter((f) => f.unidad === "tienda" && f.ubicacionId && !deProy.some((t) => t.id === f.ubicacionId));
    return [...deProy, ...deER.map((f) => ({ id: f.ubicacionId!, nombre: f.nombre }))];
  }, [proyeccion, resultados]);
  const inicial = useMemo<Palancas>(() => ({ ...PALANCAS_INICIALES, tienda: tiendaInicial(resultados ?? [], tiendas, tiendaPedida) }), [resultados, tiendas, tiendaPedida]);
  const [p, setP] = useState<Palancas>(inicial);
  const [montoNuevo, setMontoNuevo] = useState("1000");
  const cambiar = (x: Partial<Palancas>) => setP((a) => ({ ...a, ...x }));

  const nombreTienda = tiendas.find((t) => t.id === p.tienda)?.nombre ?? null;
  const filaTienda = (resultados ?? []).find((f) => f.ubicacionId === p.tienda);
  // La tabla y la caja restan contra el MISMO alquiler del que parte el deslizador (tarea 11).
  const partida = alquilerDePartida(filaTienda, proyeccion?.salidas, p.tienda);
  const alquilerActual = partida.monto;
  const utilidad = resultados && resultados.length ? utilidadConCambios(resultados, p, alquilerActual, entregas) : null;
  const base = proyeccion ? proyectar(proyeccion) : [];
  const nuevo = proyeccion ? proyectar(proyeccion, p, alquilerActual) : [];
  const pagos = (proyeccion?.salidas ?? []).filter((s) => s.tipo === "vencimiento").sort((a, b) => b.monto - a.monto);
  const pago = p.moverPago ? pagos.find((s) => s.id === p.moverPago!.id) : null;
  const nuevaFecha = pago && p.moverPago ? sumarDias(pago.fecha, 7 * p.moverPago.semanas) : null;
  const pagoMovido =
    pago && nuevaFecha && proyeccion
      ? { titulo: pago.titulo, monto: pago.monto, de: pago.fecha, a: nuevaFecha > proyeccion.hasta ? null : nuevaFecha < proyeccion.desde ? proyeccion.desde : nuevaFecha }
      : null;
  const frases = proyeccion
    ? conclusiones({ utilidad, palancas: p, nombreTienda, cajaBase: cajaDiaria(proyeccion), cajaNueva: cajaDiaria(proyeccion, p, alquilerActual), semanas: proyeccion.semanas.length, minimo: proyeccion.minimoCaja, pagoMovido })
    : [];
  const movido = hayCambios(p, alquilerActual);
  // La utilidad de la tabla es la del último mes completo; lo de hoy es solo la caja.
  const enMesBase = etiquetaMesBase(mesBase);
  const mesEnFrase = enMesBase.slice(3);

  const descargar = () => {
    descargarBlob(`escenario-${hoy}.csv`, new Blob([csvEscenario(base, nuevo, utilidad, mesBase)], { type: "text/csv;charset=utf-8" }));
  };
  const volver = () => {
    setP(inicial);
    setMontoNuevo("1000");
  };

  return (
    <div className="space-y-6">
      <CabeceraReportes
        titulo="¿Qué pasa si…?"
        bajada="Mueve los valores y mira qué pasa con la utilidad y con tu caja. No se guarda nada."
        acciones={
          <>
            <Chip versalitas={false}>CAYLA entera</Chip>
            <BotonDescargar onClick={descargar} disabled={!proyeccion} guia="fin-reportes.excel">
              Descargar Excel
            </BotonDescargar>
          </>
        }
      />


      <section className="fin-dos-col fin-esc">
        <div {...entra(1)} data-guia="fin-escenarios.valores">
          <Superficie pad>
            <CabeceraBloque titulo="Mueve los valores" bajada={`Parte de ${textoMes(mesBase).split(" ")[0]}, el último mes completo, y de tu caja de hoy.`}>
              <button type="button" className="btn-cayla btn-sutil btn-sm" onClick={volver} disabled={!movido} data-guia="fin-escenarios.volver">
                Volver a como está
              </button>
            </CabeceraBloque>

            {tiendas.length > 1 && (
              <div className="fin-campo-esc" data-guia="fin-escenarios.tienda">
                <label htmlFor="esc-tienda">¿Qué tienda?</label>
                <SelectFin
                  id="esc-tienda"
                  valor={p.tienda ?? ""}
                  onValor={(tienda) => cambiar({ tienda, ventasTienda: 0, alquilerTienda: null, cerrarTienda: false })}
                  opciones={tiendas.map((t) => ({ valor: t.id, texto: t.nombre }))}
                />
              </div>
            )}

            {nombreTienda && alquilerActual !== null && alquilerActual > 0 && (
              <Deslizador
                guia="fin-escenarios.alquiler"
                id="esc-alquiler"
                nombre={`Alquiler de ${nombreTienda}`}
                valor={Math.round(p.alquilerTienda ?? alquilerActual)}
                texto={soles(p.alquilerTienda ?? alquilerActual)}
                min={redondear(alquilerActual * 0.5, 100)}
                max={redondear(alquilerActual * 1.5, 100)}
                paso={50}
                deshabilitado={p.cerrarTienda}
                onValor={(v) => cambiar({ alquilerTienda: v })}
              />
            )}
            {nombreTienda && partida.sinEnResultado && alquilerActual !== null && (
              <Aviso tono="info" chico className="mb-4">
                {textoSinAlquiler(mesBase, nombreTienda, alquilerActual)}
              </Aviso>
            )}
            {nombreTienda && (
              <Deslizador
                guia="fin-escenarios.ventas-tienda"
                id="esc-ventas-tienda"
                nombre={`Ventas de ${nombreTienda}`}
                valor={p.ventasTienda}
                texto={pct(p.ventasTienda)}
                min={-20}
                max={40}
                paso={1}
                deshabilitado={p.cerrarTienda}
                onValor={(v) => cambiar({ ventasTienda: v })}
              />
            )}
            <Deslizador
              guia="fin-escenarios.ventas-todas"
              id="esc-ventas-todas"
              nombre="Ventas de todas las tiendas"
              valor={p.ventasTodas}
              texto={pct(p.ventasTodas)}
              min={-20}
              max={30}
              paso={1}
              onValor={(v) => cambiar({ ventasTodas: v })}
            />

            {pagos.length > 0 && (
              <div className="fin-opcion-esc" data-marcada={p.moverPago ? "" : undefined} data-guia="fin-escenarios.mover-pago">
                <label className="fin-opcion-esc-fila" data-guia="fin-escenarios.mover-pago-marca">
                  <input
                    type="checkbox"
                    checked={!!p.moverPago}
                    onChange={(e) => cambiar({ moverPago: e.target.checked ? { id: pagos[0]!.id, semanas: 1 } : null })}
                  />
                  <span>
                    <b>Pasar un pago a otra semana</b>
                    <small>
                      {pagoMovido
                        ? `${soles(pagoMovido.monto)} del ${fechaCorta(pagoMovido.de)} ${pagoMovido.a ? `al ${fechaCorta(pagoMovido.a)}` : "a después de estas semanas"}. Hay que hablarlo con el proveedor.`
                        : `${soles(pagos[0]!.monto)} a ${pagos[0]!.titulo}, que vence el ${fechaCorta(pagos[0]!.fecha)}, u otro de lo que se debe.`}
                    </small>
                  </span>
                </label>
                {p.moverPago && (
                  <div className="fin-opcion-esc-campos" data-guia="fin-escenarios.mover-pago-campos">
                    <SelectFin
                      etiqueta="Qué pago"
                      valor={p.moverPago.id}
                      onValor={(id) => cambiar({ moverPago: { id, semanas: p.moverPago!.semanas } })}
                      opciones={pagos.map((s) => ({ valor: s.id, texto: `${s.titulo} · ${soles(s.monto)} · ${s.atrasada ? "vencido" : `vence ${fechaCorta(s.fecha)}`}` }))}
                    />
                    <SelectFin
                      etiqueta="Cuántas semanas"
                      valor={String(p.moverPago.semanas)}
                      onValor={(n) => cambiar({ moverPago: { id: p.moverPago!.id, semanas: Number(n) } })}
                      opciones={MOVER.map((n) => ({ valor: String(n), texto: textoMover(n) }))}
                    />
                  </div>
                )}
              </div>
            )}

            {nombreTienda && (
              <div className="fin-opcion-esc" data-guia="fin-escenarios.cerrar-tienda">
                <label className="fin-opcion-esc-fila">
                  <input type="checkbox" checked={p.cerrarTienda} onChange={(e) => cambiar({ cerrarTienda: e.target.checked })} />
                  <span>
                    <b>Cerrar {nombreTienda}</b>
                    <small>Sin sus ventas ni sus costos; lo que se invirtió en ella se sigue depreciando.</small>
                  </span>
                </label>
              </div>
            )}

            <div className="fin-opcion-esc" data-marcada={p.gastoNuevo ? "" : undefined} data-guia="fin-escenarios.gasto-nuevo">
              <label className="fin-opcion-esc-fila" data-guia="fin-escenarios.gasto-nuevo-marca">
                <input
                  type="checkbox"
                  checked={!!p.gastoNuevo}
                  onChange={(e) => {
                    const m = parsearMonto(montoNuevo);
                    cambiar({ gastoNuevo: e.target.checked ? { monto: m.ok ? m.valor : 0, mensual: true, semana: 0 } : null });
                  }}
                />
                <span>
                  <b>Un gasto nuevo</b>
                  <small>Contratar a alguien, una máquina, comprar mercadería, un local más: cuánto y desde cuándo.</small>
                </span>
              </label>
              {p.gastoNuevo && proyeccion && (
                <div className="fin-opcion-esc-campos" data-guia="fin-escenarios.gasto-campos">
                  <div className="fin-con-unidad">
                    <span>S/</span>
                    <InputFin
                      data-guia="fin-escenarios.gasto-monto"
                      aria-label="Monto del gasto nuevo"
                      inputMode="decimal"
                      value={montoNuevo}
                      onChange={(e) => {
                        setMontoNuevo(e.target.value);
                        const m = parsearMonto(e.target.value);
                        cambiar({ gastoNuevo: { ...p.gastoNuevo!, monto: m.ok ? m.valor : 0 } });
                      }}
                    />
                  </div>
                  <RadiosFin
                    nombre="esc-frecuencia"
                    etiqueta="Cada cuánto"
                    valor={p.gastoNuevo.mensual ? "mes" : "una"}
                    onValor={(v) => cambiar({ gastoNuevo: { ...p.gastoNuevo!, mensual: v === "mes" } })}
                    opciones={[
                      { valor: "mes", texto: "Cada mes" },
                      { valor: "una", texto: "Una vez" },
                    ]}
                  />
                  <SelectFin
                    etiqueta="Desde qué semana"
                    valor={String(p.gastoNuevo.semana)}
                    onValor={(i) => cambiar({ gastoNuevo: { ...p.gastoNuevo!, semana: Number(i) } })}
                    opciones={proyeccion.semanas.map((w, i) => ({ valor: String(i), texto: `Desde la semana del ${etiquetaSemana(w.desde, w.hasta)}` }))}
                  />
                </div>
              )}
            </div>
          </Superficie>
        </div>

        <div className="fin-columna">
          <div {...entra(2)} data-guia="fin-escenarios.que-pasaria">
            <Superficie pad>
              <CabeceraBloque titulo="Qué pasaría" bajada={`Comparado con ${mesEnFrase} y con tu caja de hoy.`} />
              {frases.length ? (
                <ul className="fin-conclusiones" aria-live="polite">
                  {frases.map((f, i) => (
                    <li key={i}>{pintar(f)}</li>
                  ))}
                </ul>
              ) : (
                <Vacio tamano="chico" alinear="izquierda" className="px-0" icono={<ChartColumn />}>
                  Sin la proyección de la caja no hay con qué comparar.
                </Vacio>
              )}
            </Superficie>
          </div>

          <div {...entra(3)} data-guia="fin-escenarios.utilidad">
            {utilidad ? (
              <Superficie>
                <div className="fin-tabla-wrap">
                  <table className="fin-tabla fin-tabla-utilidad">
                    <caption className="sr-only">Utilidad al mes de cada unidad, en {mesEnFrase} y con el cambio</caption>
                    <thead>
                      <tr>
                        <th>Utilidad al mes</th>
                        <th className="fin-num">{enMesBase}</th>
                        <th className="fin-num">Con el cambio</th>
                        <th className="fin-num">Diferencia</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...utilidad.unidades, { ubicacionId: "cayla", nombre: "CAYLA", antes: utilidad.cayla.antes, despues: utilidad.cayla.despues }].map((u) => {
                        const dif = Math.round(u.despues) - Math.round(u.antes);
                        const total = u.ubicacionId === "cayla";
                        return (
                          <tr key={u.ubicacionId ?? u.nombre} className={total ? "fin-total-t" : undefined}>
                            <td data-l="Unidad">{total ? <b>CAYLA</b> : u.nombre}</td>
                            <td className="fin-num" data-l={enMesBase}>
                              {soles(u.antes)}
                            </td>
                            <td className="fin-num" data-l="Con el cambio">
                              <b>{soles(u.despues)}</b>
                            </td>
                            <td className={`fin-num ${dif < 0 ? "fin-dif-baja" : dif > 0 ? "fin-dif-sube" : ""}`} data-l="Diferencia">
                              {dif === 0 ? "—" : `${dif > 0 ? "+" : "−"}${soles(Math.abs(dif))}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Superficie>
            ) : (
              <div className="nota-cayla">
                <b>La utilidad sale de Ganancias y pérdidas de {textoMes(mesBase)}</b> (Estados financieros) y todavía no se pudo leer: por
                ahora el escenario solo mueve tu caja.
              </div>
            )}
          </div>

          {proyeccion && (
            <div {...entra(4)} data-guia="fin-escenarios.caja">
              <Superficie pad>
                <CabeceraBloque titulo="Tu caja con el cambio" bajada={`Próximas ${proyeccion.semanas.length} semanas. Cada barra es cómo cierra la semana: dentro de ella puede bajar más.`} />
                <GraficoSemanas
                  etiqueta={`Tu caja con el cambio, contra tu mínimo de ${soles(proyeccion.minimoCaja)}`}
                  alto={190}
                  ancho={460}
                  etiquetaValor={soles}
                  umbral={proyeccion.minimoCaja}
                  umbralTexto={`tu mínimo de caja: ${soles(proyeccion.minimoCaja)}`}
                  barras={nuevo.map((w, i) => {
                    const eje = etiquetasEje(nuevo.map((x) => x.desde));
                    return {
                      nombre: eje[i] ?? "",
                      valor: w.saldo,
                      mala: w.bajoMinimo,
                      malaTexto: "bajo el mínimo",
                      titulo: etiquetaSemana(w.desde, w.hasta),
                      lineas: [`Entra ${soles(w.entra)} · Sale ${soles(w.sale)}`, `Queda ${soles(w.saldo)} (hoy: ${soles(base[i]?.saldo ?? w.saldo)})`],
                    };
                  })}
                />
                <p className="mt-3 text-sm text-taupe" data-guia="fin-escenarios.sin-compra">
                  {SIN_COMPRA_DE_CAMPANA}{" "}
                  {vePlan ? (
                    <>
                      Lo que falta pedir y cuánto aguanta tu caja lo ves en el{" "}
                      <Link href="/compras/plan" className="btn-enlace">
                        Plan de campaña
                      </Link>
                      ; para probarla aquí, márcala como «Un gasto nuevo».
                    </>
                  ) : (
                    "Para probarla aquí, márcala como «Un gasto nuevo»."
                  )}
                </p>
              </Superficie>
            </div>
          )}
        </div>
      </section>

      <div className="nota-cayla" data-guia="fin-escenarios.nota">
        Un escenario no reemplaza la conversación: bajar un alquiler hay que negociarlo y vender 15 % más requiere un plan. Lo que sí hace es decirte{" "}
        <b>cuánto vale</b> cada decisión antes de tomarla.
      </div>
    </div>
  );
}

function Deslizador({
  guia,
  id,
  nombre,
  valor,
  texto,
  min,
  max,
  paso,
  deshabilitado = false,
  onValor,
}: {
  /** Ancla de la guía interactiva (`data-guia`, ADR-0389): cada deslizador explica otra cosa. */
  guia: string;
  id: string;
  nombre: string;
  valor: number;
  texto: string;
  min: number;
  max: number;
  paso: number;
  deshabilitado?: boolean;
  onValor: (v: number) => void;
}) {
  return (
    <div className="fin-campo-esc" data-apagado={deshabilitado ? "" : undefined} data-guia={guia}>
      <label htmlFor={id}>
        {nombre}
        <b>{texto}</b>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={paso}
        value={Math.min(max, Math.max(min, valor))}
        aria-valuetext={texto}
        disabled={deshabilitado}
        onChange={(e) => onValor(Number(e.target.value))}
      />
    </div>
  );
}
