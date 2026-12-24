"use client";

import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { Globito } from "@/components/ui/Globito";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Check, Flashlight, FlashlightOff, Minus, ShoppingBag, Trash2, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { CifraQueCuenta } from "@/components/ui/CifraQueCuenta";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { ExistenciasEnCamara } from "@/components/ExistenciasEnCamara";
import { AvisoRepetida } from "@/components/ui/AvisoRepetida";
import type { ResultadoConsulta } from "@/lib/escaner-existencias";
import {
  MS_AVISO,
  MS_VUELO,
  avisoDeLectura,
  detalleDeLectura,
  estadoCorto,
  filasDeLaBandeja,
  keyframesAviso,
  keyframesVuelo,
  mensajeEscaneo,
  msDelAvisoDeLectura,
  normalizarLectura,
  sePuedeBajar,
  sonidoDeLecturaCamara,
  yaEstabaEnElTicket,
  type LineaEscaneada,
  type ResultadoEscaneo,
} from "@/lib/escaner-reglas";
import { debeContarLectura } from "@/lib/conteo-conectado";
import { avisarLectura } from "@/lib/sonido-conteo";
import { prefiereQuieto } from "@/lib/movimiento-cliente";

/* ====================================================================
   EscanerCamara · leer el QR de la etiqueta con la cámara del teléfono (2026-09-25)

   Es el lector del mostrador para quien vende desde el teléfono: cada lectura se le pasa a `onCodigo`, que es el MISMO
   camino del Enter del lector (`PuntoDeVenta`: `resolverCodigoV2` + `agregar`).

   La pantalla (pedido de Felipe: «el mejor diseño posible» y que se sienta que la prenda entra al ticket):
     · la cámara a pantalla completa, oscurecida salvo el VISOR, con esquinas crema; arriba cerrar, título y linterna
       (si el teléfono la tiene: tiendas con poca luz);
     · abajo, una BANDEJA crema: las últimas prendas leídas y el ticket (bolsa con su número, total que cuenta, «Ver
       ticket»);
     · al leer: el visor se contrae con un destello, aparece la tarjeta de la prenda (foto o iniciales, color · talla,
       precio) y VUELA en arco hasta la bolsa. Recién cuando entra, la bolsa late, el número sube y el total cuenta —
       el ticket cambia cuando la prenda «llega», no antes. Lo que no entra (agotada, en el almacén, apartada para una
       clienta, no es de la tienda) aparece en ámbar y se apaga en su lugar: no viaja al ticket porque no entró. Lo
       del almacén dice «No entró · en almacén» y lo apartado «No entró · apartada» (`estadoCorto`): aquí no sale el
       aviso largo de arriba, que lo dice UNA vez al cerrar la cámara (`cerrarCamara` en `PuntoDeVenta`);
     · y cada lectura SUENA (2026-10-23): el bip agudo de Conteo si entró, el grave si no (`sonidoDeLecturaCamara`).
     · la prenda que YA está en el ticket no se suma sola (2026-11-25, ADR-0562 act.): la pantalla responde `repetida`, suena el
       doble toque de «ya la escaneaste» y la cámara se tapa con «Ya está en el ticket · ¿Sumar otra?» (`AvisoRepetida`, la misma de
       Bajar al piso): Sumar, No o Cambiar cantidad (`onSumarOtra`, `onCantidad`). Mientras se pregunta, no se lee.

   La bandeja «Escaneadas» y el aviso de arriba (2026-11-25, pedido de Felipe desde el celular):
     · la bandeja es el TICKET, no un historial de lecturas: una fila por prenda con su cantidad («×2», nunca dos filas de la misma),
       la más nueva arriba, con scroll para ver todas y su tacho para quitar una (con varias, quita de a una). La arma la pantalla
       (`lineas`, `filasDeLaBandeja`); la fila que se acaba de leer queda marcada en verde con su ✓ y se trae a la vista;
     · lo que pasó con cada lectura sale en un aviso sobre la cámara que se va solo (`avisoDeLectura`, `msDelAvisoDeLectura`):
       «Entró al ticket» en verde, o «Sin más stock», «Agotada aquí»… en ámbar. Lo que no entró ya no se queda en la bandeja.
       Lo del almacén trae ahí su «Agregar» (y si no se toca, igual se ofrece al cerrar la cámara).

   Lo que se ve aunque las animaciones estén apagadas (2026-11-25; vienen apagadas, ADR-0625, y sin ellas no había vuelo ni
   destello: lo único que cambiaba era una fila chica abajo): las esquinas del visor se pintan del tono de la lectura un momento
   (color, no movimiento) y la fila más nueva queda marcada con su ✓ o su «!».

   CUÁNDO cuenta una lectura (2026-11-25): la regla de Conteo (`debeContarLectura`). La misma etiqueta quieta frente a la cámara
   nunca vuelve a entrar sola; para la segunda prenda igual, la etiqueta sale del cuadro y entra otra. Antes bastaba con dejarla
   2 s: medido, una etiqueta sostenida 2,5 s entraba dos veces al ticket.

   Lo del almacén de la tienda (`sePuedeBajar`) trae «Agregar» en su aviso (`onBajar`): abre la hoja de la bajada encima de la
   cámara, que deja de leer mientras tanto (`pausada`), y si se registra el aviso pasa a «entró».
   Es una hoja de `<Modal variante="camara">`: hereda el velo, la entrada, la cascada y el foco atrapado (ADR-0136).

   Dos modos (2026-10-28, pedido de Felipe), con un interruptor arriba cuando la pantalla pasa `consulta`:
     · «Al ticket», el de siempre: todo lo de arriba.
     · «Existencias»: lee la misma etiqueta pero NO agrega nada. La bandeja cambia por las existencias de esa prenda —cada color
       y talla, en el piso y en el almacén— y no hay vuelo ni ticket (`ExistenciasEnCamara`, `lib/escaner-existencias.ts`).
   Siempre abre en «Al ticket»: el modo de consulta no se queda puesto de una vez a otra, o la próxima venta escanearía sin agregar.

   Cómo lee: con el `BarcodeDetector` del navegador cuando existe (Chrome en Android: rápido, y lee también el Code 128
   de la etiqueta) y, si no, con `jsQR` (iPhone/Safari no traen el detector), que se descarga recién al abrir la cámara.
   Todo corre en el teléfono. Sin permiso o sin cámara, lo dice y ofrece buscar por nombre.
   ==================================================================== */

type Estado = "abriendo" | "leyendo" | "sin-permiso" | "sin-camara";

/** Lee un cuadro del video; `null` si no hay código a la vista. */
export type Lector = (video: HTMLVideoElement, lienzo: HTMLCanvasElement) => Promise<string | null>;

/** Lo mínimo del `BarcodeDetector` nativo que se usa (no está en los tipos de TypeScript). */
type DetectorNativo = { detect: (fuente: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type ClaseDetector = { new (opciones: { formats: string[] }): DetectorNativo; getSupportedFormats: () => Promise<string[]> };

/**
 * Baja jsQR por adelantado, mientras hay red (ADR-0210, «huecos»). Es lo único de Vender que se carga recién al usarlo:
 * sin esto, un iPhone que abre Vender sin internet (copia del service worker) tendría la cámara pero no el lector.
 * Bajarlo una vez con red lo deja en la copia (`/_next/static`, primero-la-copia). Donde el teléfono trae su propio
 * lector (`BarcodeDetector`, Android) no hace falta.
 */
export function precargarLectorQR(): void {
  if (typeof window === "undefined" || !navigator.onLine) return;
  if ((window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector) return;
  void import("jsqr").catch(() => {
    // relleno-a-proposito: Sin red a mitad: se intentará la próxima vez que se abra Vender.
  });
}

/** El lector de un cuadro de video: el detector del navegador o jsQR. Lo usa también el escáner de Cambios
 *  (`EscanerBusqueda`), que lee UNA vez y busca. */
export async function crearLector(): Promise<Lector> {
  const Nativo = (window as unknown as { BarcodeDetector?: ClaseDetector }).BarcodeDetector;
  if (Nativo) {
    try {
      const soportados = await Nativo.getSupportedFormats();
      if (soportados.includes("qr_code")) {
        const detector = new Nativo({ formats: ["qr_code", "code_128"].filter((f) => soportados.includes(f)) });
        return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
      }
    } catch {
      // Un detector que existe pero falla al arrancar: se sigue con jsQR.
    }
  }
  const { default: jsQR } = await import("jsqr");
  return async (video, lienzo) => {
    const ancho = video.videoWidth;
    const alto = video.videoHeight;
    if (!ancho || !alto) return null;
    // Solo el cuadrado del centro y a 640 px como máximo: leer el cuadro entero a 1280 × 720 tarda el triple en un
    // teléfono modesto.
    const lado = Math.min(ancho, alto);
    const destino = Math.min(lado, 640);
    lienzo.width = destino;
    lienzo.height = destino;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, (ancho - lado) / 2, (alto - lado) / 2, lado, lado, 0, 0, destino, destino);
    const imagen = ctx.getImageData(0, 0, destino, destino);
    return jsQR(imagen.data, destino, destino, { inversionAttempts: "dontInvert" })?.data ?? null;
  };
}

const moverse = () => !prefiereQuieto();
// «S/ 79.00» con el espacio que no se parte (ADR-0413): el monto nunca se corta entre «S/» y la cifra.
const soles = (n: number) => `S/\u00a0${n.toFixed(2)}`;
const iniciales = (referencia: string) =>
  referencia
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");

/** La foto de la prenda o, sin foto, sus iniciales sobre sand (el mismo plan B de las tarjetas de Vender). */
function Miniatura({ prenda, lado }: { prenda: ResultadoEscaneo["prenda"]; lado: number }) {
  return (
    <span className="relative grid shrink-0 place-items-center overflow-hidden rounded-xl vd-gota-chica font-display text-tinta/55" style={{ width: lado, height: lado, fontSize: lado * 0.34 }}>
      {prenda?.fotoUrl ? <ImagenDePrenda src={prenda.fotoUrl} alt="" fill sizes={`${lado}px`} className="object-cover" fallback={iniciales(prenda.referencia)} /> : prenda ? iniciales(prenda.referencia) : "?"}
    </span>
  );
}

type Lectura = ResultadoEscaneo & { id: number };

/** El aviso de una lectura sobre la cámara: el punto y el motivo en su tono, la prenda debajo y, si está en el almacén, «Agregar».
 *  Lo quita la cámara a su tiempo (`msDelAvisoDeLectura`); va con `key` por lectura, así cada una entra de nuevo. */
function AvisoSobreLaCamara({ lectura, bajable, bajando, onAgregar }: { lectura: Lectura; bajable: boolean; bajando: boolean; onAgregar: () => void }) {
  const { tono, titulo: motivo, nombre } = avisoDeLectura(lectura);
  // Con «Agregar» al lado, «No entró · en almacén» no cabe a 375 px: el botón ya dice qué falta.
  const titulo = bajable ? "En el almacén" : motivo;
  return (
    <div role="status" className="anim-revelar absolute inset-x-3 top-1 z-20 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-crema p-2.5 pr-3 shadow-[0_8px_24px_color-mix(in_srgb,var(--color-sombra)_35%,transparent)]">
      <Miniatura prenda={lectura.prenda} lado={40} />
      <span className="min-w-0 flex-1">
        <span className={`flex items-center gap-1.5 text-sm font-medium ${tono === "verde" ? "text-tinta" : "text-ambar-profundo"}`}>
          {tono === "verde" ? (
            <span aria-hidden className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-verde text-crema">
              <Check /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ className="h-3 w-3" strokeWidth={3} />
            </span>
          ) : (
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-ambar" />
          )}
          <span className="truncate">{titulo}</span>
        </span>
        <span className="block truncate text-detalle text-secundario">{nombre}</span>
      </span>
      {bajable ? (
        <button type="button" onClick={onAgregar} disabled={bajando} aria-label={`Agregar ${lectura.prenda?.referencia ?? lectura.codigo}: está en el almacén, se registra la bajada`} className="btn-cayla btn-secundario shrink-0">
          Agregar
        </button>
      ) : tono === "verde" && lectura.prenda ? (
        <span className="shrink-0 text-sm tabular-nums text-tinta">{soles(lectura.prenda.precio)}</span>
      ) : null}
    </div>
  );
}


type ModoCamara = "ticket" | "existencias";

/** Lo que la pantalla le da a la cámara para el modo «Existencias». Ausente = la cámara solo agrega al ticket (Apartados). */
export type ConsultaDeExistencias = {
  /** Reconoce la etiqueta y dice las existencias de su prenda. Solo lectura: no toca el ticket. Se vuelve a llamar en cada
   *  pintada, así que lo que se ve sigue al stock de ahora. */
  leer: (codigo: string) => ResultadoConsulta;
  /** La sede, para el rótulo de la bandeja («Existencias en Tienda TRU»). */
  sede: string;
};

export function EscanerCamara({
  onCodigo,
  onBajar,
  onSumarOtra,
  onCantidad,
  pausada = false,
  consulta,
  ticket,
  lineas,
  onQuitar,
  onBuscarPorNombre,
  onVerTicket,
  mostrador = false,
  onClose,
}: {
  /** El camino del lector: decide qué prenda es y si entra al ticket. */
  onCodigo: (codigo: string) => ResultadoEscaneo;
  /** «Agregar» de una fila que frenó el almacén: registra la bajada y la agrega (Vender abre su hoja encima). Devuelve cuántas
   *  van de esa prenda si entró, `null` si no. Sin él, la fila solo dice que no entró (Apartados). */
  onBajar?: (codigo: string) => Promise<number | null>;
  /** «Sumar» de la pregunta por una prenda que ya está en el ticket: la agrega sin volver a preguntar. */
  onSumarOtra?: (codigo: string) => ResultadoEscaneo;
  /** «Cambiar cantidad» de esa pregunta: deja esa prenda con ese total en el ticket (y no vuelve a preguntar por ella). */
  onCantidad?: (codigo: string, total: number) => ResultadoEscaneo;
  /** Otra hoja está encima de la cámara (la de la bajada): no se lee nada hasta que se cierre. */
  pausada?: boolean;
  /** Con esto la cámara ofrece el interruptor «Al ticket / Existencias». */
  consulta?: ConsultaDeExistencias;
  /** El ticket de Vender tal cual está: la bandeja lo muestra (cuando termina el vuelo). */
  ticket: { prendas: number; total: number };
  /** Las líneas del ticket, para la bandeja «Escaneadas» (una por prenda, con su cantidad). */
  lineas: LineaEscaneada[];
  /** El tacho de una fila: quita UNA de esa prenda del ticket (la línea entera si era la única). Sin él, la fila no lo ofrece. */
  onQuitar?: (clave: string) => void;
  /** Sin cámara: cerrar y dejar el campo de búsqueda listo. */
  onBuscarPorNombre: () => void;
  /** «Ver ticket»: además de cerrar, abre el ticket (en el celular vive en una hoja aparte). Corre después de `onClose`. */
  onVerTicket?: () => void;
  /** La cara del mostrador del celular (ADR-0773): la venta ya está detrás, así que la bandeja termina en «Listo» y «Cobrar» (que pasa por
   *  `onVerTicket`). Solo cambia cómo se ve: lee, pregunta y suma igual. Apartados no la usa. */
  mostrador?: boolean;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lienzoRef = useRef<HTMLCanvasElement | null>(null);
  const marcoRef = useRef<HTMLDivElement | null>(null);
  const bolsaRef = useRef<HTMLSpanElement | null>(null);
  const tarjetaRef = useRef<HTMLDivElement | null>(null);
  const pistaRef = useRef<MediaStreamTrack | null>(null);
  // «Ver ticket» cierra con la misma salida animada que la ✕, y al terminar abre el ticket (antes solo cerraba: en el
  // celular volvía a Vender y había que tocar «Ver ticket» otra vez).
  const irAlTicket = useRef(false);

  const [estado, setEstado] = useState<Estado>("abriendo");
  // El aviso sobre la cámara de la última lectura: se va solo (`msDelAvisoDeLectura`); una lectura nueva lo reemplaza.
  const [aviso, setAviso] = useState<Lectura | null>(null);
  // La fila de la bandeja que se acaba de leer (la clave de su línea): queda marcada hasta la siguiente lectura que entre.
  const [ultimaClave, setUltimaClave] = useState<string | null>(null);
  const bandejaRef = useRef<HTMLUListElement | null>(null);
  // La lectura en pantalla: la tarjeta que vuela (o se apaga) y el destello del visor. `id` re-monta las animaciones.
  const [vuelo, setVuelo] = useState<Lectura | null>(null);
  const [destello, setDestello] = useState<{ id: number; tono: "verde" | "ambar" } | null>(null);
  const [latidoBolsa, setLatidoBolsa] = useState(0);
  // El tono de la última lectura en las esquinas del visor, un momento: se ve aunque las animaciones estén apagadas.
  const [marca, setMarca] = useState<{ id: number; tono: "verde" | "ambar" } | null>(null);
  useEffect(() => {
    if (!marca) return;
    const t = window.setTimeout(() => setMarca((m) => (m?.id === marca.id ? null : m)), 1600);
    return () => window.clearTimeout(t);
  }, [marca]);
  // El aviso que está registrando su bajada (su «Agregar» espera a la hoja de encima): mientras tanto no se va.
  const [bajando, setBajando] = useState<number | null>(null);
  useEffect(() => {
    if (!aviso || bajando === aviso.id) return;
    const ms = msDelAvisoDeLectura(aviso, { conAgregar: onBajar !== undefined });
    const t = window.setTimeout(() => setAviso((a) => (a?.id === aviso.id ? null : a)), ms);
    return () => window.clearTimeout(t);
  }, [aviso, bajando, onBajar]);
  // La fila recién leída se trae a la vista dentro de la bandeja (puede estar más abajo si se volvió a leer una prenda anterior).
  useEffect(() => {
    if (!ultimaClave) return;
    const fila = bandejaRef.current?.querySelector<HTMLElement>(`[data-clave="${CSS.escape(ultimaClave)}"]`);
    fila?.scrollIntoView({ block: "nearest", behavior: prefiereQuieto() ? "auto" : "smooth" });
  }, [ultimaClave, lineas]);
  // La pregunta por una prenda que ya está en el ticket: tapa el visor y la cámara no lee hasta que se responda.
  const [pregunta, setPregunta] = useState<Lectura | null>(null);
  const pausadaRef = useRef(pausada);
  useEffect(() => {
    pausadaRef.current = pausada || pregunta !== null;
  }, [pausada, pregunta]);
  const [linterna, setLinterna] = useState<{ disponible: boolean; encendida: boolean }>({ disponible: false, encendida: false });

  // El ticket que muestra la bandeja va un paso atrás del de verdad mientras una prenda está en el aire: cambia cuando la
  // tarjeta entra en la bolsa. Ajuste durante el render (el patrón del repo, sin efecto).
  const [enVuelo, setEnVuelo] = useState(false);
  const [ticketMostrado, setTicketMostrado] = useState(ticket);
  if (!enVuelo && (ticketMostrado.prendas !== ticket.prendas || ticketMostrado.total !== ticket.total)) setTicketMostrado(ticket);

  // El ciclo de lectura vive fuera de React (un temporizador); lee siempre el `onCodigo` más reciente por este ref.
  const onCodigoRef = useRef(onCodigo);
  useEffect(() => {
    onCodigoRef.current = onCodigo;
  }, [onCodigo]);

  // El modo: siempre abre en «Al ticket». El ciclo lo lee por ref (no se reinicia al cambiar de modo), y `ultimaRef` es lo último
  // leído: al cambiar de modo se olvida, porque la misma etiqueta se puede volver a leer en el otro modo sin esperar la pausa.
  const [modo, setModo] = useState<ModoCamara>("ticket");
  const modoRef = useRef<ModoCamara>("ticket");
  const consultaRef = useRef(consulta);
  useEffect(() => {
    consultaRef.current = consulta;
  }, [consulta]);
  const ultimaRef = useRef<{ codigo: string; en: number } | null>(null);
  // ¿Hubo un cuadro sin código desde la última lectura que contó? Es la señal de que la etiqueta salió del visor (`debeContarLectura`).
  const huboHuecoRef = useRef(true);
  // Lo último que se leyó en «Existencias»: solo el CÓDIGO. Lo que se ve se consulta en cada pintada, así sigue al stock de ahora.
  const [consultado, setConsultado] = useState<{ id: number; codigo: string } | null>(null);
  // El color que la persona tocó en la bandeja para ESA lectura; una lectura nueva vuelve al color de la etiqueta.
  const [colorTocado, setColorTocado] = useState<{ id: number; clave: string } | null>(null);

  function cambiarModo(clave: string) {
    const nuevo: ModoCamara = clave === "existencias" ? "existencias" : "ticket";
    modoRef.current = nuevo;
    ultimaRef.current = null;
    huboHuecoRef.current = true;
    setModo(nuevo);
  }

  useEffect(() => {
    let vivo = true;
    let flujo: MediaStream | null = null;
    let reloj = 0;
    let n = 0;

    const alLeer = (crudo: string) => {
      const codigo = normalizarLectura(crudo);
      const ahora = Date.now();
      if (!debeContarLectura(codigo, ultimaRef.current, { huboHueco: huboHuecoRef.current, ahora })) return;
      ultimaRef.current = { codigo, en: ahora };
      huboHuecoRef.current = false;
      // «Existencias»: la misma lectura, pero solo se consulta. No pasa por `onCodigo`, así que no entra nada al ticket.
      if (modoRef.current === "existencias" && consultaRef.current) {
        n += 1;
        const tono = consultaRef.current.leer(codigo).tipo === "prenda" ? "verde" : "ambar";
        setConsultado({ id: n, codigo });
        setDestello({ id: n, tono });
        setMarca({ id: n, tono });
        avisarLectura(sonidoDeLecturaCamara(tono));
        return;
      }
      const r = onCodigoRef.current(codigo);
      n += 1;
      const lectura = { ...r, id: n };
      // Ya está en el ticket: no entra sola. Se pregunta y se deja de leer hasta la respuesta. El sonido de «repetida» lo pone la
      // pantalla que decide preguntar (`decidirLectura`, ADR-0690), no esta hoja: sonaría dos veces.
      if (r.estado === "repetida") {
        pausadaRef.current = true;
        setPregunta(lectura);
        setMarca({ id: n, tono: "ambar" });
        return;
      }
      const tono = mensajeEscaneo(r).tono;
      setAviso(lectura);
      if (r.estado === "agregada" && r.clave) setUltimaClave(r.clave);
      setDestello({ id: n, tono });
      setMarca({ id: n, tono });
      // Suena y vibra en cada lectura (el bip de Conteo): quien vende mira la prenda y al cliente, no la pantalla.
      avisarLectura(sonidoDeLecturaCamara(tono, { yaEstaba: yaEstabaEnElTicket(r) }));
      // Solo lo que entró vuela a la bolsa: lo que no, ya lo dice el aviso de arriba.
      if (r.estado === "agregada") {
        if (moverse()) {
          setVuelo(lectura);
          setEnVuelo(true);
        } else {
          setLatidoBolsa((x) => x + 1);
        }
      }
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstado("sin-camara");
        return;
      }
      try {
        flujo = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        if (!vivo) return;
        const sinPermiso = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
        setEstado(sinPermiso ? "sin-permiso" : "sin-camara");
        return;
      }
      const video = videoRef.current;
      if (!vivo || !video) {
        flujo.getTracks().forEach((t) => t.stop());
        return;
      }
      const pista = flujo.getVideoTracks()[0] ?? null;
      pistaRef.current = pista;
      // La linterna solo existe en algunos teléfonos (Android con Chrome); donde no, el botón no aparece.
      const capacidades = (pista?.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (capacidades.torch) setLinterna({ disponible: true, encendida: false });
      video.srcObject = flujo;
      await video.play().catch(() => undefined);
      const leer = await crearLector();
      if (!vivo) return;
      setEstado("leyendo");
      // ~8 lecturas por segundo: de sobra para una etiqueta quieta, y deja respirar al teléfono.
      const ciclo = async () => {
        if (!vivo) return;
        try {
          // Con otra hoja encima no se lee: tampoco se marca el hueco, así la etiqueta que siga quieta al volver no entra sola.
          if (!pausadaRef.current) {
            const crudo = lienzoRef.current ? await leer(video, lienzoRef.current) : null;
            if (crudo && vivo) alLeer(crudo);
            else if (!crudo) huboHuecoRef.current = true;
          }
        } catch {
          // Un cuadro que no se pudo leer no corta la cámara: se intenta con el siguiente.
        }
        reloj = window.setTimeout(ciclo, 120);
      };
      void ciclo();
    })();

    // Al cerrar se apaga la cámara (y la linterna con ella) y se corta el ciclo.
    return () => {
      vivo = false;
      window.clearTimeout(reloj);
      flujo?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // El vuelo: se mide DÓNDE está el visor y DÓNDE la bolsa recién con la tarjeta montada, y se anima con Web Animations
  // (los keyframes, puros y probados, en `lib/escaner-reglas.ts`). Una lectura nueva a mitad de vuelo reemplaza a la
  // anterior: la bandeja igual tiene las dos.
  useLayoutEffect(() => {
    const tarjeta = tarjetaRef.current;
    const marco = marcoRef.current?.getBoundingClientRect();
    if (!vuelo || !tarjeta || !marco) return;
    const cx = marco.left + marco.width / 2;
    const cy = marco.top + marco.height / 2;
    tarjeta.style.left = `${cx}px`;
    tarjeta.style.top = `${cy}px`;
    const entra = vuelo.estado === "agregada";
    const bolsa = bolsaRef.current?.getBoundingClientRect();
    const duracion = entra && bolsa ? MS_VUELO : MS_AVISO;
    const animacion = entra && bolsa
      ? tarjeta.animate(keyframesVuelo(bolsa.left + bolsa.width / 2 - cx, bolsa.top + bolsa.height / 2 - cy), { duration: duracion, easing: "cubic-bezier(0.32, 0.72, 0.24, 1)", fill: "forwards" })
      : tarjeta.animate(keyframesAviso(), { duration: duracion, easing: "cubic-bezier(0.32, 0.72, 0.24, 1)", fill: "forwards" });
    let terminado = false;
    const terminar = () => {
      if (terminado) return;
      terminado = true;
      setVuelo((v) => (v?.id === vuelo.id ? null : v));
      // Siempre, no solo si esta entró: una lectura nueva a mitad de vuelo cancela la tarjeta anterior sin que termine,
      // y el ticket de la bandeja no puede quedarse esperando a la que se canceló.
      setEnVuelo(false);
      if (entra) setLatidoBolsa((x) => x + 1);
    };
    animacion.onfinish = terminar;
    // Respaldo: `onfinish` necesita que el navegador pinte. Si la pantalla se apaga o la pestaña pasa a segundo plano a
    // mitad de vuelo, la animación se congela — y el ticket de la bandeja no puede quedarse esperando a una prenda que
    // ya entró.
    const respaldo = window.setTimeout(terminar, duracion + 150);
    return () => {
      animacion.onfinish = null;
      window.clearTimeout(respaldo);
      animacion.cancel();
    };
  }, [vuelo]);

  /** La respuesta a «¿Sumar otra?» ya hecha por la pantalla: la fila, el sonido y el visor, como una lectura que entró o no. */
  const idRespuesta = useRef(1_000_000);
  function mostrarRespuesta(r: ResultadoEscaneo) {
    setPregunta(null);
    idRespuesta.current += 1;
    const lectura: Lectura = { ...r, id: idRespuesta.current };
    const tono = mensajeEscaneo(r).tono;
    setAviso(lectura);
    if (r.estado === "agregada" && r.clave) setUltimaClave(r.clave);
    setMarca({ id: lectura.id, tono });
    // Ya se avisó que estaba (la pregunta): ahora solo «entró» o «no entró».
    avisarLectura(sonidoDeLecturaCamara(tono));
    if (r.estado === "agregada") setLatidoBolsa((x) => x + 1);
  }

  /** «Agregar» del aviso de lo que está en el almacén: la pantalla abre su hoja (encima) y, si la bajada se registró, el aviso pasa a «entró». */
  async function bajar(l: Lectura) {
    if (!onBajar || bajando !== null) return;
    setBajando(l.id);
    let lleva: number | null = null;
    try {
      lleva = await onBajar(l.codigo);
    } finally {
      setBajando(null);
    }
    if (lleva === null) return;
    const entro: Lectura = { ...l, estado: "agregada", lleva };
    setAviso((a) => (a?.id === l.id ? entro : a));
    if (l.clave) setUltimaClave(l.clave);
    setMarca({ id: l.id, tono: "verde" });
    setLatidoBolsa((x) => x + 1);
    avisarLectura(sonidoDeLecturaCamara("verde", { yaEstaba: yaEstabaEnElTicket(entro) }));
  }

  async function alternarLinterna() {
    const pista = pistaRef.current;
    if (!pista) return;
    const encendida = !linterna.encendida;
    try {
      await pista.applyConstraints({ advanced: [{ torch: encendida } as MediaTrackConstraintSet] });
      setLinterna({ disponible: true, encendida });
    } catch {
      setLinterna({ disponible: false, encendida: false });
    }
  }

  const sinCamara = estado === "sin-permiso" || estado === "sin-camara";
  const botonRedondo =
    "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-crema/15 text-crema backdrop-blur-md transition-[background-color,transform] duration-200 ease-cayla hover:bg-crema/25 active:scale-95";

  // En «Existencias» la hoja entera cambia de propósito: se lee, no se vende. `consultando` decide todo lo que cambia.
  const consultando = modo === "existencias" && consulta !== undefined;
  // Se consulta en cada pintada con la lista de prendas de ahora (el stock de Vender se relee solo): si la bajaron o se vendió
  // mientras la hoja está abierta, la matriz lo cuenta sin volver a escanear.
  const resultado = consultando && consulta && consultado ? consulta.leer(consultado.codigo) : null;
  const claveColor = colorTocado && colorTocado.id === consultado?.id ? colorTocado.clave : null;
  const filas = filasDeLaBandeja(lineas);

  return (
    <Modal
      variante="camara"
      titulo={consultando ? "Ver existencias" : "Escanear prenda"}
      subtitulo={
        consultando
          ? "Apunta la cámara al QR de la etiqueta para ver cuántas hay de cada talla y color, en el piso y en el almacén. No se agrega nada al ticket."
          : "Apunta la cámara al QR de la etiqueta. Puedes pasar varias prendas seguidas."
      }
      onClose={() => {
        onClose();
        if (irAlTicket.current) onVerTicket?.();
      }}
    >
      {(cerrar) => (
        <>
          {/* La cámara, a sangre. Fuera de la cascada: es el fondo sobre el que entra todo lo demás. */}
          <div data-sin-cascada className="absolute inset-0">
            <video ref={videoRef} muted playsInline autoPlay aria-label="Vista de la cámara" className="h-full w-full object-cover" />
            <canvas ref={lienzoRef} className="hidden" aria-hidden />
          </div>

          {/* El velo de la pregunta: tapa el visor entero (la barra de arriba y la bandeja quedan por encima), como en Bajar al piso. */}
          {pregunta && <div aria-hidden data-sin-cascada className="anim-revelar absolute inset-0 z-[5] bg-sombra/80 backdrop-blur-sm" />}

          {/* Barra de arriba: sobre un degradé para que la ✕ se lea sobre cualquier imagen. */}
          <div data-mostrador={mostrador || undefined} className="papel-fijo relative z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-tinta/70 to-transparent px-4 pb-6 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            <button type="button" onClick={cerrar} aria-label="Cerrar la cámara" className={botonRedondo}>
              <X aria-hidden className="h-5 w-5" />
            </button>
            {consulta && !sinCamara ? (
              // El interruptor de qué hace la cámara con lo que lee: «Al ticket» agrega, «Existencias» solo mira. Es el segmento de modo
              // del sistema (ADR-0358, «pestanas»): muestra lo mismo —la prenda que se lee— de otra forma.
              <div className="flex min-w-0 flex-1 justify-center">
                <SegmentoDeslizante
                  forma="modo"
                  etiqueta="Qué hace la cámara con lo que lee"
                  valor={modo}
                  onCambio={cambiarModo}
                  opciones={[
                    { clave: "ticket", etiqueta: mostrador ? "Vender" : "Al ticket" },
                    { clave: "existencias", etiqueta: mostrador ? "Ver stock" : "Existencias" },
                  ]}
                />
              </div>
            ) : (
              <p className="label-cayla text-xs text-crema/90">Escanear prenda</p>
            )}
            {linterna.disponible ? (
              <button
                type="button"
                onClick={alternarLinterna}
                aria-pressed={linterna.encendida}
                aria-label={linterna.encendida ? "Apagar la linterna" : "Encender la linterna"}
                className={`${botonRedondo} ${linterna.encendida ? "!bg-crema !text-tinta" : ""}`}
              >
                {linterna.encendida ? <FlashlightOff aria-hidden className="h-5 w-5" /> : <Flashlight aria-hidden className="h-5 w-5" />}
              </button>
            ) : (
              <span aria-hidden className="w-11" />
            )}
          </div>

          {/* El visor: todo se oscurece salvo el cuadro (la sombra de 200vmax ES el velo con recorte). */}
          <div className={`papel-fijo relative flex min-h-0 flex-1 flex-col items-center gap-5 ${pregunta ? "z-10 justify-end px-3 pb-4" : "justify-center px-6"}`}>
            {pregunta ? (
              <div className="w-full max-w-md">
                <AvisoRepetida
                  key={pregunta.id}
                  variante="camara"
                  donde="el ticket"
                  nombre={[pregunta.prenda?.referencia ?? pregunta.codigo, pregunta.prenda?.detalle].filter(Boolean).join(" · ")}
                  miniatura={<Miniatura prenda={pregunta.prenda} lado={48} />}
                  lleva={pregunta.lleva ?? 1}
                  tope={pregunta.tope ?? null}
                  onSi={() => {
                    if (onSumarOtra) mostrarRespuesta(onSumarOtra(pregunta.codigo));
                    else setPregunta(null);
                  }}
                  onNo={() => setPregunta(null)}
                  onVarias={onCantidad ? (total) => mostrarRespuesta(onCantidad(pregunta.codigo, total)) : undefined}
                />
              </div>
            ) : sinCamara ? (
              <div className="relative z-10 flex max-w-xs flex-col items-center gap-5 text-center text-crema">
                <p className="text-sm leading-relaxed">
                  {estado === "sin-permiso"
                    ? "El navegador no tiene permiso para usar la cámara. Actívalo en los ajustes del navegador para este sitio, o busca la prenda por nombre."
                    : "No encontramos una cámara disponible en este aparato. Busca la prenda por nombre."}
                </p>
                <button type="button" onClick={onBuscarPorNombre} className="btn-cayla btn-secundario bg-crema">
                  Buscar por nombre
                </button>
              </div>
            ) : (
              <>
                <div
                  ref={marcoRef}
                  className="relative aspect-square w-[min(72vw,19rem,40dvh)] rounded-cajon shadow-[0_0_0_200vmax_color-mix(in_srgb,var(--color-sombra)_62%,transparent)]"
                >
                  {/* Lo que se mueve con cada lectura va en esta capa (re-montada por `destello.id`): el marco que lleva
                      la sombra se queda quieto, así el velo no «respira» con el visor. */}
                  <div key={destello?.id ?? 0} className={`absolute inset-0 ${destello ? "anim-captura" : ""}`}>
                    {destello && <span aria-hidden className={`anim-destello absolute inset-0 rounded-cajon ${destello.tono === "verde" ? "bg-verde" : "bg-ambar"}`} />}
                    {(
                      [
                        "-left-[3px] -top-[3px] border-l-[3px] border-t-[3px] rounded-tl-[calc(var(--radius-cajon)+3px)]",
                        "-right-[3px] -top-[3px] border-r-[3px] border-t-[3px] rounded-tr-[calc(var(--radius-cajon)+3px)]",
                        "-bottom-[3px] -left-[3px] border-b-[3px] border-l-[3px] rounded-bl-[calc(var(--radius-cajon)+3px)]",
                        "-bottom-[3px] -right-[3px] border-b-[3px] border-r-[3px] rounded-br-[calc(var(--radius-cajon)+3px)]",
                      ] as const
                    ).map((pos) => (
                      // El tono de la última lectura, un momento: color y no movimiento, así se ve también con las animaciones apagadas.
                      <span key={pos} aria-hidden className={`absolute h-11 w-11 transition-colors duration-200 ${marca?.tono === "verde" ? "border-verde" : marca?.tono === "ambar" ? "border-ambar" : "border-crema"} ${pos}`} />
                    ))}
                  </div>
                  {estado === "abriendo" && <p className="absolute inset-0 grid place-items-center text-sm text-crema/80">Abriendo la cámara…</p>}
                </div>
                <p className="relative rounded-full bg-tinta/50 px-4 py-2 text-xs text-crema/90 backdrop-blur-md">
                  {mostrador
                    ? consultando
                      ? "Centra el QR para ver el stock"
                      : marca?.tono === "verde"
                        ? "Lista. Pasa la siguiente"
                        : "Centra el QR de la etiqueta"
                    : consultando
                      ? "Centra el QR · solo mira, no agrega al ticket"
                      : "Centra el QR de la etiqueta en el cuadro"}
                </p>
              </>
            )}
            {/* El aviso de la última lectura, sobre la cámara: qué pasó y con qué prenda, y se va solo. Lo que no entró («Sin más
                stock») se dice aquí y no se queda en la bandeja. Lo del almacén trae su «Agregar». */}
            {aviso && !pregunta && !sinCamara && !consultando && <AvisoSobreLaCamara key={aviso.id} lectura={aviso} bajable={onBajar !== undefined && sePuedeBajar(aviso)} bajando={bajando !== null} onAgregar={() => void bajar(aviso)} />}
          </div>

          {/* La bandeja: lo que ya se leyó y el ticket. Alto fijo para las filas (ADR-0185): la hoja no salta al llegar la
              primera prenda. En pantallas bajas caben dos filas; desde 700 px de alto, tres. */}
          <div className={`relative z-10 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 ${mostrador ? "mv-bandeja" : "rounded-t-cajon bg-crema dark:border-t dark:border-sand"}`}>
            {consultando && consulta ? (
              <>
                {/* «Existencias»: en vez de las escaneadas y el ticket, lo que hay de la última prenda leída. Alto fijo, como el de
                    las filas de arriba (ADR-0185): leer otra prenda, o tocar otro color, no hace saltar la hoja. */}
                <p className="label-cayla text-xs text-taupe">Existencias en {consulta.sede}</p>
                <div aria-live="polite" className="mt-1 h-[12.25rem] overflow-y-auto [@media(max-height:500px)]:h-[9rem] [@media(min-height:700px)]:h-[15rem]">
                  <ExistenciasEnCamara
                    key={consultado?.id ?? 0}
                    resultado={resultado}
                    claveColor={claveColor}
                    onColor={(clave) => {
                      if (consultado) setColorTocado({ id: consultado.id, clave });
                    }}
                  />
                </div>
              </>
            ) : (
              <>
                {mostrador ? (
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="text-lg font-semibold">
                      {ticketMostrado.prendas} {ticketMostrado.prendas === 1 ? "prenda" : "prendas"}
                    </span>
                    {/* Adonde vuela cada prenda: el total late cuando una entra. */}
                    <span ref={bolsaRef} key={latidoBolsa} className={`text-lg font-semibold tabular-nums ${latidoBolsa > 0 ? "anim-pop" : ""}`}>
                      <CifraQueCuenta valor={ticketMostrado.total} formato="soles" />
                    </span>
                  </p>
                ) : (
                  <p className="label-cayla text-xs text-taupe">Escaneadas</p>
                )}
                {/* El ticket, una fila por prenda con su cantidad y la más nueva arriba. Alto fijo (ADR-0185: la hoja no salta al llegar la
                    primera prenda) y con scroll: se ven todas, no solo las últimas. */}
                <ul ref={bandejaRef} aria-live="polite" className="-mx-2 mt-1 h-[6.5rem] overflow-y-auto overscroll-contain px-2 [@media(min-height:700px)]:h-[9.75rem]">
                  {pregunta ? (
                    // Con la pregunta abierta la bandeja no se toca (su tacho cambiaría el ticket sin responder), como en Bajar al piso.
                    <li className="grid h-full place-items-center text-center text-sm text-tenue">Responde arriba para seguir.</li>
                  ) : filas.length === 0 ? (
                    <li className="grid h-full place-items-center text-center text-xs text-tenue">Las prendas que escanees aparecen aquí.</li>
                  ) : (
                    filas.map((l) => {
                      // La que se acaba de leer queda marcada con su ✓: se ve que entró aunque las animaciones estén apagadas.
                      const nueva = l.clave === ultimaClave;
                      return (
                        <li
                          key={l.clave}
                          data-clave={l.clave}
                          aria-current={nueva ? "true" : undefined}
                          className={`-mx-2 flex h-[3.25rem] items-center gap-3 rounded-xl px-2 transition-colors duration-200 ${nueva ? "bg-verde/10" : ""}`}
                        >
                          <span className="relative shrink-0">
                            <Miniatura prenda={{ referencia: l.referencia, detalle: l.detalle, precio: 0, fotoUrl: l.fotoUrl }} lado={40} />
                            {nueva && (
                              <span aria-label="Recién escaneada" className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-verde text-crema ring-2 ring-crema">
                                <Check /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ aria-hidden className="h-3 w-3" strokeWidth={3} />
                              </span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-tinta">{l.referencia}</span>
                            <span className="block truncate text-detalle text-secundario">{l.detalle}</span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end">
                            <span className="text-sm tabular-nums text-tinta">{soles(l.importe)}</span>
                            {l.cantidad > 1 && <span className="text-xs tabular-nums text-secundario">× {l.cantidad}</span>}
                          </span>
                          {onQuitar && (
                            <button
                              type="button"
                              onClick={() => onQuitar(l.clave)}
                              aria-label={l.cantidad > 1 ? `Quitar una ${l.referencia} del ticket (quedan ${l.cantidad - 1})` : `Quitar ${l.referencia} del ticket`}
                              title={l.cantidad > 1 ? "Quitar una" : "Quitar del ticket"}
                              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-rojo-profundo transition-colors hover:bg-rojo/10 hover:text-rojo"
                            >
                              {l.cantidad > 1 ? <Minus aria-hidden className="h-4 w-4" /> : <Trash2 aria-hidden className="h-4 w-4" />}
                            </button>
                          )}
                        </li>
                      );
                    })
                  )}
                </ul>

                {mostrador ? (
                  <div className="mt-3 grid grid-cols-2 gap-2.5">
                    {ticketMostrado.prendas === 0 ? (
                      <button key="buscar" type="button" onClick={onBuscarPorNombre} className="mv-grande col-span-2" data-peso="borde">
                        Buscar por nombre
                      </button>
                    ) : (
                      <>
                        <button key="listo" type="button" onClick={cerrar} className="mv-grande" data-peso="borde">
                          Listo
                        </button>
                        <button
                          key="cobrar"
                          type="button"
                          onClick={() => {
                            irAlTicket.current = true;
                            cerrar();
                          }}
                          className="mv-grande"
                        >
                          Cobrar
                          <ArrowRight className="h-5 w-5" aria-hidden />
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                <div className="mt-3 flex items-center gap-3 border-t border-sand pt-3">
                  {/* La bolsa: adonde vuela cada prenda. Late cuando una entra (y recién ahí cambia su número). */}
                  <span ref={bolsaRef} key={latidoBolsa} className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-tinta text-crema ${latidoBolsa > 0 ? "anim-pop" : ""}`}>
                    <ShoppingBag aria-hidden className="h-5 w-5" />
                    <Globito n={ticketMostrado.prendas} esquina sobreOscuro etiqueta="prendas en el ticket" className="absolute -right-1.5 -top-1.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="label-cayla block text-xs text-taupe">
                      Ticket · {ticketMostrado.prendas} {ticketMostrado.prendas === 1 ? "prenda" : "prendas"}
                    </span>
                    <span className="block font-display text-xl tabular-nums text-tinta">
                      <CifraQueCuenta valor={ticketMostrado.total} formato="soles" />
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      irAlTicket.current = true;
                      cerrar();
                    }}
                    className="btn-cayla btn-primario shrink-0"
                  >
                    Ver ticket
                  </button>
                </div>
                )}
              </>
            )}
          </div>

          {/* La tarjeta que vuela. Fija en el centro del visor (se posiciona al montarse); el vuelo lo hace la capa de
              afuera y el centrado la de adentro, así una animación no pisa a la otra. */}
          {vuelo && (
            <div ref={tarjetaRef} key={vuelo.id} data-sin-cascada aria-hidden className="pointer-events-none fixed left-1/2 top-1/2 z-30 opacity-0">
              <div className="flex w-[min(80vw,19rem)] -translate-x-1/2 -translate-y-1/2 items-center gap-3 rounded-2xl bg-crema p-2.5 pr-4 shadow-2xl">
                <Miniatura prenda={vuelo.prenda} lado={52} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-tinta">{vuelo.prenda?.referencia ?? vuelo.codigo}</span>
                  <span className="block truncate text-xs text-taupe">
                    {detalleDeLectura(vuelo)} · {vuelo.estado === "agregada" ? soles(vuelo.prenda?.precio ?? 0) : <span className="text-ambar-profundo">{estadoCorto(vuelo)}</span>}
                  </span>
                </span>
                {vuelo.estado === "agregada" ? (
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-verde text-crema">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="check-trazo h-4 w-4" style={{ "--d": "140ms" } as React.CSSProperties}>
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  </span>
                ) : (
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ambar text-sm font-medium text-crema">!</span>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
