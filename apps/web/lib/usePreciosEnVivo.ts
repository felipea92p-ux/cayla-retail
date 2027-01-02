"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { esFalloDeLaBase } from "@/lib/base-caida-reglas";
import { leerTodas } from "@/lib/resultado";
import { leerCampanasVigentes, leerOfertasDeGrupoVigentes, leerOfertasDeMontoVigentes } from "@/lib/campanas-vigentes";
import { leerPreciosPropiosDeSede } from "@/lib/precios-propios-de-sede";
import {
  firmaDeOfertas,
  firmaParaRecordar,
  hayQueReleerCampanas,
  mismosPrecios,
  queReleerConElPulso,
  type OfertasReleidas,
  type PreciosReleidos,
} from "@/lib/precios-en-vivo-reglas";
import { ofertasDeGrupoDeFilas } from "@/lib/ofertas-de-grupo";
import { registrarPreciosPropios } from "@/lib/precios-en-vivo-registro";
import { conPreciosDeSede, leerPreciosEnSede } from "@/lib/precio-sede-reglas";
import { suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { textoDelPulso, versionDelPulso } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { conCorteEnCadaRpc, corteDeSondeo } from "@/lib/sondeo-suelto";
import type { CampanaLinea } from "@/lib/vender-reglas";

export type { PreciosReleidos } from "@/lib/precios-en-vivo-reglas";

/**
 * Precios y campañas en vivo para Vender (Felipe, 2026-10-08: cambió un precio y quitó una etiqueta de descuento
 * desde otra pestaña y la caja no se enteró). Sondeo, no Supabase Realtime, por la misma razón que `useStockEnVivo`
 * (ADR-0018): activar Realtime es un `alter publication` en el proyecto compartido con Dynamic.
 *
 * CON EL PULSO (ADR-0758, `fn_pulso`): cada 10 s llegan, en la petición que comparte toda la pestaña, la versión del catálogo y la
 * llave de campañas. La llave cambia con todo lo que mueve las cuatro listas (campañas, 3x2, montos y precios propios), así que con
 * la misma versión y la misma llave la caja no baja nada (`queReleerConElPulso`).
 *
 * SIN PULSO (la base todavía no lo tiene, o no respondió), cada vuelta hace lo de antes:
 * · el precio se relee solo si subió la versión del catálogo (`fn_catalogo_version`, 20260923184300: la sube la base en
 *   cualquier escritura de `variantes`, venga de donde venga). Preguntar la versión es leer un número; sin cambios, no se
 *   lee nada más. Si la base responde sin versión, se relee el precio igual (más lento, nunca viejo).
 * · las campañas se miran siempre, porque poner o quitar una etiqueta NO sube esa versión (las etiquetas no están en el
 *   catálogo) y es justo lo que la caja tiene que ver al instante; pero se mira su FIRMA (`campanas_firma`) y la lista se baja
 *   solo si cambió. Sin firma, la lista, como antes.
 * · los 3x2, los montos y los precios propios se leen en cada vuelta: sin pulso no se sabe si esa firma los cubre.
 * · si la base NO RESPONDE la versión o la firma (sin red, se cortó por tiempo, error del servidor), la vuelta falló ahí: no se le
 *   pide nada más, y la pantalla sigue con lo que tenía.
 * Todas son lecturas (un GET y RPC con prefijo `fn_`/`campanas_`/`ofertas_`): no encienden el loader general (ADR-0149).
 *
 * NINGUNA INSISTE (2026-12-30). Cada pedido de este sondeo se corta a los 10 s (`corteDeSondeo`; las listas compartidas, con
 * `conCorteEnCadaRpc`, página por página) y supabase-js no reintenta por dentro el único GET. Una vuelta que falla deja la pantalla
 * con lo que tenía y se lo dice al pulso (`anotar`), que espacia la siguiente: 20 s, 40 s, y de ahí cada minuto, hasta que una salga
 * bien. Vale para las dos vueltas: la de sin pulso y la que sigue a un latido (una lista que no baja ya no se repite cada 10 s).
 */
async function leerPrecios(conocidos: Set<string>): Promise<Map<string, number> | null> {
  const supabase = createClient();
  const { data, error } = await leerTodas(
    (desde, hasta) => supabase.from("variantes").select("id, precio").order("id").range(desde, hasta).abortSignal(corteDeSondeo()).retry(false),
    { enParalelo: 1 },
  );
  if (error || !data) return null;
  return new Map(data.filter((v) => conocidos.has(v.id)).map((v) => [v.id, Number(v.precio)]));
}

export async function leerCampanas(ubicacionId: string): Promise<Map<string, CampanaLinea> | null> {
  // Las campañas de ESTA tienda (una campaña puede regir solo en algunas, ADR-0486), por páginas: pasan de las 1.000 filas.
  const { data, error } = await leerCampanasVigentes(conCorteEnCadaRpc(createClient()), ubicacionId);
  // Igual que al cargar la pantalla: si la función no existe en esa base (PGRST202) no hay campañas que aplicar.
  if (error) return error.code === "PGRST202" ? new Map() : null;
  return new Map((data ?? []).map((c) => [c.variante_id, { etiquetaId: c.etiqueta_id, nombre: c.etiqueta_nombre, pct: Number(c.descuento_pct) }]));
}

// Las ofertas de grupo (3x2, N por S/, la N.ª al X %) y los montos de hoy (ADR-0655), en cada vuelta como las campañas: activar o retirar
// una no toca `variantes`. Sin releerlas, una caja abierta antes de activar un 3x2 lo omitía y la base rechazaba el cobro
// (`venta_grupo_omitido`) hasta recargar la página. Sin la función (PGRST202) no hay ofertas; si una lectura falla, `null`: se conservan.
export async function leerOfertas(ubicacionId: string): Promise<OfertasReleidas | null> {
  const supabase = conCorteEnCadaRpc(createClient());
  const [g, m] = await Promise.all([leerOfertasDeGrupoVigentes(supabase, ubicacionId), leerOfertasDeMontoVigentes(supabase, ubicacionId)]);
  const falta = (e: { code?: string } | null) => e !== null && e.code !== "PGRST202";
  if (falta(g.error) || falta(m.error)) return null;
  const grupo = ofertasDeGrupoDeFilas(g.error ? [] : g.data);
  const monto = m.error ? [] : (m.data ?? []);
  return { grupo, monto, firma: firmaDeOfertas(grupo, monto) };
}

// Los precios propios de esta tienda (Felipe 2026-10-09). Se leen en CADA vuelta: poner o quitar uno no toca `variantes`, así
// que no sube la versión del catálogo; la lista es corta (solo las excepciones). Si la función aún no existe (PGRST202), no
// hay precios propios; si la lectura falla, `null`: se conservan los últimos.
async function leerPropios(ubicacionId: string): Promise<Map<string, number> | null> {
  const { data, error } = await leerPreciosPropiosDeSede(conCorteEnCadaRpc(createClient()), ubicacionId);
  if (error) return error.code === "PGRST202" ? new Map() : null;
  return leerPreciosEnSede(data);
}

/** La versión del catálogo. `sinBase`: la base no respondió (sin red, se cortó por tiempo, error del servidor), que no es lo mismo
 *  que responder sin versión. */
async function leerVersion(): Promise<{ version: number | null; sinBase: boolean }> {
  const respuesta = await createClient().rpc("fn_catalogo_version").abortSignal(corteDeSondeo());
  return { version: respuesta.error || respuesta.data === null ? null : Number(respuesta.data), sinBase: esFalloDeLaBase(respuesta) };
}

/** La firma de las campañas de hoy en la tienda (`campanas_firma`). `null` si la base todavía no la tiene o la pregunta falló:
 *  entonces se baja la lista, como antes. `sinBase`: la base no respondió. */
async function leerFirmaDeCampanas(ubicacionId: string): Promise<{ firma: string | null; sinBase: boolean }> {
  const respuesta = await createClient().rpc("campanas_firma", { p_ubicacion_id: ubicacionId }).abortSignal(corteDeSondeo());
  return { firma: respuesta.error || typeof respuesta.data !== "string" ? null : respuesta.data, sinBase: esFalloDeLaBase(respuesta) };
}

/**
 * Sondea mientras la pantalla sigue montada y `activo` (hay caja abierta). `alLeer` recibe la lectura cada vez que
 * cambia respecto de la anterior; una lectura que falla no lo llama (la pantalla se queda con lo que mostraba). Sondea
 * también al volver a la pestaña —el caso de Felipe: cambia el precio en otra pestaña y vuelve a Vender— y a la red;
 * nunca con la pestaña oculta, sin conexión ni sin sesión. `conocidos` y `alLeer` se leen por ref, como en `useStockEnVivo`.
 */
export function usePreciosEnVivo(
  conocidos: string[],
  activo: boolean,
  alLeer: (releido: PreciosReleidos) => void,
  ubicacionId: string,
  cadaMs = 10_000,
) {
  const conocidosRef = useRef(conocidos);
  const alLeerRef = useRef(alLeer);
  useEffect(() => {
    conocidosRef.current = conocidos;
    alLeerRef.current = alLeer;
  });
  const ultimoRef = useRef<PreciosReleidos | null>(null);
  const versionRef = useRef<number | null>(null);
  // El general y los de la tienda por separado: el general se relee solo si sube la versión; los propios, siempre.
  const generalesRef = useRef<Map<string, number> | null>(null);
  const propiosRef = useRef<Map<string, number>>(new Map());
  // La última lista de campañas que se bajó bien y la firma con la que se bajó: con la misma firma no se baja de nuevo.
  const campanasRef = useRef<Map<string, CampanaLinea> | null>(null);
  const firmaRef = useRef<string | null>(null);
  // Las últimas ofertas que se leyeron bien, y la llave del pulso con la que se leyeron las cuatro listas.
  const ofertasRef = useRef<OfertasReleidas | null>(null);
  const llaveRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activo) return;
    // Mientras esta pantalla relee por su cuenta, el refresco general (`<PreciosEnVivo />`) no la rehace.
    const borrarRegistro = registrarPreciosPropios();
    let cancelado = false;
    let enCurso = false;
    ultimoRef.current = null;
    versionRef.current = null;
    generalesRef.current = null;
    campanasRef.current = null;
    firmaRef.current = null;
    ofertasRef.current = null;
    llaveRef.current = null;

    /** Avisa a la pantalla con lo que se sabe ahora, solo si dice algo distinto de lo último que se le avisó. */
    const avisar = (generales: Map<string, number>) => {
      // Lo que no cargó se conserva: las últimas campañas y ofertas que se leyeron bien (o las del servidor, si aún no hay ninguna).
      const releido: PreciosReleidos = {
        precios: conPreciosDeSede(generales, propiosRef.current),
        campanas: campanasRef.current,
        propios: new Set(propiosRef.current.keys()),
        ofertas: ofertasRef.current,
      };
      if (ultimoRef.current && mismosPrecios(ultimoRef.current, releido)) return;
      ultimoRef.current = releido;
      alLeerRef.current(releido);
    };

    /** La vuelta de antes del pulso: pregunta por su cuenta la versión y la firma, y lee lo que esa firma no cubre. */
    const sondear = async () => {
      // Sin mirar `navigator.onLine` (puede decir «sin red» con internet, 2026-10-10): sin red de verdad, falla y ya.
      if (enCurso || document.visibilityState !== "visible") return;
      enCurso = true;
      try {
        if (!(await haySesion()) || cancelado) return;
        const [deLaVersion, deLaFirma] = await Promise.all([leerVersion(), leerFirmaDeCampanas(ubicacionId)]);
        if (cancelado) return;
        // Si la base no respondió alguna de las dos preguntas cortas, la vuelta falló: no se le piden encima las listas (antes, sin
        // versión se bajaban todos los precios y sin firma todas las campañas, justo cuando la base no daba abasto).
        if (deLaVersion.sinBase || deLaFirma.sinBase) return void pulso.anotar(false);
        const { version } = deLaVersion;
        const { firma } = deLaFirma;
        const hayPrecios = generalesRef.current !== null;
        const releerPrecios = !hayPrecios || version === null || version !== versionRef.current;
        const releerCampanas = hayQueReleerCampanas(firmaRef.current, firma, campanasRef.current !== null);
        const [generales, campanas, propios, ofertas] = await Promise.all([
          releerPrecios ? leerPrecios(new Set(conocidosRef.current)) : Promise.resolve(generalesRef.current),
          releerCampanas ? leerCampanas(ubicacionId) : Promise.resolve(null),
          leerPropios(ubicacionId),
          leerOfertas(ubicacionId),
        ]);
        if (cancelado) return;
        // ¿Respondió la base a todo lo que se le pidió en esta vuelta? Si algo falló, el pulso espacia la que sigue.
        pulso.anotar(generales !== null && propios !== null && ofertas !== null && (!releerCampanas || campanas !== null));
        if (releerCampanas) {
          // La firma se recuerda solo si otra, pedida DESPUÉS de la lista, dice lo mismo (`firmaParaRecordar`). Cuesta un texto corto
          // más por cada cambio de campañas, no por vuelta.
          const despues = campanas && firma !== null ? (await leerFirmaDeCampanas(ubicacionId)).firma : null;
          if (cancelado) return;
          firmaRef.current = campanas ? firmaParaRecordar(firma, despues) : null;
          if (campanas) campanasRef.current = campanas;
        }
        if (cancelado || !generales) return;
        versionRef.current = version;
        generalesRef.current = generales;
        if (propios) propiosRef.current = propios;
        if (ofertas) ofertasRef.current = ofertas;
        // Estas lecturas no se hicieron con la llave del pulso: cuando vuelva, relee las listas una vez y la recuerda.
        llaveRef.current = null;
        avisar(generales);
      } finally {
        enCurso = false;
      }
    };

    /** La vuelta con el pulso: la versión y la llave ya llegaron; se lee solo lo que cambió. */
    const conElPulso = async (version: number, llave: string) => {
      if (enCurso) return;
      const releer = queReleerConElPulso({
        version,
        versionRecordada: versionRef.current,
        hayPrecios: generalesRef.current !== null,
        llave,
        llaveRecordada: llaveRef.current,
      });
      if (!releer.precios && !releer.listas) return;
      enCurso = true;
      try {
        const [generales, campanas, propios, ofertas] = await Promise.all([
          releer.precios ? leerPrecios(new Set(conocidosRef.current)) : Promise.resolve(generalesRef.current),
          releer.listas ? leerCampanas(ubicacionId) : Promise.resolve(null),
          releer.listas ? leerPropios(ubicacionId) : Promise.resolve(null),
          releer.listas ? leerOfertas(ubicacionId) : Promise.resolve(null),
        ]);
        if (cancelado) return;
        // Lo que este latido mandó a buscar, ¿llegó entero? Si no, el pulso espacia el próximo latido de esta pieza (no cada 10 s).
        pulso.anotar(generales !== null && (!releer.listas || (campanas !== null && propios !== null && ofertas !== null)));
        if (releer.listas) {
          if (campanas) campanasRef.current = campanas;
          if (propios) propiosRef.current = propios;
          if (ofertas) ofertasRef.current = ofertas;
          // La llave se recuerda solo si las tres lecturas salieron bien: si una falló, la próxima vuelta lo intenta de nuevo. La llave
          // se pidió ANTES que las listas y solo sube (son contadores y el día): no puede volver a un valor anterior con otra lista.
          llaveRef.current = campanas && propios && ofertas ? llave : null;
          firmaRef.current = null;
        }
        if (!generales) return;
        versionRef.current = version;
        generalesRef.current = generales;
        avisar(generales);
      } finally {
        enCurso = false;
      }
    };

    // El pulso late cada `cadaMs` con la pestaña a la vista, al llegar, y al volver a la pestaña, a la ventana o a la red. Sin pulso (o
    // sin alguna de las dos señales), la vuelta de antes.
    const pulso = suscribirAlPulso({ ubicacionId, senales: ["catalogo", "campanas"], cadaMs, segundoViaje: true }, (latido) => {
      const version = versionDelPulso(latido);
      const llave = textoDelPulso(latido, "campanas");
      if (version === null || llave === null) return void sondear();
      void conElPulso(version, llave);
    });
    return () => {
      cancelado = true;
      borrarRegistro();
      pulso.soltar();
    };
  }, [activo, cadaMs, ubicacionId]);
}
