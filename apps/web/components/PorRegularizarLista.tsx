"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ArrowDown } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { cifrasPorRegularizar, coincideConBusqueda, estaVencida, ordenarVentas, ORDEN_INICIAL, type Orden } from "@/lib/por-regularizar-reglas";
import { motivoSinCierre, diaMes as diaMesDe, sedesParaCerrar, type CuadresPorSede } from "@/lib/cola-arranque-reglas";
import type { FilaPorRegularizar } from "@/lib/por-regularizar";
import type { PrendaParaRegularizar } from "@/lib/por-regularizar-mesa";
import type { LibroPorVenta } from "@/lib/por-regularizar-deduccion";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { CerrarColaArranqueModal } from "@/components/CerrarColaArranqueModal";
import { ReabrirPrendaModal } from "@/components/ReabrirPrendaModal";
import { CorregirPrendaSinRegistrarModal } from "@/components/CorregirPrendaSinRegistrarModal";
import type { ListasPrendaLibre } from "@/lib/prenda-sin-registrar-reglas";
import { SugerenciasColaModal } from "@/components/SugerenciasColaModal";
import { FranjaAvance } from "@/components/por-regularizar/FranjaAvance";
import { MesaRegularizar } from "@/components/por-regularizar/MesaRegularizar";
import { Buscador } from "@/components/ui/Buscador";
import { BotonFiltros } from "@/components/ui/FiltrosPildora";
import { BotonLimpiar, FiltroPuesto } from "@/components/ui/FiltrosPuestos";
import { FiltrosCola } from "@/components/por-regularizar/FiltrosCola";
import { cuantosFiltros, cumpleFiltros, filtrosDeLaUrl, filtrosPuestos, fraseDeFiltros, opcionesDeFiltros, quitarFiltro, SIN_FILTROS, urlConFiltros, type FiltrosCola as Filtros } from "@/lib/por-regularizar-filtros";
import { repartirSugeridas } from "@/lib/por-regularizar-mesa";

/** Lo mínimo de cada prenda del catálogo para reconocerla y dibujarla (sin costo: esta pantalla la ve almacén). */
export type { PrendaParaRegularizar };

const FILTROS = [
  { clave: "pendiente", texto: "Pendientes" },
  { clave: "regularizada", texto: "Regularizadas" },
  { clave: "cerrada_sin_prenda", texto: "Cerradas" },
  { clave: "todas", texto: "Todas" },
] as const;

/**
 * Ventas sin registrar (ADR-0179, ADR-0330): una franja con lo que falta y lo urgente, los filtros y el buscador de siempre, y la mesa
 * «Una a la vez» (`MesaRegularizar`, Felipe 2026-11-30): una venta a la vez, en los cuatro filtros.
 *
 * Lo que NO cambió: de dónde salen las filas, los cuatro filtros, la búsqueda, quién vendió, la fecha, «Identificar con sugerencias»,
 * «Cerrar la cola de arranque», «Reabrir», y lo que guarda `regularizar_prenda`. Lo que se fue: el modal «Regularizar» (es el puente), las
 * cuatro tarjetas de cifras y el anillo (es la franja), el orden por cada columna (queda el de fecha y «N vencidas») y, con «Una a la vez»
 * en todos los filtros, los talones y el paginado de 25 (se recorre con ‹ ›).
 */
export function PorRegularizarLista({
  filas,
  prendas,
  disponibles,
  preciosPorSede = {},
  libro: libroEnCamino = null,
  ubicacionEtiqueta,
  variasSedes,
  plazos,
  cuadres,
  sedeInicial,
  abrirItemId = null,
  listas,
}: {
  filas: FilaPorRegularizar[];
  prendas: PrendaParaRegularizar[];
  /** Unidades libres por tienda y por prenda; una tienda que falta = no se pudo leer (la pantalla sigue, sin cifras de stock). */
  disponibles: Record<string, Record<string, number>>;
  /** Precio propio de cada tienda (`getPreciosPorSede`): el oficial de una venta es el de su tienda. */
  preciosPorSede?: Record<string, Record<string, number>>;
  /** Lo que dice el libro de cada prenda a la hora de cada venta (`getLibroPorVenta`), EN CAMINO: la página no lo espera (es lo accesorio)
   *  y la sugerencia de «¿Cómo estaba?» aparece cuando llega. Resuelve a `null` si no se pudo leer: sin sugerencia. */
  libro?: Promise<LibroPorVenta | null> | null;
  /** Para el mensaje de «no hay nada»: la sede que se mira, o «tus tiendas» si es el líder. */
  ubicacionEtiqueta: string;
  /** El líder ve todas las sedes: cada fila dice de cuál es. */
  variasSedes: boolean;
  /** Hasta cuándo cada tienda puede cerrar su cola (`ubicacion_id → AAAA-MM-DD`). Sin plazo no hay botón. */
  plazos: Record<string, string>;
  /** Cuándo se guardó el último cuadre del piso de cada tienda (A6, ADR-0334 act. 2026-10-14): sin uno posterior a la última venta, no hay botón y se dice por qué. */
  cuadres?: CuadresPorSede;
  /** La tienda que se está mirando (`?ubicacion=`), para que el cierre parta de ella. */
  sedeInicial: string | null;
  /** La línea de venta (`?item=`) con que llega Historial: si su prenda sigue pendiente, esa venta entra elegida. */
  abrirItemId?: string | null;
  /** Las listas de la hoja «Prenda sin registrar» (las mismas de la caja), para «Corregir lo anotado» (ADR-0369). */
  listas: ListasPrendaLibre;
}) {
  // El libro llega después de la pantalla (ver la prop): hasta entonces, la mesa funciona igual, sin la sugerencia de «¿Cómo estaba?».
  const [libro, setLibro] = useState<LibroPorVenta | null>(null);
  useEffect(() => {
    if (!libroEnCamino) return;
    let vigente = true;
    void libroEnCamino.then(
      (l) => {
        if (vigente) setLibro(l);
      },
      // relleno-a-proposito: `getLibroPorVenta` ya no lanza; si igual fallara, la mesa sigue sin la sugerencia, como antes
      () => {},
    );
    return () => {
      vigente = false;
    };
  }, [libroEnCamino]);
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]["clave"]>("pendiente");
  // Los filtros viven en la URL (Felipe 2026-11-30, innovación ventas-sin-registrar#8): se comparten, sobreviven a recargar y «Atrás» vuelve
  // a ellos. Se escriben con `history.replaceState`, que Next sincroniza con `useSearchParams` sin pedirle nada al servidor.
  const parametros = useSearchParams();
  const [filtros, setFiltrosEstado] = useState<Filtros>(() => filtrosDeLaUrl(parametros));
  const [viendoFiltros, setViendoFiltros] = useState(false);
  function ponerFiltros(f: Filtros) {
    setFiltrosEstado(f);
    const q = urlConFiltros(f, window.location.search.slice(1));
    window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
  }
  const [soloVencidas, setSoloVencidas] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [reabriendo, setReabriendo] = useState<FilaPorRegularizar | null>(null);
  const [corrigiendo, setCorrigiendo] = useState<FilaPorRegularizar | null>(null);
  const [sugiriendo, setSugiriendo] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const ahora = useMemo(() => new Date(), []);
  // Las ventas que ya se regularizaron en esta visita pero que la lista aún no releyó: la franja baja su cuenta sin esperar al refresco.
  const [hechasLocal, setHechasLocal] = useState<ReadonlySet<string>>(new Set());
  const [filasPrevias, setFilasPrevias] = useState(filas);
  if (filasPrevias !== filas) {
    setFilasPrevias(filas);
    setHechasLocal(new Set());
  }
  const cifras = useMemo(() => cifrasPorRegularizar(filas.filter((f) => !hechasLocal.has(f.id)), ahora), [filas, hechasLocal, ahora]);
  const [pendientesAlAbrir] = useState(cifras.pendientes);
  const opcionesFiltro = useMemo(() => opcionesDeFiltros(filas), [filas]);
  // Una unidad, una venta (innovación ventas-sin-registrar#2): la sugerida de cada pendiente, repartida para TODA la cola. Vive aquí porque
  // el filtro «con o sin sugerida» la necesita, y la mesa la recibe hecha.
  const mapasDisponible = useMemo(() => Object.fromEntries(Object.entries(disponibles).map(([u, o]) => [u, new Map(Object.entries(o))])), [disponibles]);
  const reparto = useMemo(
    () => repartirSugeridas(filas.filter((f) => f.estado === "pendiente" && !hechasLocal.has(f.id)), prendas, (u) => mapasDisponible[u] ?? null),
    [filas, prendas, mapasDisponible, hechasLocal],
  );
  // Al abrir, de la venta más reciente a la más antigua (Felipe, 2026-10-06). La búsqueda es local (las filas ya están aquí): no va a la base ni a la URL.
  const [orden, setOrden] = useState<Orden>(ORDEN_INICIAL);
  const visibles = useMemo(
    () =>
      ordenarVentas(
        filas.filter(
          (f) =>
            (filtro === "todas" || f.estado === filtro) &&
            (!soloVencidas || (f.estado === "pendiente" && !hechasLocal.has(f.id) && estaVencida(f.vendidoEn, ahora))) &&
            cumpleFiltros(f, filtros, (id) => (reparto.get(id) ?? null) !== null) &&
            coincideConBusqueda(f, busqueda),
        ),
        orden,
        ahora,
      ),
    [filas, filtro, soloVencidas, hechasLocal, filtros, reparto, busqueda, orden, ahora],
  );
  // La venta con que llega Historial (`?item=`) entra elegida: «Una a la vez» empieza por ella.
  const elegidaAlAbrir = useMemo(() => (abrirItemId ? (filas.find((f) => f.ventaItemId === abrirItemId && f.estado === "pendiente")?.id ?? null) : null), [filas, abrirItemId]);
  // Las tiendas que se pueden cerrar HOY: con pendientes y con plazo vigente. Sin ninguna, el botón no existe. Desde ADR-0534 cierra quien ve
  // Existencias (esta pantalla ya lo exige), no solo un líder; la base vuelve a pedir el módulo, la sede, el plazo y el cuadre del piso.
  const sedesConCola = useMemo(() => sedesParaCerrar(filas, plazos, ahora, cuadres), [filas, plazos, ahora, cuadres]);
  const sedesCerrables = useMemo(() => sedesConCola.filter((s) => s.puedeCerrar), [sedesConCola]);
  // Las sugerencias no dependen del plazo: identificar una venta nunca está vedado, solo cerrarla sin prenda.
  const sedesConPendientes = useMemo(() => sedesConCola.map((s) => ({ ubicacionId: s.ubicacionId, sede: s.sede, pendientes: s.pendientes })), [sedesConCola]);
  // Por qué no se puede cerrar (plazo vencido, sin plazo, sin cuadre): ya no es un párrafo a la vista (Felipe 2026-11-30: «engorroso de
  // leer»), sino la opción apagada del menú «Más», con su motivo corto debajo. Sin él, el botón desaparecía sin explicación.
  const sinCierre = useMemo(() => (sedesCerrables.length > 0 ? null : motivoSinCierre(sedesConCola)), [sedesCerrables.length, sedesConCola]);
  const plazoUnico = sedesCerrables.length === 1 && sedesCerrables[0].plazoHasta ? `hasta el ${diaMesDe(sedesCerrables[0].plazoHasta)}` : null;
  // Lo que se hace de vez en cuando (en bloque) va en un menú: dos botones de peso igual compitiendo con el trabajo de la mesa.
  const accionesEnBloque = useMemo<ItemMenu[]>(
    () => [
      ...(sedesConPendientes.length > 0 ? [{ clave: "sugerencias", etiqueta: "Identificar con sugerencias", onSelect: () => setSugiriendo(true) }] : []),
      ...(sedesCerrables.length > 0 ? [{ clave: "cerrar", etiqueta: `Cerrar la cola de arranque${plazoUnico ? ` (${plazoUnico})` : ""}`, onSelect: () => setCerrando(true) }] : []),
      ...(sinCierre ? [{ clave: "cerrar", etiqueta: "Cerrar la cola de arranque", motivo: sinCierre, onSelect: () => {} }] : []),
    ],
    [sedesConPendientes.length, sedesCerrables.length, plazoUnico, sinCierre],
  );
  return (
    <div className="vsr space-y-6">
      <FranjaAvance
        pendientes={cifras.pendientes}
        vencidas={cifras.vencidas}
        descuentoMes={cifras.descuentoMes}
        sobreprecioMes={cifras.sobreprecioMes}
        inicial={pendientesAlAbrir}
        soloVencidas={soloVencidas}
        onVencidas={() => {
          setSoloVencidas((v) => !v);
          setFiltro("pendiente");
        }}
      />

      <div>
        <div className="card-cayla anim-sube" style={{ "--i": 4 } as CSSProperties}>
          {/* Una sola fila de herramientas (la mesa empieza más arriba): buscar, filtrar, ordenar y «quién vendió»; lo que va en bloque, en «Más». */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-5 pb-3 pt-4">
            <Buscador guia="regularizar.buscador"
              valor={busqueda}
              onCambio={setBusqueda}
              maxLength={120}
              placeholder="Buscar prenda, color, talla, quién vendió o precio"
              etiqueta="Buscar una venta sin registrar"
              className="min-w-[11rem] flex-1 basis-44"
            />
            <BotonFiltros abierto={viendoFiltros} activos={cuantosFiltros(filtros)} onClick={() => setViendoFiltros((v) => !v)} data-guia="regularizar.boton-filtros" />
            <div data-guia="regularizar.filtros" className="flex flex-wrap items-center gap-2">
              {FILTROS.map((f) => (
                <button
                  key={f.clave}
                  type="button"
                  aria-pressed={filtro === f.clave}
                  onClick={() => {
                    setFiltro(f.clave);
                    if (f.clave !== "pendiente") setSoloVencidas(false);
                  }}
                  className="pildora-cayla"
                >
                  {f.texto}
                </button>
              ))}
            </div>
            <div data-guia="regularizar.herramientas" className="ml-auto flex flex-wrap items-center gap-2">
              {/* Un solo botón que alterna el orden por fecha de venta: la flecha dice cómo está ordenada hoy (↓ lo más reciente arriba) y tocarlo la invierte. */}
              <button
                type="button"
                onClick={() => setOrden({ campo: "vendio", dir: orden.dir === "desc" ? "asc" : "desc" })}
                title={orden.dir === "asc" ? "Primero las ventas más antiguas · toca para ver primero las recientes" : "Primero las ventas más recientes · toca para ver primero las antiguas"}
                aria-label={orden.dir === "desc" ? "Ordenadas de la más reciente a la más antigua. Cambiar a la más antigua primero" : "Ordenadas de la más antigua a la más reciente. Cambiar a la más reciente primero"}
                className="pildora-cayla gap-1.5"
              >
                Fecha
                <ArrowDown aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform duration-(--t-cambio) ease-cayla ${orden.dir === "asc" ? "rotate-180" : ""}`} />
              </button>
              {accionesEnBloque.length > 0 && <MenuAcciones etiqueta="Más acciones" texto="Más" items={accionesEnBloque} />}
            </div>
          </div>
          {/* El panel de los filtros, en la página (Felipe 2026-11-30: la hoja «desentonaba»): la misma pieza de Productos y Existencias. */}
          {viendoFiltros && (
            <div className="px-5 pb-3">
              <FiltrosCola filtros={filtros} opciones={opcionesFiltro} onCambiar={ponerFiltros} />
            </div>
          )}
          {cuantosFiltros(filtros) > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
              {filtrosPuestos(filtros).map((p) => (
                <FiltroPuesto key={p.clave} etiqueta={`Quitar el filtro ${p.texto}`} onQuitar={() => ponerFiltros(quitarFiltro(filtros, p.clave))}>
                  {p.texto}
                </FiltroPuesto>
              ))}
              <BotonLimpiar onClick={() => ponerFiltros(SIN_FILTROS)}>Limpiar filtros</BotonLimpiar>
            </div>
          )}
          <div className="border-t border-sand pt-4">
            <MesaRegularizar
              // «Una a la vez» (Felipe 2026-11-30), con todos los filtros: la mesa recorre TODAS las filtradas de una en una (sin páginas).
              filas={visibles}
              reparto={reparto}
              elegidaAlAbrir={elegidaAlAbrir}
              prendas={prendas}
              disponibles={disponibles}
              preciosPorSede={preciosPorSede}
              libro={libro}
              variasSedes={variasSedes}
              ahora={ahora}
              sinPendientes={cifras.pendientes === 0}
              etiquetaSede={ubicacionEtiqueta}
              colaPendiente={filtro === "pendiente"}
              onReabrir={setReabriendo}
              onCorregir={setCorrigiendo}
              onHecha={(id) => setHechasLocal((previas) => new Set(previas).add(id))}
              vacio={
                busqueda.trim()
                  ? `Ninguna venta coincide con «${busqueda.trim()}».`
                  : cuantosFiltros(filtros) > 0
                    ? `Ninguna venta con estos filtros: ${fraseDeFiltros(filtros)}.`
                  : soloVencidas
                    ? "No hay ventas vencidas."
                    : filtro === "pendiente"
                      ? `No hay prendas por regularizar en ${ubicacionEtiqueta}.`
                      : "Nada que mostrar con estos filtros."
              }
            />
          </div>
        </div>
      </div>

      <p data-guia="regularizar.nota" className="nota-cayla text-sm">
        Prendas que caja vendió antes de estar en el sistema. Al regularizarlas, el stock cuadra.
      </p>

      {sugiriendo && <SugerenciasColaModal filas={filas} prendas={prendas} preciosPorSede={preciosPorSede} sedes={sedesConPendientes} inicial={sedeInicial} onClose={() => setSugiriendo(false)} />}
      {reabriendo && <ReabrirPrendaModal fila={reabriendo} onClose={() => setReabriendo(null)} />}
      {corrigiendo && <CorregirPrendaSinRegistrarModal fila={corrigiendo} listas={listas} onClose={() => setCorrigiendo(null)} />}
      {cerrando && <CerrarColaArranqueModal sedes={sedesCerrables} inicial={sedeInicial} onClose={() => setCerrando(false)} />}
    </div>
  );
}
