"use client";

import { useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { leerTodas } from "@/lib/resultado";
import { leerCampanasVigentes, leerOfertasDeGrupoVigentes, leerOfertasDeMontoVigentes } from "@/lib/campanas-vigentes";
import { leerPreciosPropiosDeSede } from "@/lib/precios-propios-de-sede";
import { firmaDeOfertas, firmaParaRecordar, hayQueReleerCampanas, mismosPrecios, type OfertasReleidas, type PreciosReleidos } from "@/lib/precios-en-vivo-reglas";
import { ofertasDeGrupoDeFilas } from "@/lib/ofertas-de-grupo";
import { registrarPreciosPropios } from "@/lib/precios-en-vivo-registro";
import { conPreciosDeSede, leerPreciosEnSede } from "@/lib/precio-sede-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import type { CampanaLinea } from "@/lib/vender-reglas";

export type { PreciosReleidos } from "@/lib/precios-en-vivo-reglas";

/**
 * Precios y campañas en vivo para Vender (Felipe, 2026-10-08: cambió un precio y quitó una etiqueta de descuento
 * desde otra pestaña y la caja no se enteró). Sondeo, no Supabase Realtime, por la misma razón que `useStockEnVivo`
 * (ADR-0018): activar Realtime es un `alter publication` en el proyecto compartido con Dynamic.
 *
 * Cada vuelta hace lo mínimo:
 * · el precio se relee solo si subió la versión del catálogo (`fn_catalogo_version`, 20260923184300: la sube la base en
 *   cualquier escritura de `variantes`, venga de donde venga). Preguntar la versión es leer un número; sin cambios, no se
 *   lee nada más. Si la versión no se puede leer, se relee el precio igual (más lento, nunca viejo).
 * · las campañas se miran siempre, porque poner o quitar una etiqueta NO sube esa versión (las etiquetas no están en el
 *   catálogo) y es justo lo que la caja tiene que ver al instante; pero se mira su FIRMA (`campanas_firma`, 32 letras) y la
 *   lista se baja solo si cambió (ADR-0758; antes, la lista entera en cada vuelta). Sin firma, la lista, como antes.
 * · los 3x2, los montos y los precios propios se leen en cada vuelta: esa firma no los cubre.
 * Todas son lecturas (un GET y RPC con prefijo `fn_`/`campanas_`/`ofertas_`): no encienden el loader general (ADR-0149).
 */
async function leerPrecios(conocidos: Set<string>): Promise<Map<string, number> | null> {
  const supabase = createClient();
  const { data, error } = await leerTodas(
    (desde, hasta) => supabase.from("variantes").select("id, precio").order("id").range(desde, hasta),
    { enParalelo: 1 },
  );
  if (error || !data) return null;
  return new Map(data.filter((v) => conocidos.has(v.id)).map((v) => [v.id, Number(v.precio)]));
}

export async function leerCampanas(ubicacionId: string): Promise<Map<string, CampanaLinea> | null> {
  // Las campañas de ESTA tienda (una campaña puede regir solo en algunas, ADR-0486), por páginas: pasan de las 1.000 filas.
  const { data, error } = await leerCampanasVigentes(createClient(), ubicacionId);
  // Igual que al cargar la pantalla: si la función no existe en esa base (PGRST202) no hay campañas que aplicar.
  if (error) return error.code === "PGRST202" ? new Map() : null;
  return new Map((data ?? []).map((c) => [c.variante_id, { etiquetaId: c.etiqueta_id, nombre: c.etiqueta_nombre, pct: Number(c.descuento_pct) }]));
}

// Las ofertas de grupo (3x2, N por S/, la N.ª al X %) y los montos de hoy (ADR-0655), en cada vuelta como las campañas: activar o retirar
// una no toca `variantes`. Sin releerlas, una caja abierta antes de activar un 3x2 lo omitía y la base rechazaba el cobro
// (`venta_grupo_omitido`) hasta recargar la página. Sin la función (PGRST202) no hay ofertas; si una lectura falla, `null`: se conservan.
export async function leerOfertas(ubicacionId: string): Promise<OfertasReleidas | null> {
  const supabase = createClient();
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
  const { data, error } = await leerPreciosPropiosDeSede(createClient(), ubicacionId);
  if (error) return error.code === "PGRST202" ? new Map() : null;
  return leerPreciosEnSede(data);
}

async function leerVersion(): Promise<number | null> {
  const { data, error } = await createClient().rpc("fn_catalogo_version");
  return error || data === null ? null : Number(data);
}

/** La firma de las campañas de hoy en la tienda (`campanas_firma`). `null` si la base todavía no la tiene o la pregunta falló:
 *  entonces se baja la lista, como antes. */
async function leerFirmaDeCampanas(ubicacionId: string): Promise<string | null> {
  const { data, error } = await createClient().rpc("campanas_firma", { p_ubicacion_id: ubicacionId });
  return error || typeof data !== "string" ? null : data;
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
    const sondear = async () => {
      // Sin mirar `navigator.onLine` (puede decir «sin red» con internet, 2026-10-10): sin red de verdad, falla y ya.
      if (enCurso || document.visibilityState !== "visible") return;
      enCurso = true;
      try {
        if (!(await haySesion()) || cancelado) return;
        const [version, firma] = await Promise.all([leerVersion(), leerFirmaDeCampanas(ubicacionId)]);
        const hayPrecios = generalesRef.current !== null;
        const releerPrecios = !hayPrecios || version === null || version !== versionRef.current;
        const releerCampanas = hayQueReleerCampanas(firmaRef.current, firma, campanasRef.current !== null);
        const [generales, campanas, propios, ofertas] = await Promise.all([
          releerPrecios ? leerPrecios(new Set(conocidosRef.current)) : Promise.resolve(generalesRef.current),
          releerCampanas ? leerCampanas(ubicacionId) : Promise.resolve(null),
          leerPropios(ubicacionId),
          leerOfertas(ubicacionId),
        ]);
        if (releerCampanas) {
          // La firma se recuerda solo si otra, pedida DESPUÉS de la lista, dice lo mismo (`firmaParaRecordar`). Cuesta un texto corto
          // más por cada cambio de campañas, no por vuelta.
          const despues = campanas && firma !== null ? await leerFirmaDeCampanas(ubicacionId) : null;
          if (cancelado) return;
          firmaRef.current = campanas ? firmaParaRecordar(firma, despues) : null;
          if (campanas) campanasRef.current = campanas;
        }
        if (cancelado || !generales) return;
        versionRef.current = version;
        generalesRef.current = generales;
        if (propios) propiosRef.current = propios;
        // Campañas que no cargaron: se conservan las últimas que se bajaron bien (o las del servidor, si aún no hay ninguna).
        const releido: PreciosReleidos = {
          precios: conPreciosDeSede(generales, propiosRef.current),
          campanas: campanasRef.current,
          propios: new Set(propiosRef.current.keys()),
          ofertas: ofertas ?? ultimoRef.current?.ofertas ?? null,
        };
        if (ultimoRef.current && mismosPrecios(ultimoRef.current, releido)) return;
        ultimoRef.current = releido;
        alLeerRef.current(releido);
      } finally {
        enCurso = false;
      }
    };
    void sondear();
    const id = window.setInterval(sondear, cadaMs);
    const alVolver = () => {
      if (document.visibilityState === "visible") void sondear();
    };
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("focus", alVolver);
    window.addEventListener("online", sondear);
    return () => {
      cancelado = true;
      borrarRegistro();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("online", sondear);
    };
  }, [activo, cadaMs, ubicacionId]);
}
