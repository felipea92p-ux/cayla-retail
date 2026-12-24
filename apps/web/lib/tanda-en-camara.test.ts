import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { serializarBorrador, sumarLectura, VERSION_BORRADOR, type BorradorDeBajada, type LineaBajada, type PrendaBajable } from "./bajada-reglas";
import { declararPila, ESTADO_REPETIDA_VACIO } from "./lectura-repetida";
import {
  comienzoDeTanda,
  hrefDeTanda,
  leerEnTanda,
  RUTA_BAJAR,
  textoDeListo,
  textoDeNoSumo,
  textoDeTandaPorComprobar,
  textoDeTandaRetomada,
} from "./tanda-en-camara";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const prenda = (n: number, sku: string, parcial: Partial<PrendaBajable> = {}): PrendaBajable => ({
  varianteId: id(n),
  sku,
  referencia: "Blusa lino",
  talla: "M",
  color: "Blanco",
  codigosBarras: [],
  fotoUrl: null,
  piso: 0,
  almacen: 2,
  almacenDisponible: 2,
  danado: 0,
  ...parcial,
});
const BLUSA = prenda(1, "BLU-M");
const FALDA = prenda(2, "FAL-S", { referencia: "Falda" });
const EN_CERO = prenda(3, "TOP-S", { almacen: 0, almacenDisponible: 0, piso: 1 });
const APARTADA = prenda(4, "VES-M", { almacenDisponible: 0 });
const PRENDAS = [BLUSA, FALDA, EN_CERO, APARTADA];

const AHORA = new Date("2026-12-23T16:00:00-05:00");
const borrador = (parcial: Partial<BorradorDeBajada> = {}): BorradorDeBajada => ({
  v: VERSION_BORRADOR,
  token: id(9),
  lineas: [{ varianteId: BLUSA.varianteId, cantidad: 2 }],
  creadoEn: "2026-12-23T10:32:00-05:00",
  ...parcial,
});

describe("con qué lista arranca la tanda", () => {
  it("sin nada guardado, vacía", () => {
    expect(comienzoDeTanda(null, AHORA, PRENDAS)).toEqual({ tipo: "nueva" });
    expect(comienzoDeTanda("{roto", AHORA, PRENDAS)).toEqual({ tipo: "nueva" });
  });

  it("una a medias se sigue, con SU token: nada escaneado antes se pierde", () => {
    const b = borrador();
    expect(comienzoDeTanda(serializarBorrador(b), AHORA, PRENDAS)).toEqual({ tipo: "sigue", borrador: b });
  });

  it("una enviada sin respuesta no se toca: primero se comprueba", () => {
    const enviadoEn = "2026-12-23T10:40:00-05:00";
    expect(comienzoDeTanda(serializarBorrador(borrador({ enviadoEn })), AHORA, PRENDAS)).toEqual({ tipo: "por_comprobar", enviadoEn });
  });
});

describe("cada lectura de la cámara", () => {
  it("la primera de una prenda suma", () => {
    expect(leerEnTanda("BLU-M", PRENDAS, [], ESTADO_REPETIDA_VACIO)).toMatchObject({ tipo: "lectura", lectura: { tipo: "suma", cantidadAhora: 1 } });
  });

  it("la misma otra vez pregunta, y mientras pregunta se ignora", () => {
    const lineas = sumarLectura([], BLUSA.varianteId);
    const pregunta = leerEnTanda("BLU-M", PRENDAS, lineas, ESTADO_REPETIDA_VACIO);
    expect(pregunta).toMatchObject({ tipo: "pregunta", prenda: BLUSA, repetida: { pregunta: { varianteId: BLUSA.varianteId, ignoradas: 0 } } });
    if (pregunta.tipo !== "pregunta") throw new Error("debía preguntar");
    expect(leerEnTanda("BLU-M", PRENDAS, lineas, pregunta.repetida)).toMatchObject({ tipo: "ignorada", repetida: { pregunta: { ignoradas: 1 } } });
  });

  it("con «Cambiar cantidad» esa prenda deja de preguntar", () => {
    const pilas = declararPila([], BLUSA.varianteId);
    expect(leerEnTanda("BLU-M", PRENDAS, sumarLectura([], BLUSA.varianteId), { pregunta: null, pilas })).toMatchObject({ tipo: "lectura", lectura: { tipo: "suma", cantidadAhora: 2 } });
  });

  it("al llegar a lo que hay no pregunta: dice que ya están todas", () => {
    const lineas: LineaBajada[] = [{ varianteId: BLUSA.varianteId, cantidad: 2 }];
    expect(leerEnTanda("BLU-M", PRENDAS, lineas, ESTADO_REPETIDA_VACIO)).toMatchObject({ tipo: "lectura", lectura: { tipo: "tope", disponible: 2 } });
  });

  it("lo que no se puede bajar no suma y dice por qué en una línea corta", () => {
    for (const codigo of ["NO-EXISTE", "TOP-S", "VES-M"]) {
      const paso = leerEnTanda(codigo, PRENDAS, [], ESTADO_REPETIDA_VACIO);
      if (paso.tipo !== "lectura") throw new Error("debía ser una lectura");
      expect(paso.lectura.tipo).not.toBe("suma");
      const texto = textoDeNoSumo(paso.lectura, "Tienda Trujillo");
      expect(texto.length).toBeGreaterThan(0);
      expect(texto.length).toBeLessThanOrEqual(64);
      expect(texto).not.toContain("·");
    }
  });
});

describe("lo que dice la bandeja", () => {
  it("el botón cuenta lo que llevas", () => {
    expect([0, 1, 12].map(textoDeListo)).toEqual(["Listo", "Listo, 1 prenda", "Listo, 12 prendas"]);
  });

  it("la tanda retomada dice su hora y cuántas trae", () => {
    expect(textoDeTandaRetomada(borrador())).toMatch(/^Sigues la tanda de las 10:32.*, con 2 prendas\.$/);
    expect(textoDeTandaPorComprobar("2026-12-23T10:40:00-05:00")).toMatch(/10:40.*Compruébala primero\.$/);
  });
});

describe("«Listo» llega a Bajar al piso con la tanda", () => {
  const WEB = join(__dirname, "..");

  it("el enlace pide seguir la tanda, y la prenda por resolver viaja aparte", () => {
    expect(hrefDeTanda()).toBe("/inventario/bajar?tanda=1");
    expect(hrefDeTanda(id(3))).toBe(`/inventario/bajar?tanda=1&en_mano=${id(3)}`);
  });

  it("la página que recibe existe y lee esos dos parámetros", () => {
    const pagina = readFileSync(join(WEB, "app/(app)", RUTA_BAJAR, "page.tsx"), "utf8");
    expect(pagina).toMatch(/params\.tanda\b/);
    expect(pagina).toMatch(/params\.en_mano\b/);
  });
});
