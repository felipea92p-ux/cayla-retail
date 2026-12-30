"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, FunnelX, Minus, SearchX, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { type OpcionCombo } from "@/components/ui/ComboBuscable";
import { useDestinoFlotante, usePosicionLista } from "@/components/ui/useAnclaje";
import { useComboLista } from "@/components/ui/useCombo";
import { comboNecesitaBuscador, enfocaBuscadorAlAbrir, filtrarCombo, tramosPorGrupo } from "@/lib/combo-reglas";
import { TODOS, alternarEnLista, textoPildora, textoPildoraVarias, type EstadoCasilla } from "@/lib/pildora-reglas";
import { Vacio } from "@/components/ui/Vacio";

/* ====================================================================
   Píldoras de filtro · patrón compartido (nacido en FiltrosProductos el
   2026-09-17, extraído acá el 2026-09-18 al sumarse FiltrosCompras) —
   la barra "Buscar + botón Filtros" que despliega un panel de píldoras,
   una por filtro, con chips debajo de lo aplicado.
   Cualquier listado nuevo con este patrón importa de acá en vez de
   copiar el control a mano — Compras y Productos ya divergían en los
   filtros propios (proveedor/pago no son categoría/color), pero no
   tenían por qué divergir también en cómo se ve el control.
   ==================================================================== */

export { TODOS };

/** El botón «Filtros» que abre y cierra el panel (ADR-0358, ronda 10: Felipe lo eligió tocándolo el 2026-10-13): una píldora más, con la
 *  cara de las que abre —borde arena, su ícono y su nombre en letra normal; abierto, borde tinta y la flecha roja—. Cuántos filtros hay
 *  puestos va en el globito de los títulos y las pestañas (`titulo-cuenta`), que entra subiendo con el primero. Antes eran dos caras: «FILTROS
 *  · 1» en versalitas y, en Existencias, un cuadrado solo ícono con una cifra negra en la esquina. */
export function BotonFiltros({
  abierto,
  activos,
  onClick,
  soloIcono = false,
  "data-guia": guia,
}: {
  abierto: boolean;
  activos: number;
  onClick: () => void;
  /** Ancla de la guía (ADR-0389), en el botón mismo. */
  "data-guia"?: string;
  /** Bajo `sm`, solo el ícono en un cuadrado de 38 px con un punto si hay filtros puestos, como las demás píldoras (`soloIconoEnCelular`):
   *  el buscador del celular conserva su ancho (Productos, Existencias). Desde `sm`, la píldora entera. */
  soloIcono?: boolean;
}) {
  const nombre = activos > 0 ? `Filtros · ${activos} ${activos === 1 ? "puesto" : "puestos"}` : "Filtros";
  return (
    <div className={`pildora-filtro shrink-0 ${soloIcono ? "pildora-filtro-icono-celular" : ""}`} data-abierta={abierto ? "" : undefined}>
      <button type="button" data-guia={guia} onClick={onClick} aria-expanded={abierto} aria-controls="filtros-panel" aria-label={nombre} className="pildora-filtro-boton">
        <SlidersHorizontal aria-hidden className="pildora-filtro-icono" />
        {soloIcono && activos > 0 && <span aria-hidden className="pildora-filtro-punto" />}
        <span className="pildora-filtro-nombre">Filtros</span>
        {activos > 0 && (
          <span aria-hidden className="titulo-cuenta pildora-filtro-cuenta">
            {activos}
          </span>
        )}
        <ChevronDown aria-hidden className="pildora-filtro-flecha" />
      </button>
    </div>
  );
}

/** El panel que agrupa las píldoras — una sola superficie (`divide-x` entre
 *  cada una), no una caja por campo. Angosto (celular), las píldoras NO se apilan una arriba de otra
 *  (`flex-wrap` con 4-5 píldoras de texto largo — «Todos los vendedores» — partía el panel en varias
 *  filas desparejas, la mitad del ancho desperdiciada a los costados de cada una): se quedan en una sola
 *  fila que se desliza en horizontal, como el riel de períodos que ya usan Vender e Historial. Desde
 *  `sm` (640px) hay aire de sobra y vuelve a `flex-wrap`, que se ve mejor con todas a la vista de una. */
export function PanelPildoras({ children, filas = false, guia }: { children: ReactNode; /** Hijos `FilaPildoras` apilados. */ filas?: boolean; /** Ancla de la guía (ADR-0389). */ guia?: string }) {
  if (filas) {
    return (
      <div id="filtros-panel" data-guia={guia} className="anim-revelar flex flex-col divide-y divide-tinta/10 rounded-xl vd-hundido p-1.5">
        {children}
      </div>
    );
  }
  return (
    <div
      id="filtros-panel"
      data-guia={guia}
      className="anim-revelar scroll-cayla flex flex-nowrap items-center gap-2 overflow-x-auto rounded-xl vd-hundido p-2 sm:flex-wrap"
    >
      {children}
    </div>
  );
}

/** Una fila del panel con su nombre a la izquierda («Prenda», «Gestión»): con más de 6–8 filtros una sola fila se partía
 *  donde el ancho quisiera (Baymard pone ahí el límite de una barra horizontal), y así cada persona sabe en qué fila mirar.
 *  En una pantalla angosta el nombre va arriba y las píldoras se acomodan debajo. */
export function FilaPildoras({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={titulo} className="flex min-w-0 flex-col gap-0.5 py-1 lg:flex-row lg:items-center lg:gap-1 lg:py-0.5">
      <span aria-hidden className="label-cayla shrink-0 px-3 pt-1 text-xs text-tinta/45 lg:w-[5.5rem] lg:pt-0">
        {titulo}
      </span>
      <div className="flex min-w-0 flex-wrap items-center gap-2 py-1">{children}</div>
    </div>
  );
}

/** Desplegable con estilo propio para el panel de filtros — a diferencia de `<select>` nativo, acá SÍ se puede
 *  vestir la lista abierta, no solo el control cerrado. `valor`/`onValor` ya vienen resueltos contra el
 *  sentinel `TODOS`, este componente no sabe de URLs.
 *
 *  Sin caja propia (2026-09-17, pedido de Felipe: "no me gusta que estén encapsulados en esos rectángulos
 *  blancos") — nada de borde ni fondo en reposo: el mismo hilo vivo de `CampoTexto`/`CampoSelect` marca dónde
 *  está parado, la tipografía marca si hay un valor elegido (`activa`, no `elegida`: "Todos" es una opción real
 *  y SIEMPRE hay una elegida — lo que importa es si es distinta de "Todos"). El panel que los agrupa
 *  (`divide-x`) es la única superficie; cada campo adentro es texto, no una caja más.
 *
 *  Hand-rolled (2026-09-25, ADR-0209) y no Radix `Select`: la regla global de combos (buscador con más de 8
 *  opciones) necesita un `<input>` de texto dentro de la lista desplegada, y el `Select` de Radix está pensado
 *  para navegar opciones, no para alojar un campo de texto propio adentro — mismo mecanismo que ya usa
 *  `Desplegable` (`campos.tsx`), con este vestido de píldora en vez de campo de formulario. */
type UnaOpcion = { valor: string; onValor: (v: string) => void; varias?: undefined };
/** Varias opciones a la vez (Talla, Color; Felipe, 2026-10-02): la lista queda abierta, cada opción se marca o desmarca, y
 *  la ✕ vacía todo. */
type VariasOpciones = {
  varias: {
    valores: readonly string[];
    onValores: (v: string[]) => void;
    /** Qué queda marcado al tocar `valor`, si no es simplemente «alternarlo» (Color: tocar una familia marca todos sus tonos). */
    alternar?: (actual: readonly string[], valor: string) => string[];
  };
  valor?: undefined;
  onValor?: undefined;
};

/** Una opción de la lista. `cantidad`: cuántas prendas trae (Productos, ADR-0308). `grupo` / `hijo`: la fila es el encabezado de un
 *  grupo marcable (una familia) o un elemento dentro de él; `estado` dice cómo se ve su casilla cuando la lista tiene esa jerarquía.
 *  `apartado`: el título del grupo al que pertenece, como el <optgroup> (el `Opcion.grupo` de Desplegable): las opciones seguidas del
 *  mismo apartado se listan bajo ese título en versalitas («Cuánto lleva», «Otros», «Temporada» en Frescura; ADR-0358, ronda 9). */
type OpcionPildora = OpcionCombo<string> & { cantidad?: number; grupo?: boolean; hijo?: boolean; estado?: EstadoCasilla; apartado?: string };

/** Lo que cuenta el número de la derecha si nadie dice otra cosa: prendas, como en Productos (ADR-0308). */
const CUENTA_PRENDAS = { uno: "prenda", varios: "prendas" } as const;

export function DesplegablePildora({
  icono: Icono,
  etiqueta,
  valor,
  onValor,
  varias,
  opciones,
  valorPorDefecto = TODOS,
  encoger = false,
  soloIconoEnCelular = false,
  rotuloCantidad,
  queCuenta = CUENTA_PRENDAS,
  anchoMinimo = 208,
}: (UnaOpcion | VariasOpciones) & {
  icono: LucideIcon;
  /** El nombre del filtro («Categoría», «Proveedor»): se LEE en la píldora, no solo lo oye un lector de pantalla. */
  etiqueta: string;
  /** `cantidad`: cuántas prendas trae esa opción (Productos, ADR-0308); se lee a la derecha. Sin ella, la lista de siempre. */
  opciones: readonly OpcionPildora[];
  /** Qué cuenta el número de la derecha («Prendas · una con varios colores cuenta en cada uno»): una línea fija sobre la lista, solo
   *  si alguna opción trae `cantidad`. Sin ella, el número se lee solo por su `aria-label`. */
  rotuloCantidad?: string;
  /** Qué es lo que cuenta `cantidad`, para el lector de pantalla («7 movimientos», «2 ventas»). De fábrica, prendas (Productos): el
   *  número de Caja contaba movimientos y se oía «7 prendas» (2026-12-21). */
  queCuenta?: { uno: string; varios: string };
  /** Lo que la píldora vale sin que nadie elija nada. Casi siempre `TODOS`; en Historial, la tienda de la cabecera. */
  valorPorDefecto?: string;
  /** Que la píldora pueda achicarse y cortar su valor con «…» (fuera de un panel, en una fila angosta: «Ordenar por» a
   *  375 px). En el riel del panel no: ahí cada píldora conserva su ancho y el riel se desliza. */
  encoger?: boolean;
  /** Bajo `sm`, solo el ícono en un cuadrado de 38 px (con su caja, del alto de «Filtros» en `soloIcono`), con un punto si está puesta: «Ordenar» de
   *  Productos junto al buscador del celular (2026-10-09). El nombre y el valor siguen en su `aria-label` y vuelven desde `sm`. */
  soloIconoEnCelular?: boolean;
  /** Cuánto mide la lista como mínimo: un botón chico pegado al borde derecho la dejaba en 208 px y partía sus opciones (Recibir, ADR-0781). */
  anchoMinimo?: number;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const [busqueda, setBusqueda] = useState("");
  const contenedor = useRef<HTMLDivElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  // Puesta = distinta de lo que vale sola (o, con varias, con algo marcado): solo entonces se marca y lleva la ✕.
  const marcadas = varias ? varias.valores : [valor];
  const activa = varias ? varias.valores.length > 0 : valor !== valorPorDefecto;

  // Regla global de combos (ADR-0209): con más de 8 opciones, un buscador; si no, la lista de siempre.
  const mostrarBuscador = comboNecesitaBuscador(opciones.length);
  const filtradas = useMemo(() => {
    if (!mostrarBuscador || !busqueda) return opciones;
    // El apartado también se busca, como el grupo de Desplegable: «temporada» encuentra las del apartado Temporada.
    return filtrarCombo(opciones, busqueda, (o) => ({ texto: o.texto, detalle: o.apartado }));
  }, [opciones, busqueda, mostrarBuscador]);
  const { visibles, mostrarDesde, reiniciar, alHacerScroll } = useComboLista();
  const mostradas = mostrarBuscador ? filtradas.slice(0, visibles) : opciones;

  const posLista = usePosicionLista(contenedor, abierto, 288);
  const destino = useDestinoFlotante(contenedor, abierto);
  // La caja flotante entera (buscador + lista): vive en un portal, fuera de `contenedor`.
  const capa = useRef<HTMLDivElement>(null);
  const listaVisible = abierto && !!posLista;
  const elegidas = opciones.filter((o) => marcadas.includes(o.valor));
  const elegida = varias ? (elegidas.length === 1 ? elegidas[0] : null) : (opciones.find((o) => o.valor === valor) ?? null);
  const texto = varias ? textoPildoraVarias(etiqueta, elegidas.map((o) => o.texto)) : textoPildora(etiqueta, elegida);
  const puedeQuitar = varias ? activa : activa && opciones.some((o) => o.valor === valorPorDefecto);

  function abrir() {
    setBusqueda("");
    const i = Math.max(0, opciones.findIndex((o) => marcadas.includes(o.valor)));
    setActivo(i);
    mostrarDesde(i);
    setAbierto(true);
  }

  function cerrar(devolverFoco = true) {
    setAbierto(false);
    if (devolverFoco) disparador.current?.focus();
  }

  function elegir(o: OpcionCombo<string>) {
    if (varias) {
      varias.onValores((varias.alternar ?? alternarEnLista)(varias.valores, o.valor)); // la lista sigue abierta para marcar otra
      return;
    }
    onValor(o.valor);
    cerrar();
  }

  // En una pantalla táctil el foco no va al buscador: subiría el teclado y se comería la hoja (ver `Desplegable`).
  const enfocaBuscador = mostrarBuscador && enfocaBuscadorAlAbrir();
  useEffect(() => {
    if (!listaVisible) return;
    if (enfocaBuscador) buscador.current?.focus();
    else lista.current?.focus();
    const afuera = (e: MouseEvent) => {
      // La lista cuelga de un portal (ADR-0211), FUERA de `contenedor` en el DOM: el «¿tocó afuera?» tiene que
      // mirar las dos cajas. Mirando solo `contenedor`, tocar una opción contaba como «afuera», la lista se cerraba
      // en el mousedown y el click de la opción ya no llegaba: no se podía elegir con mouse ni con el dedo.
      const t = e.target as Node;
      if (contenedor.current?.contains(t) || capa.current?.contains(t)) return;
      setAbierto(false);
    };
    document.addEventListener("mousedown", afuera);
    return () => document.removeEventListener("mousedown", afuera);
  }, [listaVisible, enfocaBuscador]);

  useEffect(() => {
    if (!listaVisible) return;
    lista.current?.querySelector<HTMLElement>(`[data-i="${activo}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activo, listaVisible]);

  function alTeclado(e: React.KeyboardEvent) {
    if (!abierto) {
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        abrir();
      }
      return;
    }
    switch (e.key) {
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        cerrar();
        break;
      case "Tab":
        setAbierto(false);
        break;
      case "ArrowDown":
        e.preventDefault();
        setActivo((i) => Math.min(mostradas.length - 1, i + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActivo((i) => Math.max(0, i - 1));
        break;
      case " ":
        if (mostrarBuscador) break; // el espacio es texto de búsqueda, no una elección.
        e.preventDefault();
        if (mostradas[activo]) elegir(mostradas[activo]);
        break;
      case "Enter":
        e.preventDefault();
        if (mostradas[activo]) elegir(mostradas[activo]);
        break;
    }
  }

  return (
    // La píldora que dice su nombre (ADR-0358, ronda 6: Felipe la eligió tocándola el 2026-10-13): borde arena con su ícono y su
    // nombre en letra normal; PUESTA (distinta de lo que vale sola), se rellena de tinta, dice lo elegido y lleva su ✕ adentro —como el
    // filtro por clic de la ronda 1—. Abierta, el borde se afirma y la flecha gira roja. Estilos: app/estilos/campos-y-casillas.css.
    <div
      ref={contenedor}
      className={`pildora-filtro ${encoger ? "min-w-0" : "shrink-0"} ${soloIconoEnCelular ? "pildora-filtro-icono-celular" : ""}`}
      data-puesta={activa || undefined}
      data-abierta={abierto || undefined}
      data-quitable={puedeQuitar || undefined}
    >
      <button
        ref={disparador}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-label={texto.valor ? `${etiqueta}: ${texto.valor}` : etiqueta}
        aria-controls={`${id}-lista`}
        onClick={() => (abierto ? cerrar(false) : abrir())}
        onKeyDown={alTeclado}
        className="pildora-filtro-boton"
      >
        <Icono aria-hidden className="pildora-filtro-icono" />
        {soloIconoEnCelular && activa && <span aria-hidden className="pildora-filtro-punto" />}
        {/* «Categoría ▾» sin elegir; «Categoría: Blusas» elegida (Felipe, 2026-10-02). El valor no se recorta a ciegas: hasta 16rem y con «…». */}
        <span className="pildora-filtro-nombre">
          {etiqueta}
          {texto.valor && ":"}
        </span>
        {texto.valor && (
          <span className="pildora-filtro-valor">
            {elegida?.icono && <span className="shrink-0">{elegida.icono}</span>}
            <span className="truncate">{texto.valor}</span>
          </span>
        )}
        {!puedeQuitar && <ChevronDown aria-hidden className="pildora-filtro-flecha" />}
      </button>
      {puedeQuitar && (
        <button
          type="button"
          onClick={() => {
            // La ✕ desaparece al quitar el filtro: el foco vuelve a la píldora, no se pierde en la página (teclado).
            disparador.current?.focus();
            if (varias) varias.onValores([]);
            else onValor(valorPorDefecto);
          }}
          aria-label={`Quitar filtro ${etiqueta}`}
          className="pildora-filtro-quitar"
        >
          <X aria-hidden />
        </button>
      )}

      {/* Portal a `document.body` (como `MenuAcciones`/`ResumenControles`, ADR-0211): esta lista va en `fixed`
          medida contra el control, y sin portal cualquier ancestro con stacking context propio (una tarjeta
          `@container`, un modal) la atrapa y la pinta detrás de contenido posterior en el DOM aunque tenga `z-50`. */}
      {listaVisible &&
        destino &&
        createPortal(
          <div
            ref={capa}
            style={{ position: "fixed", ...posLista, ...anchoDeLista(posLista.left, Math.max(posLista.width, anchoMinimo), window.innerWidth) }}
            className="anim-revelar lista-flotante z-50 flex flex-col overflow-hidden rounded-lg"
          >
          {mostrarBuscador && (
            <input
              ref={buscador}
              value={busqueda}
              onChange={(e) => {
                setBusqueda(e.target.value);
                setActivo(0);
                reiniciar();
              }}
              onKeyDown={alTeclado}
              placeholder="Buscar…"
              aria-label={`Buscar en ${etiqueta}`}
              aria-controls={`${id}-lista`}
              autoComplete="off"
              className="w-full shrink-0 border-b border-tinta/15 bg-transparent px-3 py-2 text-sm text-tinta outline-none placeholder:text-tinta/45"
            />
          )}
          {rotuloCantidad && opciones.some((o) => o.cantidad != null) && (
            <p className="shrink-0 px-3 pb-0.5 pt-2 text-xs leading-snug text-tinta/55">{rotuloCantidad}</p>
          )}
          <ul
            id={`${id}-lista`}
            ref={lista}
            role="listbox"
            aria-label={etiqueta}
            aria-multiselectable={varias ? true : undefined}
            tabIndex={enfocaBuscador ? undefined : -1}
            onKeyDown={enfocaBuscador ? undefined : alTeclado}
            onScroll={alHacerScroll}
            className="scroll-cayla min-h-0 flex-1 overflow-y-auto p-1"
          >
            {mostradas.length === 0 ? (
              <li>
                {/* Sin opciones (los demás filtros no dejan ninguna) no es lo mismo que «la búsqueda no encontró nada». */}
                {opciones.length === 0 ? (
                  <Vacio tamano="chico" alinear="izquierda" icono={<FunnelX />}>
                    No queda ninguna con estos filtros. Quita uno.
                  </Vacio>
                ) : (
                  <Vacio tamano="chico" alinear="izquierda" icono={<SearchX />}>
                    Nada coincide con <b>«{busqueda.trim()}»</b>.
                  </Vacio>
                )}
              </li>
            ) : (
              // Los apartados (lib/combo-reglas.ts): un título y sus opciones en un `role="group"`; sin apartado, las filas sueltas de
              // siempre. El índice de cada fila es el de la lista plana, así las flechas no saben que hay apartados.
              tramosPorGrupo(mostradas.map((o) => ({ o, grupo: o.apartado }))).map((t, k) =>
                t.grupo === undefined ? (
                  <Fragment key={`t${k}`}>{t.items.map(({ o: { o }, i }) => opcion(o, i))}</Fragment>
                ) : (
                  <li key={`t${k}`} role="presentation">
                    <p id={`${id}-g${k}`} aria-hidden className="label-cayla px-3 pb-1 pt-2.5 text-xs text-tinta/55">
                      {t.grupo}
                    </p>
                    <ul role="group" aria-labelledby={`${id}-g${k}`}>
                      {t.items.map(({ o: { o }, i }) => opcion(o, i))}
                    </ul>
                  </li>
                )
              )
            )}
          </ul>
        </div>,
          destino
        )}
    </div>
  );

  function opcion(o: OpcionPildora, i: number) {
    // Con jerarquía (Color), la casilla dice lo que hace la base: familia marcada ⇒ sus tonos ya van incluidos.
    const marcada = o.estado ? o.estado === "marcada" || o.estado === "cubierta" : marcadas.includes(o.valor);
    const parcial = o.estado === "parcial";
    return (
      <li
        key={o.valor}
        data-i={i}
        role="option"
        aria-selected={marcada || parcial}
        onMouseEnter={() => setActivo(i)}
        onClick={() => elegir(o)}
        className={`relative flex cursor-pointer select-none items-center rounded-md py-2 pr-3 text-sm outline-none transition-colors ${
          o.hijo ? "pl-8" : "pl-3"
        } ${o.grupo && i > 0 ? "mt-1.5 rounded-t-none border-t border-tinta/10 pt-2.5" : ""} ${
          i === activo ? "bg-rojo/10 text-tinta" : "text-tinta"
        } ${!varias && o.valor === valor ? "font-medium" : ""} ${o.grupo ? "font-medium" : ""}`}
      >
        {/* Una sola opción: la elegida lleva el hilo rojo de canto y su ✓, como toda lista de combo (ADR-0358, ronda 6). */}
        {!varias && (
          <span
            aria-hidden
            className={`absolute -left-1 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-rojo transition-transform duration-(--t-cambio) ease-cayla ${o.valor === valor ? "scale-y-100" : "scale-y-0"}`}
          />
        )}
        {varias && (
          <span
            aria-hidden
            className={`mr-2 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${
              o.estado === "cubierta"
                ? "border-tinta/45 bg-tinta/45 text-crema"
                : marcada
                  ? "border-tinta bg-tinta text-crema"
                  : parcial
                    ? "border-tinta bg-tinta/10 text-tinta"
                    : "border-tinta/30"
            }`}
          >
            {marcada && <Check /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ className="h-2.5 w-2.5" strokeWidth={3} />}
            {parcial && <Minus /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ className="h-2.5 w-2.5" strokeWidth={3} />}
          </span>
        )}
        {o.icono && <span className="mr-2 inline-block align-middle">{o.icono}</span>}
        <span className="align-middle">{o.texto}</span>
        {parcial && <span className="sr-only">, algunos tonos marcados</span>}
        {o.estado === "cubierta" && <span className="sr-only">, ya incluido en la familia marcada</span>}
        {o.cantidad != null && (
          <span className="ml-auto pl-4 text-xs tabular-nums text-tinta/45" aria-label={`${o.cantidad} ${o.cantidad === 1 ? queCuenta.uno : queCuenta.varios}`}>
            {o.cantidad}
          </span>
        )}
        {!varias && o.valor === valor && <Check aria-hidden className={`combo-tilde ${o.cantidad == null ? "ml-auto" : ""}`} />}
      </li>
    );
  }
}

/** La lista flotante, al ancho de su texto y no al de la píldora (con la píldora de 90 px los nombres de marca se partían en
 *  tres líneas), como `Desplegable` (`campos.tsx`). Mínimo 208 px, máximo 360, y SIEMPRE dentro de la ventana: si la píldora
 *  está cerca del borde derecho, la lista se corre a la izquierda en vez de salirse (antes el mínimo le ganaba al máximo y
 *  la lista quedaba cortada, sin scroll que la alcanzara). */
function anchoDeLista(left: number, anchoPildora: number, anchoVentana: number) {
  const margen = 8;
  const minimo = Math.min(anchoPildora, anchoVentana - 2 * margen);
  const izquierda = Math.max(margen, Math.min(left, anchoVentana - margen - minimo));
  return { left: izquierda, width: "max-content" as const, minWidth: minimo, maxWidth: Math.min(360, anchoVentana - izquierda - margen) };
}
