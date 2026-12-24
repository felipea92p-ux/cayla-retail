"use client";

import { createClient } from "@/lib/supabase/client";

/**
 * ¿Este navegador tiene sesión ahora? La pregunta que hace todo sondeo antes de ir a la base (ADR-0758).
 *
 * EL PROBLEMA. Ningún sondeo miraba la sesión: al cerrarla o vencer, la pestaña seguía preguntando cada 5 o 10 s como anónima y la
 * base respondía «permission denied» (113 errores al día, medido el 2026-12-22). `SesionEntrePestanas` manda la pestaña al login,
 * pero una que está atrás o dormida tarda en enterarse, y las estaciones de impresión sondean también ocultas.
 *
 * Lee la sesión guardada (las cookies de este navegador), sin viaje a la red salvo que el pase esté por vencer; es lo mismo que
 * supabase-js hace antes de cada petición. Si la sesión no se puede leer, dice que sí: el sondeo sigue como antes y la base
 * rechaza sola a quien no la tiene.
 */
export async function haySesion(): Promise<boolean> {
  try {
    const { data } = await createClient().auth.getSession();
    return data.session !== null;
  } catch {
    // relleno-a-proposito: sin poder leer la sesión se sondea como siempre; la base rechaza sola a quien no la tiene
    return true;
  }
}
