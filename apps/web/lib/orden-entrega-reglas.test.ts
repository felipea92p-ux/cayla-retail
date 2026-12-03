import { describe, expect, it } from "vitest";
import { DIAS_SIN_HISTORIA, ORDENES_PARA_MEDIR, diasQueTardaElTaller, fechaDeEntregaPropuesta, pieDeLaEntrega, type OrdenParaMedirEntrega } from "./orden-entrega-reglas";

const guardada = (abierta: string, guardadaEl: string, extra: Partial<OrdenParaMedirEntrega> = {}): OrdenParaMedirEntrega => ({
  estado: "terminada",
  esMuestra: false,
  ingresoAlStock: "movimiento",
  // 10:00 de Lima = 15:00 UTC: el día que cuenta es el de Lima.
  creadoEn: `${abierta}T15:00:00Z`,
  inventariadoEn: `${guardadaEl}T15:00:00Z`,
  ...extra,
});

describe("diasQueTardaElTaller (ADR-0730, decisiones 5 y 6)", () => {
  it("las tres órdenes guardadas de producción tardaron 9 días: se proponen 9", () => {
    const t = diasQueTardaElTaller([guardada("2026-10-27", "2026-11-05"), guardada("2026-10-27", "2026-11-05"), guardada("2026-10-27", "2026-11-05")]);
    expect(t).toEqual({ dias: 9, ordenes: 3 });
  });

  it("usa la mediana: una orden olvidada no arrastra la propuesta", () => {
    const t = diasQueTardaElTaller([guardada("2026-11-01", "2026-11-09"), guardada("2026-11-02", "2026-11-11"), guardada("2026-11-03", "2026-12-03")]);
    expect(t.dias).toBe(9);
  });

  it("con un número par, el par del medio se redondea hacia arriba", () => {
    expect(diasQueTardaElTaller([guardada("2026-11-01", "2026-11-09"), guardada("2026-11-01", "2026-11-10")]).dias).toBe(9);
  });

  it("no mide muestras, órdenes «de antes» (ya estaban en una sede), abiertas, anuladas ni las abiertas y guardadas el mismo día", () => {
    const t = diasQueTardaElTaller([
      guardada("2026-11-01", "2026-11-30", { esMuestra: true }),
      guardada("2026-11-01", "2026-11-30", { ingresoAlStock: "ya_estaba" }),
      guardada("2026-11-01", "2026-11-30", { estado: "en_proceso" }),
      guardada("2026-11-01", "2026-11-30", { estado: "anulada" }),
      guardada("2026-11-20", "2026-11-20"),
      { ...guardada("2026-11-01", "2026-11-30"), inventariadoEn: null },
    ]);
    expect(t).toEqual({ dias: DIAS_SIN_HISTORIA, ordenes: 0 });
  });

  it("mira solo las últimas guardadas: lo que tarda hoy", () => {
    const viejas = Array.from({ length: ORDENES_PARA_MEDIR }, () => guardada("2026-01-01", "2026-01-31"));
    const nuevas = Array.from({ length: ORDENES_PARA_MEDIR }, () => guardada("2026-11-01", "2026-11-08"));
    expect(diasQueTardaElTaller([...viejas, ...nuevas])).toEqual({ dias: 7, ordenes: ORDENES_PARA_MEDIR });
  });

  it("el día es el de Lima, no el de UTC", () => {
    // Abierta el 4 a las 22:00 de Lima (5 a las 03:00 UTC) y guardada el 13 a las 09:00 de Lima.
    const t = diasQueTardaElTaller([{ ...guardada("2026-11-04", "2026-11-13"), creadoEn: "2026-11-05T03:00:00Z" }]);
    expect(t.dias).toBe(9);
  });
});

describe("fechaDeEntregaPropuesta y su pie", () => {
  it("hoy más lo que tarda el Taller", () => {
    expect(fechaDeEntregaPropuesta("2026-12-03", { dias: 9, ordenes: 3 })).toBe("2026-12-12");
    expect(fechaDeEntregaPropuesta("2026-12-28", { dias: 9, ordenes: 3 })).toBe("2027-01-06");
  });

  it("dice de dónde sale, o lo que suele tardar si la persona la cambió", () => {
    expect(pieDeLaEntrega({ dias: 9, ordenes: 3 }, false)).toBe("Lo que tarda el Taller: 9 días");
    expect(pieDeLaEntrega({ dias: DIAS_SIN_HISTORIA, ordenes: 0 }, false)).toBe("Estimado: 10 días, sin órdenes guardadas aún");
    expect(pieDeLaEntrega({ dias: 9, ordenes: 3 }, true)).toBe("El Taller suele tardar 9 días");
    expect(pieDeLaEntrega({ dias: 1, ordenes: 1 }, false)).toBe("Lo que tarda el Taller: 1 día");
  });
});
