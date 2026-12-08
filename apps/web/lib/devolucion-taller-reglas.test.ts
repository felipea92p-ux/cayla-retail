import { describe, expect, it } from "vitest";
import {
  destinosDeUnaCaja,
  intentoDeDevolucion,
  detalleDePrenda,
  leerPorDevolver,
  lineasParaDevolver,
  modelosPorDevolver,
  nombreDePrenda,
  problemaDeCantidades,
  textoDevolver,
  type PorDevolver,
} from "./devolucion-taller-reglas";

const blusa: PorDevolver = {
  varianteId: "v1",
  productoId: "p1",
  referencia: "Blusa Aurora",
  talla: "M",
  color: "Rojo",
  colorHex: "#c00",
  taller: "Taller",
  almacen: 6,
  puede: 4,
  aPrueba: 3,
  vence: "2027-03-08",
  vencen: 4,
};
const diaMes = (iso: string) => (iso === "2027-03-08" ? "8 mar" : iso);

describe("leerPorDevolver", () => {
  it("lee la forma de la base", () => {
    const [p] = leerPorDevolver([
      { variante_id: "v1", producto_id: "p1", referencia: "Blusa Aurora", talla: "M", color: "Rojo", color_hex: "#c00", taller: "Taller", almacen: 6, puede: 4, a_prueba: 3, vence: "2027-03-08", vencen: 4 },
    ])!;
    expect(p).toEqual(blusa);
  });
  it("algo que no es una lista no se lee (la pantalla dice «no se pudo leer»)", () => {
    expect(leerPorDevolver({ error: "x" })).toBeNull();
    expect(leerPorDevolver(null)).toBeNull();
  });
});

describe("cómo se dice", () => {
  it("el nombre es la prenda dicha de la casa: color y talla si los tiene", () => {
    expect(nombreDePrenda(blusa)).toBe("Blusa Aurora, rojo, talla M");
    expect(nombreDePrenda({ ...blusa, talla: null, color: null })).toBe("Blusa Aurora");
  });
  it("cuántas se pueden y hasta cuándo; si no vencen todas juntas, cuántas vencen primero", () => {
    expect(detalleDePrenda(blusa, diaMes)).toBe("Puedes devolver 4, hasta el 8 mar");
    expect(detalleDePrenda({ ...blusa, vencen: 2 }, diaMes)).toBe("Puedes devolver 4, 2 hasta el 8 mar");
    expect(detalleDePrenda({ ...blusa, puede: 1, vencen: 1 }, diaMes)).toBe("Puedes devolver 1, hasta el 8 mar");
  });
  it("el botón cuenta las prendas", () => {
    expect(textoDevolver(0)).toBe("Devolver al Taller");
    expect(textoDevolver(1)).toBe("Devolver 1 prenda");
    expect(textoDevolver(5)).toBe("Devolver 5 prendas");
  });
});

describe("lo que se manda", () => {
  it("solo las líneas con un entero mayor que cero", () => {
    expect(lineasParaDevolver({ v1: "2", v2: "", v3: "0", v4: "1.5", v5: "x" })).toEqual([{ variante_id: "v1", cantidad: 2 }]);
  });
  it("más de lo que se puede, o algo que no es un entero, se dice en palabras", () => {
    expect(problemaDeCantidades({ v1: "5" }, [blusa])).toBe("De Blusa Aurora, rojo, talla M puedes devolver 4, no 5.");
    expect(problemaDeCantidades({ v1: "1.5" }, [blusa])).toBe("En Blusa Aurora, rojo, talla M escribe un número entero.");
    expect(problemaDeCantidades({ v1: "4" }, [blusa])).toBeNull();
    expect(problemaDeCantidades({ v1: "" }, [blusa])).toBeNull();
  });
});

describe("una sola puerta de vuelta al Taller", () => {
  const sedes = [
    { id: "tru", tipo: "tienda" },
    { id: "lima", tipo: "tienda" },
    { id: "taller", tipo: "taller" },
  ];
  it("una tienda no le manda una caja común al Taller", () => {
    expect(destinosDeUnaCaja(sedes, { id: "tru", tipo: "tienda" }).map((s) => s.id)).toEqual(["lima"]);
  });
  it("el Taller sí manda a las tiendas", () => {
    expect(destinosDeUnaCaja(sedes, { id: "taller", tipo: "taller" }).map((s) => s.id)).toEqual(["tru", "lima"]);
  });
});

describe("un modelo por caja", () => {
  it("junta las prendas de un modelo, suma lo que se puede y toma su primer vencimiento", () => {
    const m = modelosPorDevolver([
      blusa,
      { ...blusa, varianteId: "v2", talla: "S", puede: 2, aPrueba: 0, vence: "2027-03-01" },
      { ...blusa, varianteId: "v9", productoId: "p2", referencia: "Abrigo Luna", puede: 1, aPrueba: 1, vence: "2027-03-20" },
    ]);
    expect(m.map((x) => [x.referencia, x.puede, x.aPrueba, x.vence, x.prendas.length])).toEqual([
      ["Blusa Aurora", 6, 3, "2027-03-01", 2],
      ["Abrigo Luna", 1, 1, "2027-03-20", 1],
    ]);
  });
});

describe("un intento de devolver lleva su marca y su llegada juntas", () => {
  it("el mismo intento repite las dos (reintentar tras una respuesta perdida devuelve la misma caja)", () => {
    const ahora = new Date("2026-12-08T21:00:00Z");
    const a = intentoDeDevolucion(ahora, () => "t-1");
    expect(a).toEqual({ token: "t-1", llegada: "2026-12-09T21:00:00.000Z" });
    // Un reintento usa el MISMO objeto: nada se recalcula aunque pase el tiempo.
    expect(intentoDeDevolucion(new Date("2026-12-08T21:05:00Z"), () => "t-2")).not.toEqual(a);
  });
  it("un intento nuevo cambia las dos a la vez", () => {
    const b = intentoDeDevolucion(new Date("2026-12-08T21:05:00Z"), () => "t-2");
    expect(b).toEqual({ token: "t-2", llegada: "2026-12-09T21:05:00.000Z" });
  });
});
