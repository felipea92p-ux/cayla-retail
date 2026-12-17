import { describe, expect, it } from "vitest";
import { PAUSA_ENTRE_PREGUNTAS_MS, TOPE_DE_ESPERA_MS, esperarASunat, sunatYaContesto } from "./guia-espera-sunat";

/** Un reloj de mentira: dormir adelanta el tiempo, nada espera de verdad. */
function reloj() {
  let t = 0;
  return { ahora: () => t, dormir: async (ms: number) => void (t += ms) };
}

describe("esperar a SUNAT después de emitir una guía", () => {
  it("solo aceptada o rechazada son una respuesta de SUNAT", () => {
    expect(sunatYaContesto("aceptado")).toBe(true);
    expect(sunatYaContesto("rechazado")).toBe(true);
    expect(sunatYaContesto("enviado")).toBe(false);
    expect(sunatYaContesto("pendiente")).toBe(false);
    expect(sunatYaContesto(undefined)).toBe(false);
  });

  it("sigue preguntando mientras está en trámite y devuelve la aceptación", async () => {
    const respuestas = [{ estado: "enviado" }, { estado: "enviado" }, { estado: "aceptado", pdfUrl: "x" }];
    let preguntas = 0;
    const r = await esperarASunat(async () => respuestas[preguntas++] ?? null, reloj());
    expect(r).toEqual({ estado: "aceptado", pdfUrl: "x" });
    expect(preguntas).toBe(3);
  });

  it("devuelve el rechazo apenas llega", async () => {
    let preguntas = 0;
    const r = await esperarASunat(async () => (++preguntas, { estado: "rechazado" }), reloj());
    expect(r?.estado).toBe("rechazado");
    expect(preguntas).toBe(1);
  });

  it("no poder preguntar no es una respuesta: reintenta", async () => {
    let preguntas = 0;
    const r = await esperarASunat(async () => (++preguntas < 3 ? null : { estado: "aceptado" }), reloj());
    expect(r?.estado).toBe("aceptado");
    expect(preguntas).toBe(3);
  });

  it("al llegar el tope devuelve null, sin inventar una respuesta ni pasarse del tiempo", async () => {
    const r = reloj();
    let preguntas = 0;
    const fin = await esperarASunat(async () => (++preguntas, { estado: "enviado" }), r);
    expect(fin).toBeNull();
    expect(preguntas).toBe(Math.floor(TOPE_DE_ESPERA_MS / PAUSA_ENTRE_PREGUNTAS_MS));
    expect(r.ahora()).toBeLessThanOrEqual(TOPE_DE_ESPERA_MS);
  });

  it("espera antes de la primera pregunta: Lucode acaba de decir «en trámite»", async () => {
    const r = reloj();
    await esperarASunat(async () => ({ estado: "aceptado" }), r);
    expect(r.ahora()).toBe(PAUSA_ENTRE_PREGUNTAS_MS);
  });
});
