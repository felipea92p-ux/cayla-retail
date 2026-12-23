"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { leerDiario } from "@/lib/diario-entero";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { Herramientas, ListaDatos, PieTabla, Superficie } from "@/components/finanzas/kit";
import { fechaCorta, mesDe } from "@/lib/gastos-reglas";
import {
  avisosER,
  claveUnidad,
  columnasER,
  conceptosER,
  deltaTexto,
  fuentesDe,
  leerLineaDiario,
  leerVerER,
  margenSinVenderDe,
  mesNombre,
  NOTA_MES_CERRADO,
  nombreCorto,
  origenDeCifra,
  porcentaje,
  solesER,
  type ConceptoER,
  type FilaER,
  type LineaDiario,
} from "@/lib/resultados-reglas";
import { Aviso } from "@/components/ui/Aviso";
import { fallaLegible } from "@/lib/gastos-telar-reglas";
import { CalendarX } from "lucide-react";
import { Vacio } from "@/components/ui/Vacio";
import { notaResultadosClaure, type VentasClaure } from "@/lib/cuenta-claure-reglas";

// Estados financieros ▸ Ganancias y pérdidas ▸ el formato formal (ADR-0195 F5; desde ADR-0585 va plegado al pie de Ganancias y pérdidas): UNA tarjeta con
// «Comparar» y el cuadro (conceptos en filas, unidades en columnas, CAYLA al final) → dos notas. Cada cifra se puede tocar: abre las
// líneas del diario de las que sale. La sede y el mes los elige la barra del telar; las cuentas contables no se muestran (van en lo que
// se descarga, Felipe 2026-10-30). La pantalla no calcula plata: todo viene de `fn_estado_resultados`.

const entra = (i: number, clase = "") => ({
  className: `anim-entra ${clase}`.trim(),
  style: { ["--i" as string]: i } as CSSProperties,
});

type Origen = { concepto: ConceptoER; columna: FilaER };

export function EstadoResultadosPanel({
  filas,
  anteriores,
  veTodo,
  sedeActual,
  verParam,
  mes,
  desde,
  hasta,
  titulo,
  mesPrevio,
  hoy,
  comparar,
  cerradas,
  claure,
  fallas,
  avisoConteos,
  hrefDePerdidas,
}: {
  filas: FilaER[];
  anteriores: FilaER[] | null;
  veTodo: boolean;
  sedeActual: string | null;
  verParam: string | undefined;
  mes: string;
  /** Las fechas que se miran: de ahí sale cada cifra al abrirla. */
  desde: string;
  hasta: string;
  /** «Octubre 2026», «5 al 20 de octubre 2026». */
  titulo: string;
  /** Con qué se compara; `null` si no se puede comparar: va por mes. */
  mesPrevio: string | null;
  hoy: string;
  comparar: boolean;
  /** Las unidades de este mes que ya están cerradas (llave de `claveUnidad`): su columna es la foto congelada. */
  cerradas: string[];
  /** Lo vendido de CLAURE en el mes: no suma al ingreso ni al costo de CAYLA, y la nota dice cuánto se dejó fuera. */
  claure: VentasClaure | null;
  fallas: string[];
  /** Si este cuadro mira o compara fechas en que las pérdidas y sobrantes de inventario no contaban. */
  avisoConteos: string | null;
  /** A dónde ir a verlas; `null` si la cuenta no puede abrir esa pantalla. */
  hrefDePerdidas: string | null;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const params = useSearchParams();
  const [origen, setOrigen] = useState<Origen | null>(null);
  const notaClaure = notaResultadosClaure(claure);

  const ver = leerVerER(verParam, filas, veTodo, sedeActual);
  const columnas = useMemo(() => columnasER(filas, ver), [filas, ver]);
  // Lo que cambió el margen del Taller sin vender (ADR-0734, act. 4): «De dónde sale» lo muestra en el costo de «Venta interna» y de CAYLA.
  const margenSinVender = useMemo(() => margenSinVenderDe(filas), [filas]);
  const conceptos = useMemo(() => conceptosER(columnas), [columnas]);
  const previas = useMemo(() => new Map((anteriores ?? []).map((f) => [claveUnidad(f), f])), [anteriores]);
  const enCurso = mes === mesDe(hoy);
  const cerrada = (c: FilaER) => cerradas.includes(claveUnidad(c));
  const avisos = [...avisosER(columnas, enCurso), ...(columnas.some(cerrada) ? [{ tono: "pizarra" as const, texto: NOTA_MES_CERRADO }] : [])];
  const ventasDe = (f: FilaER) => f.ventas;

  const ir = (cambios: Record<string, string | null>) => {
    const p = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    router.push(`${ruta}?${p.toString()}`, { scroll: false });
  };


  return (
    <div className="space-y-6">
      {fallas.map((f) => (
        <Aviso key={f} tono="error">
          {fallaLegible(f)}
        </Aviso>
      ))}

      <div {...entra(1)}>
        <Superficie>
          <Herramientas>
            <label className={`btn-cayla btn-sutil gap-2 ${mesPrevio ? "" : "hidden"}`} data-guia="fin-resultados.comparar">
              <input type="checkbox" checked={comparar} onChange={(e) => ir({ comparar: e.target.checked ? "1" : null })} />
              Comparar con {mesPrevio ? mesNombre(mesPrevio) : ""}
            </label>
            <span className="ml-auto text-sm text-taupe">Toca una cifra para ver de qué filas sale.</span>
          </Herramientas>

          {columnas.length ? (
            // La caja que mide (`fin-eerr-marco`) no es la que se desliza: una caja no puede preguntar por su propio ancho, y el relleno
            // que saca el foco de debajo de las columnas fijas va en la que se desliza (finanzas.css, «El cuadro por sede se desliza»).
            <div className="fin-eerr-marco">
              <div className="fin-tabla-wrap" data-guia="fin-resultados.tabla">
                <table className="fin-eerr">
                  <thead>
                    <tr>
                      <th scope="col">Concepto</th>
                      {columnas.map((c) => (
                        <th key={claveUnidad(c)} scope="col" className={c.unidad === "consolidado" ? "fin-eerr-cons" : undefined}>
                          {nombreCorto(c)}
                          <span className="fin-delta">{[subtituloColumna(c, enCurso), cerrada(c) ? "cerrado" : ""].filter(Boolean).join(" · ")}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {conceptos.map((k) => {
                      const fila = (
                        <tr key={k.clave} className={k.tipo === "sub" ? "fin-eerr-sub" : k.tipo === "total" ? "fin-eerr-total" : undefined}>
                          <td>{k.nombre}</td>
                          {columnas.map((c) => (
                            <Celda
                              key={claveUnidad(c)}
                              concepto={k}
                              columna={c}
                              previa={comparar ? (previas.get(claveUnidad(c)) ?? null) : null}
                              mesPrevio={mesPrevio ?? mes}
                              onAbrir={() => setOrigen({ concepto: k, columna: c })}
                            />
                          ))}
                        </tr>
                      );
                      if (k.tipo === "linea") return fila;
                      // El rótulo va una vez, en la columna del concepto: «52,7 % de la venta» repetido en cada celda era lo más ancho de
                      // su columna y empujaba a CAYLA fuera de la vista a 1440 px (2026-12-05). Sin ventas en ninguna columna, no hay fila.
                      // «Venta interna» no es un lugar: un porcentaje sobre una venta que resta no dice nada (ADR-0734).
                      const pcts = columnas.map((c) => (c.unidad === "venta_interna" ? null : porcentaje(k.valor(c), ventasDe(c))));
                      if (!pcts.some(Boolean)) return fila;
                      return [
                        fila,
                        <tr key={`${k.clave}-pct`} className="fin-eerr-pct">
                          <td>% de la venta</td>
                          {columnas.map((c, i) => (
                            <td key={claveUnidad(c)} className={c.unidad === "consolidado" ? "fin-eerr-cons" : undefined}>
                              {pcts[i] ?? ""}
                            </td>
                          ))}
                        </tr>,
                      ];
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <Vacio tamano="chico" className="py-8" icono={<CalendarX />}>No hay números que mostrar para este mes.</Vacio>
          )}

          {avisos.length > 0 && (
            <PieTabla>
              <ul className="fin-avisos" data-guia="fin-resultados.avisos">
                {avisos.map((a) => (
                  <li key={a.texto}>
                    <Chip tono={a.tono}>{a.tono === "rojo" ? "No cuadra" : a.tono === "ambar" ? "Ojo" : "Nota"}</Chip>
                    <span>{a.texto}</span>
                  </li>
                ))}
              </ul>
            </PieTabla>
          )}
        </Superficie>
      </div>

      {avisoConteos && (
        <div {...entra(2, "nota-cayla")}>
          {avisoConteos}
          {hrefDePerdidas && (
            <>
              {" "}
              <Link href={hrefDePerdidas} className="btn-enlace">
                Ver las pérdidas
              </Link>
            </>
          )}
        </div>
      )}

      {notaClaure && (
        <div {...entra(2, "nota-cayla")} data-guia="fin-resultados.claure">
          {notaClaure}
        </div>
      )}

      {veTodo ? (
        <div {...entra(2, "fin-dos-col")} data-guia="fin-resultados.notas">
          <div className="nota-cayla">
            <b>El Taller les vende a las tiendas</b>: cada caja con precio que una tienda recibe es su venta, y ese precio es el costo de la tienda. <b>«Venta interna»</b> resta esa venta y el margen del Taller en lo que las tiendas aún no venden: CAYLA no se vende a sí misma.
          </div>
          <div className="nota-cayla">
            <b>«De la empresa»</b>: lo que no es de ninguna tienda. Incluye a quienes trabajan en la central y en la Oficina Trujillo (con sus practicantes), más contador, publicidad, software y oficina. No se reparten entre tiendas.
          </div>
        </div>
      ) : (
        <div {...entra(2, "nota-cayla")} data-guia="fin-resultados.notas">
          Son los números de <b>tu tienda</b>. Los gastos de la empresa y del Taller los ve el líder, en CAYLA.
        </div>
      )}

      {origen && <OrigenCifra origen={origen} desde={desde} hasta={hasta} titulo={titulo} margenSinVender={margenSinVender} onCerrar={() => setOrigen(null)} />}
    </div>
  );
}

function subtituloColumna(c: FilaER, enCurso: boolean): string {
  if (c.unidad === "consolidado") return "suma de todo";
  if (c.unidad === "empresa") return "sin tienda";
  if (c.unidad === "taller") return "vende a las tiendas";
  if (c.unidad === "venta_interna") return "se resta en CAYLA";
  return enCurso ? "a la fecha" : "";
}

function Celda({
  concepto: k,
  columna: c,
  previa,
  mesPrevio,
  onAbrir,
}: {
  concepto: ConceptoER;
  columna: FilaER;
  previa: FilaER | null;
  mesPrevio: string;
  onAbrir: () => void;
}) {
  const v = k.valor(c);
  const cons = c.unidad === "consolidado" ? "fin-eerr-cons" : "";
  // Como el spike: una línea en cero, o el margen de quien no vende, es «—» (no «S/ 0»). «Venta interna» solo mueve la venta y el costo: su
  // margen y su utilidad son lo que cambió el margen del Taller sin vender (act. 4), y cuando no cambió también van con «—».
  if ((k.tipo === "linea" || (k.tipo === "sub" && c.ventas === 0) || c.unidad === "venta_interna") && Math.round(v) === 0) {
    return <td className={`${cons} fin-eerr-vacia`}>—</td>;
  }
  const delta = previa && (k.tipo !== "linea" || k.clave === "ventas") ? deltaTexto(v, k.valor(previa), mesPrevio) : null;
  const neg = k.tipo !== "linea" && v < 0 ? "fin-eerr-neg" : "";
  // Los sueldos que todavía no pagó Dynamic están provisionados con sus boletas (ADR-0453): se dice en la misma celda.
  const estimado = k.clave === "g62" && c.planillaEstimada > 0 ? (c.planilla - c.planillaEstimada > 0.5 ? "en parte provisionado" : "provisionado") : null;
  const contenido = (
    <>
      {solesER(v)}
      {estimado && <span className="fin-delta">{estimado}</span>}
      {delta && <span className="fin-delta">{delta}</span>}
    </>
  );
  return (
    <td className={`${cons} ${neg}`}>
      {k.tipo === "linea" ? (
        <button
          type="button"
          className="fin-eerr-celda"
          onClick={onAbrir}
          aria-label={`De dónde sale: ${k.nombre}, ${nombreCorto(c)}`}
          data-guia={k.clave === "ventas" ? "fin-resultados.celda" : undefined}
        >
          {contenido}
        </button>
      ) : (
        contenido
      )}
    </td>
  );
}

/** «De dónde sale»: las líneas del diario detrás de una cifra, agrupadas por la operación que las generó. */
function OrigenCifra({
  origen: { concepto: k, columna: c },
  desde,
  hasta,
  titulo,
  margenSinVender,
  onCerrar,
}: {
  origen: Origen;
  desde: string;
  hasta: string;
  titulo: string;
  margenSinVender: number;
  onCerrar: () => void;
}) {
  const [lineas, setLineas] = useState<LineaDiario[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    // Entero y en UNA lectura (ADR-0761): un mes de ventas da unas 5.400 líneas de diario y PostgREST corta en 1.000 sin error. Por páginas, cada
    // página volvía a calcular el diario entero; `leerDiario` lo pide una vez (y, si la base aún no tiene esa puerta, por páginas como antes).
    leerDiario(createClient(), { p_desde: desde, p_hasta: hasta, p_ubicacion_id: c.ubicacionId }).then(({ data, error: e }) => {
      if (!vivo) return;
      if (e) setError(e.message);
      else setLineas((data ?? []).map(leerLineaDiario));
    });
    return () => {
      vivo = false;
    };
  }, [desde, hasta, c.ubicacionId]);

  const o = lineas ? origenDeCifra(lineas, k.cuentas, claveUnidad(c), { margenSinVender }) : null;
  const fuentes = fuentesDe(k.clave, c.unidad);
  return (
    <Modal conCerrar
      variante="hoja"
      titulo={
        <>
          <span className="label-cayla mb-1 block font-sans text-xs font-semibold text-taupe">De dónde sale</span>
          {k.nombre} · {c.unidad === "consolidado" ? "CAYLA" : c.nombre}
        </>
      }
      subtitulo={`${titulo} · ${solesER(Math.abs(k.valor(c)))}`}
      onClose={onCerrar}
      tamano="mediana"
    >
      <p className="text-sm leading-relaxed text-taupe" data-guia="fin-resultados.origen">
        <b className="font-semibold text-tinta">Sale de</b> {fuentes.join("; ")}.
      </p>
      {k.clave === "g62" && c.planillaEstimada > 0 && (
        <Aviso tono="info" chico className="mt-3">
          {solesER(c.planillaEstimada)} de esta cifra están provisionados: lo que corresponde pagar hasta hoy según las boletas de Dynamic ({c.planillaPersonas}{" "}
          {c.planillaPersonas === 1 ? "persona" : "personas"}). Las horas de hoy son un cálculo con lo que lleva cada persona y se corrigen cuando cierra su jornada.
          Todavía no está en el diario, por eso estas líneas no lo suman; cuando Dynamic pague el período, entra lo pagado de verdad.
        </Aviso>
      )}
      {k.clave === "g62" && c.unidad === "empresa" && c.planillaPorSede.length > 0 && (
        <>
          <p className="label-cayla mb-1 mt-4 text-xs text-taupe">De lo provisionado, por sede</p>
          <ListaDatos
            filas={c.planillaPorSede.map((s) => ({
              dato: `${s.nombre} · ${s.personas} ${s.personas === 1 ? "persona" : "personas"}`,
              valor: solesER(s.devengado),
            }))}
          />
        </>
      )}
      {o && o.porRegla.length > 0 && (
        <ListaDatos
          filas={o.porRegla.map((g) => ({
            // El margen del Taller sin vender no tiene líneas (lo calcula la base): solo su nombre. Lo demás, con cuántas líneas suma (ADR-0716: entre paréntesis).
            dato: g.n > 0 ? `${g.texto} (${g.n} ${g.n === 1 ? "línea" : "líneas"})` : g.texto,
            valor: solesER(g.monto),
          }))}
        />
      )}
      {error && (
        <Aviso tono="error" chico className="mt-3">
          No se pudieron leer las líneas: {error}
        </Aviso>
      )}
      {!o && !error && (
        <ul className="fin-lista mt-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <li key={i}>
              <span className="h-3 w-40 rounded-sm bg-hueso" />{/* beige-fijo: esqueleto de carga */}
              <span className="h-3 w-16 rounded-sm bg-hueso" />{/* beige-fijo: esqueleto de carga */}
            </li>
          ))}
        </ul>
      )}
      {o && o.mayores.length > 0 && (
        <>
          <p className="label-cayla mb-1 mt-4 text-xs text-taupe">Las más grandes</p>
          <ListaDatos
            filas={o.mayores.map((l) => ({
              dato: `${fechaCorta(l.fecha)} · ${l.glosa}`,
              valor: solesER(l.monto),
            }))}
          />
        </>
      )}
      <p className="mt-3 text-sm text-taupe">
        Cada cifra suma líneas del diario; nada se tipea aquí.
      </p>
    </Modal>
  );
}
