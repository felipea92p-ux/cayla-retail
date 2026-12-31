import { describe, expect, it } from "vitest";
import { alTocar, contadasAlRepartir, contraLoQueDijeron, esDensa, faltaDeLaPrenda, otrosColores, textoDeLlevar, tituloDelEnvio, tituloDicho } from "./recepcion-mesa-reglas";

describe("cuántas quedan contadas al escribir en una talla", () => {
  it("desde cero, lo contado es lo que suman las tallas", () => {
    expect(contadasAlRepartir({ contadas: 0, sumaAntes: 0, suma: 1 })).toBe(1);
    expect(contadasAlRepartir({ contadas: 11, sumaAntes: 11, suma: 12 })).toBe(12);
  });
  it("quitar una de una talla baja lo contado, y quitar la última lo deja en cero", () => {
    expect(contadasAlRepartir({ contadas: 12, sumaAntes: 12, suma: 11 })).toBe(11);
    expect(contadasAlRepartir({ contadas: 1, sumaAntes: 1, suma: 0 })).toBe(0);
  });
  it("un conteo viejo con solo su número no se pierde: queda hasta que las tallas lo alcancen", () => {
    expect(contadasAlRepartir({ contadas: 12, sumaAntes: 0, suma: 1 })).toBe(12);
    expect(contadasAlRepartir({ contadas: 12, sumaAntes: 11, suma: 12 })).toBe(12);
    // Ya son lo mismo: desde ahí manda la suma.
    expect(contadasAlRepartir({ contadas: 12, sumaAntes: 12, suma: 13 })).toBe(13);
  });
  it("de un salto por encima del número viejo, las tallas mandan", () => {
    expect(contadasAlRepartir({ contadas: 12, sumaAntes: 6, suma: 18 })).toBe(18);
  });
  it("al volver de corregir la talla o el color, nada cambia de cantidad", () => {
    expect(contadasAlRepartir({ contadas: 6, sumaAntes: 6, suma: 5, soloMover: true })).toBe(6);
    expect(contadasAlRepartir({ contadas: 6, sumaAntes: 5, suma: 7, soloMover: true })).toBe(6);
  });
});

describe("un toque en una talla", () => {
  it("suma y quita sin bajar de cero ni pasar de 999", () => {
    expect(alTocar(undefined, 1)).toBe("1");
    expect(alTocar("6", 12)).toBe("18");
    expect(alTocar("1", -1)).toBe("");
    expect(alTocar("", -1)).toBe("");
    expect(alTocar("995", 12)).toBe("999");
  });
});

describe("lo contado contra lo que dijeron", () => {
  it("cuadra, faltan o sobran; sin contar o sin aviso no dice nada", () => {
    expect(contraLoQueDijeron(12, 12)).toEqual({ cuadra: true, texto: "Cuadra" });
    expect(contraLoQueDijeron(9, 12)?.texto).toBe("Faltan 3");
    expect(contraLoQueDijeron(14, 12)?.texto).toBe("Sobran 2");
    expect(contraLoQueDijeron(0, 12)).toBeNull();
    expect(contraLoQueDijeron(5, null)).toBeNull();
  });
});

describe("qué falta y qué dice el botón", () => {
  const lista = { sale: 9, danadasPorDecir: false, costo: null, enDuda: false, precio: null };
  it("en el orden en que se ve: tallas, costo, precio", () => {
    expect(faltaDeLaPrenda({ ...lista, sale: 0, costo: "Falta el costo.", precio: "Falta el precio." })).toBe("tallas");
    expect(faltaDeLaPrenda({ ...lista, costo: "Falta el costo.", precio: "Falta el precio." })).toBe("costo");
    expect(faltaDeLaPrenda({ ...lista, precio: "Falta el precio." })).toBe("precio");
    expect(faltaDeLaPrenda(lista)).toBeNull();
  });
  it("un costo en duda se revisa antes, y las dañadas sin decir si tienen arreglo frenan todo", () => {
    expect(faltaDeLaPrenda({ ...lista, enDuda: true, costo: "Confirma lo que pagaste.", precio: "Falta el precio." })).toBe("duda");
    expect(faltaDeLaPrenda({ ...lista, sale: 0, danadasPorDecir: true })).toBe("danadas");
  });
  it("el botón dice las que entran a la venta; si todas vienen dañadas, las guarda aparte", () => {
    expect(textoDeLlevar(null, 9, 0)).toBe("Llevar 9 al stock");
    expect(textoDeLlevar(null, 9, 2)).toBe("Llevar 7 al stock");
    expect(textoDeLlevar(null, 1, 1)).toBe("Guardar 1 dañada");
    expect(textoDeLlevar(null, 3, 3)).toBe("Guardar 3 dañadas");
    expect(textoDeLlevar("costo", 9, 0)).toBe("Falta el costo");
  });
});

describe("la forma de la mesa", () => {
  it("con más de cuatro tallas la foto grande deja su lugar al tablero", () => {
    expect(esDensa(4)).toBe(false);
    expect(esDensa(5)).toBe(true);
  });
  it("los colores que no salieron: cinco a la vista y el resto contado", () => {
    const r = otrosColores(["a", "b", "c", "d", "e", "f", "g", "h"], new Set(["b"]), (x) => x);
    expect(r.aLaVista).toEqual(["a", "c", "d", "e", "f"]);
    expect(r.mas).toBe(2);
  });
  it("el título parte el mes para poder recortarlo", () => {
    const largo = () => "23 de diciembre";
    expect(tituloDelEnvio("2026-12-23", "2026-12-29", largo)).toEqual({ antes: "Envío del 23 de dic", resto: "iembre" });
    expect(tituloDelEnvio("2026-12-29", "2026-12-29", largo)).toEqual({ antes: "Envío de hoy", resto: "" });
    expect(tituloDelEnvio(null, "2026-12-29", largo)).toEqual({ antes: "Envío", resto: "" });
  });
});

describe("el título en una sola frase", () => {
  it("dice lo mismo que la mesa, sin partir el mes", () => {
    const largo = () => "23 de diciembre";
    expect(tituloDicho("2026-12-23", "2026-12-29", largo)).toBe("Envío del 23 de diciembre");
    expect(tituloDicho("2026-12-29", "2026-12-29", largo)).toBe("Envío de hoy");
    expect(tituloDicho(null, "2026-12-29", largo)).toBe("Envío");
  });
});
