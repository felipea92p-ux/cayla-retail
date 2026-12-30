"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { TONOS } from "@/components/MuestraEtiqueta";
import { estiloConocido } from "@/lib/etiqueta-grupos";
import { EtiquetasDeLaMatriz, ordenarEtiquetas, type EtiquetaMatriz } from "./EtiquetasDeLaMatriz";
import { Punto } from "@/components/alta-producto/ElegirColores";
import { RAYADO_FUERA } from "@/components/alta-producto/MatrizVariantes";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { Aviso } from "@/components/ui/Aviso";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { avisar } from "@/components/ui/Avisos";
import { useMargenObjetivo } from "@/components/ReglasDePrecio";
import { margenALaVista } from "@/lib/margen-a-la-vista";
import { soles } from "@/lib/compras-reglas";
import type { Rasgo } from "@/lib/margen-por-rasgos";
import { fondoDeColor } from "@/components/ui/MuestraColor";
import { limpiarPrecio } from "@/lib/tabla-alta-reglas";
import { costoEfectivo, textosCostoFijo, type CampoBloque, type FilaFicha } from "@/lib/variantes-ficha-reglas";
import type { AlcancePrecio } from "@/lib/precio-aqui-reglas";
import { anchoDeTallaPx, armarMatriz, etiquetaCambiada, rangoEnDosLineas, totalesMatriz, type Hueco } from "@/lib/matriz-ficha-reglas";
import { cuentaDeLaTalla, fraseCostoPrenda } from "@/lib/costo-tallas-reglas";
import { Ayuda } from "@/components/Ayuda";
import { EnlaceVer } from "@/components/ui/EnlaceVer";
import type { ContextoFicha } from "./piezas";
import type { StockFicha } from "./useStockFicha";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { tonosDeMezcla } from "@/lib/color-combinado";

// La matriz color × talla de Editar producto, con el diseño de «Unidades de hoy» de Nuevo producto (`MatrizCantidades`, Felipe
// 2026-10-02 noche): la misma tabla con cabecera, franja y punto del color, filas alternadas y la fila «Total» fija abajo.
// Desde el 2026-10-27 (ADR-0494, actividad 3) la pestaña «Unidades» es de SOLO LECTURA: cada número guardado lleva su candado y tocarlo abre
// «Ajustar stock» (Existencias). Solo una variante nueva, sin guardar, lleva la caja − N + de sus unidades de partida.
//
// Lo que Editar tiene y el alta no, sigue aquí: la pestaña «Etiquetas» (Precios y Costos por celda también los tiene el alta desde el
// 2026-10-10; aquí el costo sale solo si la cuenta lo ve, con el margen de cada talla debajo), «Cambiar en bloque» en Precios y Costos (`bloque`), la variante nueva marcada
// en ámbar punteado, el color que se toca para verlo en el panel, y la talla que faltó en un conteo (su «+» abre el ajuste de
// siempre, ADR-0291).
//
// Desde el 2026-10-03 (ADR-0313, act.) TODO se hace desde esta tabla: «Más de cada variante» desapareció. Cada color tiene un
// lápiz (corregirlo) y un tacho (quitarlo), la cabecera de una talla la corrige, y la pestaña «Etiquetas» pone o quita una
// etiqueta en una talla o en todas, con las etiquetas dibujadas como en Atributos DEBAJO de la tabla. Cada talla tiene también su
// lápiz y su tacho en la cabecera (quitarla de todos los colores, `quitarTalla`). Una celda «—» (esa
// combinación no se vende) se toca para agregarla (`comoLlenarHueco`): era lo único que la tabla no podía hacer.

/** Lo que ofrecen los dos botones de un color: corregirlo (lápiz; `null` si la base no sabe corregir) y quitarlo (tacho). */
export type BotonesDeColor = {
  corregir: { titulo: string; motivo: string | null; onClick: () => void } | null;
  quitar: { titulo: string; onClick: () => void };
};
//
// NADA de esta tabla se guarda solo: ni el stock ni el precio. Todo espera a «Revisar y guardar» (ADR-0257; el stock desde el
// 2026-10-02 noche, ADR-0313) y lo que cambió se ve en ámbar hasta guardarlo.

export type VistaMatriz = "unidades" | CampoBloque | "etiquetas";

/** En una terminal, la pestaña «Precios» escribe el precio de SU tienda (Felipe 2026-10-27: «que sea más simple, como en costos»). A qué
 *  alcanza lo escrito lo dice el selector: toda la prenda, un color o una talla (Felipe 2026-12-24). Las reglas: `lib/precio-aqui-reglas.ts`. */
export type PrecioAquiMatriz = {
  sede: string;
  alcance: AlcancePrecio;
  /** Las opciones que distinguen algo en esta prenda; vacío = no hay selector. */
  alcances: { clave: AlcancePrecio; etiqueta: string }[];
  onAlcance: (a: AlcancePrecio) => void;
  /** Lo que se ve en la celda de una talla guardada: lo escrito o, sin tocar, el precio al que vende hoy la tienda. */
  valor: (f: FilaFicha) => string;
  /** El precio de hoy si lo escrito lo cambia (la celda va en ámbar, como un costo cambiado); null si no cambia. */
  antes: (f: FilaFicha) => number | null;
  /** La talla de obsequio (S/ 0) no tiene precio por color ni por talla: se ve, no se escribe. */
  seEscribe: (f: FilaFicha) => boolean;
  onCambio: (f: FilaFicha, escrito: string) => void;
};

/** Qué cambia al escribir en una casilla, según el selector: en la bajada de la tabla y, corto, para el lector de pantalla. */
const QUE_CAMBIA: Record<AlcancePrecio, { bajada: string; corto: string }> = {
  toda: { bajada: "Escríbelo en cualquier casilla: cambia toda la prenda.", corto: "cambia toda la prenda" },
  color: { bajada: "Escríbelo en una casilla: cambian todas las tallas de ese color.", corto: "cambia todo el color" },
  talla: { bajada: "Escríbelo en una casilla: cambia esa talla en todos los colores.", corto: "cambia la talla en todos los colores" },
};

/** La columna de la derecha (Total, Precio, Costo, Llevan). */
const ANCHO_RESUMEN_PX = 60;
/** La columna Color nunca baja de lo que pide un nombre corto con su lápiz y su tacho (la tabla se desliza antes de apretarla). */
const ANCHO_COLOR_MIN_PX = 168;
/** Qué parte de la tabla es la columna Color: un tercio con pocas tallas, menos con muchas (no se come la pantalla). Depende SOLO de
 *  cuántas tallas hay, nunca de los colores ni de sus nombres: agregar un color no la mueve. (`clamp()` en un `<col>` no lo respeta
 *  el navegador: se probó, y la columna quedaba igual que las tallas.) */
function anchoColor(tallas: number): string {
  return tallas <= 3 ? "36%" : tallas <= 5 ? "30%" : "24%";
}
const TITULO_RESUMEN: Record<VistaMatriz, string> = { unidades: "Total", precio: "Precio", costo: "Costo", etiquetas: "Llevan" };


const texto = (n: string) => {
  const v = Number(n);
  if (!(v > 0)) return "—";
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
};

export function MatrizStockFicha({
  ctx,
  filas,
  stock,
  vista,
  onVista,
  bloque,
  colorActivo,
  onElegirColor,
  onVerColor,
  onCambioFila,
  onAjustar,
  etiquetas,
  avisoEtiquetas,
  onEtiqueta,
  botonesDeColor,
  onCorregirTalla,
  onQuitarTalla,
  huecos,
  precioAqui = null,
  rasgos = [],
  deshabilitado,
  freno,
}: {
  ctx: ContextoFicha;
  filas: FilaFicha[];
  stock: StockFicha;
  /** Qué se escribe en las celdas: unidades de hoy, precio o costo. */
  vista: VistaMatriz;
  onVista: (v: VistaMatriz) => void;
  /** «Cambiar en bloque», que va bajo las pestañas en Precios y Costos. */
  bloque?: ReactNode;
  colorActivo: string | null;
  onElegirColor: (c: string | null) => void;
  /** Al pasar el mouse por un color, el panel lo muestra (sin elegirlo). `undefined` = vuelve al elegido. */
  onVerColor: (c: string | null | undefined) => void;
  onCambioFila: (clave: string, cambio: Partial<Pick<FilaFicha, CampoBloque>>) => void;
  /** El candado de una talla guardada: abre «Ajustar stock» (la puerta a Existencias, ADR-0494). `etiqueta` es «S · Blanco». */
  onAjustar: (varianteId: string, etiqueta: string) => void;
  /** Las etiquetas que esta cuenta puede poner (sin las de descuento si no es líder). */
  etiquetas: readonly EtiquetaMatriz[];
  avisoEtiquetas?: string;
  /** Pone o quita una etiqueta en esas variantes; sin `claves`, en todas las activas. */
  onEtiqueta: (etiquetaId: string, poner: boolean, claves?: string[]) => void;
  /** El lápiz y el tacho de cada color. */
  botonesDeColor: (color: string | null) => BotonesDeColor;
  /** Corregir una talla desde su cabecera; `null` = no se ofrece (la base todavía no sabe, o no hay permiso). */
  onCorregirTalla: ((talla: string | null) => void) | null;
  /** El tacho de la cabecera de una talla: deja de venderse en todos los colores (`quitarTalla`); se deshace hasta guardar. */
  onQuitarTalla: (talla: string | null) => void;
  /** La celda «—» (esa combinación no se vende): qué pasaría al tocarla y cómo se agrega (`comoLlenarHueco`). */
  huecos: { como: (color: string | null, talla: string | null) => Hueco; onLlenar: (color: string | null, talla: string | null) => void };
  /** En una terminal: el precio de su tienda se escribe en la tabla (`PrecioAquiMatriz`). */
  precioAqui?: PrecioAquiMatriz | null;
  /** Lo que la prenda tiene en efecto (ADR-0700): sube el margen objetivo con que se mide cada talla. */
  rasgos?: readonly Rasgo[];
  deshabilitado: boolean;
  /** Para el botón que sigue de la pantalla (`useCantidadEscrita`): que no se lleve lo que acaba de rechazarse sin que se lea. */
  freno?: Ref<() => boolean>;
}) {
  const n = ctx.nombres;
  const objetivo = useMargenObjetivo(rasgos);
  const m = armarMatriz(filas, n);
  const numero = (f: FilaFicha) => (f.id && f.guardada ? stock.numero(f.id) : stock.numeroNueva(f.clave));
  const totales = totalesMatriz(m, numero);
  const [tocadas, setTocadas] = useState<ReadonlySet<string>>(new Set());
  // Las unidades de partida SE SELLAN al guardar (ADR-0494): la variante que era nueva y ya está guardada cambia su caja por el candado,
  // con un destello de una sola vez. Se sabe porque en la pintada anterior su clave era de una fila sin guardar.
  const eranNuevas = useRef<ReadonlySet<string>>(new Set());
  const [selladas, setSelladas] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const recien = filas.filter((f) => f.guardada && eranNuevas.current.has(f.clave)).map((f) => f.clave);
    eranNuevas.current = new Set(filas.filter((f) => !f.guardada).map((f) => f.clave));
    if (recien.length === 0) return;
    setSelladas((a) => new Set([...a, ...recien]));
    const t = window.setTimeout(() => setSelladas(new Set()), 1400);
    return () => window.clearTimeout(t);
  }, [filas]);
  // Lo que se está escribiendo en una celda de unidades (puede quedar vacío un instante); al salir, la celda vuelve a su número.
  const escrita = useCantidadEscrita(undefined, freno);
  const relojes = useRef(new Map<string, number>());
  // La etiqueta que se está poniendo o quitando en la pestaña «Etiquetas». Si ya no se ofrece, la primera.
  const [etiquetaPedida, setEtiquetaPedida] = useState<string | null>(null);
  const etiquetaElegida = etiquetas.some((e) => e.valor === etiquetaPedida) ? etiquetaPedida : (ordenarEtiquetas(etiquetas)[0]?.valor ?? null);
  const textoEtiqueta = (id: string) => etiquetas.find((e) => e.valor === id)?.texto ?? null;
  // La celda que lleva la etiqueta se pinta con el tono de su grupo (el mismo de su dibujo): se reconoce de un vistazo.
  const estiloElegida = estiloConocido(etiquetas.find((e) => e.valor === etiquetaElegida)?.estilo ?? "neutral");
  const acentoElegida = TONOS[estiloElegida].acento;
  // Al abrir «Etiquetas», la tabla y las tarjetas de abajo quedan a la vista (Felipe: «que se pueda apreciar bien»).
  const raiz = useRef<HTMLDivElement>(null);
  function cambiarVista(v: VistaMatriz) {
    onVista(v);
    if (v !== "etiquetas" || vista === "etiquetas") return;
    const quieto = prefiereQuieto();
    window.setTimeout(() => raiz.current?.scrollIntoView({ behavior: quieto ? "auto" : "smooth", block: "start" }), 40);
  }

  useEffect(() => {
    const r = relojes.current;
    return () => r.forEach((t) => window.clearTimeout(t));
  }, []);

  function destellar(claves: string[]) {
    setTocadas((a) => new Set([...a, ...claves]));
    for (const c of claves) {
      window.clearTimeout(relojes.current.get(c));
      relojes.current.set(
        c,
        window.setTimeout(() => setTocadas((a) => new Set([...a].filter((x) => x !== c))), 480)
      );
    }
  }

  /** Solo una variante NUEVA (sin guardar) lleva − y +: sus unidades de partida. Una guardada tiene candado (`celdaUnidades`). */
  function paso(f: FilaFicha, p: 1 | -1) {
    escrita.olvidar();
    stock.pasoNueva(f.clave, p);
    destellar([f.clave]);
  }

  const enUnidades = vista === "unidades";
  const enEtiquetas = vista === "etiquetas";
  // La columna de la derecha está en TODAS las pestañas (Felipe 2026-10-03: «debe estar todo en el mismo lugar»): si apareciera solo
  // en «Unidades de hoy», cambiar de pestaña correría las tallas. Cada pestaña pone ahí lo suyo (`resumenDeFila`).
  const conColumnaTotal = m.tallas.length > 1;
  const conFilaTotal = enUnidades && m.colores.length > 1;
  const pestanas: [VistaMatriz, string][] = [
    ["unidades", "Unidades"],
    ["precio", "Precios"],
    ...(ctx.veCosto ? ([["costo", "Costos"]] as [VistaMatriz, string][]) : []),
    ["etiquetas", "Insignias"],
  ];
  // Angosta, cada talla mide lo que pide el nombre más largo con su lápiz (80 px si son cortos): nada se sale de la cabecera.
  const anchoTalla = anchoDeTallaPx(m.tallas.map((t) => n.talla(t) || "Única"));
  const nombreElegida = etiquetaElegida ? textoEtiqueta(etiquetaElegida) : null;
  // Todos los costos vienen de compras: en «Costos» no hay nada que escribir, ni de a una ni en bloque.
  const activas = filas.filter((f) => f.activo);
  const costosTodosFijos = activas.length > 0 && activas.every((f) => f.costoFijo);
  // Una terminal no cambia el precio de la prenda (vale en todas las tiendas): en sus tallas guardadas escribe el de SU tienda
  // (`precioAqui`), y «Cambiar en bloque» no sale: en su lugar va el selector de alcance.
  const precioFijo = ctx.precioFijoEn != null;

  /** Lo que dice la columna de la derecha en la fila de un color, según la pestaña. Precio y costo, sin «S/» y en dos líneas si
   *  varían («45» / «a 48»): la columna mide 60 px y «S/ 45–48» se cortaba (Short Sohanna, 2026-11-07). */
  function resumenDeFila(c: string | null, delColor: readonly FilaFicha[]): ReactNode {
    if (enUnidades) return stock.cargando ? "…" : String(totales.porColor.get(c) || "");
    if (enEtiquetas) {
      if (!etiquetaElegida) return "";
      return `${delColor.filter((f) => f.etiquetaIds.includes(etiquetaElegida)).length}/${delColor.length}`;
    }
    const montos = delColor
      .map((f) => Number(vista === "precio" ? (precioAqui && f.guardada ? precioAqui.valor(f) : f.precio) : f.costo))
      .filter((x) => x > 0);
    if (montos.length === 0) return "—";
    const r = rangoEnDosLineas(montos);
    return (
      <span className="flex flex-col leading-tight" title={r.hasta ? `De ${r.desde} ${r.hasta}` : undefined}>
        <span>{r.desde}</span>
        {r.hasta && <span>{r.hasta}</span>}
      </span>
    );
  }
  // Costos (ADR-0631): cuánto cuesta hoy cada prenda, la misma cifra del Historial ▸ Costo. Sin compras, o sin permiso, no se dice.
  const costoPrenda = ctx.costo?.prenda ? fraseCostoPrenda(ctx.costo.prenda) : null;

  if (m.colores.length === 0) return <p className="text-sm text-taupe">Esta prenda no tiene variantes activas. Agrega un color.</p>;

  return (
    <div className="scroll-mt-4 space-y-2" ref={raiz}>
      {/* La misma tabla con otro dato a la vista: el segmento de modo del sistema (ADR-0358). Angosto, ocupa todo el ancho. */}
      <div data-guia="editar.vistas">
      <SegmentoDeslizante
        forma="modo"
        etiqueta="Qué se escribe en la tabla"
        valor={vista}
        onCambio={(v) => cambiarVista(v as VistaMatriz)}
        opciones={pestanas.map(([v, t]) => ({ clave: v, etiqueta: t, guia: `editar.vista-${v}` }))}
        // Las cuatro palabras tienen que caber DENTRO del pozo también en un celular chico: con 6 px de aire fijo por lado pedían 290 px
        // y en una tarjeta de 316 (un teléfono de 350) «Insignias» se salía 8 px. Angosto, el aire mínimo es de 2 px y lo que sobra se
        // reparte solo entre las cuatro (`flex-auto`): a 350 px quedan 20 px de holgura, por si la letra tarda en cargar. Bajo 300 px
        // de tarjeta (un teléfono de 320) baja también el espaciado de las versalitas. Medido a 320, 350, 360 y 375 px de pantalla.
        className="w-full @lg:w-auto [&>button]:min-w-0 [&>button]:flex-auto [&>button]:justify-center [&>button]:px-0.5 @max-[299px]:[&>button]:tracking-[0.06em] @lg:[&>button]:flex-none @lg:[&>button]:px-3"
      />
      </div>

      {/* Las bajadas apiladas en la misma celda de grid: la más larga fija el alto, y cambiar de pestaña no mueve la tabla (ADR-0185). */}
      <div className="grid text-xs text-taupe">
        <p className={`col-start-1 row-start-1 ${enUnidades ? "" : "invisible"}`} aria-hidden={!enUnidades}>
          Lo que hay hoy en esta sede.{stock.puedeAjustar ? " Cada número tiene candado: tócalo para ajustar el stock en Existencias." : ""}{" "}
          <span className="text-tinta/45">—</span> = no existe: tócala para agregarla.
        </p>
        <p className={`col-start-1 row-start-1 ${vista === "precio" ? "" : "invisible"}`} aria-hidden={vista !== "precio"}>
          {precioFijo
            ? precioAqui
              ? `El precio al que se vende en ${precioAqui.sede}.${precioAqui.alcances.length > 0 ? ` ${QUE_CAMBIA[precioAqui.alcance].bajada}` : ""}`
              : "El precio de la prenda vale en todas las tiendas: desde esta terminal se ve, no se cambia."
            : "Escribe el precio de cada talla, o cambia varias de una vez aquí abajo. Lo que cambió se ve en ámbar hasta guardarlo."}
        </p>
        <div className={`col-start-1 row-start-1 space-y-1 ${vista === "costo" ? "" : "invisible"}`} aria-hidden={vista !== "costo"}>
          {costoPrenda && (
            // Una sola frase que corre (no piezas que se parten en renglones): la cifra, lo que la explica y el enlace al final.
            <p data-guia="editar.costo-prenda" className="text-sm text-taupe">
              {costoPrenda.cifra && (
                <>
                  <span className="text-tinta/80">Cada prenda te cuesta hoy </span>
                  <span className="font-semibold tabular-nums text-tinta">{costoPrenda.cifra}</span>
                  {" · "}
                </>
              )}
              {costoPrenda.detalle}
              {ctx.productoId && (
                <>
                  {" "}
                  <EnlaceVer href={`/productos/${ctx.productoId}/historial?ver=costo`} className="ml-1 align-baseline">
                    Ver la historia del costo
                  </EnlaceVer>
                </>
              )}
            </p>
          )}
          <p>
            {costosTodosFijos ? "El costo de cada talla, con su margen debajo. " : "Escribe el costo de cada talla; debajo, el margen. "}
            {filas.some((f) => f.activo && f.costoFijo) ? textosCostoFijo(ctx.costoSinComprobar).nota : ""}
          </p>
        </div>
        <p className={`col-start-1 row-start-1 ${enEtiquetas ? "" : "invisible"}`} aria-hidden={!enEtiquetas}>
          Elige una etiqueta abajo y toca cada talla para ponérsela o quitársela (✓ = la lleva), o ponla en todas. Se guarda con «Revisar y guardar».
        </p>
      </div>

      {stock.fallaLectura && (
        <p role="alert" className="flex flex-wrap items-center gap-x-2 text-xs text-ambar-profundo">
          No se pudo leer el stock de esta sede: las tallas siguen en «…».
          <button type="button" onClick={stock.recargar} className="btn-cayla btn-enlace text-xs leading-tight">
            Reintentar
          </button>
        </p>
      )}

      {/* Oculto en «Unidades de hoy», pero montado: un monto escrito y no aplicado no se pierde al cambiar de pestaña. */}
      {bloque && <div hidden={enUnidades || enEtiquetas || (vista === "costo" && costosTodosFijos) || (vista === "precio" && precioFijo)}>{bloque}</div>}

      {/* A qué alcanza el precio que se escribe (Felipe 2026-12-24): donde el líder tiene «Cambiar en bloque». El mismo segmento de las
          pestañas de arriba, con su frase delante para que no se lea como otra fila de pestañas. */}
      {vista === "precio" && precioFijo && precioAqui && precioAqui.alcances.length > 0 && (
        <div data-guia="editar.alcance-precio" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pb-1">
          <span className="text-sm text-secundario">Cambiar el precio de</span>
          <SegmentoDeslizante
            forma="modo"
            etiqueta="A qué cambia el precio que escribes"
            valor={precioAqui.alcance}
            onCambio={(a) => precioAqui.onAlcance(a as AlcancePrecio)}
            opciones={precioAqui.alcances}
            className="w-full @lg:w-auto [&>button]:min-w-0 [&>button]:flex-auto [&>button]:justify-center [&>button]:px-0.5 @max-[299px]:[&>button]:tracking-[0.06em] @lg:[&>button]:flex-none @lg:[&>button]:px-3"
          />
        </div>
      )}

      <div className="max-h-[min(520px,60dvh)] overflow-auto overscroll-x-contain rounded-xl border border-sand bg-papel">
        {/* Columnas de ancho FIJO (table-fixed + colgroup): agregar un color de nombre largo («Gris perla · nueva») o cambiar de
            pestaña no corre las tallas. El color tiene su ancho y su nombre se corta con «…»; las tallas se reparten lo que queda,
            y en una pantalla angosta la tabla no se aprieta: se desliza de lado (el mínimo de abajo), con el color fijo a la izquierda. */}
        <table
          className="w-full table-fixed border-separate border-spacing-0 text-xs"
          style={{ minWidth: ANCHO_COLOR_MIN_PX + m.tallas.length * anchoTalla + (conColumnaTotal ? ANCHO_RESUMEN_PX : 0) }}
          id="matriz-variantes"
        >
          {/* Desde `@lg` el color es una parte fija de la tabla (`anchoColor`). En una tarjeta angosta (celular) las tallas miden
              su mínimo y el color se queda con el resto, que el `minWidth` de la tabla garantiza ≥ 168 px: con un 36 % fijo, a 375 px
              y una sola talla la columna medía 110 px y el lápiz y el tacho dejaban el nombre en una letra (revisión 2026-10-03). */}
          <colgroup>
            <col className="@lg:w-(--ancho-color)" style={{ "--ancho-color": anchoColor(m.tallas.length) } as CSSProperties} />
            {m.tallas.map((t) => (
              <col key={t ?? "sin-talla"} className="w-(--ancho-talla) @lg:w-auto" style={{ "--ancho-talla": `${anchoTalla}px` } as CSSProperties} />
            ))}
            {conColumnaTotal && <col style={{ width: `${ANCHO_RESUMEN_PX}px` }} />}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-[3] whitespace-nowrap border-r border-sand vd-pegado py-2 pl-2 pr-2 text-left text-xs font-semibold text-tinta @lg:pl-3.5">
                Color
              </th>
              {m.tallas.map((t) => {
                const nombreTalla = n.talla(t) || "Única";
                // Todas sus variantes son nuevas: se marca «nueva» como un color recién agregado, y quitarla no deja nada pendiente.
                const tallaNueva = filas.filter((f) => f.activo && f.tallaId === t).every((f) => !f.guardada);
                const quitarTitulo = tallaNueva
                  ? `Quitar la talla ${nombreTalla} (recién agregada)`
                  : `Quitar la talla ${nombreTalla}: deja de venderse en todos los colores al guardar`;
                return (
                  <th key={t ?? "sin-talla"} scope="col" className="sticky top-0 z-[2] vd-pegado px-1 py-1.5 text-center text-xs font-semibold tabular-nums text-tinta @lg:px-1.5">
                    {/* El nombre (con su lápiz, si se puede corregir) y el tacho, como la fila de un color. En una columna angosta el tacho
                        baja a una segunda línea en vez de empujar la tabla, y un nombre que ni así cabe se corta con «…»: nada sale de la celda. */}
                    <span className="flex flex-wrap items-center justify-center gap-x-1 gap-y-0.5">
                      <span className="flex min-w-0 max-w-full flex-col items-center leading-tight">
                        {onCorregirTalla ? (
                          <button
                            type="button"
                            disabled={deshabilitado}
                            aria-haspopup="dialog"
                            data-guia="editar.corregir-talla"
                            title={`Corregir la talla ${nombreTalla}, si se registró mal`}
                            onClick={() => onCorregirTalla(t)}
                            className="group inline-flex min-w-0 max-w-full items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 transition-colors hover:bg-papel disabled:pointer-events-none"
                          >
                            <span className="min-w-0 truncate">{nombreTalla}</span>
                            <Pencil aria-hidden className="h-3 w-3 shrink-0 text-tinta/30 transition-colors group-hover:text-tinta/70" />
                          </button>
                        ) : (
                          <span className="max-w-full truncate px-1.5 py-0.5" title={nombreTalla}>
                            {nombreTalla}
                          </span>
                        )}
                        {tallaNueva && <span className="text-xs font-bold uppercase tracking-wide text-ambar-profundo">nueva</span>}
                      </span>
                      <button
                        type="button"
                        aria-label={quitarTitulo}
                        title={quitarTitulo}
                        disabled={deshabilitado}
                        onClick={() => onQuitarTalla(t)}
                        data-talla={nombreTalla}
                        className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-rojo-profundo/25 bg-papel text-rojo-profundo transition-colors duration-(--t-resp) ease-cayla hover:border-rojo-profundo hover:bg-rojo-profundo/[0.07] disabled:opacity-40"
                      >
                        <Trash2 aria-hidden className="h-3 w-3" />
                      </button>
                    </span>
                  </th>
                );
              })}
              {conColumnaTotal && (
                <th scope="col" className="sticky top-0 z-[2] whitespace-nowrap border-l border-sand vd-pegado px-1 py-2 text-center text-xs font-semibold text-taupe">
                  {TITULO_RESUMEN[vista]}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {m.colores.map((c, i) => {
              const delColor = filas.filter((f) => f.activo && f.colorCodigo === c);
              const esNuevo = delColor.every((f) => !f.guardada);
              const color = ctx.colores.find((x) => x.codigo === c);
              const nombreColor = n.color(c);
              // La franja y la zebra de la tabla del alta (maqueta B de docs/maquetas/matriz-color-identificacion-2026-10/): no se
              // pierde la fila de vista al mirar de lejos, y el anillo interior hace legible incluso un blanco o un crema.
              const conZebra = i % 2 === 1;
              const franja = color ? fondoDeColor(color.hex, color.familiaColor, color.tipo) : "var(--color-sand)";
              const fondoFila = conZebra ? "vd-pegado-cebra" : "bg-papel";
              return (
                <tr key={c ?? "sin-color"} id={`matriz-color-${c ?? "sin-color"}`} className={esNuevo ? "taller-fila-nueva" : undefined}>
                  <th
                    scope="row"
                    className={`sticky left-0 z-[1] relative overflow-hidden border-r border-t border-sand py-1.5 pl-3 pr-1.5 text-left text-xs font-semibold text-tinta @lg:py-2 @lg:pl-3.5 @lg:pr-2 @lg:text-detalle ${fondoFila}`}
                  >
                    <span aria-hidden className="absolute inset-y-0 left-0 w-[5px] shadow-[inset_-1px_0_0_0_color-mix(in_srgb,var(--color-tinta)_18%,transparent)]" style={{ background: franja }} />
                    <span className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      aria-pressed={c === colorActivo}
                      title={`Ver ${nombreColor} en el panel`}
                      onClick={() => onElegirColor(c)}
                      onMouseEnter={() => onVerColor(c)}
                      onMouseLeave={() => onVerColor(undefined)}
                      className="-ml-1 flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-left transition-colors vd-pasa aria-pressed:[background:var(--gota-marca)]"
                    >
                      {color ? <Punto hex={color.hex} familia={color.familiaColor} tipo={color.tipo} tonos={tonosDeMezcla(color, new Map(ctx.colores.map((x) => [x.codigo, x])))} /> : <Punto hex={null} />}
                      {/* «nueva» va DEBAJO del nombre: al lado le quitaba espacio y «Azul eléctrico» salía cortado. */}
                      <span className="flex min-w-0 flex-col leading-tight">
                        <span className="truncate" title={nombreColor}>
                          {nombreColor}
                        </span>
                        {esNuevo && <span className="text-xs font-bold uppercase tracking-wide text-ambar-profundo">nueva</span>}
                      </span>
                    </button>
                    {botonesColor(botonesDeColor(c), nombreColor)}
                    </span>
                  </th>
                  {m.tallas.map((t) => {
                    const f = m.celda(c, t);
                    if (!f) {
                      return (
                        <td key={t ?? "x"} className={`border-t border-sand p-0 ${fondoFila}`}>
                          {celdaHueco(c, t, nombreColor)}
                        </td>
                      );
                    }
                    const etiqueta = `${nombreColor} en ${n.talla(t) || "Única"}`;
                    return (
                      <td key={f.clave} className={`border-t border-sand p-0 ${fondoFila}`}>
                        {/* En Costos la celda lleva dos pisos (la caja y su margen). Angosta, la fila crece lo que pidan: con el dedo la caja
                            es más alta y el «52 %» se montaba sobre la fila de abajo (2026-11-17). Desde `@lg` caben en los 52 px de siempre,
                            y cambiar de pestaña no mueve las filas. */}
                        <span
                          className={`flex items-center justify-center px-0.5 ${
                            vista === "costo" && ctx.veCosto ? "min-h-12 flex-col gap-0.5 py-1 @lg:h-[52px] @lg:gap-px @lg:py-0" : "h-12 @lg:h-[52px]"
                          }`}
                        >
                          {enUnidades ? celdaUnidades(f, etiqueta) : enEtiquetas ? celdaEtiqueta(f, etiqueta) : celdaDinero(f, etiqueta, vista)}
                        </span>
                      </td>
                    );
                  })}
                  {conColumnaTotal && (
                    <td className={`truncate border-l border-t border-sand px-1 text-center text-xs tabular-nums text-taupe ${fondoFila}`}>
                      {resumenDeFila(c, delColor)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          {conFilaTotal && (
            <tfoot>
              <tr>
                <th scope="row" className="sticky bottom-0 left-0 z-[2] border-r border-t border-sand vd-pegado py-2 pl-2 pr-2 text-left text-xs font-semibold text-tinta @lg:pl-3.5">
                  Total
                </th>
                {m.tallas.map((t) => (
                  <td key={t ?? "sin-talla"} className="sticky bottom-0 z-[1] border-t border-sand vd-pegado px-1 py-2 text-center text-xs font-semibold tabular-nums text-tinta">
                    {stock.cargando ? "…" : totales.porTalla.get(t) || ""}
                  </td>
                ))}
                {conColumnaTotal && (
                  <td className="sticky bottom-0 z-[1] border-l border-t border-sand vd-pegado px-1 py-2 text-center font-semibold tabular-nums text-tinta">
                    {stock.cargando ? "…" : totales.total}
                  </td>
                )}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* También en las otras pestañas: si se esconde, el freno del botón detendría un clic sin decir por qué. */}
      {escrita.problema && (
        <Aviso tono="atencion" chico>
          {escrita.problema}
        </Aviso>
      )}

      {enEtiquetas && (
        <EtiquetasDeLaMatriz
          etiquetas={etiquetas}
          filas={filas}
          elegida={etiquetaElegida}
          onElegir={setEtiquetaPedida}
          onEnTodas={(poner) => etiquetaElegida && onEtiqueta(etiquetaElegida, poner)}
          avisoEtiquetas={avisoEtiquetas}
          deshabilitado={deshabilitado}
        />
      )}
    </div>
  );

  /** El lápiz (corregir el color, si se registró mal) y el tacho (quitarlo) de una fila. Un lápiz bloqueado (ya se vendió y
   *  no eres líder) no se apaga en silencio: al tocarlo dice por qué (un `title` no llega al celular). */
  function botonesColor(b: BotonesDeColor, nombreColor: string) {
    return (
      <span className="flex shrink-0 items-center gap-1">
        {b.corregir && (
          <button
            type="button"
            aria-label={b.corregir.titulo}
            title={b.corregir.motivo ?? b.corregir.titulo}
            aria-disabled={!!b.corregir.motivo || undefined}
            disabled={deshabilitado}
            onClick={() => (b.corregir!.motivo ? avisar.error(b.corregir!.motivo) : b.corregir!.onClick())}
            className="grid h-7 w-7 place-items-center rounded-lg border border-tinta/15 bg-papel text-tinta/60 transition-colors duration-(--t-resp) ease-cayla hover:border-tinta/45 hover:text-tinta disabled:opacity-40 aria-disabled:opacity-45"
          >
            <Pencil aria-hidden className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          aria-label={b.quitar.titulo}
          title={b.quitar.titulo}
          disabled={deshabilitado}
          onClick={b.quitar.onClick}
          data-color={nombreColor}
          className="grid h-7 w-7 place-items-center rounded-lg border border-rojo-profundo/25 bg-papel text-rojo-profundo transition-colors duration-(--t-resp) ease-cayla hover:border-rojo-profundo hover:bg-rojo-profundo/[0.07] disabled:opacity-40"
        >
          <Trash2 aria-hidden className="h-3.5 w-3.5" />
        </button>
      </span>
    );
  }

  /** La celda «—»: esa combinación no se vende. Si se puede, tocarla la agrega (nueva en 0, o la que existió desactivada vuelve);
   *  si no, dice por qué al tocarla (un `title` no llega al celular). Mide lo mismo que una celda con stepper: nada se corre. */
  function celdaHueco(c: string | null, t: string | null, nombreColor: string) {
    const h = huecos.como(c, t);
    const donde = `${nombreColor} en ${n.talla(t) || "Única"}`;
    const titulo = h.puede
      ? h.queHace === "reactiva"
        ? `${donde} existió y está desactivada: tócala para que vuelva a venderse (se guarda con «Revisar y guardar»)`
        : `${donde} no existe: tócala para agregarla (nace en 0 y se guarda con «Revisar y guardar»)`
      : h.motivo;
    return (
      <button
        type="button"
        aria-label={h.puede ? `Agregar ${donde}` : `${donde} no existe. ${h.motivo}`}
        aria-disabled={!h.puede || undefined}
        title={titulo}
        disabled={deshabilitado}
        onClick={() => (h.puede ? huecos.onLlenar(c, t) : avisar.error(h.motivo))}
        className={`group flex h-12 w-full items-center justify-center text-tinta/25 transition-colors duration-(--t-resp) ease-cayla @lg:h-[52px] ${RAYADO_FUERA} ${
          h.puede ? "vd-pasa hover:text-tinta focus-visible:text-tinta" : "cursor-help"
        } disabled:pointer-events-none`}
      >
        <span aria-hidden className={h.puede ? "group-hover:hidden group-focus-visible:hidden" : ""}>
          —
        </span>
        {h.puede && (
          <span aria-hidden className="hidden items-center gap-1 text-xs font-semibold group-hover:inline-flex group-focus-visible:inline-flex">
            <Plus className="h-3 w-3" />
            {h.queHace === "reactiva" ? "Volver" : "Agregar"}
          </span>
        )}
      </button>
    );
  }

  /** La celda de unidades. Una talla GUARDADA es un número con candado: tocarlo abre «Ajustar stock» (ADR-0494). Una variante NUEVA
   *  lleva la caja − N + de sus unidades de partida: se escriben una sola vez, antes de guardar. */
  function celdaUnidades(f: FilaFicha, etiqueta: string) {
    const guardada = !!(f.id && f.guardada);
    const u = numero(f);
    // Mientras llega el stock de la base, «…»: un 0 de relleno se lee como «no hay nada» (Felipe, 2026-10-02).
    const esperando = guardada && stock.cargando;
    // Sin «Ajustar stock» se ve el número, sin candado ni caja. Una variante nueva también: nace en 0 y no se le puede poner stock inicial
    // (la carga es un ajuste: `cargarNuevas` no podría hacerla y se perdería en silencio).
    if (!stock.puedeAjustar) {
      return (
        <span
          className="px-2 text-sm tabular-nums text-tinta"
          title={guardada ? "Tu rol ve el stock; para ajustarlo hace falta el módulo «Ajustar stock»" : "Nace sin unidades: para cargarlas hace falta el módulo «Ajustar stock»"}
        >
          {esperando ? "…" : u}
        </span>
      );
    }
    if (guardada) {
      const abrir = () => onAjustar(f.id!, etiqueta);
      return (
        <PasoCantidad
          tamano="celda"
          sinTab
          className="matriz-paso cursor-pointer"
          data-candado="true"
          data-sellada={selladas.has(f.clave) || undefined}
          title="Tiene candado: el stock se ajusta en Existencias"
          onClick={abrir}
          menos={{ onClick: () => {}, bloqueado: true, etiqueta: `Ajustar stock de ${etiqueta}` }}
          mas={{ onClick: () => {}, bloqueado: true, etiqueta: `Ajustar stock de ${etiqueta}` }}
        >
          <span className="inline-flex items-center justify-center gap-1">
            {esperando ? "…" : u}
            <Lock aria-hidden className="candado-sellado h-3 w-3 text-taupe" />
          </span>
        </PasoCantidad>
      );
    }
    const invalida = escrita.invalida(f.clave);
    return (
      <PasoCantidad
        tamano="celda"
        sinTab
        tono={invalida ? "error" : undefined}
        className="matriz-paso"
        data-tocada={tocadas.has(f.clave) || undefined}
        data-cambiada={u > 0 || undefined}
        data-nueva
        title="Unidades de partida: entran como stock inicial al guardar. Después, el stock se ajusta en Existencias"
        menos={{ onClick: () => paso(f, -1), deshabilitado: deshabilitado || u <= 0, etiqueta: `Restar a ${etiqueta}` }}
        mas={{ onClick: () => paso(f, 1), deshabilitado, etiqueta: `Sumar a ${etiqueta}` }}
        campo={{
          type: "text",
          inputMode: "numeric",
          pattern: "[0-9]*",
          maxLength: 7,
          autoComplete: "off",
          "aria-label": `Con cuántas unidades nace ${etiqueta}`,
          "aria-invalid": invalida || undefined,
          placeholder: "0", // sugerir-fijo: una cantidad vacía es cero, sea cual sea la prenda
          value: escrita.texto(f.clave) ?? String(u),
          disabled: deshabilitado,
          // Vacía mientras se escribe no cambia el número: al salir de la celda vuelve a verse.
          onChange: (e) =>
            escrita.escribir(f.clave, e.target.value, String(u), (v) => {
              if (v !== "") stock.fijarNueva(f.clave, Number(v));
            }),
          onFocus: (e) => {
            escrita.empezar(f.clave, String(u));
            e.currentTarget.select();
          },
          onBlur: () => escrita.terminar(f.clave),
          // El «0» de una celda vacía es un fantasma a propósito (25 %), como en Nuevo producto.
          className: `@lg:w-9 placeholder:text-tinta/25 ${u > 0 ? "text-ambar-profundo" : ""}`,
        }}
      />
    );
  }

  /** ✓ si la variante lleva la etiqueta elegida; tocarla se la pone o se la quita (en ámbar si cambió contra lo guardado). */
  function celdaEtiqueta(f: FilaFicha, etiqueta: string) {
    if (!etiquetaElegida) return <span className="text-tinta/30">—</span>;
    const lleva = f.etiquetaIds.includes(etiquetaElegida);
    const cambiada = etiquetaCambiada(f, etiquetaElegida);
    const todas = f.etiquetaIds.map(textoEtiqueta).filter(Boolean).join(", ");
    return (
      <button
        type="button"
        aria-pressed={lleva}
        aria-label={`${nombreElegida} en ${etiqueta}`}
        title={`${etiqueta}: ${todas ? `lleva ${todas}` : "sin etiquetas"}${cambiada ? " · se guarda con «Revisar y guardar»" : ""}`}
        disabled={deshabilitado}
        onClick={() => onEtiqueta(etiquetaElegida, !lleva, [f.clave])}
        data-cambiada={cambiada || undefined}
        style={lleva ? { backgroundColor: acentoElegida, borderColor: acentoElegida } : undefined}
        className={`grid h-8 w-8 place-items-center rounded-sm border text-xs font-semibold transition-[background-color,border-color,transform] duration-(--t-cambio) ease-cayla active:scale-95 disabled:opacity-40 motion-reduce:transition-none ${
          lleva ? "text-crema hover:opacity-90" : "border-borde-control vd-gota text-transparent hover:border-taupe"
        } ${cambiada ? "ring-2 ring-ambar ring-offset-1 ring-offset-papel" : ""} ${f.guardada ? "" : "outline-[1.5px] outline-dashed outline-offset-2 outline-ambar"}`}
      >
        ✓
      </button>
    );
  }

  /** El margen bajo el costo (en Costos), con la cuenta única (ADR-0668): rojo profundo si se pierde, ámbar si queda bajo el objetivo de
   *  la prenda (base + lo que tiene, ADR-0700). */
  function margenBajo(f: FilaFicha) {
    const m = margenALaVista(costoEfectivo(f), f.precio, objetivo);
    return (
      <span
        className={`text-xs leading-none tabular-nums ${m?.tono === "pierdes" ? "text-rojo-profundo" : m?.tono === "bajo" ? "text-ambar-profundo" : "text-taupe"}`}
        title={
          m?.tono === "pierdes"
            ? "Con este precio se pierde dinero en cada venta"
            : m?.tono === "bajo" && m.objetivo !== null
              ? `Bajo tu objetivo de ${objetivo} %: sube a ${soles(m.objetivo)}`
              : "Margen"
        }
      >
        {m === null ? "—" : `${m.pct.toFixed(0)} %`}
      </span>
    );
  }

  /** La caja de precio o de costo de la celda (en ámbar si cambió). Un costo que viene de Compras se ve, no se corrige. */
  function celdaDinero(f: FilaFicha, etiqueta: string, campo: CampoBloque) {
    const valor = campo === "precio" ? f.precio : f.costo;
    const antes = f.guardada ? (campo === "precio" ? f.guardada.precio : f.guardada.costo) : null;
    const cambiado = antes !== null && Number(antes) !== Number(valor);
    if (campo === "precio" && precioFijo && f.guardada && precioAqui?.seEscribe(f)) {
      const antesAqui = precioAqui.antes(f);
      return (
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          id={`producto-variante-${f.clave}-precio`}
          aria-label={`Precio de ${etiqueta}, en ${precioAqui.sede}${precioAqui.alcances.length > 0 ? ` (${QUE_CAMBIA[precioAqui.alcance].corto})` : ""}`}
          value={precioAqui.valor(f)}
          disabled={deshabilitado}
          title={antesAqui !== null ? `Antes S/\u00a0${texto(String(antesAqui))}. Se guarda con «Revisar y guardar».` : undefined}
          onChange={(e) => precioAqui.onCambio(f, limpiarPrecio(e.target.value))}
          onFocus={(e) => e.currentTarget.select()}
          className={`w-[58px] rounded-sm border border-borde-control vd-hundido px-0.5 py-1.5 text-center text-xs tabular-nums outline-none focus:border-taupe focus:bg-papel @lg:w-[66px] ${
            antesAqui !== null ? "font-semibold text-ambar-profundo" : "text-tinta"
          }`}
        />
      );
    }
    if (campo === "precio" && precioFijo && f.guardada) {
      return (
        <span className="px-1 text-xs tabular-nums text-tinta" title="El precio de la prenda vale en todas las tiendas: desde una terminal no se cambia">
          {texto(valor)}
        </span>
      );
    }
    if (campo === "costo" && f.costoFijo) {
      // El «?» dice de dónde sale (ADR-0631): la última compra de la talla si su cuenta termina en este costo; si no (la base sin la
      // función, sin permiso o algo lo movió después), el porqué en palabras. Nunca solo al pasar el mouse (ley 6 de /formidable).
      const porque = (f.id ? cuentaDeLaTalla(ctx.costo?.tallas?.[f.id], Number(valor)) : null) ?? textosCostoFijo(ctx.costoSinComprobar).celda;
      return (
        <>
          <span className="px-1 text-xs tabular-nums text-tinta/60">
            {texto(valor)}
            <Ayuda titulo={`Costo de ${etiqueta}`}>{porque}</Ayuda>
          </span>
          {margenBajo(f)}
        </>
      );
    }
    return (
      <>
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        id={`producto-variante-${f.clave}-${campo}`}
        aria-label={`${campo === "precio" ? "Precio" : "Costo"} de ${etiqueta}`}
        value={valor}
        disabled={deshabilitado}
        title={cambiado ? `Antes S/\u00a0${texto(antes!)} · se guarda con «Revisar y guardar»` : undefined}
        onChange={(e) => onCambioFila(f.clave, { [campo]: limpiarPrecio(e.target.value) })}
        onFocus={(e) => e.currentTarget.select()}
        className={`w-[58px] rounded-sm border border-borde-control vd-hundido px-0.5 py-1.5 text-center text-xs tabular-nums outline-none focus:border-taupe focus:bg-papel @lg:w-[66px] ${
          cambiado ? "font-semibold text-ambar-profundo" : "text-tinta"
        } ${f.guardada ? "" : "outline-[1.5px] outline-dashed outline-ambar"}`}
      />
      {campo === "costo" && margenBajo(f)}
      </>
    );
  }
}
