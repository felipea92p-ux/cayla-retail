import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { conPreciosMasBajos, esProducible, problemaDeEntrega, conPreciosMasBajosDeModelos, costoUnitario, parsearLineasPrellenadas, precioParaMargen, semaforoMargen, urlLlevarATiendas, ETAPAS_MUESTRA, ETAPAS_PRODUCCION, TEXTO_SEMAFORO } from "./produccion-reglas";

describe("semaforoMargen", () => {
  it("gana si hacerla cuesta hasta el 40 % del precio de etiqueta", () => {
    expect(semaforoMargen(100, 40)?.tono).toBe("gana");
  });
  it("al filo si cuesta entre el 40 % y el 60 %", () => {
    expect(semaforoMargen(100, 50)?.tono).toBe("filo");
  });
  it("margen bajo si cuesta más del 60 %", () => {
    expect(semaforoMargen(100, 70)?.tono).toBe("pierde");
  });
  it("sin precio o sin costo no opina", () => {
    expect(semaforoMargen(0, 40)).toBeNull();
    expect(semaforoMargen(100, 0)).toBeNull();
    expect(semaforoMargen(Number.NaN, 40)).toBeNull();
  });
  it("el borde exacto no depende del punto flotante: un costo de justo el 40 % o el 60 % queda del lado bueno", () => {
    expect(semaforoMargen(79.9, 31.96)?.tono).toBe("gana");
    expect(semaforoMargen(79.9, 47.94)?.tono).toBe("filo");
    expect(semaforoMargen(79.9, 47.95)?.tono).toBe("pierde");
  });
});

describe("el margen se mide SIN IGV, como la ganancia en soles (2026-12-03)", () => {
  it("el margen es lo que queda sobre el precio sin IGV: con 100 y costo 40 quedan 44.75 de 84.75 (52.8 %), no el 60 % de antes", () => {
    expect(semaforoMargen(100, 40)?.margen).toBeCloseTo(1 - (40 * 1.18) / 100, 9);
    expect(semaforoMargen(89, 38.4)?.margen).toBeCloseTo(1 - (38.4 * 1.18) / 89, 9);
  });
  it("el color no cambia para ninguna orden: los cortes son los de V1 sobre el precio de etiqueta (solo cambia la base del número)", () => {
    const tonoDeV1 = (p: number, c: number) => ((p - c) / p >= 0.6 ? "gana" : (p - c) / p >= 0.4 ? "filo" : "pierde");
    for (let precio = 1990; precio <= 19990; precio += 1000)
      for (let costo = 10; costo <= precio * 1.2; costo += 137) {
        const [p, c] = [precio / 100, costo / 100];
        // Lejos del borde exacto, donde la cuenta de V1 en punto flotante podía caer de cualquier lado.
        if (Math.abs(c / p - 0.4) < 1e-6 || Math.abs(c / p - 0.6) < 1e-6) continue;
        expect(semaforoMargen(p, c)?.tono, `${p} / ${c}`).toBe(tonoDeV1(p, c));
      }
  });
});

describe("las palabras del semáforo (/formidable 2026-10-10, cambio 3)", () => {
  it("«Pierde» no se usa: con un margen de 38 % POSITIVO decía que se perdía dinero; la palabra es «Margen bajo», la misma de Nuevo producto", () => {
    expect(semaforoMargen(85, 53)?.tono).toBe("pierde");
    expect(TEXTO_SEMAFORO).toEqual({ gana: "Gana", filo: "Al filo", pierde: "Margen bajo" });
  });
  it("la hoja de Nueva orden, la tarjeta y el panel leen la MISMA palabra (una sola fuente) y ninguno escribe «Pierde» a mano", () => {
    const leer = (ruta: string) => readFileSync(join(__dirname, "..", ruta), "utf8");
    for (const ruta of ["components/NuevaOrdenProduccionForm.tsx"]) {
      const fuente = leer(ruta);
      expect(fuente, ruta).not.toMatch(/"Pierde"/);
      expect(fuente, ruta).not.toMatch(/pierde &lt; 40%/);
      expect(fuente, ruta).toMatch(/TEXTO_SEMAFORO/);
    }
  });
});

describe("el margen se mide con el precio más bajo de cualquier tienda (ADR-0370, Felipe 2026-10-11)", () => {
  const nombres = new Map([["tru", "Tienda Trujillo"], ["aqp", "Tienda Arequipa"]]);
  const precios = (porSede: Record<string, Record<string, number>>) => ({ porSede, nombres });
  const orden = (extra: Partial<{ precioVenta: number; varianteIdsDelModelo: string[] }> = {}) => ({ precioVenta: 79.9, varianteIdsDelModelo: ["v1", "v2"], ...extra });

  it("precioParaMargen: el de la tienda si hay uno más bajo; si no, el de la grilla", () => {
    expect(precioParaMargen({ precioVenta: 79.9 })).toBe(79.9);
    expect(precioParaMargen({ precioVenta: 79.9, precioMasBajo: null })).toBe(79.9);
    expect(precioParaMargen({ precioVenta: 79.9, precioMasBajo: { precio: 69.9, sede: "Trujillo" } })).toBe(69.9);
    // Un valor que no es un monto no vacía el margen: se vuelve a la grilla.
    expect(precioParaMargen({ precioVenta: 79.9, precioMasBajo: { precio: 0, sede: "X" } })).toBe(79.9);
  });

  it("el mismo costo da otro semáforo con el precio de la tienda más barata (esto es lo que Felipe quiere ver)", () => {
    // Costo 30: con 79.90 cuesta el 38 % del precio (gana); con 69.90, el 43 % (al filo).
    expect(semaforoMargen(79.9, 30)?.tono).toBe("gana");
    expect(semaforoMargen(precioParaMargen({ precioVenta: 79.9, precioMasBajo: { precio: 69.9, sede: "Trujillo" } }), 30)?.tono).toBe("filo");
  });

  it("conPreciosMasBajos: reparte el precio propio más bajo a cada orden, nombra la tienda y deja igual a la que no tiene", () => {
    const [a, b] = conPreciosMasBajos([orden(), orden({ varianteIdsDelModelo: ["otro"] })], precios({ tru: { v1: 69.9, v2: 69.9 } }));
    expect(a?.precioMasBajo).toEqual({ precio: 69.9, sede: "Trujillo" });
    expect(a?.precioVenta).toBe(79.9);
    expect(b).not.toHaveProperty("precioMasBajo");
  });

  it("conPreciosMasBajos no muta lo que recibe, y sin tiendas con precio propio no agrega nada", () => {
    const original = [orden()];
    const salida = conPreciosMasBajos(original, precios({}));
    expect(salida[0]).toEqual(original[0]);
    expect(salida[0]).not.toBe(original[0]);
    expect(original[0]).not.toHaveProperty("precioMasBajo");
  });

  it("conPreciosMasBajosDeModelos: el precio de venta del modelo es el mayor de sus tallas activas", () => {
    const modelo = { productoId: "p1", variantes: [{ varianteId: "v1", precio: 69.9 }, { varianteId: "v2", precio: 79.9 }] };
    // aqp vende v1 a 59.90 (< 69.90 de la grilla de v1 pero también < 79.90 máximo): es el más bajo.
    const [m] = conPreciosMasBajosDeModelos([modelo], precios({ aqp: { v1: 59.9 } }));
    expect(m?.precioMasBajo).toEqual({ precio: 59.9, sede: "Arequipa" });
    // Un propio por encima del máximo no baja nada.
    expect(conPreciosMasBajosDeModelos([modelo], precios({ aqp: { v1: 89.9 } }))[0]).not.toHaveProperty("precioMasBajo");
  });

  it("resumenTablero: el margen promedio usa el precio más bajo de cada orden", () => {
    const base = { estado: "en_proceso" as const, esMuestra: false, cantidadPlan: 10, fechaEntrega: null, precioVenta: 100, costoUnitario: 40 };
    // Sin IGV (2026-12-03): con 100 y costo 40 queda el 52.8 %; con 80, el 41 %.
    expect(resumenTablero([base], "2026-10-11").margenPromedio).toBeCloseTo(0.528, 5);
    const conTienda = { ...base, precioMasBajo: { precio: 80, sede: "Trujillo" } };
    expect(resumenTablero([conTienda], "2026-10-11").margenPromedio).toBeCloseTo(0.41, 5);
    // Mezcla: el promedio es el de ambas.
    expect(resumenTablero([base, conTienda], "2026-10-11").margenPromedio).toBeCloseTo(0.469, 5);
  });

  it("nadie vuelve a medir el margen con el precio de la grilla a secas: todo `semaforoMargen(` de una pantalla pasa por `precioParaMargen`", () => {
    const leer = (ruta: string) => readFileSync(join(__dirname, "..", ruta), "utf8");
    for (const ruta of ["components/NuevaOrdenProduccionForm.tsx", "lib/produccion-reglas.ts"]) {
      const llamadas = leer(ruta).match(/semaforoMargen\([^)]*\)\)?/g) ?? [];
      // La definición (`export function semaforoMargen(precioVenta: number, ...)`) no es una llamada.
      for (const l of llamadas.filter((x) => !x.includes("precioVenta: number"))) expect(l, `${ruta}: ${l}`).toMatch(/precioParaMargen/);
    }
  });
});

describe("costoUnitario", () => {
  it("reparte los tres costos entre las prendas, a 2 decimales como la base", () => {
    expect(costoUnitario(100, 20, 5, 3)).toBe(41.67);
  });
  it("la merma sube el unitario: menos buenas, mismo costo", () => {
    expect(costoUnitario(120, 0, 0, 12)).toBe(10);
    expect(costoUnitario(120, 0, 0, 10)).toBe(12);
  });
  it("sin prendas no divide por cero", () => {
    expect(costoUnitario(120, 0, 0, 0)).toBe(0);
  });
});

describe("etapas", () => {
  it("las claves son las que set_etapa_produccion acepta", () => {
    const claves = [...ETAPAS_MUESTRA, ...ETAPAS_PRODUCCION].map((e) => e.clave);
    expect(claves).toEqual(["patronaje", "muestra", "escalado", "corte", "confeccion", "acabado"]);
  });
});

import {
  DIAS_ENTREGA_PRONTO,
  datosDeVariante,
  estadoEntrega,
  etapaActual,
  etapasDe,
  resumenTablero,
  terminadasDesde,
} from "./produccion-reglas";

describe("etapaActual", () => {
  it("es la primera etapa sin marcar como hecha", () => {
    expect(etapaActual({}, false)).toBe("corte");
    expect(etapaActual({ corte: "hecho" }, false)).toBe("confeccion");
    expect(etapaActual({ corte: "hecho", confeccion: "hecho" }, false)).toBe("acabado");
  });
  it("una etapa tercerizada sigue en curso: la prenda no volvió", () => {
    expect(etapaActual({ corte: "hecho", confeccion: "tercerizado" }, false)).toBe("confeccion");
  });
  it("todas hechas: lista para cerrar", () => {
    expect(etapaActual({ corte: "hecho", confeccion: "hecho", acabado: "hecho" }, false)).toBe("listo");
  });
  it("una muestra recorre otras etapas", () => {
    expect(etapaActual({}, true)).toBe("patronaje");
    expect(etapaActual({ patronaje: "hecho", muestra: "hecho", escalado: "hecho" }, true)).toBe("listo");
    expect(etapasDe(true)).toBe(ETAPAS_MUESTRA);
    expect(etapasDe(false)).toBe(ETAPAS_PRODUCCION);
  });
});

describe("estadoEntrega", () => {
  const hoy = "2026-09-19";
  it("sin fecha no opina", () => {
    expect(estadoEntrega(null, hoy)).toEqual({ tipo: "sin_fecha" });
  });
  it("una fecha pasada está vencida, con los días que lleva", () => {
    expect(estadoEntrega("2026-09-18", hoy)).toEqual({ tipo: "vencida", dias: 1 });
    expect(estadoEntrega("2026-09-09", hoy)).toEqual({ tipo: "vencida", dias: 10 });
  });
  it(`hoy y hasta ${DIAS_ENTREGA_PRONTO} días antes avisa «pronto»`, () => {
    expect(estadoEntrega("2026-09-19", hoy)).toEqual({ tipo: "pronto", dias: 0 });
    expect(estadoEntrega("2026-09-21", hoy)).toEqual({ tipo: "pronto", dias: 2 });
  });
  it("más allá es holgada", () => {
    expect(estadoEntrega("2026-09-22", hoy)).toEqual({ tipo: "holgada", dias: 3 });
  });
});

describe("datosDeVariante: cómo se nombra una prenda de la orden", () => {
  const talla = { valor: "L" };
  const color = { nombre: "Violeta", hex: "#7a5" };

  it("una variante sin sku y con código (el caso de casi todo el catálogo) muestra el código de la etiqueta", () => {
    const d = datosDeVariante({ sku: null, codigo: "POL-0004-VIO-L", talla, color });
    expect(d.sku).toBe("POL-0004-VIO-L");
    expect(d).toMatchObject({ talla: "L", color: "Violeta", colorHex: "#7a5" });
  });
  it("una variante vieja con sku y sin código cae al sku", () => {
    expect(datosDeVariante({ sku: "VES-SOFI-NEG-M", codigo: null }).sku).toBe("VES-SOFI-NEG-M");
  });
  it("si trae los dos, manda el código de la etiqueta", () => {
    expect(datosDeVariante({ sku: "VES-SOFI-NEG-M", codigo: "VES-0002-NEG-M" }).sku).toBe("VES-0002-NEG-M");
  });
  it("sin código ni sku queda vacío, no un aviso: el texto se usa en tooltips y búsquedas", () => {
    expect(datosDeVariante({ sku: null, codigo: null }).sku).toBe("");
  });
  it("una variante que no llegó no rompe la orden: todo vacío", () => {
    expect(datosDeVariante(null)).toEqual({ sku: "", talla: null, color: null, colorHex: null, colorCodigo: null });
    expect(datosDeVariante(undefined).sku).toBe("");
  });
  it("sin talla o sin color deja null, para que la matriz pinte «Única» / «Sin color»", () => {
    expect(datosDeVariante({ codigo: "X-1", talla: null, color: null })).toEqual({ sku: "X-1", talla: null, color: null, colorHex: null, colorCodigo: null });
  });
});

describe("resumenTablero", () => {
  const base = { estado: "en_proceso" as const, esMuestra: false, cantidadPlan: 10, fechaEntrega: null, precioVenta: 100, costoUnitario: 30 };
  const hoy = "2026-09-19";
  it("cuenta solo órdenes de producción abiertas: ni muestras, ni terminadas, ni anuladas", () => {
    const r = resumenTablero(
      [base, { ...base, esMuestra: true }, { ...base, estado: "terminada" }, { ...base, estado: "anulada" }, { ...base, cantidadPlan: 5 }],
      hoy
    );
    expect(r.enCurso).toBe(2);
    expect(r.prendas).toBe(15);
  });
  it("separa las entregas vencidas de las que vencen pronto", () => {
    const r = resumenTablero([{ ...base, fechaEntrega: "2026-09-10" }, { ...base, fechaEntrega: "2026-09-20" }, { ...base, fechaEntrega: "2026-10-30" }], hoy);
    expect(r.vencidas).toBe(1);
    expect(r.pronto).toBe(1);
  });
  it("el margen promedio ignora las órdenes sin precio o sin costo", () => {
    const r = resumenTablero([base, { ...base, precioVenta: 0 }, { ...base, costoUnitario: 0 }, { ...base, costoUnitario: 50 }], hoy);
    // Sin IGV: costo 30 sobre 100 deja el 64.6 %; costo 50, el 41 %.
    expect(r.margenPromedio).toBeCloseTo((0.646 + 0.41) / 2, 5);
  });
  it("sin nada con qué comparar, el margen es null", () => {
    expect(resumenTablero([], hoy).margenPromedio).toBeNull();
  });
});

describe("terminadasDesde: las prendas que entraron al stock, por día de Lima", () => {
  // Ejemplo inventado. `inventariadoEn` como lo manda la base: timestamptz en UTC (2026-10-14 01:00 UTC = 13 de octubre, 20:00 en Lima).
  const orden = (inventariadoEn: string | null, cantidadBuenas: number | null) => ({ inventariadoEn, cantidadBuenas });

  it("lo que entró a las 20:00 del 13 en Lima es del 13: no suma en «hoy» del 14", () => {
    const ordenes = [orden("2026-10-14T01:00:00.123456+00:00", 12), orden("2026-10-14T15:00:00+00:00", 5)];
    expect(terminadasDesde(ordenes, "2026-10-14")).toBe(5); // con el corte de UTC daba 17
    expect(terminadasDesde(ordenes, "2026-10-13")).toBe(17);
  });

  it("el borde de la ventana es la medianoche de Lima", () => {
    expect(terminadasDesde([orden("2026-10-08T04:59:00+00:00", 3)], "2026-10-08")).toBe(0); // 23:59 del 7 en Lima
    expect(terminadasDesde([orden("2026-10-08T05:00:00+00:00", 3)], "2026-10-08")).toBe(3); // 00:00 del 8 en Lima
  });

  it("una orden que no entró al stock, o sin buenas anotadas, no suma", () => {
    expect(terminadasDesde([orden(null, 4), orden("2026-10-14T15:00:00+00:00", null)], "2026-10-01")).toBe(0);
  });
});

describe("llevar las prendas a las tiendas (F8)", () => {
  it("arma el enlace a Mover con el Taller de origen y solo las líneas con prendas buenas", () => {
    expect(
      urlLlevarATiendas("taller-1", [
        { varianteId: "v1", cantidadBuenas: 12 },
        { varianteId: "v2", cantidadBuenas: 0 },
        { varianteId: "v3", cantidadBuenas: null },
        { varianteId: "v4", cantidadBuenas: 8 },
      ])
    ).toBe("/inventario/mover?origen=taller-1&lineas=v1:12,v4:8");
  });
  it("sin prendas buenas no hay nada que llevar", () => {
    expect(urlLlevarATiendas("t", [{ varianteId: "v1", cantidadBuenas: 0 }])).toBeNull();
    expect(urlLlevarATiendas("t", [])).toBeNull();
  });
  it("ida y vuelta: lo que se arma se lee igual", () => {
    const url = urlLlevarATiendas("t", [{ varianteId: "a-1", cantidadBuenas: 5 }, { varianteId: "b-2", cantidadBuenas: 7 }])!;
    expect(parsearLineasPrellenadas(new URL(url, "http://x").searchParams.get("lineas") ?? "")).toEqual([{ varianteId: "a-1", cantidad: 5 }, { varianteId: "b-2", cantidad: 7 }]);
  });
  it("un parámetro roto se ignora: sin cantidad, con decimales, negativa, vacío o repetido (se suma)", () => {
    expect(parsearLineasPrellenadas(undefined)).toEqual([]);
    expect(parsearLineasPrellenadas("")).toEqual([]);
    expect(parsearLineasPrellenadas("v1,v2:0,v3:-4,v4:2.5,:9,v5:x")).toEqual([]);
    expect(parsearLineasPrellenadas("v1:3,v1:4,v2:1")).toEqual([{ varianteId: "v1", cantidad: 7 }, { varianteId: "v2", cantidad: 1 }]);
  });
});

describe("esProducible (Resumen de Producción: qué se le ofrece a la líder para fabricar)", () => {
  const sano = { estado: "activo", estado_alta: "aprobado", es_prueba: false, categoria_id: "blusas" };
  const apagadas = new Set(["bolsas"]);

  it("un modelo activo, aprobado, real y de una familia que entra a los motores se ofrece", () => {
    expect(esProducible(sano, apagadas)).toBe(true);
  });
  it("un descontinuado no se produce (ADR-0270)", () => {
    expect(esProducible({ ...sano, estado: "descontinuado" }, apagadas)).toBe(false);
  });
  it("un alta pendiente de aprobación o rechazada todavía no es mercadería", () => {
    expect(esProducible({ ...sano, estado_alta: "pendiente" }, apagadas)).toBe(false);
    expect(esProducible({ ...sano, estado_alta: "rechazado" }, apagadas)).toBe(false);
  });
  it("un producto de prueba no se ofrece", () => {
    expect(esProducible({ ...sano, es_prueba: true }, apagadas)).toBe(false);
  });
  it("una bolsa (familia fuera de los motores, ADR-0377) no se ofrece, y una categoría hermana sí", () => {
    expect(esProducible({ ...sano, categoria_id: "bolsas" }, apagadas)).toBe(false);
    expect(esProducible({ ...sano, categoria_id: "polos" }, apagadas)).toBe(true);
  });
  it("lo que no se sabe sigue contando: sin categoría, o sin ninguna familia apagada leída, se ofrece", () => {
    expect(esProducible({ ...sano, categoria_id: null }, apagadas)).toBe(true);
    expect(esProducible({ ...sano, categoria_id: "bolsas" }, new Set())).toBe(true);
  });
  it("cualquiera de los motivos basta: un descontinuado de prueba y de bolsas sigue fuera", () => {
    expect(esProducible({ estado: "descontinuado", estado_alta: "pendiente", es_prueba: true, categoria_id: "bolsas" }, apagadas)).toBe(false);
  });
});

// ADR-0415 (recomendaciones de /chaos): hasta el doble de lo pedido por talla, y una entrega que no es anterior a hoy.

describe("la entrega no es anterior a hoy", () => {
  it("ayer o 1990 no; hoy, más adelante o en blanco sí", () => {
    const hoy = "2026-10-15";
    expect(problemaDeEntrega("1990-01-01", hoy)).toMatch(/no puede ser antes de hoy/);
    expect(problemaDeEntrega("2026-10-14", hoy)).not.toBeNull();
    for (const f of ["2026-10-15", "2026-11-01", ""]) expect(problemaDeEntrega(f, hoy)).toBeNull();
  });
});
