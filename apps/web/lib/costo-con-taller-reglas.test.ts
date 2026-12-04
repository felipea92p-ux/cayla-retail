import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ayudaSinTasa, costoConElTaller, filaConElTaller, PERIODOS_PARA_LA_TASA, tasaDelTaller, textoSinTasa, veLaTasaDelTaller, type MotivoSinTasa, type TasaDelTaller } from "./costo-con-taller-reglas";
import { eficienciaDePeriodo, ventanasDePeriodos, type GastoTaller, type OrdenParaEficiencia, type PlanillaPeriodo } from "./eficiencia-reglas";

// Ejemplo inventado (no son cifras de CAYLA): un Taller con planilla de 29 a 28 y tres órdenes cerradas por período.
const planilla = (ini: string, fin: string, costo: number): PlanillaPeriodo => ({ periodoId: `p-${ini}`, ini, fin, personas: 5, pagado: costo, provisiones: 0, costoTotal: costo });
const orden = (id: string, cerradaEn: string, buenas: number): OrdenParaEficiencia => ({
  id,
  referencia: `Blusa ${id}`,
  estado: "terminada",
  esMuestra: false,
  cerradaEn,
  fechaEntrega: cerradaEn,
  cantidadPlan: buenas,
  cantidadBuenas: buenas,
  costoTela: 500,
  costoAvios: 50,
  costoMaquila: 0,
});

const PLANILLAS = [
  planilla("2026-11-29", "2026-12-28", 9000), // en curso el 2026-12-03: no entra
  planilla("2026-10-29", "2026-11-28", 6000),
  planilla("2026-09-29", "2026-10-28", 5000),
  planilla("2026-08-29", "2026-09-28", 4000),
  planilla("2026-07-29", "2026-08-28", 1000), // la cuarta cerrada: fuera con N = 3
];
const ORDENES = [orden("a", "2026-12-01", 999), orden("b", "2026-11-10", 300), orden("c", "2026-10-10", 200), orden("d", "2026-09-10", 100), orden("e", "2026-08-10", 50)];
const GASTOS: GastoTaller[] = [
  { categoria: "alquiler", total: 600, fecha: "2026-11-05" },
  { categoria: "alquiler", total: 500, fecha: "2026-10-05" },
  { categoria: "alquiler", total: 400, fecha: "2026-09-05" },
];
const HOY = "2026-12-03";
const periodosDe = (planillas: PlanillaPeriodo[], ordenes = ORDENES, gastos = GASTOS) => ventanasDePeriodos(planillas, HOY).map((v) => eficienciaDePeriodo(v, ordenes, gastos));

describe("tasaDelTaller", () => {
  it("junta los últimos 3 períodos CERRADOS, ponderando por prendas buenas: (planilla + gastos) ÷ buenas", () => {
    const t = tasaDelTaller(periodosDe(PLANILLAS), HOY);
    // (6000 + 600) + (5000 + 500) + (4000 + 400) = 16 500 entre 300 + 200 + 100 = 600 prendas.
    expect(t).toEqual({ porPrenda: 27.5, periodosUsados: 3, prendasBuenas: 600, costoDelTaller: 16500, periodos: ["29 oct – 28 nov", "29 sep – 28 oct", "29 ago – 28 sep"], motivo: null });
  });

  it("es el promedio de la conversión de Eficiencia ponderado por buenas (no el promedio simple)", () => {
    const periodos = periodosDe(PLANILLAS);
    const usados = periodos.filter((p) => p.ventana.fin < HOY).slice(0, 3);
    const ponderado = usados.reduce((s, p) => s + (p.conversionPorPrenda ?? 0) * p.prendasBuenas, 0) / usados.reduce((s, p) => s + p.prendasBuenas, 0);
    const simple = usados.reduce((s, p) => s + (p.conversionPorPrenda ?? 0), 0) / usados.length;
    expect(tasaDelTaller(periodos, HOY).porPrenda).toBeCloseTo(ponderado, 2);
    expect(simple).not.toBeCloseTo(27.5, 1);
  });

  it("el período en curso no entra, aunque traiga planilla y prendas", () => {
    const t = tasaDelTaller(periodosDe(PLANILLAS), HOY);
    expect(t.periodos).not.toContain("29 nov – 28 dic");
    // El mismo cálculo un mes después sí lo toma (ya cerró).
    expect(tasaDelTaller(periodosDe(PLANILLAS), "2027-01-05").periodos[0]).toBe("29 nov – 28 dic");
  });

  it("con otro N usa esa cantidad, y si hay menos períodos cerrados usa los que hay y lo dice", () => {
    expect(tasaDelTaller(periodosDe(PLANILLAS), HOY, 1)).toMatchObject({ porPrenda: 22, periodosUsados: 1, prendasBuenas: 300 });
    expect(tasaDelTaller(periodosDe(PLANILLAS), HOY, 4)).toMatchObject({ periodosUsados: 4, prendasBuenas: 650 });
    expect(tasaDelTaller(periodosDe(PLANILLAS.slice(0, 2)), HOY)).toMatchObject({ porPrenda: 22, periodosUsados: 1 });
    // Un N absurdo vuelve al de fábrica.
    expect(tasaDelTaller(periodosDe(PLANILLAS), HOY, 0).periodosUsados).toBe(PERIODOS_PARA_LA_TASA);
    expect(tasaDelTaller(periodosDe(PLANILLAS), HOY, Number.NaN).periodosUsados).toBe(PERIODOS_PARA_LA_TASA);
  });

  it("sin planilla visible NO hay tasa: null con su motivo, nunca un 0", () => {
    const t = tasaDelTaller(periodosDe([]), HOY);
    expect(t.porPrenda).toBeNull();
    expect(t.motivo).toBe("falta_planilla");
  });

  it("si a UNO de los períodos le falta la planilla, tampoco (saldría baja y parecería buena noticia)", () => {
    const periodos = periodosDe(PLANILLAS);
    const conHueco = periodos.map((p, i) => (i === 2 ? { ...p, planilla: null, conversionPorPrenda: null } : p));
    expect(tasaDelTaller(conHueco, HOY)).toMatchObject({ porPrenda: null, motivo: "falta_planilla" });
  });

  it("un período cerrado sin prendas buenas pesa 0; si ninguno tiene, no hay entre qué repartir", () => {
    const sinB = ORDENES.filter((o) => o.id !== "c");
    expect(tasaDelTaller(periodosDe(PLANILLAS, sinB), HOY)).toMatchObject({ periodosUsados: 2, prendasBuenas: 400 });
    expect(tasaDelTaller(periodosDe(PLANILLAS, [orden("a", "2026-12-01", 10)]), HOY)).toMatchObject({ porPrenda: null, motivo: "sin_prendas_buenas" });
  });

  it("sin ningún período cerrado (o sin períodos) no hay tasa", () => {
    expect(tasaDelTaller([], HOY)).toMatchObject({ porPrenda: null, motivo: "sin_periodos_cerrados" });
    expect(tasaDelTaller(periodosDe(PLANILLAS.slice(0, 1)), HOY)).toMatchObject({ porPrenda: null, motivo: "sin_periodos_cerrados" });
  });

  it("siempre: hay tasa si y solo si no hay motivo, y nunca es 0 ni negativa", () => {
    for (let n = 1; n <= 6; n++)
      for (const planillas of [PLANILLAS, PLANILLAS.slice(1), PLANILLAS.slice(0, 2), []])
        for (const hoy of ["2026-09-01", HOY, "2027-02-01"]) {
          const t = tasaDelTaller(periodosDe(planillas), hoy, n);
          expect(t.porPrenda === null).toBe(t.motivo !== null);
          if (t.porPrenda !== null) {
            expect(t.porPrenda).toBeGreaterThan(0);
            expect(t.periodosUsados).toBeLessThanOrEqual(n);
            expect(t.periodos).toHaveLength(t.periodosUsados);
          }
        }
  });
});

const TASA: TasaDelTaller = { porPrenda: 27.5, periodosUsados: 3, prendasBuenas: 600, costoDelTaller: 16500, periodos: [], motivo: null };

describe("costoConElTaller", () => {
  it("suma la tasa al costo de hacerla, sin cambiar el costo, y lo escribe como el resto del ERP", () => {
    const c = costoConElTaller(38.4, TASA);
    expect(c).toMatchObject({ costo: 65.9, delTaller: 27.5, texto: "S/ 65.90 con el Taller" });
    expect(c?.ayuda).toContain("los últimos 3 períodos cerrados");
    expect(c?.ayuda).toContain("600 prendas buenas");
    expect(c?.ayuda).not.toContain("·");
  });

  it("suma en céntimos: 0.1 + 0.2 no deja 0.30000000000000004", () => {
    expect(costoConElTaller(0.1, { ...TASA, porPrenda: 0.2 })?.costo).toBe(0.3);
  });

  it("con un solo período lo dice en singular", () => {
    expect(costoConElTaller(10, { ...TASA, periodosUsados: 1 })?.ayuda).toContain("el último período cerrado");
  });

  it("sin tasa o sin costo no hay cifra (no se escribe una a medias)", () => {
    expect(costoConElTaller(38.4, null)).toBeNull();
    expect(costoConElTaller(38.4, { ...TASA, porPrenda: null, motivo: "falta_planilla" })).toBeNull();
    for (const costo of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(costoConElTaller(costo, TASA)).toBeNull();
  });

  it("cada motivo tiene su texto, que dice qué falta y nunca es una cifra", () => {
    const motivos: MotivoSinTasa[] = ["falta_planilla", "sin_periodos_cerrados", "sin_prendas_buenas"];
    for (const m of motivos) {
      expect(textoSinTasa(m).length).toBeGreaterThan(5);
      expect(textoSinTasa(m)).not.toMatch(/S\/|\d/);
      // Su «?» dice qué es la fila y qué falta, sin cifras ni «·» (/formidable 2026-12-04).
      expect(ayudaSinTasa(m)).toMatch(/^Con el Taller suma/);
      expect(ayudaSinTasa(m)).not.toMatch(/S\/|·/);
    }
  });
});

describe("filaConElTaller: la fila de la orden y de la ficha", () => {
  const tasa = tasaDelTaller(periodosDe(PLANILLAS), HOY); // 27.50 por prenda, del ejemplo inventado de arriba

  it("suma la tasa al estimado y al real, cada uno por su lado, con la misma ayuda", () => {
    const f = filaConElTaller({ estimado: 29, real: 22.83 }, tasa);
    expect(f).toMatchObject({ forma: "cifras", estimado: 56.5, real: 50.33 });
    expect(f && f.forma === "cifras" ? f.ayuda : "").toContain("El costo de la prenda no cambia");
  });

  it("sin real todavía (orden abierta), solo el estimado; sin estimado, solo el real", () => {
    expect(filaConElTaller({ estimado: 29, real: null }, tasa)).toMatchObject({ forma: "cifras", estimado: 56.5, real: null });
    expect(filaConElTaller({ estimado: null, real: 20 }, tasa)).toMatchObject({ forma: "cifras", estimado: null, real: 47.5 });
  });

  it("sin ningún costo por prenda no hay fila: no se escribe la tasa sola como si fuera el costo", () => {
    expect(filaConElTaller({ estimado: null, real: null }, tasa)).toBeNull();
    expect(filaConElTaller({ estimado: 0, real: null }, tasa)).toBeNull();
  });

  it("quien no ve la tasa (null) no ve la fila", () => {
    expect(filaConElTaller({ estimado: 29, real: 22.83 }, null)).toBeNull();
  });

  it("sin tasa dice qué falta, nunca un 0", () => {
    const sinPlanilla = tasaDelTaller([], HOY);
    expect(filaConElTaller({ estimado: 29, real: null }, sinPlanilla)).toEqual({ forma: "falta", texto: textoSinTasa(sinPlanilla.motivo!), ayuda: ayudaSinTasa(sinPlanilla.motivo!) });
  });
});

describe("veLaTasaDelTaller: el MISMO permiso que Eficiencia", () => {
  const conProduccion = [{ clave: "produccion" }];
  it("solo el líder parado en el Taller y con el módulo Producción", () => {
    expect(veLaTasaDelTaller({ rol: "lider", ubicacionTipo: "taller", modulos: conProduccion })).toBe(true);
    expect(veLaTasaDelTaller({ rol: "integrante", ubicacionTipo: "taller", modulos: conProduccion })).toBe(false);
    expect(veLaTasaDelTaller({ rol: "colaborador", ubicacionTipo: "taller", modulos: conProduccion })).toBe(false);
    expect(veLaTasaDelTaller({ rol: "lider", ubicacionTipo: "tienda", modulos: conProduccion })).toBe(false);
    expect(veLaTasaDelTaller({ rol: "lider", ubicacionTipo: "almacen", modulos: conProduccion })).toBe(false);
    expect(veLaTasaDelTaller({ rol: "lider", ubicacionTipo: "taller", modulos: [{ clave: "compras" }] })).toBe(false);
  });

  it("las puertas de la pantalla de Eficiencia siguen siendo esas tres (si cambian, esta regla cambia con ellas)", () => {
    const raiz = join(__dirname, "..", "app", "(app)", "produccion");
    const pagina = readFileSync(join(raiz, "eficiencia", "page.tsx"), "utf8");
    const layout = readFileSync(join(raiz, "layout.tsx"), "utf8");
    expect(layout).toContain('exigirModulo("produccion")');
    expect(pagina).toContain("puedeVerProduccion(persona)");
    expect(pagina).toContain('persona.rol !== "lider"');
    // La cifra sale de la misma lectura que la pantalla: un solo cargador.
    expect(pagina).toContain("getEficienciaDelTaller(");
  });
});
