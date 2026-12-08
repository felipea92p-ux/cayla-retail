import { describe, expect, it } from "vitest";
import {
  avanceDeCategoria,
  camposDelConteoPorModelo,
  cantidadDeModelo,
  categoriaAbierta,
  categoriasDelEnvio,
  categoriasDelFiltro,
  categoriasEnOrden,
  cifrasDelResumen,
  claveDeCategoria,
  conSigno,
  costoDeLaParada,
  esToqueRepetido,
  estadoDeParada,
  focoTrasElFiltro,
  hayFiltro,
  filtrosPuestos,
  fraseDelAvance,
  etiquetaDelAvance,
  tallasParaDespues,
  faltanTallas,
  siguienteFaltanTallas,
  porLlevarAlStock,
  tipoDeParada,
  destinoDelEnter,
  contadorDeParada,
  siguientePendiente,
  primeroPorContar,
  faltaAparteDeContar,
  gruposDelFiltro,
  idCampoParada,
  idCampoCategoria,
  modelosDelGrupo,
  hayQueIdentificar,
  modeloSeQuita,
  nombrePorDefecto,
  nombreDeParada,
  opcionesDelFiltro,
  origenDelGrupo,
  paradaContada,
  paradaEnFoco,
  paradasDelGrupo,
  repartirModelo,
  repartirOtroCambio,
  resumenDeCategoria,
  sePuedeQuitarCategoria,
  SIN_FILTRO,
  SIN_PROVEEDOR,
  textoDeCosto,
  paradaDelNombre,
  marcaSugeridaDelModelo,
  parecidasDelNombre,
  yaEnStockDelEnvio,
  categoriasConLoQueYaEntro,
  tallasDeYaEnStock,
  totalesPorTalla,
  lineasParaCorregir,
  claveTrasCorregir,
  type CategoriaDelEnvio,
  type ParadaDelConteo,
} from "./recepcion-modelos-reglas";
import { agregarModeloEnCero, agregarPrendaEnCero, devolverModelo, quitarModelo, renombrarModelo } from "./recepcion-conteo-reglas";
import { agruparLineas, idCampoIdentificar, repartirSeparado, sinIdentificarDelGrupo, type GrupoDeLineas } from "./recepcion-grupos-reglas";
import { leerConteosDelEnvio, lineasParaContar, prendaCreadaDeNueva, TOPES_CONTEO, totalSeparado, type LineaParaContar, type Separado } from "./recepcion-conteo-reglas";
import type { LineaEnvio, RecibidoEnvio } from "./recepcion-envio-reglas";

const VESTIDOS = { id: "c-vestidos", nombre: "Vestidos", prefijo: "VES", familia: "vestidos" };
const FALDAS = { id: "c-faldas", nombre: "Faldas", prefijo: "FAL", familia: "faldas" };
const CAYLA = { id: "m-cayla", nombre: "CAYLA" };
const OTRA = { id: "m-otra", nombre: "Otra Marca" };
const SUR = { id: "p-sur", nombre: "Confecciones del Sur" };
const ANDINA = { id: "p-andina", nombre: "Textiles Andina" };

const linea = (id: string, enviado: number, extra: Partial<LineaEnvio> = {}): LineaEnvio => ({
  id,
  orden: { id: "o1", numero: "OC-000001" },
  posicion: 1,
  proveedor: SUR,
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

type Cuerpo = { contadas: number; separado?: Separado | Record<string, unknown>; en_stock?: number };

function deLaGuia(l: LineaEnvio, c: Cuerpo | null = null): LineaParaContar {
  const conteo = c
    ? (leerConteosDelEnvio({
        despacho_id: "d1",
        conteos: [
          {
            despacho_item_id: l.id,
            contadas: c.contadas,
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

const prendaSep = (productoId: string, nombre: string, cantidad: number, variantes: unknown = null) => ({ producto_id: productoId, nombre, cantidad, variantes });

const sofia = (extra: Partial<LineaEnvio> = {}) => linea("l-sofia", 5, { descripcion: "Vestido Sofía", prendaElegida: { productoId: "p-sofia", nombre: "Vestido Sofía", codigo: "VES-1" }, ...extra });
const antonella = (extra: Partial<LineaEnvio> = {}) => linea("l-anto", 3, { descripcion: "Vestido Antonella", prendaElegida: { productoId: "p-anto", nombre: "Vestido Antonella", codigo: "VES-2" }, ...extra });
const lima = (extra: Partial<LineaEnvio> = {}) => linea("l-lima", 7, { descripcion: "Vestido Lima", ...extra });

const grupo = (...ls: LineaParaContar[]): GrupoDeLineas => agruparLineas(ls)[0];

/** Deja lo escrito como si ya se hubiera guardado, para encadenar varios toques como los haría la persona. */
function aplicar(g: GrupoDeLineas, cambios: ReturnType<typeof repartirModelo>["cambios"]): GrupoDeLineas {
  const lineas = g.lineas.map((l) => {
    const c = cambios.find((x) => x.clave === l.clave);
    if (!c) return l;
    const base = l.conteo ?? deLaGuia(l.linea as LineaEnvio, { contadas: 0 }).conteo;
    return { ...l, conteo: { ...base!, contadas: c.contadas, separado: c.separado } };
  });
  return agruparLineas(lineas)[0];
}

describe("modelosDelGrupo", () => {
  it("lista lo anotado al comprar, sin contar todavía", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(lima()));
    expect(modelosDelGrupo(g).map((m) => [m.clave, m.nombre, m.esperadas, m.contadas, m.contado, m.estado])).toEqual([
      ["p-sofia", "Vestido Sofía", 5, 0, false, "por-contar"],
      ["nombre:vestido lima", "Vestido Lima", 7, 0, false, "por-contar"],
    ]);
  });

  it("dice cómo va cada uno: a medias, cuadra, sobran, no llegó", () => {
    const g = grupo(
      deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }),
      deLaGuia(antonella(), { contadas: 1, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 1)], nuevas: [] } }),
      deLaGuia(lima(), { contadas: 9, separado: { prendas: [], nuevas: [{ cantidad: 9, descripcion: "Vestido Lima" }] } }),
    );
    expect(modelosDelGrupo(g).map((m) => [m.nombre, m.estado])).toEqual([
      ["Vestido Sofía", "cuadra"],
      ["Vestido Antonella", "a-medias"],
      ["Vestido Lima", "sobran"],
    ]);
    const noLlego = grupo(deLaGuia(sofia(), { contadas: 0 }));
    expect(modelosDelGrupo(noLlego)[0].estado).toBe("no-llego");
  });

  it("un 0 no es «no llegó» si hay un número suelto de antes sin repartir; lo que ya entró al stock cuenta como suyo", () => {
    const suelto = grupo(deLaGuia(sofia(), { contadas: 4 }));
    expect(sinIdentificarDelGrupo(suelto)).toBe(4);
    expect(modelosDelGrupo(suelto)[0].estado).toBe("por-contar");
    const enStock = grupo(deLaGuia(sofia(), { contadas: 2, en_stock: 2 }));
    expect(modelosDelGrupo(enStock)[0]).toMatchObject({ estado: "a-medias", contadas: 2, enStock: 2 });
  });

  it("suma lo que llegó sin estar anotado, del catálogo o nuevo con nombre; las nuevas sin nombre no son un modelo", () => {
    const g = grupo(
      deLaGuia(sofia(), {
        contadas: 7,
        separado: { prendas: [prendaSep("p-x", "Vestido Mar", 2)], nuevas: [{ cantidad: 1, descripcion: "Vestido floral" }, { cantidad: 4, descripcion: null }] },
      }),
    );
    expect(modelosDelGrupo(g).map((m) => [m.clave, m.esperadas, m.contadas, m.estado])).toEqual([
      ["p-sofia", 5, 0, "por-contar"],
      ["p-x", null, 2, "fuera"],
      ["nombre:vestido floral", null, 1, "fuera"],
    ]);
  });

  it("anotada por nombre y después creada en el catálogo con ese nombre, sigue siendo el mismo modelo", () => {
    const g = grupo(deLaGuia(lima(), { contadas: 7, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 7)], nuevas: [] } }));
    expect(modelosDelGrupo(g).map((m) => [m.clave, m.productoId, m.esperadas, m.contadas, m.estado])).toEqual([["nombre:vestido lima", "p-lima", 7, 7, "cuadra"]]);
  });

  it("la misma prenda comprada en dos líneas es un solo modelo, con sus cantidades sumadas", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(sofia({ id: "l-sofia2" })));
    const [m] = modelosDelGrupo(g);
    expect(modelosDelGrupo(g)).toHaveLength(1);
    expect(m.esperadas).toBe(10);
  });
});

describe("paradas: lo que el Dial puede contar", () => {
  it("con modelos anotados, cada modelo es una parada", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(lima()));
    expect(hayQueIdentificar(g)).toBe(false);
    expect(paradasDelGrupo(g).map(nombreDeParada)).toEqual(["Vestido Sofía", "Vestido Lima"]);
  });

  it("sin nada anotado no hay fila: se agregan los modelos, y la categoría cuadra contra lo que dijeron", () => {
    const g = grupo(deLaGuia(linea("l1", 6)));
    expect(hayQueIdentificar(g)).toBe(false);
    expect(paradasDelGrupo(g)).toEqual([]);
    expect(camposDelConteoPorModelo(categoriasDelEnvio([g])).map((c) => c.nombre)).toEqual(["Los modelos de Vestidos"]);
  });

  it("si la compra anotó solo una parte, lo demás también entra como modelos, sin un total", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(linea("l2", 4)));
    expect(hayQueIdentificar(g)).toBe(false);
    expect(paradasDelGrupo(g).map(nombreDeParada)).toEqual(["Vestido Sofía"]);
  });

  it("un número suelto de antes, sin modelo al que atribuírselo, dice «Sin identificar» y se va al identificarlo", () => {
    const g = grupo(deLaGuia(linea("l1", 6), { contadas: 5 }));
    expect(paradasDelGrupo(g).map(nombreDeParada)).toEqual(["Sin identificar"]);
    const conModelo = grupo(deLaGuia(linea("l1", 6), { contadas: 5, separado: { prendas: [], nuevas: [{ cantidad: 5, descripcion: "Vestido Mar" }] } }));
    expect(paradasDelGrupo(conModelo).map(nombreDeParada)).toEqual(["Vestido Mar"]);
  });

  it("un modelo agregado a «Vestidos: 20» no está de más: lo que cuadra es la categoría", () => {
    const nuevas = [{ cantidad: 5, descripcion: "Vestido Mar" }];
    const g = grupo(deLaGuia(linea("l1", 20), { contadas: 5, separado: { prendas: [], nuevas } }));
    expect(modelosDelGrupo(g).map((m) => [m.nombre, m.estado])).toEqual([["Vestido Mar", "contado"]]);
    const cifras = cifrasDelResumen(categoriasDelEnvio([g]));
    expect([cifras.diferencia, cifras.estados.diferencia, cifras.estados.cuadran]).toEqual([-15, 1, 0]);
    const completa = grupo(deLaGuia(linea("l1", 20), { contadas: 20, separado: { prendas: [], nuevas: [{ cantidad: 20, descripcion: "Vestido Mar" }] } }));
    const cifrasCompleta = cifrasDelResumen(categoriasDelEnvio([completa]));
    expect([cifrasCompleta.diferencia, cifrasCompleta.estados.cuadran]).toEqual([0, 1]);
  });

  it("con todo anotado, lo que no estaba sigue estando de más", () => {
    const g = grupo(deLaGuia(sofia(), { contadas: 7, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [{ cantidad: 2, descripcion: "Vestido Mar" }] } }));
    expect(modelosDelGrupo(g).find((m) => m.nombre === "Vestido Mar")?.estado).toBe("fuera");
  });

  it("un nombre por defecto: el primer número libre; contado conviene cambiarlo, pero no frena, y al renombrarlo se libera", () => {
    const nuevas = [{ cantidad: 2, descripcion: "Vestido 1", porDefecto: true, nota: "con lazo" }, { cantidad: 0, descripcion: "Vestido 3", porDefecto: true }];
    const extra = (s: Separado): LineaParaContar => ({ ...deLaGuia(linea("x", 0), { contadas: totalSeparado(s), separado: { prendas: [], nuevas: [] } }), clave: "extra:1", linea: null, dijeron: null, conteo: { ...deLaGuia(linea("x", 0), { contadas: totalSeparado(s) }).conteo!, separado: s } });
    const c = categoriasDelEnvio(agruparLineas([extra({ prendas: [], nuevas })]));
    expect(nombrePorDefecto("Vestido", c[0])).toBe("Vestido 2");
    expect(nombrePorDefecto("Vestido", null)).toBe("Vestido 1");
    expect(c[0].paradas[0].modelo?.nota).toBe("con lazo");
    const campoNombre = camposDelConteoPorModelo(c).find((x) => x.nombre === "El nombre de Vestido 1");
    expect(campoNombre).toMatchObject({ requerido: false, sugerido: true, hecho: false });
    const renombrado = renombrarModelo({ prendas: [], nuevas }, "vestido 1", { nombre: " Vestido  Luna ", nota: null });
    expect(renombrado.nuevas[0]).toEqual({ cantidad: 2, descripcion: "Vestido Luna" });
    expect(camposDelConteoPorModelo(categoriasDelEnvio(agruparLineas([extra(renombrado)]))).some((x) => x.nombre.startsWith("El nombre de"))).toBe(false);
  });

  it("el tacho: solo en lo que agregó quien cuenta; al quitarlo baja lo contado", () => {
    const sep = { prendas: [prendaSep("p-x", "Vestido Sol", 2)], nuevas: [{ cantidad: 3, descripcion: "Vestido Mar" }] };
    const g = grupo(deLaGuia(sofia(), { contadas: 5, separado: sep }));
    const quitan = modelosDelGrupo(g).map((m) => [m.nombre, modeloSeQuita(m)]);
    expect(quitan).toEqual([["Vestido Sofía", false], ["Vestido Sol", true], ["Vestido Mar", true]]);
    expect(modeloSeQuita({ anotada: null, enStock: 1 })).toBe(false);
    const mar = modelosDelGrupo(g).find((m) => m.nombre === "Vestido Mar");
    const sinMar = quitarModelo(g.separado, { productoId: mar?.productoId ?? null, nombre: "vestido mar" });
    expect(sinMar.nuevas).toEqual([]);
    expect(aplicar(g, repartirOtroCambio(g, sinMar).cambios).contadas).toBe(2);
    expect(quitarModelo(g.separado, { productoId: "p-x", nombre: "Vestido Sol" }).prendas).toEqual([]);
  });

  it("«Deshacer» del tacho devuelve solo ese modelo: lo que se quitó después no revive", () => {
    const antes: Separado = { prendas: [{ productoId: "p-x", nombre: "Vestido Sol", codigo: null, cantidad: 2, variantes: null }], nuevas: [{ cantidad: 3, descripcion: "Vestido Mar" }, { cantidad: 0, descripcion: "Vestido 1", porDefecto: true }] };
    const sinUno = quitarModelo(antes, { productoId: null, nombre: "Vestido 1" });
    const sinDos = quitarModelo(sinUno, { productoId: null, nombre: "Vestido Mar" });
    const vuelve = devolverModelo(sinDos, antes, { productoId: null, nombre: "Vestido 1" });
    expect(vuelve.nuevas).toEqual([{ cantidad: 0, descripcion: "Vestido 1", porDefecto: true }]);
    const sinPrenda = quitarModelo(antes, { productoId: "p-x", nombre: "Vestido Sol" });
    expect(devolverModelo(sinPrenda, antes, { productoId: "p-x", nombre: "Vestido Sol" }).prendas).toEqual(antes.prendas);
    expect(devolverModelo(antes, antes, { productoId: null, nombre: "Vestido Mar" })).toBe(antes);
  });

  it("el resumen separa lo que falta contar de Compras de lo agregado en 0, que se descarta", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(lima(), { contadas: 0, separado: { prendas: [], nuevas: [{ cantidad: 0, descripcion: "Vestido Mar" }] } }));
    const cifras = cifrasDelResumen(categoriasDelEnvio([g]));
    expect(cifras.agregadosEnCero).toBe(1);
  });

  it("el foco: la elegida; si ya no está, otra de su grupo; si no, la primera sin contar", () => {
    const hecho = { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } };
    const paradas = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), hecho), deLaGuia(lima()), deLaGuia(linea("f", 2, { categoria: FALDAS }))])).flatMap((c) => c.paradas);
    expect(paradaEnFoco(paradas, paradas[1].clave)).toBe(paradas[1]);
    expect(paradaEnFoco(paradas, `${paradas[0].grupo.clave}::se-fue`)).toBe(paradas[0]);
    expect(nombreDeParada(paradaEnFoco(paradas, null)!)).toBe("Vestido Lima");
    expect(paradaEnFoco([], "x")).toBeNull();
  });

  it("una parada está contada aunque sea en 0; un modelo sin tocar, no", () => {
    const contada = paradasDelGrupo(grupo(deLaGuia(sofia(), { contadas: 0 })))[0];
    const sinTocar = paradasDelGrupo(grupo(deLaGuia(sofia())))[0];
    expect(paradaContada(contada)).toBe(true);
    expect(paradaContada(sinTocar)).toBe(false);
  });
});

describe("costoDeLaParada: lo que cuesta cada prenda de lo que se cuenta", () => {
  const paradaDe = (g: GrupoDeLineas, nombre: string) => paradasDelGrupo(g).find((p) => nombreDeParada(p) === nombre)!;

  it("un modelo dice el costo de su línea, no el de las demás", () => {
    const g = grupo(deLaGuia(sofia({ costoUnitario: 45.5 })), deLaGuia(antonella({ costoUnitario: 80 })));
    expect(costoDeLaParada(paradaDe(g, "Vestido Sofía"))).toEqual({ desde: 45.5, hasta: 45.5 });
    expect(costoDeLaParada(paradaDe(g, "Vestido Antonella"))).toEqual({ desde: 80, hasta: 80 });
  });

  it("la misma prenda comprada dos veces a distinto costo dice de uno a otro", () => {
    const g = grupo(deLaGuia(sofia({ costoUnitario: 30 })), deLaGuia(linea("l-sofia-2", 2, { descripcion: "Vestido Sofía", costoUnitario: 35, prendaElegida: { productoId: "p-sofia", nombre: "Vestido Sofía", codigo: "VES-1" } })));
    const c = costoDeLaParada(paradaDe(g, "Vestido Sofía"));
    expect(c).toEqual({ desde: 30, hasta: 35 });
    expect(textoDeCosto(c!)).toBe("S/\u00a030.00 a S/\u00a035.00");
  });

  it("lo corregido en el conteo le gana al costo de la orden", () => {
    const base = deLaGuia(sofia({ costoUnitario: 30 }), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } });
    const corregido = { ...base, conteo: { ...base.conteo!, costoUnitario: 33 } };
    expect(costoDeLaParada(paradaDe(grupo(corregido), "Vestido Sofía"))).toEqual({ desde: 33, hasta: 33 });
    const conPropio = { ...base, conteo: { ...base.conteo!, costoUnitario: 33, costosPrendas: { "p-sofia": 40 } } };
    expect(costoDeLaParada(paradaDe(grupo(conPropio), "Vestido Sofía"))).toEqual({ desde: 40, hasta: 40 });
  });

  it("un modelo anotado solo por su nombre también dice su costo, el propio si ya lo tiene", () => {
    const base = deLaGuia(lima({ costoUnitario: 25 }), { contadas: 7, separado: { prendas: [], nuevas: [{ cantidad: 7, descripcion: "Vestido Lima" }] } });
    expect(costoDeLaParada(paradaDe(grupo(base), "Vestido Lima"))).toEqual({ desde: 25, hasta: 25 });
    const conPropio = { ...base, conteo: { ...base.conteo!, costosPrendas: { "nueva:Vestido Lima": 27 } } };
    expect(costoDeLaParada(paradaDe(grupo(conPropio), "Vestido Lima"))).toEqual({ desde: 27, hasta: 27 });
  });

  it("lo que llegó sin estar anotado dice el costo de la línea donde quedó, no de todo el grupo", () => {
    const g = grupo(
      deLaGuia(sofia({ costoUnitario: 30 })),
      deLaGuia(antonella({ costoUnitario: 80 }), { contadas: 1, separado: { prendas: [prendaSep("p-otra", "Vestido Otro", 1)], nuevas: [] } }),
    );
    expect(costoDeLaParada(paradaDe(g, "Vestido Otro"))).toEqual({ desde: 80, hasta: 80 });
  });

  it("lo sin identificar de varias líneas dice de cuánto a cuánto", () => {
    const g = grupo(deLaGuia(linea("l1", 5, { costoUnitario: 20 }), { contadas: 1 }), deLaGuia(linea("l2", 5, { costoUnitario: 45 })));
    expect(costoDeLaParada(paradasDelGrupo(g)[0])).toEqual({ desde: 20, hasta: 45 });
  });

  it("sin costo, o en 0 porque nadie lo dijo, no dice nada", () => {
    expect(costoDeLaParada(paradasDelGrupo(grupo(deLaGuia(sofia({ costoUnitario: 0 }))))[0])).toBeNull();
  });

  it("se lee con sus miles", () => {
    expect(textoDeCosto({ desde: 1250.5, hasta: 1250.5 })).toBe("S/\u00a01,250.50");
  });
});

describe("categoriasDelEnvio: cada categoría una sola vez", () => {
  const delEnvio = () =>
    agruparLineas([
      deLaGuia(sofia()),
      deLaGuia(linea("f1", 2, { categoria: FALDAS, descripcion: "Falda Ariana" })),
      deLaGuia(antonella({ proveedor: ANDINA, marca: OTRA })),
    ]);

  it("no repite la categoría aunque venga de dos proveedores o marcas, y conserva el orden del envío", () => {
    const grupos = delEnvio();
    expect(grupos).toHaveLength(3);
    const categorias = categoriasDelEnvio(grupos);
    expect(categorias.map((c) => c.categoria?.nombre)).toEqual(["Vestidos", "Faldas"]);
    expect(categorias[0].paradas.map(nombreDeParada)).toEqual(["Vestido Sofía", "Vestido Antonella"]);
    expect(categorias[0].variosOrigenes).toBe(true);
    expect(categorias[1].variosOrigenes).toBe(false);
    expect(categorias[0].dijeron).toBe(8);
  });

  it("cada modelo sigue siendo de su grupo: contar uno no toca al otro proveedor", () => {
    const [vestidos] = categoriasDelEnvio(delEnvio());
    const anto = vestidos.paradas[1];
    expect(origenDelGrupo(anto.grupo)).toBe("Textiles Andina · Otra Marca");
    const r = repartirModelo(anto.grupo, anto.modelo!, 3);
    expect(r.cambios.map((c) => c.clave)).toEqual(["item:l-anto"]);
  });

  it("con guía, cuadra contra lo que dijeron", () => {
    const sinContar = categoriasDelEnvio(agruparLineas([deLaGuia(sofia())]))[0];
    expect(resumenDeCategoria(sinContar)).toBe("Dijeron 5 · sin contar");
    const contada = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 3 }), deLaGuia(lima())]))[0];
    expect(resumenDeCategoria(contada)).toBe("Dijeron 12 · Contaste 3 · Faltan 9");
    const grande = categoriasDelEnvio(agruparLineas([deLaGuia(linea("g", 12000, { descripcion: "Vestido Paula" }), { contadas: 9500 })]))[0];
    expect(resumenDeCategoria(grande)).toBe("Dijeron 12,000 · Contaste 9,500 · Faltan 2,500");
    expect(resumenDeCategoria(categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5 })]))[0])).toBe("Dijeron 5 · Contaste 5 · Cuadra");
    expect(resumenDeCategoria(categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 7 })]))[0])).toBe("Dijeron 5 · Contaste 7 · Sobran 2");
  });

  it("sin guía, lo contado y cuántos modelos trae", () => {
    const extra: LineaParaContar = { ...deLaGuia(linea("x", 0), { contadas: 2, separado: { prendas: [], nuevas: [{ cantidad: 2, descripcion: "Vestido Mar" }, { cantidad: 0, descripcion: "Vestido Sol" }] } }), clave: "extra:1", linea: null, dijeron: null };
    expect(resumenDeCategoria(categoriasDelEnvio(agruparLineas([extra]))[0])).toBe("2 contadas · 2 modelos");
  });

  it("está hecha solo con todo contado y sin nada por identificar", () => {
    const sep = { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] };
    expect(categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5, separado: sep })]))[0].hecha).toBe(true);
    expect(categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5 })]))[0].hecha).toBe(false);
    expect(categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5, separado: sep }), deLaGuia(lima())]))[0].hecha).toBe(false);
  });
});

describe("abrir una categoría no cambia lo que se cuenta", () => {
  it("abierta la de lo que se cuenta y, leyendo la lista, todas", () => {
    expect(categoriaAbierta(true, false, false)).toBe(true);
    expect(categoriaAbierta(false, false, false)).toBe(false);
    expect(categoriaAbierta(false, true, false)).toBe(true);
  });

  it("la persona la puede dejar al revés, también la de lo que se cuenta", () => {
    expect(categoriaAbierta(false, false, true)).toBe(true);
    expect(categoriaAbierta(true, false, true)).toBe(false);
    expect(categoriaAbierta(false, true, true)).toBe(false);
  });

  it("la llave es la categoría, aunque venga de dos proveedores; lo que no tiene categoría va solo", () => {
    const [a, b] = agruparLineas([deLaGuia(linea("l1", 1)), deLaGuia(linea("l2", 1, { proveedor: ANDINA }))]);
    expect(a.clave).not.toBe(b.clave);
    expect(claveDeCategoria(a)).toBe(claveDeCategoria(b));
    expect(claveDeCategoria(a)).toBe(categoriasDelEnvio([a, b])[0].clave);
    const sinCategoria = { ...a, principal: { ...a.principal, categoria: null } };
    expect(claveDeCategoria(sinCategoria)).toBe(a.clave);
  });
});

describe("categoriasEnOrden: por cantidad, de menos a más o de más a menos", () => {
  const modelo = (id: string, enviado: number, categoria = VESTIDOS) => linea(id, enviado, { categoria, descripcion: `Modelo ${id}`, prendaElegida: { productoId: `p-${id}`, nombre: `Modelo ${id}`, codigo: null } });
  const envio = (...conteos: Cuerpo[]) =>
    categoriasDelEnvio(
      agruparLineas([
        deLaGuia(modelo("a", 50), conteos[0] ?? null),
        deLaGuia(modelo("b", 900), conteos[1] ?? null),
        deLaGuia(modelo("c", 200), conteos[2] ?? null),
        deLaGuia(modelo("f1", 5000, FALDAS)),
        deLaGuia(modelo("f2", 3000, FALDAS)),
      ]),
    );
  const nombres = (c: { paradas: Parameters<typeof nombreDeParada>[0][] }) => c.paradas.map(nombreDeParada);

  it("sin orden deja todo como viene en la compra", () => {
    const categorias = envio();
    expect(categoriasEnOrden(categorias, null)).toBe(categorias);
  });

  it("de menos a más ordena las categorías por su total y, dentro, sus modelos", () => {
    const [primera, segunda] = categoriasEnOrden(envio(), "asc");
    expect(primera.categoria?.nombre).toBe("Vestidos");
    expect(nombres(primera)).toEqual(["Modelo a", "Modelo c", "Modelo b"]);
    expect(segunda.categoria?.nombre).toBe("Faldas");
    expect(nombres(segunda)).toEqual(["Modelo f2", "Modelo f1"]);
  });

  it("de más a menos, al revés", () => {
    const [primera, segunda] = categoriasEnOrden(envio(), "desc");
    expect(primera.categoria?.nombre).toBe("Faldas");
    expect(nombres(primera)).toEqual(["Modelo f1", "Modelo f2"]);
    expect(nombres(segunda)).toEqual(["Modelo b", "Modelo c", "Modelo a"]);
  });

  it("con la misma cantidad queda el orden de la compra", () => {
    const iguales = categoriasDelEnvio(agruparLineas([deLaGuia(modelo("a", 10)), deLaGuia(modelo("b", 10)), deLaGuia(modelo("c", 10))]));
    expect(nombres(categoriasEnOrden(iguales, "asc")[0])).toEqual(["Modelo a", "Modelo b", "Modelo c"]);
    expect(nombres(categoriasEnOrden(iguales, "desc")[0])).toEqual(["Modelo a", "Modelo b", "Modelo c"]);
  });

  it("va por lo que anotó Compras: contar no mueve las filas bajo el dedo de quien cuenta", () => {
    const antes = categoriasEnOrden(envio(), "desc");
    const contando = categoriasEnOrden(envio({ contadas: 40000 }, { contadas: 1 }), "desc");
    expect(contando.map((c) => nombres(c))).toEqual(antes.map((c) => nombres(c)));
  });

  it("lo que Compras no anotó va por lo contado", () => {
    const sep = { prendas: [prendaSep("p-otra", "Vestido Otro", 500)], nuevas: [] };
    const [vestidos] = categoriasEnOrden(categoriasDelEnvio(agruparLineas([deLaGuia(modelo("a", 50), { contadas: 550, separado: sep }), deLaGuia(modelo("b", 900))])), "desc");
    expect(nombres(vestidos)).toEqual(["Modelo b", "Vestido Otro", "Modelo a"]);
  });

  it("no pierde nada ni toca la lista original", () => {
    const categorias = envio();
    const original = categorias.map((c) => nombres(c));
    const ordenadas = categoriasEnOrden(categorias, "asc");
    expect(ordenadas.flatMap((c) => nombres(c)).sort()).toEqual(original.flat().sort());
    expect(categorias.map((c) => nombres(c))).toEqual(original);
  });

  it("«Falta: …» de la guía dice los modelos en el orden en que se ven", () => {
    const campos = camposDelConteoPorModelo(categoriasEnOrden(envio(), "desc"));
    expect(campos.map((c) => c.nombre)).toEqual(["Modelo f1", "Modelo f2", "Modelo b", "Modelo c", "Modelo a"]);
  });

  it("el pie de la lista no repite lo que falta por contar: solo dice lo demás (cambio 3 de /formidable)", () => {
    const categorias = envio();
    const paradas = categorias.flatMap((c) => c.paradas);
    const deContar = camposDelConteoPorModelo(categorias);
    // Contar cada modelo lo dice la línea de avance: en el pie no queda nada.
    expect(deContar.length).toBeGreaterThan(0);
    expect(faltaAparteDeContar(deContar, paradas)).toEqual([]);
    // Lo que no es contar se queda: elegir quién cuenta, una categoría sin modelos, prendas sin identificar.
    const quien = { id: "quien-cuenta", nombre: "Quién cuenta", requerido: true, hecho: false, pendiente: "Elige quién está contando." };
    const sinModelos = { id: idCampoCategoria("vestidos"), nombre: "Los modelos de Vestidos", requerido: true, hecho: false, pendiente: "Agrega cada modelo." };
    expect(faltaAparteDeContar([quien, ...deContar, sinModelos], paradas).map((c) => c.nombre)).toEqual(["Quién cuenta", "Los modelos de Vestidos"]);
    // Un nombre que conviene poner usa el id de su modelo, pero no es contar (no es requerido): también se queda.
    const nombre = { id: idCampoParada(paradas[0]), nombre: "El nombre de Vestido 1", requerido: false, sugerido: true, hecho: false, pendiente: "Ponle su nombre." };
    expect(faltaAparteDeContar([nombre, ...deContar], paradas)).toEqual([nombre]);
  });
});

describe("el filtro por proveedor y marca", () => {
  const grupos = () =>
    agruparLineas([
      deLaGuia(sofia()),
      deLaGuia(linea("f1", 2, { categoria: FALDAS, descripcion: "Falda Ariana", marca: OTRA })),
      deLaGuia(antonella({ proveedor: ANDINA, marca: OTRA })),
    ]);

  it("deja solo las categorías y modelos de ese proveedor o marca", () => {
    const delSur = gruposDelFiltro(grupos(), { ...SIN_FILTRO, proveedorId: SUR.id });
    expect(categoriasDelEnvio(delSur).flatMap((c) => c.paradas).map(nombreDeParada)).toEqual(["Vestido Sofía", "Falda Ariana"]);
    const deOtra = gruposDelFiltro(grupos(), { ...SIN_FILTRO, marcaId: OTRA.id });
    expect(categoriasDelEnvio(deOtra).map((c) => c.categoria?.nombre)).toEqual(["Faldas", "Vestidos"]);
    const ambos = gruposDelFiltro(grupos(), { ...SIN_FILTRO, proveedorId: ANDINA.id, marcaId: OTRA.id });
    expect(categoriasDelEnvio(ambos).flatMap((c) => c.paradas).map(nombreDeParada)).toEqual(["Vestido Antonella"]);
  });

  it("cada filtro ofrece lo que queda con el otro puesto, para no llegar a una lista vacía", () => {
    const todas = opcionesDelFiltro(grupos(), SIN_FILTRO);
    expect(todas.proveedores.map((o) => o.etiqueta)).toEqual(["Confecciones del Sur", "Textiles Andina"]);
    expect(todas.marcas.map((o) => o.etiqueta)).toEqual(["CAYLA", "Otra Marca"]);
    const conAndina = opcionesDelFiltro(grupos(), { ...SIN_FILTRO, proveedorId: ANDINA.id });
    expect(conAndina.marcas.map((o) => o.etiqueta)).toEqual(["Otra Marca"]);
    const conCayla = opcionesDelFiltro(grupos(), { ...SIN_FILTRO, marcaId: CAYLA.id });
    expect(conCayla.proveedores.map((o) => o.etiqueta)).toEqual(["Confecciones del Sur"]);
  });

  it("con un solo proveedor o marca en el envío, ese filtro no hace falta", () => {
    const uno = opcionesDelFiltro(agruparLineas([deLaGuia(sofia()), deLaGuia(lima())]), SIN_FILTRO);
    expect(uno.hayQueFiltrarProveedor).toBe(false);
    expect(uno.hayQueFiltrarMarca).toBe(false);
    expect(opcionesDelFiltro(grupos(), SIN_FILTRO).hayQueFiltrarProveedor).toBe(true);
  });

  it("lo que llegó sin proveedor se puede filtrar como «Por confirmar»", () => {
    const g = agruparLineas([deLaGuia(sofia({ proveedor: null as never })), deLaGuia(antonella())]);
    const o = opcionesDelFiltro(g, SIN_FILTRO);
    expect(o.proveedores).toContainEqual({ valor: SIN_PROVEEDOR, etiqueta: "Por confirmar" });
    expect(gruposDelFiltro(g, { ...SIN_FILTRO, proveedorId: SIN_PROVEEDOR })).toHaveLength(1);
  });
});

describe("Re stock, Producto nuevo y los estados del resumen", () => {
  const lineas = () => [deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }), deLaGuia(antonella()), deLaGuia(lima())];
  const todas = () => categoriasDelEnvio(agruparLineas(lineas()));

  it("el tipo lo dice lo que anotó Compras: con prenda del catálogo es re stock; solo con nombre, nuevo; un total no es ninguno", () => {
    const porNombre = new Map(todas()[0].paradas.map((p) => [nombreDeParada(p), tipoDeParada(p)]));
    expect(porNombre.get("Vestido Sofía")).toBe("restock");
    expect(porNombre.get("Vestido Lima")).toBe("nuevo");
    const sinModelos = categoriasDelEnvio(agruparLineas([deLaGuia(linea("l-suelta", 9), { contadas: 9 })]));
    expect(tipoDeParada(sinModelos[0].paradas[0])).toBeNull();
  });

  it("uno anotado solo por su nombre sigue siendo nuevo después de crearlo al recibir", () => {
    const [c] = categoriasDelEnvio(agruparLineas([deLaGuia(lima(), { contadas: 7, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 7)], nuevas: [] } })]));
    const p = c.paradas.find((x) => nombreDeParada(x) === "Vestido Lima");
    expect(p?.modelo?.productoId).toBe("p-lima");
    expect(p && tipoDeParada(p)).toBe("nuevo");
  });

  it("lo que no estaba anotado lo dice su prenda: del catálogo, re stock; solo con nombre, nuevo", () => {
    const [c] = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-otra", "Vestido Otro", 2)], nuevas: [{ cantidad: 3, descripcion: "Vestido Raro" }] } })]));
    const porNombre = new Map(c.paradas.map((p) => [nombreDeParada(p), tipoDeParada(p)]));
    expect(porNombre.get("Vestido Otro")).toBe("restock");
    expect(porNombre.get("Vestido Raro")).toBe("nuevo");
  });

  it("cada parada cae en un solo estado: por contar, cuadra o con diferencia", () => {
    const [c] = categoriasDelEnvio(
      agruparLineas([
        deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }),
        deLaGuia(antonella(), { contadas: 1, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 1)], nuevas: [] } }),
        deLaGuia(lima()),
      ]),
    );
    const porNombre = new Map(c.paradas.map((p) => [nombreDeParada(p), estadoDeParada(p)]));
    expect(porNombre.get("Vestido Sofía")).toBe("cuadran");
    expect(porNombre.get("Vestido Antonella")).toBe("diferencia");
    expect(porNombre.get("Vestido Lima")).toBe("por-contar");
  });

  it("tallas para después: lo contado que todavía no tiene tallas y colores", () => {
    const conTallas = [{ variante_id: "v1", cantidad: 5, danadas: 0, danada_solucion: null, talla: "S", color: "Negro", codigo: null }];
    const [c] = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5, conTallas)], nuevas: [] } }), deLaGuia(antonella(), { contadas: 3, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 3)], nuevas: [] } }), deLaGuia(lima())]));
    const porNombre = new Map(c.paradas.map((p) => [nombreDeParada(p), tallasParaDespues(p)]));
    expect(porNombre.get("Vestido Sofía")).toBe(false);
    expect(porNombre.get("Vestido Antonella")).toBe(true);
    expect(porNombre.get("Vestido Lima")).toBe(false);
  });

  it("por llevar al stock: lo que ya tiene tallas y colores y todavía no entró (ADR-0645)", () => {
    const conTallas = [{ variante_id: "v1", cantidad: 5, danadas: 0, danada_solucion: null, talla: "S", color: "Negro", codigo: null }];
    const lineas = [deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5, conTallas)], nuevas: [] } }), deLaGuia(antonella(), { contadas: 3, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 3)], nuevas: [] } }), deLaGuia(lima())];
    const [c] = categoriasDelEnvio(agruparLineas(lineas));
    const porNombre = new Map(c.paradas.map((p) => [nombreDeParada(p), porLlevarAlStock(p)]));
    // Sofía está repartida; Antonella está contada pero sin tallas; Lima ni se contó.
    expect(porNombre.get("Vestido Sofía")).toBe(true);
    expect(porNombre.get("Vestido Antonella")).toBe(false);
    expect(porNombre.get("Vestido Lima")).toBe(false);
    expect(cifrasDelResumen([c]).estados.llevar).toBe(1);
    // El filtro deja solo esos.
    const filtradas = categoriasDelFiltro(agruparLineas(lineas), { ...SIN_FILTRO, estado: "llevar" });
    expect(filtradas.flatMap((x) => x.paradas).map(nombreDeParada)).toEqual(["Vestido Sofía"]);
  });

  it("lo que se pidió hacer ahora no se cuenta «para después»", () => {
    const [c] = categoriasDelEnvio(agruparLineas([deLaGuia(antonella(), { contadas: 3, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 3)], nuevas: [] } })]));
    const p = c.paradas[0];
    expect(tallasParaDespues(p)).toBe(true);
    expect(tallasParaDespues(p, new Set([p.clave]))).toBe(false);
    expect(cifrasDelResumen([c], new Set([p.clave])).estados.despues).toBe(0);
    expect(categoriasDelFiltro(agruparLineas(c.grupos.flatMap((g) => g.lineas)), { ...SIN_FILTRO, estado: "despues" }, null, new Set([p.clave]))).toEqual([]);
  });

  describe("«Faltan tallas» y «Tallas para después», dos filtros que no se pisan (tarea 10, 2026-11-14)", () => {
    // Sofía y Antonella se contaron sin tallas; la persona pidió repartir Antonella ahora y dejó Sofía para después. Lima no se contó.
    const lineas = () => [
      deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }),
      deLaGuia(antonella(), { contadas: 3, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 3)], nuevas: [] } }),
      deLaGuia(lima()),
    ];
    const paradasDe = (ls: ReturnType<typeof lineas>) => categoriasDelEnvio(agruparLineas(ls)).flatMap((c) => c.paradas);
    const claveDe = (ps: readonly ParadaDelConteo[], nombre: string) => ps.find((p) => nombreDeParada(p) === nombre)!.clave;
    const enAhoraDe = (ps: readonly ParadaDelConteo[], ...nombres: string[]) => new Set(nombres.map((n) => claveDe(ps, n)));
    const nombresDelFiltro = (ls: ReturnType<typeof lineas>, estado: "faltan-tallas" | "despues", enAhora: ReadonlySet<string>) =>
      categoriasDelFiltro(agruparLineas(ls), { ...SIN_FILTRO, estado }, null, enAhora).flatMap((c) => c.paradas).map(nombreDeParada);

    it("«Faltan tallas» junta lo contado, sin tallas y pedido para ahora", () => {
      const ps = paradasDe(lineas());
      const enAhora = enAhoraDe(ps, "Vestido Antonella");
      expect(ps.filter((p) => faltanTallas(p, enAhora)).map(nombreDeParada)).toEqual(["Vestido Antonella"]);
      expect(nombresDelFiltro(lineas(), "faltan-tallas", enAhora)).toEqual(["Vestido Antonella"]);
      expect(nombresDelFiltro(lineas(), "despues", enAhora)).toEqual(["Vestido Sofía"]);
      const cifras = cifrasDelResumen(categoriasDelEnvio(agruparLineas(lineas())), enAhora);
      expect(cifras.estados["faltan-tallas"]).toBe(1);
      expect(cifras.estados.despues).toBe(1);
      // Sin saber qué se pidió para ahora, nada lleva el aviso: todo lo contado sin tallas es «para después», como en producción.
      expect(ps.some((p) => faltanTallas(p))).toBe(false);
    });

    it("un modelo de un envío con aviso entra en «Faltan tallas» aunque su fila diga «Faltan N» o «Sobran N»", () => {
      const conTallas = [{ variante_id: "v1", cantidad: 4, danadas: 0, danada_solucion: null, talla: "S", color: "Negro", codigo: null }];
      // La fila lleva UN solo aviso, el más urgente: «Faltan 6» (a medias) o «Sobran 2» van antes que el ámbar «Faltan tallas» (`EstadoModelo`). La regla, en cambio, es de lo contado sin
      // tallas que se pidió repartir ahora: ese modelo está igual en el filtro, en el número de la píldora y en el pie, y no en «Tallas para después». Si el filtro se limitara a las filas
      // con el aviso ámbar, quedaría fuera de los dos filtros de tallas.
      for (const [contadas, estado] of [[4, "a-medias"], [12, "sobran"]] as const) {
        // Sofía vino anotada por 10, sin tallas y pedida para ahora; Lima ya tiene sus tallas y es desde donde se mira.
        const ls = [
          deLaGuia(sofia({ enviado: 10 }), { contadas, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", contadas)], nuevas: [] } }),
          deLaGuia(lima(), { contadas: 4, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 4, conTallas)], nuevas: [] } }),
        ];
        const ps = paradasDe(ls);
        expect(ps.find((p) => nombreDeParada(p) === "Vestido Sofía")?.modelo).toMatchObject({ esperadas: 10, contadas, estado, conTallas: false });
        const enAhora = enAhoraDe(ps, "Vestido Sofía");
        expect(nombresDelFiltro(ls, "faltan-tallas", enAhora)).toEqual(["Vestido Sofía"]);
        expect(nombresDelFiltro(ls, "despues", enAhora)).toEqual([]);
        const cifras = cifrasDelResumen(categoriasDelEnvio(agruparLineas(ls)), enAhora);
        expect(cifras.estados["faltan-tallas"]).toBe(1);
        expect(cifras.estados.despues).toBe(0);
        expect(nombreDeParada(siguienteFaltanTallas(ps, claveDe(ps, "Vestido Lima"), enAhora)!)).toBe("Vestido Sofía");
      }
    });

    it("ningún modelo está en los dos, con cualquier reparto de «ahora» y «después»", () => {
      const ps = paradasDe(lineas());
      const nombres = ps.map(nombreDeParada);
      // Todas las formas de repartir los tres modelos entre ahora y después.
      for (let mascara = 0; mascara < 1 << nombres.length; mascara++) {
        const enAhora = enAhoraDe(ps, ...nombres.filter((_, i) => mascara & (1 << i)));
        for (const p of ps) {
          expect(faltanTallas(p, enAhora) && tallasParaDespues(p, enAhora)).toBe(false);
          // Y entre los dos cubren justo lo contado sin tallas: nada se queda sin filtro que lo junte.
          expect(faltanTallas(p, enAhora) || tallasParaDespues(p, enAhora)).toBe(!!p.modelo && p.modelo.contadas > 0 && !p.modelo.conTallas);
        }
        const a = nombresDelFiltro(lineas(), "faltan-tallas", enAhora);
        const b = nombresDelFiltro(lineas(), "despues", enAhora);
        expect(a.filter((n) => b.includes(n))).toEqual([]);
      }
    });

    it("el pie lleva al siguiente de «Faltan tallas», da la vuelta y no nombra el que se mira", () => {
      const conTallas = [{ variante_id: "v1", cantidad: 4, danadas: 0, danada_solucion: null, talla: "S", color: "Negro", codigo: null }];
      const ls = [...lineas().slice(0, 2), deLaGuia(lima(), { contadas: 4, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 4, conTallas)], nuevas: [] } })];
      const ps = paradasDe(ls);
      // Las dos sin tallas se pidieron para ahora: el pie las recorre.
      const enAhora = enAhoraDe(ps, "Vestido Sofía", "Vestido Antonella");
      const lleva = (desde: string | null) => {
        const p = siguienteFaltanTallas(ps, desde, enAhora);
        return p ? nombreDeParada(p) : null;
      };
      const conAviso = ps.filter((p) => faltanTallas(p, enAhora)).map(nombreDeParada);
      expect(conAviso).toHaveLength(2);
      expect(lleva(claveDe(ps, "Vestido Lima"))).toBe(conAviso[0]);
      expect(lleva(claveDe(ps, conAviso[0]))).toBe(conAviso[1]);
      expect(lleva(claveDe(ps, conAviso[1]))).toBe(conAviso[0]);
      expect(lleva(null)).toBe(conAviso[0]);
      // Lo que se dejó para después no tiene el aviso: el pie no lleva a él.
      expect(siguienteFaltanTallas(ps, claveDe(ps, conAviso[0]), enAhoraDe(ps, conAviso[0]))).toBeNull();
    });

    it("con un filtro puesto, el pie solo busca en lo que la lista muestra", () => {
      const conTallas = (n: number) => [{ variante_id: "v1", cantidad: n, danadas: 0, danada_solucion: null, talla: "S", color: "Negro", codigo: null }];
      // Sofía y Lima están repartidas y por llevar al stock; Antonella se pidió para ahora y no tiene tallas.
      const ls = [
        deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5, conTallas(5))], nuevas: [] } }),
        deLaGuia(antonella(), { contadas: 3, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 3)], nuevas: [] } }),
        deLaGuia(lima(), { contadas: 4, separado: { prendas: [prendaSep("p-lima", "Vestido Lima", 4, conTallas(4))], nuevas: [] } }),
      ];
      const ps = paradasDe(ls);
      const enAhora = enAhoraDe(ps, "Vestido Antonella");
      const desde = claveDe(ps, "Vestido Sofía");
      // Sin filtro, el pie lleva a Antonella.
      expect(nombreDeParada(siguienteFaltanTallas(ps, desde, enAhora, null)!)).toBe("Vestido Antonella");
      // Con «Por llevar al stock», Antonella no se ve: el pie no la nombra y dice «Es el último de lo que filtraste».
      const aLaVista = categoriasDelFiltro(agruparLineas(ls), { ...SIN_FILTRO, estado: "llevar" }, desde, enAhora).flatMap((c) => c.paradas);
      expect(aLaVista.map(nombreDeParada)).not.toContain("Vestido Antonella");
      expect(siguienteFaltanTallas(ps, desde, enAhora, aLaVista)).toBeNull();
      // Con «Faltan tallas» puesto, sí: está a la vista.
      const conElFiltro = categoriasDelFiltro(agruparLineas(ls), { ...SIN_FILTRO, estado: "faltan-tallas" }, desde, enAhora).flatMap((c) => c.paradas);
      expect(nombreDeParada(siguienteFaltanTallas(ps, desde, enAhora, conElFiltro)!)).toBe("Vestido Antonella");
      // Una búsqueda que la deja fuera también cuenta como filtro.
      const buscando = categoriasDelFiltro(agruparLineas(ls), { ...SIN_FILTRO, texto: "lima" }, desde, enAhora).flatMap((c) => c.paradas);
      expect(siguienteFaltanTallas(ps, desde, enAhora, buscando)).toBeNull();
    });
  });

  it("las cifras del resumen son las de TODO el envío", () => {
    const r = cifrasDelResumen(todas());
    expect(r.dijeron).toBe(15);
    expect(r.contadas).toBe(5);
    expect(r.diferencia).toBe(0);
    expect(Math.round(r.avance ?? 0)).toBe(33);
    expect(r.estados).toEqual({ cuadran: 1, diferencia: 0, "por-contar": 2, "faltan-tallas": 0, despues: 1, llevar: 0 });
    expect(r.tipos).toEqual({ restock: { modelos: 2, contados: 1 }, nuevo: { modelos: 1, contados: 0 } });
  });

  it("la línea de arriba de la lista: qué falta, o cómo quedó (ADR-0645)", () => {
    // Uno contado y dos por contar.
    expect(fraseDelAvance(cifrasDelResumen(todas()))).toEqual({ texto: "Faltan 2 modelos por contar", tono: null });
    const uno = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }), deLaGuia(lima())]));
    expect(fraseDelAvance(cifrasDelResumen(uno))?.texto).toBe("Falta 1 modelo por contar");
    // Todo contado y cuadra: verde.
    const cuadra = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } })]));
    expect(fraseDelAvance(cifrasDelResumen(cuadra))).toEqual({ texto: "Todo contado", tono: "verde" });
    // Todo contado y no cuadra: ámbar, con la diferencia.
    const falta = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 3, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 3)], nuevas: [] } })]));
    expect(fraseDelAvance(cifrasDelResumen(falta))).toEqual({ texto: "Todo contado · diferencia −2", tono: "ambar" });
    // Sin nada que contar todavía, no dice nada.
    expect(fraseDelAvance(cifrasDelResumen([]))).toBeNull();
  });

  it("la etiqueta del número: «contadas» mientras se cuenta, «Llegaron N de M» al terminar (auditoría 2026-11-12)", () => {
    expect(etiquetaDelAvance(cifrasDelResumen(todas()), false)).toEqual({ antes: "", despues: "de 15 prendas contadas" });
    const falta = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 3, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 3)], nuevas: [] } })]));
    expect(etiquetaDelAvance(cifrasDelResumen(falta), false)).toEqual({ antes: "Llegaron", despues: "de 5" });
    // Sin aviso no hay «de N».
    expect(etiquetaDelAvance({ contadas: 1, dijeron: null, estados: { cuadran: 0, diferencia: 0, "por-contar": 1, "faltan-tallas": 0, despues: 0, llevar: 0 } }, true).despues).toBe("prenda contada");
    expect(etiquetaDelAvance({ contadas: 4, dijeron: null, estados: { cuadran: 1, diferencia: 0, "por-contar": 0, "faltan-tallas": 0, despues: 0, llevar: 0 } }, true)).toEqual({ antes: "Llegaron", despues: "prendas" });
    // Una sola prenda que se esperaba y llegó.
    expect(etiquetaDelAvance({ contadas: 1, dijeron: 1, estados: { cuadran: 1, diferencia: 0, "por-contar": 0, "faltan-tallas": 0, despues: 0, llevar: 0 } }, false)).toEqual({ antes: "Llegó", despues: "de 1" });
    expect(etiquetaDelAvance({ contadas: 0, dijeron: 1, estados: { cuadran: 0, diferencia: 0, "por-contar": 1, "faltan-tallas": 0, despues: 0, llevar: 0 } }, false).despues).toBe("de 1 prenda contada");
  });

  it("sin aviso, todo contado es verde aunque no haya con qué comparar", () => {
    const suelta: LineaParaContar = { clave: "extra:1", linea: null, conteo: deLaGuia(linea("x", 0), { contadas: 4 }).conteo, categoria: VESTIDOS, marca: CAYLA, proveedor: SUR, dijeron: null };
    expect(fraseDelAvance(cifrasDelResumen(categoriasDelEnvio(agruparLineas([suelta]))))).toEqual({ texto: "Todo contado", tono: "verde" });
  });

  it("lo que falta contar no es todavía un faltante", () => {
    const [c] = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 3, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 3)], nuevas: [] } }), deLaGuia(lima())]));
    const r = cifrasDelResumen([c]);
    expect(r.diferencia).toBe(-2);
  });

  it("lo contado que no es de ningún modelo también cuenta, en el total y en la diferencia", () => {
    const [c] = categoriasDelEnvio(agruparLineas([deLaGuia(sofia({ enviado: 12 }), { contadas: 8, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 3)], nuevas: [] } })]));
    const r = cifrasDelResumen([c]);
    expect(r.contadas).toBe(8);
    expect(r.dijeron).toBe(12);
    expect(r.diferencia).toBe(-4);
  });

  it("un total y sus modelos no se suman dos veces", () => {
    // La compra no anotó qué prendas eran: se cuenta el total y, de ese total, ya se dijo qué son 3.
    const [c] = categoriasDelEnvio(agruparLineas([deLaGuia(linea("l-mix", 12), { contadas: 8, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 3)], nuevas: [] } })]));
    expect(c.paradas.some((p) => !p.modelo)).toBe(true);
    const r = cifrasDelResumen([c]);
    expect(r.contadas).toBe(8);
    expect(r.diferencia).toBe(-4);
  });

  it("sin aviso no hay lo que dijeron: ni avance ni diferencia con qué comparar", () => {
    const suelta: LineaParaContar = { clave: "extra:1", linea: null, conteo: deLaGuia(linea("x", 0), { contadas: 4 }).conteo, categoria: VESTIDOS, marca: CAYLA, proveedor: SUR, dijeron: null };
    const r = cifrasDelResumen(categoriasDelEnvio(agruparLineas([suelta])));
    expect(r.dijeron).toBeNull();
    expect(r.avance).toBeNull();
    expect(r.contadas).toBe(4);
  });

  it("una diferencia se lee con su signo", () => {
    expect([conSigno(3), conSigno(-1200), conSigno(0)]).toEqual(["+3", "−1,200", "0"]);
  });

  it("el avance de una categoría: con lo que dijeron, su parte; sin eso, lleno si se contó algo", () => {
    expect(avanceDeCategoria({ dijeron: 200, contadas: 50 })).toBe(25);
    expect(avanceDeCategoria({ dijeron: null, contadas: 3 })).toBe(100);
    expect(avanceDeCategoria({ dijeron: null, contadas: 0 })).toBe(0);
  });

  describe("el filtro completo", () => {
    const gs = () => agruparLineas(lineas());

    it("por tipo deja solo esos, y las cifras de la categoría pasan a ser las de lo que se ve", () => {
      const [c] = categoriasDelFiltro(gs(), { ...SIN_FILTRO, tipo: "nuevo" });
      expect(c.paradas.map(nombreDeParada)).toEqual(["Vestido Lima"]);
      expect(c.dijeron).toBe(7);
      expect(c.contadas).toBe(0);
    });

    it("por estado y por búsqueda, sin tildes ni mayúsculas", () => {
      expect(categoriasDelFiltro(gs(), { ...SIN_FILTRO, estado: "por-contar" })[0].paradas.map(nombreDeParada)).toEqual(["Vestido Antonella", "Vestido Lima"]);
      expect(categoriasDelFiltro(gs(), { ...SIN_FILTRO, texto: "SOFIA" })[0].paradas.map(nombreDeParada)).toEqual(["Vestido Sofía"]);
      expect(categoriasDelFiltro(gs(), { ...SIN_FILTRO, texto: "confecciones" })[0].paradas).toHaveLength(3);
    });

    it("una categoría sin nada que mostrar no sale", () => {
      expect(categoriasDelFiltro(gs(), { ...SIN_FILTRO, texto: "no existe" })).toEqual([]);
    });

    it("lo que se está contando no se va de la lista al salir del estado filtrado, sí si no coincide con lo buscado", () => {
      const clave = todas()[0].paradas.find((p) => nombreDeParada(p) === "Vestido Sofía")?.clave ?? null;
      const conEl = categoriasDelFiltro(gs(), { ...SIN_FILTRO, estado: "por-contar" }, clave);
      expect(conEl[0].paradas.map(nombreDeParada)).toEqual(["Vestido Sofía", "Vestido Antonella", "Vestido Lima"]);
      expect(categoriasDelFiltro(gs(), { ...SIN_FILTRO, texto: "lima" }, clave)[0].paradas.map(nombreDeParada)).toEqual(["Vestido Lima"]);
    });

    it("hayFiltro: un texto de puros espacios no filtra", () => {
      expect(hayFiltro(SIN_FILTRO)).toBe(false);
      expect(hayFiltro({ ...SIN_FILTRO, texto: "   " })).toBe(false);
      expect(hayFiltro({ ...SIN_FILTRO, tipo: "nuevo" })).toBe(true);
    });

    it("filtrosPuestos: lo que cuenta el botón «Filtros»; buscar no es un filtro puesto", () => {
      expect(filtrosPuestos(SIN_FILTRO)).toBe(0);
      expect(filtrosPuestos({ ...SIN_FILTRO, texto: "sofia" })).toBe(0);
      expect(filtrosPuestos({ ...SIN_FILTRO, tipo: "nuevo", estado: "por-contar" })).toBe(2);
      expect(filtrosPuestos({ proveedorId: SUR.id, marcaId: CAYLA.id, tipo: "restock", estado: "despues", texto: "" })).toBe(4);
    });
  });

  describe("moverse por la lista", () => {
    const paradas = () => todas()[0].paradas;

    it("el segundo toque de un doble clic no salta otro modelo", () => {
      expect(esToqueRepetido(1000, 1120)).toBe(true);
      expect(esToqueRepetido(1000, 1400)).toBe(false);
      expect(esToqueRepetido(0, 5000)).toBe(false);
    });

    it("al cambiar el filtro: si lo que se cuenta sigue a la vista, no se mueve; si no, a lo primero sin contar", () => {
      const lista = todas();
      const sofiaClave = paradas()[0].clave;
      expect(focoTrasElFiltro(lista, sofiaClave)).toBe(sofiaClave);
      const soloNuevo = categoriasDelFiltro(agruparLineas(lineas()), { ...SIN_FILTRO, tipo: "nuevo" });
      expect(focoTrasElFiltro(soloNuevo, sofiaClave)).toBe(soloNuevo[0].paradas[0].clave);
    });

    it("sin nada a la vista se queda donde está", () => {
      expect(focoTrasElFiltro([], "x")).toBe("x");
    });

    it("«Faltan N por contar» lleva al modelo que se mira si no se contó; si no, al primero sin contar desde ahí (cambio 3 de /formidable)", () => {
      const ps = paradas();
      const porNombre = (n: string) => ps.find((p) => nombreDeParada(p) === n)!;
      const [sofia, antonella, lima] = ["Vestido Sofía", "Vestido Antonella", "Vestido Lima"].map(porNombre);
      // El que se mira no está contado: es él.
      expect(primeroPorContar(ps, antonella.clave)?.clave).toBe(antonella.clave);
      // El que se mira ya está contado: el primero sin contar hacia adelante.
      expect(primeroPorContar(ps, sofia.clave)?.clave).toBe(siguientePendiente(ps, sofia.clave)?.clave);
      expect(paradaContada(primeroPorContar(ps, sofia.clave)!)).toBe(false);
      // Sin nada en foco, el primero sin contar de la lista.
      expect(primeroPorContar(ps, null)?.clave).toBe(ps.find((p) => !paradaContada(p))!.clave);
      // Con todo contado no hay adónde ir.
      expect(primeroPorContar([sofia], sofia.clave)).toBeNull();
      expect(primeroPorContar([], null)).toBeNull();
      expect(lima).toBeDefined();
    });

    it("al final de la lista, lo que sigue es lo que quedó sin contar: da la vuelta y no se devuelve a sí mismo (ADR-0645)", () => {
      // Sofía ya está contada; Antonella y Lima, no.
      const ps = paradas();
      const porNombre = (n: string) => ps.find((p) => nombreDeParada(p) === n)!;
      const [sofia, antonella, lima] = ["Vestido Sofía", "Vestido Antonella", "Vestido Lima"].map(porNombre);
      // Desde el último, sin contar: vuelve al primero que falta, saltándose lo contado.
      const ultimo = ps[ps.length - 1];
      const otroSinContar = ps.find((p) => p.clave !== ultimo.clave && !paradaContada(p))!;
      expect(siguientePendiente(ps, ultimo.clave)?.clave).toBe(otroSinContar.clave);
      // Desde lo contado, el primero que falta hacia adelante.
      expect(paradaContada(sofia)).toBe(true);
      expect(siguientePendiente(ps, sofia.clave)).not.toBeNull();
      expect(siguientePendiente(ps, sofia.clave)?.clave).not.toBe(sofia.clave);
      // Lo que se está contando nunca es «lo pendiente», aunque no esté contado.
      expect(siguientePendiente(ps, antonella.clave)?.clave).toBe(lima.clave);
      expect(siguientePendiente(ps, lima.clave)?.clave).toBe(antonella.clave);
      // Con todo lo demás contado, no hay a dónde ir.
      expect(siguientePendiente([sofia, antonella], antonella.clave)).toBeNull();
      expect(siguientePendiente([sofia], sofia.clave)).toBeNull();
      // Si lo que se cuenta no está en la lista, el primero sin contar.
      expect(siguientePendiente(ps, "otra")?.clave).toBe(ps.find((p) => !paradaContada(p))!.clave);
    });
  });
});

describe("destinoDelEnter: Enter nunca abre un modelo que ya tiene cantidad (Felipe 2026-11-14)", () => {
  // Quien dicta cantidades hacia abajo sin mirar pisaba un conteo ya hecho: Enter abría el siguiente con su cifra seleccionada y la próxima tecla la reemplazaba.
  const mar = (extra: Partial<LineaEnvio> = {}) => linea("l-mar", 4, { descripcion: "Vestido Mar", ...extra });
  const sol = (extra: Partial<LineaEnvio> = {}) => linea("l-sol", 6, { descripcion: "Vestido Sol", ...extra });
  // Sofía contada (5), Antonella «No llegó» (0 escrito), Lima sin contar, Mar contada (2), Sol sin contar.
  const lista = () =>
    categoriasDelEnvio(
      agruparLineas([
        deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }),
        deLaGuia(antonella(), { contadas: 0 }),
        deLaGuia(lima()),
        deLaGuia(mar(), { contadas: 2, separado: { prendas: [], nuevas: [{ cantidad: 2, descripcion: "Vestido Mar" }] } }),
        deLaGuia(sol()),
      ]),
    ).flatMap((c) => c.paradas);
  const de = (ps: readonly ParadaDelConteo[], n: string) => ps.find((p) => nombreDeParada(p) === n)!;
  const nombreDe = (p: ParadaDelConteo | null) => (p ? nombreDeParada(p) : null);

  it("la lista de prueba es la que dice su nombre", () => {
    const ps = lista();
    expect(ps.map((p) => [nombreDeParada(p), contadorDeParada(p), p.modelo?.estado])).toEqual([
      ["Vestido Sofía", 5, "cuadra"],
      ["Vestido Antonella", 0, "no-llego"],
      ["Vestido Lima", 0, "por-contar"],
      ["Vestido Mar", 2, "a-medias"],
      ["Vestido Sol", 0, "por-contar"],
    ]);
  });

  it("en medio de la lista se salta lo que ya tiene cantidad", () => {
    const ps = lista();
    expect(nombreDe(destinoDelEnter(ps, de(ps, "Vestido Lima").clave))).toBe("Vestido Sol");
  });

  it("se detiene en un «No llegó» que está adelante: su contador está en cero", () => {
    const ps = lista();
    expect(nombreDe(destinoDelEnter(ps, de(ps, "Vestido Sofía").clave))).toBe("Vestido Antonella");
  });

  it("al final da la vuelta solo hacia lo que falta contar: un «No llegó» de arriba no se repasa", () => {
    const ps = lista();
    expect(nombreDe(destinoDelEnter(ps, de(ps, "Vestido Sol").clave))).toBe("Vestido Lima");
  });

  it("con todo contado y sin ceros adelante, no hay destino", () => {
    const ps = lista().filter((p) => ["Vestido Sofía", "Vestido Antonella", "Vestido Mar"].includes(nombreDeParada(p)));
    expect(destinoDelEnter(ps, de(ps, "Vestido Mar").clave)).toBeNull();
  });

  it("si lo que se cuenta es lo único sin contar, no hay destino", () => {
    const ps = lista().filter((p) => ["Vestido Sofía", "Vestido Lima", "Vestido Mar"].includes(nombreDeParada(p)));
    expect(destinoDelEnter(ps, de(ps, "Vestido Lima").clave)).toBeNull();
  });

  it("si lo que se cuenta no está en la lista (el buscador lo dejó fuera), el primero en cero de lo que se ve", () => {
    const ps = lista();
    expect(nombreDe(destinoDelEnter(ps, "otra"))).toBe("Vestido Antonella");
    expect(nombreDe(destinoDelEnter(ps, null))).toBe("Vestido Antonella");
    expect(destinoDelEnter([], "otra")).toBeNull();
  });

  it("un modelo agregado al contar, en 0, sigue siendo destino: adelante y al dar la vuelta", () => {
    const g = grupo(deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [{ cantidad: 0, descripcion: "Vestido Nube" }] } }));
    const ps = paradasDelGrupo(g);
    const nube = de(ps, "Vestido Nube");
    expect([contadorDeParada(nube), paradaContada(nube)]).toEqual([0, false]);
    expect(nombreDe(destinoDelEnter(ps, de(ps, "Vestido Sofía").clave))).toBe("Vestido Nube");
    expect(nombreDe(destinoDelEnter([nube, ...ps.filter((p) => p !== nube)], de(ps, "Vestido Sofía").clave))).toBe("Vestido Nube");
  });

  it("un modelo con prendas ya en el stock no es destino: su contador las muestra", () => {
    const reabierta = categoriasDelEnvio(agruparLineas([deLaGuia(lima()), deLaGuia(sofia({ enviado: 2 }), { contadas: 2, en_stock: 2 })])).flatMap((c) => c.paradas);
    const enStock = de(reabierta, "Vestido Sofía");
    expect([enStock.modelo?.enStock, contadorDeParada(enStock)]).toEqual([2, 2]);
    expect(destinoDelEnter(reabierta, de(reabierta, "Vestido Lima").clave)).toBeNull();
  });

  it("la falla del código publicado, sin comprobar en los datos de producción (no se arregla aquí): un anotado que quedó en «No llegó» sin que nadie lo tocara sigue siendo destino si está adelante", () => {
    // Envío con aviso: Sofía anotada, de una sola línea y en la línea principal de su grupo. Se agrega con + otro modelo dentro de su grupo: lo agregado se guarda en esa
    // línea, la línea pasa a tener conteo y Sofía se deduce «contada» en 0, o sea «No llegó». Si Enter se la saltara, la falla quedaría más escondida que hoy.
    const g = grupo(deLaGuia(sofia()));
    const conAgregado = aplicar(g, repartirOtroCambio(g, agregarModeloEnCero(g.separado, { nombre: "Vestido Mar" })).cambios);
    const falda = grupo(deLaGuia(linea("l-falda", 2, { categoria: FALDAS, descripcion: "Falda Rita" }), { contadas: 2, separado: { prendas: [], nuevas: [{ cantidad: 2, descripcion: "Falda Rita" }] } }));
    const ps = categoriasDelEnvio([falda, conAgregado]).flatMap((c) => c.paradas);
    expect(ps.map(nombreDeParada)).toEqual(["Falda Rita", "Vestido Sofía", "Vestido Mar"]);
    const sofiaQuedo = de(ps, "Vestido Sofía");
    expect([sofiaQuedo.modelo?.estado, paradaContada(sofiaQuedo)]).toEqual(["no-llego", true]);
    expect(nombreDe(destinoDelEnter(ps, de(ps, "Falda Rita").clave))).toBe("Vestido Sofía");
    expect(nombreDe(destinoDelEnter(ps, sofiaQuedo.clave))).toBe("Vestido Mar");
    // Desde el último, la vuelta no vuelve a ella: ya no figura como «por contar».
    expect(destinoDelEnter(ps, de(ps, "Vestido Mar").clave)).toBeNull();
  });
});

describe("un envío reabierto: lo que ya entró al stock", () => {
  // Al cerrar, lo que tenía tallas entra al stock y sale de lo separado. Al reabrir, la línea tiene sus 48 contadas y `en_stock` 48.
  const reabierta = () => grupo(deLaGuia(sofia({ enviado: 48 }), { contadas: 48, en_stock: 48 }), deLaGuia(antonella({ enviado: 120 }), { contadas: 120, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 120)], nuevas: [] } }));
  const sofiaDe = (g: GrupoDeLineas) => modelosDelGrupo(g).find((m) => m.nombre === "Vestido Sofía")!;

  it("no pide contar de nuevo lo que ya entró", () => {
    const m = sofiaDe(reabierta());
    expect(m).toMatchObject({ contadas: 48, enStock: 48, estado: "cuadra", contado: true, conTallas: true });
  });

  it("«Llegaron las 48» no lo cuenta dos veces: no agrega nada a lo que entra al cerrar", () => {
    const g = reabierta();
    expect(cantidadDeModelo(g.separado, sofiaDe(g), 48).prendas.some((p) => p.productoId === "p-sofia")).toBe(false);
    const r = repartirModelo(g, sofiaDe(g), 48);
    const linea = r.cambios.find((c) => c.clave === "item:l-sofia");
    if (linea) expect(linea.contadas).toBe(48);
  });

  it("si aparecen más, solo lo nuevo queda por entrar", () => {
    const g = reabierta();
    const m = sofiaDe(g);
    const r = repartirModelo(g, m, 50);
    const linea = r.cambios.find((c) => c.clave === "item:l-sofia");
    expect(linea?.contadas).toBe(50);
    expect(linea?.separado.prendas).toEqual([expect.objectContaining({ productoId: "p-sofia", cantidad: 2, variantes: null })]);
    const despues = sofiaDe(aplicar(g, r.cambios));
    expect(despues).toMatchObject({ contadas: 50, enStock: 48, estado: "sobran", conTallas: false });
  });

  it("volver a bajar deja lo que ya entró, nunca menos", () => {
    const g = reabierta();
    const conDos = aplicar(g, repartirModelo(g, sofiaDe(g), 50).cambios);
    const r = repartirModelo(conDos, sofiaDe(conDos), 48);
    const linea = r.cambios.find((c) => c.clave === "item:l-sofia");
    expect(linea?.contadas).toBe(48);
    expect(linea?.separado.prendas).toEqual([]);
    expect(repartirModelo(conDos, sofiaDe(conDos), 3).cambios.find((c) => c.clave === "item:l-sofia")?.contadas).toBe(48);
  });

  it("las cifras no se suman dos veces y el otro modelo sigue igual", () => {
    const g = reabierta();
    const [c] = categoriasDelEnvio([g]);
    const r = cifrasDelResumen([c]);
    expect(r.contadas).toBe(168);
    expect(r.diferencia).toBe(0);
    expect(r.estados).toMatchObject({ cuadran: 2, "por-contar": 0 });
    expect(modelosDelGrupo(g).find((m) => m.nombre === "Vestido Antonella")).toMatchObject({ contadas: 120, enStock: 0, conTallas: false });
  });

  it("un modelo que no llegó sigue diciendo «No llegó» aunque otro de su grupo ya esté en el stock", () => {
    const g = grupo(deLaGuia(sofia({ enviado: 48 }), { contadas: 48, en_stock: 48 }), deLaGuia(antonella({ enviado: 120 }), { contadas: 0 }));
    expect(modelosDelGrupo(g).find((m) => m.nombre === "Vestido Antonella")?.estado).toBe("no-llego");
  });
});

describe("contar un modelo", () => {
  const modelo = (g: GrupoDeLineas, clave: string) => modelosDelGrupo(g).find((m) => m.clave === clave)!;

  it("contar un modelo escribe solo su línea y las demás siguen sin contar", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(antonella()), deLaGuia(lima()));
    const r = repartirModelo(g, modelo(g, "p-sofia"), 5);
    expect(r.cambios.map((c) => [c.clave, c.contadas, totalSeparado(c.separado)])).toEqual([["item:l-sofia", 5, 5]]);
    expect(r.contadas).toBe(5);
    const despues = aplicar(g, r.cambios);
    expect(modelo(despues, "p-sofia").estado).toBe("cuadra");
    expect(modelo(despues, "p-anto").contado).toBe(false);
    expect(despues.contado).toBe(false);
  });

  it("un modelo anotado solo por nombre se guarda como nueva con su descripción", () => {
    const g = grupo(deLaGuia(lima()));
    const r = repartirModelo(g, modelo(g, "nombre:vestido lima"), 6);
    expect(r.cambios[0].separado.nuevas).toEqual([{ cantidad: 6, descripcion: "Vestido Lima" }]);
    expect(r.cambios[0].contadas).toBe(6);
    const despues = aplicar(g, r.cambios);
    const otra = repartirModelo(despues, modelo(despues, "nombre:vestido lima"), 4);
    expect(otra.cambios[0].separado.nuevas).toEqual([{ cantidad: 4, descripcion: "Vestido Lima" }]);
    expect(otra.cambios[0].contadas).toBe(4);
  });

  it("bajar un modelo baja el total; en 0 queda dicho que no llegó", () => {
    const g = grupo(
      deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }),
      deLaGuia(antonella(), { contadas: 3, separado: { prendas: [prendaSep("p-anto", "Vestido Antonella", 3)], nuevas: [] } }),
    );
    const r = repartirModelo(g, modelo(g, "p-sofia"), 2);
    expect(r.contadas).toBe(5);
    expect(sinIdentificarDelGrupo(aplicar(g, r.cambios))).toBe(0);
    const cero = repartirModelo(g, modelo(g, "p-sofia"), 0);
    const quedo = aplicar(g, cero.cambios);
    expect(cero.contadas).toBe(3);
    expect(modelo(quedo, "p-sofia").estado).toBe("no-llego");
    expect(modelosDelGrupo(quedo).map((m) => m.nombre)).toContain("Vestido Sofía");
  });

  it("decir que no llegó nada de un modelo sin tocar deja su línea contada en 0", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(antonella()));
    const r = repartirModelo(g, modelo(g, "p-sofia"), 0);
    expect(r.cambios.map((c) => [c.clave, c.contadas])).toEqual([["item:l-sofia", 0]]);
    expect(modelo(aplicar(g, r.cambios), "p-sofia").contado).toBe(true);
  });

  it("subir primero usa lo contado sin saber qué era (un conteo de antes); después sube el total", () => {
    const g = grupo(deLaGuia(sofia(), { contadas: 25 }));
    expect(sinIdentificarDelGrupo(g)).toBe(25);
    const r = repartirModelo(g, modelo(g, "p-sofia"), 20);
    expect(r.contadas).toBe(25);
    expect(sinIdentificarDelGrupo(aplicar(g, r.cambios))).toBe(5);
    const mas = repartirModelo(g, modelo(g, "p-sofia"), 30);
    expect(mas.contadas).toBe(30);
  });

  it("lo que llegó sin estar anotado sigue en la lista en 0, por contar: se quita con su tacho", () => {
    const g = grupo(deLaGuia(sofia(), { contadas: 2, separado: { prendas: [prendaSep("p-x", "Vestido Mar", 2)], nuevas: [] } }));
    const r = repartirModelo(g, modelo(g, "p-x"), 0);
    const prenda = modelosDelGrupo(aplicar(g, r.cambios)).find((m) => m.clave === "p-x");
    expect([prenda?.contadas, prenda?.estado, prenda?.contado]).toEqual([0, "por-contar", false]);
    const nueva = grupo(deLaGuia(sofia(), { contadas: 1, separado: { prendas: [], nuevas: [{ cantidad: 1, descripcion: "Vestido floral" }] } }));
    const q = repartirModelo(nueva, modelo(nueva, "nombre:vestido floral"), 0);
    const quedo = aplicar(nueva, q.cambios);
    expect(quedo.separado.nuevas).toEqual([{ cantidad: 0, descripcion: "Vestido floral" }]);
    expect(quedo.contadas).toBe(0);
  });

  it("otro modelo: nace en 0, no se repite, conserva su descripción y se guarda aunque la línea no estuviera contada", () => {
    const g = grupo(deLaGuia(sofia()));
    const s = agregarModeloEnCero(g.separado, { nombre: "  Vestido   Mar ", nota: " con lazo " });
    expect(s.nuevas).toEqual([{ cantidad: 0, descripcion: "Vestido Mar", nota: "con lazo" }]);
    expect(agregarModeloEnCero(s, { nombre: "vestido mar" })).toBe(s);
    const r = repartirOtroCambio(g, s);
    expect(r.cambios).toHaveLength(1);
    expect(r.cambios[0].contadas).toBe(0);
    expect(modelosDelGrupo(aplicar(g, r.cambios)).find((m) => m.nombre === "Vestido Mar")?.estado).toBe("por-contar");
    const prenda = agregarPrendaEnCero(g.separado, { productoId: "p-x", nombre: "Vestido Sol", codigo: null });
    expect(prenda.prendas).toEqual([{ productoId: "p-x", nombre: "Vestido Sol", codigo: null, cantidad: 0, variantes: null }]);
    expect(agregarPrendaEnCero(prenda, { productoId: "p-x", nombre: "Vestido Sol", codigo: null })).toBe(prenda);
  });

  it("la categoría dice qué modelo ya se llama así y qué marca sugerir: la de todas, si es una sola", () => {
    const una = categoriasDelEnvio([grupo(deLaGuia(sofia()))])[0];
    expect(paradaDelNombre(una, "  vestido SOFÍA ")?.modelo?.clave).toBe("p-sofia");
    expect(paradaDelNombre(una, "Vestido Mar")).toBeNull();
    expect(marcaSugeridaDelModelo(una)).toBe(una.grupos[0].principal.marca?.id);
    expect(marcaSugeridaDelModelo({ ...una, grupos: [...una.grupos, { ...una.grupos[0], principal: { ...una.grupos[0].principal, marca: null } }] })).toBe("");
  });

  it("una cifra absurda se queda en el tope de lo que la base acepta, también la primera vez", () => {
    const g = grupo(deLaGuia(sofia()));
    const tope = TOPES_CONTEO.contadas;
    expect(repartirModelo(g, modelo(g, "p-sofia"), 99_999_999).contadas).toBe(tope);
    const conUna = grupo(deLaGuia(sofia(), { contadas: 1, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 1)], nuevas: [] } }));
    expect(repartirModelo(conUna, modelo(conUna, "p-sofia"), 99_999_999).contadas).toBe(tope);
  });

  it("lo que ya entró al stock no se puede bajar: es el piso de lo contado", () => {
    const g = grupo(deLaGuia(sofia(), { contadas: 5, en_stock: 3, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 2)], nuevas: [] } }));
    const r = repartirModelo(g, modelo(g, "p-sofia"), 0);
    expect(r.contadas).toBe(3);
  });

  it("cambiar el número suelta las tallas de ese modelo, nunca las de otro", () => {
    const variantes = [{ variante_id: "v1", talla: "S", color: "Negro", cantidad: 2 }];
    const s = { prendas: [prendaSep("p-sofia", "Vestido Sofía", 2, variantes), prendaSep("p-anto", "Vestido Antonella", 2, variantes)], nuevas: [] };
    const g = grupo(deLaGuia(sofia(), { contadas: 4, separado: s }));
    const nuevo = cantidadDeModelo(g.separado, modelo(g, "p-sofia"), 3);
    expect(nuevo.prendas.find((p) => p.productoId === "p-sofia")?.variantes).toBeNull();
    expect(nuevo.prendas.find((p) => p.productoId === "p-anto")?.variantes).not.toBeNull();
  });

  it("llegó otra prenda: se escribe en la línea principal, sube lo contado y las demás siguen sin contar", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(antonella()));
    const r = repartirOtroCambio(g, { prendas: [{ productoId: "p-x", nombre: "Vestido Mar", codigo: null, cantidad: 1, variantes: null }], nuevas: [] });
    expect(r.cambios.map((c) => [c.clave, c.contadas])).toEqual([["item:l-sofia", 1]]);
    expect(modelo(aplicar(g, r.cambios), "p-anto").contado).toBe(false);
  });

  it("bajar las que no tienen nombre baja lo contado, no deja «sin identificar»", () => {
    const g = grupo(deLaGuia(sofia(), { contadas: 3, separado: { prendas: [], nuevas: [{ cantidad: 3, descripcion: null }] } }));
    const r = repartirOtroCambio(g, { prendas: [], nuevas: [{ cantidad: 1, descripcion: null }] });
    expect(r.contadas).toBe(1);
  });

  describe("la misma prenda comprada en dos líneas", () => {
    const dos = () => grupo(deLaGuia(sofia({ id: "l-a", enviado: 48 })), deLaGuia(sofia({ id: "l-b", enviado: 250 })));
    const porLinea = (cambios: ReturnType<typeof repartirModelo>["cambios"]) => cambios.map((c) => [c.clave, c.contadas, totalSeparado(c.separado)]);

    it("contarla completa deja cada línea con lo suyo: cuadra y «Cerrar» no pide explicar nada", () => {
      const g = dos();
      const r = repartirModelo(g, modelo(g, "p-sofia"), 298);
      expect(porLinea(r.cambios)).toEqual([["item:l-a", 48, 48], ["item:l-b", 250, 250]]);
      const quedo = aplicar(g, r.cambios);
      expect(quedo.lineas.map((l) => (l.conteo?.contadas ?? 0) - (l.dijeron ?? 0))).toEqual([0, 0]);
      expect(modelo(quedo, "p-sofia").contadas).toBe(298);
      expect(modelo(quedo, "p-sofia").estado).toBe("cuadra");
    });

    it("con menos, llena en el orden de la compra; con más, lo que sobra va a la última", () => {
      const g = dos();
      expect(porLinea(repartirModelo(g, modelo(g, "p-sofia"), 100).cambios)).toEqual([["item:l-a", 48, 48], ["item:l-b", 52, 52]]);
      expect(porLinea(repartirModelo(g, modelo(g, "p-sofia"), 30).cambios)).toEqual([["item:l-a", 30, 30], ["item:l-b", 0, 0]]);
      expect(porLinea(repartirModelo(g, modelo(g, "p-sofia"), 400).cambios)).toEqual([["item:l-a", 48, 48], ["item:l-b", 352, 352]]);
    });

    it("sirve igual si está anotada solo por nombre, y bajar a 0 deja las dos dichas", () => {
      const g = grupo(deLaGuia(lima({ id: "l-a", enviado: 10 })), deLaGuia(lima({ id: "l-b", enviado: 5 })));
      const clave = "nombre:vestido lima";
      const r = repartirModelo(g, modelo(g, clave), 15);
      expect(r.cambios.map((c) => c.separado.nuevas)).toEqual([[{ cantidad: 10, descripcion: "Vestido Lima" }], [{ cantidad: 5, descripcion: "Vestido Lima" }]]);
      const quedo = aplicar(g, r.cambios);
      expect(modelo(quedo, clave).contadas).toBe(15);
      const cero = aplicar(quedo, repartirModelo(quedo, modelo(quedo, clave), 0).cambios);
      expect(cero.lineas.map((l) => l.conteo?.contadas)).toEqual([0, 0]);
      expect(modelo(cero, clave).estado).toBe("no-llego");
    });

    it("no toca lo de otro modelo que esté en esas líneas", () => {
      const conOtra = { prendas: [prendaSep("p-x", "Vestido Mar", 2)], nuevas: [] };
      const g = grupo(deLaGuia(sofia({ id: "l-a", enviado: 48 }), { contadas: 2, separado: conOtra }), deLaGuia(sofia({ id: "l-b", enviado: 250 })));
      const r = repartirModelo(g, modelo(g, "p-sofia"), 298);
      const a = r.cambios.find((c) => c.clave === "item:l-a");
      expect(a?.separado.prendas.map((p) => [p.productoId, p.cantidad]).sort()).toEqual([["p-sofia", 48], ["p-x", 2]]);
      expect(a?.contadas).toBe(50);
      expect(aplicar(g, r.cambios).contadas).toBe(300);
    });
  });

  // El CHECK `separado_cabe` de la base: en una fila, lo separado más lo que ya entró al stock nunca pasa de lo contado.
  it("después de cualquier secuencia de toques, ninguna línea queda en un estado que la base rechace, y todo sigue identificado", () => {
    const toques: [string, number][] = [["p-sofia", 5], ["nombre:vestido lima", 9], ["p-anto", 2], ["p-sofia", 0], ["p-anto", 7], ["nombre:vestido lima", 0], ["p-sofia", 12], ["p-sofia", 1]];
    let g = grupo(deLaGuia(sofia()), deLaGuia(antonella()), deLaGuia(lima()));
    for (const [clave, n] of toques) {
      g = aplicar(g, repartirModelo(g, modelo(g, clave), n).cambios);
      for (const l of g.lineas) {
        if (!l.conteo) continue;
        expect(l.conteo.contadas).toBeGreaterThanOrEqual(l.conteo.enStock + totalSeparado(l.conteo.separado));
      }
      expect(sinIdentificarDelGrupo(g)).toBe(0);
      expect(g.contadas).toBe(totalSeparado(g.separado));
    }
    expect(modelo(g, "p-sofia").contadas).toBe(1);
    expect(modelo(g, "p-anto").contadas).toBe(7);
    expect(g.contadas).toBe(8);
  });
});

describe("la guía de foco", () => {
  it("sin nada en la lista, lo que sigue es agregar lo que llegó", () => {
    expect(camposDelConteoPorModelo([]).map((c) => [c.id, c.hecho])).toEqual([["contar-agregar", false]]);
  });

  it("pide cada modelo anotado; lo que no venía anotado no pide nada", () => {
    const g = agruparLineas([
      deLaGuia(sofia(), { contadas: 7, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5), prendaSep("p-x", "Vestido Mar", 2)], nuevas: [] } }),
      deLaGuia(antonella()),
    ]);
    const categorias = categoriasDelEnvio(g);
    const campos = camposDelConteoPorModelo(categorias);
    expect(campos.map((c) => [c.nombre, c.hecho])).toEqual([
      ["Vestido Sofía", true],
      ["Vestido Antonella", false],
    ]);
    const parada = categorias[0].paradas.find((p) => p.modelo?.clave === "p-anto")!;
    expect(campos[1].id).toBe(idCampoParada(parada));
  });

  it("pide identificar lo que quedó contado sin saber qué es, y lo lleva a la placa", () => {
    const categorias = categoriasDelEnvio(agruparLineas([deLaGuia(sofia(), { contadas: 8 })]));
    const campos = camposDelConteoPorModelo(categorias);
    const identificar = campos.find((c) => c.id === idCampoIdentificar(categorias[0].grupos[0].clave));
    expect(identificar?.hecho).toBe(false);
    expect(identificar?.pendiente).toMatch(/^Faltan 8 prendas por identificar en Vestidos/);
  });

  it("sin aviso: lo de fuera de la guía no pide su número, pero sí que se sepa qué es", () => {
    const extra: LineaParaContar = { ...deLaGuia(linea("x", 0), { contadas: 4 }), clave: "extra:1", linea: null, dijeron: null };
    const categorias = categoriasDelEnvio(agruparLineas([extra]));
    expect(camposDelConteoPorModelo(categorias).map((c) => c.id)).toEqual([idCampoIdentificar("extra:1")]);
  });
});

describe("quitar una categoría entera (ADR-0605)", () => {
  it("una categoría se quita solo si nada de ella venía en la guía y nada entró al stock", () => {
    const fuera: LineaParaContar = { ...deLaGuia(linea("x", 0), { contadas: 4 }), clave: "extra:1", linea: null, dijeron: null };
    const [soloFuera] = categoriasDelEnvio(agruparLineas([fuera]));
    expect(sePuedeQuitarCategoria(soloFuera)).toBe(true);
    const [conGuia] = categoriasDelEnvio(agruparLineas([deLaGuia(linea("g", 5), { contadas: 5 })]));
    expect(sePuedeQuitarCategoria(conGuia)).toBe(false);
    expect(sePuedeQuitarCategoria({ grupos: [{ ...soloFuera.grupos[0], enStock: 1 }] })).toBe(false);
    expect(sePuedeQuitarCategoria({ grupos: [] })).toBe(false);
  });
});

describe("parecidasDelNombre: antes de crear una repetida", () => {
  const sofia = { productoId: "a", nombre: "Vestido Sofía", coincide: false };
  const antonella = { productoId: "b", nombre: "Vestido Antonella", coincide: false };
  const blusa = { productoId: "c", nombre: "Blusa Lara", coincide: true };
  it("el nombre igual, o casi igual, pregunta", () => {
    expect(parecidasDelNombre("Vestido Sofía", [sofia, antonella]).pregunta).toBe(sofia);
    expect(parecidasDelNombre("vestido sofia", [sofia, antonella]).pregunta).toBe(sofia);
    expect(parecidasDelNombre("Vestidos Sofía", [sofia, antonella]).pregunta).toBe(sofia);
  });
  it("otro nombre no pregunta, y lo que solo comparte la categoría no sale", () => {
    const r = parecidasDelNombre("Vestido Luna", [sofia, antonella]);
    expect(r.pregunta).toBeNull();
    expect(r.aLaVista).toEqual([]);
  });
  it("lo que trae lo escrito sale, sin preguntar", () => {
    const r = parecidasDelNombre("Lar", [blusa]);
    expect(r.aLaVista).toEqual([blusa]);
    expect(r.pregunta).toBeNull();
  });
});

describe("yaEnStockDelEnvio: lo que un cierre anterior ya metió al stock", () => {
  const r = (prenda: string | null, cantidad: number, categoria: string | null = null) => ({ prenda, cantidad, categoria });
  it("suma por prenda, sin importar la talla ni cómo se escribió", () => {
    expect(yaEnStockDelEnvio([r("Polo Dalia", 2), r("polo dalia", 3), r("Blusa Rosa", 1)]).map((y) => [y.prenda, y.cantidad])).toEqual([
      ["Blusa Rosa", 1],
      ["Polo Dalia", 5],
    ]);
  });
  it("sin recibidos o sin nombre no dibuja nada, y lo que ya se ve como modelo con su cifra no se repite", () => {
    expect(yaEnStockDelEnvio(null)).toEqual([]);
    expect(yaEnStockDelEnvio([r(null, 3), r("Polo", 0)])).toEqual([]);
    expect(yaEnStockDelEnvio([r("Polo Dalia", 2)], [{ nombre: "Polo Dalia", enStock: 2 }])).toEqual([]);
    expect(yaEnStockDelEnvio([r("Polo Dalia", 2)], [{ nombre: "Polo Dalia", enStock: 0 }])).toHaveLength(1);
  });
  it("trae su categoría, y la misma prenda en dos categorías son dos filas", () => {
    const y = yaEnStockDelEnvio([r("Falda Jean", 2, "Faldas"), r("Falda Jean", 1, "Shorts")]);
    expect(y.map((f) => [f.categoria, f.cantidad])).toEqual([
      ["Faldas", 2],
      ["Shorts", 1],
    ]);
  });
  it("arma la matriz talla × color: tallas en el orden de la curva, colores en el orden en que llegaron, sin talla al final", () => {
    const [y] = yaEnStockDelEnvio([
      { prenda: "Polo", cantidad: 1, talla: "M", color: "Rojo" },
      { prenda: "Polo", cantidad: 2, talla: "S", color: "Rojo" },
      { prenda: "Polo", cantidad: 1, talla: "M", color: "Rojo" },
      { prenda: "Polo", cantidad: 4, talla: "L", color: "Azul" },
      { prenda: "Polo", cantidad: 3, talla: null, color: null },
    ]);
    expect(y.tallas).toEqual(["S", "M", "L", null]);
    expect(y.colores).toEqual([
      { color: "Rojo", porTalla: [2, 2, 0, 0], total: 4 },
      { color: "Azul", porTalla: [0, 0, 4, 0], total: 4 },
      { color: null, porTalla: [0, 0, 0, 3], total: 3 },
    ]);
    expect(totalesPorTalla(y)).toEqual([2, 2, 4, 3]);
    expect(tallasDeYaEnStock(y)).toBe(4);
    // La matriz suma lo mismo que la fila: nada se pierde al repartir.
    expect(y.colores.reduce((a, c) => a + c.total, 0)).toBe(y.cantidad);
  });
  it("junta lo que entró por variante, para imprimir esas etiquetas y nada más (Felipe 2026-12-07)", () => {
    const v = (prenda: string, varianteId: string | null, cantidad: number) => ({ prenda, cantidad, varianteId, categoria: "Chalecos" });
    const [y] = yaEnStockDelEnvio([v("Chaleco Camelia", "v-m", 2), v("chaleco camelia", "v-l", 1), v("Chaleco Camelia", "v-m", 2), v("Chaleco Camelia", null, 1)]);
    expect(y.cantidad).toBe(6);
    // La que no trae su variante cuenta en «entraron», pero no tiene etiqueta que imprimir.
    expect(y.lineas).toEqual([
      { varianteId: "v-m", cantidad: 4 },
      { varianteId: "v-l", cantidad: 1 },
    ]);
  });
  it("las tallas de número van de menor a mayor", () => {
    const [y] = yaEnStockDelEnvio([30, 28, 32].map((t) => ({ prenda: "Falda Jean", cantidad: 2, talla: String(t), color: "Celeste" })));
    expect(y.tallas).toEqual(["28", "30", "32"]);
  });
  it("trae su prenda del catálogo, para dibujar su foto principal (Felipe 2026-12-07); un recibido viejo sin ella no la borra", () => {
    const [y] = yaEnStockDelEnvio([{ prenda: "Polo", cantidad: 1 }, { prenda: "Polo", cantidad: 2, productoId: "p-polo" }, { prenda: "polo", cantidad: 1, productoId: null }]);
    expect(y.productoId).toBe("p-polo");
    expect(yaEnStockDelEnvio([{ prenda: "Blusa", cantidad: 1 }])[0].productoId).toBeNull();
  });
});

describe("categoriasConLoQueYaEntro: lo que ya entró, cada cosa en su categoría", () => {
  const cat = (clave: string, nombre: string) => ({ clave, categoria: { id: clave, nombre }, grupos: [], paradas: [] }) as unknown as CategoriaDelEnvio;
  const faldas = cat("c-faldas", "Faldas");
  const vestidos = cat("c-vestidos", "Vestidos");
  const y = (prenda: string, categoria: string | null) => ({ prenda, categoria });
  const ya = [y("Falda Jean", "Faldas"), y("Vestido Lino", "vestidos"), y("Bolso", null), y("Casaca", "Casacas")];
  const sin = { tipo: null, estado: null, texto: "" };

  it("cada prenda va a su categoría por el nombre (sin importar mayúsculas), y lo que no encuentra la suya queda al pie", () => {
    const r = categoriasConLoQueYaEntro([faldas, vestidos], [faldas, vestidos], ya, sin);
    expect(r.porCategoria.get("c-faldas")?.map((x) => x.prenda)).toEqual(["Falda Jean"]);
    expect(r.porCategoria.get("c-vestidos")?.map((x) => x.prenda)).toEqual(["Vestido Lino"]);
    expect(r.sueltos.map((x) => x.prenda)).toEqual(["Bolso", "Casaca"]);
    expect(r.categorias).toEqual([faldas, vestidos]);
  });
  it("una categoría que el filtro de proveedor o marca escondió no se vuelve suelta: lo suyo se esconde con ella", () => {
    const r = categoriasConLoQueYaEntro([faldas], [faldas, vestidos], ya, sin);
    expect(r.porCategoria.has("c-vestidos")).toBe(false);
    expect(r.sueltos.map((x) => x.prenda)).toEqual(["Bolso", "Casaca"]);
    expect(r.categorias).toEqual([faldas]);
  });
  it("buscando, solo lo que coincide, y la categoría escondida vuelve si lo suyo coincide", () => {
    const r = categoriasConLoQueYaEntro([faldas], [faldas, vestidos], ya, { ...sin, texto: "lino" });
    expect(r.categorias.map((c) => c.clave)).toEqual(["c-faldas", "c-vestidos"]);
    expect([...r.porCategoria.keys()]).toEqual(["c-vestidos"]);
    expect(r.sueltos).toEqual([]);
  });
  it("con «Re stock», «Producto nuevo» o un estado puestos, lo que ya entró no se muestra", () => {
    const r = categoriasConLoQueYaEntro([faldas], [faldas, vestidos], ya, { ...sin, estado: "por-contar" });
    expect(r.porCategoria.size).toBe(0);
    expect(r.sueltos).toEqual([]);
    expect(r.categorias).toEqual([faldas]);
  });
});

describe("crear la prenda de un modelo anotado por nombre: la referencia desaparece (Felipe 2026-11-11)", () => {
  // Compras anotó «Vestido Lima» solo por nombre; al contar se creó como «Vestido Lima Midi». Quedaban dos filas (la referencia en 0, «No llegó»,
  // y la prenda creada aparte), y al entrar al stock se veía otra vez abajo, en «ya entraron».
  const creada = { productoId: "p-midi", nombre: "Vestido Lima Midi", codigo: "VES-9" };
  const antes = () =>
    grupo(
      deLaGuia(sofia(), { contadas: 5, separado: { prendas: [prendaSep("p-sofia", "Vestido Sofía", 5)], nuevas: [] } }),
      deLaGuia(lima(), { contadas: 7, separado: { prendas: [], nuevas: [{ cantidad: 7, descripcion: "Vestido Lima" }] } }),
    );

  it("al crearla se guarda en la línea que la anotó, no en la primera, y queda una sola fila con el nombre de la prenda", () => {
    const g = antes();
    const r = repartirSeparado(g, prendaCreadaDeNueva(g.separado, "Vestido Lima", creada), g.contadas);
    expect(r.cambios.map((c) => [c.linea.linea?.id, c.separado.prendas.map((p) => p.productoId)])).toEqual([["l-lima", ["p-midi"]]]);
    const despues = aplicar(g, r.cambios);
    const ms = modelosDelGrupo(despues);
    expect(ms.map((m) => [m.nombre, m.productoId, m.esperadas, m.contadas, m.estado])).toEqual([
      ["Vestido Sofía", "p-sofia", 5, 5, "cuadra"],
      ["Vestido Lima Midi", "p-midi", 7, 7, "cuadra"],
    ]);
  });

  it("ya en el stock, la fila lleva el nombre de lo que entró por su línea y no se repite en «ya entraron»", () => {
    const recibidos: RecibidoEnvio[] = [
      { despachoItemId: "l-sofia", extra: null, varianteId: "v1", productoId: "p-sofia", prenda: "Vestido Sofía", talla: "M", color: "Negro", cantidad: 5, danadas: 0, costoUnitario: 30, categoria: "Vestidos", marca: "CAYLA" },
      { despachoItemId: "l-lima", extra: null, varianteId: "v2", productoId: "p-lima", prenda: "Vestido Lima Midi", talla: "S", color: "Rojo", cantidad: 7, danadas: 0, costoUnitario: 30, categoria: "Vestidos", marca: "CAYLA" },
    ];
    const conteos = leerConteosDelEnvio({
      despacho_id: "d1",
      conteos: [
        { despacho_item_id: "l-sofia", contadas: 5, separado: { prendas: [], nuevas: [] }, en_stock: 5, version: 2, pendientes: [] },
        { despacho_item_id: "l-lima", contadas: 7, separado: { prendas: [], nuevas: [] }, en_stock: 7, version: 2, pendientes: [] },
      ],
    });
    const g = agruparLineas(lineasParaContar({ lineas: [sofia(), lima()], recibidos }, conteos))[0];
    const ms = modelosDelGrupo(g);
    expect(ms.map((m) => [m.nombre, m.contadas, m.enStock, m.estado])).toEqual([
      ["Vestido Sofía", 5, 5, "cuadra"],
      ["Vestido Lima Midi", 7, 7, "cuadra"],
    ]);
    expect(yaEnStockDelEnvio(recibidos, ms)).toEqual([]);
  });
});

describe("corregir la categoría y la marca mientras se cuenta (Felipe 2026-11-12)", () => {
  const deNombre = (g: GrupoDeLineas, nombre: string) => paradasDelGrupo(g).find((p) => nombreDeParada(p) === nombre)!;

  it("se ofrece en un modelo nuevo anotado por su nombre: corrige su línea de la compra", () => {
    const g = grupo(deLaGuia(sofia()), deLaGuia(lima(), { contadas: 7, separado: { prendas: [], nuevas: [{ cantidad: 7, descripcion: "Vestido Lima" }] } }));
    expect(lineasParaCorregir(deNombre(g, "Vestido Lima"))).toEqual(["l-lima"]);
  });

  it("la misma prenda comprada dos veces: se corrigen las dos líneas juntas", () => {
    const g = grupo(deLaGuia(lima()), deLaGuia(linea("l-lima-2", 2, { descripcion: "Vestido Lima" })));
    expect(lineasParaCorregir(deNombre(g, "Vestido Lima"))).toEqual(["l-lima", "l-lima-2"]);
  });

  it("no se ofrece en un re stock, en lo que ya entró al stock ni en un modelo agregado al contar", () => {
    const g = grupo(
      deLaGuia(sofia()),
      deLaGuia(lima(), { contadas: 9, separado: { prendas: [], nuevas: [{ cantidad: 7, descripcion: "Vestido Lima" }, { cantidad: 2, descripcion: "Vestido Rosa" }] } }),
    );
    expect(lineasParaCorregir(deNombre(g, "Vestido Sofía"))).toBeNull();
    expect(lineasParaCorregir(deNombre(g, "Vestido Rosa"))).toBeNull();
    const enStock = grupo(deLaGuia(lima(), { contadas: 7, en_stock: 2, separado: { prendas: [], nuevas: [{ cantidad: 7, descripcion: "Vestido Lima" }] } }));
    expect(lineasParaCorregir(deNombre(enStock, "Vestido Lima"))).toBeNull();
  });

  it("después de corregir, el foco sigue al modelo en su grupo nuevo", () => {
    const g = grupo(deLaGuia(lima()));
    const p = deNombre(g, "Vestido Lima");
    expect(p.clave).toBe("p-sur|c-vestidos|m-cayla::nombre:vestido lima");
    expect(claveTrasCorregir(p, FALDAS.id, OTRA.id)).toBe("p-sur|c-faldas|m-otra::nombre:vestido lima");
  });
});
