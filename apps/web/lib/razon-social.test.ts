import { describe, expect, it } from "vitest";
import { sinRazonSocial } from "./razon-social";

describe("sinRazonSocial", () => {
  it("quita la forma legal del final, con o sin puntos", () => {
    expect(sinRazonSocial("Confecciones Textiles Hermanos Quispe Mamani S.A.C.")).toBe("Confecciones Textiles Hermanos Quispe Mamani");
    expect(sinRazonSocial("Bordados Lima SAC")).toBe("Bordados Lima");
    expect(sinRazonSocial("Lavandería Industrial E.I.R.L.")).toBe("Lavandería Industrial");
    expect(sinRazonSocial("Estampados Sur EIRL")).toBe("Estampados Sur");
    expect(sinRazonSocial("Textil Andina S.R.L.")).toBe("Textil Andina");
    expect(sinRazonSocial("Hilos del Perú S.A.A.")).toBe("Hilos del Perú");
    expect(sinRazonSocial("Tintorería Real, S.A.")).toBe("Tintorería Real");
    expect(sinRazonSocial("Cierres Nacionales S. A. C.")).toBe("Cierres Nacionales");
  });

  it("no toca lo que no es una forma legal al final", () => {
    expect(sinRazonSocial("Confecciones Rosa")).toBe("Confecciones Rosa");
    expect(sinRazonSocial("Casa Sa")).toBe("Casa Sa");
    expect(sinRazonSocial("SAC Bordados")).toBe("SAC Bordados");
    expect(sinRazonSocial("Taller de Doña Elsa")).toBe("Taller de Doña Elsa");
    expect(sinRazonSocial("Confecciones del Norte")).toBe("Confecciones del Norte");
  });

  it("si el nombre es solo la forma legal, lo deja como está", () => {
    expect(sinRazonSocial("S.A.C.")).toBe("S.A.C.");
    expect(sinRazonSocial("  Bordados Lima SAC  ")).toBe("Bordados Lima");
  });
});
