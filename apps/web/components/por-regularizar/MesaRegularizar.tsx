"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { firmar } from "@/lib/responsable-reglas";
import { useResponsable } from "@/lib/useResponsable";
import { indexarPrendas, textoDeDiferencia, diferenciaDe, type FormaRegularizar, type PrendaParaRegularizar } from "@/lib/por-regularizar-mesa";
import type { FilaPorRegularizar } from "@/lib/por-regularizar";
import { deduccionPara, type LibroPorVenta } from "@/lib/por-regularizar-deduccion";
import { notaSinUnidades } from "@/lib/por-regularizar-reglas";
import { usePrendaSinCargar } from "./usePrendaSinCargar";
import { avisar } from "@/components/ui/Avisos";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { estaEscribiendo } from "@/components/alta-producto/useGuiaAlta";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { PanelPrendas } from "./PanelPrendas";
import { PuenteUnion } from "./PuenteUnion";
import { useLibroDeLaElegida } from "./useLibroDeLaElegida";
import { VentaDeTurno } from "./VentaDeTurno";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ResumenResuelta, TodoCuadrado } from "./ResumenResuelta";
import { sedeCorta } from "./piezas";
import { conPrecioDeLaSede } from "@/lib/precio-sede-reglas";

/** Cuánto dura lo que pasa al guardar antes de releer la lista: las dos mitades del puente se juntan y cae el sello. */
const MS_AL_GUARDAR = 1700;

/**
 * La mesa de Ventas sin registrar, «Una a la vez» (Felipe 2026-11-30, maqueta `docs/maquetas/ventas-sin-registrar-2026-11/?v=a`; ficha
 * `docs/milimetro/ventas-sin-registrar-una-a-la-vez.md`): UNA venta a la vez, «Venta 3 de 12» con ‹ › (o ← →), la venta en grande a la
 * izquierda y, a la derecha, las prendas entre las que se identifica (si sigue pendiente) o lo que pasó con ella (regularizada, cerrada o
 * anulada: `ResumenResuelta`). Con todos los filtros, no solo «Pendientes» (Felipe 2026-11-30, tarde: «los filtros siguen mostrando la
 * interfaz anterior»): la mesa de talones · puente · prendas con sus hilos (ADR-0360) ya no existe.
 *
 * Dos columnas desde 860 px de mesa (el ancho de su caja, medido: el menú lateral le quita 260 px); debajo, una sola.
 *
 * LO QUE GUARDA ES LO MISMO DE SIEMPRE: `regularizar_prenda(p_id, p_variante_id, p_forma)`, firmada por el «Responsable» (ADR-0162). Nada de
 * stock ni de dinero cambió; la mesa solo ayuda a elegir y explica de antemano lo que la base va a hacer. Un clic en «Regularizar» no
 * puede repetirse (`guardando`), y la lista se relee DESPUÉS de la animación para que el puente alcance a cerrarse.
 */
export function MesaRegularizar({
  filas,
  reparto,
  prendas: prendasCatalogo,
  preciosPorSede = {},
  disponibles,
  libro = null,
  variasSedes,
  ahora,
  elegidaAlAbrir = null,
  sinPendientes,
  etiquetaSede,
  colaPendiente = false,
  onReabrir,
  onCorregir,
  onHecha,
  vacio,
}: {
  /** TODAS las filas filtradas y ordenadas (sin páginas): «Venta 3 de 12» las recorre. */
  filas: FilaPorRegularizar[];
  /** La sugerida de cada venta pendiente, ya repartida para TODA la cola (`repartirSugeridas`): una unidad, una venta. */
  reparto: ReadonlyMap<string, PrendaParaRegularizar | null>;
  prendas: PrendaParaRegularizar[];
  /** Precio propio de cada tienda: la venta elegida se compara con el precio de SU tienda. */
  preciosPorSede?: Record<string, Record<string, number>>;
  /** Unidades libres por tienda y por prenda (`getDisponiblePorSede`); una tienda que falta = no se pudo leer. */
  disponibles: Record<string, Record<string, number>>;
  /** Lo que dice el libro de cada prenda a la hora de cada venta (`getLibroPorVenta`): de ahí «¿Cómo estaba?» sugiere una respuesta.
   *  `null` = no se pudo leer: la mesa sigue igual, sin sugerencia. */
  libro?: LibroPorVenta | null;
  variasSedes: boolean;
  ahora: Date;
  /** La venta que entra elegida (Historial llega con `?item=`). */
  elegidaAlAbrir?: string | null;
  /** No queda NINGUNA pendiente: con «Pendientes» y nada que mostrar, dice «Todo cuadrado». */
  sinPendientes: boolean;
  etiquetaSede: string;
  /** El filtro es «Pendientes»: si no queda nada, es «Todo cuadrado» (con «Regularizadas» vacío, no: es el vacío de siempre). */
  colaPendiente?: boolean;
  onReabrir: (f: FilaPorRegularizar) => void;
  /** «Corregir lo anotado» (ADR-0369): la lista abre la hoja. «Reabrir» (una cerrada): la lista abre la suya. */
  onCorregir: (f: FilaPorRegularizar) => void;
  /** Una venta se regularizó: la franja de arriba baja su cuenta sin esperar a que se relea la lista. */
  onHecha: (id: string) => void;
  /** Lo que se dice si no hay ninguna fila que mostrar. */
  vacio: ReactNode;
}) {
  const router = useRouter();
  const raiz = useRef<HTMLDivElement>(null);
  const puenteRef = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(1200);
  const [selId, setSelId] = useState<string | null>(elegidaAlAbrir);
  const [prendaId, setPrendaId] = useState<string | null>(null);
  const [forma, setForma] = useState<FormaRegularizar | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [saliendoId, setSaliendoId] = useState<string | null>(null);
  const temporizador = useRef<number | undefined>(undefined);
  const responsable = useResponsable();

  // El ancho de la caja de la mesa, medido antes de pintar (sin parpadeo) y cada vez que cambia.
  useLayoutEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const medir = () => setAncho(el.getBoundingClientRect().width);
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useEffect(() => () => window.clearTimeout(temporizador.current), []);

  // La venta de turno: la que se eligió con ‹ › o, si no hay (o ya no está en la lista), la primera. Es un valor DERIVADO: al cambiar de
  // venta, la prenda y «cómo estaba» vuelven a empezar (ajuste durante el render).
  const tocada = selId !== null && filas.some((f) => f.id === selId) ? selId : null;
  const efectivaId = tocada ?? filas[0]?.id ?? null;
  const [previaId, setPreviaId] = useState<string | null>(efectivaId);
  if (previaId !== efectivaId) {
    setPreviaId(efectivaId);
    setPrendaId(null);
    setForma(null);
  }
  const sel = filas.find((f) => f.id === efectivaId) ?? null;
  const pendiente = sel?.estado === "pendiente";
  // La prenda en que se identificó una regularizada, del catálogo (con su foto): `null` si ya no está.
  const prendaResuelta = sel?.regularizacion ? (prendasCatalogo.find((p) => p.id === sel.regularizacion?.varianteId) ?? null) : null;

  // Las prendas al precio de la tienda de la venta elegida (precio propio, Felipe 2026-10-09): el «oficial» del puente.
  const sedeElegida = sel?.ubicacionId;
  const prendas = useMemo(
    () => conPrecioDeLaSede(prendasCatalogo, sedeElegida ? preciosPorSede[sedeElegida] : undefined, (p) => p.id),
    [prendasCatalogo, preciosPorSede, sedeElegida],
  );
  const indice = useMemo(() => indexarPrendas(prendas), [prendas]);
  const mapas = useMemo(() => Object.fromEntries(Object.entries(disponibles).map(([u, o]) => [u, new Map(Object.entries(o))])), [disponibles]);
  const disponibleDeSede = sel ? (mapas[sel.ubicacionId] ?? null) : null;
  const prenda = prendaId ? (prendas.find((p) => p.id === prendaId) ?? null) : null;
  const unidadesDeLaPrenda = prenda && disponibleDeSede ? (disponibleDeSede.get(prenda.id) ?? 0) : null;
  // «¿Cómo estaba?» deducido del libro de ESA prenda en la tienda de la venta (ADR-0328 act. 5): una sugerencia, nunca una elección.
  // Si la prenda elegida no vino en el libro de siempre (tiene 0 libres), se pide la suya (20261130165000, innovación #6).
  const enElLibro = Boolean(sel && prenda && libro?.[sel.id]?.[prenda.id]);
  const libroConLaElegida = useLibroDeLaElegida(libro, sel?.id ?? null, prenda?.id ?? null, prenda !== null && !enElLibro);
  const deducida = deduccionPara(libroConLaElegida, sel, prenda?.id ?? null);
  // Lo que `regularizar_prenda` va a rechazar (20261004204000), dicho antes del botón con la misma frase de la base: una prenda que nunca
  // entró a esa tienda (se pregunta solo por la que no tiene unidades libres). Solo avisa: no cambia la guía ni el botón.
  const sinCargar = usePrendaSinCargar(prenda?.id ?? null, sel?.ubicacionId ?? null, prenda !== null && !(unidadesDeLaPrenda !== null && unidadesDeLaPrenda > 0));
  const notaStock = prenda && sel ? notaSinUnidades({ disponible: unidadesDeLaPrenda, cargada: sinCargar.cargada, sede: sel.sede, carga: sinCargar.carga }) : null;
  const hecho = sel !== null && saliendoId === sel.id;

  // La guía de foco (CLAUDE.md «Guía de foco», ADR-0284): lo que falta sale de lo que ya bloquea el botón, nada más.
  const guia = useGuiaCampos(
    [
      { id: "prenda", nombre: "La prenda", requerido: true, hecho: prendaId !== null, pendiente: "Elige qué prenda es." },
      { id: "forma", nombre: "Cómo estaba", requerido: true, hecho: forma !== null, pendiente: "Elige cómo estaba en el sistema." },
      { id: "responsable", nombre: "Responsable", requerido: true, hecho: responsable.listo, pendiente: "Elige quién lo hace." },
    ],
    { enModal: false },
  );

  // Dónde está la venta de turno en la lista filtrada, y pasar a la de al lado (‹ ›, o ← → fuera de un campo).
  const indiceTurno = sel ? filas.findIndex((f) => f.id === sel.id) : -1;
  function pasarDeVenta(paso: 1 | -1) {
    if (guardando || saliendoId || indiceTurno < 0) return;
    const destino = filas[indiceTurno + paso];
    if (destino) setSelId(destino.id);
  }
  const pasarRef = useRef(pasarDeVenta);
  useEffect(() => {
    pasarRef.current = pasarDeVenta;
  });
  useEffect(() => {
    const alTecla = (e: globalThis.KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
      // Ni mientras se escribe, ni con una hoja abierta encima (corregir, reabrir): la flecha es de ellos.
      if (estaEscribiendo() || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      pasarRef.current(e.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", alTecla);
    return () => window.removeEventListener("keydown", alTecla);
  }, []);

  function elegirPrenda(id: string) {
    if (guardando || saliendoId) return;
    setPrendaId(id);
    setForma(null);
    traerElBotonALaVista();
  }

  // Lo que sigue (cómo estaba y el botón «Regularizar») queda fuera de vista si la ventana es baja: se trae con suavidad, y otra vez al
  // elegir «cómo estaba» (el puente crece con su línea de «Unidades libres: 15 → 14»). Nunca mientras se teclea (la búsqueda de prendas
  // elige con Enter): la página no se mueve bajo quien escribe.
  function traerElBotonALaVista() {
    if (estaEscribiendo()) return;
    requestAnimationFrame(() => requestAnimationFrame(llevarAConfirmar));
  }

  // Felipe 2026-11-30: «la pieza de abajo se pierde»: la columna de la venta cabe en la pantalla (su alto es el de la
  // ventana) y lleva «Regularizar» pegado a su pie, pero solo si está arriba del todo. Al elegir una prenda: si su pie quedó bajo el borde,
  // la página baja hasta que la columna queda entera a la vista; y, dentro de ella, «¿Cómo estaba?» sube a mirarse.
  function llevarAConfirmar() {
    const columna = raiz.current?.querySelector<HTMLElement>(".vsr-tn-izq");
    if (!columna) return;
    const comportamiento: ScrollBehavior = prefiereQuieto() ? "auto" : "smooth";
    // Dentro de la columna, después: dos desplazamientos suaves a la vez se cortan (el de la columna frenaba el de la página a medio camino).
    const dentro = () => {
      const formas = columna.querySelector<HTMLElement>('[data-guia="regularizar.formas"]');
      if (!formas || columna.scrollHeight <= columna.clientHeight) return;
      const arriba = formas.getBoundingClientRect().top - columna.getBoundingClientRect().top + columna.scrollTop - 48;
      columna.scrollTo({ top: Math.max(0, arriba), behavior: comportamiento });
    };
    if (columna.getBoundingClientRect().bottom <= window.innerHeight) return dentro();
    let listo = false;
    const despues = () => {
      if (listo) return;
      listo = true;
      window.removeEventListener("scrollend", despues);
      dentro();
    };
    window.addEventListener("scrollend", despues, { once: true });
    window.setTimeout(despues, 700); // por si el navegador no avisa `scrollend` (Safari antiguo)
    raiz.current?.querySelector(".vsr-tn-cuerpo")?.scrollIntoView({ block: "start", behavior: comportamiento });
  }

  function elegirForma(f: FormaRegularizar) {
    setForma(f);
    traerElBotonALaVista();
  }

  // El candado del doble clic (/chaos 2026-11-30): `guardando` es estado de React y no cambia hasta el próximo render, así que dos clics
  // seguidos mandaban dos `regularizar_prenda` (la base rechazaba la segunda y la pantalla decía «otra persona ya la regularizó» tras el
  // éxito). La ref se toma en el mismo instante del clic.
  const guardandoAhora = useRef(false);
  async function guardar() {
    if (!sel || !prenda || !forma || !responsable.listo || guardando || saliendoId || guardandoAhora.current) return;
    guardandoAhora.current = true;
    setGuardando(true);
    const { data, error } = await firmar(createClient().rpc("regularizar_prenda", { p_id: sel.id, p_variante_id: prenda.id, p_forma: forma }), responsable.firma());
    setGuardando(false);
    guardandoAhora.current = false;
    responsable.despues(error);
    if (error) {
      // Otra persona ganó la misma venta: la base no hizo nada (protege), pero esta pantalla seguía mostrándola pendiente. Se relee sola.
      if (`${error.message ?? ""}`.includes("prenda_ya_regularizada")) {
        avisar.error("Otra persona ya regularizó esta venta (o se anuló).", { detalle: "Actualizamos la lista para que veas cómo quedó." });
        setPrendaId(null);
        setForma(null);
        router.refresh();
        return;
      }
      avisar.error(traducirError(error, "regularizar la prenda"));
      return;
    }
    avisar.exito("Prenda regularizada", { detalle: `${sel.descripcion} → ${prenda.nombre}. ${textoDeDiferencia(Number(data ?? diferenciaDe(sel, prenda)))}.` });
    setSaliendoId(sel.id);
    onHecha(sel.id);
    // La siguiente venta por identificar: la que sigue en la lista (o la primera, si era la última).
    const i = filas.findIndex((f) => f.id === sel.id);
    const siguiente = [...filas.slice(i + 1), ...filas.slice(0, i)].find((f) => f.estado === "pendiente");
    temporizador.current = window.setTimeout(() => {
      setSaliendoId(null);
      setSelId(siguiente?.id ?? null);
      router.refresh();
    }, MS_AL_GUARDAR);
  }

  const panelPrendas = sel && pendiente && (
    <PanelPrendas key={sel.id} venta={sel} prendas={prendas} indice={indice} disponible={disponibleDeSede} sede={sedeCorta(sel.sede)} seleccionadaId={prendaId} sugerida={reparto.get(sel.id) ?? null} guia={guia} onElegir={elegirPrenda} />
  );
  return (
    <div ref={raiz} className="vsr-turno" data-una={ancho < 860 ? "" : undefined}>
      {filas.length === 0 || !sel ? (
        <div className="vsr-vacio">{sinPendientes && colaPendiente ? <TodoCuadrado sede={etiquetaSede} /> : vacio}</div>
      ) : (
        <>
          <div className="vsr-tn-nav" data-guia="regularizar.turno">
            <span className="vsr-tn-cuenta" aria-live="polite">
              Venta {indiceTurno + 1} de {filas.length}
            </span>
            <span className="flex items-center gap-1.5">
              <button type="button" className="vsr-tn-flecha area-dedo" onClick={() => pasarDeVenta(-1)} disabled={indiceTurno <= 0 || guardando} aria-label="Venta anterior" title="Venta anterior (←)">
                <ChevronLeft aria-hidden className="h-4 w-4" />
              </button>
              <button type="button" className="vsr-tn-flecha area-dedo" onClick={() => pasarDeVenta(1)} disabled={indiceTurno >= filas.length - 1 || guardando} aria-label="Venta siguiente" title="Venta siguiente (→)">
                <ChevronRight aria-hidden className="h-4 w-4" />
              </button>
            </span>
          </div>
          <div className="vsr-tn-cuerpo" key={sel.id} data-confirma={pendiente ? "" : undefined}>
            <div className="vsr-tn-izq">
              <VentaDeTurno venta={sel} ahora={ahora} variasSedes={variasSedes} bloqueado={guardando || hecho} compacta={prenda !== null} onCorregir={() => onCorregir(sel)} />
              {pendiente && (
                <div className="vsr-puente" ref={puenteRef}>
                  <PuenteUnion venta={sel} prenda={prenda} disponible={unidadesDeLaPrenda} notaStock={notaStock} deducida={deducida} forma={forma} onForma={elegirForma} responsable={responsable} guia={guia} guardando={guardando} hecho={hecho} onGuardar={() => void guardar()} alCrecer={traerElBotonALaVista} />
                </div>
              )}
            </div>
            <div className="vsr-tn-der">{pendiente ? panelPrendas : <ResumenResuelta fila={sel} prenda={prendaResuelta} onReabrir={onReabrir} />}</div>
          </div>
        </>
      )}
    </div>
  );
}
