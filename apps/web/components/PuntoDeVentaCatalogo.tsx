"use client";

import { Buscador } from "@/components/ui/Buscador";
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { ItemCarrito, VarianteBusqueda } from "@/components/PuntoDeVenta";
import type { PrendaCatalogo } from "@/lib/catalogo-grupos";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TarjetaPrenda } from "@/components/punto-de-venta/TarjetaPrenda";
import { etiquetaPrecioDeSede } from "@/lib/precio-sede-reglas";
import { Interruptor } from "@/components/ui/campos";

/**
 * Cuántas tarjetas se pintan de entrada y cuántas se suman cada vez que el centinela del fondo entra a la
 * vista (auditoría 2026-09-29: con TRU cargada, 1.500+ tarjetas de golpe tardaban 1,2 s por escaneo porque
 * cada tecla o sondeo de stock volvía a montar la grilla entera). Mismo espíritu que un combo largo
 * (`TAMANO_PAGINA_COMBO`, ADR-0209) — revelar de a tandas en vez de cortar de golpe —, con su propio número
 * porque acá cada tarjeta ocupa mucho más que una fila de combo.
 */
const TANDA_GRILLA = 60;

type Props = {
  ubicacionEtiqueta: string;
  bloqueado: boolean;
  // Escaneo / búsqueda
  /** El ref vive en el padre: `agregar()` lo usa para devolver el foco al escáner. */
  buscadorRef: RefObject<HTMLInputElement | null>;
  q: string;
  /** `q.trim()`, derivado en el padre. */
  term: string;
  /** Hay texto en el buscador: las tarjetas son las de la búsqueda (ADR-0744), no las del catálogo de siempre. */
  buscando: boolean;
  /** Con qué color abre cada tarjeta mientras se busca (clave de la prenda → clave del color). */
  colorPedido: Readonly<Record<string, string>>;
  aviso: string | null;
  /** Al tipear: el padre resetea el resultado activo y el aviso, además de guardar el texto. La pistola la distingue
   *  `usePistola` escuchando el campo, no esta prop. */
  onEscribir: (valor: string) => void;
  /** El botón ×: solo borra el texto (no toca activo ni aviso — así era). */
  onLimpiarBusqueda: () => void;
  onTeclado: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  /** El único "avisa hacia arriba" de este panel: se eligió una prenda. */
  onAgregar: (v: VarianteBusqueda) => void;
  /** Abre el modal de «Prenda sin registrar» (ADR-0179), que vive en el padre. */
  onPrendaSinRegistrar: () => void;
  // Cámara (teléfono, 2026-09-25)
  /** Es un teléfono: hay cámara en vez de lector, y la lupa/cámara de al lado alterna entre las dos vías. */
  conCamara: boolean;
  /** En lugar del campo, el botón grande que abre la cámara (teléfono y sin haber pedido buscar por nombre). */
  modoCamara: boolean;
  onAbrirCamara: () => void;
  /** La lupa: cambia el botón de cámara por el campo de búsqueda. */
  onBuscarPorTexto: () => void;
  // Chips y grilla
  categorias: string[];
  categoria: string;
  /** El padre, además de guardar la categoría, devuelve el foco al escáner. */
  onCategoria: (c: string) => void;
  /** Filtro «Solo con stock» de la grilla; apagado, las sin stock se ven atenuadas. */
  soloConStock: boolean;
  onSoloConStock: (valor: boolean) => void;
  /** Cuántos COLORES esconde el filtro ahora mismo (0 si está apagado; ADR-0323). */
  ocultasSinStock: number;
  /** De esos, cuántos tienen prendas en el almacén de esta sede: no están agotados, falta bajarlos (D-40). */
  ocultasEnAlmacen: number;
  /** Tocar el cuerpo de una tarjeta: el padre abre «Todo de la prenda» en el color que se estaba viendo. */
  onAbrirPrenda: (clave: string, colorClave: string | undefined) => void;
  /** Tarjeta a la que se le acaba de pedir más de lo que hay. `pulso` sube en cada intento,
   *  así el resaltado se re-monta y vuelve a sonar aunque sea la misma tarjeta. */
  topeTarjeta: { clave: string; pulso: number } | null;
  /** Una tarjeta por PRENDA, con sus colores y tallas adentro (ADR-0323); ya viene filtrado por categoría y por
   *  `soloConStock` y ordenado por nombre (`lib/catalogo-grupos.ts`, memo del padre). */
  prendas: PrendaCatalogo<VarianteBusqueda>[];
  /** Solo para el globito "N" de cada tarjeta. */
  carrito: ItemCarrito[];
  /** En la hoja «Buscar» o «Catálogo» del celular (ADR-0773): solo el campo, los filtros y la grilla, siempre a la vista. La cámara y
   *  «Prenda sin registrar» ya están en el panel de abajo. `foco`: abrir con el teclado listo (Buscar) o sin él (Catálogo). */
  enHoja?: { foco: boolean };
  // Ventas de hoy (vive dentro del <section>, bajo la grilla)
};

/* Las categorías del catálogo son un filtro: la píldora del sistema (`pildora-cayla`, ADR-0358 «pestanas»: filtrar = píldora),
   con `aria-pressed` para la elegida. Antes era un chip propio en versalitas. */

/** Un código QR de línea (brandbook: íconos solo de trazo): tres marcas de esquina y el punteado del centro. */
export function IconoQr({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="3.5" y="3.5" width="6" height="6" rx="1" />
      <rect x="14.5" y="3.5" width="6" height="6" rx="1" />
      <rect x="3.5" y="14.5" width="6" height="6" rx="1" />
      <path d="M14.5 14.5h2.5v2.5M20.5 14.5v.01M14.5 20.5h.01M17.5 20.5h3v-3" />
    </svg>
  );
}

/**
 * Panel izquierdo de Vender. La encargada de sede tiene lector: su ruta real es
 * escanear, así que el campo de escaneo es lo primero y lo más grande del panel, y
 * el catálogo (chips + grilla) es el plan B para cuando la etiqueta no lee — a un
 * toque, pero sin encabezado propio que le robe alto a la venta.
 *
 * Sin estado de NEGOCIO propio — todo eso (búsqueda, catálogo filtrado, foco,
 * `agregar()`) sigue llegando por props desde `PuntoDeVenta`. Es la costura para
 * trabajar el catálogo sin tocar el ticket (ADR-0043).
 *
 * `catalogoAbierto` (2026-09-25) es la única excepción, y a propósito: si "abrir o
 * cerrar el catálogo en el celular" viviera en el padre, cada toque de este botón
 * re-renderizaría el componente de 1300 líneas que además es dueño del carrito y del
 * ticket — exactamente lo que la costura de arriba evita. Es un dato de PRESENTACIÓN
 * puro (nadie más lo necesita, no cambia nada de negocio), así que se queda local.
 */
export function PuntoDeVentaCatalogo({
  ubicacionEtiqueta,
  bloqueado,
  buscadorRef,
  q,
  term,
  buscando,
  colorPedido,
  aviso,
  onEscribir,
  onLimpiarBusqueda,
  onTeclado,
  onAgregar,
  onPrendaSinRegistrar,
  conCamara,
  modoCamara,
  onAbrirCamara,
  onBuscarPorTexto,
  categorias,
  categoria,
  onCategoria,
  soloConStock,
  onSoloConStock,
  ocultasSinStock,
  ocultasEnAlmacen,
  onAbrirPrenda,
  topeTarjeta,
  prendas,
  carrito,
  enHoja,
}: Props) {
  // Colapsado por defecto SOLO en celular (la vendedora escanea; explorar el catálogo a mano
  // es el plan B). Desde `sm:` (640px) el bloque de abajo ignora este estado — siempre visible,
  // como hoy — así que arrancar en `false` es seguro también en escritorio.
  const [catalogoAbierto, setCatalogoAbierto] = useState(enHoja !== undefined);
  // Ventana de la grilla (auditoría 2026-09-29): solo se pintan las primeras `cuantas`, y el
  // centinela del fondo suma otra tanda cuando entra a la vista. Vuelve al tamaño inicial cada
  // vez que cambia lo que arma `grupos` (categoría o «Solo con stock»): sin esto, pasar de una
  // categoría larga (donde ya se habían revelado cientos) a una corta mostraría de entrada más
  // de lo que esa categoría necesita, y volver a la larga arrancaría "recordando" el número
  // viejo en vez de la primera tanda. Ajuste EN EL RENDER (no un efecto, mismo idioma que
  // `variantesPrevias` en `PuntoDeVenta.tsx`): React lo detecta y vuelve a renderizar antes de
  // pintar nada en pantalla, sin el repintado de más de un efecto separado.
  const [cuantas, setCuantas] = useState(TANDA_GRILLA);
  const lista = buscando ? term : "";
  const [filtroPrevio, setFiltroPrevio] = useState({ categoria, soloConStock, lista });
  if (filtroPrevio.categoria !== categoria || filtroPrevio.soloConStock !== soloConStock || filtroPrevio.lista !== lista) {
    setFiltroPrevio({ categoria, soloConStock, lista });
    setCuantas(TANDA_GRILLA);
  }
  // Otra búsqueda es otra lista: se ve desde arriba, aunque el catálogo estuviera corrido hasta abajo.
  // Solo si la búsqueda cambió: al cargar no cambió nada, y subir ahí movía la prenda bajo el dedo de quien ya la estaba tocando.
  const desplazable = useRef<HTMLDivElement>(null);
  const listaVista = useRef(lista);
  useEffect(() => {
    if (listaVista.current === lista) return;
    listaVista.current = lista;
    desplazable.current?.scrollTo({ top: 0 });
  }, [lista]);
  const prendasVisibles = prendas.slice(0, cuantas);
  const faltanMas = cuantas < prendas.length;
  // Centinela propio (no `useEnVista`, pensado para animación de CSS): acá cruzar el umbral debe
  // SUMAR una tanda, y eso es un efecto secundario real sobre un sistema externo (el scroll),
  // no un valor derivado para pintar — por eso `setCuantas` vive en el callback del propio
  // `IntersectionObserver`, nunca en el cuerpo del efecto que lo arma.
  const centinelaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = centinelaRef.current;
    if (!el || !faltanMas) return;
    const io = new IntersectionObserver(
      (entradas) => {
        if (entradas[0]?.isIntersecting) setCuantas((n) => Math.min(n + TANDA_GRILLA, prendas.length));
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [faltanMas, prendas.length]);
  return (
    // En escritorio el alto lo fija el padre (pantalla fija, ADR-0044): `lg:min-h-0`
    // deja que esta columna encoja a la fila y la grilla scrollee por dentro, así el
    // campo de escaneo nunca sale de la vista, por larga que sea la categoría.
    <section
      aria-label="Escanear o buscar prendas"
      className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1"
    >
      {/* `@container`: la fila de captura decide por el ancho del PANEL, no de la ventana. En una laptop con el lateral
          abierto el panel mide ~290 px aunque la ventana sea de escritorio. */}
      <div className="pv-cat-aire anim-sube @container px-4 pt-3 sm:px-6 sm:pt-4">
        {/* Fila de captura: el campo manda (flex-1); «Prenda sin registrar» (ADR-0179) es la
            tercera vía de captura (la prenda aún no está en el sistema), por eso vive al lado
            del campo y no entre los chips, donde le robaba ancho a las categorías. */}
        <div className="relative flex items-stretch gap-2">
          {modoCamara ? (
            // Teléfono: no hay lector que «escriba» el código, así que el lugar del campo lo toma la cámara. Mismo alto
            // (h-14) y mismo lugar: la encargada busca «escanear» donde siempre estuvo.
            <button
              type="button"
              data-guia="vender.escanear"
              onClick={onAbrirCamara}
              disabled={bloqueado}
              className="btn-cayla btn-primario flex h-14 min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap"
            >
              <IconoQr className="h-5 w-5 shrink-0" />
              Escanear QR
            </button>
          ) : (
          <div className="relative z-20 min-w-0 flex-1 max-sm:static">
            {/* El buscador del mostrador (ADR-0358, ronda 5): la píldora que se despega, con el código de barras que se enciende
                en rojo («acá se escanea» sin una palabra más). Filtra mientras se escribe. */}
            <Buscador guia="vender.buscador"
              tamano="mostrador"
              icono="barras"
              id="venta-buscar"
              ref={buscadorRef}
              // En el teléfono el campo aparece porque se tocó la lupa: ahí sí se quiere el teclado. Con lector, siempre.
              autoFocus={enHoja ? enHoja.foco : true}
              disabled={bloqueado}
              valor={q}
              onCambio={(v) => onEscribir(v)}
              onBorrar={() => onLimpiarBusqueda()}
              onKeyDown={onTeclado}
              placeholder={enHoja ? "Nombre, color o código" : "Escanea la etiqueta o busca la prenda"}
              etiqueta={enHoja ? "Buscar la prenda por nombre, color o código" : "Escanea la etiqueta o busca la prenda"}
            />
          </div>
          )}
          {conCamara && !enHoja && (
            // La otra vía, a un toque: con la cámara a la vista, la lupa (buscar por nombre); con el campo, la cámara.
            <button
              type="button"
              onClick={modoCamara ? onBuscarPorTexto : onAbrirCamara}
              data-guia={modoCamara ? "vender.buscar-por-nombre" : "vender.camara"}
              disabled={bloqueado}
              aria-label={modoCamara ? "Buscar la prenda por nombre" : "Escanear QR con la cámara"}
              className="grid w-14 shrink-0 place-items-center rounded-xl border border-sand vd-gota vd-pasa-gota text-tinta/75 transition-[background-color,color,transform] duration-(--t-cambio) ease-[var(--ease-cayla)] hover:text-tinta active:translate-y-px"
            >
              {modoCamara ? (
                <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" className="h-5 w-5">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="M16 16l4.5 4.5" />
                </svg>
              ) : (
                <IconoQr className="h-5 w-5" />
              )}
            </button>
          )}
          {!enHoja && (
          <button
            type="button"
            onClick={() => onPrendaSinRegistrar()}
            data-guia="vender.sin-registrar"
            disabled={bloqueado}
            // En una fila angosta (el teléfono, o el panel de una laptop con el lateral abierto) el texto se parte en dos
            // líneas en vez de robarle ancho al campo o a la cámara. Por el ancho del panel (`@md`), no de la ventana.
            // En tinta (Felipe, 2026-10-01): es la vía de captura que la colaboradora busca cuando la prenda no tiene etiqueta.
            className="btn-cayla btn-primario w-[6.75rem] shrink-0 whitespace-normal px-3 text-center leading-snug @md:w-auto"
          >
            Prenda sin registrar
          </button>
          )}
        </div>
        {aviso && (
          <p key={aviso} className="anim-asentar mt-2 text-sm text-ambar-profundo">
            {aviso}
          </p>
        )}

        {/* Solo en celular (`sm:hidden`): la ruta real ahí es escanear, así que explorar el
            catálogo a mano arranca oculto y es un toque aparte. Sin subtítulo — el propio
            texto ya dice qué hace, y `aria-expanded`/`aria-controls` cubren al lector de
            pantalla igual que ya hace el campo de escaneo de arriba. */}
        {!enHoja && (
        <button
          type="button"
          onClick={() => setCatalogoAbierto((v) => !v)}
          data-guia="vender.ver-catalogo"
          aria-expanded={catalogoAbierto}
          aria-controls="venta-catalogo-filtros venta-catalogo-grilla"
          className={`btn-cayla btn-secundario mt-3 flex h-11 w-full items-center justify-center gap-2 sm:hidden ${buscando ? "max-sm:hidden" : ""}`}
        >
          {catalogoAbierto ? "Ocultar catálogo" : "Ver catálogo"}
          <span aria-hidden className={`inline-block transition-transform duration-(--t-cambio) ease-[var(--ease-cayla)] ${catalogoAbierto ? "rotate-180" : ""}`}>
            ⌄
          </span>
        </button>
        )}

        {/* Desde `sm:` este bloque ignora `catalogoAbierto` y se ve exactamente como siempre
            (`sm:block` gana sobre `hidden` en cuanto el viewport cruza el breakpoint) — en
            celular, aparece solo con el botón de arriba. */}
        <div id="venta-catalogo-filtros" className={catalogoAbierto ? "" : "hidden sm:block"}>
          {/* «Solo con stock» es lo primero que decide qué ve la encargada, así que va en su
              propia fila, con interruptor de verdad (se lee prendido/apagado de un vistazo, no
              como un chip más entre las categorías donde se perdía al final de la fila) y con
              cuántas tarjetas esconde: sin ese número, una prenda que no aparece parece que
              no existe. */}
          <div className="mt-3 flex items-center justify-between gap-3">
            {/* El interruptor del sistema (ADR-0358, ronda 6). `shrink-0`: con el contador largo de al lado, se partía en dos líneas. */}
            <div data-guia="vender.solo-stock" className="shrink-0 py-1">
              <Interruptor
                activo={soloConStock}
                onActivo={onSoloConStock}
                // Mientras se busca no manda (la búsqueda muestra también lo sin stock): se ve apagado, no miente.
                disabled={bloqueado || buscando}
                etiqueta={<span className="label-cayla text-xs font-semibold text-tinta">Solo con stock</span>}
              />
            </div>
            {buscando && (
              <span role="status" className="text-right text-detalle leading-tight text-secundario">
                {prendas.length === 1 ? "1 prenda" : `${prendas.length} prendas`}, con y sin stock
              </span>
            )}
            {!buscando && soloConStock && ocultasSinStock > 0 && (
              // Un color escondido porque su piso está en 0 no está «agotado» si tiene prendas en el almacén de esta sede
              // (D-40): se dice cuántos, para que se sepa que apagando el filtro aparecen. Cuenta COLORES (los puntos de
              // las tarjetas, ADR-0323), no unidades. `leading-tight`: en dos líneas cabe en el alto del interruptor, y la
              // fila no cambia de alto al prenderlo o apagarlo (ADR-0185).
              <span className="anim-asentar text-right text-detalle leading-tight text-tinta/60">
                {ocultasEnAlmacen > 0
                  ? `${ocultasSinStock} ${ocultasSinStock === 1 ? "color oculto" : "colores ocultos"} · ${ocultasEnAlmacen} en almacén`
                  : `${ocultasSinStock} ${ocultasSinStock === 1 ? "color agotado oculto" : "colores agotados ocultos"}`}
              </span>
            )}
          </div>

          {/* Catálogo, la ruta secundaria: las categorías tienen ahora toda la fila. `scroll-px-24`: con el Tab, el navegador no corre
              la fila si la píldora asoma aunque sea 2 px por el borde, y quedaba enfocada sin verse (WCAG 2.4.11, auditoría /milimetro
              2026-11-16). Con 6 rem de margen la corre siempre que el centro de la píldora quede afuera (la más ancha mide 172 px). */}
          <div data-guia="vender.categorias" className="scroll-cayla -mx-1 mt-1 flex gap-2 overflow-x-auto px-1 pb-3 pt-1 scroll-px-24">
            {categorias.map((c, i) => (
              <button
                key={c}
                type="button"
                onClick={() => onCategoria(c)}
                disabled={bloqueado}
                aria-pressed={categoria === c}
                className="anim-entra pildora-cayla shrink-0"
                style={{ "--i": Math.min(i, 10) } as CSSProperties}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div ref={desplazable} className="pv-cat-aire pv-cat-scroll scroll-cayla min-h-0 flex-1 overflow-y-auto px-4 pb-5 sm:px-6">
        {/* Solo la grilla se colapsa con el botón de arriba. «Ventas de hoy» ya no vive aquí abajo: es la píldora
            «Hoy» de la cabecera (spike 2026-09-26). `@container`: las columnas dependen del ancho del catálogo, no de
            la pantalla — con el lateral abierto o cerrado, cada tarjeta mide lo mismo. */}
        <div id="venta-catalogo-grilla" data-guia="vender.resultados" className={`@container ${catalogoAbierto || buscando ? "" : "hidden sm:block"}`}>
        <TooltipProvider delayDuration={250}>
          {/* Una tarjeta por prenda (ADR-0323), foto cuadrada y de 2 a 5 columnas según el ancho del catálogo, no de la
              ventana: con el lateral abierto o cerrado, en una laptop o a 320 px, cada tarjeta mide parecido. */}
          <div className="pv-grilla grid grid-cols-2 gap-2.5 @md:grid-cols-3 @2xl:grid-cols-4 @4xl:grid-cols-5">
            {prendas.length === 0 && (
              <p className="col-span-full py-10 text-center text-sm text-tinta/60">
                {buscando ? `No encontramos «${term}» en ${ubicacionEtiqueta}` : soloConStock ? `Nada con stock en ${ubicacionEtiqueta}` : "No hay prendas"}
                {categoria === "Todo" ? "." : ` en ${categoria}.`}
              </p>
            )}
            {prendasVisibles.map((p, i) => (
              <TarjetaPrenda
                key={p.clave}
                prenda={p}
                indice={i}
                bloqueado={bloqueado}
                carrito={carrito}
                pulsoTope={topeTarjeta?.clave === p.clave ? topeTarjeta.pulso : null}
                onAgregar={onAgregar}
                onAbrir={onAbrirPrenda}
                etiquetaPrecioSede={etiquetaPrecioDeSede(ubicacionEtiqueta)}
                buscando={buscando}
                colorPedido={colorPedido[p.clave]}
              />
            ))}
          </div>
          {/* Centinela mudo: cuando entra a la vista, revela la próxima tanda (auditoría 2026-09-29).
              Sin tamaño propio — solo dispara el efecto de arriba — y no existe si ya se ve todo. */}
          {faltanMas && <div ref={centinelaRef} aria-hidden className="h-px" />}
        </TooltipProvider>
        </div>

      </div>
    </section>
  );
}
