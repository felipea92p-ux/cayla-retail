"use client";

import type { OfrecidoEnCategoria } from "@/lib/recepcion-altas-reglas";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Check, Minus, Plus, Ruler, TriangleAlert, Undo2, X } from "lucide-react";
import { useFotosDeEstampados } from "@/components/recepcion-envio/useFotosDeEstampados";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { Chip } from "@/components/ui/Chip";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { limpiarCantidad, type ColorAlta } from "@/lib/alta-producto";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { matrizDe, nombreDeVariante, sumasDe, type Conteo, type PrendaRecepcion, type SolucionDanada } from "@/lib/recepcion-envio-reglas";
import { usoDeColores, type CombinacionNueva, type UsoReciente } from "@/lib/recepcion-campo-lista-reglas";
import { alTocar, contraLoQueDijeron, otrosColores, PASOS_DEL_TOQUE } from "@/lib/recepcion-mesa-reglas";
import { conMiles } from "@/lib/recepcion-modelos-reglas";
import { claveDeEje, columnasDeLaTabla, llenarTodasLasTallas, ordenarTallasVisibles, quitarColor, quitarTalla, type BorradorTallas, type MarcasDeLaTabla } from "@/lib/recepcion-tallas-reglas";
import { celdaVecina, movimientoDeTecla } from "@/lib/tabla-alta-reglas";
import { vibrarAlTocar } from "@/lib/tacto-cliente";
import { ListaDeColores } from "./ListaDeColores";
import { ListaDeTallas } from "./ListaDeTallas";
import { Tela, type CategoriaDeLaTela } from "./Tela";

// Las tallas de la prenda que se tiene en la mano (ADR-0781): se cuenta tocando la talla (o escribiendo su número), y lo contado es lo que suman. Reemplaza al
// aro «¿Cuántas llegaron?» y a la hoja «Tallas y colores», que eran dos vueltas a la misma pila. Las medidas: app/estilos/vidrio/recibir-prenda.css.
//
// Aquí no se guarda nada: cada cambio sale por `onCambiar` con la tabla entera, y la pantalla decide (`contadasAlRepartir`). Quitar una talla o un color solo los
// esconde y limpia lo escrito; nunca borra una variante del catálogo.

/** El número late al sumar o restar: crece y vuelve, una vez, sin pasarse de largo (sin rebote, ADR-0136). */
const LATIDO: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.14)" }, { transform: "scale(1)" }];
/** Cuántos toques se pueden deshacer. */
const MEMORIA = 40;

/** Lo que las listas «Color» y «Tallas» ofrecen, y a dónde va lo que se marca. Cada una devuelve qué pasó si no se pudo guardar; `null` si quedó. */
export type ListasDeLaPrenda = {
  categoriaId: string | null;
  uso: UsoReciente | undefined;
  tallasDeLaCategoria: readonly { id: string; valor: string }[];
  tallas: readonly { id: string; valor: string }[];
  onMarcas: (m: Partial<MarcasDeLaTabla>) => Promise<string | null>;
  /** La casilla «—»: una talla de un color que la prenda no tenía. */
  onCasilla: (c: CombinacionNueva) => Promise<string | null>;
  onColorNuevo: (c: ColorAlta) => void;
  /** La categoría empezó a ofrecer una talla que no tenía. */
  onOfrecido: (o: OfrecidoEnCategoria) => void;
};

/** Una casilla de talla: un entero de hasta tres cifras. Lo demás no es una cantidad y no le llega al tablero. */
const REGLA_DE_LA_CASILLA = reglaDeEntero(3);

export function TableroDeTallas({
  prenda,
  coloresCatalogo,
  categoria,
  borrador,
  contadas,
  dijeron,
  soloMover = false,
  abrir = 0,
  llenar = 0,
  onCambiar,
  onDejarSuma,
  listas,
  alTerminar,
}: {
  prenda: PrendaRecepcion;
  coloresCatalogo: readonly ColorAlta[];
  categoria: CategoriaDeLaTela;
  borrador: BorradorTallas;
  /** Lo contado que falta llevar al stock: casi siempre lo que suman las tallas (`contadasAlRepartir`). */
  contadas: number;
  /** Lo que dijeron que venía, o `null`: sin eso no hay contra qué comparar. */
  dijeron: number | null;
  /** Volvió de corregir la talla o el color: el total está bien y no se cambia. */
  soloMover?: boolean;
  /** Cada pedido de escribir trae su propio número: el cursor va a la primera talla. */
  abrir?: number;
  /** Cada pedido de «Llenar todas con…» trae su propio número. */
  llenar?: number;
  onCambiar: (b: BorradorTallas) => void;
  /** «Son 1»: un conteo viejo que solo tenía su número pasa a ser lo que suman las tallas. */
  onDejarSuma: (n: number) => void;
  listas: ListasDeLaPrenda;
  /** Enter en la última talla: el cursor sigue a lo que falta (el costo). */
  alTerminar: () => void;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  /** Con muchas tallas en una pantalla angosta no cabe el «+» de cada casilla (recibir-prenda.css): cuánto suma cada toque no tendría dónde tocarse. */
  const [soloSeEscribe, setSoloSeEscribe] = useState(false);
  useEffect(() => {
    const tablero = raiz.current?.querySelector(".rm-tablero");
    if (!tablero) return;
    const mirar = new ResizeObserver(() => {
      const mas = tablero.querySelector(".rm-mas");
      if (mas) setSoloSeEscribe(getComputedStyle(mas).display === "none");
    });
    mirar.observe(tablero);
    return () => mirar.disconnect();
  }, [borrador.tallas.length]);
  const [paso, setPaso] = useState("1");
  const [danando, setDanando] = useState(false);
  // «Llenar todas con…» llega del «⋯» de la prenda: cada pedido abre su caja, y borrar el número devuelve lo que había al abrirla.
  const [llenando, setLlenando] = useState<string | null>(null);
  const [antesDeLlenar, setAntesDeLlenar] = useState(borrador);
  const [llenarVisto, setLlenarVisto] = useState(llenar);
  if (llenar !== llenarVisto) {
    setLlenarVisto(llenar);
    setLlenando("");
    setAntesDeLlenar(borrador);
  }
  const [pasado, setPasado] = useState<readonly BorradorTallas[]>([]);
  // Escribir «12» es un solo cambio, no dos: se recuerda cómo estaba al entrar a la caja.
  const alEntrar = useRef<BorradorTallas | null>(null);
  const escrita = useCantidadEscrita(REGLA_DE_LA_CASILLA);
  const [abierta, setAbierta] = useState<"colores" | "tallas" | null>(null);
  const botonColor = useRef<HTMLSpanElement>(null);
  const botonTallas = useRef<HTMLSpanElement>(null);
  // La casilla recién creada: el cursor va a ella apenas la prenda llega con su variante.
  const porEscribir = useRef<{ talla: string; color: string } | null>(null);

  const { conteo } = borrador;
  const porCodigo = new Map(coloresCatalogo.map((c) => [c.codigo, c]));
  const matriz = matrizDe(prenda, coloresCatalogo.map((c) => c.codigo));
  const tallas = ordenarTallasVisibles(matriz, borrador.tallas).map((clave) => ({ clave, texto: matriz.tallas.find((t) => claveDeEje(t.id) === clave)?.texto ?? "" }));
  const visibles = new Set(borrador.colores);
  const colores = matriz.colores.filter((c) => visibles.has(claveDeEje(c.codigo)));
  const otros = otrosColores(matriz.colores, visibles, (c) => claveDeEje(c.codigo));
  const fotos = useFotosDeEstampados(prenda.productoId, matriz.colores.flatMap((c) => (c.codigo ? [c.codigo] : [])));
  const s = sumasDe(conteo, prenda);
  const cuadre = contraLoQueDijeron(contadas, dijeron);
  const quita = paso === "-1";
  const varianteDe = (talla: string, color: string) => matriz.celda(talla === "" ? null : talla, color === "" ? null : color);
  const columnas = columnasDeLaTabla(tallas.map((t) => t.clave), colores.map((c) => claveDeEje(c.codigo)), (t, c) => varianteDe(t, c)?.id ?? null);

  const caja = (id: string) => raiz.current?.querySelector<HTMLInputElement>(`input[data-variante="${CSS.escape(id)}"]`) ?? null;
  const primera = columnas[0]?.[0] ?? null;
  useEffect(() => {
    if (!abrir || !primera || !window.matchMedia("(pointer: fine)").matches) return;
    const el = raiz.current?.querySelector<HTMLInputElement>(`input[data-variante="${CSS.escape(primera)}"]`);
    el?.focus({ preventScroll: true });
    // Un pedido, una vez: que después se agregue otra talla no se lleva el cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrir]);

  useEffect(() => {
    const c = porEscribir.current;
    const v = c && prenda.variantes.find((x) => claveDeEje(x.tallaId) === c.talla && claveDeEje(x.colorCodigo) === c.color);
    if (!v) return;
    porEscribir.current = null;
    if (window.matchMedia("(pointer: fine)").matches) raiz.current?.querySelector<HTMLInputElement>(`input[data-variante="${CSS.escape(v.id)}"]`)?.focus({ preventScroll: true });
  }, [prenda]);
  async function crearCasilla(talla: string, color: string) {
    if (porEscribir.current) return;
    porEscribir.current = { talla, color };
    const fallo = await listas.onCasilla({ talla_id: talla || null, color_codigo: color || null });
    if (!fallo) return;
    porEscribir.current = null;
    avisar.error(fallo);
  }

  function cambiar(b: BorradorTallas, desde: BorradorTallas = borrador) {
    setPasado((p) => [...p, desde].slice(-MEMORIA));
    onCambiar(b);
  }
  /** Lo que queda escrito en una talla. Con menos prendas que dañadas, las dañadas bajan con ellas. */
  function poner(id: string, texto: string): BorradorTallas {
    const n = Number(texto) || 0;
    const danadas = { ...conteo.danadas };
    if ((Number(danadas[id]) || 0) > n) {
      if (n > 0) danadas[id] = String(n);
      else delete danadas[id];
    }
    const cantidades = { ...conteo.cantidades };
    if (texto === "") delete cantidades[id];
    else cantidades[id] = texto;
    return { ...borrador, conteo: conDanadas({ ...conteo, cantidades, danadas }) };
  }
  function tocar(id: string, n: number) {
    escrita.olvidar();
    vibrarAlTocar();
    const nuevo = alTocar(conteo.cantidades[id], n);
    if (nuevo === (conteo.cantidades[id] ?? "")) return;
    cambiar(poner(id, nuevo));
    if (!prefiereQuieto()) caja(id)?.animate(LATIDO, { duration: 240, easing: "cubic-bezier(0.2, 0, 0, 1)" });
  }
  /** En «Dañada», cada toque suma una; pasada la última, vuelve a ninguna. */
  function danar(id: string, llegaron: number) {
    vibrarAlTocar();
    const d = ((Number(conteo.danadas[id]) || 0) + 1) % (llegaron + 1);
    const danadas = { ...conteo.danadas };
    if (d > 0) danadas[id] = String(d);
    else delete danadas[id];
    cambiar({ ...borrador, conteo: conDanadas({ ...conteo, danadas }) });
  }
  function deshacer() {
    const antes = pasado.at(-1);
    if (!antes) return;
    setPasado((p) => p.slice(0, -1));
    onCambiar(antes);
  }
  function quitar(tipo: "talla" | "color", clave: string, texto: string) {
    const r = tipo === "talla" ? quitarTalla(conteo, prenda, clave) : quitarColor(conteo, prenda, clave);
    const antes = borrador;
    cambiar(tipo === "talla" ? { ...borrador, conteo: r.conteo, tallas: borrador.tallas.filter((t) => t !== clave) } : { ...borrador, conteo: r.conteo, colores: borrador.colores.filter((c) => c !== clave) });
    // Quitar no pregunta: si tenía cantidades, el aviso ofrece deshacerlo (se confirma solo lo que no se puede volver atrás).
    if (r.perdidas > 0) avisar.exito(tipo === "talla" ? `Quitaste la talla ${texto}` : `Quitaste ${texto}`, { detalle: `Tenía ${conMiles(r.perdidas)}.`, accion: { texto: "Deshacer", onClick: () => onCambiar(antes) } });
  }
  function alTeclear(e: KeyboardEvent<HTMLInputElement>, id: string) {
    if (e.key === "+" || e.key === "-") {
      e.preventDefault();
      return tocar(id, e.key === "+" ? 1 : -1);
    }
    const mov = movimientoDeTecla(e);
    if (!mov) return;
    e.preventDefault();
    const destino = celdaVecina(columnas, id, mov);
    if (destino) return caja(destino)?.focus();
    if (e.key === "Enter" && mov.sentido === 1) alTerminar();
  }

  const ids = columnas.flat();
  const arreglo: SolucionDanada = conteo.arreglo ?? "pendiente";
  return (
    <div ref={raiz} data-guia="recepcion.tallas">
      <div className="rm-total">
        <strong aria-live="polite">{conMiles(contadas)}</strong>
        <p>
          {contadas === 1 ? "prenda" : "prendas"}
          {dijeron ? ` de ${conMiles(dijeron)}` : ""}
        </p>
        {cuadre && (
          <Chip tono={cuadre.cuadra ? "verde" : "ambar"} versalitas={false}>
            {cuadre.cuadra && <Check aria-hidden className="h-3 w-3" />}
            {cuadre.texto}
          </Chip>
        )}
        {!soloSeEscribe && (
          <SegmentoDeslizante
            forma="modo"
            etiqueta="Cuánto suma cada toque"
            valor={paso}
            onCambio={setPaso}
            opciones={PASOS_DEL_TOQUE.map((n) => ({ clave: String(n), etiqueta: n < 0 ? "−1" : `+${n}`, ayuda: n < 0 ? "Cada toque quita 1" : `Cada toque suma ${n}` }))}
          />
        )}
      </div>

      {/* Contó antes solo el número, o volvió de corregir: las tallas todavía no suman lo contado. */}
      {s.contado !== contadas && contadas > 0 && (
        <p className="rm-nota" aria-live="polite">
          {s.contado < contadas ? `Faltan ${conMiles(contadas - s.contado)} por repartir.` : `Te pasaste por ${conMiles(s.contado - contadas)}.`}
          {!soloMover && s.contado > 0 && (
            <button type="button" className="btn-cayla btn-enlace" onClick={() => onDejarSuma(s.contado)}>
              {s.contado === 1 ? "Llegó solo 1" : `Llegaron solo ${conMiles(s.contado)}`}
            </button>
          )}
        </p>
      )}

      <div className="rm-tablero" data-danadas={danando || undefined} style={{ "--rm-n": tallas.length, "--rm-col": Math.min(Math.max(tallas.length, 1), 4) } as CSSProperties}>
        <span className="rm-esquina rm-th" />
        {tallas.map((t) => (
          <span key={t.clave} className="rm-th">
            {t.texto}
            {tallas.length > 1 && (
              <button type="button" className="rm-fuera" aria-label={`Quitar la talla ${t.texto}`} title={`Quitar la talla ${t.texto}`} onClick={() => quitar("talla", t.clave, t.texto)}>
                <X aria-hidden className="h-3.5 w-3.5" />
              </button>
            )}
          </span>
        ))}
        <span className="rm-th rm-th-total">Total</span>
        {colores.map((c) => {
          const clave = claveDeEje(c.codigo);
          const total = tallas.reduce((a, t) => a + (Number(conteo.cantidades[varianteDe(t.clave, clave)?.id ?? ""]) || 0), 0);
          return (
            <div key={clave} className="rm-fila">
              <div className="rm-rh">
                <Tela foto={fotos.get(clave) ?? null} colorHex={porCodigo.get(clave)?.hex ?? null} categoria={categoria} ancho={42} />
                <b>{c.nombre}</b>
                {colores.length > 1 && (
                  <button type="button" className="rm-fuera" aria-label={`Quitar ${c.nombre}`} title={`Quitar ${c.nombre}`} onClick={() => quitar("color", clave, c.nombre)}>
                    <X aria-hidden className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {tallas.map((t) => {
                const v = varianteDe(t.clave, clave);
                if (!v)
                  return (
                    <div key={t.clave} className="rm-celda" data-no-hay>
                      <button type="button" className="rm-celda-crear" title={`${c.nombre} no tiene talla ${t.texto}: agregarla`} aria-label={`${c.nombre} no tiene talla ${t.texto}. Agregarla`} onClick={() => void crearCasilla(t.clave, clave)}>
                        —
                      </button>
                      <span aria-hidden className="rm-tl">{t.texto}</span>
                    </div>
                  );
                const n = Number(conteo.cantidades[v.id]) || 0;
                const d = Number(conteo.danadas[v.id]) || 0;
                const nombre = nombreDeVariante(v);
                return (
                  <div key={t.clave} className="rm-celda" data-n={n || undefined} data-d={d || undefined}>
                    {danando ? (
                      <>
                        <button type="button" className="rm-danar" disabled={n === 0} aria-label={`${nombre}: ${n}, dañadas ${d}`} onClick={() => danar(v.id, n)}>
                          {n || ""}
                        </button>
                        <span aria-hidden className="rm-tl">{t.texto}</span>
                      </>
                    ) : (
                      <div className="rm-ce">
                        <button type="button" tabIndex={-1} className="rm-menos" aria-label={`Quitar 1 de ${nombre}`} onClick={() => tocar(v.id, -1)}>
                          <Minus aria-hidden />
                        </button>
                        <label className="rm-num">
                          <span aria-hidden className="rm-tl">{t.texto}</span>
                          <input // unificar-fijo: la casilla de la talla ES el número grande que se toca y se escribe (maqueta aprobada, ADR-0781); `CampoTexto` trae su caja
                            data-variante={v.id}
                            aria-label={`Cuántas llegaron de ${nombre}`}
                            inputMode="numeric"
                            enterKeyHint="next"
                            maxLength={3}
                            autoComplete="off"
                            placeholder="0" // sugerir-fijo: una cantidad, sea la prenda que sea
                            value={escrita.invalida(v.id) ? escrita.texto(v.id) : n === 0 ? "" : String(n)}
                            aria-invalid={escrita.invalida(v.id) || undefined}
                            onFocus={(e) => {
                              alEntrar.current = borrador;
                              escrita.empezar(v.id, n === 0 ? "" : String(n));
                              e.currentTarget.select();
                            }}
                            onBlur={() => escrita.terminar(v.id)}
                            onChange={(e) =>
                              // Lo que no es un número entero («1,5», una letra) se queda a la vista con su porqué y al tablero no le llega: antes
                              // dejaba «NaN» guardado sin verse, o se volvía otro número (auditoría 2026-12-30).
                              escrita.escribir(v.id, e.target.value, n === 0 ? "" : String(n), (valor) => {
                                const texto = valor === "" || Number(valor) === 0 ? "" : String(Number(valor));
                                if (texto === (n === 0 ? "" : String(n))) return;
                                const b = poner(v.id, texto);
                                if (!alEntrar.current) return onCambiar(b);
                                cambiar(b, alEntrar.current);
                                alEntrar.current = null;
                              })
                            }
                            onKeyDown={(e) => alTeclear(e, v.id)}
                          />
                        </label>
                        <button type="button" tabIndex={-1} className="rm-mas" aria-label={`${quita ? "Quitar 1" : `Sumar ${paso}`} de ${nombre}`} onClick={() => tocar(v.id, Number(paso))}>
                          {paso === "1" ? <Plus aria-hidden /> : quita ? <Minus aria-hidden /> : `+${paso}`}
                        </button>
                      </div>
                    )}
                    {d > 0 && <span className="rm-rot">{d}</span>}
                  </div>
                );
              })}
              <span className="rm-ft">{total ? conMiles(total) : ""}</span>
            </div>
          );
        })}
      </div>

      {escrita.problema && (
        <Aviso tono="atencion" chico className="mt-3">
          {escrita.problema}
        </Aviso>
      )}
      {danando && (
        <div className="rm-dice" data-guia="recepcion.danadas-contar">
          <span className="flex items-start gap-2.5">
            <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            Toca la talla que llegó dañada. No entra al stock.
          </span>
          <SegmentoDeslizante
            forma="modo"
            etiqueta="¿Tiene arreglo?"
            valor={arreglo}
            onCambio={(v) => cambiar({ ...borrador, conteo: { ...conteo, arreglo: v as SolucionDanada } })}
            opciones={[
              { clave: "pendiente", etiqueta: "Tiene arreglo", ayuda: "Queda aparte hasta que se arregle" },
              { clave: "sin_solucion", etiqueta: "No tiene", ayuda: "Queda aparte para liquidar, regalar, desechar o devolver" },
            ]}
          />
        </div>
      )}
      {llenando !== null && (
        <label className="rm-dice">
          <span>Llenar todas con</span>
          <input // unificar-fijo: la caja chica de siempre para llenar la matriz, con su título al lado (como en Nuevo producto)
            autoFocus
            className="caja-cayla caja-campo rm-llenar"
            inputMode="numeric"
            maxLength={3}
            autoComplete="off"
            placeholder="0" // sugerir-fijo: una cantidad, sea la prenda que sea
            value={llenando}
            onChange={(e) => {
              const texto = limpiarCantidad(e.target.value).slice(0, 3);
              // Llenar todas es un solo cambio en la memoria de «Deshacer», tenga el número que tenga; si se borra el número, no hubo cambio.
              if (llenando === "" && texto !== "") setPasado((p) => [...p, antesDeLlenar].slice(-MEMORIA));
              if (llenando !== "" && texto === "") setPasado((p) => p.slice(0, -1));
              setLlenando(texto);
              onCambiar(texto === "" ? antesDeLlenar : { ...borrador, conteo: conDanadas({ ...conteo, cantidades: llenarTodasLasTallas(conteo.cantidades, ids, texto, antesDeLlenar.conteo.cantidades) }) });
            }}
            onBlur={() => setLlenando(null)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              setLlenando(null);
            }}
          />
        </label>
      )}

      <div className="rm-herr">
        <span className="rm-otros">
          {otros.aLaVista.map((c) => {
            const clave = claveDeEje(c.codigo);
            return (
              <button key={clave} type="button" className="rm-otro" aria-label={`Llegó en ${c.nombre}`} title={`Llegó en ${c.nombre}`} onClick={() => cambiar({ ...borrador, colores: [...borrador.colores, clave] })}>
                <Tela foto={fotos.get(clave) ?? null} colorHex={porCodigo.get(clave)?.hex ?? null} categoria={categoria} ancho={34} />
              </button>
            );
          })}
          <span ref={botonColor} className="inline-flex shrink-0">
            <Boton type="button" peso="fantasma" data-guia="recepcion.colores" aria-haspopup="dialog" aria-expanded={abierta === "colores"} onClick={() => setAbierta("colores")}>
              <span className="inline-flex items-center gap-2">
                <Plus aria-hidden className="h-4 w-4 shrink-0" />
                <span>
                  Color
                  {otros.mas > 0 && <span className="rm-otros-mas">, {otros.mas} más</span>}
                </span>
              </span>
            </Boton>
          </span>
        </span>
        <span className="rm-herr-d">
          <span ref={botonTallas} className="inline-flex shrink-0">
            <Boton type="button" peso="fantasma" aria-haspopup="dialog" aria-expanded={abierta === "tallas"} onClick={() => setAbierta("tallas")}>
              <span className="inline-flex items-center gap-2">
                <Ruler aria-hidden className="h-4 w-4 shrink-0" />
                Tallas
              </span>
            </Boton>
          </span>
          <Boton type="button" peso="fantasma" aria-pressed={danando} data-guia="recepcion.danada" onClick={() => setDanando((d) => !d)}>
            <span className="inline-flex items-center gap-2">
              <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" />
              Dañada
            </span>
          </Boton>
          <button type="button" className="rm-deshacer" disabled={pasado.length === 0} aria-label="Deshacer el último toque" title="Deshacer" onClick={deshacer}>
            <Undo2 aria-hidden className="h-4 w-4" />
          </button>
        </span>
      </div>

      {abierta === "colores" && (
        <ListaDeColores
          control={botonColor}
          // Un color de la prenda que el catálogo ya no ofrece (desactivado) también se puede marcar: la prenda lo tiene.
          colores={[...coloresCatalogo, ...matriz.colores.flatMap((c) => (c.codigo && !porCodigo.has(c.codigo) ? [{ codigo: c.codigo, nombre: c.nombre, hex: null, familiaColor: "" }] : []))]}
          uso={usoDeColores(listas.uso, listas.categoriaId)}
          suyos={matriz.colores.flatMap((c) => (c.codigo ? [c.codigo] : []))}
          elegidos={borrador.colores.filter((c) => c !== "")}
          onListo={(colorCodigos) => listas.onMarcas({ colorCodigos })}
          onColorNuevo={listas.onColorNuevo}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {abierta === "tallas" && (
        <ListaDeTallas
          control={botonTallas}
          deLaCategoria={listas.tallasDeLaCategoria}
          todas={listas.tallas}
          categoria={categoria?.nombre ?? null}
          categoriaId={listas.categoriaId}
          onOfrecido={listas.onOfrecido}
          elegidas={borrador.tallas.filter((t) => t !== "")}
          onListo={(tallaIds) => listas.onMarcas({ tallaIds })}
          onCerrar={() => setAbierta(null)}
        />
      )}
    </div>
  );
}

/** Con alguna dañada, el conteo las lleva y dice si tienen arreglo (de fábrica, sí: es lo que dice el selector); sin ninguna, no lleva nada. */
function conDanadas(c: Conteo): Conteo {
  const hay = Object.values(c.danadas).some((d) => (Number(d) || 0) > 0);
  return hay ? { ...c, conDanadas: true, arreglo: c.arreglo ?? "pendiente" } : { ...c, conDanadas: false, danadas: {} };
}
