// La guía de foco de «Nuevo traslado» (`MoverMercaderiaFormV2.tsx`; CLAUDE.md «Guía de foco», ADR-0284). Sin React ni red.
//
// CONTRATO
//   PROMETE: dado lo que la persona ya llenó, la lista de campos con su «hecho» y su frase para que `useGuiaCampos` diga qué está hecho,
//            qué sigue y qué falta antes de «Enviar». Las frases son las MISMAS que el formulario decía al enviar.
//   ASUME:   nada de negocio nuevo: cada «falta» es exactamente lo que el envío ya rechazaba antes de tener la guía (destino, llegada desde
//            hoy, prenda y cantidad en cada línea, Responsable). `lib/traslado-nuevo-guia.test.ts` lo recorre contra esas reglas escritas
//            aparte, así que si una cambia sola la prueba avisa. Desde el Taller, además, el precio del modelo: la base frena la caja entera
//            si una prenda que el Taller cosió no lo tiene (ADR-0733, actividad 2), y la línea lo dice con la misma frase de su aviso.
//   NO HACE: no topa la cantidad al stock (eso lo hace el formulario al salir de la caja: `cantidadAlSalirDeLaLinea`), no pinta ni guarda.
//            La nota es opcional: no entra a la guía.

import type { CampoDeGuia } from "./guia-campos";
import { enteroEscrito } from "./cantidad-escrita-reglas";
import { problemaDeCantidadDeLinea } from "./traslado-lineas-reglas";
import { faltaPrecioDelTaller, textoSinPrecioDelTaller, type PreciosParaEnviar } from "./precio-taller-reglas";

/** Una línea del formulario. `clave` no cambia aunque se quiten las de arriba: el error y la luz siguen a SU línea. */
export type LineaGuia = { clave: number; varianteId: string; cantidad: string };

export type EleccionTraslado = {
  destinoId: string;
  /** El valor del `<input type="datetime-local">`: «AAAA-MM-DDTHH:MM», o vacío. */
  eta: string;
  /** Hoy en Lima, «AAAA-MM-DD». */
  hoy: string;
  lineas: readonly LineaGuia[];
  responsableListo: boolean;
  /** Por qué el combo aún no firma (lo dice `useResponsable`), o null. */
  responsableMotivo: string | null;
  /** Desde el Taller: qué modelos tienen precio del Taller. `null` o ausente (otra sede, o no se pudo leer): la guía no pide precio. */
  preciosTaller?: PreciosParaEnviar | null;
};

/** El id de la guía de una línea: por su clave, no por su lugar. */
export const idCampoLinea = (clave: number) => `linea-${clave}`;

/** Por qué la llegada no sirve, o null. Vacía o antes de hoy: lo mismo que el envío rechazaba. */
export function problemaDeLlegada(eta: string, hoy: string): string | null {
  if (!eta) return "Indica cuándo esperas que llegue.";
  if (eta.slice(0, 10) < hoy) return "La llegada no puede ser antes de hoy.";
  return null;
}

/**
 * Por qué una línea no se puede enviar, o null: sin prenda, sin una cantidad entera mayor que 0 o, desde el Taller, de un modelo que el Taller
 * cosió y todavía no tiene precio (la base frena esa caja entera: ADR-0733). En ese orden: primero se elige y se cuenta, después el precio.
 */
export function problemaDeLinea(l: Pick<LineaGuia, "varianteId" | "cantidad">, preciosTaller: PreciosParaEnviar | null = null): string | null {
  if (!l.varianteId) return "Elige la prenda, o quita esta línea.";
  if (!((enteroEscrito(l.cantidad) ?? 0) > 0)) return problemaDeCantidadDeLinea(l.cantidad) ?? "Escribe cuántas envías.";
  if (preciosTaller && faltaPrecioDelTaller(preciosTaller, l.varianteId)) return textoSinPrecioDelTaller(preciosTaller.puedeFijar);
  return null;
}

/** Los campos, en el orden de la pantalla: hacia, cuándo llega, cada prenda y quién envía. Todos requeridos (la nota no entra). */
export function camposDelTraslado(e: EleccionTraslado): CampoDeGuia[] {
  const llegada = problemaDeLlegada(e.eta, e.hoy);
  return [
    { id: "destino", nombre: "Hacia", requerido: true, hecho: e.destinoId !== "", pendiente: "Elige a qué sede va el traslado." },
    { id: "eta", nombre: "Llega aproximadamente", requerido: true, hecho: llegada === null, pendiente: llegada ?? "" },
    ...e.lineas.map((l, i) => {
      const problema = problemaDeLinea(l, e.preciosTaller ?? null);
      return { id: idCampoLinea(l.clave), nombre: `Prenda ${i + 1}`, requerido: true, hecho: problema === null, pendiente: problema ?? "" };
    }),
    { id: "responsable", nombre: "Responsable", requerido: true, hecho: e.responsableListo, pendiente: e.responsableMotivo ?? "Elige quién envía." },
  ];
}
