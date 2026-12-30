import { describe, expect, it } from "vitest";
import {
  antesDeCerrar,
  camposDeCerrar,
  causaDeTodas,
  causasParaTodo,
  cifrasDeLaCaja,
  conLoQueNoLlego,
  conRespuesta,
  costosQueYaTenia,
  faltantesDe,
  filasDeDiferencia,
  filasQueYaSeContaron,
  idCostoDeLaFila,
  pideCosto,
  ponerLoMismo,
  respuestaDe,
  sinContarDeLaGuia,
  textoDeCerrar,
  textoDeLaDiferencia,
} from "./recepcion-cierre-reglas";
import { decisionInicial, deQuienLlego, faltaParaCerrar, leerConteosDelEnvio, lineasParaCerrar, type DecisionCierre, type LineaParaContar } from "./recepcion-conteo-reglas";
import type { LineaEnvio } from "./recepcion-envio-reglas";
import { agruparLineas } from "./recepcion-grupos-reglas";
import { categoriasDelEnvio, nombreDeParada } from "./recepcion-modelos-reglas";

const VESTIDOS = { id: "c-ves", nombre: "Vestidos", prefijo: "VES", familia: "vestidos" };
const KANTU = { id: "m-kantu", nombre: "Kantu" };
const SUR = { id: "p-sur", nombre: "Confecciones del Sur" };
const TALLAS = [{ variante_id: "v1", talla: "M", color: "Negro", cantidad: 4, danadas: 0 }];

const linea = (id: string, enviado: number, extra: Partial<LineaEnvio> = {}): LineaEnvio => ({
  id, orden: { id: "o1", numero: "OC-000001" }, posicion: 1, proveedor: SUR, categoria: VESTIDOS, marca: KANTU, descripcion: null, enviado, costoUnitario: 30, compraItemId: null,
  precioVentaSugerido: null, prendaElegida: null, rasgos: [], precioVistoAfuera: null, ...extra,
});
const elegida = (id: string, nombre: string) => ({ descripcion: nombre, prendaElegida: { productoId: id, nombre, codigo: null } });
type Cuerpo = { contadas: number; separado?: unknown; en_stock?: number; version?: number; costos_prendas?: unknown; costo_unitario?: number | null };
const leer = (o: Record<string, unknown>) => leerConteosDelEnvio({ despacho_id: "d1", conteos: [{ separado: { prendas: [], nuevas: [] }, en_stock: 0, version: 1, ...o }] })?.conteos[0] ?? null;

function deLaGuia(l: LineaEnvio, c: Cuerpo | null = null): LineaParaContar {
  return { clave: `item:${l.id}`, linea: l, conteo: c ? leer({ despacho_item_id: l.id, ...c }) : null, categoria: l.categoria, marca: l.marca, proveedor: l.proveedor, dijeron: l.enviado };
}
function fueraDeLaGuia(n: number, c: Cuerpo, o: Partial<LineaParaContar> = {}): LineaParaContar {
  return { clave: `extra:${n}`, linea: null, conteo: leer({ extra_posicion: n, ...c }), categoria: VESTIDOS, marca: KANTU, proveedor: SUR, dijeron: null, ...o };
}
const prenda = (id: string, nombre: string, cantidad: number, variantes: unknown = null) => ({ prendas: [{ producto_id: id, nombre, cantidad, variantes }], nuevas: [] });

const decisiones = (lineas: readonly LineaParaContar[], sinAviso = false): Record<string, DecisionCierre> => Object.fromEntries(lineas.map((l) => [l.clave, decisionInicial(l, sinAviso)]));
const filasDe = (lineas: readonly LineaParaContar[], sinAviso = false) => filasDeDiferencia(lineas, { sinAviso, costoInicial: (l) => decisionInicial(l, sinAviso).costo });
const armar = (lineas: readonly LineaParaContar[], d: Record<string, DecisionCierre>, o: { sinAviso?: boolean; responsable?: boolean } = {}) => ({
  lineas, filas: filasDe(lineas, o.sinAviso), decisiones: d, sinAviso: o.sinAviso ?? false, responsable: o.responsable ?? true, deQuien: o.sinAviso ? deQuienLlego(lineas) : [],
});

describe("si la caja quedó vacía, lo que nadie contó no llegó", () => {
  const ls = [deLaGuia(linea("a", 5, elegida("p1", "Vestido Sofía"))), deLaGuia(linea("b", 4, elegida("p2", "Vestido Lima")), { contadas: 4 })];

  it("una línea de la guía sin contar se ve en 0, con versión 0, y solo esa se guarda antes de cerrar", () => {
    const v = conLoQueNoLlego(ls);
    expect(v[0].conteo).toMatchObject({ contadas: 0, version: 0, despachoItemId: "a" });
    expect(v[1]).toBe(ls[1]);
    expect(sinContarDeLaGuia(ls).map((l) => l.clave)).toEqual(["item:a"]);
    expect(sinContarDeLaGuia(v)).toEqual([]);
  });

  it("la fila que otra persona contó desde otro aparato no se pone en 0: se dice cuál es", () => {
    const sinContar = sinContarDeLaGuia(ls);
    const en = (o: Record<string, unknown>) => [leer({ despacho_item_id: "a", ...o })!];
    // Alguien contó 5 después de que esta pantalla leyó la lista: ponerla en 0 le borraba el conteo.
    expect(filasQueYaSeContaron(sinContar, en({ contadas: 5 })).map((l) => l.clave)).toEqual(["item:a"]);
    // También si ya tiene prendas en el stock, aunque lo contado se haya corregido.
    expect(filasQueYaSeContaron(sinContar, en({ contadas: 0, en_stock: 2 })).map((l) => l.clave)).toEqual(["item:a"]);
    // En 0 y sin nada en el stock es lo mismo que se iba a guardar: no frena. Lo de otra fila tampoco.
    expect(filasQueYaSeContaron(sinContar, en({ contadas: 0 }))).toEqual([]);
    expect(filasQueYaSeContaron(sinContar, [leer({ despacho_item_id: "b", contadas: 4 })!])).toEqual([]);
    expect(filasQueYaSeContaron(sinContar, [])).toEqual([]);
  });

  it("sale como faltante, con lo que dijeron", () => {
    const [f, ...resto] = filasDe(conLoQueNoLlego(ls));
    expect(resto).toEqual([]);
    expect(f).toMatchObject({ tipo: "faltante", cantidad: 5, dijeron: 5, nombre: "Vestido Sofía", marca: "Kantu", productoId: "p1", claves: ["item:a"], pidenCosto: [] });
    expect(textoDeLaDiferencia(f)).toBe("Faltan 5 de 5");
  });
});

describe("antes de cerrar", () => {
  const categorias = (ls: LineaParaContar[]) => categoriasDelEnvio(agruparLineas(ls));

  it("primero se lleva al stock lo contado con sus tallas", () => {
    const ls = [deLaGuia(linea("a", 5, elegida("p1", "Vestido Sofía"))), deLaGuia(linea("b", 4, elegida("p2", "Vestido Lima")), { contadas: 4, separado: prenda("p2", "Vestido Lima", 4, TALLAS) })];
    expect(antesDeCerrar(categorias(ls), nombreDeParada)).toMatchObject({ que: "llevar", nombre: "Vestido Lima" });
  });

  it("lo que se contó sin sus tallas no frena: queda por terminar (Felipe 2026-10-27)", () => {
    expect(antesDeCerrar(categorias([deLaGuia(linea("b", 4, elegida("p2", "Vestido Lima")), { contadas: 4, separado: prenda("p2", "Vestido Lima", 4) })]), nombreDeParada)).toBeNull();
  });

  it("lo que vino «por definir» sin contar pide decir qué es: la base no le guarda ni un 0", () => {
    const porDefinir = linea("x", 3, { categoria: { id: "", nombre: "Por definir", prefijo: null, familia: null }, marca: null, descripcion: "Algo nuevo" });
    expect(antesDeCerrar(categorias([deLaGuia(porDefinir)]), nombreDeParada)?.que).toBe("decir");
  });
});

describe("lo que no cuadró, fila por fila", () => {
  it("primero lo que falta y después lo de más", () => {
    const f = filasDe([deLaGuia(linea("a", 4, elegida("p1", "Vestido Sofía")), { contadas: 6 }), deLaGuia(linea("b", 4, elegida("p2", "Vestido Lima")), { contadas: 3 })]);
    expect(f.map((x) => [x.nombre, textoDeLaDiferencia(x)])).toEqual([["Vestido Lima", "Falta 1 de 4"], ["Vestido Sofía", "Sobran 2"]]);
  });

  it("lo que nadie anunció se llama por su prenda y pide su costo si no se sabe", () => {
    const l = fueraDeLaGuia(1, { contadas: 2, separado: prenda("p7", "Top Rayo", 2) });
    const [f] = filasDe([l]);
    expect(f).toMatchObject({ tipo: "sobrante", dijeron: null, nombre: "Top Rayo", productoId: "p7", pidenCosto: ["extra:1"] });
    expect(textoDeLaDiferencia(f)).toBe("2 que no venían");
    expect(textoDeLaDiferencia({ ...f, cantidad: 1 })).toBe("1 que no venía");
    expect(filasDe([fueraDeLaGuia(1, { contadas: 2, separado: prenda("p7", "Top Rayo", 2), costo_unitario: 18 })])[0].pidenCosto).toEqual([]);
  });

  it("varias prendas en la misma línea de fuera se dicen por su categoría", () => {
    const dos = { prendas: [...prenda("p7", "Top Rayo", 1).prendas, ...prenda("p8", "Top Ola", 1).prendas], nuevas: [] };
    expect(filasDe([fueraDeLaGuia(1, { contadas: 2, separado: dos })])[0]).toMatchObject({ nombre: "Vestidos", productoId: null });
  });

  it("sin aviso no hay con qué comparar: nada falta ni sobra", () => {
    expect(filasDe([fueraDeLaGuia(1, { contadas: 9 })], true)).toEqual([]);
  });

  it("la reposición solo se ofrece si el proveedor debe algo de esa categoría y marca", () => {
    const ls = [deLaGuia(linea("a", 4), { contadas: 6 })];
    const deudas = [{ proveedorId: SUR.id, categoriaId: VESTIDOS.id, marcaId: KANTU.id, pendiente: 2, costoUnitario: 30 }];
    const causas = (d: typeof deudas | null) => filasDeDiferencia(ls, { sinAviso: false, deudas: d })[0].opciones.map((o) => o.valor);
    expect(causas(null)).toEqual(["regalo", "cobra_aparte", "proxima_compra", "otro"]);
    expect(causas(deudas)).toContain("reposicion_faltante");
  });
});

describe("contestar «¿Qué pasó?»", () => {
  const ls = [
    deLaGuia(linea("a", 4, elegida("p1", "Vestido Sofía")), { contadas: 1 }),
    deLaGuia(linea("b", 4, elegida("p2", "Vestido Lima")), { contadas: 0 }),
    deLaGuia(linea("c", 4, elegida("p3", "Vestido Sol")), { contadas: 2 }),
    deLaGuia(linea("d", 4, elegida("p4", "Vestido Mar")), { contadas: 5 }),
  ];
  const filas = filasDe(ls);

  it("lo contestado queda en todas las líneas de la fila, sin tocar las demás", () => {
    const dos = [deLaGuia(linea("a", 4, elegida("p1", "Vestido Sofía")), { contadas: 1 }), deLaGuia(linea("a2", 4, elegida("p1", "Vestido Sofía")), { contadas: 3 })];
    const [f] = filasDe(dos);
    expect(f).toMatchObject({ cantidad: 4, dijeron: 8, claves: ["item:a", "item:a2"] });
    const d = conRespuesta(decisiones(dos), f, { causa: "otro", nota: "La caja llegó abierta" });
    expect(d["item:a"]).toMatchObject({ faltanteCausa: "otro", sobranteCausa: null, nota: "La caja llegó abierta", costo: "30.00" });
    expect(d["item:a2"]).toMatchObject({ faltanteCausa: "otro", nota: "La caja llegó abierta" });
    expect(respuestaDe(f, d)).toEqual({ causa: "otro", nota: "La caja llegó abierta" });
  });

  it("«Poner lo mismo» llena lo que falta y no toca lo de más; «Otro» no se ofrece", () => {
    expect(faltantesDe(filas)).toHaveLength(3);
    expect(causasParaTodo(filas).map((o) => o.valor)).toEqual(["no_vino", "se_perdio", "otra_sede"]);
    const d = ponerLoMismo(decisiones(ls), filas, "no_vino");
    expect(causaDeTodas(filas, d)).toBe("no_vino");
    expect(d["item:d"].sobranteCausa).toBeNull();
    expect(causaDeTodas(filas, conRespuesta(d, filas[0], { causa: "otra_sede" }))).toBeNull();
    expect(causaDeTodas(filas, decisiones(ls))).toBeNull();
  });
});

describe("el botón y la guía dicen lo mismo que exige la base", () => {
  const ls = [deLaGuia(linea("a", 4, elegida("p1", "Vestido Sofía")), { contadas: 1 }), fueraDeLaGuia(1, { contadas: 2, separado: prenda("p7", "Top Rayo", 2) })];
  const vacio = decisiones(ls);
  const [falta, sobra] = filasDe(ls);
  const conCausas = conRespuesta(conRespuesta(vacio, falta, { causa: "no_vino" }), sobra, { causa: "cobra_aparte" });
  const listo = conRespuesta(conCausas, sobra, { costo: "18.50" });

  it("pide, en orden: qué pasó, el costo, de quién llegó y quién cierra", () => {
    expect(textoDeCerrar(armar(ls, vacio))).toBe("Di qué pasó");
    expect(textoDeCerrar(armar([ls[0]], vacio))).toBe("Di qué pasó con lo que falta");
    expect(textoDeCerrar(armar([ls[0]], conRespuesta(vacio, falta, { causa: "otro" })))).toBe("Cuenta qué pasó");
    expect(textoDeCerrar(armar(ls, conCausas))).toBe("Falta el costo");
    expect(textoDeCerrar(armar(ls, listo, { responsable: false }))).toBe("Elige quién cierra");
    expect(textoDeCerrar(armar(ls, listo))).toBe("Sí, cerrar envío");
  });

  it("sin aviso, una marca sin proveedor lo pide; lo sin marca no frena (ADR-0752)", () => {
    const deMarca = fueraDeLaGuia(1, { contadas: 2 }, { proveedor: null });
    const sinMarca = fueraDeLaGuia(2, { contadas: 2 }, { proveedor: null, marca: null });
    expect(textoDeCerrar(armar([deMarca], decisiones([deMarca], true), { sinAviso: true }))).toBe("Di de quién llegó");
    expect(textoDeCerrar(armar([sinMarca], decisiones([sinMarca], true), { sinAviso: true }))).toBe("Sí, cerrar envío");
  });

  it("un regalo no pide costo: entra a S/ 0", () => {
    const regalo = conRespuesta(conRespuesta(vacio, falta, { causa: "no_vino" }), sobra, { causa: "regalo" });
    expect(pideCosto(sobra, ls, regalo)).toBe(false);
    expect(textoDeCerrar(armar(ls, regalo))).toBe("Sí, cerrar envío");
    expect(pideCosto(sobra, ls, conCausas)).toBe(true);
  });

  it.each([
    ["nada contestado", vacio],
    ["solo lo que falta", conRespuesta(vacio, falta, { causa: "no_vino" })],
    ["«Otro» sin contarlo", conRespuesta(conCausas, falta, { causa: "otro", nota: "  " })],
    ["las causas, sin costo", conCausas],
    ["todo", listo],
  ])("%s: hay un campo sin hacer si y solo si algo frena el cierre", (_, d) => {
    for (const responsable of [true, false]) {
      const p = armar(ls, d, { responsable });
      const porHacer = camposDeCerrar(p).filter((c) => c.requerido && !c.hecho);
      expect(porHacer.length > 0).toBe(faltaParaCerrar(p).length > 0);
      expect(textoDeCerrar(p) === "Sí, cerrar envío").toBe(porHacer.length === 0);
    }
  });

  it("cada campo tiene su propio id, y ningún nombre separa con «·»", () => {
    const campos = camposDeCerrar(armar(ls, vacio, { responsable: false }));
    expect(new Set(campos.map((c) => c.id)).size).toBe(campos.length);
    expect(campos.map((c) => c.id)).toContain(idCostoDeLaFila(sobra));
    for (const c of campos) expect(`${c.nombre} ${c.pendiente}`).not.toContain("·");
  });
});

describe("las cifras de la caja", () => {
  it("prendas, modelos y marcas de lo que ya entró; la misma prenda en dos categorías es un modelo", () => {
    const y = (prenda: string, productoId: string | null, marca: string | null, cantidad: number) => ({ prenda, productoId, marca, cantidad });
    expect(cifrasDeLaCaja([y("Vestido Sofía", "p1", "Kantu", 5), y("Vestido Sofía", "p1", "Kantu", 2), y("Top Rayo", null, null, 1)])).toEqual({ prendas: 8, danadas: 0, modelos: 2, marcas: 1 });
    // Las que llegaron con falla se cuentan aparte: la pantalla dice «en el stock» sin ellas.
    expect(cifrasDeLaCaja([{ ...y("Vestido Sofía", "p1", "Kantu", 6), danadas: 1 }, y("Top Rayo", "p2", null, 9)])).toMatchObject({ prendas: 15, danadas: 1 });
    expect(cifrasDeLaCaja([])).toEqual({ prendas: 0, danadas: 0, modelos: 0, marcas: 0 });
  });
});

describe("cerrar no borra los costos de lo que queda por terminar", () => {
  it("manda los que ya tenía el conteo y los escritos solo en este aparato", () => {
    const l = deLaGuia(linea("a", 6), { contadas: 6, separado: { prendas: [...prenda("p1", "Vestido Sofía", 3).prendas, ...prenda("p2", "Vestido Lima", 3).prendas], nuevas: [] }, costos_prendas: { p1: 22.5 } });
    const costos = costosQueYaTenia([l], (_, p) => (p === "p2" ? "19.90" : null));
    expect(costos).toEqual({ "item:a": { p1: 22.5, p2: 19.9 } });
    expect(lineasParaCerrar([l], decisiones([l]), false, costos)[0].costos_prendas).toEqual({ p1: 22.5, p2: 19.9 });
    expect(costosQueYaTenia([deLaGuia(linea("b", 2), { contadas: 2 })])).toEqual({});
  });
});
