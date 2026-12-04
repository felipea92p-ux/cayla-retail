import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { camposDelTraslado, idCampoLinea, problemaDeLinea, problemaDeLlegada, type EleccionTraslado, type LineaGuia } from "./traslado-nuevo-guia";
import { errorDeCampo, sePuedeConfirmar } from "./guia-campos";
import { enteroEscrito } from "./cantidad-escrita-reglas";
import { problemaDeCantidadDeLinea } from "./traslado-lineas-reglas";

const HOY = "2026-12-03";

/**
 * Lo que el envío rechazaba ANTES de tener la guía, copiado tal cual de `onSubmit` (2026-12-03) y escrito aparte a propósito: si alguien
 * cambia la guía o el formulario y deja de coincidir, esto lo ve. Devuelve el error de cada cosa, con las mismas frases.
 */
function loQueRechazabaElEnvio(e: EleccionTraslado): { listo: boolean; destino?: string; eta?: string; lineas: Record<number, string> } {
  const nuevos: { destino?: string; eta?: string; lineas: Record<number, string> } = { lineas: {} };
  if (!e.destinoId) nuevos.destino = "Elige a qué sede va el traslado.";
  if (!e.eta) nuevos.eta = "Indica cuándo esperas que llegue.";
  else if (e.eta.slice(0, 10) < e.hoy) nuevos.eta = "La llegada no puede ser antes de hoy.";
  e.lineas.forEach((l, i) => {
    const n = enteroEscrito(l.cantidad) ?? 0;
    if (!l.varianteId) nuevos.lineas[i] = "Elige la prenda, o quita esta línea.";
    else if (!(n > 0)) nuevos.lineas[i] = problemaDeCantidadDeLinea(l.cantidad) ?? "Escribe cuántas envías.";
  });
  const hayError = Boolean(nuevos.destino || nuevos.eta || Object.keys(nuevos.lineas).length);
  // El botón estaba apagado sin Responsable, y `onSubmit` salía antes de todo.
  return { listo: e.responsableListo && !hayError, ...nuevos };
}

const DESTINOS = ["", "sede-lima"];
const LLEGADAS = ["", "2026-12-02T18:00", "2026-12-03T00:00", "2026-12-10T09:30"];
const CANTIDADES = ["", "0", "1", "12", "1.5", "abc", "-2"];
const PRENDAS = ["", "v-1"];
const lineasDe = (...pares: [string, string][]): LineaGuia[] => pares.map(([varianteId, cantidad], i) => ({ clave: i * 7 + 3, varianteId, cantidad }));

function* escenarios(): Generator<EleccionTraslado> {
  for (const destinoId of DESTINOS)
    for (const eta of LLEGADAS)
      for (const responsableListo of [true, false])
        for (const varianteId of PRENDAS)
          for (const cantidad of CANTIDADES)
            for (const segunda of [null, ["v-2", "3"], ["", "1"], ["v-2", "x"]] as const) {
              const lineas = segunda ? lineasDe([varianteId, cantidad], [segunda[0], segunda[1]]) : lineasDe([varianteId, cantidad]);
              yield { destinoId, eta, hoy: HOY, lineas, responsableListo, responsableMotivo: responsableListo ? null : "Elige quién está de turno." };
            }
}

describe("camposDelTraslado: la guía no cambia qué se puede enviar", () => {
  it("se puede confirmar exactamente cuando el envío de antes lo dejaba pasar (todas las combinaciones)", () => {
    let vistos = 0;
    for (const e of escenarios()) {
      expect(sePuedeConfirmar(camposDelTraslado(e)), JSON.stringify(e)).toBe(loQueRechazabaElEnvio(e).listo);
      vistos++;
    }
    expect(vistos).toBeGreaterThan(400);
  });

  it("cada campo dice, al intentar enviar, la MISMA frase que el envío decía junto a él", () => {
    for (const e of escenarios()) {
      const campos = camposDelTraslado(e);
      const antes = loQueRechazabaElEnvio(e);
      expect(errorDeCampo(campos, "destino", true)).toBe(antes.destino ?? null);
      expect(errorDeCampo(campos, "eta", true)).toBe(antes.eta ?? null);
      e.lineas.forEach((l, i) => expect(errorDeCampo(campos, idCampoLinea(l.clave), true)).toBe(antes.lineas[i] ?? null));
      expect(errorDeCampo(campos, "responsable", true)).toBe(e.responsableListo ? null : "Elige quién está de turno.");
    }
  });

  it("todo es requerido, en el orden de la pantalla; la nota no entra", () => {
    const campos = camposDelTraslado({ destinoId: "", eta: "", hoy: HOY, lineas: lineasDe(["", "1"], ["", "1"]), responsableListo: false, responsableMotivo: null });
    expect(campos.map((c) => c.nombre)).toEqual(["Hacia", "Llega aproximadamente", "Prenda 1", "Prenda 2", "Responsable"]);
    expect(campos.every((c) => c.requerido && !c.sugerido)).toBe(true);
    expect(campos.find((c) => c.id === "responsable")?.pendiente).toBe("Elige quién envía.");
  });

  it("la línea se nombra por su lugar pero su id es su clave: al quitar la de arriba, el error sigue a su línea", () => {
    const antes = camposDelTraslado({ destinoId: "d", eta: "2026-12-04T10:00", hoy: HOY, lineas: [{ clave: 1, varianteId: "v", cantidad: "1" }, { clave: 2, varianteId: "", cantidad: "1" }], responsableListo: true, responsableMotivo: null });
    const despues = camposDelTraslado({ destinoId: "d", eta: "2026-12-04T10:00", hoy: HOY, lineas: [{ clave: 2, varianteId: "", cantidad: "1" }], responsableListo: true, responsableMotivo: null });
    expect(antes.find((c) => c.id === "linea-2")?.nombre).toBe("Prenda 2");
    expect(despues.find((c) => c.id === "linea-2")).toMatchObject({ nombre: "Prenda 1", hecho: false });
  });
});

describe("problemaDeLlegada y problemaDeLinea", () => {
  it("la llegada de hoy a cualquier hora sirve; la de ayer no", () => {
    expect(problemaDeLlegada("2026-12-03T00:00", HOY)).toBeNull();
    expect(problemaDeLlegada("2026-12-02T23:59", HOY)).toBe("La llegada no puede ser antes de hoy.");
    expect(problemaDeLlegada("", HOY)).toBe("Indica cuándo esperas que llegue.");
  });
  it("una cantidad mal escrita dice por qué; una vacía o en 0 pide cuántas", () => {
    expect(problemaDeLinea({ varianteId: "v", cantidad: "3" })).toBeNull();
    expect(problemaDeLinea({ varianteId: "v", cantidad: "" })).toBe("Escribe cuántas envías.");
    expect(problemaDeLinea({ varianteId: "v", cantidad: "0" })).toBe("Escribe cuántas envías.");
    expect(problemaDeLinea({ varianteId: "v", cantidad: "abc" })).toBe(problemaDeCantidadDeLinea("abc"));
    expect(problemaDeLinea({ varianteId: "", cantidad: "abc" })).toBe("Elige la prenda, o quita esta línea.");
  });
});

describe("el formulario usa esta guía", () => {
  const codigo = readFileSync(join(__dirname, "..", "components", "MoverMercaderiaFormV2.tsx"), "utf8");
  it("con las piezas de la guía y el botón que no se apaga por lo que falta", () => {
    expect(codigo).toContain("camposDelTraslado(");
    expect(codigo).toContain("useGuiaCampos(");
    expect(codigo).toContain("<PieGuia");
    expect(codigo).toContain("confirma={guia}");
    expect(codigo).not.toMatch(/disabled=\{[^}]*responsable\.listo/);
  });
  it("lo mal escrito de una cantidad se dice al salir de la caja, no a la primera letra", () => {
    expect(codigo).toContain("salioAlDejarlo(");
    expect(codigo).toContain("salioTrasCambiar(");
  });
});
