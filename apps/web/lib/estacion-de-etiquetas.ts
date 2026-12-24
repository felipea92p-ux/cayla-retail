/**
 * La estación de etiquetas del almacén (2026-12-21, migración `20261221215000_cola_de_etiquetas.sql`): la computadora que imprime en la
 * Brother sin cuadro saca sola las tandas que el celular pidió con «Imprimir en el almacén» (`lib/etiquetas-en-el-almacen.ts`).
 *
 * Solo trabaja donde se imprime sin cuadro, como la estación de la caja (`lib/estacion-de-impresion.ts`): la ventana marcada como de
 * etiquetas (Windows con `--kiosk-printing`, abierta una vez con `?ventana=etiquetas`, ADR-0670) o la computadora cuyo ayudante ve la
 * Brother: la Mac (ADR-0304) o, desde ADR-0750 (2026-12-21), Windows, sin marcar la ventana. En cualquier otro equipo el cuadro de
 * impresión se abriría solo cada vez. Nace encendida; lo que alguien apagó a mano sigue apagado. La regla es pura; la estación solo la
 * obedece.
 */
import { preferenciaLocal } from "./preferencia-local";
import { armarRotulos, MAX_COPIAS, rotuloDeMarca, type MarcaRotulo, type ModeloRotulo, type Rotulo } from "./rotulos-reglas";
import type { Ventana } from "./ventana-de-impresion";

const VALORES = ["si", "no"] as const;

/** ¿Este equipo imprime las etiquetas que se piden desde el piso? Es del equipo y nace encendida: solo trabaja donde imprime sin cuadro. */
export const estacionDeEtiquetas = preferenciaLocal<(typeof VALORES)[number]>("cayla-estacion-de-etiquetas", VALORES, "si");

/** Cada cuánto la estación mira la cola. No hay tiempo real para esta tabla: una pregunta chica cada 5 s, solo en la computadora del almacén. */
export const REVISAR_ETIQUETAS_CADA_MS = 5000;

/** La estación imprime sin cuadro: en la ventana de etiquetas (Windows) o en la computadora (Mac o Windows) cuyo ayudante ve la Brother. */
export function estacionDeEtiquetasActiva(ventana: Ventana, estacion: (typeof VALORES)[number], brotherPorAyudante = false): boolean {
  return (ventana === "etiquetas" || brotherPorAyudante) && estacion === "si";
}

/**
 * ¿Esta pestaña puede tomar e imprimir una tanda AHORA? Con el ayudante —el de la Mac o, desde ADR-0750 (2026-12-21), el de Windows—,
 * siempre: la hoja viaja por HTTP local y sale aunque la pestaña esté atrás. Sin él (Windows con `--kiosk-printing`) sale con
 * `window.print()`, y Chrome deja en espera la impresión de una pestaña que no se ve (atrás de otra, o la ventana minimizada) y le congela
 * el JavaScript hasta que alguien la mira: la tanda quedaba «tomada» sin salir, y al volver a verse salía repetida (Tienda TRU,
 * 2026-12-21, con dos pestañas del ERP abiertas). Ahí solo imprime la pestaña que se ve; lo demás espera en la cola, y al volver a verse
 * la pestaña revisa en el acto. Sin candado entre pestañas a propósito: una que Chrome congela a mitad de imprimir lo tendría tomado y
 * frenaría a la que se ve. Por eso el ayudante de Windows existe: la computadora del almacén imprime sin que nadie mire su pestaña.
 */
export function puedeImprimirAhora(porAyudante: boolean, seVe: boolean): boolean {
  return porAyudante || seVe;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lo que la cola guardó (`{"<variante_id>": n}`) como el `?unidades=` que entiende `/api/etiquetas-de-precio/tanda`: «id:n,id:n». La base
 * ya lo validó, pero se vuelve a mirar: una prenda que no es un id o una cantidad que no es un entero de 1 a 999 no viaja.
 */
export function unidadesComoParametro(unidades: unknown): string {
  if (!unidades || typeof unidades !== "object" || Array.isArray(unidades)) return "";
  return Object.entries(unidades as Record<string, unknown>)
    .filter(([id, n]) => UUID.test(id) && Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 999)
    .map(([id, n]) => `${id}:${n}`)
    .join(",");
}

/**
 * Las prendas en consignación de una tanda de la cola (`consignadas`, ADR-0751): `["<id>", …]`. La base ya lo validó, pero se vuelve a mirar:
 * lo que no es un id no viaja, y una repetida sale una sola vez.
 */
export function consignadasDeLaCola(consignadas: unknown): string[] {
  if (!Array.isArray(consignadas)) return [];
  return [...new Set(consignadas.filter((id): id is string => typeof id === "string" && UUID.test(id)))];
}

/** Lo que dice la insignia de la estación, abajo al centro de la pantalla del almacén. */
export function textoDeLaEstacion(pendientes: number, sinCola: boolean): string {
  if (sinCola) return "Etiquetas: sin conexión con la cola";
  if (pendientes > 0) return pendientes === 1 ? "Etiquetas: 1 tanda por imprimir" : `Etiquetas: ${pendientes} tandas por imprimir`;
  return "Imprime las etiquetas del piso";
}

/** Un rótulo pedido desde el celular (`pedir_rotulos`): su clave —la de `armarRotulos` o `rotuloDeMarca`— y cuántas copias. */
export type RotuloPedido = { clave: string; copias: number };

const CLAVE_MARCA = /^marca:([0-9a-f-]{36})$/i;
const CLAVE_PRENDAS = /^[0-9a-f-]{36}(\+[0-9a-f-]{36}){0,3}$/i;

/** Los rótulos de lo que la cola guardó, revisados otra vez: solo claves de prenda o de marca, con 1 a 20 copias. */
export function rotulosDeLaCola(rotulos: unknown): RotuloPedido[] {
  if (!Array.isArray(rotulos)) return [];
  return rotulos.flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const { clave, copias } = r as { clave?: unknown; copias?: unknown };
    const valida = typeof clave === "string" && (CLAVE_MARCA.test(clave) || CLAVE_PRENDAS.test(clave));
    return valida && Number.isInteger(copias) && (copias as number) >= 1 && (copias as number) <= MAX_COPIAS ? [{ clave: clave as string, copias: copias as number }] : [];
  });
}

/** Qué leer de la base para armarlos: las prendas y las marcas que nombran sus claves, sin repetir. */
export function idsDeLosRotulos(pedidos: readonly RotuloPedido[]): { productos: string[]; marcas: string[] } {
  const productos = new Set<string>();
  const marcas = new Set<string>();
  for (const { clave } of pedidos) {
    const marca = CLAVE_MARCA.exec(clave)?.[1];
    if (marca) marcas.add(marca);
    else clave.split("+").forEach((id) => productos.add(id));
  }
  return { productos: [...productos], marcas: [...marcas] };
}

/**
 * Los rótulos que salen, cada uno tantas veces como sus copias, armados con lo que la base dice HOY (nombre, marca, tallas): los mismos
 * que dibuja la pantalla de Rótulos (`armarRotulos`, «todas en uno» si la clave junta varias prendas; `rotuloDeMarca`). Un rótulo cuya
 * prenda o marca ya no está se deja afuera: no se imprime a medias.
 */
export function rotulosParaImprimir(pedidos: readonly RotuloPedido[], modelos: readonly ModeloRotulo[], marcas: readonly MarcaRotulo[]): Rotulo[] {
  const modeloDe = new Map(modelos.map((m) => [m.productoId, m]));
  const marcaDe = new Map(marcas.map((m) => [m.id, m]));
  return pedidos.flatMap(({ clave, copias }) => {
    const idMarca = CLAVE_MARCA.exec(clave)?.[1];
    let rotulo: Rotulo | null = null;
    if (idMarca) {
      const m = marcaDe.get(idMarca);
      rotulo = m ? rotuloDeMarca(m) : null;
    } else {
      const ms = clave.split("+").map((id) => modeloDe.get(id));
      rotulo = ms.every((m): m is ModeloRotulo => !!m) ? (armarRotulos(ms, ms.length > 1)[0] ?? null) : null;
    }
    return rotulo ? Array.from({ length: copias }, () => rotulo) : [];
  });
}
