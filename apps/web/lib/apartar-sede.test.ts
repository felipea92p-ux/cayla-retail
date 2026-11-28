import { describe, expect, it } from "vitest";
import { claveDelSi, preguntaDeSede, siSigueValiendo } from "./apartar-sede";

const TRU = { id: "u-tru", nombre: "Tienda TRU" };
const AQP = { id: "u-aqp", nombre: "Tienda AQP" };

describe("preguntaDeSede (el aviso de sede de Apartar, ADR-0720 act. 2026-11-28)", () => {
  it("no pregunta a quien no tiene tienda propia (el Admin, una terminal)", () => {
    expect(preguntaDeSede(TRU, null)).toBeNull();
  });

  it("no pregunta a quien está en su tienda", () => {
    expect(preguntaDeSede(TRU, { id: "u-tru", nombre: "Tienda TRU" })).toBeNull();
  });

  it("pregunta por la tienda elegida y ofrece volver a la suya (el caso de APT-TRU-0007)", () => {
    expect(preguntaDeSede(TRU, AQP)).toEqual({
      titulo: "¿Estás en Tienda TRU?",
      detalle: "Trabajas en Tienda AQP.",
      si: "Sí, estoy en Tienda TRU",
      cambiar: "Cambiar a Tienda AQP",
    });
  });

  it("decide por el id, no por el nombre: dos tiendas con el mismo nombre siguen siendo dos", () => {
    expect(preguntaDeSede({ id: "u-1", nombre: "Tienda" }, { id: "u-2", nombre: "Tienda" })).not.toBeNull();
  });

  it("ningún texto separa datos con «·» (ADR-0716)", () => {
    const p = preguntaDeSede(AQP, TRU)!;
    for (const texto of Object.values(p)) expect(texto).not.toContain("·");
  });
});

describe("el «Sí» se recuerda un día, por persona y tienda", () => {
  it("la clave junta persona y tienda elegida", () => {
    expect(claveDelSi("p-1", "u-tru")).toBe("cayla-apartar-sede:p-1:u-tru");
    expect(claveDelSi("p-1", "u-tru")).not.toBe(claveDelSi("p-2", "u-tru"));
    expect(claveDelSi("p-1", "u-tru")).not.toBe(claveDelSi("p-1", "u-aqp"));
  });

  it("sin persona no hay dónde recordarlo", () => {
    expect(claveDelSi(null, "u-tru")).toBeNull();
  });

  it("vale el mismo día, y al otro se vuelve a preguntar", () => {
    expect(siSigueValiendo("2026-11-28", "2026-11-28")).toBe(true);
    expect(siSigueValiendo("2026-11-27", "2026-11-28")).toBe(false);
    expect(siSigueValiendo(null, "2026-11-28")).toBe(false);
  });
});
