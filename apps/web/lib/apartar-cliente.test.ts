import { describe, expect, it } from "vitest";
import { detalleDelCliente, esperaDeBusqueda, formaDelCliente, sigueEnElPie } from "./apartar-cliente";

const base = { clientaId: null, clienteOk: false, editando: false, escribirDatos: false, sinFicha: null, nombres: "", apellidos: "" } as const;

describe("el cliente de Apartar, «buscar primero» (ADR-0720)", () => {
  it("de entrada, solo el buscador", () => {
    expect(formaDelCliente(base)).toBe("buscar");
  });

  it("con su ficha y los datos completos, una línea; con «Editar», los campos", () => {
    expect(formaDelCliente({ ...base, clientaId: "c1", clienteOk: true })).toBe("ficha");
    expect(formaDelCliente({ ...base, clientaId: "c1", clienteOk: true, editando: true })).toBe("escribir");
    // Una ficha a la que le falta algo (un solo nombre, sin apellidos) abre los campos para completarla.
    expect(formaDelCliente({ ...base, clientaId: "c1", clienteOk: false })).toBe("escribir");
  });

  it("sin ficha (se buscó y no está, o tocó «Escribe sus datos»), recién los campos", () => {
    expect(formaDelCliente({ ...base, sinFicha: "nada" })).toBe("escribir");
    expect(formaDelCliente({ ...base, sinFicha: "padron" })).toBe("escribir");
    expect(formaDelCliente({ ...base, escribirDatos: true })).toBe("escribir");
  });

  it("lo que ya estaba escrito no se esconde detrás del buscador", () => {
    expect(formaDelCliente({ ...base, nombres: "Teresa" })).toBe("escribir");
    expect(formaDelCliente({ ...base, nombres: "  " })).toBe("buscar");
  });

  it("busca solo al completar un DNI (8) o un celular (9); un 9 de 8 dígitos espera más", () => {
    expect(esperaDeBusqueda("4046911", true)).toBeNull();
    expect(esperaDeBusqueda("40469110", true)).toBe(450);
    expect(esperaDeBusqueda("98722233", true)).toBe(900);
    expect(esperaDeBusqueda("987 222 333", true)).toBe(300);
    // Sin la ficha de clientes solo se busca un DNI (al padrón): 9 dígitos no buscan.
    expect(esperaDeBusqueda("987222333", false)).toBeNull();
    expect(esperaDeBusqueda("98722233", false)).toBe(450);
  });

  it("el pie dice qué sigue y cuántos más, sin «·»", () => {
    expect(sigueEnElPie(["el cliente", "el adelanto", "si no viene a recoger", "quién atiende"])).toBe("Sigue: el cliente y 3 más.");
    expect(sigueEnElPie(["quién atiende"])).toBe("Sigue: quién atiende.");
    expect(sigueEnElPie([])).toBeNull();
  });

  it("la segunda línea del cliente: su celular, o su DNI, y la factura si la pidió", () => {
    expect(detalleDelCliente({ celular: "987222333", dni: "", comprobante: "boleta" })).toBe("Celular 987 222 333");
    expect(detalleDelCliente({ celular: "", dni: "40469110", comprobante: "boleta" })).toBe("DNI 40469110");
    expect(detalleDelCliente({ celular: "987222333", dni: "", comprobante: "factura" })).toBe("Celular 987 222 333, con factura");
    expect(detalleDelCliente({ celular: "", dni: "", comprobante: "boleta" })).toBeNull();
  });
});
