"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LogoutButton } from "@/components/LogoutButton";
import { Insignia } from "@/components/ui/Insignia";
import { UbicacionSwitcher } from "@/components/UbicacionSwitcher";
import { BotonActividad } from "@/components/actividad/BotonActividad";
import { veActividad } from "@/lib/actividad-reglas";
// El árbol del menú —qué fila ve cada perfil, en qué orden, con qué ícono— vive en `lib/menu.ts` como datos. Acá solo se pinta.
import { esGrupoMenu as esGrupo, hermanosDe, hojasDe, menuPara, modulosDeLasHojas, nombreCorto, permisosDe, rutaActiva, type ClaveIcono, type FilaMenu, type GrupoMenu as ItemGrupo, type ItemMenu as Item, type Permiso } from "@/lib/menu";
import type { ClaveModulo } from "@/lib/modulos";
import type { GuiaEnIndice } from "@/lib/guias/tipos";
import { TRAZOS_MENU } from "@/lib/menu-iconos";
import { MotorGuias } from "@/components/guias/MotorGuias";
import { BotonDemo } from "@/components/guias/BotonDemo";
import { BotonAsistente } from "@/components/asistente/Asistente";
import { pantallasDelAsistente } from "@/lib/asistente/pantallas";
import { IconoAparato } from "@/components/ui/IconoAparato";
import { AvatarPersona } from "@/components/ui/AvatarPersona";
import { useVidrioQueDobla } from "@/components/ui/useVidrioQueDobla";
import { BuscadorGlobal, abrirBuscadorGlobal } from "@/components/BuscadorGlobal";
import dynamic from "next/dynamic";
import { INICIO_DE_LA_PALABRA, LogoCayla } from "@/components/ui/LogoCayla";
import { guardarLateralPlegado } from "@/lib/lateral-cookie";
import { hrefConSedeYMes } from "@/lib/finanzas-telar-reglas";
import { entrarAlInstante, registrarPantallas } from "@/lib/navegacion-al-instante";
import { useDestinoEnCamino } from "@/components/useNavegacionAlInstante";
import { EsqueletoPantalla } from "@/components/Esqueleto";
import { useConsultaMedia } from "@/lib/useConsultaMedia";
import { useLateralConElDedo } from "@/components/useLateralConElDedo";
import { useMenuHolgado } from "@/components/useMenuHolgado";

// Lo que solo se usa al abrirlo se descarga aparte (ADR-0623): Mi perfil al acercarse a su botón, «Demo» al abrirla y el acompañante del
// asistente cuando la sede lo tiene encendido. Antes viajaban con cada pantalla.
const cargarPerfil = () => import("@/components/PerfilModal");
const PerfilModal = dynamic(() => cargarPerfil().then((m) => m.PerfilModal), { ssr: false });
// «Apariencia» (Felipe 2026-11-17): la hoja de los ajustes del aparato, solo cuando se abre.
const HojaApariencia = dynamic(() => import("@/components/HojaApariencia").then((m) => m.HojaApariencia), { ssr: false });
const ElegirDemoModal = dynamic(() => import("@/components/guias/ElegirDemoModal").then((m) => m.ElegirDemoModal), { ssr: false });
const Acompanante = dynamic(() => import("@/components/asistente/Acompanante").then((m) => m.Acompanante), { ssr: false });

// Navegación v3 (aprobada 2026-07-18, investigada de QuickBooks + POS retail):
// escritorio = lateral con "+ Nuevo" global; celular = 4 pestañas + botón + central.
// "Inventario" es el mundo único del stock físico (catálogo, recibir, almacén).
//
// v3.2 (2026-09-09, ADR-0014): el lateral era el último rincón de la app que
// seguía en la gramática de julio — bloque `bg-sand` plano para marcar dónde
// estás, sin nada del "hilo vivo" que desde ADR-0011 rige todos los campos.
// Ahora el marcador es UN solo riel rojo que se DESLIZA de una fila a otra:
// la misma pieza del `Segmentado` (que ya se desliza en horizontal) puesta de
// canto. Estructura, ancho y respiro cambiaron; ninguna ruta lo hizo.
//
// v3.3 (2026-09-15, ADR-0057): Punto de Venta/Caja/Cambios/Devoluciones/
// Facturación se agrupan bajo una cabecera colapsable "Venta" (arranca
// abierta). El riel sigue sin medir el DOM: camina sobre las filas
// REALMENTE visibles (cabecera + hijas si está abierto), no sobre el array
// de datos — ver `GrupoLateral`. Rutas sin cambios.
//
// v3.5 (2026-09-18, rediseño de Traslados): los ítems pueden llevar un
// `contador` — hoy solo «Traslados», con cuántos esperan a quien mira. Se
// pinta también en la cabecera «Inventario» cuando el grupo está cerrado
// (arranca cerrado salvo que estés dentro: sin eso el número no se vería casi
// nunca) y sobre la pestaña «Inventario» del celular, que no tiene lateral.
// La insignia cabe dentro de los 48 px de la fila: no mueve el riel.
//
// v3.4 (2026-09-16, pedido de Felipe): "Catálogo" agrupa Productos/
// Categorías/Colores — hasta hoy Categorías y Colores no vivían en el
// lateral, solo como pestañas de `ProductosNav.tsx` dentro de `/productos`
// (ahora redundante, se retira de las 4 pantallas que la usaban). Con dos
// grupos colapsables el estado por nombre de "Venta" (`ventaAbierto`/
// `ventaTocado`) no alcanzaba sin duplicar variables por cada grupo nuevo:
// `ItemVenta` pasa a `ItemGrupo` (con `id`) y el estado a un mapa por id
// (`gruposAbiertos`/`gruposTocados`). Comportamiento idéntico al de Venta,
// ahora servido para cualquier cantidad de grupos.

// v3.6 (2026-09-19, spike `docs/maquetas/menu-lateral-spike-2026-09/`): el lateral se
// pliega a una columna de íconos (17rem → 4.75rem). Botón en la cabecera o tecla `[`;
// la preferencia vive en una cookie que lee el layout (`lib/lateral-cookie.ts`). Plegado,
// cada grupo abre un cajón flotante con sus hijas (`CajonGrupo`), los ítems sueltos muestran
// su nombre al pasar el mouse y la insignia de «por atender» se posa sobre el ícono. Las hijas
// de un grupo expandido se despliegan por `grid-template-rows` (`.lateral-hijos`, globals.css)
// en vez de montarse con `anim-revelar`. El ancho lo comparten aside, cabecera, <main> y las
// barras fijas por UN token: plegar solo cambia `--spacing-lateral` en `[data-lateral]`.
// Solo el lateral se anima (su ancho, `--t-cambio`); la cabecera, el <main> y las barras fijas saltan a su lugar en el
// primer cuadro (2026-10-10). Animar el margen del <main> obligaba al navegador a recalcular la pantalla entera
// ~19 veces: en el Punto de venta (todo el ancho, grilla por `@container`) eran ~70 ms con 64 prendas contra ~21 ms
// sin animarlo, y la grilla cambiaba de 3 a 4 columnas a mitad del movimiento. Ese era el tirón al plegar.
//
// v5 (2026-10-31, ADR-0596, maqueta `docs/maquetas/marco-vidrio-2026-10/`): el marco con vidrio. Detrás de todo, la aurora; el
// lateral es un riel de vidrio y la fila activa ya no lleva el riel rojo de 2 px: lleva LA GOTA, una sola placa en relieve con su
// marca roja que viaja a la fila que tocas (midiendo la fila, `ponerGota`: con filas de alto distinto por nivel y la bandeja,
// un cálculo por índice ya no alcanza). Los submódulos viven en una bandeja hundida y se despliegan en cascada; plegado mide
// 84 px, con el ícono al centro y su nombre corto debajo (`nombreCorto`, lib/menu.ts); el botón de plegar flota sobre el borde
// del riel, a la altura del logo; la cabecera son dos islas de vidrio. El aspecto vive en `app/estilos/vidrio/marco.css`.
//
// v3.7 (2026-09-25, pedido de Felipe): se retira el "+ Nuevo" global —el botón del lateral de
// escritorio y el "+" central del celular— entero: el menú (`MenuNuevo`), el botón y las 6 acciones
// que ofrecía (venta, factura de proveedor, recibir, mover, cambio, devolución). Esas pantallas se
// siguen alcanzando por el lateral o el árbol de rutas; lo que se pierde es el atajo de un clic desde
// cualquier pantalla. La barra del celular pasa de 5 columnas a 4 (`COLUMNAS_MOVIL`, lib/menu.ts).
// Detalle y trade-off: ADR-0204.
//
// v4 (2026-09-25, pedido de Felipe — «el menú inferior ni siquiera deja ver todos los módulos»): en celular se retira la
// barra de pestañas y su hoja «Más» (ADR-0205): mostraba 4 módulos y el resto quedaba a dos toques, en otra
// forma de menú que la del escritorio. Ahora el celular usa EL MISMO lateral, como cajón que entra desde la izquierda con el botón ☰ junto al logo
// de la cabecera. Una sola navegación para los dos tamaños: un módulo nuevo en `lib/menu.ts` aparece en ambos sin tocar
// nada más. En el cajón el lateral va siempre expandido (la preferencia «plegado» es solo de escritorio), se cierra al
// tocar un destino, el velo, la ✕ o Escape, y bloquea el scroll de la página mientras está abierto.
// De ADR-0205 queda la lupa de la cabecera (atajo a /buscar); el avatar sale, porque el perfil vive al pie del cajón.
//
// V2 (Fase UI 1, 2026-09-11): `ubicaciones.nombre` ya es legible por sí solo
// ("Tienda Lima") — a diferencia de V1, donde el código dejó de servir tras
// la unificación con Dynamic y hacía falta `sedeEtiqueta` aparte. Por eso acá
// no hay campo "código": no existe en `retail.ubicaciones` (V2) y no hace
// falta traducir nada.
type Persona = {
  nombre: string;
  /** `public.personas.id`, para su foto de Dynamic en el pie del lateral. `null` en una terminal o sin dato: iniciales. */
  personaId?: string | null;
  rol: "lider" | "integrante";
  ubicacionId: string;
  ubicacionEtiqueta: string;
  /** Producción (2026-09-15): decide si se ve el módulo del Taller — solo cuando
   *  la ubicación activa es un Taller, sea quien sea la persona. Lo miran el
   *  AppShell y las páginas de Producción; el permiso real lo da la base. */
  ubicacionTipo: "tienda" | "almacen" | "taller";
  puedeCambiarUbicacion: boolean;
  /** ADR-0275: si puede elegir CAYLA Global en el selector, y si la está mirando ahora (entonces `ubicacionEtiqueta` dice
   *  «CAYLA Global» y `modulos` trae solo los de esa vista). Opcionales: ausentes, todo sigue como antes. */
  puedeVerGlobal?: boolean;
  vista?: "sede" | "global";
  /** Si esta sesión es la de una TERMINAL, un aparato SIN persona (ADR-0162). Opcional: quien arma el AppShell sin persona
   *  real (las rutas de prueba) no tiene que saber de terminales; ausente = una persona. Con terminal, el pie del lateral
   *  muestra el aparato (no una persona) y no abre «Mi perfil». */
  terminal?: boolean;
  /** Lo que su ROL deja ver y hacer (ADR-0161 B2, `fn_mis_modulos()`), ya resuelto en el servidor. Opcional por la misma
   *  razón que `terminal`: sin esto, el menú sale con la regla fija de antes (`permisosDe`). */
  permisos?: readonly Permiso[];
  modulos?: readonly ClaveModulo[];
};

const SIN_GUIAS: readonly GuiaEnIndice[] = [];

type Props = {
  persona: Persona;
  /** Solo se usa si `persona.puedeCambiarUbicacion` — un integrante nunca ve
   *  el selector, así que no hace falta traerle la lista completa. */
  ubicaciones: { id: string; nombre: string }[];
  /** Traslados que esperan una acción de quien mira y pedidos de otras sedes que esperan a esta («Te piden», ADR-0328
   *  act. 17): `getNumeroDelMenuTraslados`. `null` = no se pudo calcular: el menú sale igual, sin número. */
  trasladosPorAtender?: number | null;
  /** Pedidos web que esperan confirmación en la tienda activa (`getPedidosWebPorConfirmar`, ADR-0408 act. 8). `null` = sin número. */
  pedidosWebPorConfirmar?: number | null;
  /** «Pregúntale a CAYLA» encendido en la sede que mira (ADR-0536, act. 8; `getAsistenteEncendido`). Ausente = apagado. */
  asistenteEncendido?: boolean;
  /** Estado inicial del lateral, leído de la cookie en el servidor (sin parpadeo al cargar). */
  lateralPlegado?: boolean;
  /** El índice de las guías interactivas, sin sus pasos (`indiceDeGuias`, ADR-0674 act. h): el texto de todas baja recién al correr una demo. */
  guias?: readonly GuiaEnIndice[];
  children: React.ReactNode;
};

// El mismo corte de Tailwind (`sm` = 640 px): por debajo, el lateral es un cajón. En el servidor cuenta como escritorio
// (el cajón arranca cerrado y fuera de pantalla igual, así que no hay parpadeo; solo `inert` llega recién al hidratar).
const MQ_CELULAR = "(max-width: 639.98px)";

// Íconos de línea (brandbook: "íconos rellenos ×, solo línea") — trazo 1.5
function Icono({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className ?? "h-5 w-5"}>
      <path d={d} />
    </svg>
  );
}
// Los trazos de los íconos del MENÚ viven en `lib/menu-iconos.ts` (`TRAZOS_MENU`): los comparten el lateral, Roles y accesos y
// los accesos rápidos del Inicio, para que una pantalla se dibuje igual en los tres. Acá solo se suman los que no son nodos del
// árbol: los cuatro de la cabecera («chevron», «menu», «cerrar» y «buscar») y el de «Apariencia», al pie del menú.
const IC: Record<ClaveIcono | "chevron" | "menu" | "cerrar" | "buscar" | "apariencia", string> = {
  ...TRAZOS_MENU,
  chevron: "M9 6l6 6-6 6",
  menu: "M4 7h16M4 12h16M4 17h16",
  cerrar: "M6 6l12 12M18 6L6 18",
  // Lupa: en el celular abre el buscador de pantallas (BuscadorGlobal).
  buscar: "M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15zM21 21l-4.8-4.8",
  // «Apariencia», al pie del menú: el sol y la luna de lucide («sun-moon»), en un solo trazo.
  apariencia:
    "M12 2v2M14.837 16.385a6 6 0 1 1-7.223-7.222c.624-.147.97.66.715 1.248a4 4 0 0 0 5.26 5.259c.589-.255 1.396.09 1.248.715M16 12a4 4 0 0 0-4-4M19 5l-1.256 1.256M20 12h2",
};

/* ------------------------------------------------------------------
   El tamaño del ícono de una fila, por nivel: 20 en un módulo, 16 en un submódulo y en el de un subgrupo. La maqueta del
   marco (ADR-0596) dibuja 18 en el segundo nivel; aquí va 16 porque los íconos del marco usan la escala de `lib/iconos.ts`
   (12 · 14 · 16 · 20, ronda 16 de /unificar). El alto de la fila lo pone `marco.css` (`data-prof`).
   ------------------------------------------------------------------ */
const ICONO_POR_PROFUNDIDAD = ["h-5 w-5", "h-4 w-4", "h-4 w-4"] as const;

// `Item` (una pantalla) e `ItemGrupo` (una cabecera colapsable que no navega) llegan de `lib/menu.ts`. `id` identifica el
// grupo en los mapas de estado de abajo (gruposAbiertos/gruposTocados) — con un solo grupo alcanzaba una variable por
// nombre; con varios hace falta una clave. `icono` es una clave: el trazo sale de `IC[clave]`.

/* ------------------------------------------------------------------
   Una sección del lateral. Marca su fila activa con `data-fila-activa`;
   la gota que la señala es una sola para todo el menú y la ubica el
   AppShell midiendo esa fila (`ponerGota`).

   v3.6 (2026-09-19): el lateral se pliega a una columna de íconos
   (`compacto`). Ahí los grupos no se abren en línea — sus hijas viven en
   el cajón flotante (`CajonGrupo`) — así que a efectos del riel cuentan
   como cerrados: la cabecera representa a la ruta activa, igual que ya
   hacía con el grupo cerrado.
   ------------------------------------------------------------------ */
type FilaLateral =
  | { tipo: "item"; item: Item }
  | { tipo: "grupo"; item: ItemGrupo };

/** Todos los ids de grupo (de cualquier profundidad, D-84) que contienen la ruta activa, de afuera hacia adentro: los
 *  usa `AppShell` para abrir un SUBGRUPO (p.ej. Abastecimiento dentro de Producción) solo cuando aterriza adentro —
 *  si no, quien llega directo a `/produccion/proveedores` vería Producción abierto pero Abastecimiento cerrado, con
 *  la fila activa escondida detrás de una cabecera. */
/**
 * La sede y el mes de Finanzas viajan también por el menú (Felipe 2026-10-24: sin las pestañas del telar, el lateral es el camino
 * entre submódulos). Al tocar otra pantalla de Finanzas DESDE Finanzas, se va con `?sede=` y `?mes=` tal como están; se leen al
 * hacer clic (no con `useSearchParams`, que obligaría a envolver todo el lateral en un `Suspense`). Un clic con ⌘, Ctrl o Mayús
 * (otra pestaña) va a la dirección de siempre.
 */
function useConSedeYMes() {
  const router = useRouter();
  return (href: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const destino = hrefConSedeYMes(href, window.location.pathname, new URLSearchParams(window.location.search));
    // ADR-0628: el clic entra al módulo EN ESTE INSTANTE (fila activa y esqueleto con su nombre, sin esperar al servidor) y navega el
    // marco, que así sabe cuándo terminó (act. 2026-11-10). Si es la misma pantalla, sigue como siempre.
    if (entrarAlInstante(destino, e)) return;
    if (destino === href) return;
    e.preventDefault();
    router.push(destino);
  };
}

function cadenaAbiertaDesde(filas: readonly FilaMenu[], activo: (href: string) => boolean): string[] {
  for (const f of filas) {
    if (!esGrupo(f)) continue;
    if (hojasDe(f).some((h) => activo(h.href))) return [f.id, ...cadenaAbiertaDesde(f.hijos, activo)];
  }
  return [];
}

function GrupoLateral({
  titulo,
  items,
  pathname,
  activo,
  gruposAbiertos,
  compacto,
  cajonDe,
  onToggleGrupo,
  onAbrirCajon,
  onEntrarFila,
  onSalirFila,
  grupoTocado,
  kInicial = 0,
}: {
  titulo: string | null;
  items: FilaMenu[];
  pathname: string;
  activo: (href: string) => boolean;
  gruposAbiertos: Record<string, boolean>;
  /** Lateral plegado a íconos: sin etiquetas, sin hijas en línea. */
  compacto: boolean;
  /** Id del grupo cuyo cajón está abierto (solo tiene sentido si `compacto`). */
  cajonDe: string | null;
  onToggleGrupo: (id: string) => void;
  onAbrirCajon: (id: string, el: HTMLElement, enfocar: boolean) => void;
  /** Mouse/foco sobre una fila: el AppShell decide si muestra la etiqueta o abre el cajón. */
  onEntrarFila: (el: HTMLElement, texto: string, grupoId?: string) => void;
  onSalirFila: () => void;
  /** El último grupo que la persona abrió o cerró con un toque: solo su ícono «asiente» (al cargar, ninguno se mueve). */
  grupoTocado: string | null;
  /** Lugar de la primera fila en la cascada del cajón del celular (las de arriba son el logo y «Nuevo»). */
  kInicial?: number;
}) {
  // Un grupo cuenta como abierto solo si el lateral está expandido Y su estado dice abierto.
  const estaAbierto = (id: string) => !compacto && (gruposAbiertos[id] ?? false);
  const conSedeYMes = useConSedeYMes();

  // Aplana cabecera + hijas (solo si está abierta) en las filas que de
  // verdad se van a ver — el riel lee ESTE índice, nunca el del array
  // original, así que nunca se desalinea aunque un grupo cambie cuántas
  // filas ocupa al abrirse o cerrarse. Recursivo (D-84): una hija abierta puede ser, a su vez, un SUBGRUPO
  // (Abastecimiento dentro de Producción) — se sigue bajando mientras cada nivel esté abierto, sin un caso
  // especial para «un grupo dentro de otro»: es la misma regla, otra vez.
  const filas: FilaLateral[] = [];
  const agregarFilas = (nodos: readonly FilaMenu[]) => {
    nodos.forEach((it) => {
      if (esGrupo(it)) {
        filas.push({ tipo: "grupo", item: it });
        if (estaAbierto(it.id)) agregarFilas(it.hijos);
      } else {
        filas.push({ tipo: "item", item: it });
      }
    });
  };
  agregarFilas(items);

  // Con el grupo cerrado, la cabecera hace de sustituto de sus hijas: si una
  // de ellas es la ruta activa, el riel se queda en la cabecera (la única
  // fila que representa a esa ruta mientras está colapsada).
  //
  // Coincidencia EXACTA primero. Un padre y su hija pueden compartir prefijo
  // de ruta sin ser el mismo destino — "Productos" (`/productos`) y
  // "Colores" (`/productos/colores`) son hermanos, no un padre conteniendo a
  // su hija, pero `activo()` (prefijo, pensado para "esta ruta cuelga de
  // esta otra") los confunde: en `/productos/colores` marcaba "Productos"
  // como activo por venir primero en el array, nunca a "Colores" (mismo
  // hueco latente ya existía entre "Punto de Venta" y "Facturación",
  // `/vender` vs `/vender/facturacion` — se corrige acá para los dos).
  // Si ninguna fila calza exacto (`/productos/nuevo`, que no es ninguna de
  // las tres pestañas), recién ahí se cae a la coincidencia por prefijo.
  // Y entre varios prefijos que calzan, gana el MÁS LARGO (2026-09-16, al
  // agrupar Inventario): en `/inventario/traslados/<id>` calzan "Existencias"
  // (`/inventario`) y "Traslados" (`/inventario/traslados`) — la segunda es
  // la que de verdad contiene la ruta, aunque venga después en el array.
  // Una cabecera colapsada compite con el largo de la hija que le calza.
  const filaExacta = filas.findIndex((f) => f.tipo === "item" && f.item.href === pathname);
  let indiceActivo = filaExacta;
  if (indiceActivo < 0) {
    let mejorLargo = -1;
    filas.forEach((f, i) => {
      // `hojasDe` baja hasta las pantallas de verdad sin importar la profundidad: una cabecera cerrada compite con
      // el largo de la hoja que le calza, esté esa hoja directo debajo o dentro de un subgrupo (D-84).
      const largo =
        f.tipo === "item"
          ? activo(f.item.href)
            ? f.item.href.length
            : -1
          : !estaAbierto(f.item.id)
            ? Math.max(-1, ...hojasDe(f.item).filter((h) => activo(h.href)).map((h) => h.href.length))
            : -1;
      if (largo > mejorLargo) {
        mejorLargo = largo;
        indiceActivo = i;
      }
    });
  }
  // La fila activa se identifica por clave (no por su posición en el JSX): las hijas siempre están
  // montadas —cerradas miden 0 de alto— para poder animar su despliegue, así que el índice de
  // `filas` (solo lo visible) y el orden del árbol ya no coinciden.
  const filaActiva = indiceActivo >= 0 ? filas[indiceActivo] : null;
  const claveActiva = filaActiva ? (filaActiva.tipo === "grupo" ? `g:${filaActiva.item.id}` : `i:${filaActiva.item.href}`) : null;

  // Clases de una fila (cabecera o ítem). `overflow-hidden` + `nowrap`: al plegar, el ancho recorta la etiqueta en vez de
  // partirla en dos líneas a mitad de la animación. `profundidad`: 0 es de primer nivel, 1 es hija de un grupo, 2 es hija de
  // un SUBGRUPO (D-84, p.ej. Abastecimiento). El alto, el relleno y el corrimiento de la fila elegida los pone `marco.css`
  // por `data-prof` y `data-fila-activa` (ADR-0596); el fondo de la elegida es la gota, que vive aparte.
  const claseFila = (esActivo: boolean) =>
    `marco-fila group flex items-center gap-3 overflow-hidden whitespace-nowrap ${
      esActivo ? "font-semibold text-tinta" : "text-tinta/80 hover:bg-tinta/6 hover:text-tinta"
    }`;
  const datosFila = (esActivo: boolean, profundidad: 0 | 1 | 2) => ({ "data-prof": profundidad, "data-fila-activa": esActivo ? "" : undefined });
  const claseIcono = (esActivo: boolean, profundidad: 0 | 1 | 2, seCorre: boolean) =>
    `marco-icono shrink-0 transition-[translate,color] duration-(--t-cambio) ease-cayla ${ICONO_POR_PROFUNDIDAD[profundidad]} ${
      esActivo ? "text-tinta" : `text-tinta/60 group-hover:text-tinta ${seCorre ? "group-hover:translate-x-0.5" : ""}`
    }`;
  // Plegado, la etiqueta se esconde a la vista pero sigue siendo el nombre del enlace para el lector (marco.css); bajo el ícono
  // va el nombre corto, que el lector no repite.
  const claseEtiqueta = "marco-etiqueta min-w-0 flex-1 truncate text-left";

  // Pinta UNA hija — una pantalla (Link) o, a su vez, un SUBGRUPO (D-84: botón que despliega SUS propias hijas, un
  // nivel más indentado) — a la profundidad 1 (hija de un grupo de primer nivel) o 2 (hija de un subgrupo). Es la
  // MISMA función a cualquier profundidad: un subgrupo no es un caso especial del lateral, es un grupo que se pinta
  // un nivel más adentro. Un subgrupo NUNCA se pinta plegado (`compacto`): sus filas viven dentro de `.lateral-hijos`
  // del grupo que lo contiene, que mide 0 y queda `inert` cuando el lateral está plegado — por eso su botón no
  // necesita la rama de `onAbrirCajon` que sí necesita un grupo de primer nivel.
  const filaHija = (h: FilaMenu, idx: number, profundidad: 1 | 2) => {
    if (!esGrupo(h)) {
      const hijoActivo = claveActiva === `i:${h.href}`;
      return (
        <div key={h.href} className="lateral-hijo" style={{ "--i": idx } as React.CSSProperties}>
          <Link href={h.href} onClick={conSedeYMes(h.href)} aria-current={hijoActivo ? "page" : undefined} {...datosFila(hijoActivo, profundidad)} className={claseFila(hijoActivo)}>
            <Icono d={IC[h.icono]} className={claseIcono(hijoActivo, profundidad, true)} />
            <span className={claseEtiqueta}>{h.etiqueta}</span>
            <Insignia n={h.contador ?? 0} etiqueta="por atender" />
          </Link>
        </div>
      );
    }
    const abierto = estaAbierto(h.id);
    const esActivoSub = claveActiva === `g:${h.id}`;
    const contieneActivoSub = hojasDe(h).some((x) => activo(x.href));
    const sumaSub = hojasDe(h).reduce((acc, x) => acc + (x.contador ?? 0), 0);
    return (
      <div key={h.id} className="lateral-hijo" style={{ "--i": idx } as React.CSSProperties}>
        <button
          type="button"
          onClick={() => onToggleGrupo(h.id)}
          {...datosFila(esActivoSub, profundidad)}
          data-asiente={abierto && grupoTocado === h.id ? "" : undefined}
          className={`w-full text-left ${claseFila(esActivoSub)}`}
          aria-expanded={abierto}
        >
          <Icono d={IC[h.icono]} className={claseIcono(esActivoSub || contieneActivoSub, profundidad, false)} />
          <span className={claseEtiqueta}>{h.etiqueta}</span>
          {!abierto && <Insignia n={sumaSub} etiqueta="por atender" />}
          <Icono
            d={IC.chevron}
            className={`marco-chevron h-3.5 w-3.5 shrink-0 text-tinta/50 transition-transform duration-(--t-cambio) ease-cayla ${abierto ? "rotate-90" : ""}`}
          />
        </button>
        <div className="lateral-hijos" data-abierto={abierto} inert={!abierto}>
          <div>{h.hijos.map((h2, idx2) => filaHija(h2, idx2, 2))}</div>
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Con un solo grupo el título sobra: sería una etiqueta para TODO el
          menú, que es justo el ruido que se estaba sacando. Una Encargada ve
          las tres filas sin encabezado; el Líder ve los dos nombres. */}
      {titulo && <p className="label-cayla px-4 pb-3 text-xs text-tinta/65">{titulo}</p>}
      {/* Sin `gap`: las hijas de un grupo cerrado miden 0 pero seguirían pagando su separación. */}
      <div className="relative flex flex-col">
        {items.map((it, n) => {
          // Cada fila de primer nivel es una pieza de la cascada del cajón (celular); las hijas de un grupo ya tienen la suya.
          const margen = { "--k": kInicial + n } as React.CSSProperties;

          if (!esGrupo(it)) {
            const esActivo = claveActiva === `i:${it.href}`;
            return (
              <div key={it.href} data-pieza-cajon style={margen}>
                <Link
                  href={it.href}
                  onClick={conSedeYMes(it.href)}
                  aria-current={esActivo ? "page" : undefined}
                  {...datosFila(esActivo, 0)}
                  className={claseFila(esActivo)}
                  onMouseEnter={(e) => onEntrarFila(e.currentTarget, it.etiqueta)}
                  onFocus={(e) => onEntrarFila(e.currentTarget, it.etiqueta)}
                  onMouseLeave={onSalirFila}
                  onBlur={onSalirFila}
                >
                  <Icono d={IC[it.icono]} className={claseIcono(esActivo, 0, true)} />
                  <span className={claseEtiqueta}>{it.etiqueta}</span>
                  <span aria-hidden className="marco-corto">{nombreCorto(it)}</span>
                  <InsigniaFila n={it.contador ?? 0} compacto={compacto} />
                </Link>
              </div>
            );
          }

          const abierto = estaAbierto(it.id);
          const esActivo = claveActiva === `g:${it.id}`;
          // `hojasDe` baja hasta las pantallas de verdad: si una hija es un subgrupo (D-84), cuenta lo de ADENTRO,
          // no el subgrupo como si fuera una sola pantalla.
          const contieneActivo = hojasDe(it).some((h) => activo(h.href));
          const suma = hojasDe(it).reduce((acc, h) => acc + (h.contador ?? 0), 0);
          return (
            <div key={it.id} data-pieza-cajon style={margen}>
              <button
                type="button"
                data-grupo-id={it.id}
                onClick={(e) => (compacto ? onAbrirCajon(it.id, e.currentTarget, true) : onToggleGrupo(it.id))}
                onMouseEnter={(e) => onEntrarFila(e.currentTarget, it.etiqueta, it.id)}
                onMouseLeave={onSalirFila}
                // Plegado el botón abre un menú (el cajón); expandido, despliega sus hijas en línea.
                aria-haspopup={compacto ? "menu" : undefined}
                aria-expanded={compacto ? cajonDe === it.id : abierto}
                {...datosFila(esActivo, 0)}
                data-asiente={abierto && grupoTocado === it.id ? "" : undefined}
                className={`w-full text-left ${claseFila(esActivo)}`}
              >
                <Icono d={IC[it.icono]} className={claseIcono(esActivo || contieneActivo, 0, false)} />
                <span className={claseEtiqueta}>{it.etiqueta}</span>
                <span aria-hidden className="marco-corto">{nombreCorto(it)}</span>
                {/* Cerrado (o plegado), el grupo no muestra a sus hijas: el número sube a la cabecera para que se vea igual. */}
                {!abierto && <InsigniaFila n={suma} compacto={compacto} />}
                <Icono
                  d={IC.chevron}
                  className={`marco-chevron h-3.5 w-3.5 shrink-0 text-tinta/50 transition-transform duration-(--t-cambio) ease-cayla ${abierto ? "rotate-90" : ""}`}
                />
              </button>
              {/* Las hijas se despliegan por `grid-template-rows: 0fr → 1fr`: se abren sin medir alturas
                  (una medición tardía es un salto). `inert` cerrado: invisibles Y fuera del tabulador. Cada hija
                  se pinta con `filaHija` — una pantalla o, si es un subgrupo (D-84), su propio botón desplegable.
                  `data-bandeja`: solo las de un módulo de primer nivel viven en la bandeja hundida (marco.css). */}
              <div className="lateral-hijos" data-bandeja data-abierto={abierto} inert={!abierto}>
                <div>{it.hijos.map((h, idx) => filaHija(h, idx, 1))}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// El número «por atender» de una fila del lateral: en línea al final de la fila; plegado, no hay
// sitio para una columna, así que se posa sobre la esquina del ícono (con un anillo del color del
// fondo para que no se funda con el trazo). Plegado el ícono va al centro del cuadrado: la insignia, a su derecha.
function InsigniaFila({ n, compacto }: { n: number; compacto: boolean }) {
  if (compacto) {
    return <Insignia n={n} etiqueta="por atender" tamano="compacta" className="absolute left-[calc(50%+3px)] top-[4px] ring-2 ring-crema" />;
  }
  return <Insignia n={n} etiqueta="por atender" />;
}

/* ------------------------------------------------------------------
   CajonGrupo — las hijas de un grupo cuando el lateral está plegado.

   Con el lateral en 4.75rem no hay dónde desplegar «Inventario» en
   línea, así que la cabecera abre este cajón a su derecha. Es un MENÚ,
   no un diálogo — no atrapa el foco; Tab y Escape lo cierran y
   devuelven el foco a la cabecera que lo abrió. Teclado tipo menu
   button: flechas, Inicio/Fin, Espacio.

   Se abre de dos maneras: clic/Enter (el foco entra a la primera hija)
   o pasando el mouse 120 ms (el foco NO se mueve: es mirar, no elegir).
   ------------------------------------------------------------------ */
function CajonGrupo({
  grupo,
  top,
  left,
  activo,
  enfocar,
  onCerrar,
  onEntrar,
  onSalir,
}: {
  grupo: ItemGrupo;
  top: number;
  left: number;
  activo: (href: string) => boolean;
  enfocar: boolean;
  onCerrar: (devolverFoco: boolean) => void;
  onEntrar: () => void;
  onSalir: () => void;
}) {
  const filas = useRef<(HTMLAnchorElement | null)[]>([]);
  // El cajón flota sobre la pantalla: dobla lo de atrás en su canto y conserva su relleno (lleva nombres que se leen). ADR-0681.
  const dobla = useVidrioQueDobla<HTMLDivElement>({ desenfoque: 24, asienta: true });
  // Solo las PANTALLAS, a cualquier profundidad (D-84: un subgrupo como Abastecimiento se aplana acá en vez de abrir
  // un segundo cajón en cascada — el cajón ya es la vista rápida y plegada, no vale la pena otro nivel de flotante
  // para un menú de cuatro filas). El teclado (flechas, Inicio/Fin) navega entre PANTALLAS, nunca entre etiquetas.
  const hojas = hojasDe(grupo);

  useEffect(() => {
    if (enfocar) filas.current[0]?.focus();
  }, [enfocar]);

  // La hija activa es la de coincidencia más larga (misma regla que el riel: `/inventario` y
  // `/inventario/traslados` calzan las dos en un traslado, gana la que de verdad lo contiene).
  const mejor = hojas.reduce<Item | null>((m, h) => (activo(h.href) && (!m || h.href.length > m.href.length) ? h : m), null);

  function irA(i: number) {
    const n = (i + hojas.length) % hojas.length;
    filas.current[n]?.focus();
  }
  function alTeclado(e: React.KeyboardEvent) {
    const i = filas.current.findIndex((f) => f === document.activeElement);
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        irA(i + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        irA(i - 1);
        break;
      case "Home":
        e.preventDefault();
        irA(0);
        break;
      case "End":
        e.preventDefault();
        irA(hojas.length - 1);
        break;
      case "Escape":
      case "Tab":
        e.preventDefault();
        onCerrar(true);
        break;
      case " ":
        // Enter ya navega solo (es un <a>); Espacio no activa un enlace.
        e.preventDefault();
        filas.current[i]?.click();
        break;
    }
  }

  // Pinta las filas del cajón: una pantalla (Link, con el índice que le toca en `hojas`) o, si es un subgrupo, su
  // etiqueta de sección seguida de SUS pantallas — `cursor` (por referencia, fuera de la función) reparte el índice
  // de `hojas` en el mismo orden en que `hojasDe` las juntó, sin importar cuántas etiquetas haya antes.
  let cursor = 0;
  const pintarFilas = (fs: readonly FilaMenu[]): React.ReactNode =>
    fs.map((h) => {
      if (esGrupo(h)) {
        return (
          <div key={h.id} className="mt-1.5">
            <p aria-hidden className="label-cayla px-3 pb-1 pt-1.5 text-xs text-tinta/50">{h.etiqueta}</p>
            {pintarFilas(h.hijos)}
          </div>
        );
      }
      const idx = cursor++; // se fija ACÁ, no en `refFila`: ese callback corre después de terminar todo el render.
      return (
        <FilaCajon
          key={h.href}
          h={h}
          i={idx}
          esActivo={mejor?.href === h.href}
          onCerrar={onCerrar}
          refFila={(el) => {
            filas.current[idx] = el;
          }}
        />
      );
    });

  return (
    <div
      ref={dobla}
      role="menu"
      aria-label={grupo.etiqueta}
      onKeyDown={alTeclado}
      onMouseEnter={onEntrar}
      onMouseLeave={onSalir}
      style={{ top, left }}
      className="anim-flota marco-cajon-grupo fixed z-[60] w-[15rem] p-2"
    >
      <p aria-hidden className="label-cayla px-3 pb-1.5 pt-2 text-xs text-tinta/65">{grupo.etiqueta}</p>
      {pintarFilas(grupo.hijos)}
    </div>
  );
}

/** Una fila del cajón (una pantalla). Aparte para que `pintarFilas` (recursiva, D-84) no repita el marcado cada vez
 *  que encuentra una hoja dentro o fuera de un subgrupo. */
function FilaCajon({ h, i, esActivo, onCerrar, refFila }: { h: Item; i: number; esActivo: boolean; onCerrar: (devolverFoco: boolean) => void; refFila: (el: HTMLAnchorElement | null) => void }) {
  const conSedeYMes = useConSedeYMes();
  return (
    <Link
      href={h.href}
      role="menuitem"
      tabIndex={-1}
      aria-current={esActivo ? "page" : undefined}
      ref={refFila}
      onClick={(e) => {
        conSedeYMes(h.href)(e);
        onCerrar(false);
      }}
      // Escalonado de 30 ms por fila, el mismo del desplegable de campos.tsx.
      style={{ animationDelay: `${i * 30}ms` }}
      // La pantalla en la que estás es la gota con su marca roja, como en el riel (marco.css, ADR-0596).
      className={`anim-revelar marco-cajon-fila group relative flex h-11 items-center gap-3 px-3 text-sm outline-none transition-colors focus-visible:bg-tinta/6 focus-visible:text-tinta ${
        esActivo ? "font-semibold text-tinta" : "text-tinta/80 hover:bg-tinta/6 hover:text-tinta"
      }`}
    >
      <Icono d={IC[h.icono]} className={`h-5 w-5 shrink-0 transition-colors ${esActivo ? "text-tinta" : "text-tinta/60 group-hover:text-tinta"}`} />
      <span className="flex-1">{h.etiqueta}</span>
      <Insignia n={h.contador ?? 0} etiqueta="por atender" />
    </Link>
  );
}

// EL ANCHO DE UNA PANTALLA (regla — ADR-0462, Felipe 2026-10-20: «toda pantalla nueva ocupe todo el espacio de la pantalla»).
// Toda pantalla usa el ancho completo del <main>. Hasta ese día era al revés: el tope de 64 rem (`max-w-5xl`) era el de fábrica y cada
// módulo que lo necesitaba entraba a una lista (Vender 2026-09-12, Compras, Inventario, Caja, Cambios y Devoluciones, Producción,
// Colaboradores, Gestión, Clientes…: «los módulos no ocupan todo el espacio», una y otra vez). Ahora la lista es la de las rutas que
// TODAVÍA llevan el tope porque nacieron antes de la regla y no se han revisado a lo ancho: es deuda, solo baja, y una ruta nueva no
// puede entrar (lo vigila `lib/ancho-completo.test.ts`). Al revisar una de estas a 1440 y 1920 px, se saca de la lista. Un párrafo largo
// o un formulario corto se topan por su cuenta (`max-w-prose`, `max-w-2xl`…), no con la pantalla entera.
// El Inicio («/», exacto) también lleva el tope: es de todas las cuentas y no fue pensado a lo ancho; el de almacén, el Observatorio y la
// pantalla de Aventurero lo piden con `data-ancho-completo`.
const CON_TOPE_DE_ANCHO = ["/actividad", "/buscar", "/comercial", "/global", "/pedidos-no-atendidos", "/sin-acceso"];

/** ¿Esta ruta lleva todavía el tope de 64 rem? El Inicio exacto y lo que cuelga de `CON_TOPE_DE_ANCHO`; todo lo demás, ancho completo. */
function conTopeDeAncho(pathname: string): boolean {
  return pathname === "/" || CON_TOPE_DE_ANCHO.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}

export function AppShell({ persona, ubicaciones, trasladosPorAtender, pedidosWebPorConfirmar, asistenteEncendido = false, lateralPlegado = false, guias = SIN_GUIAS, children }: Props) {
  const pathname = usePathname();
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  // «Demo» de Mi perfil (ADR-0389): el selector de guías interactivas.
  const [demoAbierto, setDemoAbierto] = useState(false);
  // «Apariencia» (Felipe 2026-11-17): modo oscuro, animaciones y modo liviano, juntos en una hoja que se abre al pie del menú.
  const [aparienciaAbierta, setAparienciaAbierta] = useState(false);
  const filaApariencia = useRef<HTMLButtonElement>(null);
  // "Más" (celular, ADR-0205): la misma hoja para cualquier perfil, sin estado propio más allá de abierto/cerrado.
  const esLider = persona.rol === "lider";
  const esAparato = !!persona.terminal;

  // ---- Lateral plegado (v3.6) ----
  const [plegado, setPlegado] = useState(lateralPlegado);
  // ---- Cajón del celular (v4) ----
  const esCelular = useConsultaMedia(MQ_CELULAR);
  const [movilAbierto, setMovilAbierto] = useState(false);
  const botonMenuMovil = useRef<HTMLButtonElement | null>(null);
  // Pasar a escritorio con el cajón abierto (girar una tablet) lo cierra: ahí el lateral ya está siempre a la vista.
  if (movilAbierto && !esCelular) setMovilAbierto(false);
  // Lo que se pinta plegado: en el cajón del celular el lateral va SIEMPRE expandido, sea cual sea la preferencia.
  const compacto = plegado && !esCelular;
  const cerrarMovil = useCallback((devolverFoco = true) => {
    setMovilAbierto(false);
    if (devolverFoco) botonMenuMovil.current?.focus();
  }, []);
  // Una hoja que se abre desde el cajón del celular («Mi perfil», «Apariencia») lo cierra primero: la hoja es de vidrio y el
  // menú se veía a través de ella, mezclado con sus campos. Se abre en el cuadro siguiente para que el cajón suelte lo de atrás
  // y la hoja pueda alejarlo (fondoDeLaHoja: una sola dueña a la vez). Al cerrarla, el foco vuelve al botón del menú.
  const abrirHojaDesdeElCajon = (abrir: () => void) => {
    if (!movilAbierto) return abrir();
    cerrarMovil(false);
    requestAnimationFrame(abrir);
  };
  const asideRef = useRef<HTMLElement | null>(null);
  const veloRef = useRef<HTMLDivElement | null>(null);
  // La cabecera dobla lo que pasa por debajo (ADR-0681): una barra a ras, por su borde de abajo, con el relleno claro de una pieza de control.
  const doblaCabecera = useVidrioQueDobla<HTMLDivElement>({ lados: "abajo", relleno: "claro" });
  // En el celular el cajón se cierra también deslizándolo hacia la izquierda (ADR-0479, actividad 11).
  useLateralConElDedo(asideRef, veloRef, movilAbierto, cerrarMovil);
  // Etiqueta flotante de una fila plegada y cajón de un grupo: uno a la vez, ambos siempre pegados
  // al borde derecho del lateral.
  const [etiqueta, setEtiqueta] = useState<{ texto: string; top: number; left: number } | null>(null);
  const [cajon, setCajon] = useState<{ grupoId: string; top: number; left: number; enfocar: boolean } | null>(null);
  // El último grupo que se abrió o cerró con un toque (su ícono «asiente» una vez; ADR-0596).
  const [grupoTocado, setGrupoTocado] = useState<string | null>(null);
  const relojCajon = useRef(0); // espera de 120 ms antes de abrir por mouse
  const relojCierre = useRef(0); // cierre con 260 ms de gracia: cruzar del lateral al cajón no lo cierra

  const borde = () => (asideRef.current?.getBoundingClientRect().right ?? 76) + 8;
  const cerrarCajon = (devolverFoco = false) => {
    window.clearTimeout(relojCajon.current);
    window.clearTimeout(relojCierre.current);
    if (cajon && devolverFoco) document.querySelector<HTMLElement>(`[data-grupo-id="${cajon.grupoId}"]`)?.focus();
    setCajon(null);
  };
  // Los dos gestos del cierre con gracia, para que el lateral y el cajón los compartan.
  const mantenerCajon = () => window.clearTimeout(relojCierre.current);
  const programarCierre = () => {
    window.clearTimeout(relojCajon.current);
    // Limpiar el cierre anterior ANTES de programar otro: al salir de una fila y del lateral a la vez
    // se llama dos veces, y como el id del primero se pisaba en el ref, `mantenerCajon` (al entrar al
    // cajón) solo cancelaba el segundo — el primero cerraba el cajón 260 ms después, con el mouse encima.
    window.clearTimeout(relojCierre.current);
    relojCierre.current = window.setTimeout(() => cerrarCajon(), 260);
  };

  const alternarLateral = () => {
    const siguiente = !plegado;
    setPlegado(siguiente);
    cerrarCajon();
    setEtiqueta(null);
    guardarLateralPlegado(siguiente);
  };

  // Atajo `[`: como en tantas apps con lateral. No se dispara escribiendo en un campo, con un
  // modificador, ni con un diálogo abierto.
  useEffect(() => {
    const alTeclado = (e: KeyboardEvent) => {
      if (e.key !== "[" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='dialog']")) return;
      if (perfilAbierto || aparienciaAbierta) return;
      e.preventDefault();
      alternarLateral();
    };
    document.addEventListener("keydown", alTeclado);
    return () => document.removeEventListener("keydown", alTeclado);
  });

  // Cajón abierto: Escape lo cierra, la página de atrás no se desplaza y el foco entra al cajón.
  useEffect(() => {
    if (!movilAbierto) return;
    const alTeclado = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrarMovil();
    };
    document.addEventListener("keydown", alTeclado);
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    asideRef.current?.querySelector<HTMLElement>("a, button")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", alTeclado);
      document.body.style.overflow = antes;
    };
  }, [movilAbierto, cerrarMovil]);

  // Pasar el mouse por una fila plegada: los ítems sueltos muestran su nombre; un grupo abre su
  // cajón tras 120 ms (intención, no roce). Expandido no hay nada que mostrar: la fila ya dice todo.
  const entrarFila = (el: HTMLElement, texto: string, grupoId?: string) => {
    if (!compacto) return;
    mantenerCajon();
    if (grupoId) {
      setEtiqueta(null);
      window.clearTimeout(relojCajon.current);
      relojCajon.current = window.setTimeout(() => abrirCajon(grupoId, el, false), 120);
    } else {
      const r = el.getBoundingClientRect();
      setEtiqueta({ texto, top: r.top + r.height / 2, left: borde() + 2 });
    }
  };
  const salirFila = () => {
    setEtiqueta(null);
    programarCierre();
  };
  const abrirCajon = (grupoId: string, el: HTMLElement, enfocar: boolean) => {
    mantenerCajon();
    const g = grupos.flatMap((x) => x.items).find((f): f is ItemGrupo => esGrupo(f) && f.id === grupoId);
    if (!g) return;
    const r = el.getBoundingClientRect();
    // Alto estimado (cabecera + filas de 44 px + aire, contando también la etiqueta de cada subgrupo que el cajón
    // aplana, D-84, como si fuera una fila más): alcanza para que nunca se salga por abajo — sobra, no falta.
    const filasDelCajon = g.hijos.reduce((acc, h): number => acc + (esGrupo(h) ? 1 + hojasDe(h).length : 1), 0);
    const alto = 16 + 34 + filasDelCajon * 44;
    setEtiqueta(null);
    setCajon({ grupoId, top: Math.max(64, Math.min(r.top - 8, window.innerHeight - alto - 12)), left: borde(), enfocar });
  };

  // ADR-0628: mientras el módulo al que se entró todavía no llega, el menú ya lo marca como activo (el clic se ve en el mismo instante).
  const enCamino = useDestinoEnCamino();
  const rutaVista = enCamino?.pathname ?? pathname;
  const activo = (href: string) => rutaActiva(rutaVista, href);

  // El menú de esta persona: filas del lateral (y del cajón del celular) y qué grupo contiene cada ruta. Todo sale de `lib/menu.ts`.
  const menu = menuPara({
    permisos: persona.permisos ?? permisosDe(persona.rol),
    ubicacionTipo: persona.ubicacionTipo,
    terminal: !!persona.terminal,
    modulos: persona.modulos ?? null,
    contadores: { trasladosPorAtender, pedidosWebPorConfirmar },
  });
  // Buscador global (cabecera): toda pantalla que ESTE perfil ve, sin importar en qué grupo vive —
  // mismo filtro por rol que ya resolvió `menuPara`, no uno nuevo.
  const pantallasBuscables = menu.riel.flatMap(hojasDe);
  const modulosBuscables = modulosDeLasHojas(menu.riel);
  // Los nombres del menú, para que el clic en una fila lleve el nombre de su módulo al esqueleto (ADR-0628).
  useEffect(() => registrarPantallas(pantallasBuscables), [pantallasBuscables]);

  // Grupos colapsables: arrancan CERRADOS por defecto (pedido de Felipe,
  // 2026-09-16 — con "Catálogo" sumado a "Venta" se veía todo desplegado a
  // la vez; antes, con un solo grupo, arrancar abierto no se notaba tanto).
  // La única excepción es el grupo que CONTIENE la ruta en la que se
  // aterriza: cargar directo `/vender` o `/productos/colores` (recarga, link
  // externo, no un clic dentro de la app) tiene que abrir ESE grupo solo —
  // si no, la fila activa quedaría escondida detrás de un grupo cerrado. Qué
  // grupo contiene cada ruta lo decide el árbol (`menu.grupoDe`), no una lista
  // repetida a mano acá.
  const grupoActivo = menu.grupoDe(pathname);
  // Si la ruta activa vive dentro de un SUBGRUPO (D-84, ADR-0155: p.ej. Abastecimiento dentro de Producción), lo abre
  // también, además del grupo de primer nivel — `cadenaAbiertaDesde` mira solo lo que ESTE perfil ya ve (`menu.riel`):
  // si `grupoActivo` está oculto para él, no hay fila de la que colgar un subgrupo.
  const filaDelGrupoActivo = grupoActivo ? menu.riel.find((f) => f.id === grupoActivo) : undefined;
  const gruposAAbrir = grupoActivo
    ? [grupoActivo, ...(filaDelGrupoActivo && esGrupo(filaDelGrupoActivo) ? cadenaAbiertaDesde(filaDelGrupoActivo.hijos, activo) : [])]
    : [];

  const [gruposAbiertos, setGruposAbiertos] = useState<Record<string, boolean>>(() => Object.fromEntries(gruposAAbrir.map((id) => [id, true])));

  // Cambiar de sección DESPUÉS de montado (un favorito, sin recargar la página) tampoco debe dejar la ruta nueva
  // escondida — y de paso cierra el grupo anterior (reemplaza el mapa entero, no lo combina): moverse de "Venta" a
  // "Catálogo" no debe dejar los dos abiertos, o se vuelve a la queja original de "todo expandido".
  // Ajuste de estado durante el render, no en un efecto (mismo patrón que ya
  // exige el linter del repo — BITÁCORA 2026-09-14, búfer de animación del
  // ticket): comparar contra el valor del render anterior evita re-disparar
  // esto en cada render y evita animar la apertura inicial (ya cubierta arriba).
  const [grupoActivoAnterior, setGrupoActivoAnterior] = useState(grupoActivo);
  if (grupoActivo !== grupoActivoAnterior) {
    setGrupoActivoAnterior(grupoActivo);
    if (grupoActivo) {
      setGruposAbiertos(Object.fromEntries(gruposAAbrir.map((id) => [id, true])));
    }
  }

  // Sin rótulos de sección a propósito: el riel del lateral se mueve por filas de alto fijo (`PASO_FILA`) y una fila de
  // otra altura lo desalinearía. Un solo bloque de filas, en el orden que dice el árbol.
  const grupos = [{ titulo: null, items: menu.riel }].filter((g) => g.items.length > 0);

  const grupoDelCajon = cajon
    ? (grupos.flatMap((x) => x.items).find((f): f is ItemGrupo => esGrupo(f) && f.id === cajon.grupoId) ?? null)
    : null;

  // ---- La gota de la fila activa (ADR-0596) ----
  // Una sola placa para todo el menú, ubicada midiendo la fila que lleva `data-fila-activa` (la marca `GrupoLateral`). Medir es
  // lo único que aguanta filas de alto distinto por nivel, la bandeja que crece y el plegado; para que no salte al cargar se
  // mide antes de pintar (`useLayoutEffect`) y sin transición. Al navegar, VIAJA a la fila nueva (marco.css); cuando
  // un grupo se abre o se cierra, o el menú se pliega, ACOMPAÑA a su fila cuadro a cuadro mientras las cajas cambian de alto,
  // sin transición, para no quedarse atrás. Si la fila activa no se ve (nada calza, o vive en un grupo cerrado del cajón), se apaga.
  const navRef = useRef<HTMLElement | null>(null);
  const gotaRef = useRef<HTMLSpanElement | null>(null);
  const relojGota = useRef(0);
  const rutaDeLaGota = useRef<string | null>(null);
  const ponerGota = useCallback((animar: boolean) => {
    const nav = navRef.current;
    const gota = gotaRef.current;
    if (!nav || !gota) return;
    const fila = nav.querySelector<HTMLElement>("[data-fila-activa]");
    if (!fila || fila.offsetHeight < 1) {
      gota.removeAttribute("data-lista");
      return;
    }
    // Por `offset*` y no por `getBoundingClientRect`: se mide dónde queda la fila, sin los desplazamientos de paso (la cascada del
    // cajón del celular la trae 14 px desde la izquierda; una medición a mitad de camino dejaba la gota corrida).
    let top = 0;
    let left = 0;
    for (let el: HTMLElement | null = fila; el && el !== nav; el = el.offsetParent as HTMLElement | null) {
      top += el.offsetTop;
      left += el.offsetLeft;
    }
    // Recién encendida aparece en su lugar: viajar desde la esquina sería un adorno.
    gota.toggleAttribute("data-quieta", !animar || !gota.hasAttribute("data-lista"));
    gota.style.top = `${top}px`;
    gota.style.left = `${left}px`;
    gota.style.width = `${fila.offsetWidth}px`;
    gota.style.height = `${fila.offsetHeight}px`;
    // En el cajón del celular la gota entra en la cascada junto con su fila, no antes (marco.css).
    gota.style.setProperty("--k", fila.closest<HTMLElement>("[data-pieza-cajon]")?.style.getPropertyValue("--k") || "0");
    gota.setAttribute("data-lista", "");
  }, []);
  // Las filas de primer nivel se reparten el alto del menú y se acomodan cuadro a cuadro cuando una bandeja se abre (useMenuHolgado);
  // la gota se vuelve a medir sobre ellas.
  const reubicarGota = useCallback(() => ponerGota(false), [ponerGota]);
  useMenuHolgado(navRef, reubicarGota, `${compacto}-${esCelular}-${grupos.length}`);
  const formaDelMenu = useRef<unknown[] | null>(null);
  // La gota sigue a la ruta que se VE (ADR-0628): con el clic ya va a la fila del módulo al que se entra, sin esperar al servidor.
  useLayoutEffect(() => {
    const navego = rutaDeLaGota.current !== null && rutaDeLaGota.current !== rutaVista;
    rutaDeLaGota.current = rutaVista;
    cancelAnimationFrame(relojGota.current);
    // Si solo cambió la pantalla y el menú conserva su forma, una medición basta: la transición de marco.css lleva la gota a la fila
    // nueva (ADR-0623). Medirla cuadro a cuadro durante medio segundo forzaba ~30 recálculos justo mientras la pantalla nueva se armaba.
    const forma = [gruposAbiertos, compacto, esCelular];
    const mismaForma = formaDelMenu.current?.every((v, i) => v === forma[i]) ?? false;
    formaDelMenu.current = forma;
    if (navego && mismaForma) {
      ponerGota(true);
      return;
    }
    // 520 ms: lo que tarda en abrirse una caja (460) con algo de aire, y de sobra para el plegado (300).
    const fin = performance.now() + 520;
    const paso = () => {
      ponerGota(navego);
      if (performance.now() < fin) relojGota.current = requestAnimationFrame(paso);
      else gotaRef.current?.removeAttribute("data-quieta");
    };
    paso();
    return () => cancelAnimationFrame(relojGota.current);
  }, [rutaVista, gruposAbiertos, compacto, esCelular, ponerGota]);
  useEffect(() => {
    const alCambiar = () => ponerGota(false);
    // Y al terminar de crecer una caja o de plegarse el riel, una vez más: si el navegador no pintó cuadros mientras tanto
    // (pestaña de fondo), el seguimiento por tiempo de arriba pudo terminar antes que la caja.
    const alTerminar = (e: TransitionEvent) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      if ((t.classList.contains("lateral-hijos") && e.propertyName === "grid-template-rows") || (t === asideRef.current && e.propertyName === "width")) ponerGota(false);
    };
    const aside = asideRef.current;
    window.addEventListener("resize", alCambiar);
    aside?.addEventListener("transitionend", alTerminar);
    return () => {
      window.removeEventListener("resize", alCambiar);
      aside?.removeEventListener("transitionend", alTerminar);
    };
  }, [ponerGota]);


  return (
    // `data-lateral` cambia UN token (`--spacing-lateral`, globals.css): el aside, la cabecera, el <main> y las
    // barras fijas de abajo lo leen, así que plegar no obliga a tocar ninguno de los cuatro.
    // Sin fondo propio: el crema es el del <body> y, encima, el Lienzo (que vive DETRÁS del contenido, marco.css).
    <div className="min-h-screen" data-lateral={plegado ? "plegado" : undefined}>
      {/* El fondo (ADR-0706, «Lienzo»): un solo degradado de arriba abajo, quieto y sin formas. Solo CSS. */}
      <div aria-hidden className="marco-lienzo" />
      {/* Velo del cajón (celular): tocarlo cierra. Siempre montado para que también se APAGUE al cerrar (`.velo-cajon`,
          globals.css); cerrado no recibe toques. Su tinte y su desenfoque son del vidrio (`vidrio/marco.css`, «A · Hoja con
          profundidad»). */}
      <div
        ref={veloRef}
        aria-hidden
        data-abierto={movilAbierto}
        onClick={() => cerrarMovil()}
        className={`velo-cajon fixed inset-0 z-40 sm:hidden ${movilAbierto ? "" : "pointer-events-none"}`}
      />

      {/* ==================== Lateral (escritorio) / cajón (celular) ==================== */}
      <aside
        id="lateral"
        ref={asideRef}
        onMouseLeave={() => programarCierre()}
        onMouseEnter={() => mantenerCajon()}
        // Tocar cualquier destino (una fila, el logo) cierra el cajón del celular; en escritorio no hay nada que cerrar.
        onClick={(e) => {
          if (movilAbierto && e.target instanceof Element && e.target.closest("a")) cerrarMovil(false);
        }}
        aria-label="Menú principal"
        // Cerrado en celular queda fuera de pantalla y fuera del tabulador.
        inert={esCelular && !movilAbierto}
        data-cajon={movilAbierto ? "abierto" : undefined}
        // Plegado con nombre (marco.css): solo en escritorio; en el cajón del celular el menú va siempre abierto.
        data-compacto={compacto ? "" : undefined}
        className={`cajon-lateral marco-riel fixed inset-y-0 left-0 z-50 flex w-[18rem] max-w-[85vw] flex-col overflow-hidden pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] sm:z-40 sm:pl-[env(safe-area-inset-left)] sm:transition-[width] sm:duration-(--t-cambio) sm:ease-cayla sm:w-lateral sm:max-w-none sm:pb-0 ${movilAbierto ? "max-sm:shadow-xl" : ""}`}
      >
        {/* Plegado el isotipo queda centrado en la columna (84 px). El botón de plegar flota sobre el borde (fuera del <aside>):
            no le quita lugar al logo ni abierto ni plegado. */}
        {/* En el cajón del celular la ✕ comparte fila con el logo. `data-pieza-cajon` + `--k`: el orden de la cascada
            al abrir el cajón (globals.css) — logo, cada fila del menú, la firma y la persona. */}
        <div className="flex items-start" data-pieza-cajon style={{ "--k": 0 } as React.CSSProperties}>
        {/* El logo oficial, el mismo dibujo que la tienda (ADR-0446): la palabra CAYLA es el trazo del logo, no una letra. */}
        <Link href="/" onClick={(e) => entrarAlInstante("/", e)} aria-label="CAYLA Retail, ir al inicio" className={`group flex min-w-0 flex-1 flex-col items-start overflow-hidden whitespace-nowrap pb-6 pt-7 transition-[padding] duration-(--t-cambio) ease-cayla ${compacto ? "pl-[18px]" : "pl-7"}`}>
          {/* Plegado la palabra se desvanece y el lienzo sigue ancho: el colibrí mide 47 px de los 32 de alto (862 × 582), así que
              18 px de margen lo dejan al centro de los 84. */}
          <LogoCayla sinPalabra={compacto} className="h-8 origin-left transition-transform duration-(--t-momento) ease-cayla group-hover:scale-105" />
          {/* Dice de qué sistema es (Dynamic es otro) — nunca reemplaza a "CAYLA", solo se agrega debajo, alineado con la palabra. */}
          <span
            aria-hidden
            className={`label-cayla -mt-0.5 text-xs text-taupe-profundo transition-opacity duration-(--t-cambio) ${compacto ? "hidden" : ""}`}
            style={{ letterSpacing: "0.2em", marginLeft: `${INICIO_DE_LA_PALABRA * 2}rem` }}
          >
            Retail
          </span>
        </Link>
        <button
          type="button"
          onClick={() => cerrarMovil()}
          aria-label="Cerrar menú"
          className="area-dedo mr-3 mt-6 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-tinta/65 transition-colors vd-pasa-gota hover:text-rojo sm:hidden"
        >
          <Icono d={IC.cerrar} className="h-5 w-5" />
        </button>
        </div>

        <nav ref={navRef} className="scroll-cayla relative flex-1 space-y-7 overflow-y-auto px-3">
          {/* La gota de la fila activa: una sola, la ubica `ponerGota`. */}
          <span ref={gotaRef} aria-hidden className="marco-gota" />
          {grupos.map((g) => (
            <GrupoLateral
              key={g.titulo}
              titulo={grupos.length > 1 ? g.titulo : null}
              items={g.items}
              pathname={rutaVista}
              activo={activo}
              gruposAbiertos={gruposAbiertos}
              compacto={compacto}
              cajonDe={cajon?.grupoId ?? null}
              grupoTocado={grupoTocado}
              onToggleGrupo={(id) => {
                setGrupoTocado(id);
                setGruposAbiertos((g) => {
                  const abre = !g[id];
                  const cerrados = abre ? Object.fromEntries(hermanosDe(id, menu.riel).map((h) => [h, false])) : {};
                  return { ...g, ...cerrados, [id]: abre };
                });
              }}
              onAbrirCajon={abrirCajon}
              onEntrarFila={entrarFila}
              onSalirFila={salirFila}
              kInicial={1}
            />
          ))}
        </nav>

        {/* «Apariencia» (Felipe 2026-11-17, `docs/milimetro/apariencia.md`): modo oscuro, animaciones y modo liviano, juntos en una hoja.
            Es una fila más del menú, con su misma cara, pero no lleva a una pantalla ni es un módulo (ADR-0306): son ajustes del APARATO,
            los ve toda cuenta (también una terminal, que no tiene «Mi perfil») y sacarlos de la barra de arriba la deja para trabajar.
            Abre una hoja: en el celular cierra antes el cajón, como «Mi perfil». */}
        <div data-pieza-cajon style={{ "--k": 1 + menu.riel.length } as React.CSSProperties} className="px-3 pt-2 [[data-compacto]_&]:px-2.5">
          <button
            ref={filaApariencia}
            type="button"
            onClick={() => abrirHojaDesdeElCajon(() => setAparienciaAbierta(true))}
            onMouseEnter={(e) => entrarFila(e.currentTarget, "Apariencia")}
            onMouseLeave={salirFila}
            onFocus={(e) => entrarFila(e.currentTarget, "Apariencia")}
            onBlur={salirFila}
            aria-haspopup="dialog"
            aria-expanded={aparienciaAbierta}
            data-prof={0}
            className="marco-fila group flex w-full items-center gap-3 overflow-hidden whitespace-nowrap text-tinta/80 hover:bg-tinta/6 hover:text-tinta"
          >
            <Icono d={IC.apariencia} className="marco-icono h-5 w-5 shrink-0 text-tinta/60 transition-colors group-hover:text-tinta" />
            <span className="marco-etiqueta min-w-0 flex-1 truncate text-left">Apariencia</span>
            <span aria-hidden className="marco-corto">Apariencia</span>
          </button>
        </div>

        {/* Abajo, la persona: una placa de vidrio con su foto, su nombre y su rol en la sede, y «Salir» como una gota redonda (Felipe
            2026-10-31: sin la firma de la marca, que ocupaba lugar sin decir nada; el aire de abajo ahora lo usan los módulos,
            useMenuHolgado). Plegado queda la foto sola, centrada. */}
        <div data-pieza-cajon style={{ "--k": 2 + menu.riel.length } as React.CSSProperties} className="marco-yo">
          {esAparato ? (
            // Una terminal (ADR-0162) no es una persona: donde iría el avatar va el APARATO, y no hay «Mi perfil» que abrir
            // (no tiene ficha de RRHH en Dynamic). No es botón: nada que hacer al tocarlo. Plegado, el nombre sale al pasar
            // el mouse igual que en las filas del menú.
            <div className="marco-yo-quien" onMouseEnter={(e) => entrarFila(e.currentTarget, persona.nombre)} onMouseLeave={salirFila}>
              <span aria-hidden className="marco-yo-lente">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tinta text-crema">
                  <IconoAparato />
                </span>
              </span>
              <span className="marco-yo-texto">
                <span className="marco-yo-nombre">{persona.nombre}</span>
                <span className="marco-yo-rol">Aparato · {persona.ubicacionEtiqueta}</span>
              </span>
            </div>
          ) : (
            // Botón, no <div>: abre "Mi perfil". Salir queda AFUERA de este botón, como hermano — un clic ahí nunca dispara el perfil.
            <button
              type="button"
              onClick={() => abrirHojaDesdeElCajon(() => setPerfilAbierto(true))}
              onMouseEnter={(e) => {
                void cargarPerfil();
                entrarFila(e.currentTarget, "Mi perfil");
              }}
              onMouseLeave={salirFila}
              onFocus={(e) => {
                void cargarPerfil();
                entrarFila(e.currentTarget, "Mi perfil");
              }}
              onBlur={salirFila}
              aria-label={compacto ? "Mi perfil" : undefined}
              title={compacto ? undefined : "Mi perfil"}
              className="marco-yo-quien group text-left"
            >
              <span className="marco-yo-lente">
                <AvatarPersona personaId={persona.personaId} nombre={persona.nombre} />
              </span>
              <span className="marco-yo-texto">
                <span className="marco-yo-nombre">{persona.nombre}</span>
                <span className="marco-yo-rol">
                  {esLider ? "Líder" : "Colaborador"} · {persona.ubicacionEtiqueta}
                </span>
              </span>
            </button>
          )}
          {/* Plegado «Salir» no cabe: se esconde y sale del tabulador (`inert`); el perfil sigue a un clic y ahí también se sale. */}
          <span className="marco-yo-salida" inert={compacto}>
            <LogoutButton nombre={persona.nombre} terminal={!!persona.terminal} forma="icono" />
          </span>
        </div>
      </aside>

      {perfilAbierto && !esAparato && (
        <PerfilModal
          onClose={() => setPerfilAbierto(false)}
          veAdministracion={esLider || !!persona.modulos?.some((m) => m === "colaboradores" || m === "roles")}
          veConfiguracion={!!persona.modulos?.some((m) => m === "configuracion")}
          onDemo={() => {
            setPerfilAbierto(false);
            setDemoAbierto(true);
          }}
        />
      )}
      {aparienciaAbierta && <HojaApariencia onClose={() => setAparienciaAbierta(false)} alCerrarEnfocar={esCelular ? botonMenuMovil : filaApariencia} />}
      {demoAbierto && <ElegirDemoModal filas={menu.riel} guias={guias} onClose={() => setDemoAbierto(false)} />}

      {/* Etiqueta de una fila plegada. Fuera del <aside> a propósito: el aside recorta (`overflow-hidden`)
          y una etiqueta que se corta a mitad de palabra es peor que ninguna. */}
      {compacto && etiqueta && !cajon && (
        <div
          role="tooltip"
          style={{ top: etiqueta.top, left: etiqueta.left }}
          className="anim-revelar pointer-events-none fixed z-[60] -translate-y-1/2 whitespace-nowrap rounded-lg bg-tinta px-3 py-1.5 text-xs font-medium text-crema"
        >
          {etiqueta.texto}
        </div>
      )}
      {compacto && cajon && grupoDelCajon && (
        <CajonGrupo
          key={grupoDelCajon.id}
          grupo={grupoDelCajon}
          top={cajon.top}
          left={cajon.left}
          activo={activo}
          enfocar={cajon.enfocar}
          onCerrar={(devolverFoco) => cerrarCajon(devolverFoco)}
          onEntrar={() => mantenerCajon()}
          onSalir={() => programarCierre()}
        />
      )}

      {/* ==================== Botón de plegar (escritorio) ==================== */}
      {/* Una gota redonda sobre el borde derecho del riel, a la altura del logo (ADR-0596): viaja con el borde al plegar y da
          vuelta su flecha. Fuera del <aside> a propósito: el aside recorta lo que sobresale. Bajo 640 px no se ve (marco.css):
          ahí el menú es un cajón con su ✕. */}
      <button
        type="button"
        onClick={alternarLateral}
        aria-label={plegado ? "Expandir menú lateral" : "Contraer menú lateral"}
        aria-expanded={!plegado}
        aria-controls="lateral"
        title={`${plegado ? "Expandir" : "Contraer"} el menú  ( [ )`}
        className="marco-plegar"
      >
        {/* La flecha apunta hacia donde irá el borde: a la izquierda abierto, a la derecha plegado. */}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 6l-6 6 6 6" />
        </svg>
      </button>

      {/* ==================== Cabecera ==================== */}
      {/* «C · Dos islas» (ADR-0596): ya no es una banda. A la izquierda, una cápsula de vidrio con el buscador (en el celular, el
          menú y el colibrí); a la derecha, otra con las acciones y la sede; entre ellas se ve el contenido. La cabecera es un
          contenedor: el buscador se encoge con ella hasta quedar en una lupa, y nunca se sale de su isla (marco.css). */}
      {/* `data-fondo-hoja`: con una hoja abierta en el celular, la cabecera y el contenido se alejan juntos (ADR-0479,
          components/ui/fondoDeLaHoja.ts). */}
      <header data-cabecera-app data-fondo-hoja="borde" className="marco-cabecera">
        <div ref={doblaCabecera} className="marco-cabecera-fila">
          <div className="marco-isla marco-isla-izq">
            {/* Celular: abre el cajón con el menú completo (v4), a la izquierda del colibrí. */}
            <button
              type="button"
              ref={botonMenuMovil}
              onClick={() => setMovilAbierto(true)}
              aria-label="Abrir menú"
              aria-expanded={movilAbierto}
              aria-controls="lateral"
              className="area-dedo grid h-9 w-9 place-items-center rounded-full text-tinta transition-colors hover:bg-tinta/6 sm:hidden"
            >
              <Icono d={IC.menu} className="h-5 w-5" />
            </button>
            {/* Solo escritorio: en celular la lupa de siempre (en la otra isla) sigue yendo a `/buscar`, el buscador de prendas —
                este es otro buscador, otro trabajo. */}
            <BuscadorGlobal
              pantallas={pantallasBuscables}
              modulos={modulosBuscables}
              ubicacionId={persona.ubicacionId}
              ubicacionEtiqueta={persona.ubicacionEtiqueta}
              mostrarEquipo={persona.ubicacionTipo === "tienda" && !esAparato}
            />
            <Link href="/" onClick={(e) => entrarAlInstante("/", e)} aria-label="CAYLA, ir al inicio" className="marco-colibri area-dedo mr-1.5 flex items-center justify-center gap-2 sm:hidden">
              <LogoCayla soloColibri className="marco-logo-corto h-[26px]" />
              {/* En Vender, el logo entero (ADR-0773): lo enciende vender-celular.css. */}
              <LogoCayla className="marco-logo-entero h-[30px]" />
            </Link>
          </div>
          {/* Selector de ubicación del líder: cambia toda la app de perspectiva. Un integrante ve solo la etiqueta, sin poder
              tocarla. El avatar que ADR-0205 puso acá salió con el cajón (v4): «Mi perfil» vive al pie del cajón. */}
          <div className="marco-isla marco-isla-der">
            {/* «Pregúntale a CAYLA» (ADR-0536): lo ve toda cuenta de una sede con el asistente encendido (Configuración ▸ Empresa y tiendas,
                act. 8), también una terminal. No es un módulo (ADR-0306): es una ayuda, como «Demo», y solo ofrece las pantallas del
                menú de esta cuenta. Apagado, tampoco responde a su atajo. */}
            {asistenteEncendido ? (
              <BotonAsistente rutasDelMenu={pantallasDelAsistente({ delMenu: pantallasBuscables.map((h) => h.href), modulos: persona.modulos ?? [] })} />
            ) : null}
            {/* Actividad (ADR-0207): el historial del módulo donde uno está, pegado a la sede que mira. No es fila del
                lateral: no es una pantalla más. Solo para el líder y quien tenga el módulo; nunca en una terminal. */}
            {veActividad({ rol: persona.rol, terminal: esAparato, modulos: persona.modulos ?? null }) ? (
              <BotonActividad ubicacionId={persona.ubicacionId} ubicacionEtiqueta={persona.ubicacionEtiqueta} esLider={esLider} />
            ) : null}
            {/* «Demo» (ADR-0389): una terminal no tiene «Mi perfil», que es donde una persona repite las guías interactivas. */}
            {esAparato ? <BotonDemo onClick={() => setDemoAbierto(true)} /> : null}
            {/* El modo oscuro (ADR-0336), las animaciones (ADR-0625) y el modo liviano (ADR-0674) ya no van aquí: viven en «Apariencia»,
                al pie del menú, en el celular y en el escritorio (Felipe 2026-11-17). La barra de arriba queda para trabajar. */}
            {/* La sede va en su propia caja: los botones de la isla se redondean (marco.css) y el combo conserva su aspecto. */}
            <div data-marco-sede className="flex items-center">
              {persona.puedeCambiarUbicacion || persona.puedeVerGlobal ? (
                <UbicacionSwitcher
                  ubicaciones={ubicaciones}
                  ubicacionActualId={persona.ubicacionId}
                  puedeVerGlobal={!!persona.puedeVerGlobal}
                  enVistaGlobal={persona.vista === "global"}
                />
              ) : (
                <span data-marco-sede-rotulo className="label-cayla px-1.5 text-xs text-tinta/65">{persona.ubicacionEtiqueta}</span>
              )}
            </div>
            {/* Celular: la lupa abre el mismo buscador de pantallas del menú que «Buscar…» en escritorio (Felipe 2026-11-07). Antes
                llevaba a `/buscar`, el de prendas, y en el teléfono no había cómo buscar un módulo; ese sigue en los accesos de Inicio. */}
            <button
              type="button"
              onClick={abrirBuscadorGlobal}
              aria-label="Buscar una pantalla o a alguien del equipo"
              aria-haspopup="dialog"
              className="area-dedo grid h-9 w-9 place-items-center rounded-full text-tinta/65 transition-colors vd-pasa-gota hover:text-rojo marco-lupa sm:hidden"
            >
              <Icono d={IC.buscar} className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ==================== Contenido ==================== */}
      {/* Toda pantalla va a lo ancho (ADR-0462); solo las de `CON_TOPE_DE_ANCHO` y el Inicio siguen centradas en 64 rem. */}
      {/* El relleno derecho es 20 px en una tablet (640 a 1023 px, con el lateral abierto quedan 436 px útiles a 768) y 40 desde 1024: vive
          en `--relleno-der-pantalla` para que lo que llega de borde a borde (la cabecera pegada de Registrar compra) use el mismo número. */}
      <main
        data-fondo-hoja
        className="px-4 pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(5rem+env(safe-area-inset-top))] [--relleno-der-pantalla:max(1.25rem,env(safe-area-inset-right))] sm:ml-lateral sm:pl-5 sm:pr-[var(--relleno-der-pantalla)] sm:pb-[calc(3rem+env(safe-area-inset-bottom))] sm:pt-[calc(6rem+env(safe-area-inset-top))] lg:[--relleno-der-pantalla:max(2.5rem,env(safe-area-inset-right))]"
      >
        {/* `has-[[data-ancho-completo]]`: una pantalla con tope que necesita todo el ancho lo pide con ese atributo (el Inicio de almacén,
            Felipe 2026-09-30) sin quitarle el tope a todas las cuentas de «/». */}
        <div className={conTopeDeAncho(pathname) ? "mx-auto max-w-5xl has-[[data-ancho-completo]]:max-w-none" : ""}>
          {/* ADR-0628: entraste a otro módulo y todavía no llega: su esqueleto con su nombre. La pantalla anterior queda montada pero
              escondida: si la navegación no llega (un error, «atrás», 15 s), vuelve tal cual, con lo que tenía escrito. */}
          {enCamino ? <EsqueletoPantalla titulo={enCamino.etiqueta} /> : null}
          <div hidden={!!enCamino} className={enCamino ? undefined : "contents"}>
            {children}
          </div>
        </div>
      </main>

      {/* Guías interactivas (ADR-0389): la oferta de la primera vez y la demo con el velo. `quien` decide «una vez por
          persona»: la persona, o la cuenta de la terminal (la base afina con la responsable de turno). */}
      <Suspense fallback={null}>
        {/* «Pregúntale a CAYLA» acompaña una tarea paso a paso con la barra de abajo (ADR-0536, act. 2026-10-27). */}
        {asistenteEncendido ? <Acompanante guias={guias} /> : null}
        <MotorGuias quien={persona.personaId ?? (esAparato ? `terminal:${persona.ubicacionId}` : "cuenta")} entradas={pantallasBuscables.map((h) => h.href)} guias={guias} />
      </Suspense>
    </div>
  );
}
