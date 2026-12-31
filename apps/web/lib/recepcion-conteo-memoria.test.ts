import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { conLoMasNuevo, conteoTrasLlevar, conteosRecordados, lineaRecienCreada, loQueLaLecturaNoTrae, recordarConteos } from "./recepcion-conteo-memoria";
import { claveDe, type ConteoDeLinea, type ConteosDelEnvio } from "./recepcion-conteo-reglas";

// Recibir ▸ Contar al volver con «atrás» (medido en local el 2026-11-11, ENV-001244): Next dibuja la página que guardó su router, con lo
// contado de cuando se leyó, y el siguiente toque guardaba encima de ese número viejo. La pestaña recuerda lo que guardó o releyó
// (`recepcion-conteo-memoria.ts`) y la pantalla arranca de ahí.
//
// Contrato (3 líneas). PROMETE: que la mezcla nunca muestra una línea más vieja que la que la pestaña ya conoce, y que `RecibirContando`
// arranca de la memoria y anota en ella cada guardado y cada relectura. ASUME: una memoria por proceso de prueba (cada caso usa su propio
// envío). NO PROMETE: lo que pasa en el navegador (el router, el clic): eso se mide a mano, con «atrás», en escritorio y a 375 px.

const linea = (p: Partial<ConteoDeLinea> = {}): ConteoDeLinea => ({
  despachoItemId: null,
  extraPosicion: 1,
  proveedor: null,
  categoria: null,
  marca: null,
  contadas: 5,
  separado: { prendas: [], nuevas: [] },
  costoUnitario: null,
  costosPrendas: {},
  version: 3,
  contadoPor: null,
  contadoEn: null,
  enStock: 0,
  sinSeparar: 0,
  pendientes: [],
  ...p,
});

const envio = (despachoId: string, conteos: ConteoDeLinea[]): ConteosDelEnvio => ({
  despachoId,
  estado: "abierto",
  origen: "sin_aviso",
  proveedorPorConfirmar: false,
  sugeridos: {},
  proveedores: [],
  conteos,
  cierres: [],
  reabrir: null,
});

const deLaLinea = (c: ConteosDelEnvio | null, extraPosicion: number) => c?.conteos.find((x) => x.extraPosicion === extraPosicion) ?? null;

describe("lo que la pestaña recuerda de un envío que se cuenta", () => {
  it("al volver con «atrás», la línea arranca del número que se guardó, no del que trae la página guardada", () => {
    // La página que guardó el router: 5, versión 3. Después se tocó «Una más» y la base contestó 6, versión 4.
    const paginaGuardada = envio("atras", [linea({ contadas: 5, version: 3 })]);
    recordarConteos("atras", [linea({ contadas: 6, version: 4 })]);
    // Se va a otra pantalla y vuelve: la pantalla se monta de nuevo con la página guardada y lo que recuerda la pestaña.
    const alVolver = deLaLinea(conLoMasNuevo(paginaGuardada, conteosRecordados("atras")), 1);
    expect(alVolver?.contadas).toBe(6);
    // El siguiente toque sale de esa versión: la base no lo toma por un número pisado.
    expect(alVolver?.version).toBe(4);
  });

  it("un modelo anotado después de la lectura de la página no desaparece al volver", () => {
    const paginaGuardada = envio("nuevo-modelo", [linea({ extraPosicion: 1 })]);
    recordarConteos("nuevo-modelo", [linea({ extraPosicion: 2, contadas: 12, version: 1 })]);
    const alVolver = conLoMasNuevo(paginaGuardada, conteosRecordados("nuevo-modelo"));
    expect(alVolver?.conteos.map((c) => claveDe(c))).toEqual(["extra:1", "extra:2"]);
    expect(deLaLinea(alVolver, 2)?.contadas).toBe(12);
  });

  it("lo recordado no retrocede: una respuesta vieja que llega tarde no pisa la más nueva", () => {
    recordarConteos("tarde", [linea({ contadas: 7, version: 5 })]);
    recordarConteos("tarde", [linea({ contadas: 6, version: 4 })]);
    expect(conteosRecordados("tarde")["extra:1"]?.contadas).toBe(7);
  });

  it("si la página trae una versión más alta (contó otra persona), manda la página", () => {
    recordarConteos("otra-persona", [linea({ contadas: 6, version: 4 })]);
    const paginaNueva = envio("otra-persona", [linea({ contadas: 9, version: 5 })]);
    expect(deLaLinea(conLoMasNuevo(paginaNueva, conteosRecordados("otra-persona")), 1)?.contadas).toBe(9);
  });

  it("con la misma versión manda la página: trae al día lo que ya entró al stock", () => {
    recordarConteos("empate", [linea({ contadas: 6, version: 4, enStock: 0 })]);
    const paginaNueva = envio("empate", [linea({ contadas: 6, version: 4, enStock: 6 })]);
    expect(deLaLinea(conLoMasNuevo(paginaNueva, conteosRecordados("empate")), 1)?.enStock).toBe(6);
  });

  it("con la misma versión, la memoria se queda con la lectura que llega (se leyó después)", () => {
    recordarConteos("relectura", [linea({ version: 4, enStock: 0 })]);
    recordarConteos("relectura", [linea({ version: 4, enStock: 6 })]);
    expect(conteosRecordados("relectura")["extra:1"]?.enStock).toBe(6);
  });

  it("lo de un envío no se mezcla con otro, y sin nada recordado la página queda como vino", () => {
    recordarConteos("envio-a", [linea({ contadas: 6, version: 4 })]);
    expect(conteosRecordados("envio-b")).toEqual({});
    const pagina = envio("envio-b", [linea({ contadas: 5, version: 3 })]);
    expect(conLoMasNuevo(pagina, conteosRecordados("envio-b"))).toEqual(pagina);
  });

  it("sin lectura de la página no inventa una", () => {
    recordarConteos("sin-pagina", [linea()]);
    expect(conLoMasNuevo(null, conteosRecordados("sin-pagina"))).toBeNull();
  });
});

describe("la pantalla de Contar usa esa memoria", () => {
  const fuente = readFileSync(new URL("../components/recepcion-conteo/RecibirContando.tsx", import.meta.url), "utf8");
  const pagina = readFileSync(new URL("../app/(app)/recibir/envio/[id]/page.tsx", import.meta.url), "utf8");

  it("la página manda un identificador nuevo en cada carga, y la pantalla pide la página de nuevo si dibuja una copia", () => {
    expect(pagina).toContain("carga={idDeCarga()}");
    expect(fuente).toMatch(/anotarCarga\(`recibir:\$\{detalle\.id\}`, carga\)[\s\S]{0,260}router\.refresh\(\)/);
  });

  it("arranca de lo que la pestaña recuerda del envío, no en blanco", () => {
    expect(fuente).toMatch(/useState<Record<string, ConteoDeLinea>>\(\(\) => conteosRecordados\(detalle\.id\)\)/);
  });

  it("anota cada línea que la base confirma al guardar", () => {
    expect(fuente).toContain("recordarConteos(detalle.id, [guardado.conteo])");
  });

  it("anota lo que relee de la base (después de cerrar, reabrir o «Hacer ahora»)", () => {
    expect(fuente).toContain("recordarConteos(detalle.id, c.conteos)");
  });

  it("dibuja con la mezcla probada arriba, no con una propia", () => {
    expect(fuente).toContain("conLoMasNuevo(base, locales)");
  });
});

// Auditoría 2026-12-30 (reproducido en local con la relectura demorada): tras «Llevar al stock», un toque en otra prenda de la misma línea
// antes de que llegara la relectura devolvía a «por llevar» lo que ya había entrado, y podía entrar dos veces.
describe("una prenda de la línea entra al stock: la pantalla lo sabe sin esperar la relectura", () => {
  const talla = (varianteId: string, cantidad: number) => ({ varianteId, cantidad, danadas: 0, solucion: null, talla: null, color: null, codigo: null });
  const prenda = (productoId: string, cantidad: number) => ({ productoId, nombre: productoId, codigo: null, cantidad, variantes: [talla(`${productoId}-m`, cantidad)] });
  const antes = linea({ contadas: 13, version: 4, enStock: 0, separado: { prendas: [prenda("akira", 12), prenda("alba", 1)], nuevas: [] } });

  it("lo que entró sale de lo separado, lo contado no cambia, sube lo que hay en el stock y la versión avanza", () => {
    const despues = conteoTrasLlevar(antes, "akira", 12);
    expect(despues?.separado.prendas.map((p) => [p.productoId, p.cantidad])).toEqual([["alba", 1]]);
    expect(despues).toMatchObject({ contadas: 13, enStock: 12, version: 5 });
  });

  it("el toque siguiente en otra prenda de la línea ya no arrastra la que entró", () => {
    const despues = conteoTrasLlevar(antes, "akira", 12)!;
    // Lo escrito se arma con lo separado que se ve: solo la otra prenda, ahora con una más.
    const escrito = { prendas: despues.separado.prendas.map((p) => (p.productoId === "alba" ? { ...p, cantidad: 2 } : p)), nuevas: [] };
    expect(escrito.prendas.some((p) => p.productoId === "akira")).toBe(false);
    expect(despues.enStock + escrito.prendas.reduce((a, p) => a + p.cantidad, 0)).toBe(14);
  });

  it("si entra solo una parte, lo que queda de esa prenda sigue separado y sin tallas, como lo deja la base", () => {
    const despues = conteoTrasLlevar(antes, "akira", 5);
    expect(despues?.separado.prendas.find((p) => p.productoId === "akira")).toMatchObject({ cantidad: 7, variantes: null });
    expect(despues?.enStock).toBe(5);
  });

  it("varias tandas de un toque (costos distintos) avanzan la versión una vez cada una", () => {
    expect(conteoTrasLlevar(antes, "akira", 12, 3)?.version).toBe(7);
  });

  it("si la línea que se conoce ya no tiene esa prenda separada (ya se supo), no inventa nada", () => {
    const yaSabida = conteoTrasLlevar(antes, "akira", 12)!;
    expect(conteoTrasLlevar(yaSabida, "akira", 12)).toBeNull();
    expect(conteoTrasLlevar(antes, "otra", 3)).toBeNull();
    expect(conteoTrasLlevar(antes, "alba", 5)).toBeNull();
    expect(conteoTrasLlevar(antes, "akira", 0)).toBeNull();
  });

  it("gana a la página hasta que la relectura trae esa misma versión", () => {
    const despues = conteoTrasLlevar(antes, "akira", 12)!;
    expect(deLaLinea(conLoMasNuevo(envio("llevar", [antes]), { "extra:1": despues }), 1)?.enStock).toBe(12);
    const releida = { ...despues, prendasEnStock: ["Blusa Akira"] };
    expect(deLaLinea(conLoMasNuevo(envio("llevar", [releida]), { "extra:1": despues }), 1)?.prendasEnStock).toEqual(["Blusa Akira"]);
  });
});

describe("una relectura que salió antes de un guardado no lo tapa", () => {
  it("conserva lo guardado con versión más alta que lo leído, y suelta lo demás", () => {
    const locales = { "extra:1": linea({ contadas: 7, version: 6 }), "extra:2": linea({ extraPosicion: 2, contadas: 3, version: 2 }), "extra:3": linea({ extraPosicion: 3, version: 1 }) };
    const leidos = [linea({ contadas: 6, version: 5 }), linea({ extraPosicion: 2, contadas: 4, version: 2 })];
    expect(Object.keys(loQueLaLecturaNoTrae(locales, leidos))).toEqual(["extra:1", "extra:3"]);
  });
});

describe("la pantalla de Contar no deja entrar dos veces lo que ya entró", () => {
  const fuente = readFileSync(new URL("../components/recepcion-conteo/RecibirContando.tsx", import.meta.url), "utf8");
  const mesa = readFileSync(new URL("../components/recepcion-conteo/ContarEnvio.tsx", import.meta.url), "utf8");

  it("anota la salida en el acto y la relectura no vacía lo guardado después", () => {
    expect(fuente).toMatch(/conteoTrasLlevar\(conocida, productoId, unidades, tandas\)/);
    expect(fuente).toContain("setLocales((l) => loQueLaLecturaNoTrae(l, c.conteos))");
    expect(fuente).not.toContain("setLocales({})");
  });

  it("los dos caminos que llevan al stock avisan antes de seguir, y un reintento que la base ya tenía espera la relectura", () => {
    expect(mesa.match(/if \(!\w+\.repetido\) onLlevado\(/g)?.length).toBe(2);
    expect(mesa).toMatch(/!entraron\.repetido\) onLlevado\(/);
    expect(mesa).toContain("if (r.repetido) setReleyendo(true)");
  });

  it("la mesa no recibe toques mientras una prenda entra al stock", () => {
    expect(mesa).toContain("inert={llevando || releyendo}");
  });

  it("lo escrito antes de una salida de su línea no se guarda, y cada línea guarda de a uno con la versión que dejó el guardado anterior", () => {
    expect(fuente).toMatch(/b\.enStock !== undefined && enStock > b\.enStock/);
    expect(fuente).toContain("enStock: linea.conteo?.enStock ?? 0 }");
    expect(fuente).toContain("antes.then(() => guardarYa(...args))");
    expect(fuente).toContain("misVersiones.current.get(linea.clave)");
  });
});

describe("una respuesta perdida al llevar no se toma por rechazo, y su marca sobrevive", () => {
  const gancho = readFileSync(new URL("../components/recepcion-conteo/useLlevarAlStock.ts", import.meta.url), "utf8");
  const mesa = readFileSync(new URL("../components/recepcion-conteo/ContarEnvio.tsx", import.meta.url), "utf8");

  it("un 502 o 504 del camino se trata como «no sabemos si entró»: se reintenta con la misma marca", () => {
    expect(gancho).toContain("if (esRespuestaIncierta(falla)) {");
    expect(gancho).not.toContain("esFalloDeRed");
  });

  it("la marca del intento vive en la mesa, por prenda: mirar otra prenda y volver no la pierde", () => {
    expect(mesa).toContain("intentos={{ mapa: intentosDeLlevar, de: parada.clave }}");
    expect(gancho).toContain("intentosDeFuera?.mapa ?? intentosPropios.current");
  });

  it("si la base dice que esa marca ya entró con otros datos, lo escrito se suelta y se relee", () => {
    expect(gancho).toMatch(/falla\.hint === HINT_SALIDA_OTROS_DATOS[\s\S]{0,120}\(onYaHabiaEntrado \?\? onConteoCambiado\)\(\)/);
    expect(mesa).toMatch(/onYaHabiaEntrado=\{\(\) => \{[\s\S]{0,420}delete copia\[parada\.clave\]/);
  });

  it("una prenda nueva que ya quedó en el catálogo no presta su marca a la siguiente", () => {
    expect(mesa).toContain("creadasSinPoner.current.add(usada)");
    expect(mesa).toMatch(/creadasSinPoner\.current\.has\(previa\.token\)[\s\S]{0,160}previa = undefined/);
  });
});

describe("una línea que se mandó a crear y no volvió respuesta (auditoría 2026-12-30)", () => {
  const cat = { id: "cat-1", nombre: "Blusas", prefijo: "BLU", familia: null };
  const marca = { id: "mar-1", nombre: "Kantu" };
  const prov = { id: "pro-1", nombre: "Proveedor de prueba" };
  const reparto = { prendas: [{ productoId: "p-1", cantidad: 4, variantes: null }], nuevas: [] } as unknown as ConteoDeLinea["separado"];
  const mandado = { contadas: 4, separado: reparto, proveedorId: "pro-1", categoriaId: "cat-1", marcaId: "mar-1" };
  const creada = linea({ extraPosicion: 7, categoria: cat, marca, proveedor: prov, contadas: 4, separado: reparto, version: 1 });

  it("la que no se conocía y calza con lo mandado es esa: se adopta, no se crea otra", () => {
    const vieja = linea({ extraPosicion: 2, categoria: cat, marca, proveedor: prov, contadas: 4, separado: reparto });
    expect(lineaRecienCreada(new Set([claveDe(vieja)]), [vieja, creada], mandado)).toBe(creada);
  });
  it("si no llegó a crearse, no hay nada que adoptar: se puede volver a intentar", () => {
    const vieja = linea({ extraPosicion: 2, categoria: cat, marca, proveedor: prov, contadas: 4, separado: reparto });
    expect(lineaRecienCreada(new Set([claveDe(vieja)]), [vieja], mandado)).toBeNull();
  });
  it("otra cantidad, otra marca, otro proveedor u otro reparto no es la que se mandó", () => {
    const nadie = new Set<ReturnType<typeof claveDe>>();
    expect(lineaRecienCreada(nadie, [{ ...creada, contadas: 5 }], mandado)).toBeNull();
    expect(lineaRecienCreada(nadie, [{ ...creada, marca: { id: "mar-2", nombre: "Quena" } }], mandado)).toBeNull();
    expect(lineaRecienCreada(nadie, [{ ...creada, proveedor: null }], mandado)).toBeNull();
    expect(lineaRecienCreada(nadie, [{ ...creada, separado: { prendas: [], nuevas: [] } }], mandado)).toBeNull();
    // Una línea de la guía nunca es «la que se creó».
    expect(lineaRecienCreada(nadie, [{ ...creada, despachoItemId: "item-1", extraPosicion: null }], mandado)).toBeNull();
  });
  it("mandada sin proveedor, la base le pone el suyo (el del envío o el de la marca): se reconoce igual", () => {
    // Reproducido en local el 2026-12-30: la línea volvía con proveedor y no se adoptaba; el segundo toque creaba otra.
    expect(lineaRecienCreada(new Set(), [creada], { ...mandado, proveedorId: null })).toBe(creada);
  });
  it("sin marca y sin proveedor también se reconoce; con dos iguales, la primera", () => {
    const sinMarca = linea({ extraPosicion: 9, categoria: cat, marca: null, proveedor: null, contadas: 0, version: 1 });
    const otraIgual = { ...sinMarca, extraPosicion: 8 };
    const pedido = { contadas: 0, separado: { prendas: [], nuevas: [] }, proveedorId: null, categoriaId: "cat-1", marcaId: null };
    expect(lineaRecienCreada(new Set(), [sinMarca, otraIgual], pedido)?.extraPosicion).toBe(8);
  });
});
