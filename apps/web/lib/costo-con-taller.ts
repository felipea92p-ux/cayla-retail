import "server-only";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getTaller } from "@/lib/produccion";
import { getEficienciaDelTaller } from "@/lib/eficiencia";
import { capturarError } from "@/lib/errores";
import { hoyLima } from "@/lib/fechas-lima";
import { PERIODOS_PARA_LA_TASA, tasaDelTaller, veLaTasaDelTaller, type TasaDelTaller } from "@/lib/costo-con-taller-reglas";

// «Costo con el Taller» (ADR-0732): el cargador de servidor de la tasa del Taller por prenda. Lo usan la página de Órdenes (la ficha de «Nueva orden») y
// la página de una orden (su tarjeta de costo).
//
// CONTRATO
//   PROMETE: la tasa sale de la MISMA lectura y la MISMA cuenta que la pantalla de Eficiencia (`getEficienciaDelTaller`), con el MISMO permiso
//            (`veLaTasaDelTaller`: módulo Producción, parada en el Taller y líder); quien no lo tiene recibe `null` y la base ni se consulta.
//   ASUME:   lo llama un Server Component o una acción de servidor con sesión (`requirePersonaActualV2` está en `cache`: no repite la lectura
//            de la persona que ya hizo la página).
//   NO HACE: no cambia el costo de nada ni guarda nada. Si la lectura falla, avisa a Sentry y devuelve `null`: la pantalla se ve igual que sin
//            la cifra (principio 9), nunca con un 0.

/**
 * La tasa del Taller por prenda, o `null` si esta cuenta no la ve o la lectura falló (ya avisado). Una tasa que no se puede saber (sin planilla, sin
 * períodos cerrados) llega con `porPrenda: null` y su `motivo`, para que la pantalla diga qué falta (`textoSinTasa`).
 * `tallerId`: si quien llama ya lo tiene (la página de una orden), se ahorra la lectura del Taller.
 */
export async function getTasaDelTaller(opciones: { tallerId?: string; cuantos?: number } = {}): Promise<TasaDelTaller | null> {
  const persona = await requirePersonaActualV2();
  if (!veLaTasaDelTaller(persona)) return null;
  try {
    const tallerId = opciones.tallerId ?? (await getTaller())?.id;
    if (!tallerId) return null;
    const { periodos } = await getEficienciaDelTaller(tallerId);
    return tasaDelTaller(periodos, hoyLima(), opciones.cuantos ?? PERIODOS_PARA_LA_TASA);
  } catch (e) {
    capturarError("costo-con-taller", e, { tallerId: opciones.tallerId ?? null });
    return null;
  }
}
