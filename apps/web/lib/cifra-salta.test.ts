import { describe, expect, it } from "vitest";
import { piezasQueSaltan } from "./cifra-salta";

const leida = (antes: string | null, ahora: string) => piezasQueSaltan(antes, ahora).map((p) => p.texto).join("");
const saltan = (antes: string | null, ahora: string) => piezasQueSaltan(antes, ahora).filter((p) => p.salta).map((p) => `${p.viejo ?? "·"}${p.texto}`);

describe("piezasQueSaltan", () => {
  it("lo que se lee es siempre la cifra de ahora", () => {
    for (const [a, b] of [[null, "S/ 8,420.00"], ["S/ 8,420.00", "S/ 4,940.00"], ["S/ 12,000.00", "S/ 86.50"], ["62 %", "7 %"]] as const) expect(leida(a, b)).toBe(b);
  });

  it("al llegar saltan todos los dígitos y no se va ninguno", () => {
    expect(saltan(null, "S/ 86.50")).toEqual(["·8", "·6", "·5", "·0"]);
  });

  it("lo que comparten a la izquierda se queda quieto; desde ahí, cada dígito se lleva al de antes", () => {
    expect(saltan("S/ 8,420.00", "S/ 8,120.00")).toEqual(["41", "22", "00", "00", "00"]);
  });

  it("si pierde o gana dígitos compara desde la derecha, y nunca cambia un dígito por una coma", () => {
    expect(saltan("S/ 1,290.50", "S/ 412.00")).toEqual(["24", "91", "02", "50", "00"]);
    expect(saltan("S/ 860.00", "S/ 1,090.00")).toEqual(["·1", "80", "69", "00", "00", "00"]);
  });

  it("si no cambió nada, nada salta", () => {
    expect(saltan("S/ 412.00", "S/ 412.00")).toEqual([]);
  });

  it("los dos últimos salen después, y cada pieza tiene su clave", () => {
    const p = piezasQueSaltan(null, "S/ 1,290.50");
    expect(p.slice(-3).map((x) => x.turno)).toEqual([0, 1, 2]);
    expect(new Set(p.map((x) => x.clave)).size).toBe(p.length);
  });
});
