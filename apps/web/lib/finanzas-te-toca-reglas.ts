// «Te toca» del telar de Finanzas (Felipe 2026-10-23): los pendientes de los seis submódulos juntos, en un cajón de la mesa de
// mando. Cada submódulo aporta los suyos (`pendientesDe<Submódulo>`), con la misma forma; el cajón los agrupa y pone primero los del
// submódulo donde se está. Lógica pura, probada en `finanzas-te-toca-reglas.test.ts`. No inventa reglas: cada pendiente sale de una
// cifra que su pantalla ya muestra. Al final, cuándo se le pregunta a la base y la memoria que la pestaña guarda entre pantalla y pantalla.
import { soles } from "./flujo-caja-reglas";
import { DESDE_EL_UMBRAL } from "./gastos-extracto-reglas";
import type { PendienteImpuesto } from "./impuestos-antes-reglas";
import { CLASE_AVISO, ordenarAvisos, type Aviso } from "./resumen-finanzas-reglas";

/** «frena»: no deja seguir (un cierre, un pago que vence). «avisa»: conviene hacerlo. */
export type EstadoPendiente = "frena" | "avisa";

export type PendienteTelar = {
  /** El id de su submódulo en el menú (`finanzas.gastos`). */
  submodulo: string;
  id: string;
  estado: EstadoPendiente;
  titulo: string;
  detalle: string;
  /** El texto del botón: lo que hace al tocarlo («Clasificar»). */
  verbo: string;
  href: string;
};

/**
 * Los pendientes de Gastos, de su panel del mes (`fn_gastos_panel`). `sinComprobante` e `igvSinComprobante` NO son los del panel: son lo
 * grande sin papel de la lista del mes (`sinComprobanteGrande`), lo mismo que marca la lista (Felipe 2026-10-30). `consulta` es lo que viaja
 * en la dirección (`?sede=…`).
 */
export function pendientesDeGastos(
  panel: { egresosSinClasificar: number; egresosSinClasificarMonto: number; sinComprobante: number; igvSinComprobante: number; nPorPagar: number; porPagar: number },
  consulta: string,
): PendienteTelar[] {
  const con = (extra: string) => {
    const q = [consulta, extra].filter(Boolean).join("&");
    return q ? `/finanzas/gastos?${q}` : "/finanzas/gastos";
  };
  const lista: PendienteTelar[] = [];
  if (panel.egresosSinClasificar > 0) {
    const n = panel.egresosSinClasificar;
    lista.push({
      submodulo: "finanzas.gastos",
      id: "gastos.egresos",
      estado: "avisa",
      titulo: `${n} ${n === 1 ? "salida de caja" : "salidas de caja"} sin clasificar`,
      detalle: `${soles(panel.egresosSinClasificarMonto)} que no cuentan en ningún número hasta decir qué fueron`,
      verbo: "Clasificar",
      href: con("tab=egresos"),
    });
  }
  if (panel.sinComprobante > 0) {
    const n = panel.sinComprobante;
    lista.push({
      submodulo: "finanzas.gastos",
      id: "gastos.sin-comprobante",
      estado: "avisa",
      titulo: `${n} ${n === 1 ? "gasto" : "gastos"} ${DESDE_EL_UMBRAL} sin boleta ni factura`,
      detalle: `Con factura recuperarías ${soles(panel.igvSinComprobante)} de IGV`,
      verbo: "Ver",
      href: con(""),
    });
  }
  if (panel.nPorPagar > 0) {
    lista.push({
      submodulo: "finanzas.gastos",
      id: "gastos.por-pagar",
      estado: "avisa",
      titulo: `${panel.nPorPagar} ${panel.nPorPagar === 1 ? "gasto" : "gastos"} por pagar`,
      detalle: `${soles(panel.porPagar)} en facturas a crédito`,
      verbo: "Ver",
      href: con(""),
    });
  }
  return lista;
}

/** Los gastos fijos del mes que ya vencieron sin registrarse (`fn_gastos_fijos_mes`, estado «falta»). */
export function pendientesDeFijos(faltan: readonly { monto: number }[], consulta: string): PendienteTelar[] {
  if (faltan.length === 0) return [];
  const q = [consulta, "tab=fijos"].filter(Boolean).join("&");
  const n = faltan.length;
  return [
    {
      submodulo: "finanzas.gastos",
      id: "gastos.fijos",
      estado: "avisa",
      titulo: `${n} ${n === 1 ? "gasto fijo venció" : "gastos fijos vencieron"} sin registrarse`,
      detalle: `Por unos ${soles(faltan.reduce((a, f) => a + f.monto, 0))}. Mientras no estén, el resultado del mes sale mejor de lo que es`,
      verbo: "Ver fijos",
      href: `/finanzas/gastos?${q}`,
    },
  ];
}

/** El mes anterior sin cerrar. `submodulo` es el del menú; `mesNombre`, «octubre». */
/**
 * El cierre en «Te toca» con su lectura (tarea 155): si no se pudo leer qué meses están cerrados, no se dice «sigue abierto» sin saberlo.
 * El pendiente no sale y el cajón queda incompleto, así que si nada más responde el cajón dice «No pudimos revisar tus pendientes».
 * `clave`: la unidad que se mira (la sede o «consolidado»).
 */
export function cierreDeTeToca(o: { mes: string; mesNombre: string; clave: string; lectura: { datos: readonly string[]; falla: string | null } }): { pendientes: PendienteTelar[]; incompleto: boolean } {
  if (o.lectura.falla) return { pendientes: [], incompleto: true };
  return { pendientes: pendientesDeCierre({ mes: o.mes, mesNombre: o.mesNombre, cerrado: o.lectura.datos.includes(o.clave) }), incompleto: false };
}

/** Lo que dice el cajón. Con varias sedes marcadas la respuesta es de todas (Por pagar, adonde llevan sus enlaces, mira de a una): se dice, no se finge que filtra. */
export function frasesDeTeToca(varias: boolean): { frase: string; vacio: string } {
  return varias
    ? { frase: "Lo que conviene hacer hoy en Finanzas, de todas las sedes.", vacio: "Nada te toca en Finanzas en ninguna sede." }
    : { frase: "Lo que conviene hacer hoy en Finanzas, para la sede que elegiste arriba.", vacio: "Nada te toca en Finanzas para esta sede." };
}

function pendientesDeCierre(o: { mes: string; mesNombre: string; cerrado: boolean }): PendienteTelar[] {
  if (o.cerrado) return [];
  return [
    {
      submodulo: "finanzas.cierreDeMes",
      id: "cierre.mes",
      estado: "avisa",
      titulo: `${o.mesNombre.charAt(0).toUpperCase()}${o.mesNombre.slice(1)} sigue abierto`,
      detalle: `Mientras siga abierto, se puede registrar con fecha de ${o.mesNombre} y sus números pueden cambiar`,
      verbo: "Cerrar el mes",
      href: `/finanzas/cierre?mes=${o.mes}`,
    },
  ];
}

/** Los pendientes de Impuestos: su lista «Antes de declarar» (`antesDeDeclarar`, del mes que se declara ahora). Lo que no lleva a
 *  otra pantalla (el aviso del límite, los recibos por honorarios) lleva a Impuestos. `consulta` es lo que viaja (`?sede=…`). */
export function pendientesDeImpuestos(lista: readonly PendienteImpuesto[], consulta: string): PendienteTelar[] {
  const aImpuestos = consulta ? `/finanzas/impuestos?${consulta}` : "/finanzas/impuestos";
  return lista.map((p) => ({
    submodulo: "finanzas.impuestos",
    id: `impuestos.${p.id}`,
    estado: p.estado,
    titulo: p.titulo,
    detalle: p.detalle,
    verbo: p.href && p.verbo ? p.verbo : "Ver",
    href: p.href ?? aImpuestos,
  }));
}

export type GrupoPendientes = { submodulo: string; etiqueta: string; pendientes: PendienteTelar[] };

/** Los pendientes por submódulo, en el orden de las pestañas, con el submódulo donde se está primero; lo que frena va arriba. */
export function agruparPendientes(lista: readonly PendienteTelar[], submodulos: readonly { clave: string; etiqueta: string }[], actual: string): GrupoPendientes[] {
  const orden = [...submodulos].sort((a, b) => Number(b.clave === actual) - Number(a.clave === actual));
  return orden
    .map((s) => ({
      submodulo: s.clave,
      etiqueta: s.etiqueta,
      pendientes: lista.filter((p) => p.submodulo === s.clave).sort((a, b) => Number(b.estado === "frena") - Number(a.estado === "frena")),
    }))
    .filter((g) => g.pendientes.length > 0);
}

// ---- «Hoy te toca» del Resumen: una sola lista con el cajón (tarea 1 de «Las 36», Felipe 2026-11-05) ----------------------------------------------

/** Los avisos del Resumen que dicen lo mismo que un pendiente del cajón. Lo demás (la caja bajo el mínimo, una tienda que pierde, lo fuera de lo
 *  normal, una campaña) es lectura del propio Resumen: sale de `fn_resumen_finanzas`, que tarda 2,3 s y no puede ir en cada navegación del cajón. */
const YA_EN_EL_CAJON = /^(vencida:|vencidas:resto$|vencen$|fijo:|fijos:resto$|egresos$|cierre$)/;
/** Los pendientes que tienen su aviso equivalente en el Resumen, y en qué lugar van. */
const ORDEN_DEL_PENDIENTE: Readonly<Record<string, number>> = {
  "dinero.vencidas": CLASE_AVISO.vencida,
  "dinero.esta-semana": CLASE_AVISO.vencen,
  "gastos.fijos": CLASE_AVISO.fijo,
  "cierre.mes": CLASE_AVISO.cierre,
  "gastos.egresos": CLASE_AVISO.egresos,
};

function avisoDelPendiente(p: PendienteTelar): Aviso {
  return {
    clave: p.id,
    tono: p.estado === "frena" ? "rojo" : "ambar",
    titulo: p.titulo,
    detalle: p.detalle,
    impacto: null,
    href: p.href,
    boton: p.verbo,
    origen: "Te toca",
    orden: ORDEN_DEL_PENDIENTE[p.id] ?? CLASE_AVISO.egresos,
    peso: 0,
  };
}

/**
 * Lo que dice «Hoy te toca»: lo que tienes que hacer sale del cajón, para que las dos listas digan lo mismo, y encima va la lectura propia del Resumen.
 * Si el cajón no respondió (`null`), o respondió a medias, los avisos del Resumen siguen: mejor repetir que callar lo vencido.
 */
export function listaDeHoy(pendientes: readonly PendienteTelar[] | null, incompleto: boolean, avisos: readonly Aviso[]): Aviso[] {
  if (pendientes === null) return ordenarAvisos(avisos);
  if (incompleto) return ordenarAvisos([...avisos, ...pendientes.filter((p) => !(p.id in ORDEN_DEL_PENDIENTE)).map(avisoDelPendiente)]);
  return ordenarAvisos([...avisos.filter((a) => !YA_EN_EL_CAJON.test(a.clave)), ...pendientes.map(avisoDelPendiente)]);
}

// ---- Cuándo se le pregunta a la base (2026-12-30) ---------------------------------------------------------------------------------
//
// EL PROBLEMA. Cada pregunta a `GET /api/finanzas/te-toca` son unas 22 lecturas en la base, varias pesadas. La mesa de mando la hacía al
// abrir CADA pantalla de Finanzas: pasar del Resumen a Ganancias y de ahí al Balance eran tres preguntas para la misma respuesta. El
// 2026-12-30 fue uno de los multiplicadores que dejaron la base sin responder 11 minutos.
//
// LA REGLA. La pestaña recuerda la última respuesta de cada sede mientras Finanzas siga abierta (`crearMemoriaDeTeToca`) y solo vuelve a
// preguntar cuando algo pudo cambiarla (`hayQueVolverAPreguntar`): al abrir Finanzas, al cambiar de sede, tras un guardado y, al volver a
// la pestaña, si pasaron 5 minutos. Cambiar de pantalla dentro de Finanzas ya no pregunta.

/** Lo que responde `GET /api/finanzas/te-toca`. */
export type RespuestaDeTeToca = { pendientes: PendienteTelar[]; incompleto: boolean };

/**
 * En qué momento se mira si hay que volver a preguntar.
 *   · `ruta`: se dibujó una pantalla de Finanzas (la primera, al abrirla, o la siguiente, al pasar a otra).
 *   · `sede`: se eligió otra sede.
 *   · `guardado`: el servidor volvió a dibujar Finanzas: tras un guardado (`router.refresh()`, que sigue a todo guardado, también a los de
 *     otra pantalla) o al volver a abrirla. Lo de antes ya no vale.
 *   · `foco`: la persona volvió a la pestaña.
 */
export type MomentoDeTeToca = "ruta" | "sede" | "guardado" | "foco";

/** Lo último que se supo de una sede en esta pestaña: si la respuesta vino entera y hace cuánto llegó. `null`: todavía nada. */
export type UltimaDeTeToca = { entera: boolean; haceMs: number } | null;

/** Al volver a la pestaña, una respuesta de menos de 5 minutos todavía sirve. */
const VIGENCIA_AL_VOLVER_MS = 5 * 60_000;
/** Si no respondió, o vino a medias, se reintenta, pero no más de una vez por minuto: insistirle a una base ocupada la ocupa más. */
const ESPERA_TRAS_UNA_FALLA_MS = 60_000;

export function hayQueVolverAPreguntar(momento: MomentoDeTeToca, ultima: UltimaDeTeToca): boolean {
  if (ultima === null) return true;
  if (momento === "sede" || momento === "guardado") return true;
  // La hora del equipo retrocedió (Windows la corrige sola): no se sabe cuánto hace. Una pregunta de más, nunca una respuesta vieja.
  if (ultima.haceMs < 0) return true;
  // No hay reloj que reintente: lo hace el siguiente movimiento de la persona (otra pantalla, volver a la pestaña).
  if (!ultima.entera) return ultima.haceMs >= ESPERA_TRAS_UNA_FALLA_MS;
  return momento === "foco" && ultima.haceMs >= VIGENCIA_AL_VOLVER_MS;
}

/** Lo que una pieza mira: la sede (su clave) y, solo en la mesa de mando, la marca con que el servidor dibujó Finanzas (`marcaDelDibujo`). */
export type MiradaDeTeToca = { clave: string; marca?: number };

/**
 * Qué pasó entre la vez anterior que una pieza miró (`null`: recién se dibuja) y ahora. `marcaVista` es la última marca de Finanzas que
 * vio la PESTAÑA (`undefined`: ninguna todavía), no la pieza: la mesa de mando se dibuja de nuevo cada vez que se abre Finanzas, y lo que
 * importa es si el servidor la volvió a dibujar desde entonces. Una marca distinta gana sobre lo demás: cambiar de sede activa cambia la
 * sede Y vuelve a leer la pantalla, y lo que manda es que lo de antes ya no vale. La copia que guardó el navegador trae la marca de
 * siempre: nadie guardó nada desde entonces (un guardado la habría invalidado).
 */
export function momentoDeTeToca(antes: MiradaDeTeToca | null, ahora: MiradaDeTeToca, marcaVista: number | undefined): Exclude<MomentoDeTeToca, "foco"> {
  if (ahora.marca !== undefined && marcaVista !== undefined && ahora.marca !== marcaVista) return "guardado";
  if (antes === null) return "ruta";
  return antes.clave === ahora.clave ? "ruta" : "sede";
}

/**
 * La clave con que la pestaña guarda cada respuesta. Lleva la cuenta y la sede activa además de la sede elegida: la respuesta depende de
 * las tres, y salir e iniciar sesión con otra cuenta no recarga la pestaña (lo guardado seguiría ahí).
 */
export function claveDeTeToca(o: { cuenta: string; sedeActiva: string; sede: string }): string {
  return JSON.stringify([o.cuenta, o.sedeActiva, o.sede]);
}

/** Lo que la pestaña guarda de una sede: lo que respondió (`null` si no respondió) y cuándo llegó. */
export type GuardadaDeTeToca = { respuesta: RespuestaDeTeToca | null; cuando: number };

/**
 * La memoria de «Te toca» de una pestaña: la última respuesta de cada sede, quién la mira y qué pregunta va en camino. No lee el reloj ni
 * la red por su cuenta (se los dan: `ahora`, `pedir`), así que se prueba entera sin navegador. `usePendientesTelar` arma UNA por pestaña.
 *
 * PROMETE:
 *   · nunca dos preguntas a la vez por la misma sede: la mesa de mando y «Hoy te toca» miran juntas y comparten la respuesta;
 *   · lo guardado dura mientras alguien mire, que es mientras Finanzas siga abierta: al salir se suelta y al volver a abrirla se pregunta;
 *   · cuando el servidor vuelve a dibujar Finanzas (un guardado, o volver a abrirla) nada de lo guardado vale, tampoco lo que venía en
 *     camino desde antes (podría traer lo de antes de guardar): esa respuesta se descarta y recién al llegar se pregunta de nuevo. Diez
 *     guardados seguidos (la pila de la bandeja de Gastos refresca con cada tarjeta) son una pregunta en camino y una más, no diez;
 *   · una pregunta que no responde queda dicha (`respuesta: null`) y no deja trabada a su sede.
 * ASUME: que la clave ya separa cuenta, sede activa y sede elegida (`claveDeTeToca`), y que quien mira se suscribió antes de que llegue la respuesta.
 * NO HACE: no reintenta sola ni tiene reloj propio; no guarda nada fuera de la memoria de la pestaña.
 */
export function crearMemoriaDeTeToca(o: { pedir: (url: string) => Promise<RespuestaDeTeToca | null>; ahora: () => number }) {
  const guardadas = new Map<string, GuardadaDeTeToca>();
  /**
   * La pregunta que va en camino por cada sede. `vieja`: se pidió antes de un guardado y su respuesta ya no vale. `otraVez`: alguien la
   * volvió a pedir después de ese guardado, así que se pregunta de nuevo cuando esta llegue (y no antes: nunca dos a la vez).
   */
  const enCamino = new Map<string, { vieja: boolean; otraVez: string | null }>();
  const oyentes = new Set<() => void>();
  /** La última marca con que el servidor dibujó Finanzas, según la mesa de mando. La recuerda la pestaña, no la mesa, que va y viene. */
  let marcaVista: number | undefined;

  const avisar = () => oyentes.forEach((oyente) => oyente());

  function preguntar(clave: string, url: string) {
    const ya = enCamino.get(clave);
    if (ya) {
      if (ya.vieja) ya.otraVez = url;
      return;
    }
    const esta: { vieja: boolean; otraVez: string | null } = { vieja: false, otraVez: null };
    enCamino.set(clave, esta);
    const llego = (respuesta: RespuestaDeTeToca | null) => {
      enCamino.delete(clave);
      if (esta.vieja) {
        if (esta.otraVez !== null && oyentes.size > 0) preguntar(clave, esta.otraVez);
        return;
      }
      if (oyentes.size === 0) return;
      guardadas.set(clave, { respuesta, cuando: o.ahora() });
      avisar();
    };
    // Si la pregunta revienta cuenta como que no respondió: la pantalla ya sabe decirlo, y la sede no queda «en camino» para siempre.
    void o.pedir(url).then(llego, () => llego(null));
  }

  function revisar(momento: MomentoDeTeToca, clave: string, url: string) {
    const guardada = guardadas.get(clave);
    const ultima = guardada ? { entera: guardada.respuesta !== null && !guardada.respuesta.incompleto, haceMs: o.ahora() - guardada.cuando } : null;
    if (hayQueVolverAPreguntar(momento, ultima)) preguntar(clave, url);
  }

  return {
    /** Una pieza empieza a mirar. Devuelve cómo dejar de hacerlo; cuando se va la última, lo guardado se suelta. */
    suscribir(oyente: () => void): () => void {
      oyentes.add(oyente);
      return () => {
        oyentes.delete(oyente);
        if (oyentes.size === 0) guardadas.clear();
      };
    },
    /** Lo guardado de esa sede, o `null`. Es el mismo objeto mientras no llegue otra respuesta: `useSyncExternalStore` compara por identidad. */
    leer: (clave: string): GuardadaDeTeToca | null => guardadas.get(clave) ?? null,
    /** Una pieza se dibujó, cambió de pantalla o de sede, o la pantalla se volvió a leer: pregunta si hace falta. Devuelve lo que ahora mira. */
    mirar(antes: MiradaDeTeToca | null, ahora: MiradaDeTeToca, url: string): MiradaDeTeToca {
      const momento = momentoDeTeToca(antes, ahora, marcaVista);
      if (ahora.marca !== undefined) marcaVista = ahora.marca;
      if (momento === "guardado") {
        guardadas.clear();
        enCamino.forEach((pregunta) => {
          pregunta.vieja = true;
        });
        avisar();
      }
      revisar(momento, ahora.clave, url);
      return ahora;
    },
    /** La persona volvió a la pestaña. */
    alVolver(clave: string, url: string): void {
      revisar("foco", clave, url);
    },
  };
}
