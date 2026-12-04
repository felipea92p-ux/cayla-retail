import { describe, expect, it } from "vitest";
import {
  abrePrecioAlGuardar,
  calcularSugerido,
  camposDelPrecio,
  faltaPrecioDelTaller,
  leerContextoPrecioTaller,
  leerMesNormal,
  leerPrecio,
  leerPreciosDelTraslado,
  leerPreciosParaEnviar,
  modeloDelTaller,
  paresDelPrecio,
  pideMotivo,
  primeraLineaSinPrecio,
  problemaDelMesNormal,
  problemaDelMotivo,
  problemaDelPrecio,
  solesTaller,
  tarjetaDelPrecio,
  textoDeLaCuenta,
  textoPrecioDeLinea,
  textoPrecioDelTraslado,
  textoPrecioGuardado,
  textoSinPrecioDelTaller,
} from "./precio-taller-reglas";

// Lo que devuelve `fn_precio_taller_contexto` para una orden de 10 vestidos que costó S/ 114 (S/ 11.40 por prenda), con un mes del Taller de
// S/ 9,590 (planilla S/ 7,000 y gastos S/ 2,590) y un mes normal de 700 prendas.
const CRUDO = {
  produccion_id: "o1",
  producto_id: "p1",
  referencia: "Vestido Lino",
  categoria: "Vestidos",
  terminada: true,
  es_muestra: false,
  buenas: 10,
  costo_material: 11.4,
  prendas_mes_normal: 700,
  margen_pct: 10,
  gasto_mes: { monto: 9590, planilla: 7000, gastos: 2590, desde: "2026-10-29", hasta: "2026-11-28" },
  vigente: null,
  antes: { modelos: 3, min: 40, max: 55, promedio: 48 },
  afuera: { prendas: 135, promedio: 43.22 },
};

describe("leerContextoPrecioTaller — lee lo que devolvió la base, sin inventar", () => {
  it("lee la orden completa", () => {
    const c = leerContextoPrecioTaller(CRUDO);
    expect(c).toMatchObject({ produccionId: "o1", referencia: "Vestido Lino", costoMaterial: 11.4, prendasMesNormal: 700, margenPct: 10 });
    expect(c?.gastoMes?.monto).toBe(9590);
    expect(c?.antes).toEqual({ modelos: 3, min: 40, max: 55, promedio: 48 });
  });
  it("los numéricos que llegan como texto también se leen", () => {
    expect(leerContextoPrecioTaller({ ...CRUDO, costo_material: "11.40" })?.costoMaterial).toBe(11.4);
  });
  it("lo que falta queda nulo y el margen arranca en 10 %", () => {
    const c = leerContextoPrecioTaller({ ...CRUDO, gasto_mes: null, antes: null, afuera: null, margen_pct: null, costo_material: null });
    expect(c).toMatchObject({ gastoMes: null, antes: null, afuera: null, margenPct: 10, costoMaterial: null });
  });
  it("sin la orden o el modelo, no hay contexto", () => {
    expect(leerContextoPrecioTaller(null)).toBeNull();
    expect(leerContextoPrecioTaller({ ...CRUDO, produccion_id: null })).toBeNull();
    expect(leerContextoPrecioTaller([CRUDO])).toBeNull();
  });
});

describe("calcularSugerido — (material + gasto fijo) × (1 + margen), hacia arriba al sol", () => {
  const ctx = leerContextoPrecioTaller(CRUDO)!;
  it("la cuenta completa: 11.40 + 13.70 = 25.10; × 1.10 = 27.61 → S/ 28", () => {
    const s = calcularSugerido(ctx);
    expect(s).toMatchObject({ precio: 28, material: 11.4, gastoFijo: 13.7, margenPct: 10, mesNormal: 700, falta: null });
  });
  it("un resultado exacto no sube un sol de más (S/ 20 × 1.10 = S/ 22)", () => {
    expect(calcularSugerido({ costoMaterial: 20, gastoMes: null, prendasMesNormal: null, margenPct: 10 }).precio).toBe(22);
  });
  it("sin coma flotante: 0.1 + 0.2 céntimos no cuelan un sol", () => {
    // 19.99 + 0.01 = 20.00 exactos: ×1.10 = 22.00 → 22 (con flotantes, 22.000000000000004 → 23).
    expect(calcularSugerido({ costoMaterial: 19.99, gastoMes: { monto: 7, planilla: 7, gastos: 0, desde: "", hasta: "" }, prendasMesNormal: 700, margenPct: 10 }).precio).toBe(22);
  });
  it("un margen con decimales también es exacto (12.5 % de S/ 40 = S/ 45)", () => {
    expect(calcularSugerido({ costoMaterial: 40, gastoMes: null, prendasMesNormal: null, margenPct: 12.5 }).precio).toBe(45);
  });
  it("el mes normal que se acaba de escribir manda sobre el de la base", () => {
    expect(calcularSugerido({ ...ctx, prendasMesNormal: null }, 959).gastoFijo).toBe(10);
  });
  it("sin costo de la orden no hay sugerido", () => {
    expect(calcularSugerido({ ...ctx, costoMaterial: null })).toMatchObject({ precio: null, falta: "costo" });
  });
  it("sin planilla del Taller, sale sin gasto fijo y lo dice", () => {
    expect(calcularSugerido({ ...ctx, gastoMes: null })).toMatchObject({ precio: 13, gastoFijo: null, falta: "gasto" });
  });
  it("sin mes normal, igual", () => {
    expect(calcularSugerido({ ...ctx, prendasMesNormal: null })).toMatchObject({ precio: 13, gastoFijo: null, falta: "mes_normal" });
  });
  it("un costo de cero no sugiere un precio de cero", () => {
    expect(calcularSugerido({ costoMaterial: 0, gastoMes: null, prendasMesNormal: null, margenPct: 10 }).precio).toBeNull();
  });
});

describe("textos de la hoja", () => {
  const ctx = leerContextoPrecioTaller(CRUDO)!;
  it("solesTaller: entero sin céntimos, con céntimos si los hay, sin partir «S/»", () => {
    expect(solesTaller(28)).toBe("S/ 28");
    expect(solesTaller(11.4)).toBe("S/ 11.40");
    expect(solesTaller(1299.5)).toBe("S/ 1,299.50");
  });
  it("la cuenta en palabras", () => {
    expect(textoDeLaCuenta(calcularSugerido(ctx))).toBe(
      "Costo de esta orden S/ 11.40, más el gasto del Taller S/ 13.70 por prenda (un mes normal de 700 prendas), más 10 %, redondeado al sol."
    );
  });
  it("dice qué le falta a la cuenta", () => {
    expect(textoDeLaCuenta(calcularSugerido({ ...ctx, gastoMes: null }))).toContain("Falta el gasto del Taller");
    expect(textoDeLaCuenta(calcularSugerido({ ...ctx, prendasMesNormal: null }))).toContain("Falta cuántas prendas");
    expect(textoDeLaCuenta(calcularSugerido({ ...ctx, costoMaterial: null }))).toBe("Todavía no se puede sugerir: la orden no tiene costo.");
  });
  it("los pares: sugerido, antes y afuera en la categoría; uno sin dato no va", () => {
    expect(paresDelPrecio(ctx, calcularSugerido(ctx))).toEqual([
      { clave: "sugerido", nombre: "Sugerido", valor: "S/ 28" },
      { clave: "antes", nombre: "Antes en Vestidos", valor: "S/ 40 a S/ 55" },
      { clave: "afuera", nombre: "Afuera en Vestidos", valor: "S/ 43.22 en promedio" },
    ]);
    expect(paresDelPrecio({ ...ctx, antes: { modelos: 1, min: 30, max: 30, promedio: 30 }, afuera: null }, calcularSugerido({ ...ctx, costoMaterial: null }))).toEqual([
      { clave: "antes", nombre: "Antes en Vestidos", valor: "S/ 30" },
    ]);
  });
  it("el aviso al guardar", () => {
    expect(textoPrecioGuardado("Vestido Lino", 28, true)).toBe("Precio de Vestido Lino: S/ 28 por prenda");
    expect(textoPrecioGuardado("Vestido Lino", 28, false)).toBe("Vestido Lino ya tenía ese precio: S/ 28 por prenda");
  });
  it("la tarjeta", () => {
    expect(tarjetaDelPrecio({ vigente: null })).toMatchObject({ valor: "Sin precio", accion: "Poner precio" });
    expect(tarjetaDelPrecio({ vigente: { precio: 28, fecha: "2026-12-04", motivo: null } })).toEqual({ valor: "S/ 28 por prenda", pie: null, accion: "Cambiar" });
    expect(tarjetaDelPrecio({ vigente: { precio: 27, fecha: "2026-12-04", motivo: "Subió la tela" } }).pie).toBe("Último cambio: Subió la tela");
  });
});

describe("lo que se escribe", () => {
  it("el precio se lee como todo campo de plata", () => {
    expect(leerPrecio("28")).toBe(28);
    expect(leerPrecio("28,50")).toBe(28.5);
    expect(leerPrecio("S/ 1,299.50")).toBe(1299.5);
    expect(leerPrecio("abc")).toBeNull();
  });
  it("el precio: vacío, ilegible, cero o absurdo", () => {
    expect(problemaDelPrecio("")).toBe("Escribe el precio por prenda.");
    expect(problemaDelPrecio("1e3")).toContain("No se entiende");
    expect(problemaDelPrecio("0")).toBe("El precio tiene que ser mayor que cero.");
    expect(problemaDelPrecio("-5")).toBe("El precio tiene que ser mayor que cero.");
    expect(problemaDelPrecio("100000")).toContain("demasiado alto");
    expect(problemaDelPrecio("28")).toBeNull();
  });
  it("pide motivo solo si ya hay precio y el escrito es otro", () => {
    const vigente = { precio: 25, fecha: "", motivo: null };
    expect(pideMotivo(null, 28)).toBe(false);
    expect(pideMotivo(vigente, 25)).toBe(false);
    expect(pideMotivo(vigente, 25.001)).toBe(false);
    expect(pideMotivo(vigente, 28)).toBe(true);
    expect(pideMotivo(vigente, null)).toBe(false);
  });
  it("el motivo: obligatorio y hasta 300 letras", () => {
    expect(problemaDelMotivo("   ")).toBe("Cuenta por qué cambia el precio.");
    expect(problemaDelMotivo("\u200B \uFEFF")).toBe("Cuenta por qué cambia el precio.");
    expect(problemaDelMotivo("x".repeat(301))).toContain("muy largo");
    expect(problemaDelMotivo("Subió la tela")).toBeNull();
  });
  it("el mes normal: entero de 1 a 100,000, con o sin separador de miles; vacío no es un problema", () => {
    expect(leerMesNormal("700")).toBe(700);
    expect(leerMesNormal("1,200")).toBe(1200);
    expect(leerMesNormal("1.200")).toBe(1200);
    expect(leerMesNormal("0")).toBeNull();
    expect(leerMesNormal("7.5")).toBeNull();
    expect(leerMesNormal("100001")).toBeNull();
    expect(leerMesNormal("700 800")).toBeNull();
    expect(problemaDelMesNormal("")).toBeNull();
    expect(problemaDelMesNormal("mucho")).toBe("Escribe cuántas prendas, de 1 a 100,000.");
  });
});

describe("la guía de foco y cuándo se abre la hoja", () => {
  const base = { precio: "", preguntaMes: false, mes: "", conMotivo: false, motivo: "", responsableListo: true };
  it("sin mes ni motivo: el precio y quién", () => {
    expect(camposDelPrecio(base).map((c) => c.id)).toEqual(["precio", "quien"]);
    expect(camposDelPrecio(base)[0]).toMatchObject({ requerido: true, hecho: false, pendiente: "Escribe el precio por prenda." });
    expect(camposDelPrecio({ ...base, precio: "28" })[0].hecho).toBe(true);
  });
  it("el mes normal se pregunta sin bloquear; el motivo, si cambia, sí bloquea", () => {
    const c = camposDelPrecio({ ...base, precio: "28", preguntaMes: true, conMotivo: true });
    expect(c.map((x) => x.id)).toEqual(["precio", "mes", "motivo", "quien"]);
    expect(c[1]).toMatchObject({ requerido: false, hecho: false });
    expect(c[2]).toMatchObject({ requerido: true, hecho: false, pendiente: "Cuenta por qué cambia el precio." });
  });
  it("la hoja se abre sola solo con un lote que entró al almacén", () => {
    expect(abrePrecioAlGuardar({ esMuestra: false, yaEstaba: false })).toBe(true);
    expect(abrePrecioAlGuardar({ esMuestra: true, yaEstaba: false })).toBe(false);
    expect(abrePrecioAlGuardar({ esMuestra: false, yaEstaba: true })).toBe(false);
  });
});

// Actividad 2: lo que devuelve `fn_taller_precios_para_enviar` para el Taller con dos modelos en el almacén: uno con precio y otro sin.
const PARA_ENVIAR = {
  es_taller: true,
  puede_fijar: true,
  modelos: [
    { producto_id: "pa", referencia: "Blusa Claudia", tiene_precio: true, precio: 30, produccion_id: "oa", variantes: ["a-s", "a-m"] },
    { producto_id: "pb", referencia: "Blusa Hanna", tiene_precio: false, precio: null, produccion_id: "ob", variantes: ["b-m"] },
  ],
};

describe("el formulario de traslado sabe qué modelos del Taller tienen precio", () => {
  it("lee los modelos, sus prendas y desde qué orden se pone el precio", () => {
    const p = leerPreciosParaEnviar(PARA_ENVIAR);
    expect(p?.puedeFijar).toBe(true);
    expect(p?.modelos.map((m) => [m.referencia, m.tienePrecio, m.precio, m.produccionId, m.variantes.length])).toEqual([
      ["Blusa Claudia", true, 30, "oa", 2],
      ["Blusa Hanna", false, null, "ob", 1],
    ]);
  });

  it("desde una tienda, o con una respuesta rara, no sabe nada y no frena nada", () => {
    expect(leerPreciosParaEnviar({ es_taller: false, puede_fijar: false, modelos: [] })).toBeNull();
    expect(leerPreciosParaEnviar(null)).toBeNull();
    expect(leerPreciosParaEnviar({ es_taller: true })).toBeNull();
    expect(leerPreciosParaEnviar({ es_taller: true, modelos: [{ referencia: "sin id" }, 3] })?.modelos).toEqual([]);
  });

  it("encuentra el modelo de cada prenda; una que el Taller no cosió no es de ninguno", () => {
    const p = leerPreciosParaEnviar(PARA_ENVIAR);
    expect(modeloDelTaller(p, "a-m")?.referencia).toBe("Blusa Claudia");
    expect(modeloDelTaller(p, "comprada")).toBeNull();
    expect(modeloDelTaller(p, "")).toBeNull();
    expect(modeloDelTaller(null, "a-m")).toBeNull();
  });

  it("solo frena la línea de un modelo del Taller sin precio", () => {
    const p = leerPreciosParaEnviar(PARA_ENVIAR);
    expect(faltaPrecioDelTaller(p, "b-m")?.produccionId).toBe("ob");
    expect(faltaPrecioDelTaller(p, "a-s")).toBeNull();
    expect(faltaPrecioDelTaller(p, "comprada")).toBeNull();
    expect(faltaPrecioDelTaller(null, "b-m")).toBeNull();
    expect(primeraLineaSinPrecio(p, [{ varianteId: "a-s" }, { varianteId: "" }, { varianteId: "b-m" }])).toBe(2);
    expect(primeraLineaSinPrecio(p, [{ varianteId: "a-s" }, { varianteId: "comprada" }])).toBeNull();
  });

  it("dice qué falta, y a quien no puede ponerlo, a quién pedírselo", () => {
    expect(textoSinPrecioDelTaller(true)).toBe("Este modelo todavía no tiene precio del Taller.");
    expect(textoSinPrecioDelTaller(false)).toContain("pídeselo a quien lleva Producción");
    expect(textoPrecioDeLinea(30)).toBe("a S/\u00a030 cada una");
  });
});

describe("el detalle de un traslado dice lo que vale la caja al precio del Taller", () => {
  it("a quien ve los costos del Taller le dice también lo que costó", () => {
    const p = leerPreciosDelTraslado({ ve_costo: true, lineas: [], total_precio: 180, total_costo: 80 });
    // El costo de la orden no lleva el sueldo ni el local del Taller: sin decirlo, la diferencia se lee como margen.
    expect(p && textoPrecioDelTraslado(p)).toBe(
      "Al precio del Taller, la caja vale S/\u00a0180. Al Taller le costó S/\u00a080, sin contar su gente ni su local.",
    );
  });

  it("a quien solo ve el costo de la prenda, solo lo que vale", () => {
    const p = leerPreciosDelTraslado({ ve_costo: false, lineas: [], total_precio: 180.5, total_costo: null });
    expect(p && textoPrecioDelTraslado(p)).toBe("Al precio del Taller, la caja vale S/\u00a0180.50.");
  });

  it("si a alguna prenda le falta el costo de su orden, lo dice en vez de sumar de menos", () => {
    const p = leerPreciosDelTraslado({ ve_costo: true, lineas: [], total_precio: 90, total_costo: null });
    expect(p && textoPrecioDelTraslado(p)).toContain("A alguna prenda le falta el costo de su orden.");
  });

  it("sin precio del Taller (otra sede, o no lo ve) no dice nada", () => {
    expect(leerPreciosDelTraslado(null)).toBeNull();
    expect(leerPreciosDelTraslado({ ve_costo: true })).toBeNull();
  });
});
