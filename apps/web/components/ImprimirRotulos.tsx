"use client";

import "@/app/estilos/por-pantalla/rotulos.css";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Trash2, X } from "lucide-react";
import { Volver } from "@/components/ui/Volver";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { ComboBuscable, type OpcionCombo } from "@/components/ui/ComboBuscable";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { avisar } from "@/components/ui/Avisos";
import { RotuloAnaquel } from "@/components/RotuloAnaquel";
import { TiraBrother } from "@/components/rotulos/TiraBrother";
import { useMedirNombre } from "@/components/rotulos/useMedirNombre";
import { BotonGuiaImpresion } from "@/components/GuiaImpresion";
import { AvisoAyudanteMac, useImpresionBrother } from "@/components/impresion/useImpresionBrother";
import { modoDeEtiquetasGuardado } from "@/components/impresion/HojaEtiquetasPrecio";
import { pedirAlAlmacen, usePedidoAlAlmacen } from "@/components/impresion/colaDelAlmacen";
import { useSedeActiva } from "@/components/SedeActiva";
import { Chip } from "@/components/ui/Chip";
import { Interruptor } from "@/components/ui/campos";
import { MQ_SIN_IMPRESORA } from "@/lib/imprimir-al-cobrar";
import { caraDelPedido, frenoDeLosRotulos, imprimirEnElAlmacen, muestraElInterruptor, rotulosDelPedido } from "@/lib/etiquetas-en-el-almacen";
import {
  armarRotulos,
  copiasDeTexto,
  MAX_JUNTOS,
  MAX_MODELOS_EN_URL,
  recorridoDeImpresion,
  rotuloDeMarca,
  urlRotulos,
  type MarcaRotulo,
  type ModeloRotulo,
} from "@/lib/rotulos-reglas";
import type { ModeloElegible } from "@/lib/rotulos";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { prefiereQuieto } from "@/lib/movimiento-cliente";

const CUANTAS_COPIAS = reglaDeEntero();
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
/** El aparato sin mouse (celular, tablet): ahí no hay Brother, y los rótulos van al almacén (`lib/etiquetas-en-el-almacen.ts`). */
function suscribirAparato(avisar: () => void) {
  const m = window.matchMedia(MQ_SIN_IMPRESORA);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}
/** Un doble clic en una × no se lleva también la ficha que se corre a ocupar su lugar. */
const ENTRE_QUITAR_MS = 450;

/**
 * Rótulos de anaquel (ADR-0366; diseño A «Rollo», act. 2026-10-12): a la izquierda qué prendas van en el anaquel y cómo salen
 * (uno por prenda o todas en uno); a la derecha la Brother, que suelta la tira con los rótulos tal como van a salir, cada uno
 * con sus copias al costado (`TiraBrother`). El botón de la cabecera los manda a la Brother.
 *
 * Las prendas viven en el navegador: sumar o quitar una no vuelve al servidor (el catálogo ya trae la marca y las tallas de
 * cada modelo) y la URL (`?productos=`) se reescribe sin navegar, para que recargar la página no las pierda. Quitar no
 * pregunta —es una lista que se arma para imprimir, no toca la base— y se perdona: «Deshacer» en el aviso, también para
 * «Quitar todas» (Felipe, 2026-10-12). La hoja de impresión (`#rotulos-print`) va pegada a <body>, como la de etiquetas.
 */
export function ImprimirRotulos({
  modelos: iniciales,
  catalogo,
  marcas,
  origen,
  volver,
  sede,
}: {
  modelos: ModeloRotulo[];
  catalogo: ModeloElegible[];
  /** Las marcas activas: el rótulo de marca es solo su nombre, lo más grande que entra (Felipe 2026-11-13). */
  marcas: MarcaRotulo[];
  /** Para reescribir la URL al sumar o quitar una prenda sin perder adónde vuelve «Volver». */
  origen: { desde: "existencias" | "almacen" } | { productos: string | null };
  volver: { href: string; a: string };
  sede: string;
}) {
  const [modelos, setModelos] = useState(iniciales);
  const [juntar, setJuntar] = useState(false);
  // Qué se imprime: los rótulos de prendas (nombre, marca y tallas) o los de marcas (solo el nombre de la marca).
  const [que, setQue] = useState<"prendas" | "marcas">("prendas");
  const [marcasElegidas, setMarcasElegidas] = useState<MarcaRotulo[]>([]);
  const deMarcas = que === "marcas";
  // Las copias son de cada rótulo (su clave): sumar otra prenda no le borra las copias a las que ya estaban.
  const [copias, setCopias] = useState<Record<string, string>>({});
  const escrita = useCantidadEscrita(CUANTAS_COPIAS);
  const puedeJuntar = modelos.length >= 2 && modelos.length <= MAX_JUNTOS;
  const rotulos = useMemo(
    () => (deMarcas ? marcasElegidas.map(rotuloDeMarca) : armarRotulos(modelos, juntar && puedeJuntar)),
    [deMarcas, marcasElegidas, modelos, juntar, puedeJuntar],
  );
  const numeros = useMemo(() => Object.fromEntries(rotulos.map((r) => [r.clave, copiasDeTexto(copias[r.clave] ?? "1")])), [rotulos, copias]);
  // El nombre se mide con la letra que dibuja esta computadora: la tira y la hoja que va a la Brother usan la misma medida.
  const medir = useMedirNombre();
  const hoja = rotulos.flatMap((r) => Array.from({ length: numeros[r.clave] ?? 0 }, () => r));
  const total = hoja.length;

  const { montado, enviando, avisoMac, instalar, imprimir } = useImpresionBrother({
    idHoja: "rotulos-print",
    total,
    pieza: "rotulo",
    detalleEspera: "Preparando los rótulos para la Brother…",
    // El mismo papel que la etiqueta (62 × 40,1): en la Mac va derecho, sin pedirle otra medida al ayudante.
    prepararCopia: (copia) => copia.setAttribute("data-modo", "girada"),
  });
  const modo = montado ? modoDeEtiquetasGuardado() : "girada";

  // «Imprimir en el almacén» (2026-12-21): desde el celular los rótulos van a la cola de la sede y la computadora del almacén los imprime
  // sola. Viaja cada rótulo por su clave con sus copias; el almacén vuelve a leer el nombre, la marca y las tallas de la base.
  const sedeActiva = useSedeActiva();
  const valorAlmacen = useSyncExternalStore(imprimirEnElAlmacen.suscribir, imprimirEnElAlmacen.leer, imprimirEnElAlmacen.leerEnServidor);
  const enElAlmacen = valorAlmacen === "si";
  const sinMouse = useSyncExternalStore(suscribirAparato, () => window.matchMedia(MQ_SIN_IMPRESORA).matches, () => false);
  const [pedido, setPedido] = useState<string | null>(null);
  const { estado: enCola, reintentar } = usePedidoAlAlmacen(pedido);
  const mandando = enCola?.fase === "mandando";
  const caraDelAlmacen = enCola ? caraDelPedido(enCola.fase, enCola.total, enCola.pieza) : null;

  // La lista de prendas: se cambia aquí y la URL la sigue sin navegar (`replaceState` no le pide nada al servidor).
  const actuales = useRef(modelos);
  useEffect(() => {
    actuales.current = modelos;
  }, [modelos]);
  const ir = (nuevos: ModeloRotulo[]) => {
    actuales.current = nuevos;
    setModelos(nuevos);
    const href = urlRotulos(
      nuevos.map((m) => m.productoId),
      origen,
    );
    if (href) window.history.replaceState(null, "", href);
  };
  const porId = useMemo(() => new Map(catalogo.map((m) => [m.productoId, m])), [catalogo]);
  // El buscador es un combo que guarda lo elegido: aquí cada prenda elegida se suma y el campo vuelve a quedar en blanco, con el
  // cursor puesto para la siguiente (antes lo hacía rearmar la pantalla entera en cada prenda).
  const [vueltaBuscador, setVueltaBuscador] = useState(0);
  const sumar = (id: string) => {
    const m = porId.get(id);
    setVueltaBuscador((v) => v + 1);
    if (!m || actuales.current.some((x) => x.productoId === id)) return;
    ir([...actuales.current, { productoId: m.productoId, referencia: m.referencia, marca: m.marca, tallas: m.tallas }]);
  };

  // Quitar una prenda o todas: sin pregunta y con «Deshacer» (vuelven las quitadas, en su lugar, sin perder lo sumado después).
  const ultimoQuitar = useRef(0);
  const avisoQuitar = useRef<number | null>(null);
  const quitar = (ids: readonly string[], cuando: number) => {
    if (cuando - ultimoQuitar.current < ENTRE_QUITAR_MS) return;
    ultimoQuitar.current = cuando;
    const antes = actuales.current;
    const quitadas = antes.filter((m) => ids.includes(m.productoId));
    if (quitadas.length === 0) return;
    ir(antes.filter((m) => !ids.includes(m.productoId)));
    if (avisoQuitar.current !== null) avisar.cerrar(avisoQuitar.current);
    avisoQuitar.current = avisar.exito(quitadas.length === 1 ? `Quitaste ${quitadas[0].referencia}` : `Quitaste las ${quitadas.length} prendas`, {
      detalle: quitadas.length > 1 ? "Sus rótulos ya no se imprimen." : undefined,
      accion: {
        texto: "Deshacer",
        onClick: () => {
          const ahora = actuales.current;
          const siguen = (m: ModeloRotulo) => ahora.some((x) => x.productoId === m.productoId);
          // Las quitadas vuelven a su lugar de antes; lo que se sumó mientras tanto queda al final.
          ir([...antes.filter((m) => quitadas.includes(m) || siguen(m)), ...ahora.filter((x) => !antes.some((m) => m.productoId === x.productoId))]);
        },
      },
      duracion: 7000,
    });
  };

  // Imprimir: primero el cabezal recorre la tira (≈1 s, ver `recorridoDeImpresion`) y después va a la Brother.
  const [recorriendo, setRecorriendo] = useState<{ porRotulo: number } | null>(null);
  const temporizador = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    },
    [],
  );
  const mandar = () => {
    if (total === 0 || enviando || recorriendo || (enElAlmacen && mandando)) return;
    // Lo escrito en unas copias no valió. El botón está arriba y la tira puede ser larga: el porqué sale también aquí.
    if (escrita.frenar()) {
      if (escrita.problema) avisar.aviso(escrita.problema);
      return;
    }
    // Al almacén, sin el recorrido del cabezal: aquí no hay Brother que lo haga.
    if (enElAlmacen) {
      const pedidos = rotulosDelPedido(rotulos, numeros);
      const freno = frenoDeLosRotulos(pedidos);
      if (freno) return void avisar.aviso(freno);
      if (!sedeActiva?.ubicacionId) return void avisar.aviso("Elige tu sede arriba antes de mandar los rótulos al almacén.");
      setPedido(pedirAlAlmacen({ tipo: "rotulos", ubicacionId: sedeActiva.ubicacionId, rotulos: pedidos, total }));
      return;
    }
    const salen = rotulos.filter((r) => (numeros[r.clave] ?? 0) > 0).length;
    const { porRotulo, total: ms } = recorridoDeImpresion(salen);
    if (ms === 0 || prefiereQuieto()) {
      imprimir();
      return;
    }
    setRecorriendo({ porRotulo });
    temporizador.current = window.setTimeout(() => {
      temporizador.current = null;
      setRecorriendo(null);
      imprimir();
    }, ms);
  };

  const elegidos = new Set(modelos.map((m) => m.productoId));
  const opciones: OpcionCombo<string>[] = catalogo
    .filter((m) => !elegidos.has(m.productoId))
    .map((m) => ({
      valor: m.productoId,
      texto: m.referencia,
      detalle: [m.categoria, m.codigo, m.marca].filter(Boolean).join(" · ") || undefined,
      claves: m.codigo ? [m.codigo] : undefined,
    }));
  const lleno = modelos.length >= MAX_MODELOS_EN_URL;
  const vacia = deMarcas ? marcasElegidas.length === 0 : modelos.length === 0;

  // Las marcas: se suman desde su buscador y se quitan con su ✕; viven solo en la pantalla (no tocan la base ni la URL).
  const idsMarcas = new Set(marcasElegidas.map((m) => m.id));
  const opcionesMarca: OpcionCombo<string>[] = marcas.filter((m) => !idsMarcas.has(m.id)).map((m) => ({ valor: m.id, texto: m.nombre }));
  const sumarMarca = (id: string) => {
    setVueltaBuscador((v) => v + 1);
    const m = marcas.find((x) => x.id === id);
    if (m) setMarcasElegidas((actual) => (actual.some((x) => x.id === id) ? actual : [...actual, m]));
  };

  const acciones = vacia ? undefined : (
    // La guía interactiva enciende los dos botones juntos (ADR-0389): el mismo flex que pone la cabecera, para que se vean igual.
    <div data-guia="rotulos.imprimir" className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
      {/* La guía configura la Brother de ESTA computadora: en el celular que manda al almacén no hay nada que configurar. */}
      {!enElAlmacen && <BotonGuiaImpresion />}
      <BotonImprimir peso="primario" cargando={Boolean(recorriendo || enviando || (enElAlmacen && mandando))} disabled={total === 0} onClick={mandar}>
        {total === 0 ? "Nada que imprimir" : enElAlmacen ? `Imprimir ${total} en el almacén` : `Imprimir ${plural(total, "rótulo", "rótulos")}`}
      </BotonImprimir>
    </div>
  );

  return (
    <div className="space-y-8">
      <EncabezadoPagina
        sede={sede}
        titulo="Rótulos de anaquel"
        subtitulo="Para el canto del anaquel o el frente de las bolsas: dice de lejos qué prenda hay ahí, con su marca y sus tallas, o solo el nombre de una marca."
        volver={<Volver {...volver} />}
        acciones={acciones}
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

      {/* El rótulo es el protagonista (Formidable, 2026-10-09): desde 1024 px, la Brother a la derecha; en una columna, después de elegir. */}
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)] xl:gap-10">
        <div className="min-w-0 space-y-4">
          <section aria-labelledby="rotulos-titulo" className="space-y-4 rounded-2xl border border-sand bg-papel p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-guia="rotulos.que">
              <span className="label-cayla text-xs text-taupe">Rótulos de</span>
              <SegmentoDeslizante
                forma="modo"
                etiqueta="Qué rótulos imprimes"
                valor={que}
                onCambio={(c) => setQue(c === "marcas" ? "marcas" : "prendas")}
                opciones={[
                  { clave: "prendas", etiqueta: "Prendas", guia: "rotulos.de-prendas" },
                  { clave: "marcas", etiqueta: "Marcas", guia: "rotulos.de-marcas" },
                ]}
              />
            </div>

            <div className="space-y-1.5" data-guia={vacia && !deMarcas ? "rotulos.vacio" : undefined}>
              <h2 id="rotulos-titulo" className={`font-display leading-tight text-tinta ${vacia ? "text-[32px]" : "text-[26px]"}`}>
                {deMarcas ? "¿Qué marcas van en el rótulo?" : "¿Qué prendas van en este anaquel?"}
              </h2>
              {vacia && (
                <p className="text-detalle text-tinta/70">
                  {deMarcas
                    ? "Búscalas por nombre: cada marca sale en su propio rótulo, con el nombre lo más grande que entra."
                    : "Búscalas por nombre o código y el rótulo sale en la Brother, listo para pegar."}
                </p>
              )}
            </div>

            {deMarcas && (
              <div className="space-y-2.5" data-guia="rotulos.marcas">
                {marcasElegidas.length > 0 && (
                  <>
                    <div className="flex min-h-8 items-center justify-between gap-3">
                      <span className="label-cayla text-xs text-taupe">{plural(marcasElegidas.length, "marca", "marcas")}</span>
                      {marcasElegidas.length >= 2 && (
                        <button type="button" className="btn-cayla btn-peligro !px-3 !py-1.5 text-xs leading-tight" onClick={() => setMarcasElegidas([])}>
                          <Trash2 aria-hidden className="h-3.5 w-3.5" />
                          Quitar todas
                        </button>
                      )}
                    </div>
                    <ul aria-label="Marcas del rótulo" className="flex flex-wrap items-center gap-2">
                      {marcasElegidas.map((m) => (
                        <li key={m.id} className="rot-ficha inline-flex max-w-full items-center gap-1 rounded-full border border-sand bg-crema py-1 pl-3 pr-1 text-sm text-tinta">
                          <span className="truncate">{m.nombre}</span>
                          <button
                            type="button"
                            onClick={() => setMarcasElegidas((actual) => actual.filter((x) => x.id !== m.id))}
                            aria-label={`Quitar ${m.nombre}`}
                            className="area-dedo grid h-7 w-7 shrink-0 place-items-center rounded-full text-taupe transition-colors vd-pasa-gota hover:text-tinta"
                          >
                            <X aria-hidden className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <ComboBuscable
                  key={`marca-${vueltaBuscador}`}
                  autoFocus={vueltaBuscador > 0}
                  etiquetaAccesible="Sumar una marca al rótulo"
                  valor=""
                  onValor={sumarMarca}
                  opciones={opcionesMarca}
                  marcador="Busca la marca" // sugerir-fijo: busca entre todas las marcas, no depende de nada elegido
                  caja
                  className="w-full"
                />
              </div>
            )}

            {!deMarcas && !vacia && (
              <div className="space-y-2.5" data-guia="rotulos.modelos">
                <div className="flex min-h-8 items-center justify-between gap-3">
                  <span className="label-cayla text-xs text-taupe">{plural(modelos.length, "prenda", "prendas")}</span>
                  {modelos.length >= 2 && (
                    <button
                      type="button"
                      className="btn-cayla btn-peligro !px-3 !py-1.5 text-xs leading-tight"
                      onClick={(ev) =>
                        quitar(
                          modelos.map((m) => m.productoId),
                          ev.timeStamp,
                        )
                      }
                    >
                      <Trash2 aria-hidden className="h-3.5 w-3.5" />
                      Quitar todas
                    </button>
                  )}
                </div>
                <ul aria-label="Prendas del rótulo" className="flex flex-wrap items-center gap-2">
                  {modelos.map((m) => (
                    <li key={m.productoId} className="rot-ficha inline-flex max-w-full items-center gap-1 rounded-full border border-sand bg-crema py-1 pl-3 pr-1 text-sm text-tinta">
                      <span className="truncate">{m.referencia}</span>
                      <button
                        type="button"
                        onClick={(ev) => quitar([m.productoId], ev.timeStamp)}
                        aria-label={`Quitar ${m.referencia}`}
                        className="area-dedo grid h-7 w-7 shrink-0 place-items-center rounded-full text-taupe transition-colors vd-pasa-gota hover:text-tinta"
                      >
                        <X aria-hidden className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {!deMarcas && !lleno && (
              <div data-guia="rotulos.agregar">
                <ComboBuscable
                  key={vueltaBuscador}
                  autoFocus={vueltaBuscador > 0}
                  etiquetaAccesible="Sumar una prenda al rótulo"
                  valor=""
                  onValor={sumar}
                  opciones={opciones}
                  marcador="Busca por nombre o código" // sugerir-fijo: busca en todo el catálogo, no depende de nada elegido
                  caja
                  className="w-full"
                />
              </div>
            )}

            {!deMarcas && modelos.length >= 2 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-guia="rotulos.como-salen">
                <span className="label-cayla text-xs text-taupe">Cómo salen</span>
                <SegmentoDeslizante
                  forma="modo"
                  etiqueta="Cómo salen los rótulos"
                  valor={juntar && puedeJuntar ? "juntas" : "una"}
                  onCambio={(c) => setJuntar(c === "juntas")}
                  opciones={[
                    { clave: "una", etiqueta: "Uno por prenda", guia: "rotulos.por-modelo" },
                    { clave: "juntas", etiqueta: "Todas en uno", guia: "rotulos.juntos", deshabilitada: !puedeJuntar, ayuda: puedeJuntar ? undefined : `Juntas se leen hasta ${MAX_JUNTOS} prendas` },
                  ]}
                />
                {!puedeJuntar && <span className="w-full text-xs text-tinta/70">Juntas se leen hasta {MAX_JUNTOS} prendas: con más, va uno por prenda.</span>}
              </div>
            )}

            {/* En el celular nace encendido; en la computadora de siempre no se ve (`muestraElInterruptor`). */}
            {muestraElInterruptor(sinMouse, valorAlmacen) && (
              <Interruptor activo={enElAlmacen} onActivo={(si) => imprimirEnElAlmacen.fijar(si ? "si" : "no")} etiqueta={<b className="font-semibold text-tinta">Imprimir en el almacén</b>} />
            )}

            <p className="border-t border-sand pt-3.5 text-sm text-tinta/70">
              También puedes marcarlas en <b className="font-semibold text-tinta">Productos</b> o en <b className="font-semibold text-tinta">Existencias</b> y tocar «Rótulo».
            </p>
          </section>

          {avisoMac && !enElAlmacen && (
            <div data-guia="rotulos.aviso-mac">
              <AvisoAyudanteMac {...avisoMac} instalar={instalar} mientras="Mientras tanto, «Imprimir» usa el diálogo de Chrome con el mismo papel de las etiquetas." />
            </div>
          )}
        </div>

<TiraBrother rotulos={rotulos} copias={copias} onCopias={(clave, texto) => setCopias((c) => ({ ...c, [clave]: texto }))} escrita={escrita} recorriendo={recorriendo} medir={medir} />
      </div>

      <p className="nota-cayla" data-guia="rotulos.nota">
        <b>Sale en el mismo papel que las etiquetas de precio</b> (62 × 40,1 mm). Si sale corto,
        chico o girado, la{" "}
        <BotonGuiaImpresion className="font-semibold underline underline-offset-2 transition-colors hover:text-rojo">guía de impresión</BotonGuiaImpresion> lo
        muestra paso a paso.
      </p>

      {montado &&
        createPortal(
          // La forma A o B la elige cada computadora en Etiquetas de precio y se recuerda: los rótulos van igual que sus etiquetas.
          <div id="rotulos-print" data-modo={modo} aria-hidden>
            {hoja.map((r, i) => (
              <div key={i} className="rot-hoja">
                <RotuloAnaquel rotulo={r} medir={medir} />
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
