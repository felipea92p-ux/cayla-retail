// Las prendas con falla que esperan en la cuarentena del Taller (ADR-0734, parte 3d). Lógica pura: se prueba sola, sin base.
//
// EL PROBLEMA. Una tienda devuelve al Taller una prenda que salió con falla. El Taller la recibe en su cuarentena y ahí espera:
// no viaja a ninguna tienda hasta que alguien de Producción diga, prenda por prenda, «Se arregló» (vuelve al almacén del Taller) o
// «Dar de baja» (sale como pérdida). Esta es la lista que lo pide.
//
// CONTRATO. Promete: `leerFallas` convierte la respuesta de `retail.fn_fallas_del_taller()` en filas con nombre, sin caerse por
// una fila rara (la que no trae id ni prenda se descarta) y en el orden de la base (la más antigua primero; las de una misma
// caja, por su número). `delTaller` deja las del Taller de la pantalla. `filasDeFallas` junta en una fila las que se verían
// idénticas («2 iguales»). Asume: que la base ya filtró por permisos (Producción y operar el Taller) y que quien ve la lista ve
// los costos de la orden (la misma regla). No hace: decidir quién puede resolver ni calcular cuánto se pierde: lo dice la base
// (`costo`, lo que la prenda le cuesta al Taller) y lo anota `retail.resolver_falla_del_taller`, una prenda por vez.
// La baja anota a dónde va la prenda, con los cuatro destinos de las segundas (decisión 43, ADR-0732): `problemasDelDesenlace`,
// `camposDeResolver`, `cajaDeNota` y `envioDeResolver` dicen lo mismo que los candados de la base, en palabras de una prenda.

import { leerTipoDano, partesDeLoQueTiene, type TipoDano } from "./danadas-reglas";
import { etiquetaNota, pideNota, pieNota, type DestinoSegunda } from "./destino-segundas-reglas";
import type { CampoDeGuia } from "./guia-campos";
import { prendaDicha } from "./lista-dicha";
import { soles } from "./orden-ficha-reglas";
import { fotoDeVariante, type FotoCruda } from "./producto-fotos-reglas";

/** Una prenda con falla, tal como la dibuja la pantalla. Los nombres de categoría son los de `categoriaDe` (ADR-0333). */
export type FallaDelTaller = {
  id: string;
  tallerId: string;
  taller: string;
  varianteId: string;
  referencia: string;
  color: string | null;
  colorCodigo: string | null;
  colorHex: string | null;
  talla: string | null;
  categoria: string | null;
  categoriaPrefijo: string | null;
  categoriaFamilia: string | null;
  /** La foto de su color, o la general del modelo; nunca la de otro color (`fotoDeVariante`). */
  foto: string | null;
  /** Lo que anotó la tienda al reportarla: su tipo y su nota, «Descosido (costura abierta en la manga)» (`loQueTiene`). */
  queTiene: string | null;
  /** De qué tienda volvió. */
  tienda: string | null;
  /** El número de la caja en que volvió. */
  numero: number | null;
  llegoEn: string;
  /**
   * Lo que la prenda le cuesta hoy al Taller: lo que pierde si la da de baja (ADR-0734, decisión 39). `null` si la base no lo trae o
   * no es más de cero (una prenda sin costo no promete una pérdida de S/ 0.00).
   */
  costo: number | null;
};

/** El desenlace de una prenda: los dos que acepta la base. */
export type Desenlace = "se_arreglo" | "de_baja";

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const entero = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : Number.NaN;
  return Number.isInteger(n) ? n : null;
};
/** Un monto que la base manda como número (o como texto, si viene de un `numeric` grande): más de cero, o `null`. */
const montoPositivo = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : Number.NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

function fotosCrudas(v: unknown): FotoCruda[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((f): FotoCruda[] => {
    if (!f || typeof f !== "object") return [];
    const o = f as Record<string, unknown>;
    const url = texto(o.url);
    if (!url) return [];
    return [{ url, orden: entero(o.orden) ?? 0, es_principal: o.es_principal === true, color_codigo: texto(o.color_codigo) }];
  });
}

/** La respuesta cruda de `fn_fallas_del_taller()` (un arreglo JSON) en filas con nombre. Lo que no es una lista da una lista vacía. */
export function leerFallas(json: unknown): FallaDelTaller[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((x): FallaDelTaller[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const id = texto(o.id);
    const tallerId = texto(o.taller_id);
    const varianteId = texto(o.variante_id);
    const referencia = texto(o.referencia);
    if (!id || !tallerId || !varianteId || !referencia) return [];
    const colorCodigo = texto(o.color_codigo);
    return [
      {
        id,
        tallerId,
        taller: texto(o.taller) ?? "Taller",
        varianteId,
        referencia,
        color: texto(o.color),
        colorCodigo,
        colorHex: texto(o.color_hex),
        talla: texto(o.talla),
        categoria: texto(o.categoria),
        categoriaPrefijo: texto(o.prefijo),
        categoriaFamilia: texto(o.familia),
        foto: fotoDeVariante(fotosCrudas(o.fotos), colorCodigo),
        queTiene: loQueTiene(leerTipoDano(o.tipo_dano), texto(o.que_tiene)),
        tienda: texto(o.tienda),
        numero: entero(o.numero),
        llegoEn: texto(o.llego_en) ?? "",
        costo: montoPositivo(o.costo),
      },
    ];
  });
}

/** Las del Taller de la pantalla: un líder puede leer varios Talleres, la pantalla de órdenes es de uno. */
export function delTaller(filas: readonly FallaDelTaller[], tallerId: string): FallaDelTaller[] {
  return filas.filter((f) => f.tallerId === tallerId);
}

/**
 * Lo que anotó la tienda, en una línea: «Descosido (costura abierta en la manga)». El tipo va primero porque es el dato que dirá dónde
 * falla el Taller; la nota lo explica entre paréntesis (ADR-0716, fila 5), en minúscula si empieza con una palabra común (una sigla,
 * «UV», queda igual). La regla de qué se dice es la de Dañadas (`partesDeLoQueTiene`): sin nota, solo el tipo; con «Otro», la nota.
 */
export function loQueTiene(tipo: TipoDano | null, nota: string | null): string | null {
  const p = partesDeLoQueTiene(tipo, nota);
  if (p.tipo && p.nota) return `${p.tipo} (${/^\p{Lu}\p{Ll}/u.test(p.nota) ? p.nota.charAt(0).toLocaleLowerCase("es") + p.nota.slice(1) : p.nota})`;
  return p.tipo ?? p.nota;
}

/** «Blusa Emma, negro, talla M». */
export function nombreDeLaFalla(f: Pick<FallaDelTaller, "referencia" | "color" | "talla">): string {
  return prendaDicha({ nombre: f.referencia, color: f.color, talla: f.talla });
}

/**
 * Una fila de la lista: una prenda, o varias que se verían idénticas. Dos prendas de la misma talla y color, con la misma falla, de la
 * misma tienda y al mismo costo no se distinguen en pantalla: salían en dos filas que solo decían «1 de 2» y «2 de 2», y la prueba a
 * ciegas no supo cuál tocar (/formidable, 2026-12-07; Felipe eligió una fila). Ahora son una fila que dice «2 iguales»: sus botones
 * resuelven una (la base resuelve una prenda por vez, con su marca) y la otra se queda en la misma fila. La caja no entra en la cuenta:
 * la fila no la muestra, así que dos iguales de cajas distintas también se verían idénticas. Con fallas distintas, filas separadas.
 */
export type FilaDeFallas = {
  /** Estable mientras quede alguna: resolver una no mueve la fila de lugar ni le quita el foco. */
  clave: string;
  /** En el orden de la base (la que llegó antes, primero). Los botones resuelven la primera. */
  prendas: FallaDelTaller[];
};

export function filasDeFallas(fallas: readonly FallaDelTaller[]): FilaDeFallas[] {
  const filas = new Map<string, FallaDelTaller[]>();
  for (const f of fallas) {
    const clave = JSON.stringify([f.tallerId, f.varianteId, f.queTiene, f.tienda, f.costo]);
    const fila = filas.get(clave);
    if (fila) fila.push(f);
    else filas.set(clave, [f]);
  }
  // Un Map recorre en el orden en que entró cada clave: la fila queda donde estaba su primera prenda.
  return [...filas].map(([clave, prendas]) => ({ clave, prendas }));
}

/**
 * La prenda que se está confirmando, como la lista la tiene ahora. Si la base frenó la baja porque cambió la pérdida (decisión 44), la lista
 * se vuelve a leer y la confirmación tiene que decir la cifra nueva, no la de cuando se tocó el botón; su fila puede cambiar de clave (la
 * clave lleva el costo) y de cuántas iguales junta. Si ya no está (se resolvió), queda la elegida: la confirmación sale con lo suyo.
 */
export function eleccionViva<E extends { falla: FallaDelTaller; fila: string; iguales: number }>(filas: readonly FilaDeFallas[], e: E): E {
  const fila = filas.find((f) => f.prendas.some((p) => p.id === e.falla.id));
  const falla = fila?.prendas.find((p) => p.id === e.falla.id);
  return fila && falla ? { ...e, falla, fila: fila.clave, iguales: fila.prendas.length } : e;
}

/** «2 iguales» cuando la fila junta más de una; con una sola, nada (lo normal no se escribe). */
export function cuantasIguales(fila: Pick<FilaDeFallas, "prendas">): string | null {
  return fila.prendas.length > 1 ? `${fila.prendas.length} iguales` : null;
}

/**
 * Qué hace la pantalla con un error de la base:
 * - «releer»: «ya se resolvió» (otra persona la resolvió antes) y «ya no está en la lista» no son una falla de quien mira. La confirmación
 *   se cierra y la lista se vuelve a leer para que deje de ofrecer esa prenda; por eso la base no pide recargar.
 * - «revisar»: la pérdida cambió desde que se mostró (decisión 44). La confirmación se queda abierta con lo elegido, dice el error y la
 *   lista se vuelve a leer: la confirmación pasa a mostrar la cifra nueva, y volver a confirmar la manda.
 * - «avisar»: lo demás se dice en la confirmación y la lista queda como estaba.
 * El mismo toque que llega dos veces no es un error: la base devuelve lo que ya hizo.
 */
const SE_RELEE_LA_LISTA = new Set(["falla_del_taller_ya_resuelta", "falla_del_taller_no_existe"]);

export function trasElError(hint: string | null | undefined): "releer" | "revisar" | "avisar" {
  if (hint === "falla_del_taller_costo_cambio") return "revisar";
  return hint != null && SE_RELEE_LA_LISTA.has(hint) ? "releer" : "avisar";
}

/** Lo que la persona va eligiendo en la confirmación: a dónde va la prenda (solo en la baja) y la nota. */
export type BorradorDesenlace = { destino: DestinoSegunda | null; nota: string };

export const BORRADOR_DESENLACE_VACIO: BorradorDesenlace = { destino: null, nota: "" };

/** El tope de la nota: el mismo CHECK de `fallas_del_taller.nota`. Su pie (`pieNota`, de las segundas) dice el de ellas: son iguales. */
export const MAX_NOTA_FALLA = 200;

/** La frase de lo que falta cuando el destino pide nota (los mismos dos de `pideNota`), dicha para una prenda. */
const NOTA_QUE_PIDE: Partial<Record<DestinoSegunda, string>> = {
  donacion: "Escribe a quién se dona.",
  destruccion: "Escribe el acta o quién la vio.",
};

/**
 * Lo que impide confirmar, campo por campo (`null` = listo). Los mismos rechazos de `resolver_falla_del_taller`, en palabras de UNA
 * prenda (decisión 43): la baja elige a dónde va, como las segundas, y una donación o una destrucción piden su nota. El arreglo no lleva
 * destino (vuelve al almacén del Taller) y su nota es opcional (decisión 39): no tiene nada que falte.
 */
export function problemasDelDesenlace(d: Desenlace, b: BorradorDesenlace): { destino: string | null; nota: string | null } {
  if (d === "se_arreglo") return { destino: null, nota: null };
  return {
    destino: b.destino === null ? "Elige a dónde va." : null,
    nota: b.destino !== null && b.nota.trim() === "" ? (NOTA_QUE_PIDE[b.destino] ?? null) : null,
  };
}

/**
 * La guía de foco de la confirmación (ADR-0284), en el orden de la hoja. El arreglo pide solo quién lo anota. La baja pide a dónde va,
 * la nota (que cuenta solo si el destino la pide: si no, es opcional y no le quita la luz a nadie) y quién lo anota. Sale de
 * `problemasDelDesenlace`: deja confirmar lo mismo que la base, que también rechaza un desenlace sin responsable (`responsable_requerido`).
 */
export function camposDeResolver(e: { desenlace: Desenlace; borrador: BorradorDesenlace; responsableListo: boolean }): CampoDeGuia[] {
  const quien: CampoDeGuia = { id: "quien", nombre: "Quién lo anota", requerido: true, hecho: e.responsableListo, pendiente: "Elige quién anota esto." };
  if (e.desenlace === "se_arreglo") return [quien];
  const p = problemasDelDesenlace(e.desenlace, e.borrador);
  return [
    { id: "destino", nombre: "A dónde va", requerido: true, hecho: p.destino === null, pendiente: p.destino ?? "" },
    {
      id: "nota",
      nombre: etiquetaNota(e.borrador.destino),
      requerido: pideNota(e.borrador.destino),
      hecho: p.nota === null && e.borrador.nota.trim() !== "",
      pendiente: p.nota ?? "",
    },
    quien,
  ];
}

/**
 * La caja de la nota. En el arreglo, la de siempre: «Nota (opcional)», sin ejemplo. En la baja sigue al destino, igual que en las
 * segundas (`etiquetaNota`, `pieNota`): «Para quién» en una donación, «Acta o quién la vio» en una destrucción, y su pie dice si se pide.
 * El ejemplo es el de las segundas dicho para UNA prenda (regla «Sugerencias coherentes», ADR-0290): por kilo, sin «3 kg». Sin destino,
 * ninguno: no promete el ejemplo de otro.
 */
export function cajaDeNota(d: Desenlace, destino: DestinoSegunda | null): { etiqueta: string; pie: string | null; ejemplo: string } {
  if (d === "se_arreglo") return { etiqueta: "Nota (opcional)", pie: null, ejemplo: "" };
  return { etiqueta: etiquetaNota(destino), pie: pieNota(destino), ejemplo: ejemploDeNotaDeBaja(destino) };
}

function ejemploDeNotaDeBaja(destino: DestinoSegunda | null): string {
  switch (destino) {
    case "remate":
      return "Ej. feria del sábado en el Taller";
    case "kilo":
      return "Ej. al reciclador del mercado";
    case "donacion":
      return "Ej. Parroquia San José";
    case "destruccion":
      return "Ej. acta 12, la vio la encargada";
    default:
      return "";
  }
}

/**
 * Lo que se manda a `resolver_falla_del_taller`, sin el token. Es también la huella del intento (`marcaPara`): el mismo envío repetido
 * lleva el mismo token y la base devuelve lo que ya hizo; otro destino, otra nota u otra cifra es otro intento. La baja manda la pérdida
 * que la confirmación mostró (el `costo` de la prenda; nulo si no mostró cifra): si ya no es la de ahora, la base la frena y dice la nueva
 * (decisión 44). El arreglo no manda destino ni cifra: no pierde nada.
 */
export function envioDeResolver(falla: Pick<FallaDelTaller, "id" | "costo">, d: Desenlace, b: BorradorDesenlace) {
  const nota = b.nota.trim();
  const baja = d === "de_baja";
  return {
    p_id: falla.id,
    p_desenlace: d,
    p_destino: baja ? b.destino : null,
    p_nota: nota === "" ? null : nota,
    p_costo_visto: baja ? falla.costo : null,
  };
}

/** «1 prenda volvió con falla», «3 prendas volvieron con falla»: el título del aviso. */
export function tituloDeLasFallas(n: number): string {
  return n === 1 ? "1 prenda volvió con falla" : `${n} prendas volvieron con falla`;
}

/** El detalle del aviso: qué pasa mientras nadie las revisa, en 6 palabras («Poco texto a la vista»). */
export function detalleDeLasFallas(n: number): string {
  return n === 1 ? "No sale del Taller hasta revisarla." : "No salen del Taller hasta revisarlas.";
}

/**
 * Lo que dice la confirmación de cada desenlace (ficha al milímetro, 2026-12-07): el título pregunta, la bajada dice la consecuencia en
 * 8 palabras o menos, el botón dice lo que pasa (nunca «Sí») y el aviso final nombra la prenda. El lugar se dice «almacén del Taller»,
 * como en el resto de Producción («Guardar en el almacén del Taller» cierra una orden): es donde ya quedan las prendas terminadas, y dos
 * palabras para el mismo lugar harían dudar. `queSeIntenta` es lo que completa un error («No se pudo dar de baja la prenda…»).
 * La baja dice cuánto se pierde, lo que la prenda le cuesta al Taller (Felipe 2026-12-07: «a quien ve costos»), en la misma línea:
 * «Sale del Taller como pérdida de S/ 18.00.». Sin costo, la frase de siempre. El arreglo no cambia el costo, así que no lo dice.
 * En una fila de iguales, el título dice que se resuelve una: «¿Se arregló una de las 2?».
 */
export function textosDelDesenlace(
  d: Desenlace,
  prenda: Pick<FallaDelTaller, "costo"> = { costo: null },
  iguales = 1,
): {
  titulo: string;
  consecuencia: string;
  boton: string;
  guardando: string;
  exito: string;
  queSeIntenta: string;
} {
  const cual = iguales > 1 ? `una de las ${iguales}` : "esta prenda";
  return d === "de_baja"
    ? {
        titulo: `¿Dar de baja ${cual}?`,
        consecuencia: prenda.costo != null ? `Sale del Taller como pérdida de ${soles(prenda.costo)}.` : "Sale del Taller como pérdida.",
        boton: "Dar de baja",
        guardando: "Dando de baja…",
        exito: "Prenda dada de baja",
        queSeIntenta: "dar de baja la prenda",
      }
    : {
        titulo: `¿Se arregló ${cual}?`,
        consecuencia: "Vuelve al almacén del Taller, lista para enviar.",
        boton: "Se arregló",
        guardando: "Guardando…",
        exito: "Prenda arreglada",
        queSeIntenta: "anotar el arreglo",
      };
}

/**
 * A qué fila pasa el foco cuando una prenda se resolvió (WCAG 2.4.3). Si en su fila quedan iguales, se queda ahí: la fila sigue en su
 * lugar, con una menos. Si no, a la que queda en su lugar (la siguiente) o, si era la última, a la anterior. Sin ninguna, `null`: el foco
 * va a la × de la hoja, lo único que queda por hacer. Sin esto caía en la página entera y quien usa el teclado perdía su lugar (/chaos,
 * 2026-12-07). Recibe las filas de ANTES de resolver.
 */
export function filaTrasResolver(filas: readonly Pick<FilaDeFallas, "clave" | "prendas">[], clave: string): string | null {
  const i = filas.findIndex((f) => f.clave === clave);
  if (i >= 0 && filas[i].prendas.length > 1) return clave;
  const quedan = filas.filter((f) => f.clave !== clave);
  if (quedan.length === 0) return null;
  return quedan[i < 0 ? 0 : Math.min(i, quedan.length - 1)].clave;
}
