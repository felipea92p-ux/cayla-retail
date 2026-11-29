import { describe, expect, it } from "vitest";
import {
  agruparLineas,
  anotadasDelGrupo,
  agruparLineasDelCierre,
  alAgregarALaLista,
  nombreDelGrupoDelCierre,
  gruposSinIdentificar,
  sinIdentificarDelGrupo,
  camposDelCierrePorGrupo,
  causasDelGrupo,
  lineaDelGrupo,
  claveDeGrupo,
  descripcionDelGrupo,
  FILAS_DE_CIERRE_A_LA_VISTA,
  filasDelCierre,
  grupoPideDecision,
  lineaDeLaPrenda,
  juntarSeparado,
  minimoDelGrupo,
  repartirSeparado,
  repartirTotal,
  textoDeLasPlegadas,
  textoDeLoQueFalta,
} from "./recepcion-grupos-reglas";
import { camposDelCierre, detalleParaDespues, diferenciaDe, leerConteosDelEnvio, lineasParaCerrar, separarAnotada, totalSeparado, unidadesSinIdentificar, type LineaParaContar, type Separado } from "./recepcion-conteo-reglas";
import type { LineaEnvio } from "./recepcion-envio-reglas";

const VESTIDOS = { id: "c-vestidos", nombre: "Vestidos", prefijo: "VES", familia: "vestidos" };
const FALDAS = { id: "c-faldas", nombre: "Faldas", prefijo: "FAL", familia: "faldas" };
const CAYLA = { id: "m-cayla", nombre: "CAYLA" };
const PROV = { id: "p1", nombre: "Confecciones del Sur" };
const OTRO_PROV = { id: "p2", nombre: "Otro proveedor" };

const linea = (id: string, enviado: number, extra: Partial<LineaEnvio> = {}): LineaEnvio => ({
  id,
  orden: { id: "o1", numero: "OC-000001" },
  posicion: 1,
  proveedor: PROV,
  categoria: VESTIDOS,
  marca: CAYLA,
  descripcion: null,
  enviado,
  costoUnitario: 30,
  compraItemId: null,
  precioVentaSugerido: null,
  prendaElegida: null,
  rasgos: [],
  precioVistoAfuera: null,
  ...extra,
});

type Cuerpo = { contadas?: number; en_stock?: number; separado?: Separado | Record<string, unknown> };
/** Una línea de la guía, contada o no. */
function deLaGuia(l: LineaEnvio, c: Cuerpo | null = null): LineaParaContar {
  const conteo = c
    ? (leerConteosDelEnvio({
        despacho_id: "d1",
        conteos: [
          {
            despacho_item_id: l.id,
            contadas: c.contadas ?? 0,
            separado: c.separado ?? { prendas: [], nuevas: [] },
            en_stock: c.en_stock ?? 0,
            version: 1,
            contado_por: { id: "per1", nombre: "Mariana" },
            pendientes: [],
          },
        ],
      })?.conteos[0] ?? null)
    : null;
  return { clave: `item:${l.id}`, linea: l, conteo, categoria: l.categoria, marca: l.marca, proveedor: l.proveedor, dijeron: l.enviado };
}

const sofia = () => linea("l-sofia", 5, { descripcion: "Vestido Sofía", prendaElegida: { productoId: "p-sofia", nombre: "Vestido Sofía", codigo: "VES-1" } });
const lima = () => linea("l-lima", 7, { descripcion: "Vestido Lima", prendaElegida: { productoId: "p-lima", nombre: "Vestido Lima", codigo: "VES-2" } });
const prendaSep = (productoId: string, nombre: string, cantidad: number) => ({ producto_id: productoId, nombre, cantidad, variantes: null });
const sep = (productoId: string, nombre: string, cantidad: number) => ({ productoId, nombre, codigo: null, cantidad, variantes: null });

const contadasDe = (r: { cambios: { linea: LineaParaContar; contadas: number }[] }, id: string) => r.cambios.find((c) => c.linea.linea?.id === id)?.contadas;

describe("agrupar las líneas del envío por categoría", () => {
  it("junta lo que es del mismo proveedor, categoría y marca; lo demás queda aparte, y cada cosa de fuera de la guía va sola", () => {
    const fuera: LineaParaContar = {
      clave: "extra:1",
      linea: null,
      conteo: null,
      categoria: VESTIDOS,
      marca: CAYLA,
      proveedor: PROV,
      dijeron: null,
    };
    const grupos = agruparLineas([
      deLaGuia(sofia()),
      deLaGuia(linea("l-falda", 7, { categoria: FALDAS, descripcion: "Falda plisada" })),
      deLaGuia(lima()),
      deLaGuia(linea("l-otro", 3, { proveedor: OTRO_PROV })),
      fuera,
    ]);
    expect(grupos.map((g) => g.lineas.map((l) => l.clave))).toEqual([["item:l-sofia", "item:l-lima"], ["item:l-falda"], ["item:l-otro"], ["extra:1"]]);
    expect(grupos[0].dijeron).toBe(12);
    expect(grupos[3].dijeron).toBeNull();
    expect(claveDeGrupo(fuera)).toBe("extra:1");
  });

  it("suma lo contado, lo que ya entró y lo separado de todas sus líneas, y dice lo que sigue sin separar", () => {
    const g = agruparLineas([
      deLaGuia(sofia(), { contadas: 5, en_stock: 1, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 2)], nuevas: [] } }),
      deLaGuia(lima(), { contadas: 5, separado: { prendas: [], nuevas: [{ cantidad: 1, descripcion: null }] } }),
    ])[0];
    expect(g.contadas).toBe(10);
    expect(g.enStock).toBe(1);
    expect(totalSeparado(g.separado)).toBe(3);
    expect(minimoDelGrupo(g)).toBe(4);
    expect(g.contado).toBe(true);
    expect(agruparLineas([deLaGuia(sofia(), { contadas: 5 }), deLaGuia(lima())])[0].contado).toBe(false);
  });

  it("al juntar lo separado, una prenda va una sola vez y las nuevas de la misma descripción se suman", () => {
    const j = juntarSeparado([
      { prendas: [sep("p1", "A", 2)], nuevas: [{ cantidad: 1, descripcion: "Top corto" }, { cantidad: 2, descripcion: null }] },
      { prendas: [sep("p1", "A", 3), sep("p2", "B", 1)], nuevas: [{ cantidad: 4, descripcion: "top  CORTO" }, { cantidad: 1, descripcion: null }] },
    ]);
    expect(j.prendas.map((p) => [p.productoId, p.cantidad])).toEqual([["p1", 5], ["p2", 1]]);
    expect(j.nuevas).toEqual([{ cantidad: 5, descripcion: "Top corto" }, { cantidad: 3, descripcion: null }]);
  });
});

describe("repartir el total que se escribe, cambiando lo mínimo", () => {
  const grupo = (a: number | null, b: number | null, sepA = 0, sepB = 0) =>
    agruparLineas([
      deLaGuia(sofia(), a === null ? null : { contadas: a, separado: { prendas: sepA ? [prendaSep("p-sofia", "Vestido Sofía", sepA)] : [], nuevas: [] } }),
      deLaGuia(lima(), b === null ? null : { contadas: b, separado: { prendas: sepB ? [prendaSep("p-lima", "Vestido Lima", sepB)] : [], nuevas: [] } }),
    ])[0];

  it("de cero: llena las líneas en el orden de la compra y lo que sobra va a la última; las dos quedan guardadas", () => {
    const g = grupo(null, null);
    for (const [total, a, b] of [[10, 5, 5], [12, 5, 7], [13, 5, 8], [0, 0, 0], [3, 3, 0]] as const) {
      const r = repartirTotal(g, total);
      expect([contadasDe(r, "l-sofia"), contadasDe(r, "l-lima")], `total ${total}`).toEqual([a, b]);
      expect(r.contadas).toBe(total);
      expect(r.subio).toBe(false);
    }
  });

  it("al subir llena primero lo que tiene lugar; al bajar quita desde la última hacia atrás", () => {
    const g = grupo(5, 5);
    const sube = repartirTotal(g, 12);
    expect(contadasDe(sube, "l-lima")).toBe(7);
    expect(sube.cambios).toHaveLength(1);
    const baja = repartirTotal(g, 6);
    expect([contadasDe(baja, "l-sofia"), contadasDe(baja, "l-lima")]).toEqual([undefined, 1]);
    const mas = repartirTotal(g, 3);
    expect([contadasDe(mas, "l-sofia"), contadasDe(mas, "l-lima")]).toEqual([3, 0]);
    expect(repartirTotal(g, 10).cambios).toEqual([]);
  });

  it("es siempre el mismo para los mismos datos: no arrastra un reparto de antes", () => {
    // Un reparto viejo (7 y 3 sobre una categoría de 5 y 7 sin nada separado) se vuelve a acomodar solo: nunca una línea de más y otra de menos.
    const r = repartirTotal(grupo(7, 3), 10);
    expect([contadasDe(r, "l-sofia"), contadasDe(r, "l-lima")]).toEqual([5, 5]);
    // Con lo separado puesto en su línea, el resto llena lo que queda.
    const sep = repartirTotal(grupo(5, 5, 6, 0), 10);
    expect([contadasDe(sep, "l-sofia"), contadasDe(sep, "l-lima")]).toEqual([6, 4]);
  });
  it("nunca baja de lo separado ni de lo que ya entró al stock: pasa a lo mínimo y lo dice", () => {
    const g = grupo(5, 5, 4, 5);
    const r = repartirTotal(g, 6);
    // Pidió 6 pero ya hay 9 separadas: la categoría queda en 9 (Sofía baja de 5 a 4, que es lo suyo; Lima no puede bajar de 5).
    expect(r.contadas).toBe(9);
    expect(r.subio).toBe(true);
    expect(r.cambios.map((c) => [c.linea.linea?.id, c.contadas])).toEqual([["l-sofia", 4]]);
    const conStock = agruparLineas([deLaGuia(sofia(), { contadas: 5, en_stock: 5 }), deLaGuia(lima(), { contadas: 5 })])[0];
    expect(repartirTotal(conStock, 5).cambios.map((c) => [c.linea.linea?.id, c.contadas])).toEqual([["l-lima", 0]]);
  });

  it("una categoría de una sola línea se porta como siempre", () => {
    const g = agruparLineas([deLaGuia(linea("solo", 12), { contadas: 4 })])[0];
    const r = repartirTotal(g, 20);
    expect(contadasDe(r, "solo")).toBe(20);
    expect(repartirTotal(g, 2).cambios[0].contadas).toBe(2);
  });

  it("siempre cuadra: la suma es el total (o lo mínimo) y ninguna línea baja de lo suyo", () => {
    // Un recorrido con números repetibles: de lo que haya, a cualquier total.
    let semilla = 393;
    const azar = (n: number) => {
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      return semilla % n;
    };
    for (let i = 0; i < 400; i++) {
      const sa = azar(4);
      const sb = azar(4);
      const g = grupo(sa + azar(6), sb + azar(9), sa, sb);
      const total = azar(20);
      const r = repartirTotal(g, total);
      const minimos = [sa, sb];
      const despues = g.lineas.map((l) => r.cambios.find((c) => c.linea === l)?.contadas ?? l.conteo?.contadas ?? 0);
      expect(despues.reduce((a, x) => a + x, 0)).toBe(Math.max(total, minimos[0] + minimos[1]));
      despues.forEach((c, k) => expect(c).toBeGreaterThanOrEqual(minimos[k]));
    }
  });
});

describe("repartir lo separado: cada prenda va a su línea y los números se acomodan", () => {
  const g = (a: number | null, b: number | null) =>
    agruparLineas([deLaGuia(sofia(), a === null ? null : { contadas: a }), deLaGuia(lima(), b === null ? null : { contadas: b })])[0];

  it("separar Sofía 7 y Lima 3 con 10 contadas deja 7 y 3, cada prenda en la línea que la anotó", () => {
    const r = repartirSeparado(g(5, 5), { prendas: [sep("p-lima", "Vestido Lima", 3), sep("p-sofia", "Vestido Sofía", 7)], nuevas: [] }, 10);
    const sofiaL = r.cambios.find((c) => c.linea.linea?.id === "l-sofia");
    const limaL = r.cambios.find((c) => c.linea.linea?.id === "l-lima");
    expect([sofiaL?.contadas, limaL?.contadas]).toEqual([7, 3]);
    expect(sofiaL?.separado.prendas.map((p) => p.productoId)).toEqual(["p-sofia"]);
    expect(limaL?.separado.prendas.map((p) => p.productoId)).toEqual(["p-lima"]);
    expect(r.contadas).toBe(10);
  });

  it("separar de más sube lo contado de la categoría, y quitar lo separado devuelve la línea a su reparto", () => {
    const sube = repartirSeparado(g(5, 0), { prendas: [sep("p-lima", "Vestido Lima", 9)], nuevas: [] }, 5);
    expect(sube.contadas).toBe(9);
    expect(sube.subio).toBe(true);
    expect(sube.cambios.find((c) => c.linea.linea?.id === "l-lima")?.contadas).toBe(9);
    const vuelve = repartirSeparado(
      agruparLineas([deLaGuia(sofia(), { contadas: 5 }), deLaGuia(lima(), { contadas: 5, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 5)], nuevas: [] } })])[0],
      { prendas: [], nuevas: [] },
      10,
    );
    expect(vuelve.cambios.map((c) => [c.linea.linea?.id, c.separado.prendas.length])).toEqual([["l-lima", 0]]);
    expect(vuelve.contadas).toBe(10);
  });

  it("una prenda anotada solo por nombre va a la línea de ese nombre; una que nadie anotó, a la primera", () => {
    const l1 = linea("l-midi", 12, { descripcion: "Vestido midi" });
    const l2 = linea("l-largo", 4, { descripcion: "Vestido largo" });
    const grupo = agruparLineas([deLaGuia(l1), deLaGuia(l2)])[0];
    const r = repartirSeparado(
      grupo,
      { prendas: [sep("p-otra", "Vestido Rosa", 1)], nuevas: [{ cantidad: 4, descripcion: "vestido LARGO" }, { cantidad: 2, descripcion: null }] },
      12,
    );
    const en = (id: string) => r.cambios.find((c) => c.linea.linea?.id === id)?.separado;
    expect(en("l-largo")?.nuevas).toEqual([{ cantidad: 4, descripcion: "vestido LARGO" }]);
    expect(en("l-midi")?.prendas.map((p) => p.productoId)).toEqual(["p-otra"]);
    expect(en("l-midi")?.nuevas).toEqual([{ cantidad: 2, descripcion: null }]);
  });

  it("una prenda anotada solo por nombre y creada después en el catálogo va a la línea de ese nombre, no a la primera (2026-11-11)", () => {
    // Camisas y Blusas: Corterreal 6, «Bl. indu» 5 y «bl. envolvente» 5. Las dos últimas se anotaron por nombre y se crearon al contar.
    const corte = linea("l-corte", 6, { descripcion: "Corterreal", prendaElegida: { productoId: "p-corte", nombre: "Corterreal", codigo: "BLU-1" } });
    const indu = linea("l-indu", 5, { descripcion: "Bl. indu" });
    const envol = linea("l-envol", 5, { descripcion: "bl. envolvente" });
    const grupo = agruparLineas([deLaGuia(corte, { contadas: 6 }), deLaGuia(indu, { contadas: 0 }), deLaGuia(envol, { contadas: 0 })])[0];
    const r = repartirSeparado(
      grupo,
      { prendas: [sep("p-corte", "Corterreal", 6), sep("p-indu", "Bl. indu", 5), sep("p-envol", "Bl. Envolvente", 5)], nuevas: [] },
      16,
    );
    expect(["l-corte", "l-indu", "l-envol"].map((id) => contadasDe(r, id))).toEqual([6, 5, 5]);
    expect(r.cambios.find((c) => c.linea.linea?.id === "l-indu")?.separado.prendas.map((p) => p.productoId)).toEqual(["p-indu"]);
    // Y al llevarla al stock, la línea que se le pasa a la base es la suya, aunque quien llama solo sepa el id de la prenda.
    const yaSeparado = agruparLineas([
      deLaGuia(corte, { contadas: 6 }),
      deLaGuia(indu, { contadas: 5, separado: { prendas: [prendaSep("p-indu", "Bl. indu", 5)], nuevas: [] } }),
      deLaGuia(envol, { contadas: 0 }),
    ])[0];
    expect(lineaDeLaPrenda(yaSeparado, { productoId: "p-indu" }).linea?.id).toBe("l-indu");
    expect(lineaDeLaPrenda(grupo, { productoId: "p-envol", nombre: "BL. ENVOLVENTE" }).linea?.id).toBe("l-envol");
  });

  it("lo que ya estaba separado en una línea se queda donde estaba, aunque otra la hubiera anotado", () => {
    const grupo = agruparLineas([
      deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 2)], nuevas: [] } }),
      deLaGuia(lima(), { contadas: 5 }),
    ])[0];
    const r = repartirSeparado(grupo, { prendas: [sep("p-lima", "Vestido Lima", 3)], nuevas: [] }, 10);
    expect(r.cambios.find((c) => c.linea.linea?.id === "l-sofia")?.separado.prendas[0].cantidad).toBe(3);
    expect(r.cambios.find((c) => c.linea.linea?.id === "l-lima")).toBeUndefined();
  });
});

describe("la misma prenda comprada en varias líneas se parte entre ellas, venga por donde venga (envío 24, 2026-11-18)", () => {
  // El caso real: Argollas comprada en tres órdenes a tres costos, y unos Aretes en la misma categoría y marca.
  const argollas = (id: string, n: number, costo: number) => linea(id, n, { descripcion: "Argollas", costoUnitario: costo });
  const lineasDelEnvio = () => [argollas("a1", 12, 7.95), linea("e1", 7, { descripcion: "Aretes", costoUnitario: 3.8 }), argollas("a2", 12, 5.93), argollas("a3", 20, 6.48)];
  const nuevas = (n: number): Separado => ({ prendas: [], nuevas: [{ cantidad: n, descripcion: "Argollas" }] });
  const deArgollas = (r: ReturnType<typeof repartirSeparado>, id: string) =>
    r.cambios.find((c) => c.linea.linea?.id === id)?.separado.nuevas.find((x) => x.descripcion === "Argollas")?.cantidad ?? 0;
  /** Deja guardado lo repartido, como lo vería «Cerrar». */
  const guardado = (r: ReturnType<typeof repartirSeparado>, ls: LineaParaContar[]): LineaParaContar[] =>
    ls.map((l) => {
      const c = r.cambios.find((x) => x.clave === l.clave);
      return c ? deLaGuia(l.linea as LineaEnvio, { contadas: c.contadas, separado: c.separado }) : l;
    });

  it("44 Argollas separadas de un golpe quedan 12 · 12 · 20, y «Cerrar» no pregunta nada", () => {
    const ls = lineasDelEnvio().map((l) => deLaGuia(l));
    const r = repartirSeparado(agruparLineas(ls)[0], nuevas(44), 44);
    expect([deArgollas(r, "a1"), deArgollas(r, "a2"), deArgollas(r, "a3")]).toEqual([12, 12, 20]);
    const cierre = agruparLineasDelCierre(guardado(r, ls)).find((g) => nombreDelGrupoDelCierre(g).startsWith("Argollas"))!;
    expect(causasDelGrupo(cierre, 0, false)).toEqual([]);
    // Cada línea entra a su costo: S/ 296.16, no 44 × S/ 7.95 = S/ 349.80.
    const costo = cierre.lineas.reduce((a, l) => a + (l.conteo?.contadas ?? 0) * (l.linea?.costoUnitario ?? 0), 0);
    expect(costo.toFixed(2)).toBe("296.16");
  });

  it("lo que ya quedó guardado entero en la primera línea se reparte al volver a guardarse", () => {
    const ls = [deLaGuia(argollas("a1", 12, 7.95), { contadas: 44, separado: nuevas(44) }), deLaGuia(argollas("a2", 12, 5.93), { contadas: 0 }), deLaGuia(argollas("a3", 20, 6.48), { contadas: 0 })];
    const g = agruparLineas(ls)[0];
    const r = repartirSeparado(g, g.separado, g.contadas);
    expect([contadasDe(r, "a1"), contadasDe(r, "a2"), contadasDe(r, "a3")]).toEqual([12, 12, 20]);
  });

  it("de menos, falta en la última; de más, sobra en la última", () => {
    const g = agruparLineas(lineasDelEnvio().map((l) => deLaGuia(l)))[0];
    const menos = repartirSeparado(g, nuevas(30), 30);
    expect([deArgollas(menos, "a1"), deArgollas(menos, "a2"), deArgollas(menos, "a3")]).toEqual([12, 12, 6]);
    const mas = repartirSeparado(g, nuevas(50), 50);
    expect([deArgollas(mas, "a1"), deArgollas(mas, "a2"), deArgollas(mas, "a3")]).toEqual([12, 12, 26]);
  });

  it("una prenda del catálogo con tallas se parte con sus tallas, sin perder ninguna ni sus dañadas", () => {
    const elegida = { productoId: "p-arg", nombre: "Argollas", codigo: "ARE-1" };
    const ls = [linea("a1", 3, { prendaElegida: elegida }), linea("a2", 4, { prendaElegida: elegida })].map((l) => deLaGuia(l));
    const talla = (varianteId: string, cantidad: number, danadas = 0) => ({ varianteId, cantidad, danadas, solucion: danadas > 0 ? ("pendiente" as const) : null, talla: null, color: null, codigo: null });
    const conTallas: Separado = { prendas: [{ ...elegida, cantidad: 7, variantes: [talla("v-s", 2, 1), talla("v-m", 5)] }], nuevas: [] };
    const r = repartirSeparado(agruparLineas(ls)[0], conTallas, 7);
    const en = (id: string) => r.cambios.find((c) => c.linea.linea?.id === id)?.separado.prendas[0];
    expect(en("a1")?.cantidad).toBe(3);
    expect(en("a2")?.cantidad).toBe(4);
    expect(en("a1")?.variantes?.map((v) => [v.varianteId, v.cantidad, v.danadas])).toEqual([["v-s", 2, 1], ["v-m", 1, 0]]);
    expect(en("a2")?.variantes?.map((v) => [v.varianteId, v.cantidad, v.danadas])).toEqual([["v-m", 4, 0]]);
  });
});

describe("lo que muestra la pantalla de una categoría", () => {
  const dosVestidos = (a: Cuerpo | null = null, b: Cuerpo | null = null) => agruparLineas([deLaGuia(sofia(), a), deLaGuia(lima(), b)])[0];

  it("separar las anotadas con sus cantidades esperadas aunque se hayan contado menos: lo contado sube a lo separado", () => {
    // Contadas 5 de 12: Sofía (5) entra y no cambia el conteo; después Lima (7) entra entera y la categoría queda en 12.
    const g1 = dosVestidos({ contadas: 5 }, { contadas: 0 });
    const [a, b] = anotadasDelGrupo(g1);
    const r1 = repartirSeparado(g1, separarAnotada(g1.separado, a.prenda, a.prenda.cantidad), g1.contadas);
    expect([r1.contadas, r1.subio]).toEqual([5, false]);
    const g2 = dosVestidos({ contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }, { contadas: 0 });
    const r2 = repartirSeparado(g2, separarAnotada(g2.separado, b.prenda, b.prenda.cantidad), g2.contadas);
    expect([r2.contadas, r2.subio]).toEqual([12, true]); // subió de 5 a 12: la pantalla lo avisa
    expect(r2.cambios.map((c) => [c.linea.linea?.id, c.contadas, c.separado.prendas.map((p) => p.cantidad)])).toEqual([["l-lima", 7, [7]]]);
    // En el orden contrario también entran con lo esperado (la que no cabe en lo contado sube el conteo).
    const g3 = dosVestidos({ contadas: 5 }, { contadas: 0 });
    const r3 = repartirSeparado(g3, separarAnotada(g3.separado, b.prenda, b.prenda.cantidad), g3.contadas);
    expect([r3.contadas, r3.subio]).toEqual([7, true]);
    expect(r3.cambios.find((c) => c.linea.linea?.id === "l-lima")?.separado.prendas[0].cantidad).toBe(7);
  });


  it("describe la categoría con los nombres de la compra, sin repetirlos", () => {
    expect(descripcionDelGrupo(dosVestidos())).toBe("Vestido Sofía, Vestido Lima");
    expect(descripcionDelGrupo(agruparLineas([deLaGuia(linea("a", 1, { descripcion: "Blusa" })), deLaGuia(linea("b", 2, { descripcion: "Blusa" }))])[0])).toBe("Blusa");
    expect(descripcionDelGrupo(agruparLineas([deLaGuia(linea("c", 1))])[0])).toBeNull();
  });

  it("una prenda se guarda en la línea donde estaba, en la que la anotó, o en la primera", () => {
    const g = dosVestidos({ contadas: 5, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 2)], nuevas: [] } }, { contadas: 5 });
    expect(lineaDeLaPrenda(g, { productoId: "p-lima" }).linea?.id).toBe("l-sofia");
    expect(lineaDeLaPrenda(dosVestidos(), { productoId: "p-lima" }).linea?.id).toBe("l-lima");
    expect(lineaDeLaPrenda(dosVestidos(), { productoId: "otra" }).linea?.id).toBe("l-sofia");
  });
});

describe("identificar todas las prendas para poder pasar a «Cerrar» (Felipe 2026-10-27)", () => {
  const dos = (a: Cuerpo | null = null, b: Cuerpo | null = null) => agruparLineas([deLaGuia(sofia(), a), deLaGuia(lima(), b)])[0];
  const nueva = (descripcion: string | null, cantidad: number) => ({ cantidad, descripcion });

  it("sin contar nada no hay nada que identificar; contadas sin separar, faltan todas", () => {
    expect(sinIdentificarDelGrupo(dos())).toBe(0);
    expect(sinIdentificarDelGrupo(dos({ contadas: 5 }, { contadas: 7 }))).toBe(12);
    expect(sinIdentificarDelGrupo(dos({ contadas: 0 }, { contadas: 0 }))).toBe(0);
  });

  it("las del catálogo y las nuevas con nombre cuentan, aunque no tengan tallas; las nuevas sin describir y lo no separado, no", () => {
    // Sofía 5 y Lima 3 del catálogo (sin tallas), 4 sin separar: faltan 4.
    const parcial = dos({ contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }, { contadas: 7, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 3)], nuevas: [] } });
    expect(sinIdentificarDelGrupo(parcial)).toBe(4);
    // Cuatro nuevas SIN describir cierran el hueco de lo separado pero no lo identifican: siguen faltando 4.
    const sinNombre = dos({ contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }, { contadas: 7, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 3)], nuevas: [nueva(null, 4)] } });
    expect(sinIdentificarDelGrupo(sinNombre)).toBe(4);
    // Con su nombre corto (la descripción rápida) sí quedan identificadas.
    const conNombre = dos({ contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }, { contadas: 7, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 3)], nuevas: [nueva("Vestido floral", 4)] } });
    expect(sinIdentificarDelGrupo(conNombre)).toBe(0);
  });

  it("lo que ya entró al stock (un envío reabierto) cuenta como identificado", () => {
    expect(sinIdentificarDelGrupo(dos({ contadas: 5, en_stock: 5 }, { contadas: 7, en_stock: 0, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 7)], nuevas: [] } }))).toBe(0);
    expect(sinIdentificarDelGrupo(dos({ contadas: 5, en_stock: 2 }, { contadas: 0 }))).toBe(3);
  });

  it("la suma de lo identificado es lo contado: al identificar una prenda de más, lo contado sube y no falta ninguna", () => {
    // Contadas 4 sin separar; pasar Sofía con 9 sube lo contado a 9 y ya no falta nada.
    const g = dos({ contadas: 4 }, { contadas: 0 });
    const r = repartirSeparado(g, separarAnotada(g.separado, anotadasDelGrupo(g)[0].prenda, 9), g.contadas);
    expect(r.contadas).toBe(9);
    const despues = agruparLineas(r.cambios.length ? [deLaGuia(sofia(), { contadas: r.cambios[0].contadas, separado: { prendas: r.cambios[0].separado.prendas.map((p) => prendaSep(p.productoId, p.nombre ?? "", p.cantidad)), nuevas: [] } }), deLaGuia(lima())] : [])[0];
    expect(sinIdentificarDelGrupo(despues)).toBe(0);
  });

  it("solo las categorías contadas con algo por identificar frenan el paso a «Cerrar»", () => {
    const completa = agruparLineas([deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } })])[0];
    const falta = agruparLineas([deLaGuia(linea("l-f", 3, { categoria: FALDAS }), { contadas: 3 })])[0];
    const sinContar = agruparLineas([deLaGuia(linea("l-b", 2, { categoria: { id: "c-b", nombre: "Blusas", prefijo: "BLU", familia: "blusas" } }))])[0];
    const noLlego = agruparLineas([deLaGuia(linea("l-c", 2, { categoria: { id: "c-c", nombre: "Casacas", prefijo: "CAS", familia: "casacas" } }), { contadas: 0 })])[0];
    expect(gruposSinIdentificar([completa, falta, sinContar, noLlego])).toEqual([falta]);
    expect(gruposSinIdentificar([completa, sinContar, noLlego])).toEqual([]);
  });

});

describe("la categoría en el cierre", () => {
  const dos = (a: Cuerpo | null, b: Cuerpo | null) => agruparLineas([deLaGuia(sofia(), a), deLaGuia(lima(), b)])[0];

  it("sin separar nada, la categoría solo falta o solo sobra, y se explica UNA vez para todas sus líneas", () => {
    // Contadas 8 de 12: faltan 4, y en el orden de la compra caen en Lima (Sofía llena).
    const g = dos({ contadas: 5 }, { contadas: 3 });
    const causas = causasDelGrupo(g, 0, false);
    expect(causas.map((c) => [c.tipo, c.cantidad, c.lineas.map((l) => l.linea?.id)])).toEqual([["faltante", 4, ["l-lima"]]]);
    // Se pasó: sobran, y van a la última.
    const mas = causasDelGrupo(dos({ contadas: 5 }, { contadas: 9 }), 0, false);
    expect(mas.map((c) => [c.tipo, c.cantidad])).toEqual([["sobrante", 2]]);
    // Cuadra: nada que explicar. Sin contar: tampoco (se pide «Contarla»).
    expect(causasDelGrupo(dos({ contadas: 5 }, { contadas: 7 }), 0, false)).toEqual([]);
    expect(causasDelGrupo(dos(null, null), 0, false)).toEqual([]);
  });

  it("si una prenda sobra y otra falta (lo dijo la separación), se explican las dos por separado", () => {
    // Sofía 7 de 5 (+2) y Lima 3 de 7 (−4), todo separado: dos causas, cada una con su línea.
    const g = dos({ contadas: 7, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 7)], nuevas: [] } }, { contadas: 3, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 3)], nuevas: [] } });
    const causas = causasDelGrupo(g, 0, false);
    expect(causas.map((c) => [c.tipo, c.cantidad, c.lineas.map((l) => l.linea?.id)])).toEqual([
      ["faltante", 4, ["l-lima"]],
      ["sobrante", 2, ["l-sofia"]],
    ]);
  });

  it("la categoría se ve como una sola línea: lo que dijeron, lo contado y lo que queda para después", () => {
    const g = dos(
      { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } },
      { contadas: 5, separado: { prendas: [], nuevas: [{ cantidad: 2, descripcion: "Vestido midi" }] } },
    );
    const v = lineaDelGrupo(g);
    expect([v.dijeron, v.conteo?.contadas, diferenciaDe(v)]).toEqual([12, 10, -2]);
    expect(detalleParaDespues(v)).toEqual(["Vestido Sofía · 5 sin tallas ni colores", "Vestido midi · 2 por crear", "3 vestidos sin separar"]);
    expect(unidadesSinIdentificar(v)).toBe(3);
    // Sin ningún conteo no inventa uno.
    expect(lineaDelGrupo(dos(null, null)).conteo).toBeNull();
  });

  it("la guía del cierre pide una causa y un «cuéntala» por categoría, no por línea", () => {
    const base = { sinAviso: false, responsable: true, decisiones: {} };
    const g = dos({ contadas: 5 }, { contadas: 3 });
    const lineas = g.lineas;
    const campos = camposDelCierrePorGrupo(camposDelCierre({ ...base, lineas }), [g]);
    expect(campos.filter((c) => c.id.startsWith("causa")).map((c) => [c.id, c.hecho, c.nombre])).toEqual([["causa-item-l-lima", false, "Qué pasó · Vestido Sofía · CAYLA"]]); // el nombre de su tarjeta, no el de la categoría (Felipe 2026-11-12)
    // Una categoría sin contar: un solo «cuéntala» aunque falten las dos líneas.
    const sin = dos(null, null);
    const camposSin = camposDelCierrePorGrupo(camposDelCierre({ ...base, lineas: sin.lineas }), [sin]);
    expect(camposSin.filter((c) => c.id.startsWith("contar")).map((c) => c.id)).toEqual(["contar-item-l-sofia"]);
    // Lo demás de la guía (responsable…) se queda como estaba.
    expect(camposSin.at(-1)?.id).toBe("responsable");
    // Y con la causa elegida en las líneas que faltaron, queda hecho.
    const decisiones = { "item:l-lima": { costo: "", confirmaCosto: false, faltanteCausa: "no_vino" as const, sobranteCausa: null, nota: "" } };
    const hechas = camposDelCierrePorGrupo(camposDelCierre({ ...base, lineas, decisiones }), [g]);
    expect(hechas.find((c) => c.id === "causa-item-l-lima")?.hecho).toBe(true);
  });

  it("lo que se manda a cerrar sigue siendo por línea, con la misma causa en las que faltaron", () => {
    const g = dos({ contadas: 5 }, { contadas: 3 });
    const decisiones = { "item:l-sofia": { costo: "30", confirmaCosto: false, faltanteCausa: null, sobranteCausa: null, nota: "" }, "item:l-lima": { costo: "45", confirmaCosto: false, faltanteCausa: "no_vino" as const, sobranteCausa: null, nota: "" } };
    const enviadas = lineasParaCerrar(g.lineas, decisiones, false);
    expect(enviadas.map((l) => [l.despacho_item_id, l.faltante_causa, l.sobrante_causa])).toEqual([
      ["l-sofia", null, null],
      ["l-lima", "no_vino", null],
    ]);
  });
});

describe("alAgregarALaLista: otro modelo de lo que ya está en la lista no es otra línea", () => {
  const grupos = agruparLineas([
    { ...deLaGuia(linea("l1", 3)), marca: null },
    deLaGuia(linea("l2", 3, { categoria: FALDAS })),
    { ...deLaGuia(linea("l3", 3, { categoria: FALDAS, proveedor: OTRO_PROV })), marca: null },
  ]);
  const buscar = (categoriaId: string, marcaId: string | null, proveedorId: string | null = null) => {
    const r = alAgregarALaLista(grupos, { proveedorId, categoriaId, marcaId });
    return r.tipo === "dentro" ? (r.grupo.principal.linea?.id ?? null) : null;
  };

  it("sin marca se encuentra con sin marca, nunca con una marca", () => {
    expect(buscar(VESTIDOS.id, null)).toBe("l1");
    expect(buscar(VESTIDOS.id, CAYLA.id)).toBeNull();
    expect(buscar(FALDAS.id, CAYLA.id)).toBe("l2");
  });

  it("con varios proveedores, lo del otro proveedor no es lo mismo", () => {
    expect(buscar(FALDAS.id, null, OTRO_PROV.id)).toBe("l3");
    expect(buscar(FALDAS.id, null, PROV.id)).toBeNull();
    expect(buscar(FALDAS.id, CAYLA.id, OTRO_PROV.id)).toBeNull();
  });

  it("una categoría que no está en la lista se puede agregar", () => {
    expect(buscar("c-conjuntos", null)).toBeNull();
  });
});

describe("alAgregarALaLista: la marca vacía es «no tiene», y no se pregunta", () => {
  const ZARA = { id: "m-zara", nombre: "Zara" };
  const consulta = (categoriaId: string, marcaId: string | null, proveedorId: string | null = null) => ({ proveedorId, categoriaId, marcaId });
  const tipo = (grupos: ReturnType<typeof agruparLineas>, q: ReturnType<typeof consulta>) => alAgregarALaLista(grupos, q).tipo;

  it("la categoría con marca y la marca vacía: es otra línea, con una marca o con varias", () => {
    expect(tipo(agruparLineas([deLaGuia(linea("l1", 3))]), consulta(VESTIDOS.id, null))).toBe("nueva");
    const conDos = agruparLineas([deLaGuia(linea("l1", 3)), deLaGuia(linea("l2", 3, { marca: ZARA })), deLaGuia(linea("l3", 3, { proveedor: OTRO_PROV }))]);
    expect(tipo(conDos, consulta(VESTIDOS.id, null))).toBe("nueva");
  });

  it("si ya hay una línea sin marca de esa categoría, va dentro de ella aunque haya otra con marca", () => {
    const grupos = agruparLineas([deLaGuia(linea("l1", 3)), { ...deLaGuia(linea("l2", 3)), marca: null }]);
    const r = alAgregarALaLista(grupos, consulta(VESTIDOS.id, null));
    expect(r.tipo === "dentro" && r.grupo.principal.linea?.id).toBe("l2");
  });

  it("elegir una marca es una decisión: esa marca va dentro de su línea o es nueva, sin preguntar", () => {
    const grupos = agruparLineas([deLaGuia(linea("l1", 3))]);
    expect(tipo(grupos, consulta(VESTIDOS.id, CAYLA.id))).toBe("dentro");
    expect(tipo(grupos, consulta(VESTIDOS.id, ZARA.id))).toBe("nueva");
  });

  it("lo de otro proveedor o de otra categoría no cuenta", () => {
    const grupos = agruparLineas([deLaGuia(linea("l1", 3))]);
    expect(tipo(grupos, consulta(VESTIDOS.id, null, OTRO_PROV.id))).toBe("nueva");
    expect(tipo(grupos, consulta(FALDAS.id, null))).toBe("nueva");
  });
});

describe("Cerrar: primero lo que pide una decisión (Felipe 2026-11-03)", () => {
  const cat = (i: number) => ({ id: `c-${i}`, nombre: `Categoría ${i}`, prefijo: null, familia: null });
  const cuadra = (i: number) => deLaGuia(linea(`l${i}`, 5, { categoria: cat(i) }), { contadas: 5 });
  const faltan = (i: number) => deLaGuia(linea(`l${i}`, 5, { categoria: cat(i) }), { contadas: 3 });
  const sobran = (i: number) => deLaGuia(linea(`l${i}`, 5, { categoria: cat(i) }), { contadas: 7 });
  const sinContar = (i: number) => deLaGuia(linea(`l${i}`, 5, { categoria: cat(i) }));
  const fuera = (i: number, contadas: number): LineaParaContar => ({ clave: `extra:${i}`, linea: null, categoria: cat(i), marca: CAYLA, proveedor: PROV, dijeron: null, conteo: { ...deLaGuia(linea("x", 1), { contadas }).conteo!, despachoItemId: null, extraPosicion: i } });
  const pide = (l: LineaParaContar, sinAviso = false, editaCostoFuera = true) => grupoPideDecision(agruparLineas([l])[0], sinAviso, editaCostoFuera);

  it("lo que cuadra no pide nada; lo que falta contar y lo que no cuadró, sí", () => {
    expect(pide(cuadra(1))).toBe(false);
    expect(pide(faltan(1))).toBe(true);
    expect(pide(sobran(1))).toBe(true);
    expect(pide(sinContar(1))).toBe(true);
  });

  it("una categoría de dos líneas que suman bien igual pide, si una falta y la otra sobra", () => {
    const g = agruparLineas([deLaGuia(linea("a", 5), { contadas: 3 }), deLaGuia(linea("b", 5), { contadas: 7 })])[0];
    expect(g.contadas).toBe(g.dijeron);
    expect(grupoPideDecision(g, false, true)).toBe(true);
  });

  it("lo que no estaba en la guía pide su costo y qué pasó; en 0, nada", () => {
    expect(pide(fuera(1, 2))).toBe(true);
    expect(pide(fuera(1, 0))).toBe(false);
  });

  it("sin aviso no hay con qué comparar: solo pide si quien mira puede escribir el costo", () => {
    expect(pide(fuera(1, 2), true, true)).toBe(true);
    expect(pide(fuera(1, 2), true, false)).toBe(false);
  });

  it("coincide con lo que pide la guía: una fila que no pide nada no tiene ningún campo obligatorio", () => {
    const casos = [cuadra(1), faltan(2), sobran(3), sinContar(4), fuera(5, 2), fuera(6, 0)];
    for (const l of casos) {
      const g = agruparLineas([l])[0];
      const campos = camposDelCierre({ lineas: [l], decisiones: {}, sinAviso: false, responsable: true }).filter((c) => c.requerido && c.id !== "responsable");
      expect(grupoPideDecision(g, false, true), l.clave).toBe(campos.length > 0);
    }
  });

  it("contestar no mueve la fila: lo que pide no mira la respuesta", () => {
    const g = agruparLineas([faltan(1)])[0];
    expect(grupoPideDecision(g, false, true)).toBe(true);
    const { piden } = filasDelCierre([g], false, true);
    expect(piden).toEqual([g]);
  });

  it("primero lo que pide, cada parte en el orden de la compra", () => {
    const grupos = agruparLineas([cuadra(1), faltan(2), cuadra(3), sinContar(4)]);
    const { piden, cuadran } = filasDelCierre(grupos, false, true);
    expect(piden.map((g) => g.principal.clave)).toEqual(["item:l2", "item:l4"]);
    expect(cuadran.map((g) => g.principal.clave)).toEqual(["item:l1", "item:l3"]);
  });

  it("con pocas filas no se pliega nada", () => {
    const pocas = Array.from({ length: FILAS_DE_CIERRE_A_LA_VISTA }, (_, i) => cuadra(i));
    expect(filasDelCierre(agruparLineas(pocas), false, true).plegar).toBe(false);
  });

  it("con muchas se pliega lo que cuadra, y una sola no vale la pena", () => {
    const muchas = Array.from({ length: FILAS_DE_CIERRE_A_LA_VISTA + 1 }, (_, i) => cuadra(i));
    expect(filasDelCierre(agruparLineas(muchas), false, true).plegar).toBe(true);
    const unaQueCuadra = [cuadra(0), ...Array.from({ length: FILAS_DE_CIERRE_A_LA_VISTA }, (_, i) => faltan(i + 1))];
    expect(filasDelCierre(agruparLineas(unaQueCuadra), false, true).plegar).toBe(false);
  });

  it("la franja dice cuántas son y si algo adentro cambió", () => {
    expect(textoDeLasPlegadas(38, 0, false, false)).toBe("Ver las 38 que cuadran");
    expect(textoDeLasPlegadas(54, 0, false, true)).toBe("Todas cuadran: ver las 54");
    expect(textoDeLasPlegadas(12, 0, true, false)).toBe("Ver las otras 12");
    expect(textoDeLasPlegadas(38, 2, false, false)).toBe("Ver las 38 que cuadran · 2 con cambios");
  });
});

describe("las filas de Cerrar: lo que no cuadró, contra lo que Compras dijo", () => {
  const conNombre = (id: string, nombre: string, extra = {}) => linea(id, 5, { descripcion: nombre, ...extra });

  it("si anotó el modelo, una fila por modelo, cada una con su causa", () => {
    const grupos = agruparLineasDelCierre([deLaGuia(conNombre("a", "Vestido Sol"), { contadas: 3 }), deLaGuia(conNombre("b", "Vestido Mar"), { contadas: 7 })]);
    expect(grupos.map(nombreDelGrupoDelCierre)).toEqual(["Vestido Sol · CAYLA", "Vestido Mar · CAYLA"]);
    expect(grupos.map((g) => causasDelGrupo(g, 0, false).map((c) => [c.tipo, c.cantidad]))).toEqual([[["faltante", 2]], [["sobrante", 2]]]);
  });

  it("si solo dijo cuántas, una sola fila por categoría", () => {
    const grupos = agruparLineasDelCierre([deLaGuia(linea("a", 5), { contadas: 3 }), deLaGuia(linea("b", 5), { contadas: 3 })]);
    expect(grupos.map(nombreDelGrupoDelCierre)).toEqual(["Vestidos · CAYLA"]);
    expect(causasDelGrupo(grupos[0], 0, false).map((c) => [c.tipo, c.cantidad])).toEqual([["faltante", 4]]);
  });

  it("la misma prenda en dos líneas sigue siendo una fila", () => {
    const grupos = agruparLineasDelCierre([deLaGuia(conNombre("a", "Vestido Sol")), deLaGuia(conNombre("b", "  vestido sol "))]);
    expect(grupos).toHaveLength(1);
  });
});

describe("el pie de «Revisa y cierra» dice en palabras qué falta (Felipe 2026-11-12)", () => {
  const campo = (id: string, nombre = id, requerido = true) => ({ id, nombre, requerido });
  it("nada obligatorio pendiente: no dice nada", () => {
    expect(textoDeLoQueFalta([])).toBeNull();
    expect(textoDeLoQueFalta([campo("guia", "Número de guía", false)])).toBeNull();
  });
  it("junta lo de cada tipo y lo dice en una frase", () => {
    expect(
      textoDeLoQueFalta([campo("contar-a-1"), campo("contar-a-2"), campo("causa-a-3"), campo("responsable", "Quién cierra")]),
    ).toBe("Falta: 2 por contar, decir qué pasó en 1 y quién cierra.");
  });
  it("costos, proveedores y lo demás con su nombre", () => {
    expect(textoDeLoQueFalta([campo("costo-x"), campo("proveedor-m1"), campo("proveedor-m2"), campo("hacer-ahora-dueno", "De quién es la mercadería")])).toBe(
      "Falta: 1 costo, el proveedor de 2 marcas y de quién es la mercadería.",
    );
  });
  it("lo sugerido no cuenta", () => {
    expect(textoDeLoQueFalta([campo("contar-a-1"), campo("guia", "Número de guía", false)])).toBe("Falta: 1 por contar.");
  });
});
