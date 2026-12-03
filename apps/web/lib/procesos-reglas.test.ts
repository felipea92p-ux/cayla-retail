import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FASES } from "./orden-fases-reglas";
import { NOMBRE_MAXIMO, OTRO_PROCESO, argumentosDeProceso, despuesDeEnLaRuta, nombreComparable, nombreDeProcesoLimpio, problemaDelNombreALaVista, problemaDeNombreDeProceso, problemasDeProceso, procesoEnFrase, procesoRepetido, sePuedeApagar } from "./procesos-reglas";

// La pantalla dice lo mismo que `guardar_proceso_produccion` (20261029210000): mismos topes y mismo «repetido»; la base valida otra vez y manda.
const SQL = readFileSync(join(__dirname, "../../../supabase/migrations/20261029210000_produccion_catalogo_de_procesos.sql"), "utf8");

describe("catálogo de procesos: lo que la base rechaza, dicho antes", () => {
  it("los topes y los motivos existen en la migración", () => {
    expect(SQL).toContain(`length(v_nombre) > ${NOMBRE_MAXIMO}`);
    for (const h of ["proceso_nombre_invalido", "proceso_repetido", "proceso_sin_lugar", "proceso_espina", "proceso_solo_lider"]) expect(SQL, h).toContain(`hint = '${h}'`);
  });
  it("repetido es el mismo nombre sin tildes, mayúsculas ni signos; renombrarse a sí mismo no choca", () => {
    expect(nombreComparable("CONTROL FINAL!")).toBe(nombreComparable("Control final"));
    expect(problemaDeNombreDeProceso("pegar  CIERRE", FASES)).toBe("Ya hay un proceso que se llama «Pegar cierre».");
    expect(problemaDeNombreDeProceso("Pegar cierre", FASES, "pegar_cierre")).toBeNull();
    expect(problemaDeNombreDeProceso("  ", FASES)).toBe("Escribe el nombre del proceso.");
    expect(problemaDeNombreDeProceso("x".repeat(41), FASES)).toMatch(/hasta 40/);
    expect(problemaDeNombreDeProceso("Teñido en frío", FASES)).toBeNull();
  });
  it("«Otro proceso…» nunca choca con una clave real, y «va después de» es Costura si la orden la tiene", () => {
    expect(/^[a-z][a-z0-9_]{1,39}$/.test(OTRO_PROCESO)).toBe(false);
    expect(despuesDeEnLaRuta([{ clave: "corte", secuencia: 10 }, { clave: "costura", secuencia: 30 }, { clave: "planchado", secuencia: 65 }])).toBe("costura");
    expect(despuesDeEnLaRuta([{ clave: "corte", secuencia: 10 }, { clave: "acabado", secuencia: 60 }])).toBe("corte");
  });
  it("lo de la espina no se apaga; al editar no viaja el lugar y al crear no viaja la clave", () => {
    expect(sePuedeApagar(FASES.find((f) => f.clave === "costura")!)).toBe(false);
    expect(sePuedeApagar(FASES.find((f) => f.clave === "pegar_cierre")!)).toBe(true);
    const nuevo = { clave: null, nombre: " Teñido  en frío ", ayuda: "", quien: "servicio" as const, despuesDe: "costura" };
    expect(problemasDeProceso(nuevo)).toEqual([]);
    expect(argumentosDeProceso(nuevo)).toEqual({ p_nombre: "Teñido en frío", p_clave: null, p_despues_de: "costura", p_ayuda: null, p_quien_sugerido: "servicio", p_activo: null });
    expect(argumentosDeProceso({ ...nuevo, clave: "pegar_cierre", nombre: "Pegar cremallera" }, false).p_despues_de).toBeNull();
    expect(problemasDeProceso({ ...nuevo, despuesDe: "no_existe" }).map((p) => p.campo)).toEqual(["despues"]);
  });
});

describe("un proceso que otro líder dio de alta con la hoja abierta (caos #3, 2026-12-03)", () => {
  it("se reconoce por el motivo de la base, y por nada más", () => {
    expect(procesoRepetido({ message: "Ya hay un proceso que se llama «Vapor seco»", hint: "proceso_repetido" })).toBe(true);
    for (const hint of ["proceso_sin_lugar", "proceso_solo_lider", "proceso_nombre_invalido", undefined]) expect(procesoRepetido({ message: "x", hint }), String(hint)).toBe(false);
    expect(procesoRepetido(null)).toBe(false);
  });
  it("las dos hojas que dan de alta un proceso rehacen la página ante él: «Existe también» lo muestra con su «Usar» en vez de repetir el mismo error hasta recargar", () => {
    for (const archivo of ["components/proveedores-produccion/ProcesoModal.tsx", "components/orden-pagina/AgregarPasoModal.tsx"]) {
      const fuente = readFileSync(join(__dirname, "..", archivo), "utf8");
      expect(fuente, archivo).toMatch(/if \(procesoRepetido\([^)]*\)\) router\.refresh\(\);/);
    }
  });
});

describe("un carácter invisible pegado en el nombre (caos #6, 2026-12-03)", () => {
  // Un nulo pegado desde otro programa llegaba a la base y la pantalla mostraba «unsupported Unicode escape sequence · \u0000 cannot be converted to text».
  const INVISIBLES = [...Array.from({ length: 32 }, (_, i) => String.fromCharCode(i)), "\u007F"];
  const base = { clave: null, quien: "taller", despuesDe: "costura" } as const;

  it("el nombre y la explicación viajan sin el nulo ni otro invisible, con los espacios de siempre", () => {
    expect(nombreDeProcesoLimpio("Vapor\u0000seco")).toBe("Vaporseco");
    expect(nombreDeProcesoLimpio("  Vapor\t\n seco\u0007 ")).toBe("Vapor seco");
    expect(argumentosDeProceso({ ...base, nombre: "Vapor\u0000seco", ayuda: "a\u0000b" })).toMatchObject({ p_nombre: "Vaporseco", p_ayuda: "ab" });
    expect(argumentosDeProceso({ ...base, nombre: "Vapor seco", ayuda: "\u0000" }).p_ayuda).toBeNull();
  });

  it("ningún invisible llega a la base, esté donde esté", () => {
    for (const c of INVISIBLES)
      for (const nombre of [`${c}Vapor seco`, `Vapor${c}seco`, `Vapor seco${c}`]) {
        const args = argumentosDeProceso({ ...base, nombre, ayuda: `Qué${c}es` });
        expect(args.p_nombre, JSON.stringify(nombre)).not.toMatch(/[\u0000-\u001F\u007F]/);
        expect(args.p_ayuda, JSON.stringify(nombre)).not.toMatch(/[\u0000-\u001F\u007F]/);
      }
  });

  it("la pantalla mide lo mismo que viaja: solo invisibles es vacío, y un invisible no cuenta como letra", () => {
    expect(problemaDeNombreDeProceso("\u0000", FASES)).toBe("Escribe el nombre del proceso.");
    expect(problemaDeNombreDeProceso(`${"x".repeat(NOMBRE_MAXIMO)}\u0000`, FASES)).toBeNull();
    expect(problemasDeProceso({ ...base, nombre: "Vapor seco", ayuda: `${"x".repeat(160)}\u0000` }, FASES)).toEqual([]);
  });

  it("el aviso nombra el proceso escrito tal como se escribió, entre comillas; uno del catálogo va en minúscula, como siempre", () => {
    expect(procesoEnFrase("Vaporizado Caos", true)).toBe("«Vaporizado Caos»");
    expect(procesoEnFrase("  Vapor\u0000seco ", true)).toBe("«Vaporseco»");
    expect(procesoEnFrase("Pegar cierre", false)).toBe("pegar cierre");
  });

  it("«Otro proceso…» manda el nombre limpio y su tope sale de la regla, no de un 40 escrito a mano", () => {
    const fuente = readFileSync(join(__dirname, "..", "components/orden-pagina/AgregarPasoModal.tsx"), "utf8");
    expect(fuente).toMatch(/p_nombre: nombreLimpio\b/);
    expect(fuente).toMatch(/maxLength=\{NOMBRE_MAXIMO\}/);
    expect(fuente).not.toMatch(/maxLength=\{40\}/);
    expect(fuente).not.toMatch(/nombreMinuscula/);
  });
});

describe("el problema del nombre se dice una vez (milímetro 2026-12-03, «Poco texto a la vista» punto 4)", () => {
  // Con la hoja recién abierta, «Escribe el nombre del proceso.» salía bajo el campo y otra vez en el pie de la hoja (la frase de la guía), y tapaba lo que explica el campo.
  it("vacío (o solo invisibles), el campo no lo dice: lo dice la guía; con algo escrito, el campo dice su problema", () => {
    expect(problemaDelNombreALaVista("", "Escribe el nombre del proceso.")).toBeNull();
    expect(problemaDelNombreALaVista("   ", "Escribe el nombre del proceso.")).toBeNull();
    expect(problemaDelNombreALaVista("\u0000", "Escribe el nombre del proceso.")).toBeNull();
    expect(problemaDelNombreALaVista("Costura", "Ya hay un proceso que se llama «Costura».")).toBe("Ya hay un proceso que se llama «Costura».");
    expect(problemaDelNombreALaVista("Vapor seco", null)).toBeNull();
  });
  it("las dos hojas que dan de alta un proceso lo deciden con la misma regla, para el pie y para el tono", () => {
    for (const archivo of ["components/proveedores-produccion/ProcesoModal.tsx", "components/orden-pagina/AgregarPasoModal.tsx"]) {
      const fuente = readFileSync(join(__dirname, "..", archivo), "utf8");
      expect(fuente, archivo).toMatch(/problemaDelNombreALaVista\(/);
      expect(fuente, archivo).not.toMatch(/pie=\{problemaNombre \?\?/);
      expect(fuente, archivo).not.toMatch(/e\.nombre\.trim\(\) !== ""/);
    }
  });
});
