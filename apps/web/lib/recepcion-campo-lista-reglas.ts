import type { ColorAlta } from "./alta-producto";
import { existentesParecidos } from "./atributo-parecido";
import { filtrarCombo, mismoNombreCombo, normalizarBusqueda } from "./combo-reglas";
import { esCombinado, MAX_ACOMPANANTES } from "./color-combinado";
import { esEstampado, GRUPO_ESTAMPADOS } from "./color-estampado-reglas";
import { enEscala } from "./color-escala";
import { agruparPorFamilia, FAMILIAS_COLOR } from "./colores-familias";
import type { PrendaRecepcion } from "./recepcion-envio-reglas";

// El campo con buscador de Recibir (ADR-0781): qué ofrece cada lista y en qué orden, qué quiere decir lo escrito y qué combinaciones hay que crear. Sin React:
// `components/recepcion-conteo/mesa/` lo dibuja y ContarEnvio lo guarda.
//
// PROMETE: ningún valor se pierde ni se repite entre grupos; una mezcla («Negro con crema») solo se ofrece en la prenda que ya la tiene (ADR-0649).
// NO HACE: no crea colores ni variantes. Lo que se marca se aplica entero al cerrar la lista.

/** Una opción: `motivo` dice por qué no se puede tocar; `ayuda`, qué es, al pasar el mouse. */
export type OpcionDeCampo = { valor: string; texto: string; detalle?: string; ayuda?: string; claves?: readonly string[]; motivo?: string };
export type GrupoDeCampo = { titulo: string; opciones: readonly OpcionDeCampo[] };

/** Cuántos van arriba, en «Los que más llegan»: los que caben de un vistazo antes de «Todos». */
export const CUANTOS_MAS_LLEGAN = 6;

/** Lo que más llega primero; con el mismo uso, por nombre. Sin ningún uso conocido, vacío: no se inventa un «más llegan». */
export function losQueMasLlegan<T extends { nombre: string }>(items: readonly T[], uso: Readonly<Record<string, number>>, clave: (t: T) => string, max = CUANTOS_MAS_LLEGAN): T[] {
  return items
    .filter((i) => (uso[clave(i)] ?? 0) > 0)
    .sort((a, b) => (uso[clave(b)] ?? 0) - (uso[clave(a)] ?? 0) || a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, max);
}

/** Lo que se registró hace poco, contado por prenda (una blusa en cuatro tallas cuenta una vez): con esto se ordenan «Los que más llegan». */
export type UsoReciente = {
  /** categoriaId → color → cuántas prendas. */
  colores: Record<string, Record<string, number>>;
  categorias: Record<string, number>;
  marcas: Record<string, number>;
};
export const SIN_USO: UsoReciente = { colores: {}, categorias: {}, marcas: {} };

export function usoReciente(filas: readonly { productoId: string; colorCodigo: string | null; categoriaId: string | null; marcaId: string | null }[]): UsoReciente {
  const uso: UsoReciente = { colores: {}, categorias: {}, marcas: {} };
  const prendas = new Set<string>();
  const enColor = new Set<string>();
  for (const f of filas) {
    if (!prendas.has(f.productoId)) {
      prendas.add(f.productoId);
      if (f.categoriaId) uso.categorias[f.categoriaId] = (uso.categorias[f.categoriaId] ?? 0) + 1;
      if (f.marcaId) uso.marcas[f.marcaId] = (uso.marcas[f.marcaId] ?? 0) + 1;
    }
    if (!f.colorCodigo || !f.categoriaId || enColor.has(`${f.productoId}|${f.colorCodigo}`)) continue;
    enColor.add(`${f.productoId}|${f.colorCodigo}`);
    const porColor = (uso.colores[f.categoriaId] ??= {});
    porColor[f.colorCodigo] = (porColor[f.colorCodigo] ?? 0) + 1;
  }
  return uso;
}

/** Los colores que más llegan de una categoría; si de ella se sabe poco, los de todas. */
export function usoDeColores(uso: UsoReciente | undefined, categoriaId: string | null | undefined): Record<string, number> {
  const suyo = categoriaId ? uso?.colores[categoriaId] : undefined;
  if (suyo && Object.keys(suyo).length >= CUANTOS_MAS_LLEGAN) return suyo;
  const todos: Record<string, number> = {};
  for (const porColor of Object.values(uso?.colores ?? {})) for (const [c, n] of Object.entries(porColor)) todos[c] = (todos[c] ?? 0) + n;
  return todos;
}

const deColor = (c: ColorAlta): OpcionDeCampo => ({ valor: c.codigo, texto: c.nombre, claves: c.sinonimos });
const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es");

/** Los colores que se ofrecen: las mezclas de esta prenda, los que más llegan y todos los demás. */
export function gruposDeColores(colores: readonly ColorAlta[], uso: Readonly<Record<string, number>>, suyos: ReadonlySet<string>): GrupoDeCampo[] {
  const mezclas = colores.filter((c) => esCombinado(c) && suyos.has(c.codigo)).sort(porNombre);
  const deUnTono = colores.filter((c) => !esCombinado(c));
  const arriba = losQueMasLlegan(deUnTono, uso, (c) => c.codigo);
  const yaArriba = new Set(arriba.map((c) => c.codigo));
  return [
    { titulo: "Combinados", opciones: mezclas.map(deColor) },
    { titulo: "Los que más llegan", opciones: arriba.map(deColor) },
    { titulo: "Todos", opciones: deUnTono.filter((c) => !yaArriba.has(c.codigo)).sort(porNombre).map(deColor) },
  ].filter((g) => g.opciones.length > 0);
}

/** La carta: cada familia en una fila, de claro a oscuro. Los estampados van al final, por su nombre: dos dibujos con el mismo azul se verían iguales. */
export type FamiliaDeLaCarta = { familia: string; texto: string; colores: ColorAlta[]; porNombre: boolean };
export function cartaDeColores(colores: readonly ColorAlta[], suyos: ReadonlySet<string>): FamiliaDeLaCarta[] {
  const mezclas = colores.filter((c) => esCombinado(c) && suyos.has(c.codigo)).sort(porNombre);
  const sueltos = colores.filter((c) => !esCombinado(c));
  const familias = agruparPorFamilia(
    sueltos,
    (c) => (esEstampado(c) ? GRUPO_ESTAMPADOS : c.familiaColor),
    FAMILIAS_COLOR,
  ).map((g) => ({ familia: g.familia, texto: g.familia === "sin-familia" ? "Varios" : g.familia === GRUPO_ESTAMPADOS ? "Estampados" : g.texto, colores: [...g.colores].sort(enEscala), porNombre: g.familia === GRUPO_ESTAMPADOS }));
  return [...(mezclas.length > 0 ? [{ familia: "combinados", texto: "Combinados", colores: mezclas, porNombre: false }] : []), ...familias.filter((f) => !f.porNombre), ...familias.filter((f) => f.porNombre)];
}

/** Las tallas de la categoría primero (las de siempre) y las demás del catálogo después. */
export function gruposDeTallas(deLaCategoria: readonly { id: string; valor: string }[], todas: readonly { id: string; valor: string }[], categoria: string | null): GrupoDeCampo[] {
  const suyas = new Set(deLaCategoria.map((t) => t.id));
  const op = (t: { id: string; valor: string }): OpcionDeCampo => ({ valor: t.id, texto: t.valor });
  return [
    { titulo: categoria ? `Las de ${categoria.toLocaleLowerCase("es")}` : "Las de siempre", opciones: deLaCategoria.map(op) },
    { titulo: "Otras", opciones: todas.filter((t) => !suyas.has(t.id)).map(op) },
  ].filter((g) => g.opciones.length > 0);
}

/** Lo que queda al escribir: sin escribir nada, los grupos tal cual; escribiendo, una sola lista sin títulos con lo que mejor coincide arriba. */
export function filtrarGrupos(grupos: readonly GrupoDeCampo[], q: string): GrupoDeCampo[] {
  if (!normalizarBusqueda(q)) return [...grupos];
  const halladas = filtrarCombo(grupos.flatMap((g) => g.opciones), q, (o) => ({ texto: o.texto, claves: o.claves }));
  return halladas.length > 0 ? [{ titulo: "", opciones: halladas }] : [];
}

/**
 * Lo mismo, donde además se puede crear lo que falta: lo que se escribe casi igual («Raya» por «Rayas», «algodon») sale aparte, preguntando si es una de esas, antes de
 * ofrecer crear otra (ADR-0576).
 */
export function gruposAlEscribir(grupos: readonly GrupoDeCampo[], q: string): GrupoDeCampo[] {
  const halladas = filtrarGrupos(grupos, q);
  if (!normalizarBusqueda(q)) return halladas;
  const ya = new Set(halladas.flatMap((g) => g.opciones.map((o) => o.valor)));
  const todas = grupos.flatMap((g) => g.opciones);
  const casi = new Set(existentesParecidos(q, todas.map((o) => ({ id: o.valor, nombre: o.texto }))).map((c) => c.id));
  const parecidas = todas.filter((o) => casi.has(o.valor) && !ya.has(o.valor));
  return parecidas.length > 0 ? [...halladas, { titulo: "¿Es una de estas?", opciones: parecidas }] : halladas;
}

/** ¿Lo escrito ya es una de las opciones? Entonces no se ofrece crearla. */
export const yaEsta = (grupos: readonly GrupoDeCampo[], q: string): boolean => grupos.some((g) => g.opciones.some((o) => mismoNombreCombo(o.texto, q)));

/**
 * La fila de crear, que no se va de la vista (Felipe 2026-12-30: «también debería poderse crear nueva marca»; antes salía recién al escribir un nombre que no
 * estaba, y al abrir la lista nadie sabía que se podía). Sin escribir, `sinEscribir` («Marca nueva»); con un nombre que no está, «Crear «…»»; con uno que ya
 * está, ninguna: se elige ese.
 */
export function filaDeCrear(grupos: readonly GrupoDeCampo[], q: string, sinEscribir?: string): { texto: string; nombre: string } | null {
  const nombre = q.trim().replace(/\s+/g, " ");
  if (!nombre) return sinEscribir ? { texto: sinEscribir, nombre: "" } : null;
  return yaEsta(grupos, nombre) ? null : { texto: `Crear «${nombre}»`, nombre };
}

/** Entre cuántas se busca. */
export const cuantasHay = (grupos: readonly GrupoDeCampo[]): number => grupos.reduce((a, g) => a + g.opciones.length, 0);

/** Los colores de una mezcla: la base y sus acompañantes. */
export const MAX_EN_LA_MEZCLA = MAX_ACOMPANANTES + 1;

/** Un toque armando la mezcla: suma el color o lo saca. El primero es la base; pasado el máximo, no entra otro. */
export function alternarEnMezcla(mezcla: readonly string[], codigo: string): string[] {
  if (mezcla.includes(codigo)) return mezcla.filter((c) => c !== codigo);
  return mezcla.length >= MAX_EN_LA_MEZCLA ? [...mezcla] : [...mezcla, codigo];
}

/** Lo que toca hacer mientras se arma la mezcla. */
export function pistaDeLaMezcla(cuantos: number): string {
  if (cuantos === 0) return "¿Cuál se ve más en la prenda?";
  if (cuantos === 1) return "¿Cuál lo acompaña?";
  return cuantos >= MAX_EN_LA_MEZCLA ? "Es el máximo" : "Puedes sumar otro";
}

/**
 * «negro con crema» ya es una mezcla: la base primero, de 2 a 4 colores que existan y sin repetir. `null` si algo de lo escrito no es un color, o si el nombre entero
 * ya es el de un color («Blanco y negro», si existiera): ese se elige, no se arma.
 */
export function leerMezcla(q: string, colores: readonly ColorAlta[]): string[] | null {
  const trozos = q
    .toLocaleLowerCase("es")
    .split(/\s+con\s+|\s+y\s+|\s*[,/+]\s*/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (trozos.length < 2 || trozos.length > MAX_EN_LA_MEZCLA) return null;
  const sueltos = colores.filter((c) => !esCombinado(c) && !esEstampado(c));
  if (sueltos.some((c) => mismoNombreCombo(c.nombre, q))) return null;
  const hallados = trozos.map((t) => {
    const exacto = sueltos.find((c) => mismoNombreCombo(c.nombre, t));
    if (exacto) return exacto.codigo;
    const n = normalizarBusqueda(t);
    // A medio escribir («cre»): el nombre más corto que empieza así. Un sinónimo entero también vale («plomo» es Gris).
    const empieza = sueltos.filter((c) => normalizarBusqueda(c.nombre).startsWith(n)).sort((a, b) => a.nombre.length - b.nombre.length || porNombre(a, b))[0];
    return (empieza ?? sueltos.find((c) => (c.sinonimos ?? []).some((s) => mismoNombreCombo(s, t))))?.codigo ?? null;
  });
  const codigos = hallados.filter((c): c is string => c !== null);
  return codigos.length === trozos.length && new Set(codigos).size === codigos.length ? codigos : null;
}

export type CombinacionNueva = { talla_id: string | null; color_codigo: string | null };

/**
 * Lo que hay que crear cuando a una prenda del catálogo le llega una talla o un color que no tenía: los colores nuevos en las tallas que quedan a la vista y las tallas
 * nuevas en los colores que quedan. Un hueco de antes («Rojo no viene en XL») no se llena solo: se crea tocándolo.
 */
export function combinacionesNuevas(prenda: Pick<PrendaRecepcion, "variantes">, quedan: { tallas: readonly string[]; colores: readonly string[] }): CombinacionNueva[] {
  const tiene = (t: string, c: string) => prenda.variantes.some((v) => (v.tallaId ?? "") === t && (v.colorCodigo ?? "") === c);
  const tallasDeAntes = new Set(prenda.variantes.map((v) => v.tallaId ?? ""));
  const coloresDeAntes = new Set(prenda.variantes.map((v) => v.colorCodigo ?? ""));
  return quedan.colores.flatMap((c) =>
    quedan.tallas.filter((t) => (!tallasDeAntes.has(t) || !coloresDeAntes.has(c)) && !tiene(t, c)).map((t) => ({ talla_id: t || null, color_codigo: c || null })),
  );
}

/** Los tonos para un color que falta: seis neutros y diez matices en tres claridades. Son una guía rápida; «Otro tono» abre la paleta entera. */
const NEUTROS = [0.96, 0.82, 0.66, 0.48, 0.3, 0.12];
const MATICES = [2, 22, 42, 70, 130, 175, 208, 232, 275, 335];
export const TONOS: readonly string[] = [...NEUTROS.map((l) => tonoHsl(34, 0.1, l)), ...[0.8, 0.6, 0.38].flatMap((l) => MATICES.map((h) => tonoHsl(h, 0.42, l)))];

function tonoHsl(matiz: number, intensidad: number, claridad: number): string {
  const parte = (n: number) => {
    const k = (n + matiz / 30) % 12;
    const a = intensidad * Math.min(claridad, 1 - claridad);
    return Math.round(255 * (claridad - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${parte(0)}${parte(8)}${parte(4)}`;
}
