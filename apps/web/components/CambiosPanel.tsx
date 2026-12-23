"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FunnelX, ScanLine } from "lucide-react";
import { BuscadorVentas, useAtajoBusqueda } from "@/components/BuscadorVentas";
import { EscanerBusqueda } from "@/components/EscanerBusqueda";
import { Chip } from "@/components/ui/Chip";
import { CambiosVentas } from "@/components/CambiosVentas";
import { CambiosFlujo } from "@/components/CambiosFlujo";
import {
  EsqueletoBusqueda,
  EstadoVacio,
  FiltrosActividad,
  SinResultadosVentas,
  mostrarActividad,
} from "@/components/ComprasAgrupadas";
import type { VarianteCatalogo } from "@/lib/cambio-reemplazo-reglas";
import type { LineaVentaReciente } from "@/lib/ventas-v2";
import { estadoPrendaVendida, type TallaQueNoCalza } from "@/lib/cambios-reglas";
import { abrirDesdeLectura, busquedaDesdeLectura, elEscanerEsperaSolo, type SedeConId } from "@/lib/cambios-atajos-reglas";
import { useTrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import type { CambioArmado } from "@/lib/cambios-cambio-de-sede";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { BarraDeAbajo } from "@/components/ui/BarraDeAbajo";

type Filtro = "todas" | "con_cambio" | "sin_comprobante";

const FILTROS: { valor: Filtro; texto: string }[] = [
  { valor: "todas", texto: "Todas" },
  { valor: "con_cambio", texto: "Con cambio" },
  { valor: "sin_comprobante", texto: "Sin comprobante" },
];

/** Qué compras deja ver cada filtro — se filtra la COMPRA entera, no prendas sueltas:
 *  la prenda cambiada se entiende mejor al lado de las que se llevó con ella. Solo
 *  estados que existen: un cambio se completa en el acto (no hay "pendientes") y R-38
 *  no pide autorización de líder. */
function ventasDelFiltro(lineas: LineaVentaReciente[], filtro: Filtro): Set<string> {
  const ventas = new Set<string>();
  for (const l of lineas) {
    if (filtro === "todas" || (filtro === "con_cambio" && l.cambiosHechos.length > 0) || (filtro === "sin_comprobante" && !l.comprobante)) {
      ventas.add(l.ventaId);
    }
  }
  return ventas;
}

/**
 * Cambios, rehecha el 2026-09-18 en dos bloques que ya no se mezclan:
 *   A. "Iniciar un cambio" — buscar o escanear; los resultados aparecen ahí mismo.
 *   B. "Actividad reciente" — las compras de los últimos 15 días (las que todavía se
 *      pueden cambiar), con filtros.
 * Al iniciar un cambio, los dos bloques se van y queda el flujo guiado
 * (`CambiosFlujo`): una sola cosa a la vez.
 *
 * `abrirItemId` (`?item=`): llegar desde Devoluciones con «Cambiar por otra prenda» abre el
 * flujo ya sobre esa prenda (R-37: primero se intenta un cambio).
 */
export function CambiosPanel({
  cabecera,
  lineas,
  busqueda,
  todasLasSedes,
  puedeVerTodas,
  sede,
  ubicacionId,
  colaboradora,
  cajaAbierta,
  catalogo,
  aceptaQr,
  aceptaVariosMedios = false,
  emiteComprobantes = false,
  tallasQueNoCalzan,
  abrirItemId,
  sedes,
}: {
  /** El título y las cifras del día: son de la pantalla principal. Durante un cambio no se dibujan (Felipe, 2026-12-16). */
  cabecera: ReactNode;
  lineas: LineaVentaReciente[];
  busqueda: string;
  todasLasSedes: boolean;
  puedeVerTodas: boolean;
  sede: string;
  ubicacionId: string;
  colaboradora: string;
  cajaAbierta: boolean;
  catalogo: VarianteCatalogo[];
  /** `fn_acepta_qr_en_cambios` (20261021184000): si la base ya acepta el QR como medio de la diferencia. */
  aceptaQr: boolean;
  /** `fn_cambio_acepta_varios_medios` (ADR-0753): la base ya guarda la diferencia partida entre varios medios. */
  aceptaVariosMedios?: boolean;
  /** `fn_cambio_emite_comprobantes` (ADR-0671): la base ya emite la nota de crédito y el comprobante nuevo de un cambio con diferencia. */
  emiteComprobantes?: boolean;
  tallasQueNoCalzan: TallaQueNoCalza[];
  abrirItemId?: string;
  /** Todas las sedes, para prellenar un traslado cuando la talla está en otra (`sedesDeOrigen`). */
  sedes: SedeConId[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const ahora = useMemo(() => new Date(), []);
  const [buscando, startTransition] = useTransition();
  // El cambio a medio armar es de SU sede (Felipe, 2026-10-11): la página monta el panel con la sede en la key, y el de otra sede quedó
  // guardado en `TrabajoPorSede`. Al volver a una sede con un cambio guardado, se retoma; si el panel se montó por un cambio de sede,
  // no se reabre desde cero la venta del enlace (`?item=`): esa ya es de la sede que se dejó, o se busca de nuevo aquí.
  const { inicial: guardado, reportar: reportarCambio, vieneDeOtraSede } = useTrabajoPorSede<CambioArmado>(ubicacionId);
  const [flujo, setFlujo] = useState<{ venta: LineaVentaReciente[]; lineaId: string | null } | null>(() => {
    if (guardado) return { venta: guardado.venta, lineaId: guardado.lineaInicialId };
    if (vieneDeOtraSede) return null;
    const l = abrirItemId ? lineas.find((x) => x.ventaItemId === abrirItemId) : undefined;
    if (!l) return null;
    // Una prenda que ya no se puede cambiar (fuera de plazo, ya devuelta…) abre el flujo en
    // el paso de elegir prenda, donde cada una dice por qué sí o por qué no.
    return { venta: lineas.filter((x) => x.ventaId === l.ventaId), lineaId: estadoPrendaVendida(l, ahora).cambiable ? l.ventaItemId : null };
  });
  // Sin cambio abierto no hay nada armado: un cambio cancelado o terminado no se guarda al cambiar de sede (el flujo, que es quien
  // reporta, se desmonta sin decirlo).
  useEffect(() => {
    if (!flujo) reportarCambio(null);
  }, [flujo, reportarCambio]);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [camara, setCamara] = useState(false);
  const campoBusqueda = useRef<HTMLInputElement>(null);
  const tituloActividad = useRef<HTMLHeadingElement>(null);
  // "Sin comprobante" con una búsqueda puesta: primero se limpia la búsqueda y, recién
  // cuando la actividad vuelve a estar en pantalla, se la lleva a la vista.
  const irAActividad = useRef(false);

  useEffect(() => {
    if (!irAActividad.current || busqueda) return;
    irAActividad.current = false;
    mostrarActividad(tituloActividad.current);
  }, [busqueda]);

  useAtajoBusqueda(campoBusqueda, !flujo);

  // El escáner es la ruta principal del mostrador (Felipe 2026-12-15: «debe estar esperando el escaneo en todo momento, como en punto de
  // venta»), así que el campo queda con el foco sin que nadie lo toque: al abrir, al cerrar el cambio o la cámara, y cuando llega otra
  // búsqueda (el campo se monta de nuevo con ella). Si el foco está en otro lado, la primera tecla suelta lo trae de vuelta (`usePistola`).
  useEffect(() => {
    const tactil = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    if (elEscanerEsperaSolo({ hayFlujo: !!flujo, hayCamara: camara, tactil })) campoBusqueda.current?.focus({ preventScroll: true });
  }, [flujo, camara, busqueda, todasLasSedes]);

  // Una lectura (pistola o cámara) que trae UNA sola compra la abre directo (`abrirDesdeLectura`, Felipe 2026-10-09). La
  // búsqueda va por la URL: se recuerda qué se leyó y, cuando llegan sus resultados, se decide.
  const lecturaPendiente = useRef<string | null>(null);
  useEffect(() => {
    if (lecturaPendiente.current === null || lecturaPendiente.current !== busqueda) return;
    lecturaPendiente.current = null;
    const abrir = abrirDesdeLectura(lineas, (l) => estadoPrendaVendida(l, ahora).cambiable);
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
      const abrir = abrirDesdeLectura(lineas, (l) => estadoPrendaVendida(l, ahora).cambiable);
      if (abrir) return setFlujo(abrir);
    }
    const parametros = new URLSearchParams({ q: texto });
    if (todas) parametros.set("todas", "1");
    navegar(parametros);
  }

  /** `preseleccionar=false` desde la tarjeta-resumen de Actividad reciente: entra a la
   *  venta sin ninguna prenda marcada — se elige recién en el paso "Prenda". Desde una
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
    if (busqueda) {
      irAActividad.current = true;
      navegar(null);
    } else {
      mostrarActividad(tituloActividad.current);
    }
  }

  if (flujo) {
    return (
      <CambiosFlujo
        venta={flujo.venta}
        lineaInicialId={flujo.lineaId}
        ubicacionId={ubicacionId}
        sede={sede}
        colaboradora={colaboradora}
        cajaAbierta={cajaAbierta}
        esLider={puedeVerTodas}
        sedes={sedes}
        catalogo={catalogo}
        aceptaQr={aceptaQr}
        aceptaVariosMedios={aceptaVariosMedios}
        emiteComprobantes={emiteComprobantes}
        ahora={ahora}
        onCerrar={cerrarFlujo}
        onNuevo={() => {
          setFlujo(null);
          if (busqueda || abrirItemId) navegar(null);
          requestAnimationFrame(() => campoBusqueda.current?.focus());
        }}
      />
    );
  }

  const ventasVisibles = ventasDelFiltro(lineas, filtro);
  const lineasVisibles = lineas.filter((l) => ventasVisibles.has(l.ventaId));
  const comprasEncontradas = new Set(lineas.map((l) => l.ventaId)).size;

  /** Lo leído con la cámara se busca como si se hubiera escrito: la etiqueta tal cual, la boleta por su QR de SUNAT. */
  function alLeerCodigo(codigo: string) {
    setCamara(false);
    buscar(busquedaDesdeLectura(codigo), todasLasSedes, true);
  }

  return (
    <>
    {cabecera}
    {/* `pb-28` en el celular: la barra fija de abajo («Escanear prenda o boleta») no tapa la última compra. */}
    <div className="space-y-12 pb-28 sm:pb-0">
      <section aria-labelledby="iniciar-cambio" className="space-y-4">
        <TituloSeccion id="iniciar-cambio">Iniciar un cambio</TituloSeccion>
        <BuscadorVentas
          key={`${busqueda}|${todasLasSedes}`}
          valorInicial={busqueda}
          todasInicial={todasLasSedes}
          puedeVerTodas={puedeVerTodas}
          sede={sede}
          buscando={buscando}
          campoRef={campoBusqueda}
          onBuscar={buscar}
          onLimpiar={() => navegar(null)}
          onSinComprobante={sinComprobante}
          onCamara={() => setCamara(true)}
          pistola={!camara}
          extra={
            // Antes de empezar, no en el paso 3: si la caja está cerrada, una diferencia en efectivo no se puede cobrar.
            <span data-guia="cambios.caja" className="flex items-center gap-2 text-sm text-tinta/70">
              <Chip tono={cajaAbierta ? "verde" : "ambar"}>{cajaAbierta ? "Caja abierta" : "Caja cerrada"}</Chip>
              <span className="hidden lg:inline">{cajaAbierta ? "la diferencia en efectivo va a la caja de hoy" : "solo cambios sin diferencia en efectivo"}</span>
            </span>
          }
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
                  <CambiosVentas lineas={lineas} ahora={ahora} onIniciar={iniciar} />
                </>
              )}
            </div>
          ))}
      </section>

      {!busqueda && (
        <section aria-labelledby="actividad-reciente" className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="actividad-reciente" ref={tituloActividad} tabIndex={-1} className="font-display scroll-mt-12 text-[30px] leading-none text-tinta outline-none">
                Actividad reciente
              </h2>
              <p className="mt-0.5 text-sm text-tinta/70">Compras de los últimos 15 días: aún se pueden cambiar.</p>
            </div>
            <FiltrosActividad
              valor={filtro}
              onCambio={setFiltro}
              opciones={FILTROS.map((f) => ({ ...f, cuantas: ventasDelFiltro(lineas, f.valor).size }))}
            />
          </div>

          {lineasVisibles.length > 0 ? (
            <CambiosVentas lineas={lineasVisibles} ahora={ahora} resumen onIniciar={iniciar} />
          ) : (
            <EstadoVacio
              icono={filtro === "todas" ? undefined : <FunnelX />}
              titulo={
                filtro === "todas"
                  ? `No hay ventas de los últimos 15 días en ${sede}.`
                  : filtro === "con_cambio"
                    ? "Ninguna compra reciente tiene un cambio todavía."
                    : "Todas las compras recientes tienen boleta o factura."
              }
              detalle={
                filtro === "sin_comprobante"
                  ? "Si el cliente no trae la boleta, escanea la prenda o busca su nombre arriba."
                  : "Si la compra es más antigua, búscala por su boleta."
              }
            />
          )}

          {tallasQueNoCalzan.length > 0 && <TallasQueNoCalzan tallas={tallasQueNoCalzan} />}
        </section>
      )}

      {/* Celular (spike 2026-09-26, opción A): lo primero que hace la colaboradora es escanear, así que va fijo abajo, al
          alcance del pulgar. Es una acción de esta pantalla, no navegación (ADR-0206). */}
      <BarraDeAbajo data-guia="cambios.barra-movil" sola className="sm:hidden">
        <button type="button" onClick={() => setCamara(true)} className="btn-cayla btn-primario gap-2.5">
          <ScanLine size={20} aria-hidden />
          Escanear prenda o boleta
        </button>
      </BarraDeAbajo>

      {camara && (
        <EscanerBusqueda
          onCodigo={alLeerCodigo}
          onEscribir={() => {
            setCamara(false);
            requestAnimationFrame(() => campoBusqueda.current?.focus());
          }}
          onClose={() => setCamara(false)}
        />
      )}
    </div>
    </>
  );
}

/** Para el Taller, no para el mostrador: por eso va al final y solo la ve un líder. */
function TallasQueNoCalzan({ tallas }: { tallas: TallaQueNoCalza[] }) {
  return (
    <section className="space-y-3 pt-6" aria-labelledby="tallas-que-no-calzan">
      <div>
        <TituloSeccion
          id="tallas-que-no-calzan"
          dato="últimos 90 días"
          ayuda="Cuenta los cambios de todas las sedes. Si una prenda va casi siempre a la talla de arriba, la horma puede estar calzando chica."
        >
          Tallas que no calzan
        </TituloSeccion>
        <p className="mt-0.5 text-sm text-tinta/70">Prendas que se cambian seguido a otra talla.</p>
      </div>
      <ul className="rounded-xl bg-papel ring-1 ring-tinta/[0.07]">
        {tallas.map((t) => (
          <li key={`${t.referencia}|${t.de}|${t.a}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
            <span className="text-tinta">
              {t.referencia} <span className="text-tinta/70">de {t.de} a {t.a}</span>
            </span>
            <span className="shrink-0 tabular-nums text-tinta/70">
              {t.prendas} prenda{t.prendas === 1 ? "" : "s"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
