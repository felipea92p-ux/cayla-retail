import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  motivoDelPrecio,
  agregarALaTanda,
  avisoDeGuardado,
  cambiarCantidad,
  claveDeLaTanda,
  desdeCuando,
  hayCambios,
  MAX_MOTIVO_ANULAR,
  motivoDeAnular,
  motivoParaNoAnular,
  prendaEnFormaDe,
  etiquetaDeConsignada,
  etiquetaEnVivo,
  textoDeEnviadas,
  etiquetasDeLaTanda,
  fraseDelErrorAlEtiquetar,
  frenoDeLaTanda,
  fraseDelErrorAlCambiar,
  MAX_ETIQUETAS,
  MAX_LINEAS,
  MAX_POR_LINEA,
  ordenarCodigos,
  paraLaBase,
  precioValido,
  prendaLista,
  quedoIncierta,
  quitarDeLaTanda,
  textoGuardar,
  type LineaTanda,
} from "./consignacion-reglas";

const blusaM = prendaLista({ categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: "59.90" })!;
const blusaS = prendaLista({ categoriaId: "blusas", tallaId: "s", colorCodigo: "NEG", precio: "59.90" })!;
const blusaMCara = prendaLista({ categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: "79" })!;

describe("precioValido: lo mismo que acepta la base (S/ 0.01 a S/ 99,999.99, dos decimales)", () => {
  it.each([
    ["59.9", 59.9],
    ["59.90", 59.9],
    ["0.01", 0.01],
    ["99999.99", 99999.99],
    [" 120 ", 120],
  ])("«%s» vale %d", (texto, n) => expect(precioValido(texto)).toBe(n));
  // «59,90» ya no está aquí: con la regla de montos del ERP es 59.90 (ADR-0419; /chaos ENT-07, abajo).
  it.each(["", "0", "0.00", "-1", "10.555", "abc", "100000", "1e3", "12 8"])("«%s» no vale", (texto) => expect(precioValido(texto)).toBeNull());
});

describe("prendaLista", () => {
  it("con los cuatro datos, la prenda y su clave", () => expect(blusaM).toEqual({ categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: 59.9, clave: "blusas|m|NEG|59.90" }));
  it.each([
    { categoriaId: null, tallaId: "m", colorCodigo: "NEG", precio: "59.90" },
    { categoriaId: "blusas", tallaId: null, colorCodigo: "NEG", precio: "59.90" },
    { categoriaId: "blusas", tallaId: "m", colorCodigo: null, precio: "59.90" },
    { categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: "" },
    { categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: "0" },
  ])("sin uno de los cuatro, null (%#)", (p) => expect(prendaLista(p)).toBeNull());
});

describe("la tanda", () => {
  it("dos prendas iguales son una línea con su cantidad, nunca dos filas", () => {
    const t = agregarALaTanda(agregarALaTanda([], blusaM), blusaM);
    expect(t).toHaveLength(1);
    expect(t[0]!.cantidad).toBe(2);
  });
  it("otra talla u otro precio es otra línea, al final", () => {
    const t = agregarALaTanda(agregarALaTanda(agregarALaTanda([], blusaM), blusaS), blusaMCara);
    expect(t.map((l) => l.clave)).toEqual([blusaM.clave, blusaS.clave, blusaMCara.clave]);
  });
  it(`una línea no pasa de ${MAX_POR_LINEA}`, () => {
    const t = agregarALaTanda(agregarALaTanda([], blusaM, MAX_POR_LINEA), blusaM);
    expect(t[0]!.cantidad).toBe(MAX_POR_LINEA);
  });
  it("cambiar la cantidad la deja entre 1 y 200; un número que no es número no cambia nada", () => {
    const t = agregarALaTanda([], blusaM, 3);
    expect(cambiarCantidad(t, blusaM.clave, 0)[0]!.cantidad).toBe(1);
    expect(cambiarCantidad(t, blusaM.clave, 999)[0]!.cantidad).toBe(MAX_POR_LINEA);
    expect(cambiarCantidad(t, blusaM.clave, 7.8)[0]!.cantidad).toBe(7);
    expect(cambiarCantidad(t, blusaM.clave, Number.NaN)[0]!.cantidad).toBe(3);
  });
  it("quitar saca solo esa línea", () => {
    const t = agregarALaTanda(agregarALaTanda([], blusaM), blusaS);
    expect(quitarDeLaTanda(t, blusaM.clave).map((l) => l.clave)).toEqual([blusaS.clave]);
  });
  it("cuenta una etiqueta por unidad", () => expect(etiquetasDeLaTanda(agregarALaTanda(agregarALaTanda([], blusaM, 3), blusaS))).toBe(4));
  it("lo que viaja a la base es una línea por prenda con su cantidad", () =>
    expect(paraLaBase(agregarALaTanda([], blusaM, 3))).toEqual([{ categoria_id: "blusas", talla_id: "m", color_codigo: "NEG", precio: 59.9, cantidad: 3 }]));
  it("la huella cambia si cambia una cantidad (otro token) y no cambia si no", () => {
    const t = agregarALaTanda([], blusaM, 3);
    expect(claveDeLaTanda(t)).toBe(claveDeLaTanda([...t]));
    expect(claveDeLaTanda(cambiarCantidad(t, blusaM.clave, 4))).not.toBe(claveDeLaTanda(t));
  });
});

describe("frenoDeLaTanda: los límites de la base, antes del viaje", () => {
  const lineas = (n: number, cantidad = 1): LineaTanda[] =>
    Array.from({ length: n }, (_, i) => ({ ...blusaM, clave: `c${i}`, cantidad }));
  it("vacía o dentro de los límites: nada", () => {
    expect(frenoDeLaTanda([])).toBeNull();
    expect(frenoDeLaTanda(lineas(MAX_LINEAS))).toBeNull();
    expect(frenoDeLaTanda(lineas(2, 200).concat(lineas(1, 100)))).toBeNull();
  });
  it(`más de ${MAX_LINEAS} prendas distintas`, () => expect(frenoDeLaTanda(lineas(MAX_LINEAS + 1))).toMatch(/máximo 100/));
  it(`más de ${MAX_ETIQUETAS} etiquetas`, () => expect(frenoDeLaTanda(lineas(3, 200))).toMatch(/Son 600 etiquetas/));
});

describe("textos", () => {
  it("el botón dice cuántas guarda e imprime", () => {
    expect(textoGuardar(0)).toBe("Guardar e imprimir");
    expect(textoGuardar(1)).toBe("Guardar e imprimir 1 etiqueta");
    expect(textoGuardar(7)).toBe("Guardar e imprimir 7 etiquetas");
  });
  it("lo que fue a la impresora, en singular y en plural", () => {
    expect(textoDeEnviadas(1, "BHKM")).toBe("La etiqueta de BHKM fue a la impresora.");
    expect(textoDeEnviadas(7, "BHKM")).toBe("7 etiquetas de BHKM fueron a la impresora.");
  });
  it("el aviso dice el rango de códigos, ordenados por su número", () => {
    expect(avisoDeGuardado(["BHKM-0003", "BHKM-0001", "BHKM-0002"], "BHKM")).toBe("3 etiquetas de BHKM guardadas: BHKM-0001 a BHKM-0003.");
    expect(avisoDeGuardado(["BHKM-0008"], "BHKM")).toBe("1 etiqueta de BHKM guardada: BHKM-0008.");
    expect(avisoDeGuardado([], "BHKM")).toBe("No se guardó ninguna etiqueta.");
  });
  it("10000 va después de 9999 (no por orden de letras)", () => expect(ordenarCodigos(["BHKM-10000", "BHKM-9999"])).toEqual(["BHKM-9999", "BHKM-10000"]));
});

describe("si no se guardó", () => {
  it("sin respuesta de la base (corte, sin código): pide reintentar con la misma tanda", () => {
    const corte = { message: "TypeError: Failed to fetch" };
    expect(quedoIncierta(corte)).toBe(true);
    expect(fraseDelErrorAlEtiquetar(corte)).toMatch(/sin cambiar la tanda/);
  });
  it("una negativa de la base con su frase: la frase tal cual", () => {
    const error = { message: "La talla 38 no es de esa categoría.", code: "22023", hint: "talla_ajena" };
    expect(quedoIncierta(error)).toBe(false);
    expect(fraseDelErrorAlEtiquetar(error)).toBe("La talla 38 no es de esa categoría.");
  });
  it("otra cosa: la frase de siempre del ERP", () =>
    expect(fraseDelErrorAlEtiquetar({ message: "boom", code: "XX000", hint: "otra_cosa" })).toMatch(/guardar las etiquetas/));
});

describe("desdeCuando: desde cuándo está en tienda, en hora de Lima", () => {
  const hoy = "2026-12-21";
  it("hoy, aunque en UTC ya sea mañana (21:30 de Lima)", () => expect(desdeCuando("2026-12-22T02:30:00Z", hoy)).toBe("Hoy"));
  it("ayer", () => expect(desdeCuando("2026-12-20T15:00:00Z", hoy)).toBe("Ayer"));
  it("hace unos días", () => expect(desdeCuando("2026-12-16T15:00:00Z", hoy)).toBe("Hace 5 días"));
  it("pasado un mes, su fecha", () => expect(desdeCuando("2026-11-12T15:00:00Z", hoy)).toBe("12/11"));
  it("sin fecha que se lea, una raya", () => expect(desdeCuando("", hoy)).toBe("—"));
});

describe("el papel de una prenda en consignación", () => {
  const prenda = {
    id: "p1",
    codigo: "BHKM-0042",
    numero: 42,
    sigla: "BHKM",
    categoriaId: "c",
    categoria: "Camisas y Blusas",
    categoriaPrefijo: "CMS",
    categoriaFamilia: "ropa",
    tallaId: "t",
    talla: "M",
    colorCodigo: "NEG",
    color: "Negro",
    colorHex: "#2D2C2F",
    precio: 59.9,
    estado: "en_tienda",
    etiquetadaEn: "2026-12-21T15:00:00Z",
    tandaId: "x",
  };
  it("lleva la sigla del dueño arriba, su código en el QR, su talla sola y su precio, sin campaña ni insignias", () => {
    const e = etiquetaDeConsignada(prenda);
    expect(e.consignacion).toEqual({ sigla: "BHKM" });
    expect(e.empresa.conLogo).toBe(false);
    expect(e.codigo).toBe("BHKM-0042");
    expect(e.prenda).toBe("Camisas y Blusas");
    expect(e.tallasDelModelo).toEqual(["M"]);
    expect(e.precio).toBe(59.9);
    expect(e.campana).toBeNull();
    expect(e.iconos).toEqual([]);
    expect(e.cantidad).toBe(1);
  });
  it("la vista previa dice lo elegido y deja el código para cuando se guarde", () => {
    const e = etiquetaEnVivo({ sigla: "BHKM", categoria: null, talla: null, color: null, colorHex: null, precio: null });
    expect(e.codigo).toBe("Al guardar");
    expect(e.prenda).toBe("Categoría");
    expect(e.tallasDelModelo).toEqual([]);
    expect(e.precio).toBe(0);
    expect(etiquetaEnVivo({ sigla: "BHKM", categoria: "Polos", talla: "S", color: "Blanco", colorHex: "#fff", precio: 39.9 }).prenda).toBe("Polos");
  });
});

describe("corregir y anular", () => {
  const guardada = { categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: 59.9 };
  it("Corregir arranca con lo que la prenda tiene, el precio con dos decimales", () =>
    expect(prendaEnFormaDe(guardada)).toEqual({ categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: "59.90" }));
  it("sin tocar nada no hay cambios; con otro precio, otra talla u otro color, sí", () => {
    expect(hayCambios(guardada, prendaEnFormaDe(guardada))).toBe(false);
    expect(hayCambios(guardada, { ...prendaEnFormaDe(guardada), precio: "59.9" })).toBe(false);
    expect(hayCambios(guardada, { ...prendaEnFormaDe(guardada), precio: "79.90" })).toBe(true);
    expect(hayCambios(guardada, { ...prendaEnFormaDe(guardada), tallaId: "s" })).toBe(true);
    expect(hayCambios(guardada, { ...prendaEnFormaDe(guardada), colorCodigo: "BLA" })).toBe(true);
  });
  it("el motivo es el elegido, o lo escrito con «Otro»", () => {
    expect(motivoDeAnular("Etiqueta de más", "lo que sea")).toBe("Etiqueta de más");
    expect(motivoDeAnular("Otro", "  se manchó  ")).toBe("se manchó");
    expect(motivoDeAnular("Otro", "   ")).toBe("");
    expect(motivoDeAnular(null, "algo")).toBe("");
    expect(MAX_MOTIVO_ANULAR).toBe(200);
  });
  it("el mismo día (en Lima) anula cualquiera; de otro día, solo el líder", () => {
    const hoy = "2026-12-21";
    expect(motivoParaNoAnular("2026-12-22T02:00:00Z", hoy, false)).toBeNull(); // 21:00 del 21 en Lima
    expect(motivoParaNoAnular("2026-12-20T15:00:00Z", hoy, false)).toMatch(/líder/);
    expect(motivoParaNoAnular("2026-12-20T15:00:00Z", hoy, true)).toBeNull();
  });
});

describe("si corregir o anular no se guardó", () => {
  it("sin respuesta, pide mirar antes de repetir", () =>
    expect(fraseDelErrorAlCambiar({ message: "TypeError: Failed to fetch" }, "anular")).toMatch(/Mira en «En tienda» si ya se pudo anular/));
  it("la negativa de la base, con su frase", () =>
    expect(fraseDelErrorAlCambiar({ message: "Una etiqueta de otro día la anula un líder.", code: "42501", hint: "anular_solo_lider" }, "anular")).toBe(
      "Una etiqueta de otro día la anula un líder.",
    ));
});

// /chaos 2026-12-22 (ENT-07, semilla 2212): el precio se escribía con `precioEscribible` (el de «Precio cobrado» de Vender), que deforma lo
// tecleado: «1,299.50» y «1.299,50» quedaban en S/ 1.29 sin aviso, «-0.01» en 0.01, y «69.» se rechazaba con un rango que no decía qué
// estaba mal. Ahora se lee como todo monto escrito del ERP (`leerMontoPlata`, ADR-0419).
describe("precioValido lee el precio como el resto del ERP (/chaos ENT-07)", () => {
  it("con separador de miles, a la gringa o a la peruana", () => {
    expect(precioValido("1,299.50")).toBe(1299.5);
    expect(precioValido("1.299,50")).toBe(1299.5);
  });
  it("con coma decimal, con el separador al final y con el «S/» adelante", () => {
    expect(precioValido("69,90")).toBe(69.9);
    expect(precioValido("69.")).toBe(69);
    expect(precioValido("S/ 59")).toBe(59);
  });
  it("lo que no se entiende, lo que no es positivo y lo de más, no", () => {
    for (const t of ["-0.01", "12.500", "0.001", "abc", "1.2.3", "0", "100000"]) expect(precioValido(t), t).toBeNull();
  });
  it("cada precio que no vale dice por qué", () => {
    expect(motivoDelPrecio("")).toBe("Escribe el precio.");
    expect(motivoDelPrecio("12.500")).toMatch(/No se entiende el monto/);
    expect(motivoDelPrecio("-0.01")).toBe("El precio tiene que ser mayor que cero.");
    expect(motivoDelPrecio("0")).toBe("El precio tiene que ser mayor que cero.");
    expect(motivoDelPrecio("100000")).toBe("El precio va hasta S/ 99,999.99.");
    expect(motivoDelPrecio("1,299.50")).toBeNull();
  });
});

describe("la caja del precio no deforma lo que se escribe (/chaos ENT-07)", () => {
  it("guarda lo tecleado tal cual y lo lee con leerMontoPlata", () => {
    const campos = readFileSync(new URL("../components/consignacion/CamposPrenda.tsx", import.meta.url), "utf8");
    expect(campos).not.toContain("precioEscribible");
    expect(campos).toContain("leer={leerMontoPlata}");
  });
});
