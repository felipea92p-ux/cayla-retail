#!/usr/bin/env node
/**
 * Las consultas de recuperación siguen sirviendo, contra el Postgres LOCAL (ADR-0783).
 *
 * POR QUÉ EXISTE. `docs/datos/consultas/recuperacion-*.sql` se pegan a mano el día que hay que levantar la base de un respaldo. Nadie las corre
 * el resto del año: una columna renombrada las rompería en silencio y se sabría ese día. Aquí se corren los archivos de verdad, no una copia.
 *
 * QUÉ PROMETE
 *   (1) comprobar: es de solo lectura (corre en `read only`) y contesta cada línea, con las series que el ERP usaría;
 *   (2) fotos: cambia la dirección en las cuatro tablas, no toca la de otro proyecto y nombra la columna que quede apuntando al viejo;
 *   (3) series: solo adelanta. Un número menor, una serie archivada o una nota de venta no cambian, y una serie mal escrita se dice.
 * Todo termina en ROLLBACK: el `begin`/`commit` de cada archivo se cambia por los de la prueba.
 *
 * USO: pnpm pruebas:recuperacion-consultas [--base <otra>] · RETAIL_CONTENEDOR_PG=<otro contenedor>
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const BASE = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "postgres";
const VIEJO = "https://proyectoviejo.supabase.co";
const NUEVO = "https://proyectonuevo.supabase.co";

const archivo = (nombre) => readFileSync(fileURLToPath(new URL(`../../docs/datos/consultas/${nombre}.sql`, import.meta.url)), "utf8");
/** El cuerpo de un archivo que escribe, sin su `begin`/`commit`: los pone la prueba, y termina en rollback. */
function cuerpo(nombre) {
  const sql = archivo(nombre);
  assert.match(sql, /^begin;$/m, `${nombre} va con todo o nada`);
  assert.match(sql.trimEnd(), /\ncommit;$/, `${nombre} termina en commit`);
  return sql.replace(/^begin;$/m, "").replace(/\ncommit;\s*$/, "\n");
}
/** Corre todo en una transacción que siempre se deshace y devuelve las filas (columnas separadas por «|»). */
const correr = (sql, modo = "") =>
  execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-X", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-At", "-f", "-"], {
    input: `begin ${modo};\nset local statement_timeout = '30s';\n${sql}\nrollback;`, encoding: "utf8", maxBuffer: 1 << 26,
  }).split("\n").filter(Boolean);

// (1) Comprobar
const filas = new Map(correr(archivo("recuperacion-1-comprobar"), "read only").map((l) => [l.slice(0, l.lastIndexOf("|")), l.slice(l.lastIndexOf("|") + 1)]));
for (const que of ["Ventas", "Movimientos", "Personas (de Dynamic)", "Cuentas para entrar", "Reglas de acceso de retail", "Reglas de acceso a los archivos", "Última migración anotada", "Fotos de prendas"])
  assert.ok(filas.has(que), `falta «${que}»`);
assert.equal(filas.get("Candados de movimientos (tienen que ser 2)"), "2");
assert.match(filas.get("Usuarios de la tienda en línea"), /tienda_web/);

// (2) Fotos
const PREPARAR_FOTOS = `
insert into retail.producto_fotos (producto_id, url, orden) select id, '${VIEJO}/storage/v1/object/public/retail-productos-fotos/ensayo.webp', 90 from retail.productos order by id limit 1;
insert into retail.producto_fotos (producto_id, url, orden) select id, 'https://otro.supabase.co/ensayo.webp', 91 from retail.productos order by id limit 1;
update retail.colores set imagen_muestra_url = '${VIEJO}/c.webp' where ctid = (select ctid from retail.colores limit 1);
update retail.patrones set imagen_muestra_url = '${VIEJO}/p.webp' where ctid = (select ctid from retail.patrones limit 1);
update retail.tejidos set imagen_muestra_url = '${VIEJO}/t.webp' where ctid = (select ctid from retail.tejidos limit 1);
`;
const fotos = cuerpo("recuperacion-2-fotos").replace("https://PROYECTO-VIEJO.supabase.co", VIEJO).replace("https://PROYECTO-NUEVO.supabase.co", NUEVO);
const COMO_QUEDO = `
select 'foto', url from retail.producto_fotos where orden in (90, 91) and url like '%ensayo.webp' order by orden;
select 'muestra', count(*) from (select imagen_muestra_url u from retail.colores union all select imagen_muestra_url from retail.patrones union all select imagen_muestra_url from retail.tejidos) m where u like '${NUEVO}/%';`;
assert.deepEqual(correr(PREPARAR_FOTOS + fotos + COMO_QUEDO), [
  `${VIEJO}|${NUEVO}`, // lo que muestra `set_config`; entre esto y lo de abajo no hay ninguna columna pendiente
  `foto|${NUEVO}/storage/v1/object/public/retail-productos-fotos/ensayo.webp`,
  "foto|https://otro.supabase.co/ensayo.webp",
  "muestra|3",
]);
const conOlvido = correr(`update retail.productos set descripcion = 'ver ${VIEJO}/x' where ctid = (select ctid from retail.productos limit 1);` + fotos);
assert.ok(conOlvido.includes("productos|descripcion|1"), "nombra la columna que sigue apuntando al proyecto viejo");

// (3) Series
const PREPARAR_SERIES = `
create temp table sedes on commit drop as select id, row_number() over (order by id) as n from retail.ubicaciones;
delete from retail.series_guias;
update retail.series_comprobantes set archivada_at = now(), motivo_archivo = 'ensayo' where archivada_at is null;
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero) select id, 'boleta', 'BZ01', 5 from sedes where n = 1;
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero) select id, 'factura', 'FZ01', 50 from sedes where n = 1;
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero) select id, 'nota_venta', 'NZ01', 5 from sedes where n = 1;
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero, archivada_at, motivo_archivo) select id, 'boleta', 'BZ02', 5, now(), 'ensayo' from sedes where n = 1;
insert into retail.series_guias (ubicacion_id, serie, siguiente_numero) select id, 'TZ01', 5 from sedes where n = 1;
`;
const plantilla = cuerpo("recuperacion-3-series");
const EJEMPLO = /values \('SERIE-1', 0\),\s+\('SERIE-2', 0\)/;
assert.match(plantilla, EJEMPLO, "el archivo trae dos líneas de ejemplo para reemplazar");
const series = plantilla.replace(EJEMPLO, "values ('BZ01', 9), ('FZ01', 40), ('NZ01', 9), ('BZ02', 9), ('TZ01', 5), ('BZ99', 9)");
const NO_EXISTE = "ESA SERIE NO EXISTE en la base: revisa cómo la escribiste";
assert.deepEqual(correr(`${PREPARAR_SERIES}${series}
select serie, siguiente_numero from retail.series_comprobantes where serie ~ '^[BFN]Z' union all select serie, siguiente_numero from retail.series_guias order by 1;`), [
  "BZ01|9|adelantada: la próxima es la 10",
  `BZ02|9|${NO_EXISTE}`,
  `BZ99|9|${NO_EXISTE}`,
  "FZ01|40|ya estaba al día",
  `NZ01|9|${NO_EXISTE}`,
  "TZ01|5|adelantada: la próxima es la 6",
  "BZ01|10",
  "BZ02|5",
  "FZ01|50",
  "NZ01|5",
  "TZ01|6",
]);

console.log("✓ recuperacion_consultas: comprobar (solo lectura), fotos (cuatro tablas y el aviso de lo que falte) y series (solo adelanta).");
