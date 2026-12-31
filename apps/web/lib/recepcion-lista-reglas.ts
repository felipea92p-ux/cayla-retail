import { diaLima } from "./fechas-lima";
import type { LineaParaContar } from "./recepcion-conteo-reglas";
import {
  buenasDe,
  contadorDeParada,
  gruposDelFiltro,
  hayFiltro,
  nombreDeParada,
  paradaContada,
  porLlevarAlStock,
  type CategoriaDelEnvio,
  type CifrasDelResumen,
  type EstadoDelResumen,
  type FiltroDelConteo,
  type OpcionDelFiltro,
  type ParadaDelConteo,
  type YaEnStock,
} from "./recepcion-modelos-reglas";

// La lista del envío (ADR-0781): lo que falta va arriba y suelto; lo que ya entró se junta por categoría, así la lista mide lo mismo con 14 modelos que con 200.
// Lo que se contó a cero no es ni lo uno ni lo otro: «No llegaron». Aquí se decide qué fila va dónde y qué dice; cómo se ve, en `mesa/ListaDeLaMesa.tsx`.

/** Una fila de lo que falta: un modelo, lo contado sin decir qué es, o una categoría que vino sin sus modelos (`parada` en `null`). */
export type FilaDeLaLista = {
  clave: string;
  nombre: string;
  categoria: CategoriaDelEnvio;
  parada: ParadaDelConteo | null;
  /** Lo contado que aún no entró; sin contar, lo que se anotó. */
  n: number;
  /** Se contó otra cosa que lo anotado. */
  difiere: boolean;
};

const sumar = (filas: readonly { n: number }[]): number => filas.reduce((a, f) => a + f.n, 0);

function filaDeParada(categoria: CategoriaDelEnvio, p: ParadaDelConteo): FilaDeLaLista {
  const m = p.modelo;
  const contadas = contadorDeParada(p);
  const anotadas = m ? m.esperadas : p.grupo.dijeron;
  const adentro = m?.enStock ?? 0;
  return {
    clave: p.clave,
    nombre: nombreDeParada(p),
    categoria,
    parada: p,
    n: contadas > adentro ? contadas - adentro : contadas === 0 && !(m?.contado ?? false) ? (anotadas ?? 0) : 0,
    difiere: !!m?.contado && anotadas !== null && anotadas !== undefined && contadas !== anotadas,
  };
}

/** ¿Alguien dijo que no llegó ninguna? Solo de lo que se anotó: lo agregado a mano y todavía en cero está por contarse. */
const noLlego = (p: ParadaDelConteo): boolean =>
  p.modelo ? !!p.modelo.anotada && p.modelo.contado === true && p.modelo.contadas === 0 && p.modelo.enStock === 0 : !!p.grupo.contado && p.grupo.contadas === 0 && !!p.grupo.dijeron;
/** Todo lo contado ya está adentro: su fila es la de «En el stock». */
const yaEntro = (p: ParadaDelConteo): boolean => !!p.modelo && p.modelo.contadas > 0 && p.modelo.contadas <= p.modelo.enStock;

export type ListaDelEnvioRepartida = { porTerminar: FilaDeLaLista[]; noLlegaron: FilaDeLaLista[]; /** Las prendas que faltan: lo que dice «Faltan 12». */ faltan: number };

/** Lo que falta y lo que no llegó, en el orden en que vino. Una categoría sin modelos es una fila mientras no se diga cuáles son. */
export function repartirLaLista(categorias: readonly CategoriaDelEnvio[]): ListaDelEnvioRepartida {
  const porTerminar: FilaDeLaLista[] = [];
  const noLlegaron: FilaDeLaLista[] = [];
  for (const c of categorias) {
    if (c.paradas.length === 0) {
      const enStock = c.grupos.reduce((a, g) => a + g.enStock, 0);
      const fila = { clave: c.clave, nombre: c.categoria?.nombre ?? "Sin categoría", categoria: c, parada: null, n: c.dijeron ?? 0, difiere: false };
      if (!c.hayConteo) porTerminar.push(fila);
      else if (c.contadas === 0 && enStock === 0) noLlegaron.push({ ...fila, n: 0 });
      continue;
    }
    for (const p of c.paradas) {
      if (yaEntro(p)) continue;
      (noLlego(p) ? noLlegaron : porTerminar).push(filaDeParada(c, p));
    }
  }
  return { porTerminar, noLlegaron, faltan: sumar(porTerminar) };
}

/** Con qué prenda se abre la mesa: lo que falta contar, lo que ya se puede llevar y, si no, lo primero de «Por terminar». Nunca la que no llegó mientras quede otra. */
export function conQueSeAbre(categorias: readonly CategoriaDelEnvio[]): ParadaDelConteo | null {
  const paradas = categorias.flatMap((c) => c.paradas);
  return paradas.find((p) => !paradaContada(p)) ?? paradas.find(porLlevarAlStock) ?? repartirLaLista(categorias).porTerminar.find((f) => f.parada)?.parada ?? null;
}

/** Bajo el nombre: lo que le falta para entrar al stock o, si todavía no se cuenta, de qué marca es. Una sola cosa, la primera que toca. */
export function loQueLeFalta(f: Pick<FilaDeLaLista, "parada">, { marca, laCuenta = null, porCorregir = false }: { marca: string | null; laCuenta?: string | null; porCorregir?: boolean }): string {
  const m = f.parada?.modelo;
  if (!m) return "Falta decir cuál es";
  if (laCuenta && m.contadas > m.enStock) return `${laCuenta} la cuenta`;
  if (m.contadas <= m.enStock) return marca ?? "Falta contarla";
  if (m.porDefecto) return "Falta su nombre";
  if (!m.productoId) return "Falta crearla";
  // Volvió del stock con «Corregir»: sus tallas están puestas y esperan que alguien las toque o las lleve.
  if (porCorregir) return "Falta corregirla";
  return m.conTallas ? "Falta llevarla" : "Faltan sus tallas";
}

/** Quién contó una prenda que todavía no entra, si no es quien está recibiendo: para no contar dos veces la misma pila. Solo el primer nombre. */
export function quienLaCuenta(lineas: readonly Pick<LineaParaContar, "conteo">[], yo: string | null): string | null {
  const otra = lineas.map((l) => l.conteo?.contadoPor ?? null).find((p) => !!p && p.id !== yo);
  return otra?.nombre?.trim().split(/\s+/)[0] || null;
}

// ---- El orden y los filtros -------------------------------------------------------------------------------------------------------------

export type OrdenDeLaLista = "categoria" | "reciente" | "nombre";
export const ORDENES_DE_LA_LISTA: readonly { clave: OrdenDeLaLista; texto: string }[] = [
  { clave: "categoria", texto: "Juntas por categoría" },
  { clave: "reciente", texto: "Lo último primero" },
  { clave: "nombre", texto: "Por nombre" },
];
/** Con pocas, sueltas y lo último arriba; con más de ocho, juntas por categoría. */
export const ordenDeFabrica = (enElStock: number): OrdenDeLaLista => (enElStock > 8 ? "categoria" : "reciente");
/** Con hasta cinco prendas la lista se ve entera: buscar y filtrar sobran. */
export const conBuscador = (modelos: number): boolean => modelos > 5;

const porNombre = (a: { nombre: string }, b: { nombre: string }): number => a.nombre.localeCompare(b.nombre, "es");
export const filasEnOrden = (filas: readonly FilaDeLaLista[], orden: OrdenDeLaLista): FilaDeLaLista[] => (orden === "nombre" ? [...filas].sort(porNombre) : [...filas]);

const VER_SOLO: readonly { clave: EstadoDelResumen; texto: string; soloConAviso?: true }[] = [
  { clave: "por-contar", texto: "Por contar" },
  { clave: "llevar", texto: "Listas para el stock" },
  { clave: "faltan-tallas", texto: "Faltan sus tallas" },
  { clave: "despues", texto: "Tallas para después" },
  { clave: "diferencia", texto: "Con diferencia", soloConAviso: true },
  { clave: "cuadran", texto: "Cuadran", soloConAviso: true },
];
const TIPOS = [
  { clave: "restock", texto: "Reposición" },
  { clave: "nuevo", texto: "Nuevas" },
] as const;

export type OpcionDeLaLista = { valor: string; texto: string; cantidad?: number; apartado: string };

/** Lo que ofrece el botón de filtros. Un estado sin ninguna prenda no se ofrece (salvo el puesto, para poder quitarlo). */
export function opcionesDeLaLista(
  cifras: Pick<CifrasDelResumen, "estados" | "tipos">,
  filtro: FiltroDelConteo,
  { sinAviso, proveedores, marcas }: { sinAviso: boolean; proveedores: readonly OpcionDelFiltro[]; marcas: readonly OpcionDelFiltro[] },
): OpcionDeLaLista[] {
  const estados = VER_SOLO.filter((e) => !(e.soloConAviso && sinAviso) && (cifras.estados[e.clave] > 0 || filtro.estado === e.clave));
  const tipos = sinAviso ? [] : TIPOS.filter((t) => cifras.tipos[t.clave].modelos > 0 || filtro.tipo === t.clave);
  return [
    ...estados.map((e) => ({ valor: `estado:${e.clave}`, texto: e.texto, cantidad: cifras.estados[e.clave], apartado: "Ver solo" })),
    ...tipos.map((t) => ({ valor: `tipo:${t.clave}`, texto: t.texto, cantidad: cifras.tipos[t.clave].modelos, apartado: "Ver solo" })),
    ...ORDENES_DE_LA_LISTA.map((o) => ({ valor: `orden:${o.clave}`, texto: o.texto, apartado: "Ordenar" })),
    ...marcas.map((o) => ({ valor: `marca:${o.valor}`, texto: o.etiqueta, apartado: "Marca" })),
    ...proveedores.map((o) => ({ valor: `proveedor:${o.valor}`, texto: o.etiqueta, apartado: "Proveedor" })),
  ];
}

export const marcadasEnLaLista = (f: FiltroDelConteo, orden: OrdenDeLaLista): string[] => [
  ...(f.estado ? [`estado:${f.estado}`] : []),
  ...(f.tipo ? [`tipo:${f.tipo}`] : []),
  `orden:${orden}`,
  ...(f.marcaId ? [`marca:${f.marcaId}`] : []),
  ...(f.proveedorId ? [`proveedor:${f.proveedorId}`] : []),
];

/** Qué queda puesto al tocar una opción: de cada apartado, una; tocar la que ya está la quita. El orden siempre es alguno. */
export function alTocarOpcion(f: FiltroDelConteo, orden: OrdenDeLaLista, valor: string): { filtro: FiltroDelConteo; orden: OrdenDeLaLista } {
  const corte = valor.indexOf(":");
  const que = valor.slice(0, corte);
  const v = valor.slice(corte + 1);
  if (que === "orden") return { filtro: f, orden: v as OrdenDeLaLista };
  if (que === "marca") return { filtro: { ...f, marcaId: f.marcaId === v ? null : v }, orden };
  if (que === "proveedor") return { filtro: { ...f, proveedorId: f.proveedorId === v ? null : v }, orden };
  // Lo que se ve es una cosa o la otra: «Nuevas» y «Con diferencia» a la vez dejaría casi siempre la lista vacía.
  if (que === "tipo") return { filtro: { ...f, estado: null, tipo: f.tipo === v ? null : (v as FiltroDelConteo["tipo"]) }, orden };
  return { filtro: { ...f, tipo: null, estado: f.estado === v ? null : (v as EstadoDelResumen) }, orden };
}

// ---- En el stock --------------------------------------------------------------------------------------------------------------------------

const llano = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("es");

/** Lo que entró de una prenda y de cuándo es: con eso se ordena «lo último primero». */
export type FilaEnElStock = YaEnStock & { entro: string | null };
/** Una categoría de lo que ya entró. `clave`: la de su categoría en el envío, para agregarle otra prenda; `null` si ya no está en él. */
export type GrupoEnElStock<T> = { nombre: string; clave: string | null; filas: T[]; unidades: number };

/** Lo que ya entró y pasa el filtro. «Por contar», «Con diferencia» o «Nuevas» son de lo que se está contando: con uno puesto, lo de adentro no se muestra. */
export function enElStockQueSeVe<T extends FilaEnElStock>(ya: readonly T[], f: FiltroDelConteo, orden: OrdenDeLaLista, categorias: readonly CategoriaDelEnvio[]): T[] {
  if (f.estado || f.tipo) return [];
  const texto = llano(f.texto);
  // El recibido dice su marca por el nombre: se compara con las marcas de los grupos que el filtro deja.
  const grupos = f.marcaId || f.proveedorId ? gruposDelFiltro(categorias.flatMap((c) => c.grupos), f) : null;
  const marcas = grupos ? new Set(grupos.map((g) => llano(g.principal.marca?.nombre ?? ""))) : null;
  const quedan = ya.filter((y) => (!texto || llano(`${y.prenda} ${y.categoria ?? ""} ${y.marca ?? ""}`).includes(texto)) && (!marcas || marcas.has(llano(y.marca ?? ""))));
  if (orden === "nombre") return quedan.sort((a, b) => a.prenda.localeCompare(b.prenda, "es"));
  return quedan.sort((a, b) => (b.entro ?? "").localeCompare(a.entro ?? "") || a.prenda.localeCompare(b.prenda, "es"));
}

/** Juntas por categoría, en el orden del envío; lo que ya no tiene la suya va al final. */
export function porCategoria<T extends FilaEnElStock>(filas: readonly T[], categorias: readonly Pick<CategoriaDelEnvio, "clave" | "categoria">[]): GrupoEnElStock<T>[] {
  const lugar = new Map<string, { clave: string; i: number }>();
  categorias.forEach((c, i) => c.categoria && !lugar.has(llano(c.categoria.nombre)) && lugar.set(llano(c.categoria.nombre), { clave: c.clave, i }));
  const grupos = new Map<string, GrupoEnElStock<T>>();
  for (const y of filas) {
    const nombre = y.categoria ?? "Sin categoría";
    const g = grupos.get(llano(nombre)) ?? { nombre, clave: lugar.get(llano(nombre))?.clave ?? null, filas: [], unidades: 0 };
    g.filas.push(y);
    g.unidades += buenasDe(y);
    grupos.set(llano(nombre), g);
  }
  return [...grupos.entries()].sort((a, b) => (lugar.get(a[0])?.i ?? 1e6) - (lugar.get(b[0])?.i ?? 1e6)).map(([, g]) => g);
}

/** La llave de lo que ya entró de una prenda: su categoría y su nombre, como la junta `yaEnStockDelEnvio`. */
export const claveEnElStock = (y: Pick<YaEnStock, "prenda" | "categoria">): string => `${llano(y.categoria ?? "")}|${llano(y.prenda)}`;

/** La categoría de lo que se está mirando: se abre sola al empezar a mirarlo, y después se puede cerrar como cualquier otra. */
export const categoriaDeLoQueSeMira = <T extends FilaEnElStock>(grupos: readonly GrupoEnElStock<T>[], viendo: string | null): string | null =>
  viendo ? (grupos.find((g) => g.filas.some((y) => claveEnElStock(y) === viendo))?.nombre ?? null) : null;

/** Cuántas filas se dibujan de una vez en cada parte. Si solo quedan una o dos más, salen todas: el botón ocuparía lo mismo que ellas. */
export const TOPE_DE_FILAS = 20;
export const cuantasFilas = (total: number, abierto: boolean): number => (abierto || total <= TOPE_DE_FILAS + 2 ? total : TOPE_DE_FILAS);

/** Buscando o filtrando, lo que se ve es un resultado: suelto, sin categorías que abrir. */
export const vaSuelta = (f: FiltroDelConteo, orden: OrdenDeLaLista): boolean => hayFiltro(f) || orden !== "categoria";

/** «Hoy», o «El 23 de diciembre». */
export function cuandoEntro(iso: string, hoy: string): string {
  if (diaLima(iso) === hoy) return "Hoy";
  return `El ${new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "long", timeZone: "America/Lima" })}`;
}
