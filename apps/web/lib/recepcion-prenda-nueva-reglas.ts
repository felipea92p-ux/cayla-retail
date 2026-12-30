import type { EtiquetaAlta } from "./alta-producto-datos";
import type { CampoDeGuia } from "./guia-campos";
import { tiposDeCategoria } from "./nombre-de-prenda";
import { SIN_MARCA } from "./recepcion-cual-es-reglas";
import { borradorDePrenda, camposDePrenda, nombreDeLaHoja, nombreInicialDeLaHoja, type BorradorPrenda, type CategoriaParaRecibir, type ContextoPrenda } from "./recepcion-envio-reglas";
import { compararTallas } from "./tallas";

// «Prenda nueva» al recibir (ADR-0781): todo en una página, sin pasos. Lo que se escribe vive aquí hasta crearla, y sigue ahí si se toca otra fila y se vuelve.
// La base decide igual que siempre (`preparar_prenda_al_recibir`): esto solo dice qué se pide, en qué orden y qué pasa al cambiar de categoría.

export type LaNueva = {
  /** Uno por prenda: un doble clic o un reintento no crea dos. */
  token: string;
  categoriaId: string;
  /** Vacío: no se eligió. `SIN_MARCA`: se eligió que no tiene. */
  marcaId: string;
  /** Solo se pregunta si la guía trae dos o más y la marca no dice cuál. */
  proveedorId: string;
  tipo: string;
  propio: string;
  prenda: BorradorPrenda;
  costo: string;
  sinFoto: boolean;
  masDatos: boolean;
  /** Las etiquetas creadas desde esta página. */
  etiquetas: readonly EtiquetaAlta[];
};

const SIN_NADA: ContextoPrenda = { modo: "nueva", tallas: [], exigeTejidoPatron: false, tejidos: [], patrones: [] };

const nombreEn = (escrito: string, c: CategoriaParaRecibir | null): { tipo: string; propio: string } => {
  const tipos = tiposDeCategoria(c ? { familia: c.familia, prefijo: c.prefijo } : null);
  const n = nombreInicialDeLaHoja(escrito, tipos);
  // Una sola palabra («Lucía») es el nombre: el tipo lo pone la categoría.
  return n.tipo === "" && tipos.length > 0 && n.propio !== "" && !/\s/.test(n.propio.trim()) ? { tipo: tipos[0], propio: n.propio } : n;
};

export function empezarNueva(o: { token: string; categoria: CategoriaParaRecibir | null; marcaId: string; escrito?: string | null; nota?: string | null }): LaNueva {
  const { tipo, propio } = nombreEn(o.escrito ?? "", o.categoria);
  const b = borradorDePrenda(SIN_NADA);
  return {
    token: o.token,
    categoriaId: o.categoria?.id ?? "",
    marcaId: o.marcaId,
    proveedorId: "",
    tipo,
    propio,
    prenda: { ...b, nombre: nombreDeLaHoja(tipo, propio), descripcion: o.nota?.trim() ?? "" },
    costo: "",
    sinFoto: false,
    masDatos: false,
    etiquetas: [],
  };
}

export const conNombre = (n: LaNueva, tipo: string, propio: string): LaNueva => ({ ...n, tipo, propio, prenda: { ...n.prenda, nombre: nombreDeLaHoja(tipo, propio) } });

/** Otra categoría: el nombre empieza con el tipo de la nueva, y se sueltan la talla, la tela y el patrón que ella no usa. Lo demás queda. */
export function conCategoria(n: LaNueva, c: CategoriaParaRecibir): LaNueva {
  if (n.categoriaId === c.id) return n;
  const nombre = nombreEn(n.tipo ? n.propio : n.prenda.nombre || n.propio, c);
  const usa = (lista: readonly { id: string }[], id: string) => lista.some((x) => x.id === id);
  return {
    ...conNombre(n, nombre.tipo, nombre.propio),
    categoriaId: c.id,
    prenda: {
      ...n.prenda,
      nombre: nombreDeLaHoja(nombre.tipo, nombre.propio),
      tallaIds: n.prenda.tallaIds.filter((id) => usa(c.tallas, id)),
      tejidoId: usa(c.tejidos, n.prenda.tejidoId) ? n.prenda.tejidoId : "",
      patronId: usa(c.patrones, n.prenda.patronId) ? n.prenda.patronId : "",
    },
  };
}

/** «Es nueva» otra vez, con una a medio llenar: sigue la misma, con lo que se eligió o se escribió ahora al buscar. */
export function retomarNueva(n: LaNueva, o: { categoria: CategoriaParaRecibir | null; escrito: string }): LaNueva {
  const con = o.categoria ? conCategoria(n, o.categoria) : n;
  if (!o.escrito.trim()) return con;
  const { tipo, propio } = nombreEn(o.escrito, o.categoria);
  return conNombre(con, tipo, propio);
}

/** Lo que la hoja sabe de la categoría elegida; sin categoría, nada que ofrecer. */
export const contextoDe = (c: CategoriaParaRecibir | null): ContextoPrenda =>
  c ? { modo: "nueva", tallas: c.tallas, exigeTejidoPatron: c.exigeTejidoPatron, tejidos: c.tejidos, patrones: c.patrones } : SIN_NADA;

/** ¿Hay algo escrito que se perdería? La categoría y la marca vienen puestas de la fila: no cuentan. */
export const tieneAlgo = (n: LaNueva): boolean =>
  n.propio.trim() !== "" || n.costo.trim() !== "" || n.prenda.precio.trim() !== "" || n.prenda.tallaIds.length > 0 || n.prenda.colorCodigos.length > 0 || n.prenda.tejidoId !== "" || n.prenda.patronId !== "";

/** La marca, como va a la base. */
export const marcaDe = (n: LaNueva): string | null => (n.marcaId === "" || n.marcaId === SIN_MARCA ? null : n.marcaId);

/**
 * Lo que se pide, en el orden de la página: la foto, qué es (con su tejido y su patrón, opcionales), cuánto cuesta y en qué llegó. La foto, el costo y los colores se piden pero no frenan (sin foto se crea; el
 * costo se pide otra vez al llevarla al stock; sin color va «Sin color»).
 */
export function camposDeLaNueva(
  n: LaNueva,
  ctx: ContextoPrenda,
  o: { foto: "falta" | "hecha" | "llegando" | "no-se-pide"; preguntaProveedor: boolean; costo: { problema: string | null } | null },
): CampoDeGuia[] {
  const deSiempre = new Map(camposDePrenda(n.prenda, ctx, { precio: true }, o.costo ? { escrito: n.costo.trim() !== "", problema: o.costo.problema } : undefined).map((c) => [c.id, c]));
  const sePide = (id: string, pendiente: string): CampoDeGuia[] => {
    const c = deSiempre.get(id);
    return c ? [c.requerido ? c : { ...c, sugerido: true, pendiente: c.pendiente || pendiente }] : [];
  };
  return [
    // La foto que está llegando (del celular, o abriéndose) sí frena: creada la prenda en ese rato, la foto llegaba después y se soltaba
    // sin subir (auditoría 2026-12-30). Es un momento: la miniatura ya dice «Cargando foto…».
    ...(o.foto === "no-se-pide"
      ? []
      : o.foto === "llegando"
        ? [{ id: "prenda-foto", nombre: "Foto", requerido: true, hecho: false, pendiente: "La foto todavía está llegando. Espera un momento." }]
        : [{ id: "prenda-foto", nombre: "Foto", requerido: false, sugerido: true, hecho: o.foto === "hecha" || n.sinFoto, pendiente: "Toma la foto de la prenda." }]),
    { id: "prenda-categoria", nombre: "Categoría", requerido: true, hecho: n.categoriaId !== "", pendiente: "Elige la categoría." },
    { id: "prenda-marca", nombre: "Marca", requerido: true, hecho: n.marcaId !== "", pendiente: "Elige la marca, o «Sin marca»." },
    ...(o.preguntaProveedor ? [{ id: "prenda-proveedor", nombre: "De qué proveedor", requerido: true, hecho: n.proveedorId !== "", pendiente: "Elige de qué proveedor es." }] : []),
    ...sePide("prenda-nombre", ""),
    ...(["prenda-tejido", "prenda-patron"] as const).flatMap((id) => deSiempre.get(id) ?? []),
    ...sePide("prenda-costo", "Escribe el costo."),
    ...sePide("prenda-precio", ""),
    ...sePide("prenda-colores", "Elige los colores que llegaron."),
    ...sePide("prenda-tallas", ""),
    ...(["prenda-descripcion"] as const).flatMap((id) => deSiempre.get(id) ?? []),
  ];
}

/** Las tallas elegidas, en el orden de la curva. */
export const tallasEnOrden = <T extends { id: string; valor: string }>(tallas: readonly T[], ids: readonly string[]): T[] => tallas.filter((t) => ids.includes(t.id)).sort((a, b) => compararTallas(a.valor, b.valor));
