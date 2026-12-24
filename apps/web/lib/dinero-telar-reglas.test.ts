import { describe, expect, it } from "vitest";
import type { CuentaDinero } from "./cuentas-dinero-reglas";
import { solesDos } from "./gastos-reglas";
import { avisoCajaFuerte, avisoCajon, diasSinDepositar, chipsDondeEsta, colorDeGrupo, cuentasDelAlcance, detalleCajon, GRUPOS_DE_LA_EMPRESA, gruposDelAlcance, movimientosDeLaEmpresa, preguntaDeDinero, respuestaCuadrar, escalaDeCuenta, orilloDeDinero, grupoDe, gruposDeDinero, montoConSigno, nombreSinElLugar, ultimoDepositoDe } from "./dinero-telar-reglas";
import { tienesPulso } from "./dinero-pulso-reglas";

const cuenta = (p: Partial<CuentaDinero> & Pick<CuentaDinero, "id" | "nombre" | "tipo">): CuentaDinero => ({
  cuentaContable: "104", ubicacionId: null, ubicacionNombre: null, numero: null, saldo: 0, archivada: false, soloDestino: false,
  cajaId: null, cajaAbierta: false, saldoDesde: null, ultimaConciliacion: null, ultimoAbono: null, orden: 0, ...p,
});
// La historia de la maqueta (jueves 15 de octubre): cada sol en su grupo.
const CUENTAS: CuentaDinero[] = [
  cuenta({ id: "bcp", nombre: "BCP", tipo: "banco", saldo: 18300, ultimaConciliacion: "2026-10-14" }),
  cuenta({ id: "ibk", nombre: "Interbank", tipo: "banco", saldo: 9830 }),
  cuenta({ id: "izi", nombre: "Por depositar Izipay", tipo: "por_abonar", saldo: 2140 }),
  cuenta({ id: "rendir", nombre: "Efectivo entregado al líder", tipo: "por_rendir", saldo: 0 }),
  cuenta({ id: "cTRU", nombre: "Cajón · TRU", tipo: "cajon", ubicacionId: "tru", saldo: 500 }),
  cuenta({ id: "fTRU", nombre: "Caja fuerte · TRU", tipo: "caja_fuerte", ubicacionId: "tru", saldo: 6200 }),
  cuenta({ id: "cAQP", nombre: "Cajón · AQP", tipo: "cajon", ubicacionId: "aqp", saldo: null }),
  cuenta({ id: "fAQP", nombre: "Caja fuerte · AQP", tipo: "caja_fuerte", ubicacionId: "aqp", saldo: 3900 }),
  cuenta({ id: "ffTAL", nombre: "Fondo fijo · Taller", tipo: "cajon", ubicacionId: "tal", saldo: 150 }),
  cuenta({ id: "visa", nombre: "Visa BCP", tipo: "tarjeta_credito", saldo: -2300 }),
  cuenta({ id: "vieja", nombre: "Banco cerrado", tipo: "banco", saldo: 0, archivada: true }),
];
const SEDES = [
  { id: "tru", nombre: "Trujillo" },
  { id: "aqp", nombre: "Arequipa" },
  { id: "lim", nombre: "Lima" },
  { id: "tal", nombre: "Taller" },
];
const HOY = "2026-10-15";
const plano = (t: string) => t.replace(/\s/g, " ");

describe("grupoDe", () => {
  it("el cajón y la caja fuerte van a su sede; bancos y lo del líder, a CAYLA entera; las máquinas, en camino; la tarjeta no va en ninguno", () => {
    expect(grupoDe({ tipo: "cajon", ubicacionId: "tru" })).toBe("tru");
    expect(grupoDe({ tipo: "caja_fuerte", ubicacionId: "aqp" })).toBe("aqp");
    expect(grupoDe({ tipo: "banco", ubicacionId: null })).toBe("empresa");
    expect(grupoDe({ tipo: "por_rendir", ubicacionId: null })).toBe("empresa");
    expect(grupoDe({ tipo: "por_abonar", ubicacionId: null })).toBe("camino");
    expect(grupoDe({ tipo: "tarjeta_credito", ubicacionId: null })).toBeNull();
  });
});

describe("escalaDeCuenta", () => {
  it("es una línea recta: la que más tiene llega a 1 y un cuarto de la plata se ve como un cuarto", () => {
    expect(escalaDeCuenta(18300, 18300)).toBe(1);
    expect(escalaDeCuenta(4575, 18300)).toBe(0.25);
    expect(escalaDeCuenta(500, 20000)).toBe(0.025); // S/ 500 junto a S/ 20,000: una astilla, y es verdad
  });
  it("lo que pesa es proporcional: el doble de plata es el doble de barra (con raíz cuadrada no lo era)", () => {
    expect(escalaDeCuenta(2000, 10000)! * 2).toBeCloseTo(escalaDeCuenta(4000, 10000)!, 10);
  });
  it("en cero o en negativo no hay barra, y con un saldo que no se ve no hay nada que medir", () => {
    expect(escalaDeCuenta(0, 18300)).toBe(0);
    expect(escalaDeCuenta(-50, 18300)).toBe(0);
    expect(escalaDeCuenta(10, 0)).toBe(0);
    expect(escalaDeCuenta(null, 18300)).toBeNull();
  });
  it("nunca pasa de 1, aunque la cuenta sea más grande que el máximo que se le dio", () => {
    expect(escalaDeCuenta(25000, 18300)).toBe(1);
  });
});

describe("montoConSigno", () => {
  it("escribe el negativo con el menos de verdad y siempre igual; el cero no lleva signo", () => {
    expect(montoConSigno(1141)).toBe(solesDos(1141));
    expect(montoConSigno(-24000)).toBe(`−${solesDos(24000)}`);
    expect(montoConSigno(-950.4)).toBe(`−${solesDos(950.4)}`);
    expect(montoConSigno(0)).toBe(solesDos(0));
    expect(montoConSigno(-0.003)).toBe(solesDos(0)); // un negativo que redondea a cero no se escribe «−S/ 0.00»
    expect(montoConSigno(-0.3)).toBe(`−${solesDos(0.3)}`);
    expect(solesDos(1234.5)).toBe("S/\u00a01,234.50");
  });
});

describe("nombreSinElLugar", () => {
  it("quita el lugar que ya dice el título del grupo", () => {
    expect(nombreSinElLugar("Caja Operativa · Tienda AQP", "Tienda AQP")).toBe("Caja Operativa");
    expect(nombreSinElLugar("Fondo fijo · Taller", "Taller")).toBe("Fondo fijo");
  });
  it("deja el nombre como está si el lugar no va al final tras « · », o si no queda nada", () => {
    expect(nombreSinElLugar("Cajón · TRU", "Trujillo")).toBe("Cajón · TRU");
    expect(nombreSinElLugar("BCP Empresa", "Empresa")).toBe("BCP Empresa");
    expect(nombreSinElLugar("Taller · Mi caja", "Taller")).toBe("Taller · Mi caja");
    expect(nombreSinElLugar(" · Taller", "Taller")).toBe(" · Taller");
  });
});

describe("gruposDeDinero", () => {
  it("con todas: un grupo por sede con cuentas, en el orden de las sedes, y después la empresa y En camino", () => {
    const r = gruposDeDinero(CUENTAS, SEDES, null, HOY);
    expect(r.map((x) => [x.clave, x.titulo, x.total])).toEqual([
      ["tru", "Trujillo", 6700],
      ["aqp", "Arequipa", 3900],
      ["tal", "Taller", 150],
      ["empresa", "Empresa", 28130],
      ["camino", "En camino", 2140],
    ]);
    // Lima no tiene cuentas: no sale. La tarjeta y lo archivado no salen.
    expect(r.flatMap((x) => x.filas.map((f) => f.id))).not.toContain("visa");
    expect(r.flatMap((x) => x.filas.map((f) => f.id))).not.toContain("vieja");
  });
  it("el saldo que no se ve no suma, marca el grupo y deja la fila sin escala", () => {
    const aqp = gruposDeDinero(CUENTAS, SEDES, null, HOY).find((x) => x.clave === "aqp")!;
    expect(aqp.ocultos).toBe(true);
    expect(aqp.filas.find((f) => f.id === "cAQP")!.escala).toBeNull();
  });
  it("con una sede: solo su grupo, aunque esté vacía, con la nota que lo dice", () => {
    expect(gruposDeDinero(CUENTAS, SEDES, "tru", HOY).map((x) => x.clave)).toEqual(["tru"]);
    const lim = gruposDeDinero(CUENTAS, SEDES, "lim", HOY);
    expect(lim).toHaveLength(1);
    expect(lim[0].filas).toEqual([]);
    expect(lim[0].nota).toContain("Todavía no tiene");
  });
  it("la escala se mide contra la cuenta con más plata de TODA la empresa, también con una sede elegida", () => {
    const tru = gruposDeDinero(CUENTAS, SEDES, "tru", HOY)[0];
    expect(tru.filas.find((f) => f.id === "fTRU")!.escala).toBe(escalaDeCuenta(6200, 18300));
  });
  it("cada grupo lleva su lugar en la lista de sedes, el mismo con todas las sedes que con una sola; la empresa y En camino no tienen", () => {
    const todas = gruposDeDinero(CUENTAS, SEDES, null, HOY);
    expect(todas.map((x) => [x.clave, x.posicion])).toEqual([["tru", 0], ["aqp", 1], ["tal", 3], ["empresa", -1], ["camino", -1]]);
    expect(gruposDeDinero(CUENTAS, SEDES, "aqp", HOY)[0]!.posicion).toBe(1);
  });
  it("cada banco trae su insignia de conciliación", () => {
    const emp = gruposDeDinero(CUENTAS, SEDES, null, HOY).find((x) => x.clave === "empresa")!;
    expect(emp.filas.find((f) => f.id === "bcp")!.insignia?.texto).toContain("conciliada");
    expect(emp.filas.find((f) => f.id === "ibk")!.insignia?.texto).toBe("sin conciliar");
  });
});

// «Empresa» y «Todas» no son lo mismo (Felipe 2026-10-28): todas es toda la plata, repartida por sede; la empresa, solo la parte que no es de ninguna sede.
describe("la empresa no es «todas»", () => {
  it("el alcance de la barra: una sede, la empresa o todas; la empresa gana sobre una sede que no se pidió", () => {
    expect(gruposDelAlcance(null, false)).toBeNull();
    expect(gruposDelAlcance("tru", false)).toEqual(["tru"]);
    expect(gruposDelAlcance(null, true)).toEqual(GRUPOS_DE_LA_EMPRESA);
    expect(GRUPOS_DE_LA_EMPRESA).toEqual(["empresa", "camino"]);
  });
  it("con la empresa: solo CAYLA y lo que viene en camino, sin ninguna caja de las tiendas", () => {
    const r = gruposDeDinero(CUENTAS, SEDES, gruposDelAlcance(null, true), HOY);
    expect(r.map((x) => [x.clave, x.titulo, x.total])).toEqual([
      ["empresa", "Empresa", 28130],
      ["camino", "En camino", 2140],
    ]);
    const ids = r.flatMap((x) => x.filas.map((f) => f.id));
    for (const caja of ["cTRU", "fTRU", "cAQP", "fAQP", "ffTAL"]) expect(ids).not.toContain(caja);
  });
  it("«todas» sigue trayendo lo mismo que la empresa MÁS cada sede: la empresa es una de sus partes, no su sinónimo", () => {
    const todas = gruposDeDinero(CUENTAS, SEDES, null, HOY);
    const empresa = gruposDeDinero(CUENTAS, SEDES, gruposDelAlcance(null, true), HOY);
    expect(todas.length).toBeGreaterThan(empresa.length);
    expect(todas.filter((g) => GRUPOS_DE_LA_EMPRESA.includes(g.clave))).toEqual(empresa);
    expect(todas.map((g) => g.clave)).toEqual(expect.arrayContaining(["tru", "aqp", "tal"]));
  });
  it("con la empresa, un grupo sin cuentas no sale (ni «En camino» vacío); con una sede pedida sola, sí", () => {
    const sinCamino = CUENTAS.filter((c) => c.tipo !== "por_abonar");
    expect(gruposDeDinero(sinCamino, SEDES, GRUPOS_DE_LA_EMPRESA, HOY).map((g) => g.clave)).toEqual(["empresa"]);
    expect(gruposDeDinero([], SEDES, GRUPOS_DE_LA_EMPRESA, HOY)).toEqual([]);
    expect(gruposDeDinero([], SEDES, "lim", HOY)).toHaveLength(1);
  });
  it("«tienes»: con la empresa suma sus bancos, lo del líder y lo que viene en camino, y dice la deuda de la tarjeta; con una sede, solo lo suyo", () => {
    const empresa = tienesPulso(cuentasDelAlcance(CUENTAS, GRUPOS_DE_LA_EMPRESA), null);
    expect(empresa.total).toBe(18300 + 9830 + 2140);
    expect(empresa.tarjeta).toBe(2300);
    expect(empresa.partes.map((p) => p.clave)).toEqual(["bancos", "camino", "efectivo"]);
    const tru = tienesPulso(cuentasDelAlcance(CUENTAS, ["tru"]), null);
    expect(tru.total).toBe(6700);
    expect(tru.tarjeta).toBe(0);
    // Todas: todo, con lo que dice la empresa dentro.
    const todas = tienesPulso(cuentasDelAlcance(CUENTAS, null), null);
    expect(todas.total).toBe(empresa.total + 6700 + 3900 + 150);
  });
  it("los movimientos de la empresa: los que meten o sacan plata de una cuenta suya, también si ya se archivó; pasar del cajón a la caja fuerte de la misma tienda, no", () => {
    const mov = (id: string, origenId: string | null, destinoId: string | null) => ({ id, origenId, destinoId });
    const MOVS = [
      mov("deposito", "cTRU", "bcp"),
      mov("aporte", null, "ibk"),
      mov("retiro", "ibk", null),
      mov("maquina", "izi", "bcp"),
      mov("a-la-fuerte", "cTRU", "fTRU"),
      mov("sin-cuentas", null, null),
      mov("del-banco-viejo", "vieja", "cTRU"),
    ];
    expect(movimientosDeLaEmpresa(MOVS, CUENTAS).map((m) => m.id)).toEqual(["deposito", "aporte", "retiro", "maquina", "del-banco-viejo"]);
  });
});

describe("gruposDeDinero · el nombre de cada fila", () => {
  it("dentro de la tarjeta de su sede, la fila no repite el lugar; fuera de ella, lo conserva", () => {
    const cs = [
      cuenta({ id: "c1", nombre: "Caja Operativa · Trujillo", tipo: "cajon", ubicacionId: "tru", saldo: 100 }),
      cuenta({ id: "b1", nombre: "BCP Empresa", tipo: "banco", saldo: 900 }),
    ];
    const g = gruposDeDinero(cs, SEDES, null, HOY);
    expect(g.find((x) => x.clave === "tru")!.filas.map((f) => f.nombre)).toEqual(["Caja Operativa"]);
    expect(g.find((x) => x.clave === "empresa")!.filas.map((f) => f.nombre)).toEqual(["BCP Empresa"]);
  });
});

describe("gruposDeDinero · el detalle", () => {
  it("cada fila lleva lo que dice quien llama, y nada si no dice", () => {
    const r = gruposDeDinero(CUENTAS, SEDES, "tru", HOY, { explicar: (c) => (c.tipo === "cajon" ? "Caja abierta hoy" : null) })[0];
    expect(r.filas.map((f) => f.detalle)).toEqual(["Caja abierta hoy", null]);
    expect(gruposDeDinero(CUENTAS, SEDES, "tru", HOY)[0].filas.every((f) => f.detalle === null)).toBe(true);
  });
});

describe("orilloDeDinero", () => {
  it("suma por sede; lo en camino y los bancos van a empresa; la tarjeta no cuenta", () => {
    expect(orilloDeDinero(CUENTAS)).toEqual({ tru: 6700, aqp: 3900, tal: 150, empresa: 30270 });
  });
  it("lo de las compradoras no suma en ninguna sede (ADR-0754)", () => {
    const fondo = cuenta({ id: "fondo", nombre: "Fondo · Micaela", tipo: "fondo", saldo: 285 });
    expect(orilloDeDinero([...CUENTAS, fondo])).toEqual(orilloDeDinero(CUENTAS));
  });
  it("la suma del orillo es todo lo que tiene CAYLA, sin la tarjeta", () => {
    const total = Object.values(orilloDeDinero(CUENTAS)).reduce((a, b) => a + b, 0);
    expect(total).toBe(18300 + 9830 + 2140 + 500 + 6200 + 3900 + 150);
  });
});

const dep = (origenId: string, fecha: string, estado: "vigente" | "anulado" = "vigente") => ({ tipo: "deposito" as const, origenId, fecha, estado });

describe("ultimoDepositoDe y avisoCajaFuerte", () => {
  const MOVS = [dep("fTRU", "2026-10-13"), dep("fTRU", "2026-10-09"), dep("fAQP", "2026-10-09"), dep("fAQP", "2026-10-14", "anulado"), { ...dep("fAQP", "2026-10-15"), tipo: "entre_cuentas" as const }];
  it("toma el depósito vigente más reciente que salió de esa cuenta; ni el anulado ni otro tipo cuentan", () => {
    expect(ultimoDepositoDe("fTRU", MOVS)).toBe("2026-10-13");
    expect(ultimoDepositoDe("fAQP", MOVS)).toBe("2026-10-09");
    expect(ultimoDepositoDe("nada", MOVS)).toBeNull();
  });
  it("avisa en ámbar pasados 3 días; antes, en verde; sin depósitos, lo dice", () => {
    expect(avisoCajaFuerte({ id: "fAQP", tipo: "caja_fuerte", saldo: 3900 }, MOVS, HOY, null)).toEqual({ texto: "6 días sin depositar", tono: "ambar" });
    expect(avisoCajaFuerte({ id: "fTRU", tipo: "caja_fuerte", saldo: 6200 }, MOVS, HOY, null)).toEqual({ texto: "depositada hace 2 días", tono: "verde" });
    expect(avisoCajaFuerte({ id: "fTRU", tipo: "caja_fuerte", saldo: 6200 }, MOVS, "2026-10-13", null)).toEqual({ texto: "depositada hoy", tono: "verde" });
    expect(avisoCajaFuerte({ id: "fLIM", tipo: "caja_fuerte", saldo: 50 }, MOVS, HOY, null)).toEqual({ texto: "sin depósitos registrados", tono: "pizarra" });
  });
  it("con la lista recortada, el depósito que quedó fuera no se lee como «sin depósitos» (tarea 157)", () => {
    // Lo leído empieza el 10-10: el único depósito vigente de Arequipa (10-09) quedó fuera.
    const recortada = MOVS.filter((m) => m.fecha >= "2026-10-10");
    const aqp = { id: "fAQP", tipo: "caja_fuerte" as const, saldo: 3900 };
    expect(avisoCajaFuerte(aqp, recortada, HOY, "2026-10-10")).toEqual({ texto: "5 días o más sin depositar", tono: "ambar" });
    // Control: la misma lista declarada entera diría lo falso.
    expect(avisoCajaFuerte(aqp, recortada, HOY, null)).toEqual({ texto: "sin depósitos registrados", tono: "pizarra" });
    // Con poco leído no se sabe si pasó el plazo: dice desde cuándo, sin color de alarma.
    expect(avisoCajaFuerte(aqp, recortada, HOY, "2026-10-13")).toEqual({ texto: "sin depósitos desde el martes 13", tono: "pizarra" });
    // Un depósito dentro de lo leído manda, aunque la lista venga recortada.
    expect(avisoCajaFuerte({ id: "fTRU", tipo: "caja_fuerte", saldo: 6200 }, recortada, HOY, "2026-10-10")).toEqual({ texto: "depositada hace 2 días", tono: "verde" });
    expect(diasSinDepositar("fAQP", recortada, HOY, "2026-10-10")).toBe(5);
    expect(diasSinDepositar("fAQP", recortada, HOY, null)).toBeNull();
  });
  it("una caja fuerte vacía u oculta, o un cajón, no avisa", () => {
    expect(avisoCajaFuerte({ id: "fAQP", tipo: "caja_fuerte", saldo: 0 }, MOVS, HOY, null)).toBeNull();
    expect(avisoCajaFuerte({ id: "fAQP", tipo: "caja_fuerte", saldo: null }, MOVS, HOY, null)).toBeNull();
    expect(avisoCajaFuerte({ id: "cTRU", tipo: "cajon", saldo: 500 }, MOVS, HOY, null)).toBeNull();
  });
  it("el aviso llega a la fila cuando la cuenta no trae insignia propia", () => {
    const tru = gruposDeDinero(CUENTAS, SEDES, "tru", HOY, { avisar: (c) => avisoCajaFuerte(c, MOVS, HOY, null) })[0];
    expect(tru.filas.find((f) => f.id === "fTRU")!.insignia).toEqual({ texto: "depositada hace 2 días", tono: "verde" });
  });
});

describe("detalleCajon", () => {
  // Los montos llevan un espacio duro tras «S/» (no se parten en dos líneas): se comparan con espacios comunes.
  const plano = (t: string | null) => t?.replace(/\s/g, " ") ?? null;
  const ABIERTA = { abierta: true, abiertaEn: "2026-10-15T14:58:00Z", ventasEfectivo: 1180, egresos: 40, depositos: 0, cerradaEn: null };
  it("abierta: desde qué hora (en Lima), cuánto vendió en efectivo y cuánto salió", () => {
    expect(plano(detalleCajon(ABIERTA, false))).toBe("Abierta desde las 09:58 · vendió S/ 1,180.00 en efectivo · salieron S/ 40.00");
    expect(plano(detalleCajon({ ...ABIERTA, egresos: 0 }, false))).toBe("Abierta desde las 09:58 · vendió S/ 1,180.00 en efectivo");
  });
  it("cerrada: desde cuándo; el Taller: fondo fijo; sin fila: nada", () => {
    expect(detalleCajon({ ...ABIERTA, abierta: false, cerradaEn: "2026-10-14T23:30:00Z" }, false)).toBe("Caja cerrada desde el miércoles 14");
    expect(detalleCajon(undefined, true)).toBe("Fondo fijo para gastos chicos");
    expect(detalleCajon(undefined, false)).toBeNull();
  });
});

describe("colorDeGrupo", () => {
  const TELAR = [
    { clave: "tru", color: "tru" as const },
    { clave: "tal", color: "tal" as const },
    { clave: "alm", color: "otra" as const },
  ];
  it("el hilo de la sede en la barra; la empresa (o sin sede), el de la empresa; lo en camino y lo desconocido, a media voz", () => {
    expect(colorDeGrupo("tru", TELAR)).toBe("var(--color-sede-tru)");
    expect(colorDeGrupo("tal", TELAR)).toBe("var(--color-sede-tal)");
    expect(colorDeGrupo(null, TELAR)).toBe("var(--color-sede-emp)");
    expect(colorDeGrupo("empresa", TELAR)).toBe("var(--color-sede-emp)");
    expect(colorDeGrupo("camino", TELAR)).toContain("var(--color-pizarra) 55%");
    expect(colorDeGrupo("alm", TELAR)).toBe("var(--color-taupe)");
    expect(colorDeGrupo("nadie", TELAR)).toBe("var(--color-taupe)");
  });
});

describe("la respuesta de cada cara", () => {
  it("la pregunta nombra la sede, y Cuadrar es siempre de CAYLA entera", () => {
    expect(preguntaDeDinero("donde", null)).toBe("¿Cuánta plata tienes hoy?");
    expect(preguntaDeDinero("donde", "Trujillo")).toBe("¿Cuánta plata tiene Trujillo hoy?");
    expect(preguntaDeDinero("debes", null)).toBe("¿Cuánto debes?");
    expect(preguntaDeDinero("debes", "Taller")).toBe("¿Cuánto debe Taller?");
    expect(preguntaDeDinero("donde", "la empresa")).toBe("¿Cuánta plata tiene la empresa hoy?");
    expect(preguntaDeDinero("cuadrar", "Trujillo")).toBe("¿Cuánto dicen tus bancos?");
  });
  it("Dónde está: dónde está la plata, la tarjeta aparte y si algo no se ve", () => {
    const chips = chipsDondeEsta({ partes: [{ clave: "bancos", titulo: "En los bancos", monto: 28130 }, { clave: "camino", titulo: "En camino (tarjeta por abonar)", monto: 2140 }], tarjeta: 2300, compradoras: 0, debesCompradoras: 0, ocultas: true });
    expect(chips.map((c) => [plano(c.texto), c.tono])).toEqual([
      ["En los bancos S/ 28,130", "pizarra"],
      ["En camino S/ 2,140", "pizarra"],
      ["Debes S/ 2,300 en la tarjeta", "ambar"],
      ["El cajón abierto lo ve quien cierra la caja", "apagado"],
    ]);
  });
  it("Dónde está: lo de las compradoras se dice aparte, y si gastaron de más, la deuda también", () => {
    const chips = chipsDondeEsta({ partes: [], tarjeta: 0, compradoras: 12500, debesCompradoras: 40, ocultas: false });
    expect(chips.map((c) => [plano(c.texto), c.tono])).toEqual([
      ["Aparte: S/ 12,500 con las compradoras", "neutro"],
      ["Les debes S/ 40 a las compradoras", "ambar"],
    ]);
  });
  it("Cuadrar: lo que suman los bancos y lo que falta revisar; sin bancos, no hay cifra", () => {
    const c = (tipo: "banco" | "por_abonar" | "tarjeta_credito", saldoHoy: number, pendientes: number, ultimaFecha: string | null = null, ultimaDiferencia: number | null = null) => ({ tipo, saldoHoy, pendientes, ultimaFecha, ultimaDiferencia });
    expect(respuestaCuadrar([c("banco", 18300, 1), c("banco", 9830, 4), c("por_abonar", 2140, 2)])).toEqual({
      valor: 28130,
      chips: [
        { texto: "5 líneas por revisar", tono: "ambar" },
        { texto: "0 de 2 coinciden con el banco", tono: "pizarra" },
      ],
    });
    expect(respuestaCuadrar([c("por_abonar", 50, 0)])).toEqual({ valor: null, chips: [] });
  });
  it("Cuadrar: el verde exige saldo anotado, sin diferencia y sin pendientes en todas las cuentas, también la tarjeta", () => {
    const c = (tipo: "banco" | "tarjeta_credito", pendientes: number, ultimaFecha: string | null, ultimaDiferencia: number | null) => ({ tipo, saldoHoy: 100, pendientes, ultimaFecha, ultimaDiferencia });
    const HOY = "2026-11-08";
    // Sin saldo anotado, aunque no quede nada por revisar.
    expect(respuestaCuadrar([c("banco", 0, null, null)]).chips).toEqual([{ texto: "0 de 1 coinciden con el banco", tono: "pizarra" }]);
    // Saldo anotado que no coincide.
    expect(respuestaCuadrar([c("banco", 0, HOY, -60)]).chips).toEqual([{ texto: "0 de 1 coinciden con el banco", tono: "ambar" }]);
    // Coincide, pero entraron líneas nuevas: sigue diciendo cuántas.
    expect(respuestaCuadrar([c("banco", 3, HOY, 0)]).chips).toEqual([
      { texto: "3 líneas por revisar", tono: "ambar" },
      { texto: "1 de 1 coincide con el banco", tono: "pizarra" },
    ]);
    // La tarjeta sin saldo anotado impide el verde.
    expect(respuestaCuadrar([c("banco", 0, HOY, 0), c("tarjeta_credito", 0, null, null)]).chips).toEqual([{ texto: "1 de 2 coincide con el banco", tono: "pizarra" }]);
    // Las tres cosas en todas: recién ahí.
    expect(respuestaCuadrar([c("banco", 0, HOY, 0), c("tarjeta_credito", 0, HOY, 0)]).chips).toEqual([{ texto: "2 de 2 coinciden con el banco", tono: "verde" }]);
  });
});

describe("avisoCajon: el estado del cajón en su fila", () => {
  const efectivo = [
    { ubicacionId: "tru", abierta: true },
    { ubicacionId: "aqp", abierta: false },
  ];
  it("abierta ahora o cerrada, según la caja de su tienda", () => {
    expect(avisoCajon({ tipo: "cajon", ubicacionId: "tru" }, efectivo, false)).toEqual({ texto: "Abierta ahora", tono: "verde" });
    expect(avisoCajon({ tipo: "cajon", ubicacionId: "aqp" }, efectivo, false)).toEqual({ texto: "Cerrada", tono: "pizarra" });
  });
  it("no inventa nada: el Taller, una tienda sin efectivo leído o una cuenta que no es cajón no dicen estado", () => {
    expect(avisoCajon({ tipo: "cajon", ubicacionId: "tal" }, efectivo, true)).toBeNull();
    expect(avisoCajon({ tipo: "cajon", ubicacionId: "lim" }, efectivo, false)).toBeNull();
    expect(avisoCajon({ tipo: "banco", ubicacionId: null }, efectivo, false)).toBeNull();
  });
});
