"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Banknote, FunnelX, PackageSearch, ScanLine, Search } from "lucide-react";
import { BuscadorVentas, useAtajoBusqueda } from "@/components/BuscadorVentas";
import { abrirDesdeLectura, elEscanerEsperaSolo } from "@/lib/cambios-atajos-reglas";
import { DevolucionesVentas } from "@/components/DevolucionesVentas";
import { DevolucionesFlujo } from "@/components/DevolucionesFlujo";
import { DevolucionesPendientes } from "@/components/DevolucionesPendientes";
import { DevolucionesResueltas } from "@/components/DevolucionesResueltas";
import { DetalleVentaModal } from "@/components/DetalleVentaModal";
import { AnularVentaForm } from "@/components/AnularVentaForm";
import { Pestanas } from "@/components/ui/Pestanas";
import { EsqueletoBusqueda, EstadoVacio, SinResultadosVentas, mostrarActividad } from "@/components/ComprasAgrupadas";
import type { LineaVentaReciente } from "@/lib/ventas-v2";
import type { DevolucionPendiente, DevolucionResuelta } from "@/lib/devoluciones";
import { estadoPrendaDevolucion } from "@/lib/devoluciones-reglas";
import { useTrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import type { DevolucionArmada } from "@/lib/devoluciones-cambio-de-sede";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { BarraDeAbajo } from "@/components/ui/BarraDeAbajo";

type Filtro = "todas" | "con_devolucion" | "sin_comprobante";

/** Las pestañas de la parte baja (spike 2026-09-26, ADR-0232): lo que se puede devolver, lo que espera
 *  que alguien lo revise y lo apruebe, y lo que ya se resolvió. */
type Vista = "compras" | "pendientes" | "resueltas";

/** Qué pantallas vecinas ve esta cuenta (ADR-0161): un acceso nunca lleva a «Sin acceso». `cuarentena`
 *  es cuántas prendas esperan en cuarentena en la sede, o null si la cuenta no ve Inventario. */
export type AccesosDevoluciones = { cambios: boolean; caja: boolean; comprobantes: boolean; cuarentena: number | null };

const FILTROS: { valor: Filtro; texto: string }[] = [
  { valor: "todas", texto: "Todas" },
  { valor: "con_devolucion", texto: "Con devolución" },
  { valor: "sin_comprobante", texto: "Sin comprobante" },
];

/** Qué compras deja ver cada filtro — se filtra la COMPRA entera, no prendas sueltas. La
 *  devolución sí tiene un estado «pendiente» (un cambio se completa en el acto), pero ese
 *  ya tiene su propio bloque arriba, «Por aprobar»: no hace falta repetirlo como filtro. */
function ventasDelFiltro(lineas: LineaVentaReciente[], filtro: Filtro): Set<string> {
  const ventas = new Set<string>();
  for (const l of lineas) {
    if (filtro === "todas" || (filtro === "con_devolucion" && l.devolucionesHechas.length > 0) || (filtro === "sin_comprobante" && !l.comprobante)) {
      ventas.add(l.ventaId);
    }
  }
  return ventas;
}

/**
 * Devoluciones, rehecha el 2026-09-18 con el mismo modelo que Cambios (ADR-0125):
 *   A. «Iniciar una devolución» — buscar o escanear; los resultados aparecen ahí mismo.
 *   B. Tres pestañas (2026-09-26, ADR-0232): «Compras» (los últimos 15 días, con filtros), «Por aprobar»
 *      (lo que todavía nadie resolvió; la cifra de la cabecera abre esta) y «Resueltas».
 *   Encima, avisos que llevan a las pantallas vecinas: cuarentena (Inventario) y caja cerrada (Caja).
 *   En el celular, «Escanear prenda» y la lupa quedan fijos abajo (acción de la pantalla, ADR-0206).
 * Al iniciar una devolución, los bloques se van y queda el flujo guiado (`DevolucionesFlujo`).
 *
 * `abrirItemId` (`?item=`): llegar desde Cambios con «Pasar a devolución» abre el flujo con
 * esa prenda ya marcada.
 */
export function DevolucionesPanel({
  cabecera,
  lineas,
  pendientes,
  resueltas,
  busqueda,
  todasLasSedes,
  puedeVerTodas,
  sede,
  ubicacionId,
  colaboradora,
  cajaAbierta,
  abrirItemId,
  accesos,
}: {
  /** El título y las cifras del día: son de la pantalla principal. Durante una devolución no se dibujan (Felipe, 2026-12-16). */
  cabecera: ReactNode;
  lineas: LineaVentaReciente[];
  pendientes: DevolucionPendiente[];
  resueltas: DevolucionResuelta[];
  busqueda: string;
  todasLasSedes: boolean;
  puedeVerTodas: boolean;
  sede: string;
  ubicacionId: string;
  colaboradora: string;
  cajaAbierta: boolean;
  abrirItemId?: string;
  accesos: AccesosDevoluciones;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const ahora = useMemo(() => new Date(), []);
  const [buscando, startTransition] = useTransition();
  // La devolución a medio armar es de SU sede (Felipe, 2026-10-11), como en Cambios: la página monta el panel con la sede en la key,
  // y la de otra sede quedó guardada en `TrabajoPorSede`. Al volver se retoma; si el panel se montó por un cambio de sede, no se reabre
  // desde cero la venta del enlace (`?item=`).
  const { inicial: guardado, reportar: reportarDevolucion, vieneDeOtraSede } = useTrabajoPorSede<DevolucionArmada>(ubicacionId);
  const [flujo, setFlujo] = useState<{ venta: LineaVentaReciente[]; lineaId: string | null } | null>(() => {
    if (guardado) return { venta: guardado.venta, lineaId: guardado.lineaInicialId };
    if (vieneDeOtraSede) return null;
    const l = abrirItemId ? lineas.find((x) => x.ventaItemId === abrirItemId) : undefined;
    if (!l) return null;
    // Una prenda que ya no se puede devolver (anulada, ya devuelta…) abre el flujo sin nada
    // marcado: en el paso de las prendas cada una dice por qué sí o por qué no.
    return { venta: lineas.filter((x) => x.ventaId === l.ventaId), lineaId: estadoPrendaDevolucion(l, ahora).devolvible ? l.ventaItemId : null };
  });
  // Sin devolución abierta no hay nada armado: una cancelada o terminada no se guarda al cambiar de sede.
  useEffect(() => {
    if (!flujo) reportarDevolucion(null);
  }, [flujo, reportarDevolucion]);
  const [anulando, setAnulando] = useState<LineaVentaReciente | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [vista, setVista] = useState<Vista>("compras");
  const [viendoVenta, setViendoVenta] = useState<LineaVentaReciente | null>(null);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const escanear = useRef<(() => void) | null>(null);
  const zonaBusqueda = useRef<HTMLElement>(null);
  const tituloActividad = useRef<HTMLHeadingElement>(null);
  // Saltos que esperan a que la pantalla de fondo vuelva a estar en pantalla (el flujo o la
  // búsqueda se van primero, y recién ahí hay a dónde llevar la vista).
  const irAActividad = useRef(false);
  const irAAprobar = useRef(false);

  useEffect(() => {
    if (!irAActividad.current || busqueda) return;
    irAActividad.current = false;
    mostrarActividad(tituloActividad.current);
  }, [busqueda]);

  useEffect(() => {
    if (flujo || !irAAprobar.current) return;
    irAAprobar.current = false;
    setVista("pendientes");
    mostrarActividad(tituloActividad.current);
  }, [flujo]);

  // La cifra «Por aprobar» de la cabecera (la arma la página, en el servidor) es un enlace a `#por-aprobar`: abre esa
  // pestaña. Se escucha el clic y no `hashchange`, porque un segundo toque con el mismo hash no
  // dispararía nada; y al llegar con el hash ya puesto, se abre al montar.
  useEffect(() => {
    function abrirPorAprobar() {
      setVista("pendientes");
      requestAnimationFrame(() => mostrarActividad(tituloActividad.current));
    }
    if (window.location.hash === "#por-aprobar") abrirPorAprobar();
    function alClic(e: MouseEvent) {
      if (!(e.target as HTMLElement | null)?.closest('a[href="#por-aprobar"]')) return;
      e.preventDefault();
      abrirPorAprobar();
    }
    document.addEventListener("click", alClic);
    return () => document.removeEventListener("click", alClic);
  }, []);

  useAtajoBusqueda(campoBusqueda, !flujo && !anulando);

  // El escáner siempre escucha (Felipe 2026-12-15, igual que Cambios): el campo queda con el foco al abrir y al volver a verse la búsqueda,
  // sin tocarlo. Con una ventana encima (anular una venta) o con pantalla táctil, no.
  useEffect(() => {
    const tactil = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    if (elEscanerEsperaSolo({ hayFlujo: !!flujo, hayCamara: !!anulando, tactil })) campoBusqueda.current?.focus({ preventScroll: true });
  }, [flujo, anulando, busqueda, todasLasSedes]);

  // Una lectura (pistola o cámara) que trae UNA sola compra la abre directo (`abrirDesdeLectura`, Felipe 2026-10-09). La
  // búsqueda va por la URL: se recuerda qué se leyó y, cuando llegan sus resultados, se decide.
  const lecturaPendiente = useRef<string | null>(null);
  useEffect(() => {
    if (lecturaPendiente.current === null || lecturaPendiente.current !== busqueda) return;
    lecturaPendiente.current = null;
    const abrir = abrirDesdeLectura(lineas, (l) => estadoPrendaDevolucion(l, ahora).devolvible);
    if (!abrir) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- responde a los resultados que trajo la navegación, no a un render
    setFlujo(abrir);
  }, [lineas, busqueda, ahora]);

  function navegar(parametros: URLSearchParams | null) {
    startTransition(() => router.push(parametros ? `${pathname}?${parametros}` : pathname));
  }

  function buscar(texto: string, todas: boolean, leida = false) {
    if (leida) lecturaPendiente.current = texto;
    // La misma búsqueda que ya está en pantalla no vuelve a navegar: se decide con lo que ya hay.
    if (leida && texto === busqueda) {
      lecturaPendiente.current = null;
      const abrir = abrirDesdeLectura(lineas, (l) => estadoPrendaDevolucion(l, ahora).devolvible);
      if (abrir) return setFlujo(abrir);
    }
    const parametros = new URLSearchParams({ q: texto });
    if (todas) parametros.set("todas", "1");
    navegar(parametros);
  }

  /** `preseleccionar=false` desde la tarjeta-resumen de Actividad reciente: entra a la
   *  venta sin ninguna prenda marcada — se elige recién en el paso "Prendas". Desde una
   *  fila puntual de la búsqueda sigue entrando con esa prenda ya marcada. */
  function iniciar(linea: LineaVentaReciente, preseleccionar: boolean) {
    setFlujo({ venta: lineas.filter((l) => l.ventaId === linea.ventaId), lineaId: preseleccionar ? linea.ventaItemId : null });
  }

  /** Con `?item=` en la URL la lista de fondo es solo esa compra: al salir se vuelve a la
   *  pantalla de siempre, no a una actividad de una sola compra. */
  function cerrarFlujo() {
    setFlujo(null);
    if (abrirItemId) navegar(null);
  }

  function sinComprobante() {
    setFiltro("sin_comprobante");
    setVista("compras");
    if (busqueda) {
      irAActividad.current = true;
      navegar(null);
    } else {
      mostrarActividad(tituloActividad.current);
    }
  }

  if (flujo) {
    return (
      <DevolucionesFlujo
        venta={flujo.venta}
        lineaInicialId={flujo.lineaId}
        ubicacionId={ubicacionId}
        sede={sede}
        colaboradora={colaboradora}
        ahora={ahora}
        cajaAbierta={cajaAbierta}
        onCerrar={cerrarFlujo}
        onNuevo={() => {
          setFlujo(null);
          if (busqueda || abrirItemId) navegar(null);
          requestAnimationFrame(() => campoBusqueda.current?.focus());
        }}
        onIrAAprobar={() => {
          irAAprobar.current = true;
          cerrarFlujo();
        }}
      />
    );
  }

  const ventasVisibles = ventasDelFiltro(lineas, filtro);
  const lineasVisibles = lineas.filter((l) => ventasVisibles.has(l.ventaId));
  const comprasEncontradas = new Set(lineas.map((l) => l.ventaId)).size;

  const lista = (ls: LineaVentaReciente[], resumen = false) => (
    <DevolucionesVentas
      lineas={ls}
      ahora={ahora}
      resumen={resumen}
      onIniciar={iniciar}
      onAnular={setAnulando}
      onVerVenta={setViendoVenta}
      veCambios={accesos.cambios}
    />
  );

  /** Lleva la vista al buscador del celular: la barra fija está abajo y el campo, arriba. */
  function subirAlBuscador() {
    zonaBusqueda.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const TITULOS: Record<Vista, { titulo: string; bajada: string }> = {
    compras: { titulo: "Actividad reciente", bajada: "Compras de los últimos 15 días: aún se pueden cambiar o devolver." },
    pendientes: {
      titulo: "Por aprobar",
      bajada: "Revisa cada una: al aprobarla se mueve el stock y se emite la nota de crédito.",
    },
    resueltas: { titulo: "Resueltas", bajada: "Aprobadas y rechazadas en 15 días, con su nota de crédito." },
  };
  const PESTANAS: { valor: Vista; texto: string; cuantas: number; alerta?: boolean }[] = [
    { valor: "compras", texto: "Compras", cuantas: new Set(lineas.map((l) => l.ventaId)).size },
    { valor: "pendientes", texto: "Por aprobar", cuantas: pendientes.length, alerta: pendientes.length > 0 },
    { valor: "resueltas", texto: "Resueltas", cuantas: resueltas.length },
  ];

  return (
    <>
    {cabecera}
    {/* En el celular, aire al pie para que la barra fija no tape la última tarjeta. */}
    <div className="space-y-10 pb-24 sm:pb-0">
      <AvisosDevoluciones accesos={accesos} cajaAbierta={cajaAbierta} />

      <section ref={zonaBusqueda} aria-labelledby="iniciar-devolucion" className="scroll-mt-8 space-y-4">
        <TituloSeccion id="iniciar-devolucion">Iniciar una devolución</TituloSeccion>
        <BuscadorVentas
          key={`${busqueda}|${todasLasSedes}`}
          valorInicial={busqueda}
          todasInicial={todasLasSedes}
          puedeVerTodas={puedeVerTodas}
          sede={sede}
          buscando={buscando}
          campoRef={campoBusqueda}
          escanearRef={escanear}
          escanearEnBarraMovil
          onBuscar={buscar}
          onLimpiar={() => navegar(null)}
          onSinComprobante={sinComprobante}
          pistola={!anulando}
        />

        {busqueda &&
          (buscando ? (
            <EsqueletoBusqueda />
          ) : (
            <div className="space-y-4 pt-2" aria-live="polite">
              {lineas.length === 0 ? (
                <SinResultadosVentas
                  busqueda={busqueda}
                  todasLasSedes={todasLasSedes}
                  puedeVerTodas={puedeVerTodas}
                  sede={sede}
                  onBuscarEnTodas={() => buscar(busqueda, true)}
                />
              ) : (
                <>
                  <p className="text-sm text-tinta/70">
                    {comprasEncontradas} {comprasEncontradas === 1 ? "compra" : "compras"} para «{busqueda}»
                    {todasLasSedes ? " en todas las tiendas" : ` en ${sede}`}
                  </p>
                  {lista(lineas)}
                </>
              )}
            </div>
          ))}
      </section>

      {!busqueda && (
        <section aria-labelledby="por-aprobar" className="space-y-5">
          <div>
            {/* `id="por-aprobar"`: el ancla de la cifra de la cabecera cae aquí, sea cual sea la pestaña. */}
            <h2 id="por-aprobar" ref={tituloActividad} tabIndex={-1} className="font-display scroll-mt-12 text-[30px] leading-none text-tinta outline-none">
              {TITULOS[vista].titulo}
            </h2>
            <p className="mt-0.5 text-sm text-tinta/70">{TITULOS[vista].bajada}</p>
          </div>
          {/* Cambian la pantalla (otras columnas, otras acciones): pestañas de vista del sistema, con el subrayado en tinta y
              debajo, en Compras, su filtro en píldora (ADR-0358; ADR-0232 D3). Con la pista de antes se veían iguales que el
              filtro de Cambios, que solo achica la lista. */}
          <Pestanas
            etiquetaAccesible="Qué ver"
            idIndicador="devoluciones-vistas"
            guia="devoluciones.pestanas"
            activa={vista}
            onCambio={(v) => setVista(v as Vista)}
            items={PESTANAS.map((p) => ({
              clave: p.valor,
              etiqueta: p.texto,
              conteo: p.cuantas,
              guia: `devoluciones.pestana-${p.valor}`,
              pide: p.alerta ? (p.cuantas === 1 ? "espera revisión" : "esperan revisión") : undefined,
            }))}
          />

          {vista === "compras" && (
            <>
              {/* Filtros de la pestaña con la píldora de filtro del sistema, no con la forma de las pestañas:
                  dos filas iguales no decían cuál manda. */}
              <div role="group" aria-label="Filtrar las compras" data-guia="devoluciones.filtros" className="pildoras-desliza gap-2 sm:flex-wrap" suppressHydrationWarning>
                {FILTROS.map((f) => (
                  <button key={f.valor} type="button" aria-pressed={filtro === f.valor} onClick={() => setFiltro(f.valor)} className="pildora-cayla shrink-0">
                    {f.texto} <span className="pildora-cayla__n">{ventasDelFiltro(lineas, f.valor).size}</span>
                  </button>
                ))}
              </div>
              {lineasVisibles.length > 0 ? (
                lista(lineasVisibles, true)
              ) : (
                <EstadoVacio
                  icono={filtro === "todas" ? undefined : <FunnelX />}
                  titulo={
                    filtro === "todas"
                      ? `No hay ventas de los últimos 15 días en ${sede}.`
                      : filtro === "con_devolucion"
                        ? "Ninguna compra reciente tiene una devolución todavía."
                        : "Todas las compras recientes tienen boleta o factura."
                  }
                  detalle={
                    filtro === "sin_comprobante"
                      ? "Si el cliente no trae la boleta, escanea la prenda o busca su nombre arriba."
                      : "Si la compra es más antigua, búscala por su boleta: una devolución fuera de plazo se decide al revisarla."
                  }
                />
              )}
            </>
          )}
          {vista === "pendientes" && (
            <DevolucionesPendientes pendientes={pendientes} cajaAbierta={cajaAbierta} ahora={ahora} ubicacionId={ubicacionId} sede={sede} />
          )}
          {vista === "resueltas" && <DevolucionesResueltas resueltas={resueltas} ahora={ahora} veComprobantes={accesos.comprobantes} />}
        </section>
      )}

      {/* Celular: la prenda en la mano es la entrada más rápida, al alcance del pulgar (spike 2026-09-26). */}
      {/* La barra de abajo del celular es la Isla (ADR-0479, actividad 12): escanear y buscar, dentro de la isla clara. */}
      <BarraDeAbajo data-guia="devoluciones.barra-movil" className="flex-nowrap gap-2 p-2 sm:hidden">
        <button
          type="button"
          onClick={() => {
            subirAlBuscador();
            escanear.current?.();
          }}
          className="btn-cayla btn-primario min-h-12 flex-1 gap-2.5 text-sm leading-tight"
        >
          <ScanLine size={20} aria-hidden />
          Escanear prenda
        </button>
        <button
          type="button"
          onClick={() => {
            subirAlBuscador();
            campoBusqueda.current?.focus({ preventScroll: true });
          }}
          aria-label="Buscar la venta"
          className="btn-cayla btn-secundario h-12 w-12 shrink-0 px-0"
        >
          <Search size={20} aria-hidden />
        </button>
      </BarraDeAbajo>

      {viendoVenta && (
        <DetalleVentaModal ventaId={viendoVenta.ventaId} vendedor={viendoVenta.vendedorNombre} ubicacionNombre={viendoVenta.sedeVenta ?? sede} onClose={() => setViendoVenta(null)} />
      )}
      {anulando && <AnularVentaForm linea={anulando} onClose={() => setAnulando(null)} />}
    </div>
    </>
  );
}

/** Avisos que llevan a las pantallas vecinas (spike 2026-09-26, ADR-0232). Solo salen si hay algo que
 *  decir y la cuenta ve el módulo al que llevan (ADR-0161). El de caja es uno solo desde ADR-0534 (quien
 *  registra también aprueba): sin caja se registra y se aprueba, pero sin reembolso en efectivo.
 *  Pizarra y ámbar, nunca rojo: ninguno es urgente. */
function AvisosDevoluciones({ accesos, cajaAbierta }: { accesos: AccesosDevoluciones; cajaAbierta: boolean }) {
  const cuarentena = accesos.cuarentena ?? 0;
  const cajaCerrada = !cajaAbierta;
  if (cuarentena === 0 && !cajaCerrada) return null;
  const fila = "flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-papel px-4 py-3 text-sm ring-1 ring-tinta/[0.07]";
  return (
    <div data-guia="devoluciones.avisos" className="space-y-2">
      {cuarentena > 0 && (
        <p className={fila}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ambar/10 text-ambar-profundo">
            <PackageSearch className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] text-tinta/80 sm:basis-auto">
            <b className="font-semibold text-tinta">
              {cuarentena} {cuarentena === 1 ? "prenda espera" : "prendas esperan"} en cuarentena
            </b>
          </span>
          <Link href="/inventario?danados=1" className="btn-cayla btn-enlace gap-1 text-xs leading-tight max-sm:ml-11">
            Revisar en Inventario <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </p>
      )}
      {cajaCerrada && (
        <p className={fila}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-pizarra/10 text-pizarra">
            <Banknote className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] text-tinta/80 sm:basis-auto">
            <b className="font-semibold text-tinta">La caja está cerrada.</b>{" "}
            Puedes registrar y aprobar sin reembolso; si el cliente quiere su dinero en efectivo, abre la caja primero.
          </span>
          {accesos.caja && (
            <Link href="/caja" className="btn-cayla btn-enlace gap-1 text-xs leading-tight max-sm:ml-11">
              Abrir caja <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
