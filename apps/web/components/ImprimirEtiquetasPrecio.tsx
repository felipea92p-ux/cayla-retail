"use client";

import "@/app/estilos/etiquetas-precio.css";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { RotateCcw, Tags, Trash2 } from "lucide-react";
import { Volver } from "@/components/ui/Volver";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Encabezado, Tabla, TABLA, type Columna } from "@/components/ui/Tabla";
import { CapsulaColor, VARIOS_COLORES } from "@/components/ui/MuestraColor";
import { Aviso } from "@/components/ui/Aviso";
import { Chip } from "@/components/ui/Chip";
import { Interruptor } from "@/components/ui/campos";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { Vacio } from "@/components/ui/Vacio";
import { avisar } from "@/components/ui/Avisos";
import { EtiquetaPrecio } from "@/components/EtiquetaPrecio";
import { BotonGuiaImpresion } from "@/components/GuiaImpresion";
import { AvisoAyudanteMac, useImpresionBrother } from "@/components/impresion/useImpresionBrother";
import { pedirAlAlmacen, usePedidoAlAlmacen } from "@/components/impresion/colaDelAlmacen";
import { useSedeActiva } from "@/components/SedeActiva";
import { guardarModoDeEtiquetas, HojaEtiquetasPrecio, ID_HOJA_ETIQUETAS, modoDeEtiquetasGuardado, useImprimirRotulo, type ModoDeEtiquetas } from "@/components/impresion/HojaEtiquetasPrecio";
import { RotuloAnaquel } from "@/components/RotuloAnaquel";
import { useMedirNombre } from "@/components/rotulos/useMedirNombre";
import { armarRotulos, type ModeloRotulo, type Rotulo } from "@/lib/rotulos-reglas";
import { soles } from "@/lib/compras-reglas";
import { useContar } from "@/lib/useContar";
import {
  agruparPorPrenda,
  campanasEnLaLista,
  cantidadDeTexto,
  insigniasEnLaLista,
  expandir,
  MAX_POR_PRENDA,
  nombreDeFila,
  rolloConRotulos,
  sinDescuento,
  type Encabezado as TextosPantalla,
  type EtiquetaPrecio as DatosEtiqueta,
} from "@/lib/etiqueta-precio-reglas";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { useCantidadEscrita, type CantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { reglaDeEntero, textoEnLaCaja } from "@/lib/cantidad-escrita-reglas";
import { MQ_SIN_IMPRESORA } from "@/lib/imprimir-al-cobrar";
import { caraDelPedido, frenoDelPedido, imprimirEnElAlmacen, muestraElInterruptor, unidadesDeLaHoja } from "@/lib/etiquetas-en-el-almacen";
import { T_CAMBIO } from "@/lib/tiempos-con-nombre";

// Una fila por color y talla, juntas bajo el nombre de su prenda (Felipe, 2026-10-09: «que no se haga tan cansado de ver tantas
// cosas»): el nombre se dice una vez por grupo y cada fila dice solo lo que cambia —el color con su cápsula, la talla, el precio— y
// cuántas imprimir, con su tacho al lado. La columna «En tienda / Entraron» se fue: era el mismo número que trae el campo, y si se
// cambia, el campo ofrece volver a él («de 15»).
const PLANTILLA = "@min-[37rem]:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_12.75rem]";
/** El encabezado solo tiene sentido con la tabla ancha: angosta, cada fila va en dos líneas y se lee sola. */
const PLANTILLA_ENCABEZADO = `${PLANTILLA} @max-[37rem]:hidden!`;
const columnasDe = (sinElDescuento: boolean): Columna[] => [
  { titulo: "Color y código" },
  { titulo: "Talla", alinear: "centro" },
  {
    titulo: "Precio",
    alinear: "centro",
    ayuda: sinElDescuento ? "Lo que dice la etiqueta: el precio normal, sin la campaña. La caja sí la cobra." : "Lo que dice la etiqueta: lo que la caja cobra hoy (con la campaña, si hay una).",
  },
  { titulo: "Imprimir", alinear: "der", ayuda: "Cuántas etiquetas de esta prenda. Si alguna ya tiene la suya, baja el número; el tacho la saca de la lista." },
];
const CUANTAS_ETIQUETAS = reglaDeEntero();
/** Lo que dura la fila en irse (`.etq-fila[data-saliendo]`, etiquetas-precio.css): después se quita de verdad. */
const SALIDA_MS = T_CAMBIO;
/** Un segundo toque antes de esto es el mismo doble clic, no otra fila: no depende de cuánto dure la salida. */
const MS_DOBLE_TOQUE = 440;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
/** El aparato sin mouse (celular, tablet): ahí no hay Brother, y las etiquetas van al almacén (`lib/etiquetas-en-el-almacen.ts`). */
function suscribirAparato(avisar: () => void) {
  const m = window.matchMedia(MQ_SIN_IMPRESORA);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}
/** Lo que dice el interruptor de «sin el descuento»: qué rebaja hoy la caja (si algo) y qué insignia de campaña lleva el papel (rebaje
 *  o no aquí), para que se sepa QUÉ se está quitando. */
const pieDelInterruptor = (activo: boolean, campanas: { nombre: string; pct: number }[], insignias: string[]) => {
  const conPrecio = campanas.length > 0;
  const nombres = insignias.join(" y ");
  if (activo) {
    return conPrecio
      ? `Salen con el precio normal y sin la insignia de campaña. La caja sigue cobrando ${textoDeCampanas(campanas)}.`
      : "Salen sin la insignia de campaña. El precio no cambia: aquí no hay descuento.";
  }
  return conPrecio
    ? `Hoy la caja cobra ${textoDeCampanas(campanas)} y las etiquetas lo muestran. Préndelo para que salgan con el precio normal y sin la insignia de campaña.`
    : `Estas etiquetas llevan la insignia ${nombres}, aunque aquí no rebaja el precio. Préndelo para que salgan sin ella.`;
};
/** «Aniversario CAYLA (−10 %)», o dos unidas con «y»: la campaña que el interruptor de «sin el descuento» esconde del papel. */
const textoDeCampanas = (campanas: { nombre: string; pct: number }[]) =>
  campanas.map((c) => `${c.nombre} (−${c.pct.toLocaleString("es-PE", { maximumFractionDigits: 2 })} %)`).join(" y ");

/**
 * Etiquetas de precio (ADR-0180): las prendas juntas por modelo, cada color y talla con cuántas imprimir (− n +) y su tacho, la
 * vista previa y el botón que las manda a la Brother. Los textos (de dónde vienen, qué decir si no hay nada) llegan del servidor
 * (`encabezadoDeEtiquetas`). La hoja de impresión (`#etiquetas-precio-print`) va pegada a <body> con un portal —como la boleta
 * A4—: al imprimir, `globals.css` oculta todo lo demás y cada etiqueta (40,1 × 62 mm) va en su propia página de 62 × 40,1 mm
 * —el ancho del rollo por el largo de cada corte—, girada o derecha según la forma A o B.
 *
 * El tacho (Felipe, 2026-10-09) saca la fila entera: deja de imprimirse, sale de la tabla y de la vista previa. No pregunta
 * —no toca stock, dinero ni la base: es una lista que se arma para imprimir— y se perdona: «Deshacer» en el aviso y «Volver a
 * ponerlas» al pie mientras haya alguna quitada. El movimiento vive en `app/estilos/etiquetas-precio.css`.
 */
export function ImprimirEtiquetasPrecio({
  encabezado,
  etiquetas: delServidor,
  sinCodigo,
  impreso,
  volver,
  sede,
  modelos = [],
}: {
  encabezado: TextosPantalla;
  etiquetas: DatosEtiqueta[];
  sinCodigo: string[];
  impreso: string;
  /** La pantalla que abrió las etiquetas (`volverDeEtiquetas`): no es del menú, así que sin esto no hay salida. */
  volver: { href: string; a: string };
  /** La sede de la línea de arriba de la cabecera (donde se imprime). */
  sede: string;
  /** Lo que dice el rótulo de cada modelo (`modelosDelRotulo`), para «Imprimir rótulo de la prenda». */
  modelos?: ModeloRotulo[];
}) {
  const [cantidades, setCantidades] = useState<Record<string, string>>(() => Object.fromEntries(delServidor.map((e) => [e.varianteId, String(e.cantidad)])));
  const escrita = useCantidadEscrita(CUANTAS_ETIQUETAS);
  // «Imprimir sin el descuento» (Felipe, 2026-10-23): en una campaña de todo el catálogo (el aniversario) el papel que sale hoy tiene
  // que servir mañana. Siempre empieza apagado —por defecto el papel dice lo que la caja cobra— y no se recuerda: una campaña de
  // liquidación SÍ tiene que verse en el papel, y un interruptor olvidado de ayer la escondería sin que nadie lo note. Es solo del
  // papel: la caja sigue cobrando la campaña.
  const [sinElDescuento, setSinElDescuento] = useState(false);
  const campanas = useMemo(() => campanasEnLaLista(delServidor), [delServidor]);
  // Las insignias de campaña del papel, rebajen o no el precio aquí (Aniversario solo en TRU: en Lima sale su insignia, sin descuento).
  const insignias = useMemo(() => insigniasEnLaLista(delServidor), [delServidor]);
  const etiquetas = useMemo(() => (sinElDescuento ? delServidor.map(sinDescuento) : delServidor), [delServidor, sinElDescuento]);
  const columnas = useMemo(() => columnasDe(sinElDescuento), [sinElDescuento]);
  // «Imprimir rótulo de la prenda» (Felipe 2026-12-07): un rótulo por modelo, justo antes de sus etiquetas y en la misma impresión, para
  // pegar el letrero del anaquel sin ir a Rótulos. Apagado de fábrica y recordado en esta computadora.
  const [conRotulo, setConRotulo] = useImprimirRotulo();
  const rotulos = useMemo(() => new Map<string, Rotulo>(modelos.map((m) => [m.productoId, armarRotulos([m], false)[0]])), [modelos]);
  const rotuloDe = conRotulo ? (id: string) => rotulos.get(id) ?? null : null;
  const medir = useMedirNombre();
  // Las filas sacadas con el tacho, en el orden en que salieron (el «Deshacer» del aviso devuelve la suya). `saliendo`: las que
  // están haciendo su animación de salida; mientras dura siguen en la tabla, pero ya no se imprimen.
  const [quitadas, setQuitadas] = useState<string[]>([]);
  const [saliendo, setSaliendo] = useState<ReadonlySet<string>>(new Set());
  // La cascada de entrada es solo la primera vez: una fila que vuelve con «Deshacer» entra sola, sin esperar su turno.
  const [primeraVez, setPrimeraVez] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setPrimeraVez(false), 900);
    return () => window.clearTimeout(t);
  }, []);
  const temporizadores = useRef(new Map<string, number>());
  useEffect(() => {
    const mapa = temporizadores.current;
    return () => mapa.forEach((t) => window.clearTimeout(t));
  }, []);

  // Cómo se manda la hoja al driver (ver `globals.css`, #etiquetas-precio-print). Se recuerda por computadora: cada una
  // tiene su driver y gira distinto.
  const [elegido, setElegido] = useState<ModoDeEtiquetas | null>(null);
  const elegirModo = (m: ModoDeEtiquetas) => {
    setElegido(m);
    guardarModoDeEtiquetas(m);
  };

  const fuera = useMemo(() => new Set([...quitadas, ...saliendo]), [quitadas, saliendo]);
  const enLista = useMemo(() => etiquetas.filter((e) => !quitadas.includes(e.varianteId)), [etiquetas, quitadas]);
  const seImprimen = useMemo(() => etiquetas.filter((e) => !fuera.has(e.varianteId)), [etiquetas, fuera]);
  // Una prenda que aparece después de abrir la pantalla (se rehace sola cuando cambia un precio o una campaña, `PreciosEnVivo`) todavía
  // no tiene número tecleado: sale con el que la base propone, no en cero.
  const numeros = useMemo(() => Object.fromEntries(etiquetas.map((e) => [e.varianteId, cantidadDeTexto(cantidades[e.varianteId] ?? String(e.cantidad))])), [etiquetas, cantidades]);
  const hoja = useMemo(() => expandir(seImprimen, numeros), [seImprimen, numeros]);
  const total = hoja.length;
  // Los rótulos que salen: uno por cada modelo que todavía tiene etiquetas por imprimir.
  const rotulosQueSalen = rolloConRotulos(hoja, rotuloDe).filter((p) => p.rotulo).length;
  const yRotulos = rotulosQueSalen > 0 ? ` y ${plural(rotulosQueSalen, "rótulo", "rótulos")}` : "";
  const grupos = useMemo(() => agruparPorPrenda(enLista), [enLista]);
  const visibles = enLista.filter((e) => (numeros[e.varianteId] ?? 0) > 0);
  const totalContado = Math.round(useContar(total));

  const cambiar = (id: string, valor: number | string) => setCantidades((c) => ({ ...c, [id]: String(valor) }));
  const devolver = (ids: string[]) => {
    for (const id of ids) {
      window.clearTimeout(temporizadores.current.get(id));
      temporizadores.current.delete(id);
    }
    setSaliendo((s) => new Set([...s].filter((id) => !ids.includes(id))));
    setQuitadas((q) => q.filter((id) => !ids.includes(id)));
  };
  // Un doble clic en el tacho no se lleva también la fila que sube a ocupar el lugar: el segundo toque, si llega antes de que
  // termine la salida, no hace nada.
  const ultimoQuitar = useRef(0);
  const avisoQuitar = useRef<number | null>(null);
  const quitar = (filas: DatosEtiqueta[], cuando: number) => {
    if (cuando - ultimoQuitar.current < MS_DOBLE_TOQUE) return;
    ultimoQuitar.current = cuando;
    const ids = filas.map((e) => e.varianteId).filter((id) => !fuera.has(id));
    if (ids.length === 0) return;
    setSaliendo((s) => new Set([...s, ...ids]));
    for (const id of ids) {
      temporizadores.current.set(
        id,
        window.setTimeout(() => {
          temporizadores.current.delete(id);
          setQuitadas((q) => (q.includes(id) ? q : [...q, id]));
          setSaliendo((s) => new Set([...s].filter((x) => x !== id)));
        }, SALIDA_MS),
      );
    }
    const unidades = filas.reduce((a, e) => a + (numeros[e.varianteId] ?? 0), 0);
    // Un solo aviso a la vez: el de la fila anterior se cierra (su «Deshacer» sigue vivo al pie, en «Volver a ponerlas»).
    if (avisoQuitar.current !== null) avisar.cerrar(avisoQuitar.current);
    avisoQuitar.current = avisar.exito(filas.length === 1 ? `Quitaste ${nombreDeFila(filas[0])}` : `Quitaste ${filas[0].prenda}`, {
      detalle: unidades > 0 ? `${plural(unidades, "etiqueta menos", "etiquetas menos")} por imprimir.` : undefined,
      accion: { texto: "Deshacer", onClick: () => devolver(ids) },
      duracion: 7000,
    });
  };

  // El portal queda montado siempre, así Ctrl+P también imprime las etiquetas y no la pantalla. En la Mac con ayudante, la
  // hoja va con la forma A (girada): allí la página SÍ mide 62 × 40,1 y nadie la vuelve a girar.
  const { montado, porAyudante, enviando, avisoMac, instalar, imprimir: mandar } = useImpresionBrother({
    idHoja: ID_HOJA_ETIQUETAS,
    total,
    pieza: "etiqueta",
    detalleEspera: "Preparando las etiquetas para la Brother…",
    prepararCopia: (copia) => copia.setAttribute("data-modo", "girada"),
  });
  const modo = elegido ?? (montado ? modoDeEtiquetasGuardado() : "girada");

  // «Imprimir en el almacén» (2026-12-21): el celular no llega a la Brother, así que manda la tanda a la cola de su sede y la computadora
  // del almacén la imprime sola. Viaja qué imprimir, nunca el precio: el almacén lo lee de la base al imprimir.
  const sedeActiva = useSedeActiva();
  const valorAlmacen = useSyncExternalStore(imprimirEnElAlmacen.suscribir, imprimirEnElAlmacen.leer, imprimirEnElAlmacen.leerEnServidor);
  const enElAlmacen = valorAlmacen === "si";
  const sinMouse = useSyncExternalStore(suscribirAparato, () => window.matchMedia(MQ_SIN_IMPRESORA).matches, () => false);
  const [pedido, setPedido] = useState<string | null>(null);
  const { estado: enCola, reintentar } = usePedidoAlAlmacen(pedido);
  const mandando = enCola?.fase === "mandando";
  const mandarAlAlmacen = () => {
    const unidades = unidadesDeLaHoja(hoja);
    const freno = frenoDelPedido(unidades);
    if (freno) return void avisar.aviso(freno);
    if (!sedeActiva?.ubicacionId) return void avisar.aviso("Elige tu sede arriba antes de mandar las etiquetas al almacén.");
    setPedido(pedirAlAlmacen({ tipo: "etiquetas", ubicacionId: sedeActiva.ubicacionId, unidades, total, sinDescuento: sinElDescuento, conRotulo: conRotulo && rotulos.size > 0 }));
  };
  const caraDelAlmacen = enCola ? caraDelPedido(enCola.fase, enCola.total) : null;

  // La guía va al lado del botón que imprime: quien se traba lo hace justo ahí, con el diálogo de impresión recién visto.
  // El número del botón cuenta hasta el nuevo cada vez que se sube, se baja o se quita algo.
  const imprimir = (
    <div className="flex flex-wrap items-center gap-2">
      {/* La guía configura la Brother de ESTA computadora: en el celular que manda al almacén no hay nada que configurar. */}
      {!enElAlmacen && <BotonGuiaImpresion />}
      <BotonImprimir
        peso="primario"
        disabled={total === 0 || enviando || (enElAlmacen && mandando)}
        onClick={() => {
          // Lo escrito en una fila no valió. El botón está arriba y la lista puede ser larga: el porqué sale también aquí.
          if (escrita.frenar()) {
            if (escrita.problema) avisar.aviso(escrita.problema);
            return;
          }
          if (enElAlmacen) mandarAlAlmacen();
          else mandar();
        }}
      >
        {total === 0 ? (
          "Nada que imprimir"
        ) : enviando ? (
          "Imprimiendo…"
        ) : enElAlmacen && mandando ? (
          "Mandando…"
        ) : (
          <>
            {/* En el almacén, corto: a 375 px «Imprimir 6 etiquetas en el almacén» no cabía en la cabecera. Cuántas y qué rótulos los dice el pie de la tabla. */}
            <span aria-hidden>
              Imprimir <span className="etq-total tabular-nums">{totalContado}</span>
              {enElAlmacen ? " en el almacén" : <> {totalContado === 1 ? "etiqueta" : "etiquetas"}{yRotulos}</>}
            </span>
            <span className="sr-only">
              Imprimir {plural(total, "etiqueta", "etiquetas")}
              {yRotulos}
              {enElAlmacen && " en el almacén"}
            </span>
          </>
        )}
      </BotonImprimir>
    </div>
  );

  if (etiquetas.length === 0) {
    return (
      <div className="space-y-6">
        <EncabezadoPagina sede={sede} detalle={encabezado.sobretitulo} volver={<Volver {...volver} />} titulo={encabezado.titulo} subtitulo={encabezado.vacio} />
        {sinCodigo.length > 0 && <AvisoSinCodigo prendas={sinCodigo} />}
      </div>
    );
  }

  // El nombre del modelo va como subtítulo de su grupo solo si hay más de uno: con uno solo ya lo dice el título de la página.
  const conGrupos = grupos.length > 1;
  let indice = 0;
  const cascada = (): CSSProperties | undefined => (primeraVez ? ({ ["--i" as string]: Math.min(indice++, 12) } as CSSProperties) : undefined);

  // Dos columnas desde 1280 px (Felipe 2026-10-03: «ocupar todo el espacio […] al lado derecho que se muestren las etiquetas en vez
  // de que queden al último»): a la izquierda qué se imprime y cómo; a la derecha la vista previa, pegada arriba mientras se baja.
  // La ruta va a ancho completo (AppShell, ADR-0462: sin el tope de `max-w-5xl`). Más angosta, una columna como antes, con la vista
  // previa justo después de la tabla.
  const vistaPrevia =
    visibles.length > 0 ? (
      <section aria-label="Vista previa" className="etq-previa space-y-3 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto xl:overscroll-contain xl:rounded-xl xl:border xl:border-sand xl:bg-papel xl:p-4">
        <p className="text-sm text-taupe">Así salen, a tamaño real (una de cada prenda):</p>
        <div className="flex flex-wrap gap-4">
          {/* Con el rótulo prendido, cada modelo empieza con su rótulo, como sale en el rollo. */}
          {rolloConRotulos(visibles, rotuloDe).map((p, i) => {
            const estilo = primeraVez ? ({ ["--i" as string]: Math.min(i, 8) } as CSSProperties) : undefined;
            if (p.rotulo) {
              return (
                <figure key={`rotulo:${p.rotulo.clave}`} className="etq-tarjeta" style={estilo}>
                  <div className="ring-1 ring-sand">
                    <RotuloAnaquel rotulo={p.rotulo} medir={medir} />
                  </div>
                </figure>
              );
            }
            const e = p.etiqueta;
            return (
              <figure key={e.varianteId} className="etq-tarjeta space-y-1.5" data-saliendo={saliendo.has(e.varianteId) || undefined} style={estilo}>
                <div className="ring-1 ring-sand">
                  <EtiquetaPrecio etiqueta={e} impreso={impreso} />
                </div>
                {/* La misma cápsula que la fila de la tabla: así se empareja cada etiqueta con su fila sin leer. */}
                <figcaption className="flex items-center justify-center gap-1.5 text-xs text-secundario tabular-nums">
                  {e.color && <CapsulaColor fondo={e.colorMuestra ?? null} compacta />}
                  <span>
                    × <NumeroQueSalta valor={numeros[e.varianteId] ?? 0} />
                  </span>
                </figcaption>
              </figure>
            );
          })}
        </div>
      </section>
    ) : null;

  return (
    <div className="space-y-6">
      {/* La cabecera de todo el ERP menos Finanzas (ADR-0358, Felipe 2026-10-14): de dónde se llegó («Productos · Blusa Emma») va en
          la línea de arriba, tras la sede y la fecha. */}
      <EncabezadoPagina
        sede={sede}
        detalle={encabezado.sobretitulo}
        volver={<Volver {...volver} />}
        titulo={encabezado.titulo}
        subtitulo={encabezado.bajada}
        acciones={imprimir}
        // Cómo va la tanda mandada al almacén, bajo la cabecera: es un estado (ADR-0220, `pie`).
        pie={
          caraDelAlmacen && enCola ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="status" aria-live="polite">
              <Chip tono={caraDelAlmacen.tono}>{caraDelAlmacen.texto}</Chip>
              {enCola.fase === "error" && (
                <button type="button" className="btn-cayla btn-enlace" onClick={reintentar}>
                  Reintentar
                </button>
              )}
            </div>
          ) : undefined
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,40%)] xl:gap-8">
        <div className="min-w-0 space-y-5">
          {sinCodigo.length > 0 && <AvisoSinCodigo prendas={sinCodigo} />}
          {avisoMac && !enElAlmacen && <AvisoAyudanteMac {...avisoMac} instalar={instalar} mientras="Mientras tanto, «Imprimir» usa el diálogo de Chrome: la etiqueta sale, pero con papel de sobra." />}

          {/* Cómo sale el papel, en un bloque de vidrio (no en papel sólido, ADR-0596): el rótulo siempre que haya modelos; «sin el
              descuento», solo con una campaña o su insignia en la lista. */}
          {(rotulos.size > 0 || campanas.length > 0 || insignias.length > 0 || muestraElInterruptor(sinMouse, valorAlmacen)) && (
            <div className="vd-placa space-y-3 rounded-campo px-5 py-3.5">
              {muestraElInterruptor(sinMouse, valorAlmacen) && (
                <Interruptor
                  activo={enElAlmacen}
                  onActivo={(si) => imprimirEnElAlmacen.fijar(si ? "si" : "no")}
                  etiqueta={<b className="font-semibold text-tinta">Imprimir en el almacén</b>}
                />
              )}
              {rotulos.size > 0 && <Interruptor activo={conRotulo} onActivo={setConRotulo} etiqueta={<b className="font-semibold text-tinta">Imprimir rótulo de la prenda</b>} />}
              {(campanas.length > 0 || insignias.length > 0) && (
                <Interruptor
                  activo={sinElDescuento}
                  onActivo={setSinElDescuento}
                  etiqueta={<b className="font-semibold text-tinta">Imprimir sin el descuento</b>}
                  pie={pieDelInterruptor(sinElDescuento, campanas, insignias)}
                />
              )}
            </div>
          )}

          <Tabla className="etq-tabla @container">
            <Encabezado columnas={columnas} plantilla={PLANTILLA_ENCABEZADO} />
            {grupos.length === 0 && (
              <Vacio
                tamano="chico"
                icono={<Tags />}
                accion={{ texto: "Volver a ponerlas todas", onClick: () => devolver(quitadas) }}
              >
                Quitaste todas las filas: no queda nada por imprimir.
              </Vacio>
            )}
            {grupos.map((g) => (
              <div key={g.prenda} role="rowgroup" className="etq-grupo">
                {conGrupos && (
                  <CabezaDeGrupo
                    prenda={g.prenda}
                    unidades={g.filas.reduce((a, e) => a + (fuera.has(e.varianteId) ? 0 : (numeros[e.varianteId] ?? 0)), 0)}
                    saliendo={g.filas.every((e) => saliendo.has(e.varianteId))}
                    estilo={cascada()}
                    onQuitar={(cuando) => quitar(g.filas, cuando)}
                  />
                )}
                {g.filas.map((e) => (
                  <FilaEtiqueta
                    key={e.varianteId}
                    e={e}
                    texto={cantidades[e.varianteId] ?? String(e.cantidad)}
                    numero={numeros[e.varianteId] ?? 0}
                    columnaCantidad={encabezado.columnaCantidad}
                    saliendo={saliendo.has(e.varianteId)}
                    estilo={cascada()}
                    escrita={escrita}
                    onTexto={(t) => cambiar(e.varianteId, t)}
                    onQuitar={(cuando) => quitar([e], cuando)}
                  />
                ))}
              </div>
            ))}
            <div className={`${TABLA.pie} flex flex-wrap items-center justify-between gap-x-4 gap-y-1`}>
              <span>
                Se {total + rotulosQueSalen === 1 ? "imprime" : "imprimen"}{" "}
                <b className="font-semibold text-tinta tabular-nums">
                  {plural(totalContado, "etiqueta", "etiquetas")}
                  {yRotulos}
                </b>{" "}
                de 40,1 × 62 mm.
              </span>
              {quitadas.length > 0 && grupos.length > 0 && (
                <button type="button" className="etq-reponer inline-flex items-center gap-1.5 text-taupe transition-colors hover:text-tinta" onClick={() => devolver(quitadas)}>
                  <RotateCcw aria-hidden className="h-3.5 w-3.5" />
                  Quitaste {quitadas.length === 1 ? "una fila" : `${quitadas.length} filas`} · <span className="underline underline-offset-2">Volver a ponerlas</span>
                </button>
              )}
            </div>
          </Tabla>
          {escrita.problema && (
            <Aviso tono="error" chico>
              {escrita.problema}
            </Aviso>
          )}

          {/* Una columna: la vista previa va aquí, justo después de la tabla. Dos columnas: a la derecha. */}
          {vistaPrevia && <div className="xl:hidden">{vistaPrevia}</div>}

          {/* Lo de la impresora en UNA nota (antes eran dos notas y una fila suelta de píldoras): cómo se manda —salvo con el
              ayudante de la Mac, que siempre va con la forma A— y la guía para quien se traba. El precio, en una línea aparte. */}
          {!enElAlmacen && (
          <div className="nota-cayla space-y-2.5">
            <p>
              <b>¿Primera vez en esta computadora, o sale chica, larga o girada?</b> La Brother se configura una vez: la{" "}
              <BotonGuiaImpresion className="font-semibold underline underline-offset-2 transition-colors hover:text-rojo">guía de impresión</BotonGuiaImpresion> lo muestra con fotos, para
              Windows y Mac.
            </p>
            {!porAyudante && (
              <div className="flex flex-wrap items-center gap-2">
                <span>Cómo la manda:</span>
                {(["girada", "derecha"] as const).map((m) => (
                  // La elegida la pinta `.pildora-cayla[aria-pressed]` (tinta con letra crema): un `text-tinta` encima la dejaba negra sobre negra.
                  <button key={m} type="button" className="pildora-cayla" aria-pressed={modo === m} onClick={() => elegirModo(m)}>
                    {m === "girada" ? "A · Hoja 62 × 40,1 (girada)" : "B · Hoja 40,1 × 62 (derecha)"}
                  </button>
                ))}
              </div>
            )}
          </div>
          )}
          <p className="px-1 text-sm leading-relaxed text-taupe">
            {sinElDescuento
              ? "Salen con el precio normal, sin la campaña: no hace falta reimprimirlas cuando termine."
              : "Sale lo que la caja cobra hoy, con la campaña si hay una; cuando termine, reimprímelas desde la campaña."}{" "}
            Si la vista previa no dice «Impreso {impreso}», recarga antes de imprimir.
          </p>
        </div>
        {vistaPrevia && <div className="hidden xl:block">{vistaPrevia}</div>}
      </div>

      {montado && <HojaEtiquetasPrecio hoja={hoja} impreso={impreso} modo={modo} rotulos={conRotulo ? rotulos : undefined} />}
    </div>
  );
}

/** El nombre del modelo sobre sus filas (solo con dos modelos o más), con cuántas etiquetas suma y el tacho que lo saca entero. */
function CabezaDeGrupo({
  prenda,
  unidades,
  saliendo,
  estilo,
  onQuitar,
}: {
  prenda: string;
  unidades: number;
  saliendo: boolean;
  estilo?: CSSProperties;
  /** `cuando`: la hora del clic (`timeStamp`), para que un doble clic no se lleve dos filas. */
  onQuitar: (cuando: number) => void;
}) {
  return (
    <div className="etq-fila etq-entra" data-saliendo={saliendo || undefined} style={estilo}>
      <div className="etq-fila-dentro">
        <div className="etq-cabeza flex items-center gap-3 px-5 pt-4 pb-1.5" role="row">
          <span className="font-display min-w-0 flex-1 truncate text-lg leading-tight text-tinta" role="rowheader">
            {prenda}
          </span>
          <span className="shrink-0 text-xs text-taupe tabular-nums">
            <NumeroQueSalta valor={unidades} /> {unidades === 1 ? "etiqueta" : "etiquetas"}
          </span>
          <button type="button" className="etq-tacho etq-tacho-chico" aria-label={`Quitar ${prenda} entera`} title="Quitar el modelo entero" onClick={(ev) => onQuitar(ev.timeStamp)}>
            <Trash2 aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

/** Una talla de un color: lo que cambia entre las filas del modelo (cápsula, color, código, talla, precio) y cuántas imprimir. */
function FilaEtiqueta({
  e,
  texto,
  numero,
  columnaCantidad,
  saliendo,
  estilo,
  escrita,
  onTexto,
  onQuitar,
}: {
  e: DatosEtiqueta;
  texto: string;
  numero: number;
  columnaCantidad: string;
  saliendo: boolean;
  estilo?: CSSProperties;
  /** El borrador de lo que se teclea: vive en la pantalla, que dice por qué no valió y frena «Imprimir». */
  escrita: CantidadEscrita;
  onTexto: (t: string) => void;
  onQuitar: (cuando: number) => void;
}) {
  const nombre = nombreDeFila(e);
  const cambiado = numero !== e.cantidad;
  return (
    <div className="etq-fila etq-entra fila-cayla" data-saliendo={saliendo || undefined} data-cero={numero === 0 || undefined} style={estilo}>
      <div className="etq-fila-dentro">
        {/* Con la tabla angosta (celular, o junto a la vista previa en una pantalla de 1280), dos líneas: color y talla arriba,
            precio y cantidad abajo. Lo decide el ancho de la TABLA (`@container`), no el de la ventana. */}
        <div className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-2.5 ${PLANTILLA}`} role="row">
          {/* La franja del color al borde izquierdo, la misma de Editar producto (`MatrizStockFicha`): se sigue la fila de
              lejos, y el filo interior hace visible un blanco o un crema. Va fuera de la rejilla (absoluta). */}
          <span
            aria-hidden
            className="etq-franja absolute inset-y-0 left-0 w-[5px] shadow-[inset_-1px_0_0_0_color-mix(in_srgb,var(--color-tinta)_18%,transparent)]"
            /* beige-fijo: color de prenda sin dato */ style={{ background: e.color ? (e.colorMuestra ?? VARIOS_COLORES) : "var(--color-sand)" }}
          />
          <span className="flex min-w-0 items-center gap-2.5">
            <CapsulaColor fondo={e.color ? (e.colorMuestra ?? null) : "var(--color-sand)"} />
            <span className="min-w-0">
              <span className="block truncate text-sm text-tinta" title={e.color ?? undefined}>
                {e.color ?? <span className="text-tinta/45">Sin color</span>}
              </span>
              <span className="block truncate font-mono text-xs text-taupe">{e.codigo}</span>
            </span>
          </span>
          <span className="min-w-0 justify-self-end @min-[37rem]:justify-self-auto @min-[37rem]:text-center">
            {e.talla ? (
              <span className="etq-talla" title={`Talla ${e.talla}`}>
                {e.talla}
              </span>
            ) : (
              <span className="text-tinta/45">—</span>
            )}
          </span>
          <span className="col-start-1 row-start-2 min-w-0 truncate whitespace-nowrap text-sm tabular-nums @min-[37rem]:col-start-auto @min-[37rem]:row-start-auto @min-[37rem]:text-center">
            {e.campana ? (
              <>
                {soles(e.precio - e.campana.descuento)}
                <span className="block text-xs text-taupe">
                  <s>{soles(e.precio)}</s> −{e.campana.pct} %
                </span>
              </>
            ) : (
              soles(e.precio)
            )}
          </span>
          {/* Angosta, ocupa las dos columnas de la 2.ª línea, pegada a la derecha: así no ensancha la columna de la talla y el
              color no se corta. */}
          <span className="col-span-2 col-start-1 row-start-2 flex items-center justify-self-end gap-2 @min-[37rem]:col-span-1 @min-[37rem]:col-start-auto @min-[37rem]:row-start-auto @min-[37rem]:justify-self-stretch @min-[37rem]:justify-end">
            {/* Si el número ya no es el de la tienda (o el que entró), se ofrece volver a él; el lugar está reservado siempre,
                así el paso no se corre al aparecer (ADR-0185). */}
            <button
              type="button"
              className="etq-volver-a text-xs text-taupe tabular-nums hover:text-tinta"
              data-visible={cambiado || undefined}
              tabIndex={cambiado ? 0 : -1}
              aria-hidden={!cambiado}
              title={`${columnaCantidad}: ${e.cantidad}. Toca para volver a ese número.`}
              onClick={() => {
                escrita.olvidar();
                onTexto(String(e.cantidad));
              }}
            >
              de {e.cantidad}
            </button>
            <PasoCantidad
              tono={escrita.invalida(e.varianteId) ? "error" : undefined}
              menos={{
                onClick: () => {
                  escrita.olvidar();
                  onTexto(String(numero - 1));
                },
                deshabilitado: numero <= 0,
                etiqueta: `Una etiqueta menos de ${nombre}`,
              }}
              mas={{
                onClick: () => {
                  escrita.olvidar();
                  onTexto(String(numero + 1));
                },
                deshabilitado: numero >= MAX_POR_PRENDA,
                etiqueta: `Una etiqueta más de ${nombre}`,
              }}
              campo={{ ...escrita.campo(e.varianteId, texto, (t) => onTexto(textoEnLaCaja(t, MAX_POR_PRENDA)), MAX_POR_PRENDA), "aria-label": `Etiquetas de ${nombre}` }}
            />
            <button type="button" className="etq-tacho" aria-label={`Quitar ${nombre}`} title="Quitar esta fila" onClick={(ev) => onQuitar(ev.timeStamp)}>
              <Trash2 aria-hidden />
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/** Un número que, al cambiar, entra desde abajo si subió y desde arriba si bajó (`.etq-salta`): el ojo nota hacia dónde se movió. */
function NumeroQueSalta({ valor }: { valor: number }) {
  // El anterior se guarda en estado y se compara al dibujar (no en un efecto): así la dirección llega en el mismo cuadro que el número.
  const [previo, setPrevio] = useState(valor);
  const [dir, setDir] = useState<"sube" | "baja" | null>(null);
  if (valor !== previo) {
    setPrevio(valor);
    setDir(valor > previo ? "sube" : "baja");
  }
  return (
    <span key={valor} className="etq-salta" data-dir={dir ?? undefined}>
      {valor}
    </span>
  );
}

function AvisoSinCodigo({ prendas }: { prendas: string[] }) {
  return (
    <Aviso tono="atencion" titulo={prendas.length === 1 ? "Una prenda no tiene código y no se puede etiquetar" : `${prendas.length} prendas no tienen código y no se pueden etiquetar`}>
      Sin código la caja no la encontraría al escanear: {prendas.join(" · ")}.
    </Aviso>
  );
}
