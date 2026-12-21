import { describe, expect, it } from "vitest";
import { armarBorrador, fechaDePapel, type EntradaDelBorrador } from "./guias-remision-borrador";

const BASE: EntradaDelBorrador = {
  numero: null,
  hoy: "2026-12-17",
  modalidad: "02",
  fecha: "2026-12-17",
  empresa: { ruc: "20605964550", razon_social: "CAYLA S.A.C." },
  partida: { sede: "Tienda AQP", direccion: "URB. CERCADO CAL. SIMON BOLIVAR 400", ubigeo: "040101", codigo: "0002" },
  llegada: { sede: "Tienda TRU", direccion: "URB. CHICAGO CAL. SINCHI ROCA 1043", ubigeo: "130101", codigo: "0001" },
  transportista: null,
  vehiculo: { placa: "ABC123", categoria_m1_l: false },
  conductor: { nombres: "Juan Vinicio", apellidos: "Gonzales Macedo", numero_documento: "47101979", licencia: "Q43101919" },
  lineas: [{ codigo: "ABR", descripcion: "Abrigos", cantidad: 1 }],
  prendas: 1,
  traslado: null,
  pesoKg: 0.3,
  bultos: 1,
  nota: null,
};

const valor = (filas: { rotulo: string; valor: string }[], rotulo: string) => filas.find((f) => f.rotulo === rotulo)?.valor;

describe("fechaDePapel", () => {
  it("dice la fecha como un papel de SUNAT, y «—» sin fecha", () => {
    expect(fechaDePapel("2026-12-17")).toBe("17/12/2026");
    expect(fechaDePapel(null)).toBe("—");
    expect(fechaDePapel("mañana")).toBe("—");
  });
});

describe("armarBorrador", () => {
  it("una guía nueva dice que el número sale al emitir; una que se corrige, su número", () => {
    expect(armarBorrador(BASE).numero).toBe("El número sale al emitir");
    expect(armarBorrador({ ...BASE, numero: "T003-1" }).numero).toBe("T003-1");
  });

  it("remitente y destinatario son la misma empresa (motivo 04), con su RUC, en una sola fila", () => {
    const b = armarBorrador(BASE);
    expect(valor(b.emisor, "Remitente y destinatario")).toBe("CAYLA S.A.C., RUC 20605964550");
    expect(valor(b.emisor, "Motivo")).toBe("Traslado entre establecimientos de la misma empresa");
  });

  it("los puntos de partida y llegada llevan su anexo, su dirección y su ubigeo", () => {
    const b = armarBorrador(BASE);
    expect(b.partida).toEqual([
      { rotulo: "Sede", valor: "Tienda AQP (anexo 0002)" },
      { rotulo: "Dirección", valor: "URB. CERCADO CAL. SIMON BOLIVAR 400" },
      { rotulo: "Ubigeo", valor: "040101" },
    ]);
  });

  it("en un vehículo de carga van placa, conductor y licencia", () => {
    const b = armarBorrador(BASE);
    expect(valor(b.transporte, "Modalidad")).toBe("Transporte privado");
    expect(valor(b.transporte, "Placa")).toBe("ABC123");
    expect(valor(b.transporte, "Conductor")).toBe("Juan Gonzales, DNI 47101979");
    expect(valor(b.transporte, "Licencia")).toBe("Q43101919");
    expect(valor(b.traslado, "Inicio del traslado")).toBe("17/12/2026");
  });

  it("elegido «Auto o moto», sin vehículo guardado, dice lo mismo (20261217224000)", () => {
    const b = armarBorrador({ ...BASE, vehiculo: null, conductor: null, autoOMoto: true });
    expect(valor(b.transporte, "Vehículo")).toBe("Auto o moto (categoría M1 o L)");
    expect(valor(b.transporte, "Placa y conductor")).toBe("No van en un auto o una moto");
  });
  it("en un auto o una moto NO van placa ni conductor, igual que lo que se manda a SUNAT (T003-1)", () => {
    const b = armarBorrador({ ...BASE, vehiculo: { placa: "P1C358", categoria_m1_l: true } });
    expect(valor(b.transporte, "Vehículo")).toBe("Auto o moto (categoría M1 o L)");
    expect(valor(b.transporte, "Placa y conductor")).toBe("No van en un auto o una moto");
    expect(valor(b.transporte, "Placa")).toBeUndefined();
    expect(valor(b.transporte, "Conductor")).toBeUndefined();
    expect(JSON.stringify(b)).not.toContain("P1C358");
  });

  it("en transporte público va la empresa que lleva la caja y la fecha de entrega", () => {
    const b = armarBorrador({ ...BASE, modalidad: "01", vehiculo: null, conductor: null, transportista: { ruc: "20512528458", razon_social: "MARVISUR" } });
    expect(valor(b.transporte, "Modalidad")).toBe("Transporte público");
    expect(valor(b.transporte, "Transportista")).toBe("MARVISUR");
    expect(valor(b.transporte, "RUC")).toBe("20512528458");
    expect(valor(b.traslado, "Entrega al transportista")).toBe("17/12/2026");
  });

  it("las líneas se numeran en orden; las de un traslado sin detalle se dicen en una frase", () => {
    const b = armarBorrador({ ...BASE, lineas: [{ codigo: "ABR", descripcion: "Abrigos", cantidad: 3 }, { codigo: null, descripcion: "Blusas", cantidad: 2 }] });
    expect(b.bienes).toEqual([
      { n: 1, codigo: "ABR", descripcion: "Abrigos", unidad: "Unidad", cantidad: 3 },
      { n: 2, codigo: "—", descripcion: "Blusas", unidad: "Unidad", cantidad: 2 },
    ]);
    expect(b.bienesEnFrase).toBeNull();
    const t = armarBorrador({ ...BASE, lineas: null, prendas: 18, traslado: 1413 });
    expect(t.bienes).toEqual([]);
    expect(t.bienesEnFrase).toBe("18 prendas del traslado 1413, una línea por modelo, color y talla.");
    expect(valor(t.traslado, "Traslado del ERP")).toBe("N.º 1413");
  });

  it("lo que falta dice «—», nunca se inventa", () => {
    const b = armarBorrador({ ...BASE, empresa: null, partida: { sede: null, direccion: null, ubigeo: null, codigo: null }, vehiculo: null, pesoKg: null, bultos: Number.NaN, fecha: null });
    expect(valor(b.emisor, "Remitente y destinatario")).toBe("—");
    expect(b.partida.every((f) => f.valor === "—")).toBe(true);
    expect(valor(b.transporte, "Vehículo")).toBe("—");
    expect(valor(b.traslado, "Peso bruto")).toBe("—");
    expect(valor(b.traslado, "Bultos")).toBe("—");
    expect(valor(b.traslado, "Inicio del traslado")).toBe("—");
  });

  it("la nota solo aparece si se escribió algo", () => {
    expect(armarBorrador(BASE).nota).toBeNull();
    expect(armarBorrador({ ...BASE, nota: "   " }).nota).toBeNull();
    expect(armarBorrador({ ...BASE, nota: " Caja 1 de 2 " }).nota).toBe("Caja 1 de 2");
  });
});
