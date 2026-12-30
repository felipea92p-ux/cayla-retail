"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { EtiquetaAhora } from "@/components/alta-producto/guia";
import { Punto } from "@/components/alta-producto/ElegirColores";
import { CuadroEstampado } from "@/components/ui/MuestraEstampado";
import { useFotosDeEstampados } from "@/components/recepcion-envio/useFotosDeEstampados";
import { esEstampado } from "@/lib/color-estampado-reglas";
import { ElegirOpcion } from "@/components/recepcion-envio/BloquePrenda";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { leerCantidad, limpiarCantidad, type ColorAlta } from "@/lib/alta-producto";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { conMiles } from "@/lib/recepcion-modelos-reglas";
import { matrizDe, nombreDeVariante, SOLUCIONES_DANADA, sumasDe, type Conteo, type MatrizRecepcion, type PrendaRecepcion, type SolucionDanada } from "@/lib/recepcion-envio-reglas";
import { pieAlMover } from "@/lib/recepcion-correccion-reglas";
import { claveDeEje, columnasDeLaTabla, cuadreDeTallas, enterSaleDeLaTabla, llenarTodasLasTallas, ordenarTallasVisibles, quitarColor, quitarTalla, tablaEnTarjetas, type BorradorTallas } from "@/lib/recepcion-tallas-reglas";
import { celdaVecina, movimientoDeTecla } from "@/lib/tabla-alta-reglas";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { vibrarAlTocar } from "@/lib/tacto-cliente";

/** Cuánto dura el destello de una casilla tocada: lo que tarda en leerse sin quedarse encendida al tocar la siguiente. */
const MS_DESTELLO = 420;
/** El latido del número al sumar o restar: crece y vuelve, una vez, sin pasarse de largo (sin rebote, ADR-0136). */
const LATIDO_DEL_NUMERO: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.22)" }, { transform: "scale(1)" }];

// La tabla de tallas y colores de un modelo. Vivió en la placa de Contar (Felipe 2026-11-02) y desde el 2026-11-11 se abre en su hoja (`HojaRepartir`, ADR-0645): en la placa
// no cabía. La tabla arranca con las tallas de siempre de la categoría y a cada talla y
// color se le quita o se le agrega. Quitar solo esconde y limpia lo escrito (si había algo, el aviso ofrece «Deshacer»); nunca se borra una variante del catálogo. Agregar abre la hoja
// completa de la prenda, con las tallas como fichas y los colores como muestras (Felipe 2026-11-11: «buscar en un combo es muy complicado»): lo que la prenda ya tiene vuelve a la tabla
// y lo que no tiene se crea ahí. No hay más permisos que los de esa hoja.
//
// Lo escrito se guarda solo cuando reparte justo lo contado, porque en la base las tallas de una prenda siempre suman su cantidad: mientras tanto espera aquí, y esta pantalla lo dice.

type Eje = { clave: string; texto: string };

export function TallasDeLaPlaca({
  prenda,
  cargar,
  coloresCatalogo,
  contadas,
  traerALaVista,
  borrador,
  onCambiar,
  onDejarSuma,
  onCrear,
  conDanadas = false,
  agregando = false,
  soloMover = false,
}: {
  /** `null` mientras se leen sus tallas y colores. */
  prenda: PrendaRecepcion | null;
  /** Lee la prenda con sus tallas y colores. Responde `false` si no se pudo. */
  cargar: () => Promise<boolean>;
  coloresCatalogo: readonly ColorAlta[];
  contadas: number;
  /** Al abrirse, el cursor va a su primera celda. */
  traerALaVista: boolean;
  borrador: BorradorTallas | null;
  onCambiar: (b: BorradorTallas) => void;
  /** «Corrige lo contado a N»: lo repartido manda. */
  onDejarSuma: (n: number) => void;
  /** «Agregar talla o color», o una casilla que la prenda no tiene: se abre la hoja completa de sus tallas y colores, con lo pedido ya marcado. */
  onCrear: (pedida: { tallaId?: string; colorCodigo?: string }) => void;
  /** Se abrió desde «Llegó dañada»: la parte de las dañadas llega abierta y a la vista. */
  conDanadas?: boolean;
  /** «Agregar talla o color» ya está abierto debajo de la tabla: su botón no se repite. */
  agregando?: boolean;
  /** Vuelve de corregir la talla o el color: el total está bien, así que no se ofrece cambiar lo contado. */
  soloMover?: boolean;
}) {
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const leida = !!prenda;
  useEffect(() => {
    if (leida) return;
    let vigente = true;
    void cargar().then((ok) => vigente && setFallo(!ok));
    return () => {
      vigente = false;
    };
    // `cargar` cambia en cada dibujo; lo que importa es si ya está leída y si se pidió reintentar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leida, intento]);

  if (!prenda || !borrador) {
    return (
      // Sin el ancla `recepcion.tallas`: la guía la encontraba aquí, mientras carga, y se quedaba con su lugar cuando la tabla lo reemplazaba
      // (guias:recorrer 2026-12-21: «La hoja de tallas y colores» encendía otra cosa).
      <div className="rc-reparto-tabla">
        {fallo ? (
          <Aviso tono="error" chico accion={<button type="button" className="btn-cayla btn-enlace" onClick={() => { setFallo(false); setIntento((n) => n + 1); }}>Reintentar</button>}>
            No se pudieron leer las tallas y colores de esta prenda.
          </Aviso>
        ) : (
          <p className="text-sm text-taupe">Leyendo sus tallas y colores…</p>
        )}
      </div>
    );
  }
  return <Reparto prenda={prenda} coloresCatalogo={coloresCatalogo} contadas={contadas} traerALaVista={traerALaVista} borrador={borrador} onCambiar={onCambiar} onDejarSuma={onDejarSuma} onCrear={onCrear} conDanadas={conDanadas} agregando={agregando} soloMover={soloMover} />;
}

function Reparto({
  prenda,
  coloresCatalogo,
  contadas,
  traerALaVista,
  borrador,
  onCambiar,
  onDejarSuma,
  onCrear,
  conDanadas,
  agregando,
  soloMover,
}: {
  prenda: PrendaRecepcion;
  coloresCatalogo: readonly ColorAlta[];
  contadas: number;
  traerALaVista: boolean;
  borrador: BorradorTallas;
  onCambiar: (b: BorradorTallas) => void;
  onDejarSuma: (n: number) => void;
  onCrear: (pedida: { tallaId?: string; colorCodigo?: string }) => void;
  conDanadas: boolean;
  agregando: boolean;
  soloMover: boolean;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const matriz = matrizDe(prenda, coloresCatalogo.map((c) => c.codigo));
  const { conteo } = borrador;
  const s = sumasDe(conteo, prenda);
  const cuadre = cuadreDeTallas(conteo, prenda, contadas);
  const cuadra = cuadre.estado === "cuadra";
  const tallas: Eje[] = ordenarTallasVisibles(matriz, borrador.tallas).map((clave) => ({ clave, texto: matriz.tallas.find((t) => claveDeEje(t.id) === clave)?.texto ?? "" }));
  const visiblesColor = new Set(borrador.colores);
  const colores: Eje[] = matriz.colores.filter((c) => visiblesColor.has(claveDeEje(c.codigo))).map((c) => ({ clave: claveDeEje(c.codigo), texto: c.nombre }));
  // «Llenar todas con» (Felipe 2026-11-12, como en Nuevo producto): lo escrito va a cada casilla a la vista, en cada tecla. Vacía o con algo que no es una cantidad,
  // las casillas vuelven a como estaban al entrar a la caja.
  const [relleno, setRelleno] = useState("");
  const antesDelRelleno = useRef(conteo.cantidades);
  const idsALaVista = colores.flatMap((c) => tallas.map((t) => matriz.celda(t.clave === "" ? null : t.clave, c.clave === "" ? null : c.clave)?.id).filter((id): id is string => !!id));
  const rellenoInvalido = relleno !== "" && leerCantidad(limpiarCantidad(relleno)) === null;
  function llenar(texto: string) {
    setRelleno(texto);
    onCambiar({ ...borrador, conteo: { ...conteo, cantidades: llenarTodasLasTallas(conteo.cantidades, idsALaVista, texto, antesDelRelleno.current) } });
  }

  // Al abrirse la hoja, el cursor va a la primera celda, para escribir sin buscar dónde. Con el dedo no: abriría el teclado encima de la tabla antes de verla.
  useEffect(() => {
    const el = raiz.current;
    if (!traerALaVista || !el) return;
    // Desde «Llegó dañada»: se abre esa parte y se trae a la vista; el cursor no va a la tabla de arriba.
    if (conDanadas) {
      if (!conteo.conDanadas) onCambiar({ ...borrador, conteo: { ...conteo, conDanadas: true } });
      requestAnimationFrame(() => el.querySelector('[data-guia="recepcion.danadas-contar"]')?.scrollIntoView({ block: "nearest" }));
      return;
    }
    // Por su `data-variante`, no por una clase: desde que cada casilla es un `PasoCantidad` (2026-11-12) ya ninguna lleva `rc-celda`, y el cursor se quedaba en la × de la hoja.
    if (window.matchMedia("(pointer: fine)").matches) el.querySelector<HTMLInputElement>("input[data-variante]:not(:disabled)")?.focus({ preventScroll: true });
    // Una sola vez, al llegar la tabla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Enter en la última casilla: si lo repartido cuadra con lo contado, el cursor sale de la tabla hacia lo que sigue, el botón del pie de la hoja (llevar lo repartido al stock).
   * Recién repartido, ese botón espera apagado a que lo escrito se guarde: se le da hasta 3 s para encenderse, mientras el cursor siga en la casilla. Si la hoja no tiene pie, va a
   * «Agregar talla o color». Con el reparto a medias el cursor se queda en la casilla (`enterSaleDeLaTabla`, tarea 5 de las 30 de Recibir, 2026-11-14): ahí el botón del pie
   * lleva solo una parte al stock, y un Enter de más abría esa hoja con una cantidad incompleta.
   */
  function salirDeLaTabla() {
    const el = raiz.current;
    const casilla = document.activeElement;
    if (!el || !enterSaleDeLaTabla(cuadre)) return;
    const pie = () => el.parentElement?.querySelector<HTMLElement>("[data-pie-repartir]") ?? null;
    const intentar = (quedan: number) => {
      // La persona ya llevó el cursor a otra parte (o la hoja se cerró): no se le quita.
      if (document.activeElement !== casilla) return;
      const boton = pie()?.querySelector<HTMLElement>("button:not(:disabled)");
      if (boton) return boton.focus();
      if (!pie()?.querySelector("button")) return void el.querySelector<HTMLElement>("[data-pie-tabla] button")?.focus();
      if (quedan > 0) window.setTimeout(() => intentar(quedan - 1), 150);
    };
    intentar(20);
  }

  function quitar(tipo: "talla" | "color", eje: Eje) {
    const r = tipo === "talla" ? quitarTalla(conteo, prenda, eje.clave) : quitarColor(conteo, prenda, eje.clave);
    const antes = borrador;
    onCambiar(tipo === "talla" ? { ...borrador, conteo: r.conteo, tallas: borrador.tallas.filter((t) => t !== eje.clave) } : { ...borrador, conteo: r.conteo, colores: borrador.colores.filter((c) => c !== eje.clave) });
    // Quitar no pregunta: si tenía cantidades, el aviso ofrece deshacerlo (se confirma solo lo que no se puede volver atrás).
    if (r.perdidas > 0) {
      avisar.exito(tipo === "talla" ? `Quitaste la talla ${eje.texto}` : `Quitaste ${eje.texto}`, {
        detalle: `${conMiles(r.perdidas)} ${r.perdidas === 1 ? "prenda" : "prendas"} por repartir otra vez.`,
        accion: { texto: "Deshacer", onClick: () => onCambiar(antes) },
      });
    }
  }

  return (
    <div ref={raiz} className="rc-reparto-tabla" data-guia="recepcion.tallas">
      {/* Cómo va el reparto, arriba y a la vista mientras se escribe. «Es otra prenda» salió a la placa, junto a lo demás que puede pasar con la prenda. */}
      <div className="rc-reparto-cabeza">
        <p className="rc-matriz-total" data-tono={cuadra ? "verde" : "ambar"} aria-live="polite">
          <b>{conMiles(s.contado)}</b>
          <span>de {conMiles(contadas)}</span>
          <span className="text-secundario">{cuadre.texto}</span>
          {!cuadra && <EtiquetaAhora />}
        </p>
        {idsALaVista.length > 1 && (
          <label className="rc-llenar">
            <span>Llenar todas con</span>
            <input // unificar-fijo: la caja chica de la cabecera de la matriz, como «Llenar todas con» de Nuevo producto; su título va al lado
              className="caja-cayla caja-campo"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={7}
              autoComplete="off"
              placeholder="0" // sugerir-fijo: una cantidad, sea la prenda que sea
              value={relleno}
              aria-invalid={rellenoInvalido || undefined}
              title={rellenoInvalido ? "Escribe un número entero, de 0 a 9999" : "Pone esta cantidad en todas las tallas y colores"}
              onFocus={(e) => {
                antesDelRelleno.current = conteo.cantidades;
                e.currentTarget.select();
              }}
              onChange={(e) => llenar(e.target.value)}
              onBlur={() => {
                if (rellenoInvalido) setRelleno("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
          </label>
        )}
      </div>

      <TablaDeTallas
        matriz={matriz}
        productoId={prenda.productoId}
        catalogo={coloresCatalogo}
        tallas={tallas}
        colores={colores}
        valores={conteo.cantidades}
        pregunta="Cuántas llegaron de"
        onValor={(id, texto) => onCambiar({ ...borrador, conteo: { ...conteo, cantidades: { ...conteo.cantidades, [id]: texto } } })}
        onQuitar={quitar}
        onCrear={onCrear}
        alSalir={salirDeLaTabla}
      />

      {!agregando && (
        <div className="rc-matriz-pie" data-pie-tabla>
          {/* Un botón, no dos combos: abre debajo de la tabla todas las tallas y todos los colores a la vista. */}
          <Boton type="button" peso="fantasma" onClick={() => onCrear({})}>
            <span className="inline-flex items-center gap-2">
              <Plus aria-hidden className="h-4 w-4 shrink-0" />
              Agregar talla o color
            </span>
          </Boton>
        </div>
      )}
      {s.invalidas > 0 && <p className="text-sm text-ambar">Las cantidades son números enteros, de 0 a 9999.</p>}
      {(cuadre.estado === "faltan" || cuadre.estado === "sobran") &&
        (soloMover ? (
          <p className="text-sm text-secundario">{pieAlMover(contadas, s.contado)}</p>
        ) : (
          <p className="text-sm text-taupe">
            {cuadre.estado === "faltan" ? "Lleva estas al stock, o sigue repartiendo." : "Se guarda cuando cuadre con lo contado."} Si en total llegaron {conMiles(s.contado)},{" "}
            <button type="button" className="btn-cayla btn-enlace" onClick={() => onDejarSuma(s.contado)}>
              corrige lo contado a {conMiles(s.contado)}
            </button>
          </p>
        ))}

      <Danadas prenda={prenda} matriz={matriz} catalogo={coloresCatalogo} tallas={tallas} colores={colores} conteo={conteo} onConteo={(c) => onCambiar({ ...borrador, conteo: { ...conteo, ...c } })} />
    </div>
  );
}

/** Si hay más de una talla o color, cada uno se puede quitar; lo que no existe en la prenda sale con su «—», y tocarlo la crea. */
function TablaDeTallas({
  matriz,
  productoId,
  catalogo,
  tallas,
  colores,
  valores,
  pregunta,
  topes,
  onValor,
  onQuitar,
  onCrear,
  alSalir,
}: {
  matriz: MatrizRecepcion;
  /** La prenda, para leer la foto de sus estampados. Sin ella, cada color lleva su punto. */
  productoId?: string;
  catalogo: readonly ColorAlta[];
  tallas: readonly Eje[];
  colores: readonly Eje[];
  valores: Readonly<Record<string, string>>;
  pregunta: string;
  /** En «dañadas»: lo que llegó de cada variante (una celda que pasa su tope se marca, y sin nada no se escribe). */
  topes?: Readonly<Record<string, number>>;
  onValor: (varianteId: string, texto: string) => void;
  onQuitar?: (tipo: "talla" | "color", eje: Eje) => void;
  onCrear?: (pedida: { tallaId?: string; colorCodigo?: string }) => void;
  /** Enter en la última casilla de la tabla: a dónde va el cursor. Sin esto, se queda en ella. */
  alSalir?: () => void;
}) {
  const zona = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const porCodigo = new Map(catalogo.map((c) => [c.codigo, c]));
  const fotosEstampado = useFotosDeEstampados(productoId, colores.map((c) => c.clave).filter((c) => { const color = porCodigo.get(c); return color ? esEstampado(color) : false; }));
  // En una hoja angosta (el teléfono), una tarjeta por color con sus tallas debajo, en vez de la tabla (Felipe 2026-12-21: con un color de nombre
  // largo «a penas se muestra una talla de las 6» y había que desplazarla de lado). Se decide por el ancho de la hoja, no de la ventana, antes de pintar.
  const [enTarjetas, setEnTarjetas] = useState(false);
  useLayoutEffect(() => {
    const el = zona.current;
    if (!el) return;
    const medir = () => setEnTarjetas(tablaEnTarjetas(el.clientWidth));
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  // La columna del color se fija solo si la tabla no cabe y hay que desplazarla.
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el || enTarjetas) return;
    const medir = () => el.toggleAttribute("data-desborda", el.scrollWidth > el.clientWidth + 1);
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => obs.disconnect();
  }, [tallas.length, colores.length, enTarjetas]);
  // Cada − y + se siente y se ve (Felipe 2026-12-21: «a veces no se sabe si se hizo clic correctamente»): vibra donde el teléfono sabe, y la casilla
  // destella con lo que pasó (verde al sumar, tinta al restar). Con las animaciones encendidas el número además late una vez.
  const destellos = useRef(new Map<string, number>());
  useEffect(() => {
    const vivos = destellos.current;
    return () => vivos.forEach((t) => window.clearTimeout(t));
  }, []);
  function confirmarToque(id: string, signo: "mas" | "menos") {
    vibrarAlTocar();
    const numero = Array.from(caja.current?.querySelectorAll<HTMLInputElement>("input[data-variante]") ?? []).find((i) => i.dataset.variante === id);
    const celda = numero?.closest<HTMLElement>(".paso-cantidad");
    if (!numero || !celda) return;
    celda.setAttribute("data-destello", signo);
    window.clearTimeout(destellos.current.get(id));
    destellos.current.set(id, window.setTimeout(() => celda.removeAttribute("data-destello"), MS_DESTELLO));
    // La curva del sistema (`--ease-cayla`, ADR-0136), leída de la hoja de estilos: no una escrita a mano.
    if (!prefiereQuieto()) numero.animate(LATIDO_DEL_NUMERO, { duration: 240, easing: getComputedStyle(numero).getPropertyValue("--ease-cayla").trim() || "ease-out" });
  }
  const numero = (id: string) => leerCantidad(valores[id] ?? "") ?? 0;
  const conQuitar = !!onQuitar;
  // El teclado de planilla (tarea 5 de las 30 de Recibir, 2026-11-14): Enter y ↓ bajan por la talla, ↑ y Shift+Enter suben, y Enter al fondo pasa a la talla siguiente,
  // con la misma regla (`movimientoDeTecla`, ADR-0396) que la tabla de Nuevo producto y la de la orden de producción; a diferencia de esas dos, aquí Enter en la última
  // casilla sale de la tabla (`alSalir`), y allá no hace nada. Se suma al Tab, que sigue pasando de número en número
  // (Felipe 2026-11-12). Solo mueve el cursor: no escribe ni guarda. La casilla que la prenda no tiene («—») o que está apagada no cuenta.
  const porTalla = columnasDeLaTabla(tallas.map((t) => t.clave), colores.map((c) => c.clave), (talla, color) => {
    const v = matriz.celda(talla === "" ? null : talla, color === "" ? null : color);
    return v && !(topes !== undefined && (topes[v.id] ?? 0) === 0) ? v.id : null;
  });
  function alTeclear(e: KeyboardEvent<HTMLInputElement>, id: string) {
    if (e.nativeEvent.isComposing) return;
    const mov = movimientoDeTecla(e);
    if (!mov) return;
    const vecina = celdaVecina(porTalla, id, mov);
    // Una flecha en el borde es del navegador (lleva el cursor al inicio o al final del número). Enter nunca: en la última casilla sale de la tabla.
    if (vecina === null && e.key !== "Enter") return;
    e.preventDefault();
    if (vecina !== null) Array.from(caja.current?.querySelectorAll<HTMLInputElement>("input[data-variante]") ?? []).find((i) => i.dataset.variante === vecina)?.focus();
    else if (mov.sentido === 1) alSalir?.();
  }
  /** El punto (o el cuadro del estampado) de un color. */
  const muestraDe = (c: Eje) => {
    const codigo = c.clave === "" ? null : c.clave;
    const color = codigo ? porCodigo.get(codigo) : undefined;
    return codigo && fotosEstampado.get(codigo) ? <CuadroEstampado fotoUrl={fotosEstampado.get(codigo)!} hex={color?.hex} className="h-8 w-8" /> : color && <Punto hex={color.hex} familia={color.familiaColor} tipo={color.tipo} />;
  };
  const totalDe = (c: Eje) =>
    tallas.reduce((a, t) => {
      const v = matriz.celda(t.clave === "" ? null : t.clave, c.clave === "" ? null : c.clave);
      return a + (v ? numero(v.id) : 0);
    }, 0);
  /** Lo que va en el cruce de una talla y un color: su paso de cantidad o, si la prenda no lo tiene, el «—» que lo crea. */
  function casilla(t: Eje, c: Eje, tamano: "celda" | "fila") {
    const codigo = c.clave === "" ? null : c.clave;
    const v = matriz.celda(t.clave === "" ? null : t.clave, codigo);
    if (!v) {
      return onCrear ? (
        <button
          type="button"
          tabIndex={-1}
          className="rc-celda-falta"
          title={`La prenda no tiene ${c.texto} en talla ${t.texto}. Tócala para crearla.`}
          aria-label={`Crear ${c.texto} en talla ${t.texto}`}
          onClick={() => onCrear({ tallaId: t.clave || undefined, colorCodigo: codigo ?? undefined })}
        >
          —
        </button>
      ) : (
        <span className="rc-celda-falta">—</span>
      );
    }
    const tope = topes?.[v.id];
    const sinNada = topes !== undefined && (tope ?? 0) === 0;
    const deMas = tope !== undefined && numero(v.id) > tope;
    return (
      // − y + junto a cada número (Felipe 2026-11-12: «para que sea más fácil de agregar las cantidades»), fuera del Tab: el Tab pasa de número en número (`sinTab`).
      <PasoCantidad
        tamano={tamano}
        sinTab
        tono={deMas ? "atencion" : undefined}
        className="rc-paso-celda"
        menos={{
          etiqueta: `Una menos: ${nombreDeVariante(v)}`,
          deshabilitado: sinNada || numero(v.id) <= 0,
          onClick: () => {
            onValor(v.id, String(Math.max(0, numero(v.id) - 1)));
            confirmarToque(v.id, "menos");
          },
        }}
        mas={{
          etiqueta: `Una más: ${nombreDeVariante(v)}`,
          deshabilitado: sinNada || (tope !== undefined && numero(v.id) >= tope),
          onClick: () => {
            onValor(v.id, String(numero(v.id) + 1));
            confirmarToque(v.id, "mas");
          },
        }}
        campo={{
          type: "text",
          inputMode: "numeric",
          pattern: "[0-9]*",
          maxLength: 7,
          autoComplete: "off",
          placeholder: "0", // sugerir-fijo: una cantidad vacía es cero, sea la prenda que sea
          "aria-label": `${pregunta} ${nombreDeVariante(v)}`,
          "aria-invalid": deMas || leerCantidad(valores[v.id] ?? "") === null || undefined,
          disabled: sinNada,
          value: valores[v.id] ?? "",
          onChange: (e) => onValor(v.id, limpiarCantidad(e.target.value)),
          onFocus: (e) => e.currentTarget.select(),
          onKeyDown: (e) => alTeclear(e, v.id),
          ...({ "data-talla": t.clave, "data-color": c.clave, "data-variante": v.id } as Record<string, string>),
        }}
      />
    );
  }
  const quitarTallaBoton = (t: Eje) =>
    conQuitar &&
    tallas.length > 1 && (
      <button type="button" tabIndex={-1} className="rc-talla-quitar" aria-label={`Quitar la talla ${t.texto}`} title={`Quitar la talla ${t.texto}`} onClick={() => onQuitar?.("talla", t)}>
        <X aria-hidden className="h-3 w-3" />
      </button>
    );
  const quitarColorBoton = (c: Eje) => (
    <button type="button" tabIndex={-1} className="icono-fila area-dedo grid h-8 w-8 place-items-center" aria-label={`Quitar ${c.texto}`} title={`Quitar ${c.texto}`} onClick={() => onQuitar?.("color", c)}>
      <X aria-hidden className="h-4 w-4" />
    </button>
  );

  // En el teléfono: arriba las tallas (cada una se quita con su ×), y una tarjeta por color, con su nombre entero, su total y sus tallas en una
  // cuadrícula que se parte sola. Las mismas casillas, el mismo Tab y el mismo Enter que la tabla: solo cambia dónde va cada una.
  if (enTarjetas) {
    return (
      <div ref={zona} className="rc-matriz-zona">
        <div ref={caja} className="rc-tallas-tarjetas">
          {conQuitar && tallas.length > 1 && (
            <div className="rc-tallas-fila" role="group" aria-label="Tallas">
              {tallas.map((t) => (
                <span key={t.clave} className="rc-talla">
                  <span>{t.texto}</span>
                  {quitarTallaBoton(t)}
                </span>
              ))}
            </div>
          )}
          <ul className="rc-colores-tarjetas">
            {colores.map((c) => (
              <li key={c.clave} className="rc-color-tarjeta">
                <div className="rc-color-tarjeta-cabeza">
                  <span className="rc-color">
                    {muestraDe(c)}
                    <span className="min-w-0">{c.texto || "Sin color"}</span>
                  </span>
                  <span className="rc-color-tarjeta-total">
                    Total <b>{conMiles(totalDe(c))}</b>
                  </span>
                  {conQuitar && colores.length > 1 && quitarColorBoton(c)}
                </div>
                <div className="rc-color-tarjeta-tallas">
                  {tallas.map((t) => (
                    <div key={t.clave} className="rc-talla-celda">
                      {/* El lector oye la talla en el nombre de la casilla («Cuántas llegaron de Negro M»): este rótulo es para el ojo. */}
                      <span aria-hidden className="rc-talla-celda-nombre">
                        {t.texto || "Única"}
                      </span>
                      {casilla(t, c, "fila")}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {colores.length === 0 && <p className="text-sm text-secundario">Agrega el primer color que llegó.</p>}
        </div>
      </div>
    );
  }

  return (
    <div ref={zona} className="rc-matriz-zona">
    <div ref={caja} className="rc-matriz-caja scroll-cayla">
      <table // unificar-fijo: la matriz talla por color de un modelo, no una lista de registros
        className="rc-tabla-tallas"
      >
        <thead>
          <tr>
            <th scope="col">Color</th>
            {tallas.map((t) => (
              <th key={t.clave} scope="col">
                <span className="rc-talla">
                  <span>{t.texto}</span>
                  {quitarTallaBoton(t)}
                </span>
              </th>
            ))}
            <th scope="col">Total</th>
            {conQuitar && colores.length > 1 && (
              <th scope="col">
                <span className="sr-only">Quitar</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {colores.map((c) => (
            <tr key={c.clave}>
              <td>
                <span className="rc-color">
                  {muestraDe(c)}
                  {c.texto}
                </span>
              </td>
              {tallas.map((t) => (
                // Con más de 4 tallas, la celda chica, para que la tabla quepa.
                <td key={t.clave}>{casilla(t, c, tallas.length <= 4 ? "fila" : "celda")}</td>
              ))}
              <td className="rc-fila-total">{conMiles(totalDe(c))}</td>
              {conQuitar && colores.length > 1 && <td>{quitarColorBoton(c)}</td>}
            </tr>
          ))}
          {colores.length === 0 && (
            <tr>
              <td colSpan={tallas.length + 2} className="text-sm text-taupe">
                Agrega el primer color que llegó.
              </td>
            </tr>
          )}
        </tbody>
        {/* El total de cada talla al pie (la tabla con superpoderes: «al pie, el total de lo que ves»), cuando hay más de un color. */}
        {colores.length > 1 && (
          <tfoot>
            <tr className="rc-fila-pie">
              <th scope="row">Total</th>
              {tallas.map((t) => (
                <td key={t.clave}>
                  {conMiles(colores.reduce((a, c) => {
                    const v = matriz.celda(t.clave === "" ? null : t.clave, c.clave === "" ? null : c.clave);
                    return a + (v ? numero(v.id) : 0);
                  }, 0))}
                </td>
              ))}
              <td className="rc-fila-total">
                {conMiles(colores.reduce((a, c) => a + tallas.reduce((b, t) => {
                  const v = matriz.celda(t.clave === "" ? null : t.clave, c.clave === "" ? null : c.clave);
                  return b + (v ? numero(v.id) : 0);
                }, 0), 0))}
              </td>
              {conQuitar && colores.length > 1 && <td />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
    </div>
  );
}

/** «¿Llegó algo dañado?», plegado: cuántas de las contadas, en su talla y color, y si tienen arreglo. Las dañadas no se venden: entran a la cuarentena de la sede. */
function Danadas({
  prenda,
  matriz,
  catalogo,
  tallas,
  colores,
  conteo,
  onConteo,
}: {
  prenda: PrendaRecepcion;
  matriz: MatrizRecepcion;
  catalogo: readonly ColorAlta[];
  tallas: readonly Eje[];
  colores: readonly Eje[];
  conteo: Conteo;
  onConteo: (c: Partial<Conteo>) => void;
}) {
  const s = sumasDe(conteo, prenda);
  const topes: Record<string, number> = {};
  for (const v of prenda.variantes) topes[v.id] = leerCantidad(conteo.cantidades[v.id] ?? "") ?? 0;
  return (
    <div className="space-y-2" data-guia="recepcion.danadas-contar">
      <button
        type="button"
        aria-expanded={conteo.conDanadas}
        onClick={() => onConteo(conteo.conDanadas ? { conDanadas: false, danadas: {}, arreglo: null } : { conDanadas: true })}
        className="flex items-center gap-1.5 text-sm font-semibold text-tinta hover:text-rojo-profundo pointer-coarse:min-h-11" // con el dedo, 44 px de alto (/milimetro 2026-12-21)
      >
        <ChevronDown aria-hidden className={`h-4 w-4 transition-transform duration-(--t-cambio) ease-cayla motion-reduce:transition-none ${conteo.conDanadas ? "rotate-180" : ""}`} />
        {conteo.conDanadas ? "Llegó algo dañado" : "¿Llegó algo dañado?"}
        {s.danadas > 0 && <span className="font-normal text-taupe">· {conMiles(s.danadas)}</span>}
      </button>
      {conteo.conDanadas && (
        <div className="anim-revelar space-y-2">
          <p className="text-sm text-taupe">De las que contaste arriba, en su talla y color.</p>
          <TablaDeTallas matriz={matriz} productoId={prenda.productoId} catalogo={catalogo} tallas={tallas} colores={colores} valores={conteo.danadas} pregunta="Cuántas llegaron dañadas de" topes={topes} onValor={(id, texto) => onConteo({ danadas: { ...conteo.danadas, [id]: texto } })} />
          {s.danadasDeMas.length > 0 && <p className="text-sm text-ambar">No puede haber más dañadas que las que llegaron de esa talla y color.</p>}
          {s.danadas > 0 && (
            <>
              <p className="text-sm font-semibold text-tinta">¿{s.danadas === 1 ? "Tiene" : "Tienen"} arreglo?</p>
              <ElegirOpcion etiqueta="¿Tienen arreglo?" opciones={SOLUCIONES_DANADA.map((o) => ({ valor: o.valor, texto: s.danadas === 1 ? o.textoUna : o.texto }))} valor={conteo.arreglo} onValor={(arreglo) => onConteo({ arreglo: arreglo as SolucionDanada })} />
              <p className="text-sm text-taupe">
                {conteo.arreglo ? SOLUCIONES_DANADA.find((o) => o.valor === conteo.arreglo)?.ayuda : "Las dañadas no se venden: entran a la cuarentena de la sede. Desde Existencias se arreglan, liquidan, regalan, desechan o devuelven."}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
