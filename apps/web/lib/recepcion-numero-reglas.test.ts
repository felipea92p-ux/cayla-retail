import { describe, expect, it } from "vitest";
import { abreAlElegir, conservaLaCifra } from "./recepcion-numero-reglas";

describe("cuándo se abre el número de una prenda (tarea 4 de las 30 de Recibir, 2026-11-14)", () => {
  it("elegir en la lista algo sin contar lo abre con mouse; lo contado no, y con el dedo no se abre solo", () => {
    expect(abreAlElegir({ pidio: false, contada: false, conMouse: true })).toBe(true);
    expect(abreAlElegir({ pidio: false, contada: true, conMouse: true })).toBe(false);
    expect(abreAlElegir({ pidio: false, contada: false, conMouse: false })).toBe(false);
    expect(abreAlElegir({ pidio: false, contada: true, conMouse: false })).toBe(false);
  });

  it("lo que se pidió abrir a propósito se abre siempre", () => {
    expect(abreAlElegir({ pidio: true, contada: true, conMouse: false })).toBe(true);
    expect(abreAlElegir({ pidio: true, contada: false, conMouse: true })).toBe(true);
  });
});

describe("conservaLaCifra: tocar la fila del modelo que estás contando no corta la cifra (Felipe 2026-11-14)", () => {
  // Con «4» a medio escribir, el clic en su propia fila le quitaba el cursor a la caja: se guardaba 4 y el «7» que seguía no entraba en ningún lado.
  it("la fila del modelo activo, con el botón principal y el número abierto, se queda con la caja", () => {
    expect(conservaLaCifra({ filaActiva: true, numeroAbierto: true, botonPrincipal: true })).toBe(true);
  });
  it("la fila de otro modelo sí deja el número: salir de la caja lo guarda, como siempre", () => {
    expect(conservaLaCifra({ filaActiva: false, numeroAbierto: true, botonPrincipal: true })).toBe(false);
  });
  it("con el número cerrado no hay cifra que cuidar: la fila se elige como siempre", () => {
    expect(conservaLaCifra({ filaActiva: true, numeroAbierto: false, botonPrincipal: true })).toBe(false);
  });
  it("el botón del medio o el derecho no cambian nada", () => {
    expect(conservaLaCifra({ filaActiva: true, numeroAbierto: true, botonPrincipal: false })).toBe(false);
  });
});
