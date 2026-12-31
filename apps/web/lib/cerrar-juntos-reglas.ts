import { soloFaltaCerrar, type FilaDeEnvio } from "./envios-de-la-sede-reglas";
import { listaDicha } from "./lista-dicha";
import {
  contadasDe,
  decisionInicial,
  deQuienLlego,
  diferenciaDe,
  faltaParaCerrar,
  lineasParaCerrar,
  lineasParaContar,
  type ConteosDelEnvio,
  type LineaParaCerrar,
} from "./recepcion-conteo-reglas";
import type { DetalleEnvio } from "./recepcion-envio-reglas";

// «Cerrar los 13» (ADR-0781): cerrar de una vez los envíos que no tienen nada que decidir. Es el MISMO cierre de siempre (`cerrar_conteo_envio`), uno por
// envío y con lo recién leído; aquí solo se decide cuáles entran y con qué se llama. Lo que pida una decisión se abre aparte. Lógica pura.

/** ¿Se cierra sin preguntar nada? Todo está en el stock, llegó lo que decía su guía y la base sabe de quién es cada marca. */
export const seCierraJunto = (f: FilaDeEnvio): boolean => soloFaltaCerrar(f) && !f.creadoPorMi && f.envio !== null && f.version !== null && f.calza && f.sinProveedor.length === 0;

/** Por qué uno completo se cierra aparte. */
export const porQueAparte = (f: FilaDeEnvio): string => (f.sinProveedor.length > 0 ? `Falta el proveedor de ${listaDicha(f.sinProveedor)}` : "Hay que decir qué pasó con la guía");

/** Al lado del botón de la portada: cuántos no entran en ese toque. `null` si entran todos. */
export function textoAparte(completos: readonly FilaDeEnvio[]): string | null {
  const aparte = completos.filter((f) => !seCierraJunto(f));
  if (aparte.length === 0) return null;
  const c = aparte.length.toLocaleString("es-PE");
  if (aparte.every((f) => f.sinProveedor.length > 0)) return `A ${c} ${aparte.length === 1 ? "le" : "les"} falta el proveedor`;
  return `${c} se ${aparte.length === 1 ? "cierra" : "cierran"} aparte`;
}

/** Lo que cambió entre que se vio la lista y se fue a cerrar. */
export const TEXTO_YA_NO_CALZA = "Alguien lo cambió recién: ábrelo para ver qué falta.";
/** El cierre salió y no volvió respuesta: pudo guardarse. Se repite igual, con su misma marca. */
export const TEXTO_SIN_RESPUESTA = "No hubo respuesta y no sabemos si se cerró. Vuelve a tocar «Cerrar»: no se cierra dos veces.";

/**
 * Lo escrito en la hoja de cierre de ESE envío y todavía sin guardar (vive en el aparato, `recepcion-cierre-borrador.ts`). «Cerrar juntos»
 * cierra sin nota ni guía: con una escrita, ese envío se cierra desde su hoja, donde sí viaja (auditoría 2026-12-30: se perdía sin aviso).
 */
export function porLoEscritoAlCerrar(borrador: { nota: string; guia: string | null } | null): string | null {
  const nota = (borrador?.nota ?? "").trim() !== "";
  const guia = (borrador?.guia ?? null) !== null;
  if (!nota && !guia) return null;
  return `Tiene ${nota && guia ? "una nota y una guía escritas" : nota ? "una nota escrita" : "una guía escrita"}: ábrelo para cerrarlo con ${nota && guia ? "ellas" : "ella"}.`;
}

export type CierreListo = {
  /** Los proveedores que la base propone y se guardan antes de cerrar (ADR-0752), marca por marca. */
  proveedores: { marcaId: string | null; proveedorId: string }[];
  lineas: LineaParaCerrar[];
};

/**
 * Con qué se cierra un envío recién leído. `null` si ya no se puede cerrar sin decidir algo: alguien contó una prenda más, lo cerró o le falta un proveedor.
 * `detalle` solo hace falta en uno de Compras (trae lo que decía la guía); uno sin aviso no tiene líneas.
 */
export function armarCierre(conteos: ConteosDelEnvio, detalle: Pick<DetalleEnvio, "lineas"> | null): CierreListo | null {
  const sinAviso = conteos.origen === "sin_aviso";
  if (conteos.estado !== "abierto" || (!sinAviso && detalle === null)) return null;
  const lineas = lineasParaContar({ lineas: detalle?.lineas ?? [] }, conteos);
  const contado = lineas.reduce((a, l) => a + contadasDe(l), 0);
  // Una prenda contada que no está en el stock quedaría como pendiente: eso se decide mirando el envío.
  const algoAfuera = lineas.some((l) => contadasDe(l) !== (l.conteo?.enStock ?? 0) || (diferenciaDe(l) ?? 0) !== 0);
  if (contado === 0 || algoAfuera) return null;
  const decisiones = Object.fromEntries(lineas.map((l) => [l.clave, decisionInicial(l, sinAviso)]));
  if (faltaParaCerrar({ lineas, decisiones, sinAviso, responsable: true }).length > 0) return null;
  const deQuien = sinAviso ? deQuienLlego(lineas, {}, conteos.sugeridos) : [];
  if (deQuien.some((q) => q.marca !== null && q.proveedor === null)) return null;
  return {
    proveedores: deQuien.flatMap((q) => (q.sugerido && q.proveedor ? [{ marcaId: q.marca?.id ?? null, proveedorId: q.proveedor.id }] : [])),
    lineas: lineasParaCerrar(lineas, decisiones, sinAviso),
  };
}
