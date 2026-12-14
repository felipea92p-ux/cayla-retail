import { describe, expect, it } from "vitest";
import { cantidadesQueFaltan, type FasePagina, type InsumoPagina, type OrdenPagina } from "./orden-pagina-reglas";
import { lineasDeModeloExistente } from "./orden-tabla-reglas";
import { termineDeUnToque, textoTermineDeUnToque } from "./termine-de-un-toque-reglas";

// Tres tallas en dos colores, 8 por talla y color (como OP-000002 de las pruebas de la página).
const VARIANTES = ["n28", "n30", "n32", "c28", "c30", "c32"];

function fase(p: Partial<FasePagina> & { clave: FasePagina["clave"]; secuencia: number }, porVariante: Partial<{ plan: number; entrada: number; hechas: number; segundas: number; perdidas: number }> = {}): FasePagina {
  return {
    id: `f-${p.clave}`,
    nombre: p.clave,
    posicion: null,
    quien: "taller",
    proveedorId: null,
    proveedorNombre: null,
    tarifaPrenda: null,
    fijoOrden: 0,
    cantidadMinima: null,
    fechaPrometida: null,
    nota: null,
    entrada: 0,
    hechas: 0,
    afuera: 0,
    salieron: 0,
    segundas: 0,
    faltantes: 0,
    estado: "pendiente",
    actual: false,
    empezada: false,
    desde: null,
    diasEnFase: null,
    devengado: null,
    cobrado: null,
    hito: false,
    marcada: false,
    porVariante: VARIANTES.map((id) => ({
      varianteId: id,
      plan: porVariante.plan ?? 8,
      entrada: porVariante.entrada ?? 8,
      hechas: porVariante.hechas ?? 0,
      salieron: 0,
      volvieronBuenas: 0,
      segundas: 0,
      faltantes: 0,
      afuera: 0,
      fallasSegundas: porVariante.segundas ?? 0,
      fallasPerdidas: porVariante.perdidas ?? 0,
    })),
    ...p,
  };
}

const lineas = VARIANTES.map((id) => ({ varianteId: id })) as unknown as OrdenPagina["lineas"];

function tela(p: Partial<InsumoPagina> = {}): InsumoPagina {
  return {
    id: "pi-1",
    insumoId: "i-1",
    nombre: "Gabardina",
    tipo: "tela",
    unidad: "metro",
    colorCodigo: null,
    colorNombre: null,
    consumoPorPrenda: 1.5,
    esComplemento: false,
    cantidadPlan: 72,
    usado: 72,
    saldo: 20,
    comprometidoOtras: 0,
    enCamino: 0,
    atrasado: 0,
    ...p,
  } as InsumoPagina;
}

const ploteo = fase({ clave: "ploteo" as FasePagina["clave"], secuencia: 5, hito: true }, { plan: 0, entrada: 0 });
const corte = (h: Parameters<typeof fase>[1] = {}) => fase({ clave: "corte", secuencia: 10, estado: "en_curso", empezada: true }, { entrada: 11, ...h });
const costura = (h: Parameters<typeof fase>[1] = {}) => fase({ clave: "costura", secuencia: 30, estado: "en_curso", actual: true }, h);
const datos = (fases: FasePagina[], insumos: InsumoPagina[] = [tela()]) => ({ fases, lineas, insumos });

describe("termineDeUnToque: lo que el botón anota sin abrir la hoja", () => {
  it("anota exactamente lo que la hoja traería sin tocar nada: cada talla y color con lo que le falta", () => {
    const c = costura({ hechas: 3 });
    const d = datos([corte({ hechas: 8 }), c]);
    const toque = termineDeUnToque(c, d);
    const hoja = lineasDeModeloExistente(lineas, Object.fromEntries(Object.entries(cantidadesQueFaltan(c, d.fases)).map(([id, n]) => [id, String(n)])));
    expect(toque).toEqual({ lineas: hoja, total: 30 });
    expect(toque?.lineas.every((l) => l.cantidad === 5)).toBe(true);
  });

  it("las segundas y las perdidas ya anotadas no se vuelven a terminar", () => {
    const c = costura({ hechas: 6, segundas: 1, perdidas: 1 });
    expect(termineDeUnToque(c, datos([corte({ hechas: 8 }), c]))).toBeNull();
    const conUna = costura({ hechas: 5, segundas: 1, perdidas: 1 });
    expect(termineDeUnToque(conUna, datos([corte({ hechas: 8 }), conUna]))?.total).toBe(6);
  });

  it("sin nada que terminar no hay toque (el botón no se ofrece como «Terminé las 0»)", () => {
    const c = costura({ entrada: 0 });
    expect(termineDeUnToque(c, datos([corte({ hechas: 8 }), c]))).toBeNull();
  });

  it("en el corte, cuenta contra el plan y no contra el tope de 3 de más por talla y color", () => {
    const c = corte({ hechas: 6 });
    expect(termineDeUnToque(c, datos([c, costura({ entrada: 6 })]))?.total).toBe(12);
  });

  it("el corte con una tela por anotar abre la hoja: la hoja pregunta cuánto quedó en el estante", () => {
    const c = corte();
    expect(termineDeUnToque(c, datos([c, costura({ entrada: 0 })], [tela({ usado: 0 })]))).toBeNull();
    expect(termineDeUnToque(c, datos([c, costura({ entrada: 0 })], [tela({ usado: 40 })]))).toBeNull();
    // Con la tela ya anotada completa, no hay nada que preguntar: un toque.
    expect(termineDeUnToque(c, datos([c, costura({ entrada: 0 })], [tela({ usado: 72 })]))?.total).toBe(48);
  });

  it("el corte de una orden que no declaró tela abre la hoja: la hoja avisa que no se descuenta nada", () => {
    const c = corte();
    expect(termineDeUnToque(c, datos([c, costura({ entrada: 0 })], []))).toBeNull();
    // Solo un complemento (forro) tampoco es «la tela del modelo».
    expect(termineDeUnToque(c, datos([c, costura({ entrada: 0 })], [tela({ esComplemento: true })]))).toBeNull();
  });

  it("después del corte la tela no importa: Costura es un toque aunque la tela siga sin anotar", () => {
    const c = costura();
    expect(termineDeUnToque(c, datos([corte({ hechas: 8 }), c], [tela({ usado: 0 })]))?.total).toBe(48);
  });

  it("una fase que se marca (Ploteo) antes del corte no le quita al corte ser la primera", () => {
    const c = corte();
    expect(termineDeUnToque(c, datos([ploteo, c, costura({ entrada: 0 })], [tela({ usado: 0 })]))).toBeNull();
    expect(termineDeUnToque(c, datos([ploteo, c, costura({ entrada: 0 })]))?.total).toBe(48);
  });

  it("no lleva fallas: lo que salió mal se anota por la hoja («Por talla»)", () => {
    const c = costura();
    const toque = termineDeUnToque(c, datos([corte({ hechas: 8 }), c]));
    expect(toque && Object.keys(toque)).toEqual(["lineas", "total"]);
  });
});

describe("textoTermineDeUnToque", () => {
  it("dice cuántas, y con una sola, «la última»", () => {
    expect(textoTermineDeUnToque(48)).toBe("Terminé las 48");
    expect(textoTermineDeUnToque(2)).toBe("Terminé las 2");
    expect(textoTermineDeUnToque(1)).toBe("Terminé la última");
  });
});
