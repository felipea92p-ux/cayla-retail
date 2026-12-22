"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { Camera, ImagePlus, Palette, X } from "lucide-react";
import { avisar } from "@/components/ui/Avisos";
import { Boton, HiloEnEspera } from "@/components/ui/campos";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { SinFoto } from "@/components/ui/PrendaCelda";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { ElegirColores } from "@/components/alta-producto/ElegirColores";
import { Punto } from "@/components/alta-producto/Punto";
import { NuevoColorAlta } from "@/components/alta-producto/NuevoColorAlta";
import { BotonFoto, BotonQuitarFoto, type FotoPendiente } from "@/components/alta-producto/FotosAlta";
import { useFirmaDeMitad } from "@/components/alta-producto/IdentidadAlta";
import type { CatalogoIAAlta } from "@/components/alta-producto/useCatalogoIAAlta";
import type { FotoInicial } from "@/lib/recepcion-foto-reglas";
import { pixelesDeLaFoto } from "@/components/alta-producto/pixelesDeLaFoto";
import type { ColorAlta } from "@/lib/alta-producto";
import type { CategoriaDePrenda } from "@/lib/categoria-de-prenda";
import { colorDeRespuesta } from "@/lib/color-alta-reglas";
import { componentesDeMezcla, mezclaExistente, tonosDeMezcla } from "@/lib/color-combinado";
import { leerColores, propuestaInicial, type Lectura } from "@/lib/colores-de-la-foto";
import { codigosParaReintentar, motivoDeFalla, pendientesParaLaIAAlEncender, segundaOpcionDelDibujo, sumarFotoUnaVez } from "@/lib/fotos-y-colores-reglas";
import { abrirFotoElegida } from "@/lib/foto-elegida-cliente";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { avisoDeFotosMalas } from "@/lib/foto-elegida-reglas";

// «Fotos y colores» (ADR-0663, Felipe 2026-11-13): los colores de la prenda salen de sus fotos. Se sube una foto por color («Otra foto»,
// y otra, y otra) y cada una se lee en el navegador (`leerColores`, < 1 s, sin IA): un tono es ese color de la carta; 2 a 4 en zonas
// grandes, UNA mezcla («Crudo con cobalto», ADR-0643: se busca o se crea por el mismo camino que «+ acompañante»). Lo que no está claro se
// pregunta, nunca se pone a escondidas: un tono lejos de la carta («Usar X» o «Crear este color»), un dibujo (el estampado), más de 4
// colores o una foto sin prenda. Una foto del mismo color que otra tarjeta (la espalda) se suma a esa tarjeta: no es otro color.
//
// Cómo se ve (Felipe 2026-12-07, cara B de `docs/maquetas/recibir-sin-aviso-2026-12/`): los colores van uno debajo de otro, cada uno con su
// foto chica (se ve entera al tocarla, sin otra hoja), y abajo «Sin foto | Con foto». Sin foto es lo de casi siempre: la carta de colores de
// siempre (`ElegirColores`) queda a la vista ahí mismo, sin abrir otra hoja (antes era un enlace chico que abría una hoja encima, y confundía).
// Sin ninguna foto, solo está la carta: sus píldoras ya dicen qué se eligió. «Cambiar» y «Elegir el color» también usan esa carta, en el lugar.
//
// La fuente de verdad sigue siendo la del formulario: los colores elegidos (en orden) y las fotos con su `colorCodigo`. Las fotos que todavía
// se leen o esperan una respuesta las guarda la PANTALLA (`useFotosEnCurso`), no esta pieza: así una foto que la IA está preparando no se pierde
// si la persona cambia de paso mientras tanto (antes se perdía, ya pagada; Felipe 2026-11-14). La usan Nuevo producto (paso 3) y Recibir ▸
// Nueva prenda (paso 2).

type Grupos = { familia: string; texto: string; colores: ColorAlta[] }[];

/** Una fila de la lista: la placa con la foto chica a la izquierda. La miniatura va a 8 px del borde: 14 − 8 = 6 (esquinas concéntricas). */
const FILA = "flex gap-3 rounded-campo border border-[color:var(--vidrio-claro-borde)] p-2 [background:var(--vidrio-claro-fondo)]";
const MINI = "relative block h-15 w-12 shrink-0 overflow-hidden rounded-sm vd-hundido";

type Pendiente = {
  clave: string;
  archivo: File;
  vista: string;
  /** «abriendo»: la foto se está leyendo del disco (`abrirFotoElegida`); todavía no tiene vista. Ya cuenta como pendiente: «Listo» y «Crear
   *  producto» la esperan, y no se puede soltar sin querer. */
  estado: "abriendo" | "ia" | "leyendo" | "pregunta" | "armando";
  /** La versión de catálogo, si «Catálogo con IA» está encendido y respondió: la foto que se ve, se lee y se sube (con la real). */
  ia?: NonNullable<FotoPendiente["ia"]>;
  /** El pedido a la IA que ya se hizo antes de llegar aquí (al contar, o en el primer paso de «Crear la prenda»): se espera ese, no se paga otro. */
  iaEnCamino?: Promise<Blob | null>;
  lectura?: Lectura<ColorAlta>;
  /** El color de cada parte, la base primero; `null` = la parte que hay que preguntar. */
  eleccion?: (string | null)[];
  motivo?: string;
};

/**
 * Las fotos que todavía se leen o esperan una respuesta, con su cola y lo ya asentado. Va en la PANTALLA, fuera del paso: «Fotos y colores»
 * se desmonta al ir a otro paso, y si esto viviera ahí, la respuesta de la IA llegaría a una pieza que ya no está y la foto se perdería.
 */
export function useFotosEnCurso() {
  const [pendientes, setPendientes] = useState<Pendiente[]>([]);
  // Una foto a la vez: dos fotos con la misma mezcla nueva no la piden dos veces a la base.
  const cola = useRef<Promise<void>>(Promise.resolve());
  // Las fotos que ya quedaron en su color: un clic repetido («Usar X», «Volver a intentar») no las asienta dos veces (/chaos 2026-11-14).
  const asentadas = useRef(new Set<string>());
  // Las vistas previas (blob:) abiertas: se liberan al salir de la PANTALLA, no del paso (si no, la tarjeta volvería sin foto).
  const vistas = useRef(new Set<string>());
  // Lo que hace «Fotos y colores» cuando se enciende la IA (el interruptor vive fuera de esta pieza, en la pantalla): vuelve a pasar por la IA
  // las fotos que esperan su color. Sin «Fotos y colores» montado no hay nada que hacer.
  const alEncenderIA = useRef<(() => Promise<number>) | null>(null);
  // Las tarjetas de AHORA, para quien termina tarde (una lectura que vuelve a empezar no debe revivir una foto que se quitó).
  const pendientesRef = useRef(pendientes);
  useEffect(() => {
    pendientesRef.current = pendientes;
  }, [pendientes]);
  useEffect(() => {
    const abiertas = vistas.current;
    return () => abiertas.forEach((v) => URL.revokeObjectURL(v));
  }, []);
  return useMemo(
    () => ({
      pendientes,
      setPendientes,
      /** Pone un trabajo al final de la cola: las fotos se asientan de a una. */
      encolar: (trabajo: () => Promise<void> | void) => {
        cola.current = cola.current.then(trabajo);
      },
      /** ¿Esta foto ya quedó en su color? */
      asentada: (clave: string) => asentadas.current.has(clave),
      marcarAsentada: (clave: string) => void asentadas.current.add(clave),
      /** Una vista previa (blob:) que hay que liberar al salir de la pantalla, o que ya no (pasó al formulario o se liberó). */
      abrirVista: (url: string) => void vistas.current.add(url),
      soltarVista: (url: string) => void vistas.current.delete(url),
      /** «Fotos y colores» dice qué hacer cuando se enciende la IA (`null` al desmontarse). */
      registrarAlEncenderIA: (fn: (() => Promise<number>) | null) => void (alEncenderIA.current = fn),
      /** Se encendió la IA: las fotos que esperan su color vuelven a pasar por ella (`pendientesParaLaIAAlEncender`). Dice en cuántas falló. */
      encendioLaIA: (): Promise<number> => alEncenderIA.current?.() ?? Promise.resolve(0),
      /** ¿Esta foto sigue esperando su color? (no se quitó ni se asentó). */
      sigue: (clave: string) => pendientesRef.current.some((p) => p.clave === clave),
    }),
    [pendientes],
  );
}
export type FotosEnCurso = ReturnType<typeof useFotosEnCurso>;

/** Lo que la tarjeta muestra de cómo se leyó: el color de cada parte y cuánto ocupa. */
function Partes({ lectura }: { lectura: Lectura<ColorAlta> }) {
  if (lectura.tipo === "sin-prenda") return null;
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-tinta/70">
      {lectura.partes.map((p) => (
        <span key={p.color.codigo} className="inline-flex items-center gap-1.5">
          <Punto hex={p.color.hex} familia={p.color.familiaColor} tipo={p.color.tipo} />
          {p.color.nombre} {Math.round(p.parte * 100)} %
        </span>
      ))}
    </p>
  );
}

/** «Crudo con ¿?»: el nombre de una mezcla a la que le falta una parte, para que se vea qué se está preguntando. */
function nombreParcial(nombres: string[]): string {
  const [base, ...resto] = nombres;
  const chicos = resto.map((n) => (n === "¿?" ? n : n.charAt(0).toLocaleLowerCase("es") + n.slice(1)));
  return chicos.length ? `${base} con ${chicos.length === 1 ? chicos[0] : `${chicos.slice(0, -1).join(", ")} y ${chicos[chicos.length - 1]}`}` : base;
}

/** La distancia al color de la carta, en palabras de tienda (la cifra ΔE no le dice nada a quien sube la foto). */
function cercania(distancia: number): string {
  return distancia < 3 ? "igual al de la lista de colores" : distancia <= 8 ? "muy parecido al de la lista de colores" : "distinto a todos los de la lista";
}

/** «¿Por qué?»: qué vio, qué juntó, qué dejó fuera y qué tan cerca quedó de la carta. */
function PorQue({ lectura, id }: { lectura: Lectura<ColorAlta>; id: string }) {
  if (lectura.tipo === "sin-prenda") return null;
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const lineas = [
    lectura.transparente ? "La foto viene sin fondo: miré solo la prenda." : "La foto tiene fondo: dejé fuera lo que se parece al borde.",
    `Vi ${lectura.tonosVistos} tonos y junté los del mismo color con otra luz.`,
    ...lectura.partes.map((p) => `${p.color.nombre}: ${pct(p.parte)} de la prenda, ${cercania(p.distancia)}.`),
    ...(lectura.detalles.some((d) => d.parte >= 0.005) ? [`No cuenta, por chico: ${lectura.detalles.filter((d) => d.parte >= 0.005).map((d) => `${d.color.nombre} ${pct(d.parte)}`).join(", ")}.`] : []),
    ...(lectura.fondoComo ? [`El fondo se parece a ${lectura.fondoComo.nombre}: si la prenda lo tiene, pudo quedar fuera.`] : []),
  ];
  return (
    <ul id={id} className="nota-cayla sin-i space-y-1 text-sm">
      {lineas.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

export function FotosYColores({
  carta,
  grupos,
  elegidos,
  fotos,
  onFotos,
  onColorNuevo,
  onAgregarColor,
  onQuitarColor,
  onCambiarColor,
  disabled = false,
  guia,
  catalogo,
  enCurso,
  yaTiene,
  archivosIniciales,
  onArchivosIniciales,
  categoria,
  fotosQueYaTiene,
}: {
  /** Toda la carta, también las mezclas guardadas (de ahí se reconoce una mezcla que ya existe). */
  carta: ColorAlta[];
  grupos: Grupos;
  /** Los colores elegidos, en orden. */
  elegidos: string[];
  fotos: FotoPendiente[];
  onFotos: (cambiar: (actuales: FotoPendiente[]) => FotoPendiente[]) => void;
  /** Un color o una mezcla recién creados: entran a la carta de la pantalla (sin elegirlos). */
  onColorNuevo: (color: ColorAlta) => void;
  /** Elige un color (si ya está elegido, no hace nada). */
  onAgregarColor: (codigo: string) => void;
  /** Quita un color y sus fotos. */
  onQuitarColor: (codigo: string) => void;
  /** Cambia un color por otro, con sus fotos (si el otro ya estaba, se juntan). */
  onCambiarColor: (de: string, a: string) => void;
  disabled?: boolean;
  /** El `data-guia` del bloque (la guía interactiva de la pantalla). */
  guia?: string;
  /** «Catálogo con IA»: encendido, cada foto pasa primero por la IA y el color se lee de su PNG sin fondo (sale más exacto). */
  catalogo?: CatalogoIAAlta;
  /** Las fotos que todavía no tienen color, guardadas por la pantalla (`useFotosEnCurso`): no se pierden al cambiar de paso, y la pantalla
   *  no deja crear mientras haya alguna. */
  enCurso: FotosEnCurso;
  /** Al sumar a una prenda que YA existe (Recibir): los colores que ya tiene. Su tarjeta lo dice y no pide foto; la × solo la quita de lo
   *  que llegó (no le borra nada a la prenda). */
  yaTiene?: ReadonlySet<string>;
  /** Fotos tomadas antes de abrir la hoja (Recibir ▸ Contar, ADR-0699): entran como si se acabaran de elegir, cada archivo una sola vez (también
   *  la que llega con la pieza ya abierta). Si allá ya se preparó su versión sin fondo (`ia`), entra con ella; si viene en camino (`iaEnCamino`),
   *  se espera ese pedido: no se le pide otra a la IA (se paga por pedido). */
  archivosIniciales?: readonly FotoInicial[];
  /** Ya entraron: quien las pasó deja de pasarlas, para que volver a este paso no las sume dos veces. */
  onArchivosIniciales?: () => void;
  /** La categoría de la prenda: un color sin foto se dibuja con su ícono sobre su color (`SinFoto`, ADR-0333). Sin ella, la percha. */
  categoria?: CategoriaDePrenda;
  /** Al sumar a una prenda que ya existe: la foto que ya tiene de cada color (código → dirección). Se ve en su fila. */
  fotosQueYaTiene?: ReadonlyMap<string, string>;
}) {
  const { pendientes, setPendientes, encolar, asentada, marcarAsentada, abrirVista, soltarVista } = enCurso;
  const [porQue, setPorQue] = useState<string | null>(null);
  const [encima, setEncima] = useState(false);
  // «Sin foto» (la carta, ahí mismo) o «Con foto» (subirlas). Arranca en sin foto: es lo de casi siempre (Felipe 2026-12-07).
  const [modo, setModo] = useState<"sin" | "con">("sin");
  // La carta para una fila: cambiar su color o contestar la pregunta de una foto. Se abre en el lugar de la de «Sin foto», no en otra hoja.
  const [carteando, setCarteando] = useState<{ para: "cambiar"; de: string } | { para: "pendiente"; clave: string } | null>(null);
  const panelCarta = useRef<HTMLDivElement>(null);
  const [creando, setCreando] = useState<{ clave: string; parte: number } | null>(null);
  const firma = useFirmaDeMitad("alta_producto_color");

  // La lectura corre después de que el formulario ya sumó lo anterior: la carta y las fotos se leen de AHORA, no del render que la lanzó.
  const cartaRef = useRef(carta);
  const elegidosRef = useRef(elegidos);
  useEffect(() => {
    cartaRef.current = carta;
    elegidosRef.current = elegidos;
  }, [carta, elegidos]);
  const porCodigo = useMemo(() => new Map(carta.map((c) => [c.codigo, c])), [carta]);
  const cambiar = (clave: string, cambio: Partial<Pendiente> | null) =>
    setPendientes((ps) => (cambio === null ? ps.filter((p) => p.clave !== clave) : ps.map((p) => (p.clave === clave ? { ...p, ...cambio } : p))));

  /** La foto queda en su color: entra al formulario y sale de las pendientes. */
  function asentar(p: Pendiente, codigo: string) {
    if (asentada(p.clave)) return;
    marcarAsentada(p.clave);
    onAgregarColor(codigo);
    onFotos((fs) => sumarFotoUnaVez(fs, { clave: p.clave, archivo: p.archivo, vista: p.ia?.usar ? p.ia.vistaIA : p.vista, colorCodigo: codigo, lectura: p.lectura, ia: p.ia }));
    soltarVista(p.vista);
    if (p.ia) soltarVista(p.ia.vistaIA);
    cambiar(p.clave, null);
  }

  /** Un color o una mezcla recién creados: a la carta de la pantalla y a la que leen las fotos en curso. */
  function sumarALaCarta(color: ColorAlta) {
    onColorNuevo(color);
    cartaRef.current = [...cartaRef.current, color];
  }

  /** De los colores de cada parte al color de la prenda: uno, o la mezcla (la que ya existe o una nueva). */
  async function resolver(p: Pendiente, codigos: string[]) {
    // Una foto que se quitó mientras esperaba en la cola no vuelve al formulario (ni arma una mezcla en la base para nada).
    if (asentada(p.clave) || !enCurso.sigue(p.clave)) return;
    const unicos = codigos.filter((c, i) => codigos.indexOf(c) === i);
    if (unicos.length === 1) return asentar(p, unicos[0]);
    const componentes = componentesDeMezcla(unicos[0], unicos.slice(1, 4));
    const existe = mezclaExistente(cartaRef.current, componentes);
    if (existe) return asentar(p, existe.codigo);
    if (!firma.listo) {
      cambiar(p.clave, { estado: "pregunta", eleccion: codigos, motivo: firma.motivo ?? "Elige quién registra para armar la mezcla." });
      return;
    }
    cambiar(p.clave, { estado: "armando", motivo: undefined });
    try {
      const res = await fetch("/api/productos/colores", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...firma.encabezados() },
        body: JSON.stringify({ componentes }),
      });
      const datos = await res.json().catch(() => null);
      const leido = res.ok ? colorDeRespuesta(datos) : null;
      if (!leido) throw new Error((datos as { error?: string } | null)?.error ?? "No se pudo armar la mezcla.");
      sumarALaCarta(leido.color);
      asentar(p, leido.color.codigo);
    } catch (e) {
      cambiar(p.clave, { estado: "pregunta", eleccion: codigos, motivo: motivoDeFalla(e, "No se pudo armar la mezcla.") });
    }
  }

  // Las fotos se preparan y se leen en paralelo; solo se ASIENTAN de a una (`cola`), para no pedir dos veces la misma mezcla nueva.
  /**
   * Prepara (si la IA está encendida) y lee los colores de UNA foto que espera su color. `callar`: la falla de la IA no avisa sola (la junta
   * quien la pidió, al encender la IA). Devuelve si la IA llegó (`null` si no se le pidió).
   */
  async function leer(p: Pendiente, { callar = false }: { callar?: boolean } = {}): Promise<boolean | null> {
    let llego: boolean | null = null;
    try {
      let conIA = p;
      // El interruptor de AHORA, no el del render que soltó la foto (que pudo ser de otro paso, ya desmontado).
      // La que ya trae su versión sin fondo (la preparó Recibir ▸ Contar) no se vuelve a pedir; la que la trae en camino espera ese mismo pedido
      // (ya se pagó), aunque la IA esté apagada: llega guardada, con «Usar la de IA» a mano.
      const enCamino = p.ia ? undefined : p.iaEnCamino;
      const conLaIA = (Boolean(catalogo?.encendidoAhora()) || Boolean(enCamino)) && !p.ia;
      if (catalogo && conLaIA) {
        const png = await (enCamino ?? catalogo.prepararFoto(p.archivo, { callar }));
        llego = Boolean(png);
        if (png) {
          const vistaIA = URL.createObjectURL(png);
          abrirVista(vistaIA);
          // Si se apagó la IA mientras tanto, la de IA queda guardada pero se sigue viendo (y leyendo) la tuya, con «Usar la de IA» a mano.
          conIA = { ...p, ia: { png, vistaIA, vistaReal: p.vista, usar: catalogo.encendidoAhora() } };
        }
        // El pedido en camino ya se usó: si respondió sin foto, encender la IA después pide otro (no vuelve a esperar este).
        cambiar(p.clave, { estado: "leyendo", iaEnCamino: undefined, ...(conIA.ia ? { ia: conIA.ia } : {}) });
      }
      // Se quitó mientras la IA trabajaba: no se lee ni se encola nada.
      if (!enCurso.sigue(p.clave)) return llego;
      const lectura = leerColores(await pixelesDeLaFoto(conIA.ia?.usar ? conIA.ia.png : p.archivo), cartaRef.current);
      // Se encendió la IA mientras se leía sin ella: otra vez, con la IA (si no, esta foto quedaría sin ella y habría que subirla de nuevo).
      // Solo si la foto sigue ahí: una que se quitó mientras se leía no se paga.
      if (!conLaIA && !p.ia && catalogo?.encendidoAhora() && enCurso.sigue(p.clave)) {
        cambiar(p.clave, { estado: "ia" });
        return leer({ ...p, estado: "ia" }, { callar });
      }
      if (!enCurso.sigue(p.clave)) return llego;
      const eleccion = propuestaInicial(lectura);
      const conTodo = { ...conIA, lectura, eleccion };
      if (eleccion.length && eleccion.every((c): c is string => c !== null)) encolar(() => resolver(conTodo, eleccion));
      // Sin `ia: undefined`: si la IA se encendió mientras se leía, su versión pudo llegar a esta tarjeta y no se borra. Sin el motivo de antes:
      // una falla de la foto vieja no queda escrita sobre la lectura nueva.
      else cambiar(p.clave, { estado: "pregunta", lectura, eleccion, motivo: undefined, ...(conIA.ia ? { ia: conIA.ia } : {}) });
    } catch (e) {
      cambiar(p.clave, { estado: "pregunta", motivo: motivoDeFalla(e, "No se pudo leer esta foto.") });
    }
    return llego;
  }

  /** Contestar una tarjeta: queda «armando» en el mismo clic (así, si en ese instante se enciende la IA, no se paga una que ya se resolvió). */
  function responder(p: Pendiente, codigos: string[]) {
    cambiar(p.clave, { estado: "armando", motivo: undefined });
    encolar(() => resolver(p, codigos));
  }

  // Al encender la IA, las fotos que esperan su color vuelven a pasar por ella y se les leen de nuevo los colores, sobre la foto limpia
  // (Felipe 2026-11-16: antes había que quitarlas y subirlas otra vez).
  useEffect(() => {
    enCurso.registrarAlEncenderIA(async () => {
      // La que se está contestando en una hoja (la carta o «Nuevo color») no se reinicia bajo la mano de quien la contesta.
      const abierta = carteando?.para === "pendiente" ? carteando.clave : (creando?.clave ?? null);
      const vuelven = pendientesParaLaIAAlEncender(pendientes).filter((p) => !asentada(p.clave) && p.clave !== abierta);
      const llegaron = await Promise.all(
        vuelven.map((p) => {
          cambiar(p.clave, { estado: "ia", lectura: undefined, eleccion: undefined, motivo: undefined });
          return leer({ ...p, estado: "ia", lectura: undefined, eleccion: undefined, motivo: undefined }, { callar: true });
        }),
      );
      return llegaron.filter((x) => x === false).length;
    });
    return () => enCurso.registrarAlEncenderIA(null);
  });

  /** `iniciales`: lo que trae cada foto que llega de afuera (su versión sin fondo, o el pedido en camino), en el mismo orden que `archivos`. */
  function agregar(archivos: File[], iniciales: readonly (FotoInicial | undefined)[] = []) {
    if (disabled || !archivos.length) return;
    // La tarjeta nace en el MISMO clic, «abriendo», y ya cuenta como pendiente: «Listo» y «Crear producto» la esperan (/chaos de la revisión,
    // 2026-11-16: sin ella, apretar «Listo» mientras la foto se abría cerraba la hoja y la foto se perdía sin aviso).
    const nuevas: Pendiente[] = archivos.map((archivo) => ({ clave: crypto.randomUUID(), archivo, vista: "", estado: "abriendo" }));
    setPendientes((ps) => [...ps, ...nuevas]);
    void abrirTodas(nuevas, iniciales);
  }

  // Cada foto se lee y se abre por su lado (`abrirFotoElegida`): la que abre sigue al instante, sin esperar a una lenta de iCloud, y queda
  // copiada en memoria («Crear producto» la sube aunque el archivo de origen ya no exista). La que no abre se va, sin tarjeta rota ni error en
  // inglés, y todas las que no abrieron se dicen en UN aviso.
  async function abrirTodas(nuevas: Pendiente[], iniciales: readonly (FotoInicial | undefined)[] = []) {
    const malas = await Promise.all(
      nuevas.map(async (p, i) => {
        const r = await abrirFotoElegida(p.archivo);
        if ("falla" in r) {
          cambiar(p.clave, null);
          return [{ nombre: p.archivo.name, texto: r.texto }];
        }
        const vista = URL.createObjectURL(r.archivo);
        abrirVista(vista);
        const lista = iniciales[i]?.ia;
        let ia: Pendiente["ia"];
        if (lista) {
          const vistaIA = URL.createObjectURL(lista.png);
          abrirVista(vistaIA);
          ia = { png: lista.png, vistaIA, vistaReal: vista, usar: lista.usar };
        }
        const iaEnCamino = ia ? undefined : iniciales[i]?.iaEnCamino;
        const abierta: Pendiente = { ...p, archivo: r.archivo, vista, ia, iaEnCamino, estado: (catalogo?.encendidoAhora() || iaEnCamino) && !ia ? "ia" : "leyendo" };
        cambiar(p.clave, { archivo: abierta.archivo, vista, estado: abierta.estado, ...(ia ? { ia } : {}), ...(iaEnCamino ? { iaEnCamino } : {}) });
        void leer(abierta);
        return [];
      }),
    );
    const aviso = avisoDeFotosMalas(malas.flat());
    if (aviso) avisar.error(aviso.titulo, { detalle: aviso.detalle });
  }

  // La foto que se tomó al contar entra sola: se lee su color como cualquier otra (ADR-0699). Cada archivo entra una vez (el doble efecto de
  // desarrollo tampoco la suma dos veces), y la que llega con la pieza ya abierta también: la que se cambió en el primer paso y terminó de abrirse
  // cuando ya se estaba aquí.
  const yaEntraron = useRef(new WeakSet<File>());
  useEffect(() => {
    if (disabled) return;
    const nuevas = (archivosIniciales ?? []).filter((f) => !yaEntraron.current.has(f.archivo));
    if (!nuevas.length) return;
    nuevas.forEach((f) => yaEntraron.current.add(f.archivo));
    agregar(
      nuevas.map((f) => f.archivo),
      nuevas,
    );
    onArchivosIniciales?.();
    // Con cada lista que llega, no en cada render: `agregar` cambia en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archivosIniciales, disabled]);

  function soltar(e: DragEvent) {
    e.preventDefault();
    setEncima(false);
    agregar(Array.from(e.dataTransfer.files));
  }

  function quitarFoto(f: FotoPendiente) {
    URL.revokeObjectURL(f.vista);
    const quedan = fotos.filter((x) => x.colorCodigo === f.colorCodigo && x.clave !== f.clave);
    // La última foto de un color se lleva su color: el color salió de la foto.
    if (!quedan.length && f.colorCodigo) onQuitarColor(f.colorCodigo);
    else onFotos((fs) => fs.filter((x) => x.clave !== f.clave));
  }

  /** Contestar la parte que no estaba en la carta (o elegir el color entero, desde la carta). */
  function contestar(p: Pendiente, parte: number | null, codigo: string) {
    if (parte === null) {
      responder(p, [codigo]);
      return;
    }
    const eleccion = [...(p.eleccion ?? [])];
    eleccion[parte] = codigo;
    if (eleccion.every((c): c is string => c !== null)) responder({ ...p, eleccion }, eleccion);
    else cambiar(p.clave, { eleccion });
  }

  const pendienteCreando = creando ? (pendientes.find((x) => x.clave === creando.clave) ?? null) : null;
  // El tono que se vio en la foto para la parte que no está en la carta: la hoja «Nuevo color» arranca ahí (su paleta lo ajusta).
  const lecturaCreando = pendienteCreando?.lectura;
  const tonoACrear = creando && lecturaCreando && lecturaCreando.tipo !== "sin-prenda" ? lecturaCreando.partes[creando.parte]?.visto : undefined;
  const multicolor = carta.find((c) => c.nombre.trim().toLocaleLowerCase("es") === "multicolor");
  const nombreDe = (codigo: string) => {
    const c = porCodigo.get(codigo);
    return c?.nombre ?? codigo;
  };
  const tonosDe = (c: ColorAlta) => tonosDeMezcla(c, porCodigo);
  // La lista se ve cuando hay alguna foto (o un color que la prenda ya tiene), o cuando la carta no está a la vista para mostrar lo elegido.
  // Sin fotos y con la carta abierta, la lista no se dibuja: las píldoras de la carta ya dicen qué se eligió (Felipe 2026-12-07).
  const conCarta = carteando !== null || modo === "sin";
  const conLista = pendientes.length > 0 || fotos.length > 0 || elegidos.some((c) => yaTiene?.has(c)) || (!conCarta && elegidos.length > 0);

  /** «Cambiar» o «Elegir el color» de una fila: la carta se abre abajo y la pantalla la trae a la vista. */
  function abrirCarta(para: NonNullable<typeof carteando>) {
    setCarteando(para);
    requestAnimationFrame(() => panelCarta.current?.scrollIntoView({ block: "nearest", behavior: prefiereQuieto() ? "auto" : "smooth" }));
  }

  /** Un toque en la carta de «Sin foto»: elige el color, o lo quita si ya estaba. */
  function alternarSinFoto(codigo: string) {
    if (!elegidosRef.current.includes(codigo)) return onAgregarColor(codigo);
    quitarColor(codigo);
  }

  /** Quita un color con sus fotos. Uno cuya foto la IA está preparando no se quita: el pedido ya se pagó y puede ser el molde de las demás. */
  function quitarColor(codigo: string) {
    if (fotos.some((f) => f.colorCodigo === codigo && catalogo?.preparandoFoto(f.clave))) {
      avisar.aviso(`La foto de ${nombreDe(codigo)} se está arreglando con IA.`, { detalle: "Quítalo cuando termine." });
      return;
    }
    if (carteando?.para === "cambiar" && carteando.de === codigo) setCarteando(null);
    onQuitarColor(codigo);
  }

  return (
    <div
      className="space-y-3"
      data-guia={guia}
      onDragOver={(e) => {
        if (disabled) return;
        e.preventDefault();
        setEncima(true);
        // Una foto que llega arrastrada muestra dónde soltarla.
        if (!carteando) setModo("con");
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={soltar}
    >
      {conLista && (
        <ul className="space-y-2">
          {/* Lo que espera una respuesta va primero: es lo que toca hacer (/formidable 2026-11-14). */}
          {pendientes.map((p) => {
            const L = p.lectura;
            const partes = L && L.tipo !== "sin-prenda" ? L.partes.slice(0, 4) : [];
            const vista = p.ia?.usar ? p.ia.vistaIA : p.vista;
            return (
              <li key={p.clave} className={`${FILA} items-start`}>
                <span className={MINI}>
                  {vista && (
                    <FotoQueSeAgranda src={vista} nombre="Tu foto" className="block h-full w-full">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={vista} alt="" className="h-full w-full object-cover" />
                    </FotoQueSeAgranda>
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-2 py-1">
                  {p.estado !== "pregunta" ? (
                    <p className="text-sm text-secundario" role="status">
                      {p.estado === "abriendo"
                        ? "Abriendo la foto…"
                        : p.estado === "ia"
                          ? catalogo?.encendido
                            ? "Arreglando la foto con IA…"
                            : "Terminando la foto de IA…"
                          : p.estado === "leyendo"
                            ? "Leyendo los colores…"
                            : "Armando la mezcla…"}
                      <HiloEnEspera />
                    </p>
                  ) : (
                    <>
                      {p.motivo && <p className="text-sm text-secundario">{p.motivo}</p>}
                      {L?.tipo === "estampado" && !p.motivo ? (
                        <>
                          {/* Con dibujo, lo de casi siempre es la mezcla de sus tonos: el dibujo ya lo dice el patrón (Felipe 2026-11-14). */}
                          <p className="text-sm font-medium">Tiene dibujo</p>
                          <Partes lectura={L} />
                          <div className="flex flex-wrap gap-2">
                            <Boton
                              type="button"
                              peso="primario"
                              className="btn-chico"
                              disabled={disabled}
                              onClick={() => {
                                const eleccion = partes.map((x) => x.color.codigo);
                                responder({ ...p, eleccion }, eleccion);
                              }}
                            >
                              Es una mezcla
                            </Boton>
                            <Boton type="button" peso="fantasma" className="btn-chico" disabled={disabled} onClick={() => abrirCarta({ para: "pendiente", clave: p.clave })}>
                              {segundaOpcionDelDibujo(carta)}
                            </Boton>
                          </div>
                        </>
                      ) : L?.tipo === "muchos" && !p.motivo ? (
                        <>
                          <p className="text-sm font-medium">Tiene {L.partes.length} colores</p>
                          <div className="flex flex-wrap gap-2">
                            {multicolor && (
                              <Boton type="button" peso="primario" className="btn-chico" disabled={disabled} onClick={() => contestar(p, null, multicolor.codigo)}>
                                Multicolor
                              </Boton>
                            )}
                            <Boton type="button" peso="fantasma" className="btn-chico" disabled={disabled} onClick={() => abrirCarta({ para: "pendiente", clave: p.clave })}>
                              Elegir otro color
                            </Boton>
                          </div>
                        </>
                      ) : p.eleccion?.some((c) => c === null) ? (
                        <>
                          {partes.length > 1 && <p className="text-sm font-medium">{nombreParcial(p.eleccion.map((c) => (c ? nombreDe(c) : "¿?")))}</p>}
                          {partes.map((x, i) =>
                            p.eleccion?.[i] ? null : (
                              <div key={x.color.codigo} className="space-y-2">
                                <div className="flex items-center gap-2.5 text-sm">
                                  {/* El tono medido es dato de la prenda, no del tema. */}
                                  <span data-color-dato aria-hidden className="h-8 w-8 shrink-0 rounded-md border border-tinta/20" style={{ background: x.visto }} />
                                  <span>
                                    <span className="font-medium">{partes.length > 1 ? "Un color no está creado" : "Este color no está creado"}</span>
                                    <span className="block text-secundario">Se parece a {x.color.nombre}</span>
                                  </span>
                                </div>
                                {/* Lo seguro primero (Felipe 2026-11-14): usar el que ya existe; crear uno es la excepción. Un solo botón
                                    negro por fila: el de la primera parte que falta. */}
                                <div className="flex flex-wrap gap-2">
                                  <Boton
                                    type="button"
                                    peso={i === p.eleccion!.indexOf(null) ? "primario" : "fantasma"}
                                    className="btn-chico"
                                    disabled={disabled}
                                    onClick={() => contestar(p, i, x.color.codigo)}
                                  >
                                    Usar {x.color.nombre}
                                  </Boton>
                                  <Boton type="button" peso="fantasma" className="btn-chico" disabled={disabled} onClick={() => setCreando({ clave: p.clave, parte: i })}>
                                    Crear este color
                                  </Boton>
                                </div>
                              </div>
                            ),
                          )}
                        </>
                      ) : p.eleccion?.length && p.motivo ? (
                        <Boton
                          type="button"
                          peso="primario"
                          className="btn-chico w-fit"
                          disabled={disabled}
                          onClick={() => {
                            // Con TODOS los colores elegidos: reintentar con el primero dejaba una mezcla en un color liso (/chaos 2026-11-14).
                            const codigos = codigosParaReintentar(p.eleccion);
                            if (codigos) responder(p, codigos);
                          }}
                        >
                          Volver a intentar
                        </Boton>
                      ) : (
                        <>
                          {!p.motivo && <p className="text-sm font-medium">No se ve la prenda en la foto</p>}
                          <Boton type="button" peso="primario" className="btn-chico w-fit" disabled={disabled} onClick={() => abrirCarta({ para: "pendiente", clave: p.clave })}>
                            Elegir el color
                          </Boton>
                        </>
                      )}
                    </>
                  )}
                </div>
                <BotonQuitar
                  etiqueta="Quitar esta foto"
                  disabled={disabled || p.estado === "abriendo" || p.estado === "armando" || p.estado === "ia"}
                  onClick={() => {
                    URL.revokeObjectURL(p.vista);
                    soltarVista(p.vista);
                    if (p.ia) {
                      URL.revokeObjectURL(p.ia.vistaIA);
                      soltarVista(p.ia.vistaIA);
                    }
                    if (carteando?.para === "pendiente" && carteando.clave === p.clave) setCarteando(null);
                    cambiar(p.clave, null);
                  }}
                />
              </li>
            );
          })}

          {elegidos.map((codigo) => {
            const color = porCodigo.get(codigo);
            const suyas = fotos.filter((f) => f.colorCodigo === codigo);
            // Lo leído se muestra solo si sigue siendo este color: después de «Cambiar», la foto decía otra cosa.
            const leida = suyas.find((f) => f.lectura)?.lectura;
            const deEste = new Set(color?.componentes?.length ? color.componentes : [codigo]);
            const lectura = leida && leida.tipo !== "sin-prenda" && leida.partes.slice(0, 4).every((p) => deEste.has(p.color.codigo)) ? leida : undefined;
            const nombre = color?.nombre ?? codigo;
            const yaLaTiene = Boolean(yaTiene?.has(codigo)) && !suyas.length;
            // La foto que la prenda ya tiene de ese color (Recibir ▸ «Agregar talla o color»): se ve, aunque no se toque.
            const fotoGuardada = yaLaTiene ? (fotosQueYaTiene?.get(codigo) ?? null) : null;
            const principal = suyas[0]?.vista ?? fotoGuardada;
            const preparando = suyas.some((f) => catalogo?.preparandoFoto(f.clave));
            return (
              <li key={codigo} className={`${FILA} items-center`}>
                <span className={MINI}>
                  {principal ? (
                    <FotoQueSeAgranda src={principal} nombre={nombre} className="block h-full w-full">
                      {/* La foto que se sube tal cual (blob: local); next/image no aplica a una vista previa. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={principal} alt="" className="h-full w-full object-cover" />
                    </FotoQueSeAgranda>
                  ) : (
                    <SinFoto tamano="h-full w-full" colorHex={color?.hex ?? null} {...categoria} />
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Punto hex={color?.hex ?? null} familia={color?.familiaColor} tipo={color?.tipo} tonos={color ? tonosDe(color) : null} />
                    <span className="min-w-0 text-sm font-medium leading-tight">{nombre}</span>
                    {yaLaTiene && (
                      <Chip tono="neutro" versalitas={false}>
                        Ya la tiene
                      </Chip>
                    )}
                  </div>
                  {suyas.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {suyas.slice(1).map((f, i) => (
                        <span key={f.clave} className="relative h-10 w-8">
                          <FotoQueSeAgranda src={f.vista} nombre={`${nombre}, foto ${i + 2}`} className="block h-full w-full overflow-hidden rounded-sm border border-sand vd-hundido">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={f.vista} alt="" className="h-full w-full object-cover" />
                          </FotoQueSeAgranda>
                          <BotonQuitarFoto
                            etiqueta={`Quitar la foto ${i + 2} de ${nombre}`}
                            disabled={disabled || Boolean(catalogo?.preparandoFoto(f.clave))}
                            onClick={() => quitarFoto(f)}
                            className="-right-1 -top-1"
                          />
                        </span>
                      ))}
                    </div>
                  )}
                  {preparando && (
                    // La foto ya estaba cuando se encendió la IA: se prepara en su lugar, sin quitarla ni subirla de nuevo. Apagada a mitad, el
                    // pedido ya va (y ya se pagó); al llegar, se sigue viendo tu foto.
                    <p className="text-sm text-secundario" role="status">
                      {catalogo?.encendido ? "Arreglando la foto con IA…" : "Terminando la foto de IA…"}
                      <HiloEnEspera />
                    </p>
                  )}
                  {lectura && lectura.partes.length > 1 && <Partes lectura={lectura} />}
                  {lectura && porQue === codigo && <PorQue lectura={lectura} id={`por-que-${codigo}`} />}
                  {!yaLaTiene && (
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      <button type="button" className="btn-cayla btn-enlace" disabled={disabled} onClick={() => abrirCarta({ para: "cambiar", de: codigo })}>
                        Cambiar
                      </button>
                      {/* La foto de «Catálogo con IA» y la real quedan las dos: si la de IA no gusta, se vuelve a la tuya (y al revés). */}
                      {suyas[0]?.ia && catalogo && (
                        <button type="button" className="btn-cayla btn-enlace" disabled={disabled} onClick={() => catalogo.alternar(suyas[0].clave)}>
                          {suyas[0].ia.usar ? "Usar mi foto" : "Usar la de IA"}
                        </button>
                      )}
                      {lectura && (
                        <button
                          type="button"
                          className="btn-cayla btn-enlace"
                          aria-expanded={porQue === codigo}
                          aria-controls={`por-que-${codigo}`}
                          onClick={() => setPorQue((x) => (x === codigo ? null : codigo))}
                        >
                          {porQue === codigo ? "Ocultar" : "¿Por qué?"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {/* Quita el color con sus fotos. Mientras la IA prepara una foto no se quita: el pedido ya se pagó y su resultado sería el
                    molde de las demás. En una prenda que ya existe, solo lo quita de lo que llegó (no le borra nada a la prenda). */}
                <BotonQuitar etiqueta={`Quitar ${nombre}`} disabled={disabled || preparando} onClick={() => quitarColor(codigo)} />
              </li>
            );
          })}
        </ul>
      )}

      {/* «Sin foto | Con foto» (Felipe 2026-12-07, cara B): sin foto es lo de casi siempre y abre la carta ahí mismo, sin otra hoja. */}
      <SegmentoDeslizante
        forma="modo"
        etiqueta="Cómo eliges el color"
        valor={carteando ? "sin" : modo}
        onCambio={(v) => {
          setCarteando(null);
          setModo(v === "con" ? "con" : "sin");
        }}
        opciones={[
          { clave: "sin", etiqueta: "Sin foto", icono: <Palette aria-hidden className="h-4 w-4" /> },
          { clave: "con", etiqueta: "Con foto", icono: <Camera aria-hidden className="h-4 w-4" /> },
        ]}
      />

      {carteando || modo === "sin" ? (
        <div ref={panelCarta} className="space-y-3">
          {carteando && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-campo px-4 py-2.5 vd-placa">
              <p className="text-sm text-tinta">
                {carteando.para === "cambiar" ? (
                  <>
                    Cambia <b className="font-semibold">{nombreDe(carteando.de)}</b> por otro color
                  </>
                ) : (
                  "Elige el color de la foto"
                )}
              </p>
              <Boton type="button" peso="fantasma" className="btn-chico" onClick={() => setCarteando(null)}>
                Cancelar
              </Boton>
            </div>
          )}
          <ElegirColores
            key={carteando ? (carteando.para === "cambiar" ? `cambiar-${carteando.de}` : `pendiente-${carteando.clave}`) : "sin-foto"}
            colores={carta}
            grupos={grupos}
            elegidos={carteando?.para === "cambiar" ? [carteando.de] : carteando ? [] : elegidos}
            sinElegidos={Boolean(carteando) || conLista}
            conMezclas
            onAlternar={(codigo) => {
              if (!carteando) return alternarSinFoto(codigo);
              if (carteando.para === "cambiar") {
                if (codigo !== carteando.de) onCambiarColor(carteando.de, codigo);
              } else {
                const p = pendientes.find((x) => x.clave === carteando.clave);
                if (p) contestar(p, null, codigo);
              }
              setCarteando(null);
            }}
            onCreado={(color) => {
              sumarALaCarta(color);
              if (!carteando) return onAgregarColor(color.codigo);
              if (carteando.para === "cambiar") onCambiarColor(carteando.de, color.codigo);
              else {
                const p = pendientes.find((x) => x.clave === carteando.clave);
                if (p) contestar(p, null, color.codigo);
              }
              setCarteando(null);
            }}
          />
        </div>
      ) : (
        <div className={`flex flex-col items-center gap-2 rounded-tarjeta border border-dashed px-5 py-6 text-center transition-colors ${encima ? "border-tinta vd-marca" : "border-borde-control vd-hundido"}`}>
          {/* «Añadir fotos» (Felipe 2026-12-21, como «Añadir foto» de Contar): con el dedo pregunta «Tomar foto» o «Elegir de la galería».
              Arrastrar es del mouse: con el dedo no se ofrece. */}
          <BotonFoto onArchivos={agregar} disabled={disabled} etiqueta="Añadir fotos" camaraOGaleria className="btn-cayla btn-primario">
            <ImagePlus aria-hidden className="h-4 w-4" />
            Añadir fotos
          </BotonFoto>
          <p className="text-sm text-secundario [@media(pointer:coarse)]:hidden">o arrástralas aquí</p>
        </div>
      )}

      {creando && pendienteCreando && (
        <Modal variante="hoja" tamano="ancha" titulo="Nuevo color" subtitulo="Queda en el catálogo y se elige en esta prenda." onClose={() => setCreando(null)}>
          {(cerrar) => (
            <NuevoColorAlta
              enModal
              colores={carta}
              elegidos={elegidos}
              tonoInicial={tonoACrear}
              fotoDeReferencia={pendienteCreando.vista}
              onCerrar={cerrar}
              onElegir={(codigo) => {
                setCreando(null);
                contestar(pendienteCreando, creando.parte, codigo);
              }}
              onCreado={(color) => {
                setCreando(null);
                sumarALaCarta(color);
                contestar(pendienteCreando, creando.parte, color.codigo);
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}

/** La × de una fila: quita lo de esa fila. Gris hasta que el mouse llega (rojo profundo), 32 px y 44 con el dedo. */
function BotonQuitar({ etiqueta, disabled, onClick }: { etiqueta: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={etiqueta}
      title={etiqueta}
      className="area-dedo grid h-8 w-8 shrink-0 place-items-center self-start rounded-full text-tenue transition-colors hover:text-rojo-profundo disabled:opacity-40"
    >
      <X aria-hidden className="h-4 w-4" />
    </button>
  );
}
