import { describe, expect, it } from "vitest";
import { campoFechaDelPapel, fechaDelPapelParaBase, limitesDelPapel, problemaFechaDelPapel, textoCompradoHoy } from "./fecha-del-papel-reglas";

const HOY = "2026-12-14";

describe("la fecha del papel al anotar una compra", () => {
  it("nace en hoy: sin elegir nada no falta nada ni viaja nada", () => {
    expect(problemaFechaDelPapel(null, HOY)).toBeNull();
    expect(campoFechaDelPapel(null, HOY).hecho).toBe(true);
    expect(fechaDelPapelParaBase(null, HOY)).toEqual({});
    expect(textoCompradoHoy(HOY)).toBe("Compraste hoy, 14/12");
  });

  it("elegir el mismo día de hoy tampoco viaja", () => {
    expect(fechaDelPapelParaBase(HOY, HOY)).toEqual({});
  });

  it("un día de antes viaja tal cual", () => {
    expect(problemaFechaDelPapel("2026-11-28", HOY)).toBeNull();
    expect(fechaDelPapelParaBase("2026-11-28", HOY)).toEqual({ p_fecha: "2026-11-28" });
  });

  it("mañana, hace más de un año o vacía: falta, y nunca se cambia por hoy en silencio", () => {
    expect(problemaFechaDelPapel("2026-12-15", HOY)).toBe("La fecha del papel no puede ser futura.");
    expect(problemaFechaDelPapel("2025-12-13", HOY)).toBe("Esa fecha es de hace más de un año: revisa el año.");
    expect(problemaFechaDelPapel("", HOY)).toBe("Elige el día en que compraste.");
    for (const mala of ["2026-12-15", "2025-12-13", ""]) {
      expect(campoFechaDelPapel(mala, HOY)).toMatchObject({ hecho: false, requerido: true });
      expect(fechaDelPapelParaBase(mala, HOY)).toEqual({ p_fecha: mala });
    }
  });

  it("los límites son los de la base: hoy y hoy menos un año", () => {
    expect(limitesDelPapel(HOY)).toEqual({ min: "2025-12-14", max: "2026-12-14" });
    expect(problemaFechaDelPapel("2025-12-14", HOY)).toBeNull();
    // Como `date '2028-02-29' - interval '1 year'` en Postgres.
    expect(limitesDelPapel("2028-02-29").min).toBe("2027-02-28");
  });
});
