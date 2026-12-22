// Relativo, no `@/`: vitest no resuelve el alias y este archivo tiene pruebas.
import { listaDicha } from "./lista-dicha";
import { buscarModelosIngresos, diaLargo, type ModeloIngresado } from "./ingresos-reglas";

// Ingresos por envío (ADR-0752; Felipe 2026-12-22: «todas las prendas asociadas por fecha y por el envío en el que se recibieron juntas»). La base
// reparte las entradas en grupos (`fn_ingresos_por_envio`) y dice cuántas prendas de cada color y talla trae cada uno; el nombre, el precio y el
// costo salen de la lectura por modelo (`fn_ingresos_por_modelo`), que ya decide quién ve el dinero. Aquí se juntan las dos.

export type TipoDeIngreso = "envio" | "sin_envio" | "carga_inicial";

type VarianteDelGrupo = { varianteId: string; productoId: string; unidades: number; deStockInicial: number; primerDia: string; ultimoDia: string };

export type GrupoCrudo = {
  clave: string;
  tipo: TipoDeIngreso;
  despachoId: string | null;
  numero: string | null;
  abierto: boolean;
  proveedores: string[];
  porConfirmar: boolean;
  guias: string[];
  primerDia: string;
  ultimoDia: string;
  unidades: number;
  /** Lo que entró con el envío en cualquier fecha: si es más que `unidades`, las fechas elegidas lo cortan. */
  unidadesDelEnvio: number | null;
  variantes: VarianteDelGrupo[];
};

export type GrupoDeIngreso = Omit<GrupoCrudo, "variantes"> & {
  modelos: ModeloIngresado[];
  /** Con una búsqueda puesta: cuántas prendas coinciden. Sin ella, `null`. */
  encontradas: number | null;
};

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((x) => texto(x) ?? []) : []);
const entero = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const TIPOS: readonly TipoDeIngreso[] = ["envio", "sin_envio", "carga_inicial"];

/** Lo que devuelve `fn_ingresos_por_envio`, validado. `null` si no tiene la forma: la pantalla dice que no se pudo leer, no «no entró nada». */
export function leerIngresosPorEnvio(data: unknown): GrupoCrudo[] | null {
  const o = objeto(data);
  if (!o || !Array.isArray(o.grupos)) return null;
  return o.grupos.flatMap((x) => {
    const g = objeto(x);
    const clave = texto(g?.clave);
    const tipo = TIPOS.find((t) => t === g?.tipo);
    const primerDia = texto(g?.primer_dia);
    if (!g || !clave || !tipo || !primerDia) return [];
    return [
      {
        clave,
        tipo,
        despachoId: texto(g.despacho_id),
        numero: texto(g.numero),
        abierto: g.estado === "abierto",
        proveedores: textos(g.proveedores),
        porConfirmar: g.por_confirmar === true,
        guias: textos(g.guias),
        primerDia,
        ultimoDia: texto(g.ultimo_dia) ?? primerDia,
        unidades: entero(g.unidades),
        unidadesDelEnvio: typeof g.unidades_del_envio === "number" ? g.unidades_del_envio : null,
        variantes: (Array.isArray(g.variantes) ? g.variantes : []).flatMap((y) => {
          const v = objeto(y);
          const varianteId = texto(v?.variante_id);
          const productoId = texto(v?.producto_id);
          if (!v || !varianteId || !productoId) return [];
          return [{ varianteId, productoId, unidades: entero(v.unidades), deStockInicial: entero(v.de_stock_inicial), primerDia: texto(v.primer_dia) ?? primerDia, ultimoDia: texto(v.ultimo_dia) ?? primerDia }];
        }),
      },
    ];
  });
}

/** Cada grupo con sus modelos: el nombre, el precio y el costo de la lectura por modelo, y las cantidades y los días de ESE grupo. Un modelo que la
 *  otra lectura no trae (entró entre una y otra) no se dibuja: aparece al volver a cargar. */
export function armarGrupos(crudos: readonly GrupoCrudo[], modelos: readonly ModeloIngresado[]): GrupoDeIngreso[] {
  const porId = new Map(modelos.map((m) => [m.productoId, m]));
  const deVariante = new Map(modelos.flatMap((m) => m.variantes.map((v) => [v.varianteId, v] as const)));
  return crudos.map(({ variantes, ...g }) => {
    const deModelo = new Map<string, VarianteDelGrupo[]>();
    for (const v of variantes) deModelo.set(v.productoId, [...(deModelo.get(v.productoId) ?? []), v]);
    const suyos = [...deModelo].flatMap(([id, vs]) => {
      const m = porId.get(id);
      if (!m) return [];
      const unidades = vs.reduce((n, v) => n + v.unidades, 0);
      const deStockInicial = vs.reduce((n, v) => n + v.deStockInicial, 0);
      return [
        {
          ...m,
          unidades,
          deStockInicial,
          deRecepcion: unidades - deStockInicial,
          primerDia: vs.reduce((d, v) => (v.primerDia < d ? v.primerDia : d), vs[0].primerDia),
          ultimoDia: vs.reduce((d, v) => (v.ultimoDia > d ? v.ultimoDia : d), vs[0].ultimoDia),
          variantes: vs.flatMap((v) => {
            const base = deVariante.get(v.varianteId);
            return base ? [{ ...base, unidades: v.unidades }] : [];
          }),
        },
      ];
    });
    return { ...g, modelos: suyos, encontradas: null };
  });
}

export function tituloDelGrupo(g: Pick<GrupoDeIngreso, "tipo" | "numero">): string {
  if (g.tipo === "envio") return g.numero ?? "Envío";
  return g.tipo === "carga_inicial" ? "Stock inicial" : "Sin envío";
}

/** «Tejidos Norte y Lady Girl», «Tejidos Norte y otro por confirmar», «Proveedor por confirmar». El stock inicial no llegó de nadie: `null`. */
export function deQuien(g: Pick<GrupoDeIngreso, "tipo" | "proveedores" | "porConfirmar">): string | null {
  if (g.tipo === "carga_inicial") return null;
  if (g.proveedores.length === 0) return "Proveedor por confirmar";
  return listaDicha([...g.proveedores, g.porConfirmar && "otro por confirmar"]);
}

/** «Entró del 16 al 19 de diciembre», solo si se recibió en más de un día: el día ya lo dice el separador. */
export function cuandoEntro(g: Pick<GrupoDeIngreso, "primerDia" | "ultimoDia">, hoy: string): string | null {
  if (g.primerDia === g.ultimoDia) return null;
  const mismoMes = g.primerDia.slice(0, 7) === g.ultimoDia.slice(0, 7);
  return `Entró del ${mismoMes ? Number(g.primerDia.slice(8)) : diaLargo(g.primerDia, hoy)} al ${diaLargo(g.ultimoDia, hoy)}`;
}

const prendas = (n: number) => `${n.toLocaleString("es-PE")} ${n === 1 ? "prenda" : "prendas"}`;

/** Lo que dice la fila a la derecha. Con una búsqueda, cuántas coinciden; si las fechas cortan el envío, cuántas son en total. */
export function cuantasDelGrupo(g: Pick<GrupoDeIngreso, "unidades" | "unidadesDelEnvio" | "encontradas">): { cifra: string; nota: string | null } {
  if (g.encontradas !== null && g.encontradas < g.unidades) return { cifra: `${g.encontradas.toLocaleString("es-PE")} de ${prendas(g.unidades)}`, nota: null };
  const total = g.unidadesDelEnvio ?? g.unidades;
  if (total > g.unidades) return { cifra: `${g.unidades.toLocaleString("es-PE")} de ${prendas(total)}`, nota: "El resto entró en otras fechas" };
  return { cifra: prendas(g.unidades), nota: null };
}

const llano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Busca por el envío (su número, su proveedor, su guía) o por sus modelos. Si coincide el envío, sale entero; si no, solo con los modelos que
 *  coinciden. «49» encuentra ENV-000049 y no ENV-000149. Sin nada escrito, todos. */
export function buscarEnGrupos(grupos: readonly GrupoDeIngreso[], busqueda: string): GrupoDeIngreso[] {
  const palabras = llano(busqueda).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return [...grupos];
  return grupos.flatMap((g) => {
    const numero = g.numero?.match(/0*(\d+)$/)?.[1] ?? null;
    const pajar = llano([tituloDelGrupo(g), deQuien(g), ...g.guias].filter(Boolean).join(" "));
    const esEl = palabras.every((p) => (/^\d+$/.test(p) && numero !== null ? p.replace(/^0+(?=\d)/, "") === numero || g.guias.some((x) => x.includes(p)) : pajar.includes(p)));
    if (esEl) return [{ ...g, encontradas: g.unidades }];
    const modelos = buscarModelosIngresos(g.modelos, busqueda);
    return modelos.length > 0 ? [{ ...g, modelos, encontradas: modelos.reduce((n, m) => n + m.unidades, 0) }] : [];
  });
}

/** Por día, el más nuevo arriba (así los manda la base). Un envío que se recibió en varios días va en el primero. */
export function diasDeIngreso(grupos: readonly GrupoDeIngreso[]): { dia: string; unidades: number; grupos: GrupoDeIngreso[] }[] {
  const dias: { dia: string; unidades: number; grupos: GrupoDeIngreso[] }[] = [];
  for (const g of grupos) {
    let d = dias.find((x) => x.dia === g.primerDia);
    if (!d) dias.push((d = { dia: g.primerDia, unidades: 0, grupos: [] }));
    d.unidades += g.encontradas ?? g.unidades;
    d.grupos.push(g);
  }
  return dias;
}

/** Al buscar, con pocos resultados se abren solos: la respuesta está a la vista. Con muchos, se ve primero en qué envíos está. */
export const ABRE_SOLO_HASTA = 3;
