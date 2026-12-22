"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type Ref } from "react";
import { ArrowRight, Ban, Banknote, Check, FileText, ImagePlus, Package, QrCode, Repeat, RotateCcw, Shirt, Sparkles, Tag, TriangleAlert, Truck } from "lucide-react";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { useConDedo } from "@/components/ui/useEnCelular";
import { vibrarAlTocar } from "@/lib/tacto-cliente";
import { LineaDeDatos } from "@/components/ui/LineaDeDatos";
import { EtiquetaAhora } from "@/components/alta-producto/guia";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, HiloEnEspera, Interruptor } from "@/components/ui/campos";
import { BotonFoto, BotonQuitarFoto } from "@/components/alta-producto/FotosAlta";
import { ACEPTA_FOTO_TOMADA, TEXTO_DEL_ESTADO, type EstadoDeLaFoto } from "@/lib/recepcion-foto-reglas";
import { LapizEditar } from "@/components/ui/BotonEditar";
import { Chip } from "@/components/ui/Chip";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Volver } from "@/components/ui/Volver";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { atajosDelDial } from "@/lib/recepcion-dial-reglas";
import { marcaDeLinea, primerNombre, textoPrendas } from "@/lib/recepcion-conteo-reglas";
import { esCategoriaPorDefinir } from "@/lib/recepcion-envio-reglas";
import { descripcionDelGrupo } from "@/lib/recepcion-grupos-reglas";
import { conMiles, contadorDeParada, costoDeLaParada, lineasDeLaParada, nombreDeParada, textoDeCosto, tipoDeParada, type ParadaDelConteo } from "@/lib/recepcion-modelos-reglas";
import { EstadoModelo } from "./CategoriasAcordeon";
import type { ClavePaso, NavegacionDelPaso, PasoDelModelo } from "@/lib/recepcion-pasos-reglas";
import { LoQueAnotoCompras } from "./LoQueAnotoCompras";
import { Dial } from "./Dial";
import type { EstadoGuardado } from "./RecibirContando";

// La mitad derecha: lo que se está contando (Felipe 2026-11-02, de su boceto; el Dial es el de ADR-0575; en dos mitades desde el 2026-11-11, ADR-0645). El mismo esqueleto que la lista:
// cabeza (la prenda con su foto, su marca y su costo), cuerpo que corre (1 · cuántas llegaron, con el aro y «Llegaron las N» grande; 2 · sus tallas y colores, si se quiere) y pie fijo
// (a qué ir si falta algo y «Revisar y cerrar»: desde el 2026-11-12 sin «Anterior» ni «Siguiente», y el cierre pasó de la lista a este pie). Lo guarda la
// pantalla: aquí solo se dice qué dejó la persona.

export function PlacaDelModelo({
  parada,
  sinAviso,
  creadaAqui = false,
  foto,
  faltanTallas,
  guardado,
  error,
  onReintentar,
  pasoTallas,
  abrirNumero,
  pendiente,
  sinTallasEn,
  hayFiltroPuesto,
  todoContado,
  filaSeguir,
  onPoner,
  onDeUnToque,
  onPendiente,
  onSinTallas,
  cierre,
  onQuitarFiltro,
  onEnter,
  onDanada,
  onOtraPrenda,
  notaDeAlgo,
  observacion,
  observaciones,
  identificar,
  onEditarNombre,
  onCorregirLinea,
  tallas,
  crearEsElBoton = false,
  onDejarParaDespues,
  pasos,
  pasoAbierto = null,
  navegacionDelPaso: navegacion = null,
  siguienteNegro = false,
  onCambiarPaso,
  onAnterior,
  onSiguiente,
  onFoto,
  onFotoCelular,
  fotoTomada = false,
  estadoFoto = null,
  sinFondo,
  onQuitarFoto,
}: {
  parada: ParadaDelConteo;
  sinAviso: boolean;
  /** La prenda nació en este envío: no es «Reposición» (no lleva píldora). */
  creadaAqui?: boolean;
  foto: string | null;
  faltanTallas: boolean;
  guardado: EstadoGuardado | null;
  error: string | null;
  /** Vuelve a mandar lo que no se pudo guardar. */
  onReintentar: () => void;
  /** Cómo va el paso 2: espera (sin número o nada que hacer ahora), toca o ya está. */
  pasoTallas: "falta" | "toca" | "hecha";
  /** El pedido de abrir el número para escribir (0 = ninguno): viene de apretar Enter en lo anterior o de elegir algo sin contar. Cada pedido trae un número distinto. */
  abrirNumero: number;
  /** El próximo modelo sin contar del envío (dando la vuelta): el pie lleva a él. `null` con todo contado. */
  pendiente: ParadaDelConteo | null;
  hayFiltroPuesto: boolean;
  /** Ya no queda nada por contar: el botón principal de la pantalla pasa a ser «Revisar y cerrar», en la lista. */
  todoContado: boolean;
  /** El pie del contador: Enter sin un modelo en cero adonde ir deja el cursor aquí (`destinoDelEnter`). */
  filaSeguir: Ref<HTMLDivElement>;
  /** La persona dejó este número: la pantalla lo guarda en la línea que le toca. */
  onPoner: (n: number) => void;
  /** «Llegaron las N» o «Poner en cero»: pisan lo contado de un toque, y se pueden deshacer. */
  onDeUnToque: (n: number) => void;
  onPendiente: (e: MouseEvent) => void;
  /** Con todo contado: el siguiente modelo que quedó sin tallas (la segunda pasada). Es una sugerencia, no frena el cierre. */
  sinTallasEn: ParadaDelConteo | null;
  onSinTallas: (e: MouseEvent) => void;
  /** «Revisar y cerrar» (`BotonCerrarConteo`), a la derecha del pie del contador: el único de la pantalla en escritorio. */
  cierre?: ReactNode;
  onQuitarFiltro: () => void;
  onEnter: () => void;
  /** «Llegó dañada»: abre la hoja de tallas en la parte de las dañadas. Sin ella, el botón va apagado y `notaDeAlgo` dice por qué. */
  onDanada?: () => void;
  /** «Es otra prenda»: al tenerla en la mano se vio que era otra. */
  onOtraPrenda?: () => void;
  /** Por qué alguno de los dos está apagado, a la vista. Antes de contar no se repite: lo dice la tarjeta de tallas, justo arriba («Primero cuenta cuántas llegaron»). */
  notaDeAlgo?: string | null;
  /** El botón «Anotar algo». */
  observacion: ReactNode;
  /** Lo ya anotado. */
  observaciones: ReactNode;
  /** Lo que falta decir de un número suelto de antes. */
  identificar: ReactNode;
  /** Ponerle su nombre al modelo, o cambiárselo. */
  onEditarNombre: () => void;
  /** Corregir la categoría y la marca de un modelo «por crear» que vino anotado en la compra (Felipe 2026-11-12). Sin ella, no se ofrece. */
  onCorregirLinea?: () => void;
  /** La tarjeta de tallas y colores: dice cómo va y abre la hoja donde se reparten. */
  tallas: ReactNode;
  /** Una nueva por crear: el paso «Crear la prenda» es su botón «Crear o asociar», sin otro título encima. */
  crearEsElBoton?: boolean;
  /** «Dejar para después» de una nueva por crear: en el teléfono va en el pie del paso, junto a la flecha de volver (Felipe 2026-12-21: «se nota
      todo muy desordenado»; eran cuatro renglones: el estado, el botón, el enlace y la flecha). En la computadora sigue en la tarjeta. */
  onDejarParaDespues?: () => void;
  /** Los pasos del modelo hasta la venta (ADR-0699, forma A que eligió Felipe 2026-11-24): son el cuerpo de la placa, uno bajo otro. `null`: sin pasos (no llegó). */
  pasos?: readonly PasoDelModelo[] | null;
  /** El paso que se ve abierto: el que toca, o el que la persona eligió mirar (contando, o con la flecha de volver). */
  pasoAbierto?: ClavePaso | null;
  /** La flecha de volver y «Siguiente» del paso abierto (`navegacionDelPaso`). No es la `navegacion` de un cajón que pasa de registro (ADR-0736). */
  navegacionDelPaso?: NavegacionDelPaso | null;
  /** «Siguiente» es el botón negro de la pantalla (con algo contado, o de vuelta en un paso hecho); si no, va en gris. */
  siguienteNegro?: boolean;
  /** «Cambiar» en un paso hecho (lo contado, las tallas). */
  onCambiarPaso?: (clave: ClavePaso) => void;
  /** La flecha de volver: abre el paso de antes que se puede volver a mirar. */
  onAnterior?: (clave: ClavePaso) => void;
  /** «Siguiente» (también Enter y las respuestas de un toque, con `respondio`): lo contado queda dicho y se abre lo que toca. */
  onSiguiente?: (respondio?: boolean) => void;
  /** Tomar la foto de un modelo nuevo que todavía no tiene prenda (ADR-0699): sirve para reconocerlo y entra sola al crearla. Sin ella, no se ofrece. */
  onFoto?: (archivo: File) => void;
  /** «Con el celular»: abre el QR para tomar la foto con el celular, sin sesión (ADR-0699, 2c). */
  onFotoCelular?: () => void;
  /** Ya se tomó una: el botón dice «Cambiar foto». */
  fotoTomada?: boolean;
  /** Algo de la foto está en camino (se trae del celular, o se le quita el fondo): la miniatura lo dice en su franja. */
  estadoFoto?: EstadoDeLaFoto;
  /** «Quitar fondo» de la foto tomada (la foto de catálogo con IA). Sin él (la cuenta no puede usar la IA, o no hay foto), no se ofrece. */
  sinFondo?: { activo: boolean; onCambiar: (si: boolean) => void };
  /** Quitar la foto tomada (todavía no se subió nada: no se pregunta). */
  onQuitarFoto?: () => void;
}) {
  const { grupo, modelo } = parada;
  const p = grupo.principal;
  const conDedo = useConDedo();
  const porDefinir = !!p.categoria && esCategoriaPorDefinir(p.categoria);
  const hayConteo = modelo ? modelo.contado : true;
  // Sin modelo, lo contado de antes que todavía no es de ninguno: nunca se compara con lo que dijeron. Es el mismo número que mira Enter (`destinoDelEnter`).
  const contadas = contadorDeParada(parada);
  const dijeron = modelo ? modelo.esperadas : null;
  // Un modelo se puede bajar hasta 0 (no llegó) o hasta lo que ya entró al stock.
  const minimo = modelo ? modelo.enStock : 0;
  const enStock = modelo ? modelo.enStock : 0;
  // Lo que ya entró al stock ya tiene sus tallas: de eso no hay nada que decidir.
  const yaEntroTodo = !!modelo && modelo.enStock > 0 && modelo.contadas === modelo.enStock;
  const poner = (n: number) => onPoner(Math.max(minimo, Math.max(0, n)));
  const deUnToque = (n: number) => onDeUnToque(Math.max(minimo, Math.max(0, n)));
  const [atajoChico, atajoGrande] = atajosDelDial(dijeron, contadas);
  const yaLlegaron = hayConteo && dijeron != null && dijeron === contadas;
  const noLlego = hayConteo && contadas === 0;
  const diferencia = hayConteo && modelo?.estado !== "contado" ? contadas - (dijeron ?? 0) : null;
  const tipo = tipoDeParada(parada);
  const costo = costoDeLaParada(parada);

  const contoNombre = lineasDeLaParada(parada)
    .map((l) => l.conteo)
    .filter((c): c is NonNullable<typeof c> => c !== null && !!c.contadoPor?.nombre)
    .sort((a, b) => (b.contadoEn ?? "").localeCompare(a.contadoEn ?? ""))[0]?.contadoPor?.nombre;
  // Con el primer nombre («Contó Felipe»): con el apellido no cabía junto a «Añadir foto» y el lápiz, y se leía «Contó Felipe Al…» (/milimetro
  // 2026-12-21). El nombre entero va en su globo.
  const llevaCuenta = guardado === "guardando" ? "Guardando…" : guardado === "guardado" ? "Guardado" : contoNombre ? `Contó ${primerNombre(contoNombre)}` : null; // unificar-fijo: el estado de lo que se guarda solo, no un botón (como la planilla de Contar)
  const nombre = modelo ? modelo.nombre : p.categoria ? p.categoria.nombre.toLowerCase() : "prendas";
  const descripcion = modelo ? null : descripcionDelGrupo(grupo);

  // «Llegaron las N» deja el número listo de un toque. Si con eso toca repartir, el contador baja hasta la tarjeta de tallas (Felipe 2026-11-11, cambio 1 de
  // /formidable): a 1440×900 «Repartir tallas y colores» quedaba 71 px bajo el borde y había que buscarlo. Baja la mitad del contador, no la página; donde esa
  // mitad no tiene su propio scroll (apiladas, el celular), baja la página lo justo, sin meter la tarjeta bajo la isla. Con + y − no se mueve nada: la persona
  // sigue ajustando. Se mira el DOM después de pintar: ahí ya está dicho si el paso 2 «toca».
  const cuerpo = useRef<HTMLDivElement>(null);
  const bloqueTallas = useRef<HTMLElement>(null);
  const bajarALasTallas = () => {
    const c = cuerpo.current;
    const b = bloqueTallas.current;
    if (!c || !b || b.querySelector(".rc-paso")?.getAttribute("data-estado") !== "toca") return;
    const behavior = prefiereQuieto() ? "auto" : "smooth";
    const caja = b.getBoundingClientRect();
    if (c.scrollHeight > c.clientHeight + 1) {
      const marco = c.getBoundingClientRect();
      const falta = caja.bottom - marco.bottom;
      if (falta > 0) c.scrollBy({ top: Math.min(falta, caja.top - marco.top), behavior });
      return;
    }
    const isla = document.querySelector<HTMLElement>(".rc-isla")?.getBoundingClientRect();
    const fondo = isla && isla.height > 0 ? isla.top - 12 : window.innerHeight - 16;
    if (caja.bottom > fondo) window.scrollBy({ top: caja.bottom - fondo, behavior });
  };
  // «Llegaron las N» y, si la tarjeta de tallas no se ve (el contador angosto la pone debajo), baja hasta ella. Ya no pliega el paso 1: con el paso 2 al lado
  // (Felipe 2026-11-12, mesa del contador) el dial no queda cortado.
  const llegaronTodas = (n: number) => {
    deUnToque(n);
    // Es una respuesta, como Enter: cuenta como «Siguiente» (Felipe 2026-12-07).
    onSiguiente?.(true);
    requestAnimationFrame(() => requestAnimationFrame(bajarALasTallas));
  };
  // Lo que anotó Compras de este modelo (Felipe 2026-11-12): la foto se toca y lo abre en una hoja. Sin línea de compra (un envío sin aviso), no hay nada que mostrar.
  const lineasDeCompra = lineasDeLaParada(parada).map((l) => l.linea).filter((l): l is NonNullable<typeof l> => l !== null);
  const [verCompra, setVerCompra] = useState(false);
  const precioSugerido = lineasDeCompra.find((l) => l.precioVentaSugerido != null)?.precioVentaSugerido ?? null;
  const marcaTexto = p.categoria ? marcaDeLinea(p).nombre : null;
  // El paso 2, la columna de la derecha (Felipe 2026-11-12, mesa del contador: «una línea separará al medio el paso 1 y el paso 2; de esta manera los
  // botones de abajo ya no quedan fuera de vista»). El estado del modelo («Faltan tallas») va aquí, sobre la tarjeta: es de las tallas.
  // `tituloOculto`: el paso «Crear la prenda» de una nueva por crear es su botón, «Crear o asociar» (Felipe 2026-12-07): su nombre queda para el lector.
  const bloqueDeTallas = (titulo = "Tallas y colores", tituloOculto = false) =>
    modelo ? (
      <section ref={bloqueTallas} className="rc-bloque rc-paso-dos" aria-label={titulo}>
        {/* Oculto, solo en la computadora: en el teléfono el botón toma todo el ancho y el número del paso quedaba sin nombre a su lado (Felipe 2026-12-21). */}
        <div className={tituloOculto ? "rc-bloque-titulo rc-titulo-celular" : "rc-bloque-titulo"}>
          <span className="rc-paso" data-estado={pasoTallas} aria-hidden>
            {pasoTallas === "hecha" ? <Check className="h-4 w-4" /> : 2}
          </span>
          <h3 className="rc-bloque-nombre">{titulo}</h3>
          <span className="rc-bloque-estado">
            {yaEntroTodo ? <Chip tono="verde">Ya en el stock</Chip> : modelo.conTallas && modelo.productoId ? <Chip tono="verde">Entra al stock</Chip> : pasoTallas === "toca" && hayConteo ? <EtiquetaAhora /> : null}
          </span>
        </div>
        {hayConteo && (
          <div className="rc-paso-dos-estado">
            <EstadoModelo m={modelo} faltanTallas={faltanTallas} sinAviso={sinAviso} />
          </div>
        )}
        {tallas}
      </section>
    ) : null;
  // Al pasar a otro paso, la placa lo centra y lo enciende (Felipe 2026-11-24: «un foco cuando pasas a otro paso y te centre en lo que debes
  // hacer»): la luz difuminada de la guía de foco (`data-llamado`, alta-guia.css), solo se mueve si no se ve, y con mouse el cursor va a su
  // botón principal. El número del paso «Cuántas» lo abre su propio pedido (`abrirNumero`): aquí no se toca. Al elegir otro modelo la placa
  // nace de nuevo (su `key`) y no hay paso al que «pasar».
  const pasoAnterior = useRef(pasoAbierto);
  useEffect(() => {
    if (pasoAnterior.current === pasoAbierto) return;
    pasoAnterior.current = pasoAbierto;
    const c = cuerpo.current;
    const fila = c?.querySelector<HTMLElement>('.rc-paso-v[data-estado="abierto"]');
    if (!c || !fila) return;
    const behavior = prefiereQuieto() ? "auto" : "smooth";
    const caja = fila.getBoundingClientRect();
    if (c.scrollHeight > c.clientHeight + 1) {
      const marco = c.getBoundingClientRect();
      if (caja.top < marco.top || caja.bottom > marco.bottom) c.scrollBy({ top: caja.top - marco.top - 8, behavior });
    } else if (caja.top < 0 || caja.bottom > window.innerHeight) {
      fila.scrollIntoView({ block: "nearest", behavior });
    }
    fila.setAttribute("data-llamado", "");
    const t = window.setTimeout(() => fila.removeAttribute("data-llamado"), 1200);
    // Con mouse, el cursor va a su botón: el negro del paso o, en «Cuántas», su «Siguiente». Si algo de adentro ya lo tiene (el número que abrió «Cambiar»), se queda.
    if (window.matchMedia("(pointer: fine)").matches && !fila.contains(document.activeElement))
      fila.querySelector<HTMLElement>(pasoAbierto === "cuantas" ? "[data-paso-siguiente]" : ".btn-primario")?.focus({ preventScroll: true });
    return () => window.clearTimeout(t);
  }, [pasoAbierto]);
  // ADR-0699 (forma A): con pasos, el cuerpo es la lista; sin ellos (no llegó), el contador de siempre.
  const listaDePasos = pasos && pasos.length > 0 ? pasos : null;
  // Lo que se puede reabrir desde su línea: lo contado y las tallas, mientras no esté todo en el stock. Lo contado no baja de lo que ya entró (el mínimo del Dial).
  const pasoCambiable = (paso: PasoDelModelo) => paso.estado === "hecho" && paso.revisable;
  // La pista bajo el dial: una sola línea, en su lugar reservado (si apareciera otra, lo de abajo se movería bajo el mouse al primer toque).
  // Con el número abierto dice cómo dejarlo; cuál se ve lo decide el CSS (`:has(.rc-dial-vivo)`), sin subir el estado del Dial.
  const pista = (
    <p className="rc-pista">
      <span className="rc-pista-reposo">{diferencia != null && diferencia !== 0 && !sinAviso ? "Si no coincide, al cerrar dices por qué." : "Toca el número para escribirlo."}</span>
      <span className="rc-pista-escribe">Escribe la cantidad y presiona Enter.</span>
      <span className="rc-pista-escribe-dedo">Escribe la cantidad y toca fuera.</span>
    </p>
  );
  // Al pie del paso abierto, en UNA fila (Felipe 2026-12-21: «Siguiente ocupa demasiado espacio, hazlo más minimalista»): la flecha de volver a
  // la izquierda, en «Cuántas» la pista al medio y «Siguiente», chico, a la derecha. En «Crear la prenda», «Dejar para después» toma el lugar de
  // «Siguiente». En el primer paso sin pista la flecha no se dibuja y su lugar se guarda.
  const pieDelPaso = (clave: ClavePaso) => {
    const conPista = clave === "cuantas";
    const dejar = clave === "crear" ? onDejarParaDespues : undefined;
    if (!conPista && !dejar && !(navegacion && (navegacion.anterior || navegacion.siguiente))) return null;
    return (
      <div className="rc-paso-pie" data-con-pista={conPista || undefined}>
        {navegacion?.anterior ? <Volver onClick={() => navegacion.anterior && onAnterior?.(navegacion.anterior)} a="Volver al paso anterior" /> : !conPista && <span aria-hidden />}
        {conPista && pista}
        {navegacion?.siguiente ? (
          <button type="button" className={`btn-cayla btn-chico mov-boton ${siguienteNegro ? "btn-primario" : "btn-secundario"}`} data-paso-siguiente onClick={() => onSiguiente?.()}>
            <span className="flex items-center gap-1.5">
              Siguiente
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />
            </span>
          </button>
        ) : (
          dejar && (
            // Solo en el teléfono (`rc-dejar-en-pie`): en la computadora sigue junto a «Crear o asociar», en la tarjeta.
            <button type="button" className="btn-cayla btn-enlace rc-dejar-en-pie" onClick={dejar}>
              Dejar para después
            </button>
          )
        )}
      </div>
    );
  };
  const bloqueCuantas = (
        <section className="rc-bloque rc-paso-uno" aria-label="¿Cuántas llegaron?">
          <div className="rc-bloque-titulo">
            <span className="rc-paso" data-estado={hayConteo ? "hecha" : "toca"} aria-hidden>
              {hayConteo ? <Check className="h-4 w-4" /> : 1}
            </span>
            <h3 className="rc-bloque-nombre">¿Cuántas llegaron?</h3>
            {/* Lo mismo que dice su fila en la lista. Sin contar, «Sigue» lo dice. */}
            <span className="rc-bloque-estado">{!hayConteo ? <EtiquetaAhora /> : null}</span>
          </div>
          <div className="rc-cuenta" data-guia="recepcion.numero">
            <Dial contadas={contadas} dijeron={dijeron} hayConteo={hayConteo} minimo={minimo} nombre={nombre} abrirAlEntrar={abrirNumero} onPoner={poner} onEnter={onEnter} />
            <div className="rc-cuenta-lado">
              {/* De lo más rápido a lo menos común, uno bajo el otro junto al dial (Felipe 2026-11-12, mesa del contador): «ya llegaron todas» primero y en
                  verde, sumar de a varias y «poner en cero» o «no llegó». El que ya se cumplió se queda en su lugar, marcado. */}
              <div className="rc-atajos">
                {dijeron != null && dijeron >= minimo && (
                  <button type="button" className="rc-atajo rc-atajo-llegaron" data-hecho={yaLlegaron ? "" : undefined} disabled={yaLlegaron} onClick={() => llegaronTodas(dijeron)}>
                    <Check aria-hidden className="h-5 w-5" />
                    Llegaron las {conMiles(dijeron)}
                  </button>
                )}
                <div className="rc-suma" role="group" aria-label="Sumar de a varias">
                  <button
                    type="button"
                    onClick={() => {
                      vibrarAlTocar();
                      poner(contadas + atajoChico);
                    }}
                  >
                    +{atajoChico}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      vibrarAlTocar();
                      poner(contadas + atajoGrande);
                    }}
                  >
                    +{atajoGrande}
                  </button>
                </div>
                {contadas > 0 ? (
                  minimo === 0 && (
                    <button type="button" className="rc-atajo rc-atajo-cero" onClick={() => deUnToque(0)}>
                      <RotateCcw aria-hidden className="h-4 w-4" />
                      Poner en cero
                    </button>
                  )
                ) : (
                  // Sin aviso nadie dijo que venía: lo que no llegó, simplemente no se agrega.
                  modelo && !sinAviso && (
                    <button
                      type="button"
                      className="rc-atajo rc-atajo-cero"
                      data-hecho={noLlego ? "" : undefined}
                      disabled={noLlego}
                      onClick={() => {
                        poner(0);
                        // También es una respuesta: no queda nada que contar de este modelo.
                        onSiguiente?.(true);
                        avisar.exito("Anotado: no llegó nada de este modelo");
                      }}
                    >
                      <Ban aria-hidden className="h-4 w-4" />
                      No llegó nada
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
          {/* Con pasos, la pista va en el pie del paso, junto a «Siguiente» (`pieDelPaso`). */}
          {!listaDePasos && pista}
          {enStock > 0 && <p className="rc-pista-stock">Ya entraron {textoPrendas(enStock)} al stock: lo contado no baja de ahí.</p>}
          {error && (
            <div className="rc-placa-error">
              <Aviso
                tono="error"
                chico
                accion={
                  <button type="button" className="btn-cayla btn-enlace" onClick={onReintentar}>
                    Reintentar
                  </button>
                }
              >
                {error}
              </Aviso>
            </div>
          )}
        </section>
  );
  return (
    <>
      <div key={`cabeza-${parada.clave}`} className="rc-placa-cabeza">
        {/* La foto (o el ícono) se toca y abre lo que anotó Compras: la descripción, el costo y el precio sugerido (Felipe 2026-11-12). */}
        {p.categoria && (
          // La caja de la foto: la miniatura, su franja mientras algo está en camino y la × para quitar la foto tomada (como en «Fotos y colores»).
          <div className="rc-placa-foto-caja" aria-busy={estadoFoto ? true : undefined}>
            {lineasDeCompra.length > 0 ? (
              <button type="button" className="rc-placa-foto" onClick={() => setVerCompra(true)} aria-label={`Ver lo que anotó Compras de ${nombreDeParada(parada)}`} title="Ver lo que anotó Compras">
                <MiniaturaPrenda fotoUrl={foto} tamano="2xl" prefijo={p.categoria.prefijo} familia={p.categoria.familia} categoria={p.categoria.nombre} />
              </button>
            ) : foto ? (
              // Con foto y sin nada de Compras que mostrar, se toca para verla entera (Felipe 2026-12-21: «verificar que está correcta»).
              <FotoQueSeAgranda src={foto} nombre={`Foto de ${nombreDeParada(parada)}`} className="rc-placa-foto">
                <MiniaturaPrenda fotoUrl={foto} tamano="2xl" prefijo={p.categoria.prefijo} familia={p.categoria.familia} categoria={p.categoria.nombre} />
              </FotoQueSeAgranda>
            ) : (
              <MiniaturaPrenda fotoUrl={foto} tamano="2xl" prefijo={p.categoria.prefijo} familia={p.categoria.familia} categoria={p.categoria.nombre} />
            )}
            {estadoFoto && (
              <span className="rc-placa-foto-estado" role="status">
                {TEXTO_DEL_ESTADO[estadoFoto]}
                <HiloEnEspera />
              </span>
            )}
            {onQuitarFoto && fotoTomada && estadoFoto !== "cargando" && (
              <BotonQuitarFoto grande etiqueta={`Quitar la foto de ${nombreDeParada(parada)}`} onClick={onQuitarFoto} className="rc-placa-foto-quitar" />
            )}
          </div>
        )}
        <div className="rc-placa-textos">
          <TituloSeccion>{nombreDeParada(parada)}</TituloSeccion>
          {/* De dónde es, en una línea: la categoría, quién la trajo y su marca, cada dato en su pieza (ADR-0716: antes, «Chompas · Sin marca»). */}
          <LineaDeDatos
            datos={[
              { icono: Shirt, rotulo: "Categoría", valor: modelo ? p.categoria?.nombre : null },
              { icono: Truck, rotulo: "Proveedor", valor: p.proveedor?.nombre },
              { icono: Tag, rotulo: "Marca", valor: marcaTexto },
              { icono: FileText, rotulo: "En la compra", valor: descripcion },
            ]}
          />
          {modelo?.nota && <p>{modelo.nota}</p>}
          <div className="rc-chips">
            {/* La píldora dice solo lo que falta o cambia (Formidable 2026-12-07, cambio 2): «Nuevo» mientras no es prenda, «Reposición» si ya estaba
                en el catálogo. Lo creado en este envío no lleva nada: «Re stock» ahí no se entendía. Las cifras van aparte, en palabras. */}
            {tipo === "nuevo" && !modelo?.productoId && !modelo?.enStock && (
              <Chip tono="pizarra" versalitas={false}>
                <Sparkles aria-hidden className="h-3 w-3" />
                Nuevo
              </Chip>
            )}
            {tipo === "restock" && !creadaAqui && (
              <Chip tono="neutro" versalitas={false}>
                <Package aria-hidden className="h-3 w-3" />
                Reposición
              </Chip>
            )}
            {!p.linea && !sinAviso && <Chip tono="ambar">No estaba en la guía</Chip>}
          </div>
          {(costo || precioSugerido != null) && (
            <p className="rc-placa-cifras">
              {costo && (
                <span title="Lo que cuesta cada prenda, según la compra">
                  <Banknote aria-hidden className="h-4 w-4" />
                  Costo <b>{textoDeCosto(costo)}</b>
                </span>
              )}
              {precioSugerido != null && (
                <span title="El precio de venta que propuso quien compró">
                  <Tag aria-hidden className="h-4 w-4" />
                  Venta sugerida <b>S/&nbsp;{precioSugerido.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>
                </span>
              )}
              {lineasDeCompra.length > 0 && (
                <button type="button" className="btn-cayla btn-enlace" onClick={() => setVerCompra(true)}>
                  Ver lo que anotó Compras
                </button>
              )}
            </p>
          )}
        </div>
        <div className="rc-placa-derecha">
          <p className="rc-guardado" aria-live="polite" title={!guardado && contoNombre ? `Contó ${contoNombre}` : undefined}>
            {llevaCuenta}
          </p>
          <div className="rc-placa-acciones">
            {/* «Editar» (Felipe 2026-12-21): el nombre, la descripción, la categoría y la marca de lo agregado al contar. */}
            {modelo && !modelo.productoId && !modelo.anotada && <LapizEditar que={modelo.nombre} onClick={onEditarNombre} guia="recepcion.editar" />}
            {/* Lo anotado en la compra: su nombre no se toca aquí, pero sí la categoría y la marca si se anotaron mal (un polo que era blusa). */}
            {onCorregirLinea && <LapizEditar que={`la categoría y la marca de ${modelo?.nombre ?? "este modelo"}`} onClick={onCorregirLinea} />}
          </div>
        </div>
        {/* Lo de la foto va en su propia fila, a lo ancho (2026-12-08): en la columna de la derecha, que no se encoge, «Cambiar foto», «Con el
            celular» y «Quitar fondo» medían ~590 px y le dejaban al nombre y sus datos menos de 100: «Blusa Mar» se partía palabra por palabra. */}
        {(onFoto || onFotoCelular || sinFondo) && (
          <div className="rc-placa-foto-acciones">
            {onFoto && (
              // «Añadir foto» (Felipe 2026-12-21): con el dedo pregunta «Tomar foto» (la cámara, directo) o «Elegir de la galería» (la foto que
              // ya se tomó). Sin preguntar, Android abría solo la galería. En la computadora, el selector de archivos.
              <BotonFoto
                onArchivos={(archivos) => archivos[0] && onFoto(archivos[0])}
                disabled={false}
                etiqueta={fotoTomada ? "Cambiar foto" : "Añadir foto"}
                accept={ACEPTA_FOTO_TOMADA}
                multiple={false}
                camaraOGaleria
                guia="recepcion.foto"
                className="btn-cayla btn-secundario btn-chico mov-boton"
              >
                <ImagePlus aria-hidden className="h-4 w-4" />
                {fotoTomada ? "Cambiar foto" : "Añadir foto"}
              </BotonFoto>
            )}
            {/* «Con el celular» es para quien cuenta en la computadora: con el dedo (teléfono o tablet) la cámara ya está en «Añadir foto ▸
                Tomar foto», y dos caminos a la cámara, uno junto al otro, confunden (/milimetro 2026-12-21). */}
            {onFotoCelular && !conDedo && (
              <button type="button" className="btn-cayla btn-secundario btn-chico mov-boton" onClick={onFotoCelular} data-guia="recepcion.foto-celular" title="Tomar la foto con el celular">
                <QrCode aria-hidden className="h-4 w-4" />
                Con el celular
              </button>
            )}
            {sinFondo && (
              // La misma foto de catálogo con IA de Nuevo producto: maniquí invisible, sin fondo. Apagar vuelve a la original sin pagar otra vez.
              <div className="rc-placa-sin-fondo" data-guia="recepcion.sin-fondo" title="Con IA: maniquí invisible, sin fondo. Apagado, queda tu foto tal cual.">
                <Interruptor
                  activo={sinFondo.activo}
                  onActivo={sinFondo.onCambiar}
                  disabled={estadoFoto === "cargando"}
                  etiqueta={
                    <span className="inline-flex items-center gap-1.5 font-medium text-tinta">
                      <Sparkles aria-hidden className="h-3.5 w-3.5" />
                      Quitar fondo
                    </span>
                  }
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div key={parada.clave} ref={cuerpo} className="rc-scroll scroll-cayla rc-placa-cuerpo">
        {identificar}
        {/* ADR-0660: llegó «por definir» desde Mis compras. Antes de contarla se dice qué es (la base no la deja contar sin eso). */}
        {porDefinir && (
          <Aviso
            tono="atencion"
            titulo="Primero di qué es"
            chico
            guia="recepcion.por-definir"
            accion={
              onCorregirLinea ? (
                <Boton type="button" peso="fantasma" onClick={onCorregirLinea}>
                  Decir qué es
                </Boton>
              ) : undefined
            }
          >
            Esta prenda llegó por definir: elige su categoría y después cuéntala.
          </Aviso>
        )}

        {/* Paso 1 y paso 2 lado a lado, con una línea al medio (Felipe 2026-11-12, mesa del contador). Con el contador angosto, uno bajo el otro (CSS). */}
        {/* Por definir (ADR-0660): el contador espera a que se diga qué es; contar antes era un número que la base no guarda. */}
        <div className={`${listaDePasos ? "" : "rc-pasos"} ${porDefinir ? "opacity-50" : ""}`} inert={porDefinir} aria-disabled={porDefinir || undefined}>
        {listaDePasos ? (
          <div className="rc-pasos-v" data-guia="recepcion.pasos" aria-label={`Pasos de ${nombreDeParada(parada)}`}>
            {listaDePasos.map((paso) => (
              <FilaDePaso key={paso.clave} paso={paso} abierto={paso.clave === pasoAbierto} onCambiar={pasoCambiable(paso) ? () => onCambiarPaso?.(paso.clave) : undefined}>
                {paso.clave === pasoAbierto ? (
                  <>
                    {paso.clave === "cuantas" ? bloqueCuantas : bloqueDeTallas(paso.clave === "crear" ? "Crear la prenda" : paso.clave === "llevar" ? "Llevar al stock" : "Tallas y colores", paso.clave === "crear" && crearEsElBoton)}
                    {pieDelPaso(paso.clave)}
                  </>
                ) : null}
              </FilaDePaso>
            ))}
          </div>
        ) : (
          <>
            {bloqueCuantas}
            {bloqueDeTallas()}
          </>
        )}
        </div>

        {/* Lo que puede pasar con la prenda, a la vista y con su palabra (ADR-0645): antes estaba repartido entre un enlace de la cabecera y dos rincones de la tabla de tallas. */}
        <section className="rc-bloque" aria-label="¿Pasó algo con esta prenda?">
          <div className="rc-bloque-titulo">
            <h3 className="rc-bloque-nombre">¿Pasó algo con esta prenda?</h3>
          </div>
          <div className="rc-algo" data-guia="recepcion.algo">
            <Boton type="button" peso="fantasma" disabled={!onDanada} onClick={onDanada}>
              <span className="inline-flex items-center gap-2">
                <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" />
                Llegó dañada
              </span>
            </Boton>
            <Boton type="button" peso="fantasma" disabled={!onOtraPrenda} onClick={onOtraPrenda}>
              <span className="inline-flex items-center gap-2">
                <Repeat aria-hidden className="h-4 w-4 shrink-0" />
                Es otra prenda
              </span>
            </Boton>
            {observacion}
          </div>
          {notaDeAlgo && <p className="rc-bloque-nota">{notaDeAlgo}</p>}
          {observaciones}
        </section>
      </div>

      {/* Sin «Anterior» ni «Siguiente» (Felipe 2026-11-12: «no sirven, ya que todas las colaboradoras usan la lista de categorías para moverse
          entre las prendas»). A la izquierda, a qué ir si falta algo; a la derecha, el ÚNICO «Revisar y cerrar» de la pantalla (ADR-0645), que
          viene de `ContarEnvio` con su peso (negro solo cuando es lo que toca). Enter pasa al siguiente modelo en cero, nunca a uno con cantidad; sin
          ninguno, el cursor viene aquí: al enlace de la izquierda o, si no hay, a «Revisar y cerrar» (`destinoDelEnter`). */}
      <div ref={filaSeguir} className="rc-placa-pie" data-guia="recepcion.siguiente">
        <p className="rc-pie-sigue">
          {pendiente ? (
            <>
              Falta contar:{" "}
              <button type="button" className="btn-cayla btn-enlace" title={`Ir a ${nombreDeParada(pendiente)}`} onClick={onPendiente}>
                {nombreDeParada(pendiente)}
              </button>
            </>
          ) : sinTallasEn ? (
            <>
              Faltan tallas:{" "}
              <button type="button" className="btn-cayla btn-enlace" title={`Ir a ${nombreDeParada(sinTallasEn)}`} onClick={onSinTallas}>
                {nombreDeParada(sinTallasEn)}
              </button>
            </>
          ) : hayFiltroPuesto ? (
            <>
              Es el último de lo que filtraste ·{" "}
              <button type="button" className="btn-cayla btn-enlace" onClick={onQuitarFiltro}>
                Ver todos
              </button>
            </>
          ) : todoContado ? (
            "Todo contado: revisa y cierra."
          ) : (
            "Solo falta este."
          )}
        </p>
        {cierre && <div className="rc-pie-pasos rc-pie-cierre">{cierre}</div>}
      </div>
      {verCompra && (
        <LoQueAnotoCompras nombre={nombreDeParada(parada)} foto={foto} categoria={p.categoria ?? null} lineas={lineasDeCompra} onCerrar={() => setVerCompra(false)} />
      )}
    </>
  );
}

/** Una fila de la lista de pasos (ADR-0699, forma A): abierta muestra su contenido; hecha, su resumen y «Cambiar»; la que falta, «Después». */
function FilaDePaso({ paso, abierto, onCambiar, children }: { paso: PasoDelModelo; abierto: boolean; onCambiar?: () => void; children: ReactNode }) {
  const estado = abierto ? "abierto" : paso.estado === "hecho" ? "hecho" : "falta";
  return (
    <div className="rc-paso-v" data-estado={estado} data-campo={`rc-paso-${paso.clave}`} aria-current={abierto ? "step" : undefined}>
      <span className="rc-paso-num" aria-hidden>
        {estado === "hecho" ? <Check className="h-4 w-4" /> : paso.numero}
      </span>
      {abierto ? (
        <div className="rc-paso-v-cuerpo">{children}</div>
      ) : (
        <p className="rc-paso-v-fila">
          <b>{paso.nombre}</b>
          <span>{estado === "hecho" ? paso.detalle : "Después"}</span>
          {onCambiar && (
            <button type="button" className="btn-cayla btn-enlace" onClick={onCambiar}>
              Cambiar
            </button>
          )}
        </p>
      )}
    </div>
  );
}
