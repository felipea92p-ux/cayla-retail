#!/usr/bin/env node
/**
 * Candado de migraciones — `variantes.costo` solo se escribe por sus puertas.
 *
 * EL PROBLEMA QUE RESUELVE. ADR-0067 promete una cosa en una frase: `variantes.costo` es la caché del último `costo_resultante` del libro
 * (`costo_historial`), como `stock` lo es de `movimientos`. Una frase no frena a nadie: el 2026-11-04 `corregir_salida` escribió su propio
 * `update` sobre `variantes.costo`, sin fila en el libro, y durante un mes el Balance y «corregir la última compra» leyeron un costo que ya no
 * era el real; nada avisó hasta la auditoría del 2026-12-04 (felipea92p-ux/cayla-retail#2097, ADR-0735). De los ocho caminos que escriben el
 * costo, siete cumplían la frase y uno no. ADR-0067 lo había previsto: «se rompe si alguien agrega un cuarto camino de escritura».
 *
 * QUÉ PROMETE. Sale con código 1 y nombra archivo, línea y función si una migración de `supabase/migrations/` ESCRIBE `variantes.costo`
 * (`update … variantes … set costo = …`, un `insert … on conflict … do update set costo = …` o un `merge … update set costo = …`) fuera de una de las
 * funciones de PERMITIDAS: las puertas que dejan su rastro. Las migraciones del LEGADO (lo que ya estaba en `main` el 2026-12-04, con cuántas
 * escrituras tenía cada una) no se editan y quedan como están: agregarles una más también sale rojo. Una escritura que nace con el `insert` de una
 * talla nueva no cuenta: nace con su costo declarado y el libro empieza en la primera compra (ADR-0067, por diseño).
 *
 * QUÉ NO PUEDE DECIR. Lee texto, no ejecuta nada: no ve un `update` armado con `format()` o con el nombre de la tabla en una variable, ni
 * una función que llame a otra que escriba, ni la política `variantes_write_lider` (la API de un líder, que solo alcanza a las tallas sin costo
 * oficial por el candado `variantes_costo_hasta_la_primera_compra`). Tampoco sabe si lo que escribe una función permitida es correcto: eso lo
 * dicen las pruebas de cada una. Es una red para que un camino nuevo no entre sin que alguien lo decida a ojos abiertos, no una demostración.
 *
 * QUÉ HACER SI SALE ROJO. Casi siempre, que tu función NO escriba el costo: llama a `fn_recalcular_costo_variante` (una entrada de mercadería) o a
 * `fn_revertir_costo_de_entrada` (deshacer una entrada), que dejan su fila en el libro. Si de verdad necesitas un camino nuevo, agrégalo a PERMITIDAS
 * con su razón y su ADR: el diff de esa lista es lo que revisa quien aprueba el PR. Nunca agregues tu archivo al LEGADO: es solo lo que ya estaba.
 *
 * USO
 *   pnpm migraciones:costo-solo-por-sus-puertas
 *   node scripts/migraciones/costo-solo-por-sus-puertas.mjs <carpeta>      → otra carpeta (para probarlo)
 *   node scripts/migraciones/costo-solo-por-sus-puertas.mjs --legado       → imprime el LEGADO tal como está hoy (solo al auditar de nuevo)
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sinComentarios } from "./sin-drop-trigger.mjs";

/**
 * Las funciones que pueden escribir `variantes.costo` en una migración nueva, y por qué. La clave es el nombre sin `retail.`, en minúsculas.
 * Cada una deja su rastro donde lo leen los cálculos del costo, o escribe un costo declarado antes de que exista un libro.
 */
export const PERMITIDAS = new Map([
  ["fn_recalcular_costo_variante", "ADR-0067: la puerta del promedio ponderado. Toda entrada de mercadería pasa por ella y deja su fila en `costo_historial`."],
  ["fn_revertir_costo_de_entrada", "ADR-0735 (y ADR-0614): deshacer una entrada devuelve el costo con su fila `reversion` en el libro; se niega si el costo ya se mezcló."],
  ["corregir_costo_de_compra", "ADR-0515: corregir la última compra; su rastro vive en `costo_correcciones` (el libro queda intacto a propósito)."],
  ["catalogo_actualizar_producto", "ADR-0668 (A3): el costo declarado a mano, solo en tallas sin costo oficial (`variantes_costo_hasta_la_primera_compra` lo rechaza si ya hay libro); deja su aviso `costo_declarado`."],
  ["fusionar_productos", "ADR-0650: solo tallas sin costo oficial (`fn_variantes_con_costo_oficial`); las demás conservan su costo y su libro."],
]);

/**
 * Las migraciones que ya escribían `variantes.costo` el 2026-12-04, con cuántas escrituras tenía cada una (la auditoría de ADR-0735 las leyó todas).
 * Ya corrieron en producción y una migración de `main` no se edita. Las versiones viejas de `recibir_lote`, `recibir_compras` y `cerrar_produccion`
 * (antes del promedio ponderado) y la primera versión de `corregir_salida` están aquí: hoy ninguna de las vigentes escribe el costo por su cuenta.
 * La migración `20261204205000` (ADR-0735) está porque lleva, dentro del texto de un reemplazo anclado, la línea vieja de `corregir_salida` que quita.
 */
export const LEGADO = new Map([
  ["0003_funciones.sql", 1],
  ["20260912231956_compras_desde_factura.sql", 2],
  ["20260914230000_inventario_piso_almacen.sql", 2],
  ["20260915130000_produccion_del_taller.sql", 1],
  ["20260915150001_catalogo_alta_edicion.sql", 1],
  ["20260915170000_stock_minimo_en_alta_edicion.sql", 1],
  ["20260915224500_producto_fotos_temporada_venta_sin_stock.sql", 1],
  ["20260916090000_costo_promedio_ponderado.sql", 1],
  ["20260917100600_catalogo_rpc_ejes_nuevos.sql", 1],
  ["20260917190000_producto_fotos_por_color.sql", 1],
  ["20260917210000_catalogo_actualizar_producto_recupera_color_codigo_fotos.sql", 1],
  ["20260917210001_catalogo_actualizar_producto_talla_id_y_color_codigo.sql", 1],
  ["20260917220000_reconcilia_talla_id_con_orden_foto_valor_riesgo.sql", 1],
  ["20260918231100_alta_y_edicion_exigen_marca_y_proveedor.sql", 1],
  ["20260923193700_costo_solo_con_permiso_de_dinero.sql", 1],
  ["20261026160000_corregir_costo_de_compra.sql", 1],
  ["20261104005000_salida_anticipada_de_un_modelo.sql", 1],
  ["20261105213000_revertir_cierre_restaura_el_costo.sql", 1],
  ["20261112210000_fusionar_productos.sql", 1],
  ["20261204205000_deshacer_una_tanda_devuelve_el_costo.sql", 2],
  ["benja-migracion.sql", 1],
  ["pegar-en-produccion-costo-declarado-ultima-compra-2026-11-09.sql", 1],
]);

/** Una función `create [or replace] function <nombre> … as $tag$ cuerpo $tag$`: dónde empieza y dónde acaba su cuerpo. */
function funciones(sql) {
  const cabeceras = [...sql.matchAll(/\bcreate\s+(?:or\s+replace\s+)?function\s+((?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?)/gi)];
  const lista = [];
  cabeceras.forEach((m, i) => {
    const nombre = m[1].replace(/"/g, "").toLowerCase().replace(/^retail\./, "");
    const desde = m.index + m[0].length;
    const hasta = cabeceras[i + 1]?.index ?? sql.length;
    const apertura = /\bas\s+(\$(?:[A-Za-z_\u0080-￿][\w\u0080-￿]*)?\$)/i.exec(sql.slice(desde, hasta));
    if (!apertura) return; // el cuerpo va entre comillas simples: no se mide por tramo
    const ini = desde + apertura.index + apertura[0].length;
    const fin = sql.indexOf(apertura[1], ini);
    lista.push({ nombre, ini, fin: fin < 0 ? sql.length : fin });
  });
  return lista;
}

const FIN_DE_LA_LISTA = /\b(?:where|from|returning)\b/iy;

/** ¿La lista de asignaciones que empieza en `desde` (lo que sigue a `set`) cambia la columna `costo`? Corta en `where`/`from`/`returning`/`;`. */
function cambiaElCosto(sql, desde) {
  let profundidad = 0;
  let ini = desde;
  const partes = [];
  let i = desde;
  for (; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") { i += 2; continue; }
          break;
        }
        i++;
      }
      continue;
    }
    if (c === "(") profundidad++;
    else if (c === ")") {
      if (profundidad === 0) break; // se cerró la sentencia que contenía a ésta
      profundidad--;
    } else if (profundidad === 0) {
      if (c === ";") break;
      if (c === ",") { partes.push(sql.slice(ini, i)); ini = i + 1; continue; }
      if (i === 0 || !/\w/.test(sql[i - 1])) {
        FIN_DE_LA_LISTA.lastIndex = i;
        if (FIN_DE_LA_LISTA.test(sql)) break;
      }
    }
  }
  partes.push(sql.slice(ini, i));
  // El objetivo de cada asignación es lo que va antes de su primer `=`: `costo`, `vr.costo` o `(a, costo)`; no `costo_dudoso` ni lo que se lee a la derecha.
  return partes.some((p) => /\bcosto\b/i.test(p.split("=")[0]));
}

const NOMBRE_TABLA = String.raw`(?:"?retail"?\.)?"?variantes"?\b`;
const ESCRITURAS = [
  new RegExp(String.raw`\bupdate\s+(?:only\s+)?${NOMBRE_TABLA}(?:\s+(?:as\s+)?(?!set\b)\w+)?\s+set\b`, "gi"),
  new RegExp(String.raw`\binsert\s+into\s+${NOMBRE_TABLA}[^;]*?\bon\s+conflict\b[^;]*?\bdo\s+update\s+set\b`, "gis"),
  new RegExp(String.raw`\bmerge\s+into\s+${NOMBRE_TABLA}[^;]*?\bwhen\s+matched\b[^;]*?\bthen\s+update\s+set\b`, "gis"),
];

/** Cada escritura de `variantes.costo` fuera de los comentarios: su línea y la función en cuyo cuerpo está (`(suelta)` si no está en ninguna). */
export function escrituras(sql) {
  const limpio = sinComentarios(sql);
  const dentro = funciones(limpio);
  const halladas = [];
  for (const re of ESCRITURAS) {
    for (const m of limpio.matchAll(re)) {
      if (!cambiaElCosto(limpio, m.index + m[0].length)) continue;
      const f = dentro.find((x) => m.index >= x.ini && m.index < x.fin);
      halladas.push({ linea: limpio.slice(0, m.index).split("\n").length, funcion: f ? f.nombre : "(suelta)" });
    }
  }
  return halladas.sort((a, b) => a.linea - b.linea);
}

/**
 * Recibe `[[nombre, contenido], …]` y devuelve `[{ archivo, escrituras, legado }]` solo de lo que está mal: un archivo fuera del legado con una
 * escritura fuera de las funciones permitidas, o uno del legado con más escrituras de las que tenía.
 */
export function migracionesQueEscribenElCosto(archivos, legado = LEGADO, permitidas = PERMITIDAS) {
  const malas = [];
  for (const [archivo, contenido] of archivos) {
    const todas = escrituras(contenido);
    if (todas.length === 0) continue;
    const tope = legado.get(archivo);
    if (tope !== undefined) {
      if (todas.length > tope) malas.push({ archivo, escrituras: todas, legado: tope });
      continue;
    }
    const fuera = todas.filter((e) => !permitidas.has(e.funcion));
    if (fuera.length > 0) malas.push({ archivo, escrituras: fuera, legado: 0 });
  }
  return malas.sort((a, b) => a.archivo.localeCompare(b.archivo));
}

/** Cuántas escrituras tiene hoy cada archivo, para regenerar el LEGADO al auditar de nuevo. */
export function cuentaPorArchivo(archivos) {
  return archivos.map(([archivo, contenido]) => [archivo, escrituras(contenido).length]).filter(([, n]) => n > 0);
}

function main() {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const pedida = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const carpeta = resolve(pedida ?? join(raiz, "supabase", "migrations"));
  const nombres = readdirSync(carpeta).filter((n) => n.endsWith(".sql")).sort();
  const archivos = nombres.map((n) => [n, readFileSync(join(carpeta, n), "utf8")]);

  if (process.argv.includes("--legado")) {
    for (const [archivo, n] of cuentaPorArchivo(archivos)) console.log(`  ["${archivo}", ${n}],`);
    return;
  }

  const malas = migracionesQueEscribenElCosto(archivos);
  if (malas.length === 0) {
    console.log(`✓ ${nombres.length} archivos .sql en ${carpeta}: ninguna migración nueva escribe variantes.costo fuera de sus puertas (permitidas: ${PERMITIDAS.size}; legado: ${LEGADO.size} archivos).`);
    return;
  }

  console.error("✗ Migraciones que escriben `variantes.costo` fuera de sus puertas (ADR-0067: el costo es la caché del último costo_resultante del libro):");
  for (const { archivo, escrituras: es, legado } of malas) {
    const extra = legado > 0 ? ` (el legado permite ${legado}; ahora hay ${es.length})` : "";
    console.error(`  - ${archivo}${extra}`);
    for (const e of es) console.error(`      línea ${e.linea}, en ${e.funcion}`);
  }
  console.error("\nLlama a `fn_recalcular_costo_variante` (una entrada de mercadería) o a `fn_revertir_costo_de_entrada` (deshacer una entrada): dejan su fila en el libro.");
  console.error("Si de verdad necesitas otro camino, agrégalo a PERMITIDAS con su razón y su ADR. Detalle: encabezado de scripts/migraciones/costo-solo-por-sus-puertas.mjs y ADR-0735.");
  process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
