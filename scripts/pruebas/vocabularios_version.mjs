#!/usr/bin/env node
/**
 * Los vocabularios guardados nunca salen viejos ni le dan a nadie de más (ADR-0765; migración 20261223035000).
 *
 * EL PROBLEMA. La web guarda entre visitas las listas chicas que casi no cambian (sedes, categorías, colores, familias, marcas,
 * proveedores, tallas, tejidos, patrones, sububicaciones y las tallas de cada categoría; `apps/web/lib/vocabularios.ts`). La llave de
 * esa copia es la versión del catálogo (`retail.catalogo_version`) y la copia se comparte entre todas las cuentas. Eso solo es
 * correcto si la BASE cumple tres cosas, y esta prueba es la que las vigila:
 *
 * QUÉ PRUEBA
 *   A. La migración se puede pegar dos veces y deja el disparador por sentencia (insert, update, delete y truncate) en las siete
 *      tablas que suma.
 *   B. NUNCA VIEJO. Escribir en cualquiera de las once tablas sube la versión, con un insert, un update y un delete, también cuando
 *      la sentencia no toca ninguna fila.
 *   C. Lo que se pidió ver: alguien crea una sede, una categoría o un color, y la petición siguiente de OTRA cuenta encuentra otra
 *      versión y la fila nueva.
 *   D. Las pantallas de configuración que escriben estas tablas (el WhatsApp de la tienda, el lugar de las dañadas, un proveedor
 *      nuevo desde un gasto, las tallas de una categoría) suben la versión por sus funciones de verdad.
 *   E. NINGÚN FLUJO CALIENTE. Abrir caja, vender, mover una prenda del almacén al piso y cerrar caja NO mueven la versión. Si un día
 *      una venta escribiera una de estas tablas, cada venta refrescaría todas las pantallas abiertas.
 *   F. El mismo candado, leyendo el catálogo de la base: las funciones que escriben cada tabla nueva son exactamente las de la lista
 *      de abajo (todas de configuración o de catálogo). Una función nueva que escriba una de estas tablas pone esto en rojo: hay
 *      que mirar si es de venta, stock o caja antes de sumarla.
 *   G. A NADIE DE MÁS. Un líder, una integrante y una terminal leen EXACTAMENTE las mismas filas de cada tabla, con las columnas
 *      que pide la web (las definiciones de `apps/web/lib/vocabularios-reglas.ts`); una cuenta de Dynamic sin retail y una cuenta sin
 *      fila no leen ninguna. Y quien pasa la puerta de la web (`fn_persona_actual_resumen` le da una sede) tiene acceso a Retail.
 *   H. Las políticas de lectura de esas tablas no miran la fila (todas preguntan una función de la cuenta), y el orden con que la
 *      web las pagina es único.
 *   I. CONTROLES. Con el disparador apagado, C sale en rojo; una función inventada que escribe `ubicaciones` la ve F; una política
 *      que depende de la cuenta la ve G y una que mira la fila la ve H. Una prueba que no puede fallar no prueba nada.
 *   J. LO MISMO QUE ANTES. Lo que Vender, Existencias y el marco sacan hoy de la copia (con las funciones de la web) es, fila por fila
 *      y en el mismo orden, lo que devolvían sus consultas de antes, escritas aquí tal cual: las categorías, las tallas y los colores
 *      de «Prenda sin registrar», las tallas de cada categoría, la carta de colores, las familias fuera de los motores, las sedes
 *      activas, el WhatsApp de cada tienda, las sububicaciones de cada sede y el lugar de las dañadas. Con nombres con «Ñ» y tildes
 *      y colores que empatan en `orden`: el orden lo pone la base en los dos lados. Con su control.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK (nunca deja nada). Cada transacción pega primero la migración: en una base que
 * todavía no la tiene prueba el cambio, y donde ya está prueba además que se puede volver a pegar. La sesión se simula con
 * `request.jwt.claims` y `role authenticated`, como `mi_sesion.mjs`. Sin fechas fijas: no mira el calendario.
 *
 * DA POR SENTADO: el seed (Felipe, líder y Admin; Micaela, integrante de Trujillo; Tienda Trujillo con piso, almacén y cuarentena).
 *
 * USO
 *   node scripts/pruebas/vocabularios_version.mjs                → contra la base `postgres` del stack local
 *   node scripts/pruebas/vocabularios_version.mjs --base cayla_x → contra otra base del mismo contenedor
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
// Las definiciones y las reglas puras de la web, tal cual (Node quita los tipos al importar, como en `redondeo_efectivo.mjs`).
import {
  activas,
  aprobadas,
  enSuOrden,
  lugarDeDanadasDe,
  sedesActivasDe,
  sububicacionesDe,
  tallasPorCategoriaDe,
  VOCABULARIOS,
} from "../../apps/web/lib/vocabularios-reglas.ts";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const iBase = process.argv.indexOf("--base");
const BASE = iBase > 0 ? process.argv[iBase + 1] : "postgres";

const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261223035000_vocabularios_suben_la_version_del_catalogo.sql"), "utf8");
/** Las siete tablas que suma la migración: salen de su propio texto, para que la lista no pueda quedarse atrás. */
const NUEVAS = [...MIGRACION.matchAll(/^\s+after insert or update or delete or truncate on retail\.([a-z_]+)$/gm)].map((m) => m[1]);


function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}
// No lanza: un escenario que DEBE fallar no es un error del script, es lo que se está probando.
function correr(sql) {
  try {
    return { ok: true, salida: psql(sql).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

let total = 0;
let fallos = 0;
function esperar(nombre, ok, detalle) {
  total++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 10).join("\n    ")}`);
  }
}
const ultima = (r) => (r.ok ? r.salida.split("\n").at(-1) : null);
function esperarValor(nombre, r, esperado) {
  esperar(nombre, r.ok && ultima(r) === esperado, r.ok ? `dio «${ultima(r)}», se esperaba «${esperado}»` : r.mensaje);
}

if (!correr("select 1;").ok) {
  console.error(`No hay Postgres local en el contenedor ${CONTENEDOR_LOCAL} (base ${BASE}). Levántalo con: npx supabase start`);
  process.exit(2);
}
if (NUEVAS.length !== 7 || NUEVAS.some((t) => !VOCABULARIOS.some((v) => v.tabla === t))) {
  console.error(
    `La migración suma el disparador a ${NUEVAS.length} tablas (${NUEVAS.join(", ")}) y se esperaban 7, cada una con su vocabulario en ` +
      "apps/web/lib/vocabularios-reglas.ts. Si cambió la forma de la migración, ajusta esta prueba: sin esa lista no vigila nada.",
  );
  process.exit(2);
}

// Seed local.
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de Trujillo
const TERMINAL = "55555555-5555-4555-8555-000000000001";
const DE_DYNAMIC = "55555555-5555-4555-8555-000000000002"; // persona de Dynamic que no trabaja en retail
const SIN_FILA = "55555555-5555-4555-8555-000000000003"; // cuenta con sesión y nada más

const sesionDe = (uid) => `set local request.jwt.claim.sub = '${uid}';\nset local request.jwt.claims = '{"sub":"${uid}","role":"authenticated"}';\nset local role authenticated;\n`;
/** Las cuentas que el seed no trae: una terminal de tienda, una persona de Dynamic sin retail y una cuenta sin fila. */
const CUENTAS_DE_PRUEBA = `
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into auth.users (id, aud, role, email) values
  ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal@prueba-vocabularios.local'),
  ('${DE_DYNAMIC}', 'authenticated', 'authenticated', 'dynamic@prueba-vocabularios.local'),
  ('${SIN_FILA}', 'authenticated', 'authenticated', 'sin-fila@prueba-vocabularios.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
  values (:'tru', 'ZZ terminal de la prueba de vocabularios', retail.fn_rol_por_clave('terminal_ventas'), '${TERMINAL}', true);
insert into public.personas (id, auth_user_id, nombres, apellidos, rol, estado, sede_base_id)
  values ('${DE_DYNAMIC}', '${DE_DYNAMIC}', 'Solo', 'Dynamic', 'integrante', 'activo', (select u.sede_dynamic_id from retail.ubicaciones u where u.id = :'tru'));
`;
const VERSION = "retail.fn_catalogo_version()";
// Cada transacción con su tope de tiempo: una prueba colgada no puede dejar tomada la base que comparten las demás.
const abrir = (antes = "") => `begin;\nset local statement_timeout = '120s';\n${MIGRACION}\n${antes}`;

// ── A. La migración ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  // tgtype: 4 insert + 8 delete + 16 update + 32 truncate = 60, sin el bit de fila (1) ni el de «antes» (2): por sentencia y después.
  const r = correr(`${abrir()}\n${MIGRACION}
select coalesce(string_agg(c.relname, ',' order by c.relname), '')
  from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'retail' and t.tgname = 'catalogo_version_cambio' and not t.tgisinternal and t.tgenabled = 'O'
   and t.tgtype = 60 and t.tgfoid = 'retail.fn_catalogo_cambio()'::regprocedure and t.tgqual is null
   and c.relname = any (array[${NUEVAS.map((t) => `'${t}'`).join(", ")}]);
rollback;`);
  esperarValor(`A. pegada dos veces, deja el disparador por sentencia en las ${NUEVAS.length} tablas que suma`, r, [...NUEVAS].sort().join(","));
}

// ── B. Nunca viejo: cualquier escritura sube la versión ─────────────────────────────────────────────────────────────────────────
for (const v of VOCABULARIOS) {
  const c = v.columnas[0];
  const r = correr(`${abrir()}
select ${VERSION} as v0 \\gset
insert into retail.${v.tabla} select * from retail.${v.tabla} where false;
select ${VERSION} as v1 \\gset
update retail.${v.tabla} set ${c} = ${c} where false;
select ${VERSION} as v2 \\gset
delete from retail.${v.tabla} where false;
select concat_ws('|', (:v1 > :v0), (:v2 > :v1), (${VERSION} > :v2));
rollback;`);
  esperarValor(`B. ${v.tabla}: un insert, un update y un delete suben la versión (aunque no toquen filas)`, r, "t|t|t");
}

// ── C. Alguien crea una sede, una categoría o un color: la petición siguiente de otra cuenta lo ve ───────────────────────────────
const CREAR = {
  sede: {
    dicho: "una sede",
    como: "reset role;",
    crea: `insert into retail.ubicaciones (nombre, tipo, activo) values ('ZZ Sede de la prueba de vocabularios', 'tienda', true);`,
    lee: `select count(*) from retail.ubicaciones where nombre = 'ZZ Sede de la prueba de vocabularios' and activo`,
  },
  categoría: {
    dicho: "una categoría",
    como: sesionDe(FELIPE),
    crea: `insert into retail.categorias (nombre, familia, prefijo) values ('ZZ Categoría de la prueba de vocabularios', 'indumentaria', 'ZZQ');`,
    lee: `select count(*) from retail.categorias where prefijo = 'ZZQ'`,
  },
  color: {
    dicho: "un color",
    como: sesionDe(MICAELA),
    crea: `insert into retail.colores (codigo, nombre, familia_color, tipo, hex, orden) values ('ZZQ', 'ZZ Color de la prueba de vocabularios', 'azul', 'solido', '#123456', 2000);`,
    lee: `select count(*) from retail.colores where codigo = 'ZZQ'`,
  },
};
const crearYLeer = (que, mutante = "") => `${abrir(mutante)}
select ${VERSION} as v0 \\gset
${CREAR[que].como}
${CREAR[que].crea}
reset role;
${sesionDe(MICAELA)}
select concat_ws('|', (${VERSION} > :v0), (${CREAR[que].lee}));
rollback;`;
for (const que of Object.keys(CREAR)) {
  esperarValor(`C. alguien crea ${CREAR[que].dicho}: la integrante encuentra otra versión y la fila nueva`, correr(crearYLeer(que)), "t|1");
}

// ── D. Las pantallas de configuración que las escriben, por sus funciones de verdad ─────────────────────────────────────────────
{
  const comoFelipe = `set local request.jwt.claim.sub = '${FELIPE}';\nset local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';\nselect id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset\n`;
  const sube = (nombre, sql) =>
    esperarValor(`D. ${nombre} sube la versión`, correr(`${abrir(comoFelipe)}\nselect ${VERSION} as v0 \\gset\n${sql}\nselect (${VERSION} > :v0)::text;\nrollback;`), "true");
  sube("guardar el WhatsApp de la tienda (ubicaciones)", `select retail.guardar_whatsapp_tienda(:'tru', '987000111') \\gset`);
  sube("marcar el lugar de las dañadas (sububicaciones)", `select retail.definir_lugar_danadas(:'tru', 'perchero de la prueba') as _l \\gset`);
  sube("sumar un proveedor desde un gasto (proveedores)", `select retail.registrar_proveedor_de_gasto('ZZ Proveedor de la prueba de vocabularios', null) as _p \\gset`);
  sube(
    "cambiar las tallas de una categoría (categoria_tallas)",
    `select id as cat from retail.categorias where activo order by nombre limit 1 \\gset
select retail.actualizar_categoria_ejes(:'cat', array(select id from retail.tallas where activo and estado = 'aprobado' order by valor limit 2), null, null, null) \\gset`,
  );
}

// ── E. Ningún flujo caliente: caja, venta y stock no mueven la versión ──────────────────────────────────────────────────────────
{
  const r = correr(`${abrir()}
set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as piso from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'piso_venta' \\gset
select id as almacen from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'almacen_tienda' \\gset
-- Una prenda con 5 en el almacén de Trujillo (seed) y un piso de partida conocido para poder venderla.
select s.variante_id as prenda from retail.stock s where s.ubicacion_id = :'tru' and s.sububicacion_id = :'almacen' and s.cantidad >= 3 and s.cantidad_apartada = 0 order by s.variante_id limit 1 \\gset
select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'tru' and estado = 'abierta') c) as _cerro \\gset
select ${VERSION} as v0 \\gset
select retail.abrir_caja(:'tru', 100.00, 'prueba de vocabularios') as caja \\gset
select retail.mover_interno(:'tru', :'prenda', 2, :'almacen', :'piso', 'prueba de vocabularios', gen_random_uuid()) as _mov \\gset
select retail.registrar_venta(:'tru',
  jsonb_build_array(jsonb_build_object('variante_id', :'prenda', 'cantidad', 1, 'precio_unitario', retail.fn_precio_en_sede(:'prenda', :'tru'), 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', retail.fn_precio_en_sede(:'prenda', :'tru'))),
  null, gen_random_uuid()) as venta \\gset
select (select count(*) from (select retail.cerrar_caja(:'caja', 100.00)) c) as _cierre \\gset
select concat_ws('|', (${VERSION} = :v0),
  (select count(*) from retail.ventas where id = :'venta' and estado = 'completada'),
  (select count(*) from retail.cajas where id = :'caja' and estado = 'cerrada'),
  (select count(*) from retail.movimientos where variante_id = :'prenda' and ubicacion_id = :'tru' and created_at >= now()) >= 2);
rollback;`);
  esperarValor("E. abrir caja, mover del almacén al piso, vender y cerrar caja NO suben la versión (y sí se hicieron)", r, "t|1|1|t");
}

// ── F. Quién escribe cada tabla nueva: solo configuración y catálogo ────────────────────────────────────────────────────────────
// La lista se revisó función por función el 2026-12-22. Si esto sale en rojo por una función NUEVA: léela. Si es de venta, stock o caja,
// esa tabla NO puede llevar el disparador (subiría la versión en cada operación y refrescaría todas las pantallas abiertas): hay que
// sacar la escritura de ese flujo o quitarle el disparador y su lector a la tabla. Si es de configuración o de catálogo, súmala aquí.
const ESCRIBEN = {
  ubicaciones: ["fijar_cierre_carga_inicial", "guardar_hora_cierre_tienda", "guardar_metas_tienda", "guardar_whatsapp_tienda"],
  familias: [],
  sububicaciones: ["definir_lugar_danadas", "fn_cuarentena_del_taller"],
  proveedores: [
    "actualizar_proveedor", "cambiar_tipo_proveedor", "desactivar_proveedor", "guardar_cuentas_proveedor", "reactivar_proveedor",
    "registrar_proveedor", "registrar_proveedor_de_gasto", "registrar_proveedor_de_orden", "registrar_proveedor_de_recepcion",
  ],
  tejidos: ["marcar_tejido_que_se_nota"],
  patrones: [],
  categoria_tallas: ["actualizar_categoria_ejes"],
};
/** Las funciones de `retail` y `public` cuyo cuerpo (sin comentarios) escribe la tabla. Lo leído por texto: un `execute` armado a mano no se ve. */
const quienEscribe = (tabla) => `
select coalesce(string_agg(p.proname, ',' order by p.proname), '')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname in ('retail', 'public')
   and regexp_replace(regexp_replace(p.prosrc, '/\\*.*?\\*/', '', 'g'), '--[^\\n]*', '', 'g')
       ~* '(insert\\s+into|update|delete\\s+from|merge\\s+into|truncate(\\s+table)?)\\s+(only\\s+)?(retail\\.)?"?${tabla}"?(\\s|\\(|;|$)'`;
if (JSON.stringify(Object.keys(ESCRIBEN).sort()) !== JSON.stringify([...NUEVAS].sort())) {
  esperar("F. la lista de quién escribe cubre las tablas de la migración", false, `la migración suma ${NUEVAS.join(", ")} y la lista tiene ${Object.keys(ESCRIBEN).join(", ")}`);
} else {
  for (const tabla of NUEVAS) {
    const r = correr(`${abrir()}\n${quienEscribe(tabla)};\nrollback;`);
    esperarValor(`F. ${tabla}: la escriben solo ${ESCRIBEN[tabla].length ? ESCRIBEN[tabla].length + " funciones de configuración o catálogo" : "pantallas de catálogo (ninguna función)"}`, r, [...ESCRIBEN[tabla]].sort().join(","));
  }
}

// ── G. A nadie de más: las cuentas con acceso leen lo mismo; sin acceso, nada ───────────────────────────────────────────────────
const huella = (v) => `select '${v.tabla}:' || count(*) || ':' || md5(coalesce(string_agg(row_to_json(t)::text, '|' order by ${v.orden.map((c) => `t.${c}`).join(", ")}), '')) from (select ${v.columnas.join(", ")} from retail.${v.tabla}) t;`;
const leerComo = (uid) => `${sesionDe(uid)}${VOCABULARIOS.map(huella).join("\n")}\nselect 'puerta:' || (select count(*) from retail.fn_persona_actual_resumen() r where r.ubicacion_id is not null) || ':' || retail.fn_tiene_acceso_retail();\nreset role;`;
const CON_ACCESO = [["el líder", FELIPE], ["la integrante", MICAELA], ["la terminal", TERMINAL]];
const SIN_ACCESO = [["la cuenta de Dynamic sin retail", DE_DYNAMIC], ["la cuenta sin fila", SIN_FILA]];
/** Lo que lee cada cuenta: `{ tabla → "cuántas:md5", puerta → "filas:acceso" }`. `mutante` cambia algo antes de leer (los controles). */
function lecturas(mutante = "") {
  const r = correr(`${abrir(CUENTAS_DE_PRUEBA)}\n${mutante}\n${[...CON_ACCESO, ...SIN_ACCESO].map(([, uid]) => leerComo(uid)).join("\n")}\nrollback;`);
  if (!r.ok) return { error: r.mensaje };
  const lineas = r.salida.split("\n").filter((l) => /^[a-z_]+:/.test(l));
  const porCuenta = VOCABULARIOS.length + 1;
  return Object.fromEntries(
    [...CON_ACCESO, ...SIN_ACCESO].map(([nombre], k) => [nombre, Object.fromEntries(lineas.slice(k * porCuenta, (k + 1) * porCuenta).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)]))]),
  );
}
/** Las tablas en que alguna cuenta con acceso lee distinto que el líder. */
const distintas = (leido) => VOCABULARIOS.map((v) => v.tabla).filter((t) => CON_ACCESO.some(([nombre]) => leido[nombre][t] !== leido["el líder"][t]));
{
  const leido = lecturas();
  if (leido.error) esperar("G. cada cuenta lee los vocabularios con las columnas de la web", false, leido.error);
  else {
    const vacias = VOCABULARIOS.map((v) => v.tabla).filter((t) => leido["el líder"][t].startsWith("0:"));
    // Sin tejidos o sin tallas por categoría en el seed la comparación de esa tabla no muerde: se dice cuáles.
    esperar(`G. el líder lee filas de casi todas (${VOCABULARIOS.length - vacias.length} de ${VOCABULARIOS.length}${vacias.length ? `; vacías en esta base: ${vacias.join(", ")}` : ""})`, vacias.length <= 3, `vacías: ${vacias.join(", ")}`);
    esperar("G. el líder, la integrante y la terminal leen EXACTAMENTE las mismas filas de cada vocabulario", distintas(leido).length === 0, `distintas en: ${distintas(leido).join(", ")}`);
    for (const [nombre] of SIN_ACCESO) {
      const conFilas = VOCABULARIOS.map((v) => v.tabla).filter((t) => !leido[nombre][t].startsWith("0:"));
      esperar(`G. ${nombre} no lee ninguna fila de ningún vocabulario`, conFilas.length === 0, `lee filas de: ${conFilas.join(", ")}`);
    }
    const puertas = [...CON_ACCESO.map(([n]) => leido[n].puerta), ...SIN_ACCESO.map(([n]) => leido[n].puerta)].join(" ");
    esperar("G. quien pasa la puerta de la web tiene acceso a Retail, y quien no la pasa no lo tiene", puertas === "1:true 1:true 1:true 0:false 0:false", `puerta (filas con sede : acceso) → ${puertas}`);
  }
}

// ── H. Las políticas no miran la fila, y el orden de cada lectura es único ──────────────────────────────────────────────────────
const TABLAS_SQL = VOCABULARIOS.map((v) => `'${v.tabla}'`).join(", ");
// Una política de lectura sirve para la copia solo si pregunta por la CUENTA: «( SELECT retail.fn_algo() AS fn_algo)». Cualquier otra
// (una columna de la fila, una sede) hace que dos cuentas lean filas distintas. El «retail.» es opcional: Postgres lo omite al
// mostrar la política cuando el esquema está en el `search_path` (la migración lo pone).
const politicasQueMiranLaFila = `
select coalesce(string_agg(tablename || '.' || policyname, ',' order by tablename, policyname), '')
  from pg_policies
 where schemaname = 'retail' and tablename = any (array[${TABLAS_SQL}]) and cmd in ('SELECT', 'ALL')
   and (permissive <> 'PERMISSIVE' or qual !~ '^\\( SELECT (retail\\.)?fn_[a-z_]+\\(\\) AS fn_[a-z_]+\\)$')`;
const sinPoliticaDeEquipo = `
select coalesce(string_agg(t, ',' order by t), '')
  from unnest(array[${TABLAS_SQL}]) t
 where not exists (select 1 from pg_policies p where p.schemaname = 'retail' and p.tablename = t and p.cmd = 'SELECT'
                    and p.qual ~ '^\\( SELECT (retail\\.)?fn_tiene_acceso_retail\\(\\) AS fn_tiene_acceso_retail\\)$')
    or not (select c.relrowsecurity from pg_class c where c.oid = ('retail.' || t)::regclass)`;
{
  esperarValor("H. ninguna política de lectura de un vocabulario mira la fila ni es restrictiva", correr(`${abrir()}\n${politicasQueMiranLaFila};\nrollback;`), "");
  esperarValor("H. todas tienen RLS encendido y la política «solo el equipo» (fn_tiene_acceso_retail)", correr(`${abrir()}\n${sinPoliticaDeEquipo};\nrollback;`), "");
  const repetidas = VOCABULARIOS.map((v) => `select '${v.tabla}' where (select count(*) from retail.${v.tabla}) <> (select count(*) from (select distinct ${v.orden.join(", ")} from retail.${v.tabla}) d)`).join("\nunion all\n");
  esperarValor("H. el orden con que la web pagina cada vocabulario es único (no repite ni salta filas)", correr(`${abrir()}\nselect coalesce(string_agg(x, ','), '') from (${repetidas}) q(x);\nrollback;`), "");
}

// ── I. Controles: cada candado de arriba puede fallar ───────────────────────────────────────────────────────────────────────────
{
  // Con el disparador apagado, crear una sede NO sube la versión: el caso C tiene que verlo (da «f|1», no «t|1»).
  const r = correr(crearYLeer("sede", "alter table retail.ubicaciones disable trigger catalogo_version_cambio;"));
  esperarValor("I. control de C: con el disparador de `ubicaciones` apagado, la sede nueva NO cambia la versión (C saldría en rojo)", r, "f|1");

  // Una función inventada que escribe `ubicaciones` (como lo haría una venta que guardara un correlativo ahí).
  const f = correr(`${abrir()}
create function retail.zz_venta_que_toca_la_sede() returns void language sql as $f$ update retail.ubicaciones set nombre = nombre where false $f$;
${quienEscribe("ubicaciones")};
rollback;`);
  esperar("I. control de F: una función nueva que escribe `ubicaciones` aparece en la lista (F saldría en rojo)", f.ok && ultima(f).split(",").includes("zz_venta_que_toca_la_sede"), f.ok ? `dio «${ultima(f)}»` : f.mensaje);

  // Una política que depende de la CUENTA: la integrante deja de leer los colores y G lo nota.
  const g = lecturas(`alter policy colores_select on retail.colores using ((select retail.fn_es_lider()));`);
  esperar("I. control de G: si `colores` se leyera según la cuenta, la integrante ya no lee lo mismo que el líder (G saldría en rojo)", !g.error && distintas(g).includes("colores"), g.error ?? `distintas: ${distintas(g).join(", ") || "ninguna"}`);

  // Una política que mira la FILA: H la nombra.
  const h = correr(`${abrir()}\nalter policy colores_select on retail.colores using (activo);\n${politicasQueMiranLaFila};\nrollback;`);
  esperarValor("I. control de H: una política que mira la fila (`using (activo)`) queda nombrada (H saldría en rojo)", h, "colores.colores_select");
}

// ── J. Lo mismo que antes: lo que sale de la copia es lo que devolvían las consultas de cada pantalla ───────────────────────────
{
  // Filas con «Ñ», tildes, minúsculas y empates de `orden` (lo que un texto ordenado en JavaScript sacaría en otro lugar), una categoría
  // y una sede apagadas, una talla sin aprobar y otra desactivada colgadas de una categoría, un WhatsApp, una meta y un lugar de dañadas.
  const PREPARAR = `
set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
insert into retail.colores (codigo, nombre, familia_color, tipo, hex, orden) values
  ('ZZN', 'Ñandú de la prueba', 'tierra', 'solido', '#8a6f4d', 2000),
  ('ZZA', 'Ámbar de la prueba', 'amarillo', 'solido', '#ffbf00', 2000),
  ('ZZO', 'ocre de la prueba', 'tierra', 'solido', '#cc7722', 2000),
  ('ZZZ', 'Zafiro de la prueba', 'azul', 'solido', '#0f52ba', 2000);
update retail.colores set activo = false where codigo = 'ZZZ';
insert into retail.categorias (nombre, familia, prefijo) values ('Ñandutí de la prueba', 'indumentaria', 'ZZQ'), ('Árbol de la prueba', 'accesorios', 'ZZR');
update retail.categorias set activo = false where prefijo = 'ZZR';
insert into retail.tallas (valor) values ('ZZ-pendiente'), ('ZZ-apagada'), ('ZZ-buena');
update retail.tallas set estado = 'pendiente' where valor = 'ZZ-pendiente';
update retail.tallas set activo = false where valor = 'ZZ-apagada';
insert into retail.categoria_tallas (categoria_id, talla_id, habitual)
  select c.id, t.id, t.valor <> 'ZZ-apagada' from retail.categorias c, retail.tallas t where c.prefijo = 'ZZQ' and t.valor like 'ZZ-%';
insert into retail.ubicaciones (nombre, tipo, activo, meta_venta_diaria) values ('ZZ Sede cerrada de la prueba', 'tienda', false, 1234.5), ('Ñ Sede de la prueba', 'tienda', true, null);
update retail.ubicaciones set whatsapp_numero = '987000222', meta_venta_diaria = 1500 where nombre = 'Tienda Trujillo';
update retail.sububicaciones set lugar = '  perchero de la prueba ' where tipo = 'cuarentena' and ubicacion_id = (select id from retail.ubicaciones where nombre = 'Tienda Trujillo');
`;
  /** Una consulta como JSON en una línea con su etiqueta. `orden` va en el `json_agg`: el orden de un agregado sin él no está definido. */
  const json = (etiqueta, columnas, desde, orden) =>
    `select '${etiqueta}=' || coalesce(json_agg(row_to_json(t)${orden ? ` order by ${orden}` : ""}), '[]'::json)::text from (select ${columnas} from ${desde}) t;`;
  // Las consultas de ANTES, tal como las hacía cada pantalla (`.select(…).eq(…).order(…)` de supabase-js, traducido a SQL).
  const ANTES = [
    json("hoja.categorias", "id, nombre, prefijo, familia", "retail.categorias where activo", "t.nombre"), // prenda-sin-registrar-listas.ts
    json("hoja.tallas", "id, valor", "retail.tallas where activo and estado = 'aprobado'"),
    json("hoja.colores", "codigo, nombre, hex, familia_color, sinonimos, orden", "retail.colores where activo", "t.orden, t.nombre"),
    json("hoja.ejes", "ct.categoria_id, ct.habitual, ta.id, ta.valor", "retail.categoria_tallas ct join retail.tallas ta on ta.id = ct.talla_id where ta.activo and ta.estado = 'aprobado'"), // getEjesPorCategoria
    json("carta", "codigo, nombre, tipo, hex, componentes, activo", "retail.colores"), // vender/page.tsx y existencias-catalogo.ts
    json("familias.apagadas", "codigo", "retail.familias where entra_a_motores = false"), // vender/page.tsx
    json("sedes.activas", "id, nombre, tipo, activo, meta_venta_diaria, hora_cierre", "retail.ubicaciones where activo", "t.nombre"), // ubicaciones.ts y persona-actual.ts
    json("sedes.whatsapp", "id, whatsapp_numero", "retail.ubicaciones"), // vender/page.tsx
    json("subs", "ubicacion_id, id, nombre, tipo", "retail.sububicaciones", "t.ubicacion_id, t.nombre"), // sububicaciones.ts
    json("subs.lugar", "ubicacion_id, lugar", "retail.sububicaciones where tipo = 'cuarentena'"), // inventario-v2.ts
    // El control: los colores de la hoja, pero solo por nombre. Con los empates de `orden` de arriba, NO puede dar igual.
    json("control.colores", "codigo, nombre", "retail.colores where activo", "t.nombre"),
  ];
  const AHORA = VOCABULARIOS.map((v) => json(`copia.${v.tabla}`, v.columnas.join(", "), `retail.${v.tabla}`, v.orden.map((c) => `t.${c}`).join(", ")));
  const r = correr(`${abrir(PREPARAR)}\n${sesionDe(MICAELA)}${ANTES.join("\n")}\n${AHORA.join("\n")}\nrollback;`);
  if (!r.ok) esperar("J. las consultas de antes y la copia se leen como una integrante", false, r.mensaje);
  else {
    const leido = Object.fromEntries(r.salida.split("\n").filter((l) => /^[a-z_.]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), JSON.parse(l.slice(l.indexOf("=") + 1))]));
    const copia = (tabla) => leido[`copia.${tabla}`];
    const igual = (nombre, ahora, antes) => esperar(`J. ${nombre}`, JSON.stringify(ahora) === JSON.stringify(antes), `ahora: ${JSON.stringify(ahora).slice(0, 400)}\n    antes: ${JSON.stringify(antes).slice(0, 400)}`);
    /** Para lo que la consulta de antes no ordenaba (un mapa, un conjunto): las mismas filas, sin mirar el orden. */
    const sinOrden = (filas) => filas.map((f) => JSON.stringify(f)).sort();
    const elegir = (filas, campos) => filas.map((f) => Object.fromEntries(campos.map((c) => [c, f[c]])));

    igual("«Prenda sin registrar»: las categorías, en el mismo orden (con «Ñ» y tilde)", elegir(activas(copia("categorias")), ["id", "nombre", "prefijo", "familia"]), leido["hoja.categorias"]);
    igual("«Prenda sin registrar»: las tallas que se ofrecen", sinOrden(elegir(aprobadas(copia("tallas")), ["id", "valor"])), sinOrden(leido["hoja.tallas"]));
    const coloresDeLaHoja = elegir(enSuOrden(activas(copia("colores"))), ["codigo", "nombre", "hex", "familia_color", "sinonimos", "orden"]);
    igual("«Prenda sin registrar»: los colores, por su orden y a igual orden por nombre, como los ordena la base", coloresDeLaHoja, leido["hoja.colores"]);
    const ejesAhora = tallasPorCategoriaDe(copia("categoria_tallas"), copia("tallas"));
    const ejesAntes = { tallas: {}, habituales: {} };
    for (const f of leido["hoja.ejes"]) {
      (ejesAntes.tallas[f.categoria_id] ??= []).push({ id: f.id, texto: f.valor });
      if (f.habitual) (ejesAntes.habituales[f.categoria_id] ??= []).push(f.id);
    }
    const ordenados = (ejes) => ({
      tallas: Object.fromEntries(Object.keys(ejes.tallas).sort().map((c) => [c, sinOrden(ejes.tallas[c])])),
      habituales: Object.fromEntries(Object.keys(ejes.habituales).sort().map((c) => [c, [...ejes.habituales[c]].sort()])),
    });
    igual("las tallas de cada categoría y sus habituales (sin la talla pendiente ni la desactivada)", ordenados(ejesAhora), ordenados(ejesAntes));
    igual("la carta de colores de Vender y de Existencias", sinOrden(elegir(copia("colores"), ["codigo", "nombre", "tipo", "hex", "componentes", "activo"])), sinOrden(leido["carta"]));
    igual("las familias fuera de los motores («Agregar bolsa»)", copia("familias").filter((f) => !f.entra_a_motores).map((f) => f.codigo).sort(), leido["familias.apagadas"].map((f) => f.codigo).sort());
    igual("las sedes activas, por nombre (el selector, «dónde más hay», a quién pedir)", elegir(activas(copia("ubicaciones")), ["id", "nombre", "tipo", "activo", "meta_venta_diaria", "hora_cierre"]), leido["sedes.activas"]);
    igual(
      "las sedes activas con su meta como número (`sedesActivasDe`)",
      sedesActivasDe(copia("ubicaciones")),
      leido["sedes.activas"].map((u) => ({ id: u.id, nombre: u.nombre, tipo: u.tipo, activo: u.activo, metaVentaDiaria: u.meta_venta_diaria === null ? null : Number(u.meta_venta_diaria) })),
    );
    igual("el WhatsApp de cada sede (también de una cerrada)", sinOrden(elegir(copia("ubicaciones"), ["id", "whatsapp_numero"])), sinOrden(leido["sedes.whatsapp"]));
    const sedes = [...new Set(leido.subs.map((f) => f.ubicacion_id))];
    igual(
      `las sububicaciones de cada sede, por nombre (${sedes.length} sedes)`,
      sedes.map((id) => sububicacionesDe(copia("sububicaciones"), id)),
      sedes.map((id) => elegir(leido.subs.filter((f) => f.ubicacion_id === id), ["id", "nombre", "tipo"])),
    );
    igual(
      "el lugar de las dañadas de cada sede (sin espacios; null si no lo marcó)",
      leido["subs.lugar"].map((f) => lugarDeDanadasDe(copia("sububicaciones"), f.ubicacion_id)),
      leido["subs.lugar"].map((f) => f.lugar?.trim() || null),
    );
    const marcados = leido["subs.lugar"].filter((f) => f.lugar?.trim()).length;
    esperar("J. la comparación muerde: hay una sede cerrada, una talla sin aprobar, un lugar marcado y colores que empatan en `orden`",
      copia("ubicaciones").some((u) => !u.activo) && copia("tallas").some((t) => t.estado !== "aprobado") && marcados >= 1 && coloresDeLaHoja.filter((c) => c.orden === 2000).length >= 3,
      `sedes cerradas ${copia("ubicaciones").filter((u) => !u.activo).length}, lugares marcados ${marcados}, colores con orden 2000: ${coloresDeLaHoja.filter((c) => c.orden === 2000).length}`);
    // CONTROL: contra los colores ordenados solo por nombre, la lista de la hoja NO coincide (el orden importa y la comparación lo ve).
    esperar("I. control de J: los colores de la hoja NO son los de «solo por nombre» (J saldría en rojo si el orden se perdiera)",
      JSON.stringify(coloresDeLaHoja.map((c) => c.codigo)) !== JSON.stringify(leido["control.colores"].map((c) => c.codigo)),
      "la lista por su orden dio igual que la lista por nombre: el control no distingue nada");
  }
}

console.log(`\n${total - fallos}/${total} casos en verde${fallos ? ` — ${fallos} en rojo` : ""} (base: ${BASE})`);
process.exit(fallos ? 1 : 0);
