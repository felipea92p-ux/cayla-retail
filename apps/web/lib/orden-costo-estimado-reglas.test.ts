import { describe, expect, it } from "vitest";
import { soles } from "./compras-reglas";
import {
  deDondeSaleElEstimado,
  diferenciaQueCambio,
  estimadoQueCambio,
  leerCostoEstimado,
  leerCostoPorCompletar,
  leerVistaPrevia,
  metrosEscritos,
  problemaDeMetros,
  problemasDeCompletar,
  telasParaCompletar,
  textoCostoSinTela,
  textoDiferencia,
  usaElEstimado,
  type CostoEstimado,
  type LineaDeTela,
  type TelaDelEstante,
} from "./orden-costo-estimado-reglas";

const ESTIMADO: CostoEstimado = { costo: 10.9, base: "taller", ordenes: 4, prendas: 196 };

describe("leerCostoEstimado", () => {
  it("lee la respuesta de la base, también con números como texto", () => {
    expect(leerCostoEstimado({ hace_falta: true, costo: 10.9, base: "taller", ordenes: 4, prendas: 196 })).toEqual({ haceFalta: true, estimado: ESTIMADO });
    expect(leerCostoEstimado({ hace_falta: true, costo: "16.70", base: "categoria", ordenes: "1", prendas: "16" }).estimado).toEqual({ costo: 16.7, base: "categoria", ordenes: 1, prendas: 16 });
  });
  it("sin historia hace falta pero no hay cifra; sin falta de tela no hay nada", () => {
    expect(leerCostoEstimado({ hace_falta: true, costo: null })).toEqual({ haceFalta: true, estimado: null });
    expect(leerCostoEstimado({ hace_falta: false })).toEqual({ haceFalta: false, estimado: null });
  });
  it("lo que no se entiende no inventa una cifra", () => {
    for (const malo of [null, undefined, "texto", 3, { hace_falta: true, costo: 0, base: "taller", ordenes: 1, prendas: 1 }, { hace_falta: true, costo: 5, base: "otra", ordenes: 1, prendas: 1 }, { hace_falta: true, costo: "abc", base: "taller", ordenes: 1, prendas: 1 }]) {
      expect(leerCostoEstimado(malo).estimado).toBeNull();
    }
  });
});

describe("deDondeSaleElEstimado", () => {
  it("dice de dónde sale en una línea corta, con singular y plural", () => {
    expect(deDondeSaleElEstimado(ESTIMADO)).toBe("Promedio de 4 órdenes del Taller");
    expect(deDondeSaleElEstimado({ ...ESTIMADO, base: "categoria", ordenes: 1 })).toBe("Promedio de 1 orden de su categoría");
    expect(deDondeSaleElEstimado({ ...ESTIMADO, base: "modelo", ordenes: 2 })).toBe("Promedio de 2 órdenes de este modelo");
    for (const base of ["modelo", "categoria", "taller"] as const) {
      expect(deDondeSaleElEstimado({ ...ESTIMADO, base }).split(" ").length).toBeLessThanOrEqual(8); // «Poco texto a la vista»
    }
  });
});

describe("textoCostoSinTela", () => {
  it("dice cuánto sale sin tela, según falte anotarla o declararla", () => {
    // `soles` une «S/» y la cifra con un espacio que no se parte: la cifra nunca queda sola en otra línea.
    expect(textoCostoSinTela(0, "anotar")).toBe(`Esta orden no tiene la tela anotada: su costo sale en ${soles(0)} por prenda.`);
    expect(textoCostoSinTela(3.5, "declarar")).toBe(`Esta orden no declaró su tela: su costo sale en ${soles(3.5)} por prenda.`);
    expect(soles(3.5)).toMatch(/^S\/.3\.50$/);
    expect(textoCostoSinTela(null, "anotar")).toBe("Esta orden no tiene la tela anotada: su costo saldría sin tela.");
  });
});

describe("usaElEstimado", () => {
  const base = { frenaLaTela: true, permisoSinTela: false, esMuestra: false, yaEstaba: false, estimado: ESTIMADO };
  it("se ofrece solo cuando la tela frena y hay una cifra", () => {
    expect(usaElEstimado(base)).toBe(true);
    expect(usaElEstimado({ ...base, frenaLaTela: false })).toBe(false);
    expect(usaElEstimado({ ...base, estimado: null })).toBe(false);
  });
  it("no se ofrece si un líder ya la dejó pasar sin tela, ni en una muestra ni en una orden «ya estaban registradas»", () => {
    expect(usaElEstimado({ ...base, permisoSinTela: true })).toBe(false);
    expect(usaElEstimado({ ...base, esMuestra: true })).toBe(false);
    expect(usaElEstimado({ ...base, yaEstaba: true })).toBe(false);
  });
});

describe("estimadoQueCambio", () => {
  it("lee la cifra nueva cuando la base frenó porque cambió", () => {
    expect(estimadoQueCambio({ hint: "costo_estimado_cambio", details: JSON.stringify({ costo: 12, base: "categoria" }) })).toEqual({ costo: 12, base: "categoria" });
  });
  it("otro error, o un detalle que no se entiende, no trae cifra", () => {
    expect(estimadoQueCambio({ hint: "orden_cerrada", details: JSON.stringify({ costo: 12, base: "taller" }) })).toBeNull();
    expect(estimadoQueCambio({ hint: "costo_estimado_cambio", details: "no es json" })).toBeNull();
    expect(estimadoQueCambio({ hint: "costo_estimado_cambio", details: null })).toBeNull();
    expect(estimadoQueCambio(null)).toBeNull();
  });
});

// «Completar el costo» (5a-2) ------------------------------------------------------------------------------------------------------
const LINO: TelaDelEstante = { insumoId: "lino", nombre: "Lino Savana", saldo: 110 };
const linea = (insumoId: string, metros: string, clave = insumoId): LineaDeTela => ({ clave, insumoId, metros });

describe("leerCostoPorCompletar", () => {
  it("lee el estimado y las telas del estante; la tela mal formada no entra", () => {
    const r = leerCostoPorCompletar({
      por_completar: true, costo_por_prenda: "12.72", base: "taller", buenas: 156, costo_real_por_prenda: null, diferencia: null,
      telas: [{ insumo_id: "lino", nombre: "Lino Savana", saldo: "110.000" }, { insumo_id: 5, nombre: "mala", saldo: 1 }],
    });
    expect(r).toEqual({ porCompletar: true, costoPorPrenda: 12.72, base: "taller", buenas: 156, telas: [LINO], costoRealPorPrenda: null, diferencia: null });
  });
  it("una orden completada trae su costo real y su diferencia; una sin estimado no trae nada", () => {
    expect(leerCostoPorCompletar({ por_completar: false, costo_por_prenda: 12, base: "modelo", buenas: 20, costo_real_por_prenda: 10.5, diferencia: -30, telas: [] }))
      .toMatchObject({ porCompletar: false, costoRealPorPrenda: 10.5, diferencia: -30 });
    expect(leerCostoPorCompletar({ por_completar: false })).toBeNull();
    expect(leerCostoPorCompletar(null)).toBeNull();
  });
});

describe("los metros", () => {
  it("acepta hasta tres decimales, con punto o coma, y mayor que cero", () => {
    expect(metrosEscritos("187.5")).toBe(187.5);
    expect(metrosEscritos(" 30,25 ")).toBe(30.25);
    for (const malo of ["", "0", "-3", "1.2345", "abc", "1.2.3"]) expect(metrosEscritos(malo)).toBeNull();
  });
  it("dice el problema en su campo: mal escrito o más de lo que hay en el estante; vacío todavía no es un error", () => {
    expect(problemaDeMetros("", 110)).toBeNull();
    expect(problemaDeMetros("30", 110)).toBeNull();
    expect(problemaDeMetros("1.2345", 110)).toBe("Escribe los metros con hasta tres decimales.");
    expect(problemaDeMetros("200", 110)).toBe("En el estante hay 110 m.");
  });
});

describe("lo que falta para completar", () => {
  it("una tela con sus metros basta; lo demás no se manda", () => {
    expect(problemasDeCompletar([linea("lino", "30")], [LINO])).toEqual([]);
    expect(telasParaCompletar([linea("lino", "30"), linea("", "5", "b"), linea("otra", "", "c")])).toEqual([{ insumo_id: "lino", usado: "30" }]);
  });
  it("sin tela, con una repetida o con metros de más, lo dice (lo mismo que rechaza la base)", () => {
    expect(problemasDeCompletar([linea("", "")], [LINO])).toEqual(["Elige la tela que se usó y escribe cuántos metros."]);
    expect(problemasDeCompletar([linea("lino", "10", "a"), linea("lino", "5", "b")], [LINO])).toEqual(["Cada tela va una sola vez: suma sus metros en una línea."]);
    expect(problemasDeCompletar([linea("lino", "200")], [LINO])).toEqual(["En el estante hay 110 m."]);
  });
});

describe("la vista previa y la diferencia", () => {
  it("lee lo que valora la base, con lo que no alcanza", () => {
    expect(leerVistaPrevia({ por_completar: true, tela: 210, costo_real_por_prenda: 10.5, diferencia: -30, no_alcanza: ["Lino"] })).toEqual({ tela: 210, costoRealPorPrenda: 10.5, diferencia: -30, noAlcanza: ["Lino"] });
    expect(leerVistaPrevia({ por_completar: false })).toBeNull();
  });
  it("dice qué pasa con la diferencia, en una línea", () => {
    expect(textoDiferencia(530, "diciembre")).toBe(`${soles(530)} más: van al costo del Taller en diciembre.`);
    expect(textoDiferencia(-30, "diciembre")).toBe(`${soles(30)} menos: bajan el costo del Taller en diciembre.`);
    expect(textoDiferencia(0, "diciembre")).toBe("Igual que lo estimado: el Taller no cambia.");
  });
  it("lee la diferencia nueva cuando la base frenó porque cambió", () => {
    expect(diferenciaQueCambio({ hint: "costo_completar_cambio", details: JSON.stringify({ diferencia: -20, costo_real_por_prenda: 11 }) })).toEqual({ diferencia: -20, costoRealPorPrenda: 11 });
    expect(diferenciaQueCambio({ hint: "otro", details: "{}" })).toBeNull();
    expect(diferenciaQueCambio({ hint: "costo_completar_cambio", details: "x" })).toBeNull();
  });
});
