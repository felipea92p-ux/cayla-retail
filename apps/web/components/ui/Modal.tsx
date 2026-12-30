"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { alejarFondo, devolverFondo, moverFondo } from "@/components/ui/fondoDeLaHoja";
import { useEscapeLibre } from "@/components/ui/useEscapeLibre";
import { useHojaAlCentro } from "@/components/ui/HojasAlCentro";
import { useHojaArrastre } from "@/components/ui/useHojaArrastre";
import { useHojaSobreElTeclado } from "@/components/ui/useHojaSobreElTeclado";
import { useAtrasCierraLaHoja } from "@/components/ui/useAtrasCierraLaHoja";
import { useFocoDeVuelta } from "@/components/ui/useFocoDeVuelta";
import { CELULAR, ESCRITORIO, useEnCelular } from "@/components/ui/useEnCelular";
import { VeloDeHoja } from "@/components/ui/VeloDeHoja";
import { useVidrioQueDoblaEn } from "@/components/ui/useVidrioQueDobla";
import { prefiereQuieto } from "@/lib/movimiento-cliente";

/** Debe coincidir con `.anim-salida` en globals.css. */
const MS_SALIDA = 220;
/** Lo que tarda en asentarse la hoja al entrar en escritorio (`--t-hoja`, 260 ms, y un respiro): después llega su lente (ADR-0681). */
const MS_ENTRADA = 300;
/** En el celular la hoja baja entera hasta el borde (ADR-0479): debe coincidir con `cayla-hoja-movil-sale` en globals.css. */
const MS_SALIDA_CELULAR = 300;
/** Y llega desde el borde en lo mismo que `cayla-hoja-movil-entra`: lo de atrás se aleja a su ritmo. */
const MS_ENTRADA_CELULAR = 460;

type Props = {
  titulo: ReactNode;
  subtitulo?: ReactNode;
  onClose: () => void;
  /** Como nodo, o como función que recibe el cierre animado — así un botón
      "Cancelar" propio del formulario sale con la misma animación que Escape,
      en vez de desaparecer de golpe. */
  children: ReactNode | ((cerrar: () => void) => ReactNode);
  /** El ancho de la hoja (ADR-0358, ronda 12, Felipe 2026-10-14): tres, con nombre, para que nadie invente otra medida.
      `angosta` 448 px (un formulario corto: un gasto, una categoría, un pago; la de fábrica), `mediana` 576 px (un formulario con una
      lista o una tabla chica) y `ancha` 768 px (una ficha que se lee: un cliente, un cierre, una orden). */
  tamano?: TamanoHoja;
  /** Solo para una hoja con DISEÑO PROPIO (la vista rápida de un producto, Nueva orden de producción): un `max-w-*` a medida. Manda
      sobre `tamano` y lleva su `unificar-fijo` con el motivo (lo vigila `lib/unificar.test.ts`, familia `modal`). */
  ancho?: string;
  /** A qué elemento devolver el foco al cerrar, si NO es quien abrió la hoja. Sin esto, el foco vuelve solo a quien la abrió
      (ADR-0736, `useFocoDeVuelta`): una pantalla nueva no hace nada. Es para otro destino: Vender lo usa para que el escáner
      vuelva a estar listo tras cada modal; después de guardar, la fila siguiente. Si este elemento no toma el foco (no está, o
      se deshabilitó), el foco vuelve a quien abrió. */
  alCerrarEnfocar?: RefObject<HTMLElement | null>;
  /** Escape, el velo y la ✕ no cierran mientras guarda algo sin token: cerrar y reabrir dejaría enviarlo dos veces. */
  bloqueado?: boolean;
  /** Antes de que Escape, el velo o la ✕ cierren la hoja: recibe el cierre animado y decide si llamarlo. Para preguntar «¿Salir sin
      guardar?» con la hoja TODAVÍA a la vista (`useSalidaSinGuardar().pedirAccion`): pasado por `onClose`, la pregunta llegaba
      después de animar la salida y, con «Seguir editando», la hoja quedaba invisible (2026-10-10, Plan de campaña). El `cerrar`
      que reciben los hijos no pasa por aquí: un botón propio decide por su cuenta. */
  antesDeCerrar?: (cerrar: () => void) => void;
  /** Al abrir, el foco va a la hoja y no a su primer campo. Para una hoja cuya primera línea hay que LEER antes de elegir:
      un combo (`ComboBuscable`) abre su lista al recibir el foco y, en el celular, la abre hacia arriba tapando esa línea
      («Corregir color», ADR-0263). El foco sigue atrapado en la hoja y Tab entra al primer campo. */
  focoEnLaHoja?: boolean;
  /** Algo a la IZQUIERDA de toda la hoja (título, bajada y contenido quedan a su derecha, exactamente como sin él): hoy la foto de la
      prenda en Reponer, Subir a almacén y Ajustar (2026-10-01). La hoja se ensancha justo lo que ocupa (`.hoja-con-lateral`,
      globals.css) y el resto no se mueve. Solo escritorio: en celular, donde la hoja sube desde abajo, no se muestra. Funciona con los tres
      tamaños (`tamano`). No entra a la cascada: llega con la hoja. */
  lateral?: ReactNode;
  /** Botones de la cabecera, arriba a la DERECHA de la hoja, siempre a la vista (hoy, «+ Nuevo tejido / patrón / etiqueta» en las hojas de
      «Nuevo producto», 2026-10-02). No en una hoja con la ✕, que usa esa esquina. Sale de la cascada y se coloca
      con `position: absolute`; el título deja libre el ancho que ocupa (`pr-40`). */
  acciones?: ReactNode;
  /** Solo en el celular: la hoja abre a media altura y se estira hacia arriba con el dedo (ADR-0479). Para una lista de
      opciones que se aplican al momento (Filtros de Productos y de Existencias): se ve lo primero y su botón, y lo de atrás.
      Si la hoja es baja (menos del 62 % de la pantalla), abre entera. */
  mediaAltura?: boolean;
  /** La ✕ de cerrar arriba a la derecha, en cualquier variante (la «papel» ya la trae). Hoy: la vista rápida de producto, que se abre
      también en el celular, donde el velo no siempre se alcanza a tocar. Sale de la cascada (`data-sin-cascada`) para no correr el turno. */
  conCerrar?: boolean;
  /** Algo ENCIMA del título, dentro de la cascada: la vuelta a la hoja de atrás cuando un modal pasa de una vista a otra dentro de la misma
      hoja (hoy, el detalle de un cierre de caja dentro de «Historial de cierres»: flecha + a dónde vuelve, 2026-10-10). */
  arriba?: ReactNode | ((cerrar: () => void) => ReactNode);
  /** La hoja no se desliza: crece hasta su alto máximo y su contenido se reparte ese alto (columna flexible), así lo que importa —arriba
      las opciones, abajo los botones— queda siempre a la vista y solo se desliza lo que el contenido decida (una tabla). Hoy: «Ajustar
      stock» en el modal de la prenda de Existencias (Felipe 2026-10-26, ronda 2 de la «Planilla rápida»). Lo de adentro pone su
      `min-h-0` y su `overflow-auto`; si nada lo hace, se corta. Es `overflow: clip` y no `hidden`: una caja `hidden` igual se deja desplazar
      por código o cuando el navegador lleva un campo a la vista, y quedaba corrida sin forma de volver (/chaos 2026-10-26, H1).
      Solo desde 640 px: en el celular la hoja se desliza entera, como cualquier otra, con su pie pegado abajo (`pie-hoja-fijo`). Repartir
      90 dvh entre título, opciones, avisos y pie dejaba la tabla en una fila (Felipe 2026-10-26); lo de adentro se pone su propio tope. */
  altoFijo?: boolean;
  /** «Atrás» del navegador (el botón o el gesto desde el borde del teléfono) cierra la hoja en vez de ir a la pantalla anterior,
      por la misma puerta que la ✕ (pasa por `antesDeCerrar`; mientras guarda, `bloqueado`, no la cierra). Es lo de fábrica en el
      teléfono (bajo 640 px) en TODA hoja; desde 640 px, no (ADR-0528, `useAtrasCierraLaHoja`). `false` lo apaga: solo `<ModalRuta>`,
      que ya vive en la URL y cierra con el «atrás» de la navegación. Se lee al abrir: girar el teléfono con la hoja abierta no lo cambia. */
  atrasCierra?: boolean;
  /** La cara de toda hoja es UNA (ADR-0358, ronda 12) y desde el 2026-10-31 es el vidrio «Serena» (ADR-0596, `.hoja-serena` en
      app/estilos/vidrio/hoja.css): vidrio al 70 % con su borde de luz y su sombra, 32 px de radio, la × en gota y el título serif de
      27 px; una sola hoja, también con lo que no se deshace (Felipe 2026-11-05). El desenfoque lo pone el velo, no la hoja (un `backdrop-filter` aquí recortaría la
      lista de cada combo de adentro). `hoja` y `papel` quedan como nombres que no cambian la cara: «papel» todavía pone la ✕. */
  variante?: "papel" | "hoja" | "camara" | "ticket" | "vidrio" | "pantalla";
  /* «pantalla» (la prenda de Existencias en el celular, Felipe 2026-12-23, ADR-0391): una ficha que se abre y se queda, y sobre ella suben
     las hojas de lo que se hace. Ocupa toda la pantalla sobre el Lienzo: sin asa, sin esquinas y sin bajarse con el dedo. Se sale con la
     flecha de su barra (`arriba`, que recibe el cierre, el mismo de los hijos), con «atrás» o con Escape. Como en «vidrio», el nombre y la
     frase los dibuja su contenido: el título queda para lectores de pantalla. Solo para el celular: quien la usa la pide con `useEnCelular`. */
  /* «vidrio» (Mi perfil, Felipe 2026-10-31, maqueta docs/maquetas/mi-perfil-2026-10/, «A · Cristal líquido»): la hoja es vidrio
     esmerilado que deja ver la pantalla de atrás (`.hoja-vidrio`, app/estilos/perfil-vidrio.css). Su contenido dibuja su propia
     cabecera: el título y la frase quedan para lectores de pantalla. Es el vidrio «Completo» (con su desenfoque propio, filo y brillo): el resto de las hojas es «Serena» (ADR-0596). */
  /* «camara» (Vender en el teléfono, 2026-09-25): pantalla completa, sin padding ni borde, fondo tinta; el título queda
     para lectores de pantalla y el contenido dibuja su propia barra (EscanerCamara). Hereda igual el velo, la entrada,
     la cascada de sus piezas y el foco atrapado. */
  /* «ticket» (Punto de venta apilado, 2026-09-26, spike docs/maquetas/punto-venta-spike-2026-09/, variante A): la hoja
     que sube desde abajo con el ticket (92 % del alto, también en tablet), sin padding: el ticket dibuja su cabecera y
     su pie fijo con «Cobrar». El título queda para lectores de pantalla, como en «camara». */
};

// REGLA DE MOVIMIENTO (ADR-0136): todo modal nuevo se hace con este componente y hereda, sin definir nada, el
// efecto del sistema — velo con desenfoque, hoja que sube y crece, contenido que entra en cascada, salida
// corta (detalle y números en globals.css, «REGLA DE MODALES»). NO reimplementes el overlay ni pongas otra
// animación de entrada en un modal: si una pieza necesita salirse de la cascada, `data-sin-cascada`.
//
// Cascarón único para todos los modales del sistema. Antes cada uno reimplementaba
// a mano el overlay (`fixed inset-0 ...`) y ninguno atrapaba el foco ni cerraba con
// Escape — Radix Dialog resuelve eso una sola vez; el look sigue siendo 100% CAYLA
// (Radix no trae estilo propio, solo comportamiento de accesibilidad).
export type TamanoHoja = "angosta" | "mediana" | "ancha";
export const ANCHO_HOJA: Record<TamanoHoja, string> = { angosta: "max-w-md", mediana: "max-w-xl", ancha: "max-w-3xl" };

export function Modal({ titulo, subtitulo, onClose, children, tamano = "angosta", ancho: anchoPropio, alCerrarEnfocar, bloqueado = false, antesDeCerrar, focoEnLaHoja = false, lateral, acciones, conCerrar = false, arriba, variante, mediaAltura = false, altoFijo = false, atrasCierra }: Props) {
  const ancho = anchoPropio ?? ANCHO_HOJA[tamano];
  // La cámara y el ticket dibujan su propia hoja; todas las demás tienen la misma cara (ronda 12).
  const deCara = variante !== "camara" && variante !== "ticket";
  // El vidrio tiene la forma de toda hoja, pero su cabecera la dibuja su contenido.
  const vidrio = variante === "vidrio";
  // A pantalla completa: la cara de la hoja sin nada de lo que la hace una hoja (asa, dedo, esquinas, lente).
  const pantalla = variante === "pantalla";
  const cabeceraPropia = vidrio || pantalla;
  const [cerrando, setCerrando] = useState(false);
  // La hoja se fue con el dedo (ADR-0479): ya está abajo, así que la salida de siempre no se pone encima, y el
  // desmontaje espera lo que tarda en llegar (`msSalidaPropia`) y no los 220 ms de la animación de salida.
  const [salidaPropia, setSalidaPropia] = useState(false);
  const msSalidaPropia = useRef<number | null>(null);
  const hoja = useRef<HTMLDivElement>(null);
  const velo = useRef<HTMLDivElement>(null);
  // La llave de lo de atrás (fondoDeLaHoja.ts): solo la tiene la hoja que lo alejó.
  const fondo = useRef<symbol | null>(null);
  // Recuerda, en este primer render, quién tenía el foco; al cerrar se lo devuelve (ADR-0736). `alCerrarEnfocar` sigue mandando.
  const focoDeVuelta = useFocoDeVuelta(alCerrarEnfocar);
  // En el celular la hoja va pegada abajo: con el teclado abierto se apoya sobre él (la cámara no tiene campos).
  const contenedor = useHojaSobreElTeclado<HTMLDivElement>(variante !== "camara");

  // Cierre en dos tiempos: se anima la salida y recién ahí se le avisa al padre
  // que desmonte. Sin esto, un modal que entra suave se iba de un corte seco —
  // que se siente más brusco que no haberlo animado nunca.
  //
  // El temporizador vive en un efecto y NO dentro del updater de `setCerrando`
  // (como estuvo al principio): React ejecuta los updaters dos veces en
  // desarrollo (StrictMode) para delatar efectos escondidos, y un `setTimeout`
  // ahí adentro disparaba `onClose` dos veces. Con `setModal(null)` daba
  // igual; con un cierre que navega (`router.back()` en ModalRuta) retrocedía
  // dos páginas. El efecto corre una vez por cierre y limpia su temporizador.
  //
  // `onClose` se lee de una ref y NO es dependencia del efecto (2026-09-28): casi todos los que usan <Modal> lo pasan
  // como flecha nueva en cada render (`onClose={() => setX(null)}`), y cada render reiniciaba el temporizador. Con una
  // pantalla que se redibuja más seguido que cada 220 ms (la hoja de Registrar gasto: ~100 cambios por segundo),
  // `onClose` no llegaba nunca y el modal quedaba abierto e invisible, con la salida ya animada.
  const pedirCierre = useCallback(() => setCerrando(true), []);
  const onCloseActual = useRef(onClose);
  useEffect(() => {
    onCloseActual.current = onClose;
  }, [onClose]);

  // Escape, el velo y la ✕ pasan por `antesDeCerrar` si lo hay (de una ref, como `onClose`: suele llegar como flecha nueva).
  const antesDeCerrarActual = useRef(antesDeCerrar);
  useEffect(() => {
    antesDeCerrarActual.current = antesDeCerrar;
  }, [antesDeCerrar]);
  const pedirCierreDesdeFuera = useCallback(() => {
    const decidir = antesDeCerrarActual.current;
    if (decidir) decidir(pedirCierre);
    else pedirCierre();
  }, [pedirCierre]);

  // Escape cierra la hoja solo si ningún control de adentro lo usó: con la lista de un combo abierta, el primer Escape
  // cierra la lista y lo escrito sigue ahí; el segundo cierra la hoja (useEscapeLibre.ts explica por qué Radix solo no
  // alcanza). El clic en el velo sigue por `onOpenChange`.
  // «Atrás» cierra la hoja como la ✕; mientras guarda (`bloqueado`), no hace nada y la hoja sigue. Sale de la pila apenas empieza a
  // cerrarse: su entrada se retira mientras anima la salida y el próximo «atrás» ya es de la hoja de abajo (o de la pantalla).
  const [conAtras] = useState(() => atrasCierra ?? (typeof window !== "undefined" && window.matchMedia?.(CELULAR).matches === true));
  useAtrasCierraLaHoja(
    conAtras && !cerrando,
    useCallback(() => {
      if (!bloqueado) pedirCierreDesdeFuera();
    }, [bloqueado, pedirCierreDesdeFuera])
  );

  const alEscape = useEscapeLibre(() => {
    if (!bloqueado) pedirCierreDesdeFuera();
  });

  // En el celular la hoja se baja con el dedo (ADR-0479). Soltarla para cerrar pasa por `antesDeCerrar`, como Escape,
  // el velo y la ✕: sin cambios sale desde donde quedó; con cambios vuelve a su lugar y pregunta «¿Salir sin guardar?».
  // El ticket de Vender también es una hoja que sube desde abajo (su lista corre por dentro, y el gesto lo respeta).
  const conAsa = (deCara && !pantalla) || variante === "ticket";
  const arrastre = useHojaArrastre({
    activo: conAsa,
    aMedia: mediaAltura,
    bloqueado,
    velo,
    alSoltarParaCerrar: (salir) => {
      const decidir = antesDeCerrarActual.current;
      if (decidir) decidir(salir);
      else salir();
    },
    alSalir: (ms) => {
      msSalidaPropia.current = ms;
      setSalidaPropia(true);
      setCerrando(true);
    },
    alMoverse: (progreso, ms) => moverFondo(fondo.current, progreso, ms),
  });

  // Lo de atrás se aleja mientras la hoja está abierta (la «B» de ADR-0479): solo en el celular y sin «reducir movimiento».
  // Si la hoja se desmonta sin su salida (una navegación), lo de atrás vuelve de una.
  useEffect(() => {
    if (!conAsa || !window.matchMedia?.(CELULAR).matches || prefiereQuieto()) return;
    const llave = alejarFondo(MS_ENTRADA_CELULAR);
    fondo.current = llave;
    // Una hoja que abre a media altura aleja lo de atrás solo en esa proporción (si no, saltaría al primer toque).
    if (arrastre.progresoActual() > 0) moverFondo(llave, arrastre.progresoActual(), MS_ENTRADA_CELULAR);
    return () => {
      devolverFondo(llave, 0);
      fondo.current = null;
    };
  }, [conAsa, arrastre]);
  // La hoja dobla lo de atrás (ADR-0681) SIN llevar ella un `backdrop-filter`: la volvería el contenedor de las listas de sus combos y
  // las recortaría (estilos/vidrio/hoja.css). La lente es una HERMANA: un <span> fijo, detrás, que copia la caja de la hoja con
  // posicionamiento por ancla. No sigue una transformación, así que solo vale en escritorio y con la hoja ya quieta: llega cuando
  // termina la entrada y se va apenas empieza la salida. Donde el navegador no sabe de anclas, el <span> mide cero y no pasa nada.
  const ancla = `--hoja-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const lente = useRef<HTMLSpanElement>(null);
  const [quieta, setQuieta] = useState(false);
  useEffect(() => {
    const temporizador = setTimeout(() => setQuieta(true), prefiereQuieto() ? 60 : MS_ENTRADA);
    return () => clearTimeout(temporizador);
  }, []);
  // En el celular no hay lente (la hoja se mueve: llega, se va y sigue al dedo), así que tampoco hay ancla ni hermanas: una hoja con
  // `anchor-name` obliga al navegador a recalcular posiciones y a repintar en CADA cuadro en que se mueve, aunque sus ancladas no se
  // vean (medido a 375 px: un layout y dos pintados por cuadro mientras el dedo la baja; sin el ancla, cero. ADR-0778).
  const enCelular = useEnCelular();
  const conLente = deCara && !vidrio && !pantalla && !enCelular;
  useVidrioQueDoblaEn(lente, { desenfoque: 22, solo: ESCRITORIO, asienta: true, activo: conLente && quieta && !cerrando });
  // La hoja como estado (además de la ref): el portal de Radix la monta un instante después, y quien la mide al centro la necesita al llegar.
  const [hojaMontada, setHojaMontada] = useState<HTMLDivElement | null>(null);
  const ponerHoja = useCallback(
    (el: HTMLDivElement | null) => {
      hoja.current = el;
      arrastre.enlazar(el);
      focoDeVuelta.enlazar(el);
      setHojaMontada(el);
    },
    [arrastre, focoDeVuelta]
  );
  // Dentro de `<HojasAlCentro>` (hoy, Recibir), la hoja abre al centro y desde ahí solo crece hacia abajo (HojasAlCentro.tsx).
  const arribaAlCentro = useHojaAlCentro(deCara, hojaMontada);

  useEffect(() => {
    if (!cerrando) return;
    const sinMovimiento = prefiereQuieto();
    const enCelular = variante !== "camara" && window.matchMedia?.(CELULAR).matches;
    const ms = msSalidaPropia.current ?? (enCelular ? MS_SALIDA_CELULAR : MS_SALIDA);
    // Una hoja que quedó movida (a media altura) sale desde ahí: su estilo le gana a la salida de la clase.
    if (msSalidaPropia.current === null) arrastre.salirDesdeDondeEsta(sinMovimiento ? 0 : ms);
    // Lo de atrás vuelve a su lugar mientras la hoja se va, en el mismo tiempo.
    devolverFondo(fondo.current, sinMovimiento ? 0 : ms);
    const temporizador = setTimeout(() => onCloseActual.current(), sinMovimiento ? 0 : ms);
    return () => clearTimeout(temporizador);
  }, [cerrando, variante, arrastre]);

  return (
    <Dialog.Root open onOpenChange={(abierto) => !abierto && !bloqueado && pedirCierreDesdeFuera()}>
      <Dialog.Portal>
        {/* El velo es nuestro, no el `Dialog.Overlay` de Radix: el de Radix bloqueaba el desplazamiento de atrás poniendo y quitando una
            hoja de estilos, y en Safari cada hoja quedaba ~0,1 s congelada al cerrarse (ADR-0715, `VeloDeHoja`). */}
        <VeloDeHoja
          ref={velo}
          className={`fixed inset-0 z-50 bg-sombra/35 dark:bg-sombra/60 backdrop-blur-[2px] ${cerrando ? (salidaPropia ? "" : "anim-velo-salida") : "anim-velo"}`}
        />
        {/* La posición vive en este contenedor y NO en el panel: una animación
            de entrada usa `transform`, y si la posición también fuera un
            transform (-translate-1/2), la animación lo pisaría y el modal
            saldría corrido. `pointer-events-none` acá + `auto` en el panel deja
            que el clic afuera siga llegando al velo para cerrar.
            En escritorio la hoja va ANCLADA ARRIBA (8vh), no centrada (2026-09-23, ADR-0185): centrada, cada
            cambio de alto del contenido (elegir un medio, un motivo, un responsable) movía también su borde de
            arriba y la hoja «bailaba». Anclada, el título no se mueve nunca; solo crece o se acorta el borde de
            abajo. En celular sigue siendo una hoja pegada abajo. Dentro de `<HojasAlCentro>` abre al centro con la misma regla:
            el borde de arriba se fija al abrir (`arribaAlCentro`, que pisa el 8vh). */}
        <div
          ref={contenedor}
          style={arribaAlCentro !== null ? { paddingTop: arribaAlCentro } : undefined}
          className={`pointer-events-none fixed inset-0 z-50 flex ${
            variante === "camara" || pantalla ? "" : variante === "ticket" ? "items-end justify-center" : "items-end justify-center sm:items-start sm:p-6 sm:px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))] sm:pt-[8vh]"
          }`}
        >
          {/* Lo de afuera de la hoja sigue desenfocado mientras la lente dobla lo de abajo (estilos/vidrio/dobla.css). Va ANTES de la
              lente: su regla la busca como hermana siguiente. */}
          {conLente && <span aria-hidden className="hoja-afuera" style={{ positionAnchor: ancla } as CSSProperties} />}
          {conLente && <span ref={lente} aria-hidden className="hoja-lente" style={{ positionAnchor: ancla } as CSSProperties} />}
          <Dialog.Content
            ref={ponerHoja}
            data-variante={variante ?? "normal"}
            style={conLente ? ({ anchorName: ancla } as CSSProperties) : undefined}
            className={`pointer-events-auto relative w-full outline-none ${
              variante === "camara"
                ? "flex h-dvh flex-col overflow-hidden bg-tinta-fija" // la cámara es negra en los dos temas: lo que va encima (`papel-fijo`) conserva sus tokens claros
                : pantalla
                  ? // Sin relleno arriba: su barra se pega al borde y trae el suyo, con el margen de la cámara del teléfono.
                    "hoja-serena hoja-pantalla scroll-cayla h-dvh overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] [--borde-abajo:env(safe-area-inset-bottom)]"
                : variante === "ticket"
                  ? // El panel de adentro (el `<aside>` del ticket) llena la hoja: cabecera y pie fijos, el medio scrollea.
                    `flex h-[min(92dvh,92%)] flex-col overflow-hidden rounded-t-2xl border border-sand bg-papel max-sm:pb-[env(safe-area-inset-bottom)] [&>aside]:min-h-0 [&>aside]:flex-1 ${ancho}`
                  : // `--fondo-hoja` lo lee `.pie-hoja-fijo` (globals.css) para que el pie pegado pinte el mismo fondo que la hoja.
                    // En el celular el alto se mide en `dvh` (con la barra de Safari a la vista, `vh` cortaba la hoja) y lo
                    // que corre no arrastra a la página de atrás al llegar al final (`overscroll-contain`, ADR-0479). Con
                    // `viewport-fit=cover` la hoja llega a la barrita del iPhone: suma ese margen abajo y el pie pegado
                    // (`.pie-hoja-fijo`, que lee `--borde-abajo`) lo absorbe igual que absorbe el `p-6` (ADR-0479, actividad 9).
                    `${altoFijo ? "scroll-cayla overflow-y-auto sm:flex sm:flex-col sm:overflow-clip" : "scroll-cayla overflow-y-auto"} max-h-[min(90dvh,90%)] rounded-t-2xl ${vidrio ? "hoja-vidrio" : "hoja-serena"} p-6 [--fondo-hoja:var(--color-papel)] max-sm:overscroll-contain max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-sm:[--borde-abajo:env(safe-area-inset-bottom)] sm:max-h-[calc(100dvh-8vh-1.5rem)] sm:rounded-2xl ${ancho}`
            } ${
              cerrando ? (salidaPropia ? "" : "anim-modal-sale") : "anim-modal-entra"
            } cascada-modal${lateral ? " hoja-con-lateral" : ""}`}
            onEscapeKeyDown={alEscape}
            // Radix enfoca el primer control al abrir; con `focoEnLaHoja`, la hoja misma (Radix le da tabIndex -1).
            onOpenAutoFocus={
              focoEnLaHoja
                ? (e) => {
                    e.preventDefault();
                    hoja.current?.focus({ preventScroll: true });
                  }
                : undefined
            }
            // Radix dispara esto un tick después de desmontar la hoja: el foco vuelve a quien la abrió, o a `alCerrarEnfocar`
            // (ADR-0736, `useFocoDeVuelta`). Si otra hoja se abrió en el lugar de esta (Vender: el ticket se cierra en el mismo
            // instante en que abre «Venta registrada»), el foco ya está en ella y no se le quita: devolverlo al escáner dejaba a
            // Enter sin hoja.
            onCloseAutoFocus={focoDeVuelta.alCerrar}
          >
          {(variante === "papel" || conCerrar) && (
            <button
              type="button"
              onClick={pedirCierreDesdeFuera}
              disabled={bloqueado}
              aria-label="Cerrar"
              {...(variante === "papel" ? {} : { "data-sin-cascada": true })}
              // En el celular baja a la altura del título: arriba quedaría bajo la franja del asa (`asa-hoja-fija`, los primeros 24 px).
              className={`cerrar-hoja absolute right-4 top-4 z-10 rounded-full p-1.5 text-tinta/55 transition-colors hover:bg-tinta/[0.04] hover:text-rojo ${conAsa ? "max-sm:top-6" : ""}`}
            >
              <X aria-hidden className="h-4 w-4" />
            </button>
          )}
          {/* El asa de una hoja que scrollea (no el ticket) va PRIMERA y pegada arriba (`position: sticky`, globals.css): al bajar
              por el contenido la barra se queda a la vista (Felipe 2026-11-02). Fuera de la cascada, como el botón de cerrar. */}
          {conAsa && variante !== "ticket" && <div aria-hidden data-asa-hoja data-sin-cascada className="asa-hoja asa-hoja-fija" />}
          {/* El mismo Lienzo de toda pantalla: la ficha es una pantalla, no una hoja sobre otra cosa. */}
          {pantalla && <span aria-hidden data-sin-cascada className="marco-lienzo" />}
          {typeof arriba === "function" ? arriba(pedirCierre) : arriba}
          {/* Con `acciones` (arriba a la derecha): en escritorio el título les deja su costado; en el celular baja a su propia franja bajo
              ellas, con todo el ancho (a 375 px el costado le dejaba ~150 px y el título se partía en tres o cuatro renglones). */}
          <Dialog.Title asChild>
            <h2 className={`font-display text-tinta ${deCara && !cabeceraPropia ? "text-2xl leading-tight" : "sr-only"} ${variante === "papel" || conCerrar ? "pr-8" : ""} ${deCara && acciones ? "max-sm:pt-12 sm:pr-48" : ""}`}>{titulo}</h2>
          </Dialog.Title>
          {subtitulo ? (
            <Dialog.Description asChild>
              <p className={deCara && !cabeceraPropia ? "mb-[18px] mt-1 text-sm leading-normal text-taupe" : "sr-only"}>{subtitulo}</p>
            </Dialog.Description>
          ) : (
            // Radix exige una Description por accesibilidad aunque el modal no muestre una visualmente.
            <Dialog.Description className="sr-only">{titulo}</Dialog.Description>
          )}
          {typeof children === "function" ? children(pedirCierre) : children}
          {/* Va DESPUÉS del contenido para no correr el orden de la cascada (`nth-child`), y fuera de ella (`data-sin-cascada`): se coloca
              a la izquierda con `position: absolute` (globals.css, `.hoja-con-lateral`), así que su lugar en el DOM no importa. */}
          {acciones && deCara && (
            <div data-sin-cascada className="absolute right-6 top-6 z-10 flex items-center gap-2">
              {acciones}
            </div>
          )}
          {lateral && (
            <div data-lateral data-sin-cascada>
              {lateral}
            </div>
          )}
          {/* La capa de las listas flotantes (2026-09-26): aquí cuelga `useDestinoFlotante` la lista de todo combo de esta
              hoja. Colgada como hija DIRECTA de la hoja, la cascada de arriba (`.cascada-modal > *`, globals.css) la tomaba
              por una pieza más del contenido: invisible hasta medio segundo y entrando en otro medio. Abrir un combo en
              «Registrar gasto» tardaba 1 s en verse entero; el selector de sede de la cabecera, 0,33 s. `data-sin-cascada`
              saca a la capa y lo que cuelga de ella ya no es hijo directo: la lista entra con su propio movimiento, el de
              la sede. Va al final para no correr el turno (`--k`) de ninguna pieza; vacía no ocupa lugar. */}
          {/* El asa del celular (ADR-0479): dice que la hoja se baja con el dedo. Va al final y fuera de la cascada por lo
              mismo que la capa de abajo, y se dibuja arriba de la hoja con `position: absolute` (globals.css, `.asa-hoja`).
              No es un control: la salida para el teclado y el lector sigue siendo Escape, la ✕ o «Cancelar». */}
          {conAsa && variante === "ticket" && <div aria-hidden data-asa-hoja data-sin-cascada className="asa-hoja" />}
          <div data-capa-flotante data-sin-cascada />
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Estilos de campo compartidos — el mismo patrón que ya usaba EfectivoPanel
// (el primer modal migrado al sistema v3), para que un formulario nuevo no
// tenga que reinventar la etiqueta/input/botón de cada modal.
// Desde la ronda 6 de /unificar (ADR-0358) son la etiqueta de `Campo` y la caja que se enciende (antes, versalitas al 70 % y una raya).
export const campoEtiqueta = "campo-etiqueta";
export const campoTexto = "caja-campo-input";
export const botonCancelar =
  "btn-cayla btn-secundario flex-1";
export const botonPrimario =
  "btn-cayla btn-primario flex-1";
