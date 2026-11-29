// Lo que recibió el Lucode FALSO (ADR-0378), para exigir que cada comprobante salió una sola vez: un doble envío es un doble
// documento ante SUNAT, y eso no se deshace.

import { expect } from "@playwright/test";
import { LUCODE_FALSO } from "./entorno";

type Llamada = { metodo: string; ruta: string; cuerpo: { documento?: string; serie?: string; numero?: number } | null };

/** Cuántas veces el ERP mandó a emitir este comprobante (`serie`-`numero`). */
export async function enviosDe(serie: string, numero: number): Promise<number> {
  const respuesta = await fetch(`${LUCODE_FALSO}/__registro`);
  expect(respuesta.ok, "el Lucode falso responde").toBe(true);
  const registro = (await respuesta.json()) as Llamada[];
  return registro.filter(
    (l) => l.metodo === "POST" && l.ruta === "/api/v3/documents" && String(l.cuerpo?.serie).toUpperCase() === serie && Number(l.cuerpo?.numero) === numero,
  ).length;
}
