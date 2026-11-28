import { formatoCelular, soloDigitos } from "./separaciones-reglas";

/**
 * El paso del cliente en Apartar, «buscar primero» (ADR-0720, la Mínima; Felipe 2026-11-27: «Sí, dibújalo»). Fue el paso más pesado en las
 * tres rondas a ciegas («me sobra todo ese bloque»): primero se ve solo el buscador; con ficha, el cliente queda en una línea; sin ficha, recién
 * se abren los campos. No cambian los datos que se piden ni qué es obligatorio: cambia el orden en que se muestran.
 */
export type FormaDelCliente = "buscar" | "escribir" | "ficha";

export function formaDelCliente(e: {
  /** La ficha que se encontró (el apartado queda en su historial). */
  clientaId: string | null;
  /** Los datos del cliente ya pasan la validación del apartado. */
  clienteOk: boolean;
  /** Tocó «Editar» en la línea del cliente. */
  editando: boolean;
  /** Tocó «Escribe sus datos». */
  escribirDatos: boolean;
  /** Se buscó y no tiene ficha (el padrón dio el nombre, o nada). */
  sinFicha: null | "padron" | "nada";
  nombres: string;
  apellidos: string;
}): FormaDelCliente {
  if (e.clientaId && e.clienteOk && !e.editando) return "ficha";
  // Con ficha incompleta, o al editarla, o sin ficha: los campos, con lo que ya se sabe.
  if (e.clientaId || e.escribirDatos || e.sinFicha !== null || e.editando) return "escribir";
  // Lo que se armó antes (al volver de otra sede o recargar) no se esconde detrás del buscador.
  if (e.nombres.trim() || e.apellidos.trim()) return "escribir";
  return "buscar";
}

/**
 * Cuánto esperar, después de la última tecla, para buscar solo (busca mientras se escribe, como todo buscador del ERP: ADR-0358). Con la ficha
 * de clientes, 8 dígitos son un DNI y 9 un celular: un número de 8 que empieza en 9 puede ser un celular a medio escribir, así que espera más.
 * `null`: todavía no hay qué buscar.
 */
export function esperaDeBusqueda(texto: string, conClienta: boolean): number | null {
  const d = soloDigitos(texto);
  if (d.length === 9 && conClienta) return 300;
  if (d.length !== 8) return null;
  return conClienta && d.startsWith("9") ? 900 : 450;
}

/** Lo que dice el pie mientras falta algo: el paso que sigue y cuántos más («Sigue: el cliente y 3 más.»). */
export function sigueEnElPie(pendientes: readonly string[]): string | null {
  if (pendientes.length === 0) return null;
  return `Sigue: ${pendientes[0]}${pendientes.length > 1 ? ` y ${pendientes.length - 1} más` : ""}.`;
}

/** La segunda línea del cliente ya elegido: su celular (o su DNI) y, si la pidió, que va con factura. Sin «·» (ADR-0716). */
export function detalleDelCliente(c: { celular: string; dni: string; comprobante: "boleta" | "factura" }): string | null {
  const celular = soloDigitos(c.celular);
  const dni = soloDigitos(c.dni);
  const dato = celular ? `Celular ${formatoCelular(celular)}` : dni ? `DNI ${dni}` : null;
  if (c.comprobante !== "factura") return dato;
  return dato ? `${dato}, con factura` : "Con factura";
}
