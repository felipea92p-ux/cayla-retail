import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CADA_MS_DEMORADA,
  MS_RECIEN_ENVIADA,
  MS_SE_DEJA,
  dejarDeEsperarGuia,
  esperarRespuestaDeGuia,
  guiasEsperando,
  guiasVigentes,
  sunatYaContesto,
  tocaPreguntarPorGuia,
} from "./guias-esperando-sunat";

const g = { guiaId: "a", numero: "T002-2", desde: 1_000 };

describe("cuándo se pregunta a SUNAT por una guía enviada", () => {
  it("solo aceptada o rechazada son una respuesta", () => {
    expect(["aceptado", "rechazado"].every(sunatYaContesto)).toBe(true);
    expect(["enviado", "pendiente", "anulado", null, undefined].some(sunatYaContesto)).toBe(false);
  });

  it("recién enviada, en cada vuelta; demorada, cada 5 minutos", () => {
    expect(tocaPreguntarPorGuia(g, 2_000, 3_000)).toBe(true);
    const tarde = g.desde + MS_RECIEN_ENVIADA + 1;
    expect(tocaPreguntarPorGuia(g, null, tarde)).toBe(true);
    expect(tocaPreguntarPorGuia(g, tarde, tarde + CADA_MS_DEMORADA - 1)).toBe(false);
    expect(tocaPreguntarPorGuia(g, tarde, tarde + CADA_MS_DEMORADA)).toBe(true);
  });

  it("a los dos días se deja, y lo roto se ignora", () => {
    expect(guiasVigentes([g], g.desde + MS_SE_DEJA - 1)).toEqual([g]);
    expect(guiasVigentes([g], g.desde + MS_SE_DEJA)).toEqual([]);
    expect(guiasVigentes([null, 3, { guiaId: "x" }, g], 2_000)).toEqual([g]);
    expect(guiasVigentes("roto", 2_000)).toEqual([]);
  });
});

/** Un almacenamiento de mentira; con `lleno`, guardar lanza como un navegador que no deja. */
function almacen(lleno: boolean) {
  const datos = new Map<string, string>();
  return {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (lleno) throw new Error("QuotaExceededError");
      datos.set(k, v);
    },
    removeItem: (k: string) => void datos.delete(k),
  };
}

describe.each([
  ["el aparato la guarda", false],
  ["el navegador no deja guardar", true],
])("la lista de guías en espera: %s", (_, lleno) => {
  beforeEach(() => vi.stubGlobal("window", { localStorage: almacen(lleno) }));
  afterEach(() => {
    for (const x of guiasEsperando()) dejarDeEsperarGuia(x.guiaId);
    vi.unstubAllGlobals();
  });

  it("la misma guía no se repite: manda la última vez que salió", () => {
    esperarRespuestaDeGuia({ guiaId: "a", numero: "T002-2" });
    esperarRespuestaDeGuia({ guiaId: "b", numero: "T002-3" });
    esperarRespuestaDeGuia({ guiaId: "a", numero: "T002-4" });
    expect(guiasEsperando().map((x) => x.numero)).toEqual(["T002-3", "T002-4"]);
  });

  it("quien la quita la avisa; el segundo no", () => {
    esperarRespuestaDeGuia({ guiaId: "a", numero: "T002-2" });
    expect(dejarDeEsperarGuia("a")).toBe(true);
    expect(dejarDeEsperarGuia("a")).toBe(false);
    expect(guiasEsperando()).toEqual([]);
  });
});
