"use client";

import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { almacenReleido, apartadoReleido, conStockReleido } from "@/lib/vender-stock-local";
import { sumarCantidades } from "@/lib/inventario-reglas";
import { vueltasPorLectura } from "@/lib/cambios-en-vivo-reglas";
import { useCambiosEnVivo } from "@/lib/useCambiosEnVivo";
import { esFalloDeLaBase } from "@/lib/base-caida-reglas";
import { leerTodas } from "@/lib/resultado";
import { haySesion } from "@/lib/sesion-del-navegador";
import { corteDeSondeo, sondeoSuelto, type SondeoSuelto } from "@/lib/sondeo-suelto";
import { claveDeConocidos, hayQueReleer, huellaParaRecordar, mismoStock, type StockReleido, type UltimaHuella } from "@/lib/stock-en-vivo-reglas";

export type { StockReleido } from "@/lib/stock-en-vivo-reglas";

/**
 * Stock en vivo, compartido por Vender/Apartados/Cambios (2026-09-25) — cierra el hueco que reportó Felipe:
 * escaneó una prenda «agotada» en Vender, la repusieron en otra caja con la pantalla todavía abierta, y no se
 * sumó hasta reiniciar el navegador. Nada releía `stock` mientras la pantalla seguía montada; cada una de estas
 * tres pantallas cargaba su catálogo UNA vez al entrar y solo se corregía con lo que ELLA MISMA vendía/apartaba/
 * cambiaba (ADR-0192). Afecta igual al lector físico del mostrador, no es un problema de la cámara.
 *
 * Sondeo + WebSocket (ADR-0603, Felipe 2026-11-02): un disparador de `stock` avisa por Broadcast al canal de la sede
 * (ADR-0759, `20261223015000`), así que un cambio dispara la lectura al instante (`useCambiosEnVivo`) y el sondeo de
 * cada 10 s queda de respaldo, una vuelta de cada seis mientras el socket está conectado. Si el socket no conecta,
 * todo sigue como antes (ADR-0018, notas del 2026-09-25).
 *
 * El sondeo no insiste (2026-12-30, `lib/sondeo-suelto.ts`): no lanza una pregunta si la anterior no volvió, cada pedido se corta a
 * los 10 s, y si la base no responde espera cada vez más (20 s, 40 s, y de ahí cada minuto) hasta que responda. El día que la base
 * se cayó, este sondeo seguía lanzando una huella cada 10 s sin mirar si la anterior había vuelto, y quedaban colgadas hasta 90 s.
 */

/**
 * Lee de la base el stock cobrable de una sede (lectura directa de `stock`, la misma de `getDisponibleEnSede`
 * pero desde el cliente; un GET no enciende el loader general, ADR-0149). Con `ids`, solo esas prendas (`.in`,
 * acotado a `conocidos`); sin ellos, TODA la sede — sin `.in`, para no armar una URL con cientos de ids de
 * golpe. Lo que no vuelve en la respuesta queda en 0 (`conStockReleido`), nunca "no sé". `null` si la consulta
 * falló: quien llama decide qué hacer (la pantalla suele quedarse con lo que ya mostraba).
 *
 * Por páginas (`leerTodas`), como `getDisponibleEnSede`: PostgREST corta en 1.000 filas SIN error y TRU pasa de
 * 2.300 (piso + almacén). Sin paginar, el sondeo de cada 10 s dejaba en 0 —«agotada»— toda prenda cuyas filas
 * cayeran fuera de las primeras 1.000, al azar; y con la fila de almacén dentro y la de piso fuera, la caja diría
 * «está en el almacén» de una prenda colgada. `sububicacion_id` desempata: la fila es única por (variante,
 * ubicación, sububicación), y sin un orden único dos páginas pueden repetir o saltarse filas.
 *
 * Siempre en serie (`enParalelo: 1`, auditoría 2026-09-29): con `ids` (lo recién vendido, unas pocas filas)
 * cabe en una página igual, y sin `ids` es el sondeo de cada 10 s de TODAS las cajas abiertas a la vez — pedir
 * varias páginas en paralelo ahí multiplica las peticiones simultáneas contra PostgREST sin acortar un sondeo
 * que ya corre en segundo plano, sin que nadie lo espere.
 *
 * `deSondeo`: la lectura la pide el sondeo, no una persona. Cada página se corta a su tiempo de espera (`corteDeSondeo`) y
 * supabase-js no la reintenta por dentro (por omisión reintenta los GET hasta tres veces, al segundo, a los dos y a los cuatro): el
 * que vuelve a preguntar es el sondeo, a su hora. La relectura que pide Vender tras cobrar va sin eso, como siempre.
 */
export async function leerStockDeSede(ubicacionId: string, conocidos: string[], ids?: string[], deSondeo = false): Promise<StockReleido | null> {
  const conocidosSet = new Set(conocidos);
  const pedidas = ids ? [...new Set(ids)].filter((id) => conocidosSet.has(id)) : conocidos;
  if (pedidas.length === 0) return { cobrable: new Map(), almacen: new Map(), apartado: new Map() };
  const supabase = createClient();
  const { data, error } = await leerTodas(
    (desde, hasta) => {
      // Una consulta nueva por página: el constructor de supabase-js se modifica al encadenar y las páginas van en
      // paralelo; si compartieran uno, las tres pedirían el mismo rango.
      const consulta = supabase
        .from("stock")
        .select("variante_id, cantidad, cantidad_apartada, sububicacion:sububicaciones ( tipo )")
        .eq("ubicacion_id", ubicacionId);
      const pagina = (ids ? consulta.in("variante_id", pedidas) : consulta).order("variante_id").order("sububicacion_id").range(desde, hasta);
      return deSondeo ? pagina.abortSignal(corteDeSondeo()).retry(false) : pagina;
    },
    { enParalelo: 1 },
  );
  if (error || !data) return null;
  const cantidades = sumarCantidades(data);
  return { cobrable: conStockReleido(new Map(), pedidas, cantidades), almacen: almacenReleido(pedidas, cantidades), apartado: apartadoReleido(pedidas, cantidades) };
}

/**
 * La huella del stock de la sede (`fn_stock_huella`, 20261013153000): 32 letras que cambian si cambia cualquier cantidad,
 * apartado o fila que esta cuenta ve. Preguntarla es leer un texto corto en vez de 1.507 filas; con ella el sondeo sabe si
 * vale la pena releer. Se corta a su tiempo de espera, como todo pedido de sondeo.
 *
 * Dos maneras de no tener huella, que no son lo mismo:
 *   · `sinBase`: la base NO RESPONDIÓ (sin red, se cortó por tiempo, error del servidor). No se baja nada: si la pregunta de 32 letras
 *     no pasó, pedirle encima todas las filas es justo lo que una base lenta no aguanta. La vuelta falló y el sondeo se espacia.
 *   · la base respondió, pero sin huella (la función no existe en esa base, o esta cuenta no puede llamarla): `huella` en `null` y
 *     se relee entero, como siempre. Más lento, nunca viejo.
 */
async function leerHuellaDeSede(ubicacionId: string): Promise<{ huella: string | null; sinBase: boolean }> {
  const respuesta = await createClient().rpc("fn_stock_huella", { p_ubicacion_id: ubicacionId }).abortSignal(corteDeSondeo());
  if (esFalloDeLaBase(respuesta)) return { huella: null, sinBase: true };
  return { huella: respuesta.error || typeof respuesta.data !== "string" ? null : respuesta.data, sinBase: false };
}

/**
 * Sondea `leerStockDeSede` mientras la pantalla sigue montada y `activo` (p. ej. hay caja abierta: no hay nada
 * que cobrar/apartar/cambiar igual). `alLeer` recibe el mapa releído cada vez que la lectura sale bien —cada
 * pantalla decide dónde aterriza (su propio `ajustesStock`)—, y de yapa el almacén (solo Vender lo usa) y lo
 * apartado en el piso (Vender y Cambios); quien no los necesita ignora los argumentos que sobran; una lectura que falla no llama a `alLeer`, la
 * pantalla se queda con lo que ya mostraba. Sondea también al volver a la pestaña o a la red; nunca con la
 * pestaña oculta, sin conexión, ni con `activo` en falso. Cada vuelta pregunta primero la huella de la sede y baja las
 * filas solo si cambió (o si cambió qué prendas conoce la pantalla): sin ventas ni reposiciones, una vuelta es un texto
 * de 32 letras en vez de todo el stock de la tienda (auditoría 2026-10-13, punto 20). Una vuelta a la vez, y si la base no
 * responde, cada vez más espaciadas (`sondeoSuelto`); un aviso del WebSocket que llega con una vuelta en camino pide una más al volver.
 *
 * Devuelve `olvidarLoLeido`: la pantalla que cambia el stock POR SU CUENTA (Vender descuenta lo que acaba de vender) la llama
 * para que el sondeo no dé por bueno lo que recordaba. Sin eso, la huella y el último stock avisado seguían diciendo «3» mientras
 * la pantalla mostraba 0 por la venta; al volver el piso a 3 (la bajada del almacén), el sondeo veía «nada cambió» y la caja
 * seguía diciendo «sin stock» hasta recargar (Felipe, 2026-10-28). Tras olvidar, la próxima vuelta relee y avisa sí o sí.
 *
 * `conocidos` y `alLeer` se leen siempre en su versión más reciente por ref (mismo idioma que `onCodigoRef` en
 * `EscanerCamara`): así el intervalo no se resetea con cada render de quien los provee (una tecla del buscador,
 * por ejemplo) sin que haga falta memoizarlos del lado de quien llama.
 */
export function useStockEnVivo(
  ubicacionId: string,
  conocidos: string[],
  activo: boolean,
  alLeer: (releido: Map<string, number>, almacen: Map<string, number | null>, apartado: Map<string, number>) => void,
  cadaMs = 10_000,
) {
  const conocidosRef = useRef(conocidos);
  const alLeerRef = useRef(alLeer);
  useEffect(() => {
    conocidosRef.current = conocidos;
    alLeerRef.current = alLeer;
  });
  // Lo último que se avisó de verdad (no lo último que se leyó): si la sede no cambió en 10 s, `sondear` vuelve
  // a leer lo mismo y NO llama a `alLeer` — evita el repintado de la grilla entera con datos idénticos.
  const ultimoRef = useRef<StockReleido | null>(null);
  // La huella de la sede en la última lectura completa (auditoría 2026-10-13, punto 20): si no cambió, no se baja nada.
  const huellaRef = useRef<UltimaHuella>(null);

  // El WebSocket (ADR-0603) solo AVISA que `stock` cambió en esta sede; la lectura es la de siempre (`sondear`: la huella y,
  // si cambió, las filas). Sin socket o sin permiso, `conectado` queda en falso y el sondeo corre cada `cadaMs`.
  const sondeoRef = useRef<SondeoSuelto | null>(null);
  const conectado = useCambiosEnVivo({ tabla: "stock", ubicacionId, activo, alCambiar: () => sondeoRef.current?.ya() });
  const conectadoRef = useRef(false);
  useEffect(() => {
    conectadoRef.current = conectado;
  }, [conectado]);

  const olvidarLoLeido = useCallback(() => {
    ultimoRef.current = null;
    huellaRef.current = null;
  }, []);

  useEffect(() => {
    if (!activo) return;
    let cancelado = false;
    // Cada arranque del sondeo (sede nueva, caja que se abre) parte sin memoria: la primera lectura siempre avisa.
    ultimoRef.current = null;
    huellaRef.current = null;
    /** Una vuelta. Dice si la base respondió (`false`: no respondió, y la siguiente se espacia). */
    const sondear = async (): Promise<boolean> => {
      // Sin mirar `navigator.onLine` (puede decir «sin red» con internet, 2026-10-10): sin red de verdad, falla y ya.
      if (document.visibilityState !== "visible") return true;
      // Sin sesión no se le pregunta a la base (ADR-0758): respondería «permission denied» en cada vuelta.
      if (!(await haySesion()) || cancelado) return true;
      const conocidos = conocidosRef.current;
      const clave = claveDeConocidos(conocidos);
      const antes = await leerHuellaDeSede(ubicacionId);
      if (cancelado) return true;
      if (antes.sinBase) return false;
      if (!hayQueReleer(huellaRef.current, antes.huella, clave)) return true;
      const releido = await leerStockDeSede(ubicacionId, conocidos, undefined, true);
      if (cancelado) return true;
      if (!releido) return false;
      // Se recuerda la huella solo si otra, pedida DESPUÉS de las filas, dice lo mismo (`huellaParaRecordar`): un cambio que fue y
      // volvió entre las dos lecturas no deja a la pantalla con el estado intermedio. Cuesta un texto corto más por relectura.
      const despues = antes.huella === null ? null : (await leerHuellaDeSede(ubicacionId)).huella;
      if (cancelado) return true;
      huellaRef.current = huellaParaRecordar(antes.huella, despues, clave);
      if (ultimoRef.current && mismoStock(ultimoRef.current, releido)) return true;
      ultimoRef.current = releido;
      alLeerRef.current(releido.cobrable, releido.almacen, releido.apartado);
      return true;
    };
    // Pregunta al llegar y cada `cadaMs`. Con el WebSocket conectado el reloj es solo el respaldo (una vuelta de cada seis); sin
    // él, todas, como siempre.
    const sondeo = sondeoSuelto({
      cadaMs,
      vuelta: sondear,
      puede: () => document.visibilityState === "visible",
      tocaEnLaVuelta: (vuelta) => vuelta % vueltasPorLectura(conectadoRef.current) === 0,
    });
    sondeoRef.current = sondeo;
    const alVolver = () => {
      if (document.visibilityState === "visible") sondeo.ya();
    };
    // Volvió la red: lo que falló mientras no había ya no cuenta, y se pregunta ya.
    const alVolverLaRed = () => sondeo.deCero();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolverLaRed);
    return () => {
      cancelado = true;
      sondeoRef.current = null;
      sondeo.parar();
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolverLaRed);
    };
  }, [ubicacionId, activo, cadaMs]);
  return olvidarLoLeido;
}
