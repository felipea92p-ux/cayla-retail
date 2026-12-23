"use client";

import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { almacenReleido, apartadoReleido, conStockReleido } from "@/lib/vender-stock-local";
import { sumarCantidades } from "@/lib/inventario-reglas";
import { vueltasPorLectura } from "@/lib/cambios-en-vivo-reglas";
import { useCambiosEnVivo } from "@/lib/useCambiosEnVivo";
import { leerTodas } from "@/lib/resultado";
import { haySesion } from "@/lib/sesion-del-navegador";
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
 */
export async function leerStockDeSede(ubicacionId: string, conocidos: string[], ids?: string[]): Promise<StockReleido | null> {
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
      return (ids ? consulta.in("variante_id", pedidas) : consulta).order("variante_id").order("sububicacion_id").range(desde, hasta);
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
 * vale la pena releer. `null` si no se pudo (la función no existe en esa base o la red falló): entonces se relee entero.
 */
async function leerHuellaDeSede(ubicacionId: string): Promise<string | null> {
  const { data, error } = await createClient().rpc("fn_stock_huella", { p_ubicacion_id: ubicacionId });
  return error || typeof data !== "string" ? null : data;
}

/**
 * Sondea `leerStockDeSede` mientras la pantalla sigue montada y `activo` (p. ej. hay caja abierta: no hay nada
 * que cobrar/apartar/cambiar igual). `alLeer` recibe el mapa releído cada vez que la lectura sale bien —cada
 * pantalla decide dónde aterriza (su propio `ajustesStock`)—, y de yapa el almacén (solo Vender lo usa) y lo
 * apartado en el piso (Vender y Cambios); quien no los necesita ignora los argumentos que sobran; una lectura que falla no llama a `alLeer`, la
 * pantalla se queda con lo que ya mostraba. Sondea también al volver a la pestaña o a la red; nunca con la
 * pestaña oculta, sin conexión, ni con `activo` en falso. Cada vuelta pregunta primero la huella de la sede y baja las
 * filas solo si cambió (o si cambió qué prendas conoce la pantalla): sin ventas ni reposiciones, una vuelta es un texto
 * de 32 letras en vez de todo el stock de la tienda (auditoría 2026-10-13, punto 20).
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
  const sondearRef = useRef<(() => Promise<void>) | null>(null);
  const conectado = useCambiosEnVivo({ tabla: "stock", ubicacionId, activo, alCambiar: () => void sondearRef.current?.() });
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
    const sondear = async () => {
      // Sin mirar `navigator.onLine` (puede decir «sin red» con internet, 2026-10-10): sin red de verdad, falla y ya.
      if (document.visibilityState !== "visible") return;
      // Sin sesión no se le pregunta a la base (ADR-0758): respondería «permission denied» en cada vuelta.
      if (!(await haySesion()) || cancelado) return;
      const conocidos = conocidosRef.current;
      const clave = claveDeConocidos(conocidos);
      const huella = await leerHuellaDeSede(ubicacionId);
      if (cancelado || !hayQueReleer(huellaRef.current, huella, clave)) return;
      const releido = await leerStockDeSede(ubicacionId, conocidos);
      if (!releido || cancelado) return;
      // Se recuerda la huella solo si otra, pedida DESPUÉS de las filas, dice lo mismo (`huellaParaRecordar`): un cambio que fue y
      // volvió entre las dos lecturas no deja a la pantalla con el estado intermedio. Cuesta un texto corto más por relectura.
      const despues = huella === null ? null : await leerHuellaDeSede(ubicacionId);
      if (cancelado) return;
      huellaRef.current = huellaParaRecordar(huella, despues, clave);
      if (ultimoRef.current && mismoStock(ultimoRef.current, releido)) return;
      ultimoRef.current = releido;
      alLeerRef.current(releido.cobrable, releido.almacen, releido.apartado);
    };
    sondearRef.current = sondear;
    void sondear();
    // Con el WebSocket conectado el sondeo es solo el respaldo (una vuelta de cada seis); sin él, como siempre.
    let vuelta = 0;
    const id = window.setInterval(() => {
      vuelta++;
      if (vuelta % vueltasPorLectura(conectadoRef.current) === 0) void sondear();
    }, cadaMs);
    const alVolver = () => {
      if (document.visibilityState === "visible") void sondear();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", sondear);
    return () => {
      cancelado = true;
      sondearRef.current = null;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", sondear);
    };
  }, [ubicacionId, activo, cadaMs]);
  return olvidarLoLeido;
}
