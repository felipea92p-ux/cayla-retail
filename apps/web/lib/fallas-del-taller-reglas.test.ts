import { describe, expect, it } from "vitest";
import { DESTINOS_SEGUNDA, MAX_NOTA_DESTINO, pideNota, type DestinoSegunda } from "./destino-segundas-reglas";
import { sePuedeConfirmar, siguienteDe } from "./guia-campos";
import { huellaDe } from "./intento-reglas";
import {
  BORRADOR_DESENLACE_VACIO,
  MAX_NOTA_FALLA,
  cajaDeNota,
  camposDeResolver,
  cuantasIguales,
  delTaller,
  detalleDeLasFallas,
  eleccionViva,
  envioDeResolver,
  filasDeFallas,
  filaTrasResolver,
  leerFallas,
  loQueTiene,
  nombreDeLaFalla,
  problemasDelDesenlace,
  textosDelDesenlace,
  tituloDeLasFallas,
  trasElError,
  type Desenlace,
  type FilaDeFallas,
} from "./fallas-del-taller-reglas";

// Las prendas con falla en la cuarentena del Taller (ADR-0734, 3d): la fila cruda de `fn_fallas_del_taller()` tal como la manda la base.
const cruda = (extra: Record<string, unknown> = {}) => ({
  id: "f1",
  taller_id: "t1",
  taller: "Taller",
  variante_id: "v1",
  producto_id: "p1",
  referencia: "Blusa Emma",
  color: "Negro",
  color_codigo: "NEG",
  color_hex: "#111111",
  talla: "M",
  categoria: "Blusas",
  prefijo: "BL",
  familia: "ropa",
  fotos: [],
  que_tiene: "Costura abierta en la manga",
  tipo_dano: "descosido",
  tienda: "Tienda Lima",
  numero: 41,
  llego_en: "2026-12-07T15:00:00Z",
  unidad: 1,
  de: 2,
  ...extra,
});

describe("leerFallas", () => {
  it("convierte la fila de la base en una prenda con nombre, en el orden en que llega", () => {
    const [a, b] = leerFallas([cruda(), cruda({ id: "f2", unidad: 2 })]);
    expect(a).toMatchObject({ id: "f1", tallerId: "t1", referencia: "Blusa Emma", color: "Negro", talla: "M", tienda: "Tienda Lima", numero: 41 });
    expect(a).toMatchObject({ categoria: "Blusas", categoriaPrefijo: "BL", categoriaFamilia: "ropa", queTiene: "Descosido (costura abierta en la manga)" });
    expect(b.id).toBe("f2");
  });

  it("la foto es la de su color o la general del modelo, nunca la de otro color", () => {
    const fotos = [
      { url: "blanca.jpg", orden: 0, es_principal: true, color_codigo: "BLA" },
      { url: "general.jpg", orden: 1, es_principal: false, color_codigo: null },
    ];
    expect(leerFallas([cruda({ fotos })])[0].foto).toBe("general.jpg");
    expect(leerFallas([cruda({ fotos: [...fotos, { url: "negra.jpg", orden: 2, es_principal: false, color_codigo: "NEG" }] })])[0].foto).toBe("negra.jpg");
    expect(leerFallas([cruda({ fotos: [{ url: "blanca.jpg", orden: 0, es_principal: true, color_codigo: "BLA" }] })])[0].foto).toBeNull();
  });

  it("no se cae con lo raro: sin lista, sin id, sin prenda o con fotos que no son fotos", () => {
    expect(leerFallas(null)).toEqual([]);
    expect(leerFallas({ id: "f1" })).toEqual([]);
    expect(leerFallas([null, 3, cruda({ id: null }), cruda({ referencia: "  " }), cruda({ variante_id: undefined })])).toEqual([]);
    expect(leerFallas([cruda({ fotos: [null, { orden: 1 }, "x"] })])[0].foto).toBeNull();
  });

  it("lo que falta queda vacío", () => {
    const [f] = leerFallas([cruda({ color: null, talla: "", tienda: null, numero: null, que_tiene: "   ", tipo_dano: null })]);
    expect(f).toMatchObject({ color: null, talla: null, tienda: null, numero: null, queTiene: null });
  });

  it("lo que la prenda le cuesta al Taller llega como número, también si la base lo manda como texto", () => {
    expect(leerFallas([cruda({ costo: 18 })])[0].costo).toBe(18);
    expect(leerFallas([cruda({ costo: "18.5" })])[0].costo).toBe(18.5);
  });

  it("sin costo, o con uno que no es más de cero, no promete una pérdida", () => {
    for (const costo of [undefined, null, 0, -3, "abc", "", "1e3", Number.NaN]) expect(leerFallas([cruda({ costo })])[0].costo).toBeNull();
  });
});

describe("loQueTiene", () => {
  it("el tipo primero y la nota entre paréntesis, que sigue la frase en minúscula", () => {
    expect(loQueTiene("descosido", "Costura abierta en la manga")).toBe("Descosido (costura abierta en la manga)");
    expect(loQueTiene("mancha", "cerca del cuello")).toBe("Mancha (cerca del cuello)");
  });

  it("una sigla al empezar la nota no se toca", () => {
    expect(loQueTiene("mancha", "UV en la espalda")).toBe("Mancha (UV en la espalda)");
  });

  it("sin nota, o con la nota que la base escribe cuando no la hay (el nombre del tipo), solo el tipo", () => {
    expect(loQueTiene("rotura", null)).toBe("Rotura");
    expect(loQueTiene("mancha", "Mancha")).toBe("Mancha");
    expect(loQueTiene("boton_cierre", "  ")).toBe("Botón o cierre");
  });

  it("con «Otro», la nota sola (el tipo no dice nada); sin nota, «Otro»", () => {
    expect(loQueTiene("otro", "Se le corrió el color")).toBe("Se le corrió el color");
    expect(loQueTiene("otro", null)).toBe("Otro");
  });

  it("una fila de antes sin tipo dice la nota tal cual, y sin nada no dice nada", () => {
    expect(loQueTiene(null, "Costura abierta")).toBe("Costura abierta");
    expect(loQueTiene(null, null)).toBeNull();
  });

  it("un tipo que esta web no conoce (una base más nueva) cae a la nota, no se inventa", () => {
    expect(leerFallas([cruda({ tipo_dano: "quemadura" })])[0].queTiene).toBe("Costura abierta en la manga");
  });
});

describe("delTaller", () => {
  it("deja solo las del Taller de la pantalla", () => {
    const filas = leerFallas([cruda(), cruda({ id: "f2", taller_id: "t2" })]);
    expect(delTaller(filas, "t1").map((f) => f.id)).toEqual(["f1"]);
    expect(delTaller(filas, "otro")).toEqual([]);
  });
});

describe("cómo se dice cada prenda", () => {
  it("su nombre es el de la prenda, con color y talla", () => {
    expect(nombreDeLaFalla({ referencia: "Blusa Emma", color: "Negro", talla: "M" })).toBe("Blusa Emma, negro, talla M");
    expect(nombreDeLaFalla({ referencia: "Blusa Emma", color: null, talla: null })).toBe("Blusa Emma");
  });

});

describe("filasDeFallas: lo que se vería idéntico va en una fila (/formidable, 2026-12-07)", () => {
  // Dos blusas iguales de la misma caja y una igual de otra caja: en pantalla no se distinguen (la fila no muestra la caja).
  const iguales = leerFallas([
    cruda({ id: "a", unidad: 1, de: 2 }),
    cruda({ id: "b", unidad: 2, de: 2 }),
    cruda({ id: "c", numero: 52, unidad: 1, de: 1 }),
  ]);

  it("junta las iguales en una fila que dice cuántas, y sus botones resuelven la primera", () => {
    const filas = filasDeFallas(iguales);
    expect(filas).toHaveLength(1);
    expect(filas[0].prendas.map((f) => f.id)).toEqual(["a", "b", "c"]);
    expect(cuantasIguales(filas[0])).toBe("3 iguales");
  });

  it("no junta las que se distinguen: otra falla, otra talla o color, otra tienda, otro costo u otro Taller", () => {
    for (const distinta of [
      { tipo_dano: "mancha" },
      { que_tiene: "Costura abierta en el cuello" },
      { variante_id: "v2" },
      { tienda: "Tienda Arequipa" },
      { costo: 18 },
      { taller_id: "t2" },
    ]) {
      const filas = filasDeFallas(leerFallas([cruda({ id: "a" }), cruda({ id: "b", ...distinta })]));
      expect(filas.map((f) => f.prendas.map((p) => p.id))).toEqual([["a"], ["b"]]);
      expect(filas.map(cuantasIguales)).toEqual([null, null]);
    }
  });

  it("la fila queda donde estaba su primera prenda, y con una sola no dice nada", () => {
    const filas = filasDeFallas(leerFallas([cruda({ id: "a" }), cruda({ id: "x", variante_id: "v2" }), cruda({ id: "b" })]));
    expect(filas.map((f) => f.prendas.map((p) => p.id))).toEqual([["a", "b"], ["x"]]);
    expect(cuantasIguales(filas[1])).toBeNull();
  });

  it("al resolver una, la fila sigue con la misma clave y una menos; con la última, ya no dice «iguales»", () => {
    const [antes] = filasDeFallas(iguales);
    const [despues] = filasDeFallas(iguales.filter((f) => f.id !== "a"));
    expect(despues.clave).toBe(antes.clave);
    expect(cuantasIguales(despues)).toBe("2 iguales");
    expect(cuantasIguales(filasDeFallas(iguales.filter((f) => f.id === "c"))[0])).toBeNull();
  });

  it("una nota con comillas no rompe la clave (la pantalla la busca con CSS.escape)", () => {
    const filas = filasDeFallas(leerFallas([cruda({ id: "a", que_tiene: 'Dice "XL"' }), cruda({ id: "b", que_tiene: 'Dice "XL"' })]));
    expect(filas).toHaveLength(1);
    expect(JSON.parse(filas[0].clave)).toContain("Descosido (dice \"XL\")");
  });
});

describe("después de responder la base", () => {
  it("«ya se resolvió» y «ya no está en la lista» vuelven a leer la lista (la base no pide recargar); lo demás se avisa", () => {
    expect(trasElError("falla_del_taller_ya_resuelta")).toBe("releer");
    expect(trasElError("falla_del_taller_no_existe")).toBe("releer");
    expect(trasElError("responsable_requerido")).toBe("avisar");
    expect(trasElError(null)).toBe("avisar");
  });

  it("si la pérdida cambió desde que se mostró, la confirmación se queda abierta con lo elegido y la lista se vuelve a leer (decisión 44)", () => {
    expect(trasElError("falla_del_taller_costo_cambio")).toBe("revisar");
  });
});

describe("eleccionViva: la confirmación dice la prenda como la lista la tiene ahora (decisión 44)", () => {
  const eleccion = (filas: FilaDeFallas[], i = 0) => ({
    falla: filas[i].prendas[0],
    desenlace: "de_baja" as Desenlace,
    fila: filas[i].clave,
    iguales: filas[i].prendas.length,
  });

  it("si la pérdida cambió, trae la cifra nueva, la clave nueva de su fila y cuántas iguales junta ahora; lo elegido no cambia", () => {
    const antes = filasDeFallas(leerFallas([cruda({ id: "a", costo: 18 }), cruda({ id: "b", costo: 18 })]));
    const e = eleccion(antes);
    const ahora = filasDeFallas(leerFallas(["a", "b", "c"].map((id) => cruda({ id, costo: "20.29" }))));
    const viva = eleccionViva(ahora, e);
    expect(viva.falla.costo).toBe(20.29);
    expect(viva.fila).toBe(ahora[0].clave);
    expect(viva.fila).not.toBe(e.fila);
    expect(viva.iguales).toBe(3);
    expect(viva.desenlace).toBe("de_baja");
  });

  it("la busca por su id, no por el lugar de su fila", () => {
    const antes = filasDeFallas(leerFallas([cruda({ id: "x", variante_id: "v2" }), cruda({ id: "a", costo: 18 })]));
    const ahora = filasDeFallas(leerFallas([cruda({ id: "a", costo: 20 }), cruda({ id: "x", variante_id: "v2" })]));
    const viva = eleccionViva(ahora, eleccion(antes, 1));
    expect(viva.falla.id).toBe("a");
    expect(viva.falla.costo).toBe(20);
    expect(viva.fila).toBe(ahora[0].clave);
  });

  it("sin cambios dice lo mismo; si ya no está en la lista (se resolvió), queda la elegida", () => {
    const filas = filasDeFallas(leerFallas([cruda({ id: "a", costo: 18 })]));
    const e = eleccion(filas);
    expect(eleccionViva(filas, e)).toEqual(e);
    expect(eleccionViva(filasDeFallas(leerFallas([cruda({ id: "x", variante_id: "v2" })])), e)).toBe(e);
    expect(eleccionViva([], e)).toBe(e);
  });
});

// Cada destino de las segundas, y «todavía ninguno».
const DESTINOS: (DestinoSegunda | null)[] = [null, ...DESTINOS_SEGUNDA.map((d) => d.valor)];

describe("camposDeResolver", () => {
  it("el arreglo pide solo quién lo anota y deja confirmar lo mismo que la base; la nota nunca se pide", () => {
    for (const responsableListo of [true, false]) {
      const campos = camposDeResolver({ desenlace: "se_arreglo", borrador: BORRADOR_DESENLACE_VACIO, responsableListo });
      expect(campos.map((c) => c.id)).toEqual(["quien"]);
      expect(sePuedeConfirmar(campos)).toBe(responsableListo);
    }
    expect(siguienteDe(camposDeResolver({ desenlace: "se_arreglo", borrador: BORRADOR_DESENLACE_VACIO, responsableListo: false }))?.id).toBe("quien");
  });

  it("la baja pide a dónde va, la nota y quién lo anota, en el orden de la hoja: lo primero que sigue es el destino (decisión 43)", () => {
    const campos = camposDeResolver({ desenlace: "de_baja", borrador: BORRADOR_DESENLACE_VACIO, responsableListo: false });
    expect(campos.map((c) => c.id)).toEqual(["destino", "nota", "quien"]);
    expect(siguienteDe(campos)?.id).toBe("destino");
    expect(campos[0].pendiente).toBe("Elige a dónde va.");
  });

  it("la baja deja confirmar lo mismo que la base: con destino, con la nota si el destino la pide y con responsable", () => {
    for (const destino of DESTINOS)
      for (const nota of ["", "   ", "Parroquia San José"])
        for (const responsableListo of [true, false]) {
          const laBaseAcepta = destino !== null && (!pideNota(destino) || nota.trim() !== "") && responsableListo;
          expect(sePuedeConfirmar(camposDeResolver({ desenlace: "de_baja", borrador: { destino, nota }, responsableListo }))).toBe(laBaseAcepta);
        }
  });

  it("requerido y sin hacer, justo donde hay un problema; la nota de remate o por kilo no se pide pero cuenta al escribirla", () => {
    for (const destino of DESTINOS)
      for (const nota of ["", "feria"]) {
        const borrador = { destino, nota };
        const p = problemasDelDesenlace("de_baja", borrador);
        const campos = camposDeResolver({ desenlace: "de_baja", borrador, responsableListo: true });
        const falta = (id: string) => campos.some((c) => c.id === id && c.requerido && !c.hecho);
        expect(falta("destino")).toBe(p.destino !== null);
        expect(falta("nota")).toBe(p.nota !== null);
        expect(campos.find((c) => c.id === "nota")?.hecho).toBe(p.nota === null && nota !== "");
      }
  });
});

describe("problemasDelDesenlace", () => {
  it("la nota falta justo en los destinos donde las segundas la piden, dicho para una prenda", () => {
    for (const { valor } of DESTINOS_SEGUNDA) expect(problemasDelDesenlace("de_baja", { destino: valor, nota: "  " }).nota !== null).toBe(pideNota(valor));
    expect(problemasDelDesenlace("de_baja", { destino: "donacion", nota: "" }).nota).toBe("Escribe a quién se dona.");
    expect(problemasDelDesenlace("de_baja", { destino: "destruccion", nota: "" }).nota).toBe("Escribe el acta o quién la vio.");
    // Sin destino, falta el destino; la nota todavía no se sabe si se pide.
    expect(problemasDelDesenlace("de_baja", BORRADOR_DESENLACE_VACIO)).toEqual({ destino: "Elige a dónde va.", nota: null });
  });

  it("al arreglo no le falta nada: no lleva destino y su nota es opcional", () => {
    for (const destino of DESTINOS) expect(problemasDelDesenlace("se_arreglo", { destino, nota: "" })).toEqual({ destino: null, nota: null });
  });
});

describe("cajaDeNota", () => {
  it("el arreglo deja la caja de siempre", () => {
    expect(cajaDeNota("se_arreglo", null)).toEqual({ etiqueta: "Nota (opcional)", pie: null, ejemplo: "" });
  });

  it("en la baja, el título, el pie y el ejemplo siguen al destino, como en las segundas; sin destino, sin ejemplo", () => {
    expect(cajaDeNota("de_baja", null)).toEqual({ etiqueta: "Nota", pie: "Opcional", ejemplo: "" });
    expect(cajaDeNota("de_baja", "remate")).toEqual({ etiqueta: "Nota", pie: "Opcional", ejemplo: "Ej. feria del sábado en el Taller" });
    expect(cajaDeNota("de_baja", "donacion")).toEqual({ etiqueta: "Para quién", pie: "Se pide, hasta 200 letras", ejemplo: "Ej. Parroquia San José" });
    expect(cajaDeNota("de_baja", "destruccion")).toEqual({ etiqueta: "Acta o quién la vio", pie: "Se pide, hasta 200 letras", ejemplo: "Ej. acta 12, la vio la encargada" });
  });

  // A 375 px la caja de la nota deja 299 px y el ejemplo más largo (33 letras) mide 222 (medido en el navegador, 2026-12-07): el tope de 34
  // letras deja aire para una letra más ancha.
  it("cada destino tiene su propio ejemplo, de una prenda (por kilo, sin «kg»), y uno que cabe en la caja del celular", () => {
    const ejemplos = DESTINOS_SEGUNDA.map((d) => cajaDeNota("de_baja", d.valor).ejemplo);
    expect(ejemplos.every((e) => e.startsWith("Ej. "))).toBe(true);
    expect(new Set(ejemplos).size).toBe(ejemplos.length);
    expect(ejemplos.join(" ")).not.toMatch(/\bkg\b/);
    for (const e of ejemplos) expect(e.length).toBeLessThanOrEqual(34);
    // El mismo destino, el mismo ejemplo: nada al azar.
    expect(cajaDeNota("de_baja", "kilo")).toEqual(cajaDeNota("de_baja", "kilo"));
  });

  it("el tope de la nota es el que dice su pie", () => {
    expect(MAX_NOTA_FALLA).toBe(MAX_NOTA_DESTINO);
  });
});

describe("envioDeResolver", () => {
  const prenda = { id: "f1", costo: 18 };

  it("la baja manda su destino, la nota limpia y la pérdida que mostró; el arreglo nunca manda destino ni cifra", () => {
    expect(envioDeResolver(prenda, "de_baja", { destino: "kilo", nota: "  al reciclador  " })).toEqual({
      p_id: "f1",
      p_desenlace: "de_baja",
      p_destino: "kilo",
      p_nota: "al reciclador",
      p_costo_visto: 18,
    });
    expect(envioDeResolver(prenda, "se_arreglo", { destino: "kilo", nota: "   " })).toEqual({
      p_id: "f1",
      p_desenlace: "se_arreglo",
      p_destino: null,
      p_nota: null,
      p_costo_visto: null,
    });
  });

  it("una baja que no mostró cifra manda la pérdida vacía: si ahora tiene monto, la base la frena (decisión 44)", () => {
    expect(envioDeResolver({ id: "f1", costo: null }, "de_baja", { destino: "kilo", nota: "" }).p_costo_visto).toBeNull();
  });

  it("es la huella del intento: otro destino u otra cifra es otro envío; los espacios de más, el mismo", () => {
    const a = huellaDe(envioDeResolver(prenda, "de_baja", { destino: "remate", nota: "feria" }));
    expect(huellaDe(envioDeResolver(prenda, "de_baja", { destino: "remate", nota: " feria " }))).toBe(a);
    expect(huellaDe(envioDeResolver(prenda, "de_baja", { destino: "kilo", nota: "feria" }))).not.toBe(a);
    expect(huellaDe(envioDeResolver({ id: "f1", costo: 20.29 }, "de_baja", { destino: "remate", nota: "feria" }))).not.toBe(a);
  });
});

describe("tituloDeLasFallas y detalleDeLasFallas", () => {
  it("dice cuántas, con el verbo de una o de varias", () => {
    expect(tituloDeLasFallas(1)).toBe("1 prenda volvió con falla");
    expect(tituloDeLasFallas(3)).toBe("3 prendas volvieron con falla");
  });

  it("el detalle dice qué pasa mientras nadie las revisa, en singular o en plural", () => {
    expect(detalleDeLasFallas(1)).toBe("No sale del Taller hasta revisarla.");
    expect(detalleDeLasFallas(3)).toBe("No salen del Taller hasta revisarlas.");
  });
});

describe("textosDelDesenlace", () => {
  const desenlaces: Desenlace[] = ["se_arreglo", "de_baja"];

  it("cada desenlace dice lo suyo: título que pregunta, consecuencia corta y un botón que dice lo que pasa", () => {
    for (const d of desenlaces) {
      for (const costo of [null, 18, 1234.5]) {
        const t = textosDelDesenlace(d, { costo });
        expect(t.titulo).toMatch(/^¿.+\?$/);
        // «Poco texto a la vista»: una línea de 8 palabras o menos, también con la cifra.
        expect(t.consecuencia.split(/\s+/).length).toBeLessThanOrEqual(8);
        expect(t.boton).not.toMatch(/^sí\b/i);
        expect(t.guardando).toMatch(/…$/);
      }
    }
  });

  it("el lugar se dice como en el resto de Producción: el almacén del Taller, nunca «stock» a secas", () => {
    for (const d of desenlaces) expect(Object.values(textosDelDesenlace(d)).join(" ")).not.toMatch(/\bstock\b/i);
    expect(textosDelDesenlace("se_arreglo").consecuencia).toBe("Vuelve al almacén del Taller, lista para enviar.");
    expect(textosDelDesenlace("de_baja").consecuencia).toBe("Sale del Taller como pérdida.");
  });

  it("dar de baja dice cuánto pierde el Taller: lo que la prenda le cuesta (Felipe 2026-12-07)", () => {
    expect(textosDelDesenlace("de_baja", { costo: 18 }).consecuencia).toBe("Sale del Taller como pérdida de S/ 18.00.");
    expect(textosDelDesenlace("de_baja", { costo: 1234.5 }).consecuencia).toBe("Sale del Taller como pérdida de S/ 1,234.50.");
  });

  it("sin costo no promete una cifra, y el arreglo no la dice (no cambia lo que cuesta)", () => {
    expect(textosDelDesenlace("de_baja", { costo: null }).consecuencia).toBe("Sale del Taller como pérdida.");
    expect(textosDelDesenlace("se_arreglo", { costo: 18 })).toEqual(textosDelDesenlace("se_arreglo"));
  });

  it("los dos desenlaces no se confunden: ningún texto se repite entre ellos", () => {
    const [a, b] = desenlaces.map((d) => textosDelDesenlace(d, { costo: 18 }));
    for (const k of Object.keys(a) as (keyof typeof a)[]) expect(a[k]).not.toBe(b[k]);
  });

  it("en una fila de iguales, el título dice que se resuelve una; lo demás no cambia", () => {
    expect(textosDelDesenlace("se_arreglo", { costo: 18 }, 2).titulo).toBe("¿Se arregló una de las 2?");
    expect(textosDelDesenlace("de_baja", { costo: 18 }, 3).titulo).toBe("¿Dar de baja una de las 3?");
    const sinTitulo = (t: ReturnType<typeof textosDelDesenlace>) => ({ ...t, titulo: "" });
    for (const d of desenlaces) {
      expect(textosDelDesenlace(d, { costo: 18 }, 1)).toEqual(textosDelDesenlace(d, { costo: 18 }));
      expect(sinTitulo(textosDelDesenlace(d, { costo: 18 }, 2))).toEqual(sinTitulo(textosDelDesenlace(d, { costo: 18 })));
    }
  });
});

describe("filaTrasResolver", () => {
  const fila = (clave: string, prendas = 1) => ({ clave, prendas: Array.from({ length: prendas }) as never[] });
  const filas = [fila("a"), fila("b"), fila("c")];

  it("el foco pasa a la que queda en su lugar: la siguiente", () => {
    expect(filaTrasResolver(filas, "a")).toBe("b");
    expect(filaTrasResolver(filas, "b")).toBe("c");
  });

  it("si era la última, a la anterior; si era la única, a ninguna (la × de la hoja)", () => {
    expect(filaTrasResolver(filas, "c")).toBe("b");
    expect(filaTrasResolver([fila("a")], "a")).toBeNull();
    expect(filaTrasResolver([], "a")).toBeNull();
  });

  it("si en su fila quedan iguales, el foco se queda en ella", () => {
    expect(filaTrasResolver([fila("a"), fila("b", 2), fila("c")], "b")).toBe("b");
    expect(filaTrasResolver([fila("a", 2)], "a")).toBe("a");
  });

  it("una que ya no está en la lista no pierde el foco: va a la primera", () => {
    expect(filaTrasResolver(filas, "x")).toBe("a");
  });
});
