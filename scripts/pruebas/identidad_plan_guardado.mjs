#!/usr/bin/env node
/**
 * «Quién eres» y «qué puedes» con el plan guardado, y con las mismas respuestas (ADR-0755; migración 20261223002000).
 *
 * EL CAMBIO QUE VIGILA. Quince puertas de identidad y de permisos pasaron de `language sql` (Postgres 17 las vuelve a planificar en cada
 * llamada) a PL/pgSQL (guarda el plan por conexión), y ahora deciden con dos fichas internas (`fn_sesion_persona`, `fn_sesion_terminal`).
 * Son las puertas de 138 políticas y de casi toda función que guarda: si una respondiera distinto, alguien vería de más o se quedaría
 * afuera sin que nada avise.
 *
 * QUÉ PRUEBA
 *   1. MISMAS RESPUESTAS. Dentro de UNA transacción se pegan las quince funciones como estaban (`_antes_20261223002000.sql`), se le
 *      pregunta todo a cada cuenta, se pega la migración y se pregunta otra vez. Tiene que salir lo mismo, cuenta por cuenta y pregunta
 *      por pregunta: las quince puertas (`fn_ve_modulo` con cada módulo, uno que no existe, vacío y null; `fn_puede_operar_ubicacion` con
 *      cada sede, una que no existe y null; `fn_ubicacion_de_partida` con cada persona), las que no cambiaron pero viven de ellas
 *      (`fn_exigir_modulo`, `fn_exigir_tickets_de_sede`, `fn_actor_persona_id`, `fn_es_terminal`, `fn_capacidad_por_modulos`,
 *      `fn_mi_sede_de_partida` y cada `fn_puede_*()`), y lo que cada cuenta ve en cada tabla de retail con política (sus filas).
 *   2. EL PLAN GUARDADO NO RECUERDA A QUIÉN LE RESPONDIÓ. Todas las cuentas preguntan en la MISMA conexión, primero en un orden y
 *      después al revés: el plan que se guardó respondiéndole a una cuenta tiene que responderle bien a la siguiente.
 *   3. LA FORMA. Las quince son PL/pgSQL, `stable`, con su `search_path` y `security definer` (menos `fn_puede_operar_ubicacion`, que
 *      nunca lo llevó), y con la misma firma, lo mismo que devuelven, el mismo dueño, los mismos permisos y el mismo comentario que
 *      antes. Las fichas no las ejecuta nadie de afuera. Si una migración posterior recrea una de las quince en SQL desde un archivo
 *      viejo, sale en rojo (no daría error: volvería la lentitud).
 *   4. LA MIGRACIÓN. Se pega sobre los cuerpos de main y dos veces (el segundo pegado no cambia nada); acepta el cuerpo de producción
 *      de `fn_mi_persona_id` (sin comentarios); y aborta SIN tocar nada si una función tiene otro cuerpo, si le cambiaron los ajustes,
 *      si falta la regla «una cuenta, una terminal» de la que depende la ficha, o si el dueño de una puerta no podría ejecutar las
 *      fichas (esa puerta le daría error a todas las cuentas).
 *
 * LAS CUENTAS. Las de `mi_sesion.mjs` (admin, líder que no es Admin, líder sin sede, integrante, terminal de ventas, terminal
 * administrativa, rol personalizado, terminal desactivada, terminal de una sede cerrada, cuenta sin fila, sin sesión, persona cesada en
 * Dynamic, colaborador pendiente, rol archivado, rol «limitado como hoy», persona y terminal a la vez) y seis más que pisan las ramas
 * que esas no: líder y terminal a la vez, persona de Dynamic sin colaborador, líder cesado en Dynamic, líder con el alta pendiente,
 * Admin de Dynamic que aquí no es líder, y una terminal de otra tienda. Además se le quita un módulo al Líder de equipo y se marcan un
 * módulo «solo del líder» y otro «no delegable», para que `fn_ve_modulo` pase por todas sus ramas.
 *
 * CONTROLES (que muerda). Con una ficha rota a propósito (todos son líderes) la comparación sale en rojo en las cuentas que no lo
 * son, y solo en esas; con «¿es líder?» marcada `immutable` (Postgres congela su respuesta dentro del plan de quien la llama: justo el
 * error que el punto 2 busca), sale en rojo en las cuentas que preguntan después de la primera.
 *
 * CÓMO. Mismo patrón que `mi_sesion.mjs`: todo dentro de transacciones con ROLLBACK (las cuentas se crean adentro y desaparecen); la
 * sesión se simula con `set local request.jwt.claims` y `set local role authenticated`.
 *
 * USO
 *   pnpm pruebas:identidad-plan-guardado                 → contra la base `postgres` del stack local
 *   pnpm pruebas:identidad-plan-guardado --base cayla_x  → contra otra base del mismo contenedor
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const AQUI = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const MIGRACION = readFileSync(join(AQUI, "..", "..", "supabase", "migrations", "20261223002000_identidad_con_el_plan_guardado.sql"), "utf8");
const ANTES = readFileSync(join(AQUI, "_antes_20261223002000.sql"), "utf8");

// Cada sesión lleva un tope de 120 s por sentencia: si algo se cuelga, la prueba falla en vez de trabar la base de todos.
function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: `set statement_timeout = '120s';\n${sql}`, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }
  );
}

// Las quince funciones y sus md5, leídos del candado de la migración: una sola lista, la del archivo que se pega.
const QUINCE = [...MIGRACION.matchAll(/\('(retail\.fn_[a-z_]+\([a-z, ]*\))',\s*'([0-9a-f]{32})',\s*(null|'[0-9a-f]{32}'),\s*'([0-9a-f]{32})',\s*(true|false)\)/g)].map(
  (m) => ({ firma: m[1], md5Main: m[2], md5Produccion: m[3] === "null" ? null : m[3].slice(1, -1), md5Nuevo: m[4], definer: m[5] === "true" })
);
if (QUINCE.length !== 15) throw new Error(`Esperaba quince funciones en el candado de la migración y leí ${QUINCE.length}: ¿cambió su forma?`);
const FICHAS = ["retail.fn_sesion_persona()", "retail.fn_sesion_terminal()"];
// Las firmas se escriben a mano en cada consulta: `regprocedure::text` las muestra con o sin esquema según el search_path.
const valores = (firmas) => `(values ${firmas.map((f) => `('${f}')`).join(", ")}) as f(firma)`;

// ---------------------------------------------------------------------------------------------------------------------------------
// Las cuentas
// ---------------------------------------------------------------------------------------------------------------------------------
// Seed local: Felipe y Sandra (Admin y Líder), Micaela (integrante de Trujillo). Las demás se crean dentro de la transacción.
const SEED = {
  felipe: "22222222-2222-4222-8222-000000000001",
  micaela: "22222222-2222-4222-8222-000000000003",
  sandra: "22222222-2222-4222-8222-000000000005",
};
const id = (n) => `66666666-6666-4666-8666-0000000000${n}`;
const NUEVAS = {
  terminalVentas: id("01"),
  terminalAdmin: id("02"),
  terminalApagada: id("03"),
  terminalSedeCerrada: id("04"),
  rolPropio: id("05"),
  liderSinAdmin: id("06"),
  liderSinSede: id("07"),
  sinFila: id("08"),
  cesada: id("09"),
  pendiente: id("10"),
  rolArchivado: id("11"),
  rolLimitado: id("12"),
  personaYTerminal: id("13"),
  liderYTerminal: id("14"),
  soloDynamic: id("15"),
  liderCesado: id("16"),
  liderPendiente: id("17"),
  adminQueNoEsLider: id("18"),
  terminalLima: id("19"),
};

const authUser = (uid, correo) =>
  `insert into auth.users (id, aud, role, email) values ('${uid}', 'authenticated', 'authenticated', '${correo}');`;
const correoDe = (nombre) => `${nombre.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-")}@prueba-identidad.local`;
const personaDynamic = (uid, { nombre, rolDynamic = "integrante", estado = "activo", sinSede = false }) => `
${authUser(uid, correoDe(nombre))}
insert into public.personas (id, auth_user_id, nombres, apellidos, rol, estado, sede_base_id)
  values ('${uid}', '${uid}', '${nombre}', 'Prueba', '${rolDynamic}', '${estado}',
          ${sinSede ? "(select sede_sin_tienda from ids)" : "(select u.sede_dynamic_id from retail.ubicaciones u where u.id = (select tru from ids))"});`;
// Una persona de Dynamic con su colaborador de retail. `rolDynamic` es `public.personas.rol` (decide el Admin); `rolRetail`, el nivel.
const persona = (uid, { rolRetail = "colaborador", estadoRetail = "activo", rolId = null, sinSede = false, ...dynamic }) => `
${personaDynamic(uid, { sinSede, ...dynamic })}
insert into retail.colaboradores (persona_id, rol, estado, ubicacion_asignada_id, rol_id)
  values ('${uid}', '${rolRetail}', '${estadoRetail}', ${sinSede ? "null" : "(select tru from ids)"},
          coalesce(${rolId ?? "null"}, ${rolRetail === "lider" ? "(select r_lider from ids)" : "(select r_integ from ids)"}));`;
// El id de la terminal va fijo (el de su cuenta con otro prefijo): `fn_terminal_actual` lo devuelve, y los controles comparan
// respuestas de dos transacciones distintas.
const terminal = (uid, nombre, rol, { activo = true, sede = "tru", sinCuenta = false } = {}) => `
${sinCuenta ? "" : authUser(uid, correoDe(nombre))}
insert into retail.terminales (id, ubicacion_id, nombre, rol_id, auth_user_id, activo)
  select '${uid.replace(/^6{8}/, "77777777")}', ${sede}, '${nombre}', ${rol}, '${uid}', ${activo} from ids;`;

const CUENTAS = [
  ["admin (Felipe)", SEED.felipe],
  ["admin (Sandra)", SEED.sandra],
  ["integrante (Micaela)", SEED.micaela],
  ["terminal de ventas", NUEVAS.terminalVentas],
  ["terminal administrativa", NUEVAS.terminalAdmin],
  ["rol personalizado (Lucía)", NUEVAS.rolPropio],
  ["líder que no es Admin", NUEVAS.liderSinAdmin],
  ["líder sin sede asignada", NUEVAS.liderSinSede],
  ["terminal desactivada", NUEVAS.terminalApagada],
  ["terminal de una sede cerrada", NUEVAS.terminalSedeCerrada],
  ["cuenta sin fila", NUEVAS.sinFila],
  ["persona cesada en Dynamic", NUEVAS.cesada],
  ["colaborador pendiente de aprobación", NUEVAS.pendiente],
  ["rol archivado", NUEVAS.rolArchivado],
  ["rol limitado como hoy", NUEVAS.rolLimitado],
  ["persona y terminal a la vez", NUEVAS.personaYTerminal],
  ["sin sesión", null],
  ["líder y terminal a la vez", NUEVAS.liderYTerminal],
  ["persona de Dynamic sin colaborador", NUEVAS.soloDynamic],
  ["líder cesado en Dynamic", NUEVAS.liderCesado],
  ["líder con el alta pendiente", NUEVAS.liderPendiente],
  ["Admin de Dynamic que aquí no es líder", NUEVAS.adminQueNoEsLider],
  ["terminal de ventas de otra tienda", NUEVAS.terminalLima],
];

// Ayudantes de la transacción y las cuentas. Las listas (`claves`, `sedes`, `gente`, `tablas`) se arman una vez, como el dueño, y
// sirven para preguntar lo mismo antes y después.
const PRELUDIO = `
set local search_path = retail, public, extensions;
create temp table ids on commit drop as
  select (select id from retail.ubicaciones where nombre = 'Tienda Trujillo') as tru,
         (select id from retail.ubicaciones where nombre = 'Tienda Lima') as lim,
         retail.fn_rol_por_clave('lider') as r_lider,
         retail.fn_rol_por_clave('integrante') as r_integ,
         retail.fn_rol_por_clave('terminal_ventas') as r_tv,
         retail.fn_rol_por_clave('terminal_administrativa') as r_ta;
-- Una sede cerrada (para la terminal que vive en ella) y tres roles propios: uno de 5 módulos, uno archivado y uno limitado.
-- Una terminal solo nace en una tienda activa: la sede se cierra después de crearla (más abajo).
insert into retail.ubicaciones (id, nombre, tipo, activo) values ('${id("31")}', 'Sede cerrada (prueba identidad)', 'tienda', true);
insert into public.sedes (codigo, nombre) values ('ZZI', 'Sede sin tienda (prueba identidad)');
alter table ids add column cerrada uuid, add column sede_sin_tienda uuid;
update ids set cerrada = (select id from retail.ubicaciones where nombre = 'Sede cerrada (prueba identidad)'),
               sede_sin_tienda = (select id from public.sedes where codigo = 'ZZI');
insert into retail.roles (id, nombre, descripcion) values
  ('${id("21")}', 'Prueba identidad: ventas y stock', 'Rol propio de 5 módulos'),
  ('${id("22")}', 'Prueba identidad: archivado', 'Rol archivado'),
  ('${id("23")}', 'Prueba identidad: limitado', 'Rol limitado como hoy');
insert into retail.rol_modulos (rol_id, modulo)
  select r, m from unnest(array['${id("21")}', '${id("22")}', '${id("23")}']::uuid[]) r,
                   unnest(array['inicio', 'vender', 'caja', 'existencias', 'productos']) m
   where exists (select 1 from retail.modulos where clave = m);
update retail.roles set archivado_at = now() where id = '${id("22")}';
update retail.roles set limitado_como_hoy = true where id = '${id("23")}';
update retail.roles set pantalla_principal = 'vender' where id = '${id("21")}';
-- Lo que se le quitó al Líder de equipo: CAYLA Global, que es del Admin (el Admin lo sigue viendo), y Vender, que no lo es (el
-- líder lo pierde; si además es una terminal con Vender en su rol, lo ve por su rol).
insert into retail.lider_modulos_ocultos (modulo)
  select m from unnest(array['cayla_global', 'vender']) m where exists (select 1 from retail.modulos where clave = m)
  on conflict do nothing;
-- Dos módulos que un rol no puede dar aunque los tenga marcados: uno «solo del líder» (que por regla de la tabla tampoco es
-- delegable) y uno «no delegable» a secas.
update retail.modulos set solo_lider = true, delegable = false where clave = 'caja';
update retail.modulos set delegable = false where clave = 'existencias';
update public.personas set rol = 'admin' where auth_user_id in ('${SEED.felipe}', '${SEED.sandra}');
update public.personas set rol = 'integrante' where auth_user_id = '${SEED.micaela}';
${terminal(NUEVAS.terminalVentas, "Terminal Ventas TRU identidad", "r_tv")}
${terminal(NUEVAS.terminalAdmin, "Terminal Administrativa TRU identidad", "r_ta")}
${terminal(NUEVAS.terminalApagada, "Terminal apagada TRU identidad", "r_tv", { activo: false })}
${terminal(NUEVAS.terminalSedeCerrada, "Terminal de sede cerrada identidad", "r_tv", { sede: "cerrada" })}
${terminal(NUEVAS.terminalLima, "Terminal Ventas LIM identidad", "r_tv", { sede: "lim" })}
update retail.ubicaciones set activo = false where id = (select cerrada from ids);
${persona(NUEVAS.rolPropio, { nombre: "Lucía", rolId: `'${id("21")}'::uuid` })}
${persona(NUEVAS.liderSinAdmin, { nombre: "Líder sin admin", rolRetail: "lider" })}
${persona(NUEVAS.liderSinSede, { nombre: "Líder sin sede", rolRetail: "lider", rolDynamic: "admin", sinSede: true })}
${authUser(NUEVAS.sinFila, "sin-fila@prueba-identidad.local")}
${persona(NUEVAS.cesada, { nombre: "Cesada", estado: "cesado" })}
${persona(NUEVAS.pendiente, { nombre: "Pendiente", estadoRetail: "pendiente_aprobacion", rolId: `'${id("21")}'::uuid` })}
${persona(NUEVAS.rolArchivado, { nombre: "Archivado", rolId: `'${id("22")}'::uuid` })}
${persona(NUEVAS.rolLimitado, { nombre: "Limitado", rolId: `'${id("23")}'::uuid` })}
${persona(NUEVAS.personaYTerminal, { nombre: "Persona y terminal" })}
${terminal(NUEVAS.personaYTerminal, "Terminal de una persona identidad", "r_tv", { sinCuenta: true })}
${persona(NUEVAS.liderYTerminal, { nombre: "Líder y terminal", rolRetail: "lider" })}
${terminal(NUEVAS.liderYTerminal, "Terminal de una líder identidad", "r_tv", { sinCuenta: true })}
${personaDynamic(NUEVAS.soloDynamic, { nombre: "Solo Dynamic" })}
${persona(NUEVAS.liderCesado, { nombre: "Líder cesado", rolRetail: "lider", rolDynamic: "admin", estado: "cesado" })}
${persona(NUEVAS.liderPendiente, { nombre: "Líder pendiente", rolRetail: "lider", rolDynamic: "admin", estadoRetail: "pendiente_aprobacion" })}
${persona(NUEVAS.adminQueNoEsLider, { nombre: "Admin que no es líder", rolDynamic: "admin" })}

-- Lo que se pregunta, armado una vez: cada módulo (más uno que no existe, vacío y null), cada sede (más una que no existe y null),
-- cada persona (más una que no existe y null) y cada tabla de retail con política.
create temp table claves on commit drop as
  select clave as etiqueta, clave from retail.modulos
  union all select '(no existe)', 'modulo_que_no_existe' union all select '(vacío)', '' union all select '(null)', null;
create temp table sedes on commit drop as
  select nombre as etiqueta, id from retail.ubicaciones
  union all select '(no existe)', '00000000-0000-4000-8000-0000000000aa'::uuid union all select '(null)', null;
create temp table gente on commit drop as
  select id::text as etiqueta, id from public.personas
  union all select '(no existe)', '00000000-0000-4000-8000-0000000000bb'::uuid union all select '(null)', null;
create temp table tablas on commit drop as
  select c.relname::text as tabla from pg_class c
   where c.relnamespace = 'retail'::regnamespace and c.relkind = 'r' and c.relrowsecurity
     and exists (select 1 from pg_policy p where p.polrelid = c.oid);
grant select on claves, sedes, gente, tablas to authenticated;

-- Una llamada que puede rechazar: su respuesta, o el código y la pista del error (lo que la web lee).
create function pg_temp.respuesta(p_sql text) returns jsonb language plpgsql as $f$
declare v jsonb; v_estado text; v_pista text; v_msg text;
begin
  execute p_sql into v;
  return jsonb_build_object('da', v);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_pista = pg_exception_hint, v_msg = message_text;
  return jsonb_build_object('error', v_estado, 'pista', v_pista, 'mensaje', v_msg);
end $f$;
-- Cada «¿puede…?» sin argumentos que la cuenta puede llamar.
create function pg_temp.puede() returns jsonb language plpgsql as $f$
declare r record; v boolean; v_todo jsonb := '{}'::jsonb;
begin
  for r in select p.proname from pg_proc p
            where p.pronamespace = 'retail'::regnamespace and p.proname like 'fn\\_puede\\_%' and p.pronargs = 0
              and p.prorettype = 'boolean'::regtype and has_function_privilege(p.oid, 'execute')
            order by p.proname loop
    execute format('select retail.%I()', r.proname) into v;
    v_todo := v_todo || jsonb_build_object(r.proname, v);
  end loop;
  return v_todo;
end $f$;
-- Cuántas filas ve la cuenta en cada tabla de retail con política (si la lectura rechaza, el código del error).
create function pg_temp.filas() returns jsonb language plpgsql as $f$
declare r record; v jsonb; v_todo jsonb := '{}'::jsonb;
begin
  for r in select tabla from pg_temp.tablas order by tabla loop
    begin
      execute format('select to_jsonb(count(*)) from retail.%I', r.tabla) into v;
    exception when others then
      v := to_jsonb('error ' || sqlstate);
    end;
    v_todo := v_todo || jsonb_build_object(r.tabla, v);
  end loop;
  return v_todo;
end $f$;
grant execute on function pg_temp.respuesta(text), pg_temp.puede(), pg_temp.filas() to authenticated;
`;

const sesionDe = (uid) =>
  uid
    ? `set local request.jwt.claim.sub = '${uid}';\nset local request.jwt.claims = '{"sub":"${uid}","role":"authenticated"}';\n`
    : `set local request.jwt.claim.sub = '';\nset local request.jwt.claims = '';\n`;

// Los módulos en un orden fijo: la web no usa el orden (los lee como conjunto, `leerModulos`), y así la comparación no depende del
// plan que elija Postgres. Mismo criterio que `mi_sesion.mjs`.
const MODULOS_ORDENADOS = (expr) =>
  `coalesce((select jsonb_agg(x order by x->>'clave', x->>'completo') from jsonb_array_elements(${expr}) x), '[]'::jsonb)`;

// Lo que pregunta la cuenta (como `authenticated`, con las políticas de verdad).
const COMO_LA_CUENTA = `jsonb_build_object(
  'fn_es_lider', retail.fn_es_lider(),
  'fn_es_admin', retail.fn_es_admin(),
  'fn_mi_rol_id', retail.fn_mi_rol_id(),
  'fn_terminal_actual', coalesce((select jsonb_agg(to_jsonb(t)) from retail.fn_terminal_actual() t), '[]'::jsonb),
  'fn_mi_persona_id', retail.fn_mi_persona_id(),
  'fn_mi_terminal', retail.fn_mi_terminal(),
  'fn_persona_actual_resumen', coalesce((select jsonb_agg(to_jsonb(r)) from retail.fn_persona_actual_resumen() r), '[]'::jsonb),
  'fn_mi_pantalla_principal', retail.fn_mi_pantalla_principal(),
  'fn_tiene_acceso_retail', retail.fn_tiene_acceso_retail(),
  'fn_ubicacion_actual_persona', retail.fn_ubicacion_actual_persona(),
  'fn_mis_modulos', coalesce((select jsonb_agg(jsonb_build_object('clave', m.clave, 'completo', m.completo) order by m.clave, m.completo)
                                from retail.fn_mis_modulos() m), '[]'::jsonb),
  'fn_mi_sesion', (select s || jsonb_build_object('modulos', ${MODULOS_ORDENADOS("s->'modulos'")}) from retail.fn_mi_sesion() s),
  'fn_ve_modulo', (select jsonb_object_agg(k.etiqueta, retail.fn_ve_modulo(k.clave)) from pg_temp.claves k),
  'fn_puede_operar_ubicacion', (select jsonb_object_agg(u.etiqueta, retail.fn_puede_operar_ubicacion(u.id)) from pg_temp.sedes u),
  'fn_mi_sede_de_partida (no cambió)', retail.fn_mi_sede_de_partida(),
  'fn_es_terminal (no cambió)', jsonb_build_array(retail.fn_es_terminal(), retail.fn_es_terminal('ventas'), retail.fn_es_terminal('administrativa')),
  'fn_capacidad_por_modulos (no cambió)', jsonb_build_array(retail.fn_capacidad_por_modulos(array['vender']), retail.fn_capacidad_por_modulos(array['caja', 'existencias']), retail.fn_capacidad_por_modulos(array['productos', 'atributos'])),
  'fn_actor_persona_id(false) (no cambió)', pg_temp.respuesta('select to_jsonb(retail.fn_actor_persona_id(false))'),
  'fn_puede_* (no cambiaron)', pg_temp.puede())`;
// Lo que la cuenta ve en cada tabla de retail con política: las políticas son el mayor cliente de estas puertas.
const LO_QUE_VE = `jsonb_build_object('filas que ve en cada tabla', pg_temp.filas())`;
// Lo que solo corre dentro de otra función `security definer` (como su dueño, con la sesión de la cuenta).
const COMO_EL_DUENO = `jsonb_build_object(
  'fn_ubicacion_de_partida', (select jsonb_object_agg(g.etiqueta, retail.fn_ubicacion_de_partida(g.id)) from pg_temp.gente g),
  'fn_exigir_modulo (no cambió)', (select jsonb_object_agg(k.etiqueta, pg_temp.respuesta(format('select to_jsonb(retail.fn_exigir_modulo(%L)::text)', k.clave))) from pg_temp.claves k),
  'fn_exigir_tickets_de_sede (no cambió)', (select jsonb_object_agg(u.etiqueta, pg_temp.respuesta(format('select to_jsonb(retail.fn_exigir_tickets_de_sede(%L)::text)', u.id))) from pg_temp.sedes u))`;

const MARCA = "@@respuestas@@";
/** Una pasada: cada cuenta, en el orden dado, pregunta todo. Líneas `MARCA|etiqueta|k|json`, que `leer` junta por cuenta. */
const pasada = (etiqueta, orden, { conFilas = true } = {}) =>
  orden
    .map(
      (k) => `${sesionDe(CUENTAS[k][1])}set local role authenticated;
select '${MARCA}|${etiqueta}|${k}|' || (${COMO_LA_CUENTA})::text;
${conFilas ? `select '${MARCA}|${etiqueta}|${k}|' || (${LO_QUE_VE})::text;` : ""}
reset role;
select '${MARCA}|${etiqueta}|${k}|' || (${COMO_EL_DUENO})::text;`
    )
    .join("\n");
const EN_ORDEN = CUENTAS.map((_, k) => k);
const AL_REVES = [...EN_ORDEN].reverse();

/** Las respuestas de una pasada, por cuenta: las dos líneas de cada cuenta juntas en un objeto. */
function leer(salida, etiqueta) {
  const porCuenta = new Map();
  for (const linea of salida.split("\n")) {
    if (!linea.startsWith(`${MARCA}|${etiqueta}|`)) continue;
    const resto = linea.slice(MARCA.length + etiqueta.length + 2);
    const corte = resto.indexOf("|");
    const k = Number(resto.slice(0, corte));
    porCuenta.set(k, { ...(porCuenta.get(k) ?? {}), ...JSON.parse(resto.slice(corte + 1)) });
  }
  return porCuenta;
}
const igual = (a, b) => JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b));
function ordenado(x) {
  if (Array.isArray(x)) return x.map(ordenado);
  if (x && typeof x === "object") return Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordenado(x[k])]));
  return x;
}
/** Las preguntas en que dos pasadas difieren, por cuenta: `[[nombre de la cuenta, [pregunta, …]], …]`. */
function diferencias(antes, despues) {
  const fuera = [];
  CUENTAS.forEach(([nombre], k) => {
    const a = antes.get(k);
    const d = despues.get(k);
    if (!a || !d) {
      fuera.push([nombre, ["(sin respuesta)"]]);
      return;
    }
    // Solo lo que la segunda pasada preguntó (los controles no cuentan filas).
    const preguntas = Object.keys(d).filter((p) => !igual(a[p], d[p]));
    if (preguntas.length) fuera.push([nombre, preguntas]);
  });
  return fuera;
}
const detalle = (difs, antes, despues) =>
  difs
    .slice(0, 6)
    .map(([nombre, preguntas]) => {
      const k = CUENTAS.findIndex(([n]) => n === nombre);
      const p = preguntas[0];
      const corto = (x) => JSON.stringify(x)?.slice(0, 300);
      return `${nombre}: ${preguntas.join(", ")}\n      antes:   ${corto(antes.get(k)?.[p])}\n      después: ${corto(despues.get(k)?.[p])}`;
    })
    .join("\n    ");

let fallas = 0;
let casos = 0;
const bien = (nombre) => {
  casos++;
  console.log(`✓ ${nombre}`);
};
const mal = (nombre, texto) => {
  casos++;
  fallas++;
  console.log(`✗ ${nombre}\n    ${texto}`);
};
const errorDe = (e) => (e.stderr ?? e.message ?? "").split("\n").find((l) => l.includes("ERROR")) ?? e.message;

// Lo que `create or replace` no debe cambiar (y lo que este archivo vuelve a escribir igual): una línea por función.
const FORMA = (firmas) => `
select '@@forma@@|' || f.firma || '|' || l.lanname || '|' || concat_ws(';',
         p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), '-'), pg_get_function_result(p.oid),
         pg_get_function_arguments(p.oid), pg_get_userbyid(p.proowner), coalesce(p.proacl::text, 'default'), p.procost, p.prorows,
         p.proparallel, p.proisstrict, p.proleakproof, coalesce(md5(obj_description(p.oid, 'pg_proc')), 'sin comentario'))
  from ${valores(firmas)} join pg_proc p on p.oid = to_regprocedure(f.firma) join pg_language l on l.oid = p.prolang
 order by 1;`;
const leerForma = (salida, desde, hasta) => {
  const trozo = salida.slice(salida.indexOf(desde), salida.indexOf(hasta));
  return new Map(
    trozo
      .split("\n")
      .filter((l) => l.startsWith("@@forma@@|"))
      .map((l) => l.split("|"))
      .map(([, firma, lenguaje, ...resto]) => [firma, { lenguaje, resto: resto.join("|") }])
  );
};
const MD5S = (firmas) =>
  `select '@@md5@@|' || string_agg(f.firma || '=' || md5(p.prosrc), ';' order by f.firma) from ${valores(firmas)} join pg_proc p on p.oid = to_regprocedure(f.firma);`;
const leerMd5 = (salida, n) => {
  const linea = salida.split("\n").filter((l) => l.startsWith("@@md5@@|"))[n];
  return new Map((linea ?? "").slice(8).split(";").map((par) => par.split("=")));
};
const firmas = QUINCE.map((f) => f.firma);

// ---------------------------------------------------------------------------------------------------------------------------------
// 1 a 3. La escena principal: como está la base → las de antes → la migración → la migración otra vez.
// ---------------------------------------------------------------------------------------------------------------------------------
let antes = null;
{
  let salida;
  try {
    salida = psql(`
begin;
${PRELUDIO}
select '@@hito@@|viva';
${FORMA(firmas)}
reset role;
${ANTES}
set local search_path = retail, public, extensions;
select '@@hito@@|antes';
${MD5S(firmas)}
${FORMA(firmas)}
${pasada("antes", EN_ORDEN)}
reset role;
${MIGRACION}
set local search_path = retail, public, extensions;
select '@@hito@@|ahora';
${MD5S(firmas)}
${FORMA([...firmas, ...FICHAS])}
select '@@permisos@@|' || string_agg(f || '=' || concat_ws(',', has_function_privilege('public', f, 'execute'), has_function_privilege('anon', f, 'execute'),
         has_function_privilege('authenticated', f, 'execute'), has_function_privilege('service_role', f, 'execute'),
         coalesce(obj_description(f::regprocedure, 'pg_proc'), '') like '[ficha de identidad]%'), ' ' order by f)
  from unnest(array[${FICHAS.map((f) => `'${f}'`).join(", ")}]) f;
select '@@regla@@|' || md5(p.prosrc) || '|' || l.lanname || '|' || p.prosecdef || '|' || coalesce(array_to_string(p.proconfig, ','), '-')
  from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'retail.fn_modulos_de(boolean,boolean,uuid)'::regprocedure;
${pasada("ahora", EN_ORDEN)}
reset role;
${MIGRACION}
set local search_path = retail, public, extensions;
select '@@hito@@|otra vez';
${MD5S(firmas)}
${pasada("al revés", AL_REVES)}
select '@@hito@@|fin';
rollback;`);
  } catch (e) {
    mal("la escena principal corre (las de antes, la migración, la migración otra vez)", errorDe(e));
  }

  if (salida) {
    // 3. La forma, primero como está la base hoy: si una migración posterior recreó una en SQL, se ve aquí.
    const viva = leerForma(salida, "@@hito@@|viva", "@@hito@@|antes");
    const noPl = firmas.filter((f) => viva.get(f)?.lenguaje !== "plpgsql");
    if (!noPl.length) bien("las quince puertas son PL/pgSQL en esta base (ninguna migración posterior las devolvió a SQL)");
    else mal("las quince puertas son PL/pgSQL en esta base", `no lo son: ${noPl.join(", ")}. Una función SQL se vuelve a planificar en cada llamada (ADR-0755).`);

    // 4a. El archivo de «antes» deja los cuerpos de main: los md5 que el candado de la migración llama «de main».
    const md5Antes = leerMd5(salida, 0);
    const distintos = QUINCE.filter((f) => md5Antes.get(f.firma) !== f.md5Main);
    if (!distintos.length) bien("_antes_20261223002000.sql deja las quince con el cuerpo de main (los md5 del candado)");
    else mal("_antes_20261223002000.sql deja las quince con el cuerpo de main", distintos.map((f) => `${f.firma}: ${md5Antes.get(f.firma)} ≠ ${f.md5Main}`).join("; "));

    // 4b. La migración se pegó sobre los cuerpos de main, y dos veces: el segundo pegado no cambia nada, y el candado conoce su md5.
    const md5Ahora = leerMd5(salida, 1);
    const md5OtraVez = leerMd5(salida, 2);
    const cambio = firmas.filter((f) => md5Ahora.get(f) !== md5OtraVez.get(f));
    const sinCambiar = firmas.filter((f) => md5Ahora.get(f) === md5Antes.get(f));
    if (!cambio.length && !sinCambiar.length) bien("la migración se pega sobre los cuerpos de main y otra vez sobre los suyos: el segundo pegado no cambia nada");
    else mal("la migración se pega dos veces sin cambiar nada", `cambiaron al segundo pegado: ${cambio.join(", ") || "ninguna"}; no cambiaron al primero: ${sinCambiar.join(", ") || "ninguna"}`);
    const desconocidos = QUINCE.filter((f) => md5Ahora.get(f.firma) !== f.md5Nuevo);
    if (!desconocidos.length) bien("el candado de la migración lleva el md5 de cada cuerpo nuevo (el que deja ella misma)");
    else mal("el candado de la migración lleva el md5 de cada cuerpo nuevo", desconocidos.map((f) => `${f.firma}: deja ${md5Ahora.get(f.firma)}, el candado dice ${f.md5Nuevo}`).join("; "));

    // 3. La forma después: PL/pgSQL, y todo lo demás como antes.
    const formaAntes = leerForma(salida, "@@hito@@|antes", "@@hito@@|ahora");
    const formaAhora = leerForma(salida, "@@hito@@|ahora", "@@hito@@|otra vez");
    const malLenguaje = [...firmas, ...FICHAS].filter((f) => formaAhora.get(f)?.lenguaje !== "plpgsql");
    const eraSql = firmas.filter((f) => formaAntes.get(f)?.lenguaje !== "sql");
    if (!malLenguaje.length && !eraSql.length) bien("antes las quince eran SQL; ahora ellas y las dos fichas son PL/pgSQL");
    else mal("antes las quince eran SQL; ahora ellas y las dos fichas son PL/pgSQL", `no quedaron PL/pgSQL: ${malLenguaje.join(", ") || "ninguna"}; no eran SQL: ${eraSql.join(", ") || "ninguna"}`);
    const otraForma = firmas.filter((f) => formaAntes.get(f)?.resto !== formaAhora.get(f)?.resto);
    if (!otraForma.length)
      bien("cada una conserva security definer, stable, su search_path, lo que devuelve, sus argumentos, su dueño, sus permisos, su costo y su comentario");
    else mal("cada una conserva sus ajustes, su firma, su dueño, sus permisos y su comentario", otraForma.map((f) => `${f}\n      antes:   ${formaAntes.get(f)?.resto}\n      después: ${formaAhora.get(f)?.resto}`).join("\n    "));
    const definers = QUINCE.filter((f) => formaAhora.get(f.firma)?.resto.split(";")[0] !== (f.definer ? "t" : "f"));
    if (!definers.length) bien("catorce llevan security definer y fn_puede_operar_ubicacion sigue sin él (corre con quien la llama)");
    else mal("security definer donde estaba y solo ahí", definers.map((f) => f.firma).join(", "));

    const permisos = salida.split("\n").find((l) => l.startsWith("@@permisos@@|"))?.slice(13) ?? "";
    if (permisos === FICHAS.map((f) => `${f}=f,f,f,f,t`).sort().join(" ")) bien("las dos fichas no las ejecuta nadie de afuera (ni public, anon, authenticated ni service_role) y llevan su marca");
    else mal("las dos fichas no las ejecuta nadie de afuera y llevan su marca", `obtenido: ${permisos}`);
    const regla = salida.split("\n").find((l) => l.startsWith("@@regla@@|"))?.slice(10) ?? "";
    if (/^[0-9a-f]{32}\|sql\|false\|-$/.test(regla)) bien("la regla por fila fn_modulos_de sigue en SQL, sin security definer ni ajustes (ADR-0657)");
    else mal("la regla por fila fn_modulos_de sigue en SQL, sin security definer ni ajustes", `obtenido: ${regla}`);

    // 1. Mismas respuestas.
    antes = leer(salida, "antes");
    const ahora = leer(salida, "ahora");
    const alReves = leer(salida, "al revés");
    const completas = [antes, ahora, alReves].every((p) => p.size === CUENTAS.length);
    if (completas) bien(`las ${CUENTAS.length} cuentas respondieron en las tres pasadas`);
    else mal(`las ${CUENTAS.length} cuentas respondieron en las tres pasadas`, `antes ${antes.size}, ahora ${ahora.size}, al revés ${alReves.size}`);
    const preguntas = Object.keys(antes.get(0) ?? {});
    const d1 = diferencias(antes, ahora);
    if (!d1.length) bien(`mismas respuestas que antes: ${CUENTAS.length} cuentas por ${preguntas.length} preguntas (${preguntas.filter((p) => !p.includes("no cambi") && !p.startsWith("filas")).length} de las puertas reescritas, lo que vive de ellas y las filas que ve cada cuenta)`);
    else mal("mismas respuestas que antes", detalle(d1, antes, ahora));
    // 2. El plan guardado no recuerda a quién le respondió: al revés, con todos los planes ya guardados, lo mismo.
    const d2 = diferencias(antes, alReves);
    if (!d2.length) bien("el plan guardado no recuerda a quién le respondió: las mismas cuentas, al revés y en la misma conexión, responden lo mismo");
    else mal("el plan guardado no recuerda a quién le respondió", detalle(d2, antes, alReves));

    // Que la comparación muerda: las cuentas no pueden dar todas lo mismo, y las ramas raras tienen que estar pisadas.
    const distintas = new Set([...antes.values()].map((r) => JSON.stringify(ordenado(r)))).size;
    if (distintas >= 16) bien(`las cuentas dan respuestas distintas entre sí (${distintas} distintas de ${CUENTAS.length}): la comparación muerde`);
    else mal("las cuentas dan respuestas distintas entre sí", `solo ${distintas} respuestas distintas de ${CUENTAS.length}: ¿el preludio creó las cuentas?`);
    const de = (nombre) => antes.get(CUENTAS.findIndex(([n]) => n === nombre)) ?? {};
    const ramas = [
      ["el Admin ve el módulo del Admin que se le quitó al líder", de("admin (Felipe)").fn_ve_modulo?.cayla_global === true],
      ["el líder que no es Admin no lo ve", de("líder que no es Admin").fn_ve_modulo?.cayla_global === false],
      ["al líder se le quitó Vender", de("líder que no es Admin").fn_ve_modulo?.vender === false],
      ["la líder que además es terminal ve Vender por el rol de la terminal", de("líder y terminal a la vez").fn_ve_modulo?.vender === true],
      ["para el líder, un módulo que no existe y uno null se ven (la regla de siempre)", de("líder que no es Admin").fn_ve_modulo?.["(no existe)"] === true && de("líder que no es Admin").fn_ve_modulo?.["(null)"] === true],
      ["un rol no da un módulo «solo del líder» ni uno «no delegable»", de("rol personalizado (Lucía)").fn_ve_modulo?.caja === false && de("rol personalizado (Lucía)").fn_ve_modulo?.existencias === false && de("rol personalizado (Lucía)").fn_ve_modulo?.productos === true],
      ["un rol archivado no da nada", Object.values(de("rol archivado").fn_ve_modulo ?? { x: true }).every((v) => v === false)],
      ["la persona cesada no es líder ni tiene acceso, pero sigue siendo esa persona", de("líder cesado en Dynamic").fn_es_lider === false && de("líder cesado en Dynamic").fn_tiene_acceso_retail === false && de("líder cesado en Dynamic").fn_mi_persona_id === NUEVAS.liderCesado],
      ["el Admin de Dynamic que aquí no es líder no es Admin", de("Admin de Dynamic que aquí no es líder").fn_es_admin === false && de("Admin de Dynamic que aquí no es líder").fn_tiene_acceso_retail === true],
      ["la persona de Dynamic sin colaborador no tiene acceso", de("persona de Dynamic sin colaborador").fn_tiene_acceso_retail === false && de("persona de Dynamic sin colaborador").fn_mi_persona_id === NUEVAS.soloDynamic],
      ["la pendiente aterriza en la pantalla de su rol aunque todavía no tenga acceso", de("colaborador pendiente de aprobación").fn_mi_pantalla_principal === "vender" && de("colaborador pendiente de aprobación").fn_tiene_acceso_retail === false],
      ["una terminal no es una persona", de("terminal de ventas").fn_mi_persona_id === null && de("terminal de ventas").fn_tiene_acceso_retail === true && de("terminal de ventas").fn_terminal_actual?.length === 1],
      ["persona y terminal a la vez: dos filas en el resumen", de("persona y terminal a la vez").fn_persona_actual_resumen?.length === 2],
      ["la terminal opera su tienda y no la otra", de("terminal de ventas").fn_puede_operar_ubicacion?.["Tienda Trujillo"] === true && de("terminal de ventas").fn_puede_operar_ubicacion?.["Tienda Lima"] === false && de("terminal de ventas de otra tienda").fn_puede_operar_ubicacion?.["Tienda Lima"] === true],
      ["sin sesión, todo es no o vacío", de("sin sesión").fn_es_lider === false && de("sin sesión").fn_es_admin === false && de("sin sesión").fn_tiene_acceso_retail === false && de("sin sesión").fn_mi_rol_id === null && de("sin sesión").fn_persona_actual_resumen?.length === 0],
      ["fn_exigir_modulo rechaza con 42501 y su pista a quien no ve el módulo", de("integrante (Micaela)")["fn_exigir_modulo (no cambió)"]?.cayla_global?.error === "42501" && de("integrante (Micaela)")["fn_exigir_modulo (no cambió)"]?.cayla_global?.pista === "cayla_global_sin_modulo"],
    ];
    const sinPisar = ramas.filter(([, ok]) => !ok).map(([n]) => n);
    if (!sinPisar.length) bien(`las cuentas pisan las ramas raras (${ramas.length} comprobadas con la respuesta de antes)`);
    else mal("las cuentas pisan las ramas raras", `no se cumple con las funciones de antes: ${sinPisar.join("; ")}`);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 4. El candado
// ---------------------------------------------------------------------------------------------------------------------------------
const INTENTO = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_msg text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text;
  return v_estado || '|' || v_msg;
end;
$f$;`;
const pegar = `select pg_temp.intento($migracion_identidad$${MIGRACION}$migracion_identidad$);`;
function escena(nombre, sql, esperado) {
  let salida;
  try {
    salida = psql(`begin;\n${INTENTO}\n${ANTES}\n${sql}\nrollback;`).trim().split("\n").filter((l) => l !== "");
  } catch (e) {
    mal(nombre, errorDe(e));
    return;
  }
  const obtenido = salida.join(" / ");
  if (typeof esperado === "function" ? esperado(salida) : obtenido === esperado) bien(nombre);
  else mal(nombre, `obtenido: ${obtenido.slice(0, 500)}`);
}
const md5De = (firma) => `(select md5(prosrc) from pg_proc where oid = '${firma}'::regprocedure)`;

escena(
  "candado: con otro cuerpo en vivo en una de las quince, aborta sin tocar ninguna y dice cuál",
  `create or replace function retail.fn_es_admin() returns boolean language sql stable security definer set search_path = retail, public, extensions as $$ select false $$;
${pegar}
select ${md5De("retail.fn_es_lider()")} = '${QUINCE.find((f) => f.firma === "retail.fn_es_lider()").md5Main}', ${md5De("retail.fn_mi_sesion()")} = '${QUINCE.find((f) => f.firma === "retail.fn_mi_sesion()").md5Main}';`,
  (l) => l[0].startsWith("P0001|retail.fn_es_admin() tiene otro cuerpo en esta base (md5 ") && l[1] === "t|t"
);
escena(
  "candado: acepta el cuerpo que fn_mi_persona_id tiene en producción (sin sus comentarios)",
  `create or replace function retail.fn_mi_persona_id() returns uuid language sql stable security definer set search_path = retail, public, extensions as $$
  select p.id
    from public.personas p
   where p.auth_user_id = auth.uid()
     and not exists (select 1 from retail.fn_terminal_actual());
$$;
select ${md5De("retail.fn_mi_persona_id()")};
${pegar}
select ${md5De("retail.fn_mi_persona_id()")};`,
  (l) => l[0] === QUINCE.find((f) => f.firma === "retail.fn_mi_persona_id()").md5Produccion && l[1] === "SIN_ERROR" && l[2] === QUINCE.find((f) => f.firma === "retail.fn_mi_persona_id()").md5Nuevo
);
escena(
  "candado: si a una le cambiaron los ajustes (ya no es security definer), aborta sin tocar nada",
  `alter function retail.fn_ve_modulo(text) security invoker;
${pegar}
select ${md5De("retail.fn_ve_modulo(text)")} = '${QUINCE.find((f) => f.firma === "retail.fn_ve_modulo(text)").md5Main}';`,
  (l) => l[0].startsWith("P0001|retail.fn_ve_modulo(text) no tiene los ajustes que este archivo le vuelve a escribir") && l[1] === "t"
);
escena(
  "candado: sin la regla «una cuenta, una terminal», aborta sin tocar nada (la ficha depende de ella)",
  `do $$ declare v text; begin
  select conname into v from pg_constraint where conrelid = 'retail.terminales'::regclass and contype = 'u' and pg_get_constraintdef(oid) = 'UNIQUE (auth_user_id)';
  execute format('alter table retail.terminales drop constraint %I', v);
end $$;
${pegar}
select ${md5De("retail.fn_terminal_actual()")} = '${QUINCE.find((f) => f.firma === "retail.fn_terminal_actual()").md5Main}';`,
  (l) => l[0].startsWith("P0001|Falta la regla «a lo más una fila por auth_user_id» en retail.terminales") && l[1] === "t"
);

// El caso que dejaría a todos afuera: una puerta `security definer` corre como su dueño, y a las fichas solo las ejecuta el suyo.
// Si una puerta fuera de otro dueño, pegar la migración no daría error y después cada llamada sí: la comprobación final lo frena.
// El otro dueño es un rol que nace y muere dentro de la transacción.
escena(
  "comprobación: si el dueño de una puerta no puede ejecutar las fichas, la migración se deshace entera (nadie se queda afuera)",
  `create role zz_dueno_ajeno_identidad nologin;
grant zz_dueno_ajeno_identidad to current_user with inherit true, set true;
grant usage, create on schema retail to zz_dueno_ajeno_identidad;
alter function retail.fn_es_lider() owner to zz_dueno_ajeno_identidad;
${pegar}
select ${md5De("retail.fn_es_lider()")} = '${QUINCE.find((f) => f.firma === "retail.fn_es_lider()").md5Main}', ${md5De("retail.fn_mi_sesion()")} = '${QUINCE.find((f) => f.firma === "retail.fn_mi_sesion()").md5Main}';`,
  (l) => l[0].startsWith("P0001|El dueño de retail.fn_es_lider() (zz_dueno_ajeno_identidad) no puede ejecutar las fichas de identidad") && l[1] === "t|t"
);

// ---------------------------------------------------------------------------------------------------------------------------------
// 5. Controles: que la comparación muerda.
// ---------------------------------------------------------------------------------------------------------------------------------
function control(nombre, romper, esperar) {
  if (!antes) {
    mal(nombre, "no hay respuestas de antes con qué comparar (la escena principal falló)");
    return;
  }
  let salida;
  try {
    salida = psql(`begin;\n${PRELUDIO}\nreset role;\n${ANTES}\n${MIGRACION}\nset local search_path = retail, public, extensions;\n${romper}\n${pasada("rota", EN_ORDEN, { conFilas: false })}\nrollback;`);
  } catch (e) {
    mal(nombre, errorDe(e));
    return;
  }
  const rotas = new Map(diferencias(antes, leer(salida, "rota")));
  const problema = esperar(rotas);
  if (!problema) bien(nombre);
  else mal(nombre, problema);
}
const nombresDe = (uids) => CUENTAS.filter(([, uid]) => uids.includes(uid)).map(([n]) => n);

// Una ficha que dice que toda persona con sesión es líder: tiene que acusar a las que no lo son, y callar con las que sí.
control(
  "control: con una ficha que dice que todos son líderes, la comparación sale en rojo en las cuentas que no lo son (y solo en esas)",
  `create or replace function retail.fn_sesion_persona(out persona_id uuid, out nombre text, out activa boolean, out es_lider boolean, out es_admin boolean, out rol_id uuid)
language plpgsql stable security definer set search_path = retail, public, extensions as $$
begin
  select p.id, p.nombres || ' ' || p.apellidos, coalesce(p.estado = 'activo' and c.estado = 'activo', false), true,
         coalesce(p.estado = 'activo' and c.estado = 'activo' and c.rol = 'lider' and p.rol::text = 'admin', false), c.rol_id
    into persona_id, nombre, activa, es_lider, es_admin, rol_id
    from public.personas p left join retail.colaboradores c on c.persona_id = p.id
   where p.auth_user_id = auth.uid();
  if not found then activa := false; es_lider := false; es_admin := false; end if;
end $$;`,
  (rotas) => {
    const debenSalir = nombresDe([SEED.micaela, NUEVAS.rolPropio, NUEVAS.cesada, NUEVAS.pendiente, NUEVAS.rolArchivado, NUEVAS.rolLimitado, NUEVAS.personaYTerminal, NUEVAS.soloDynamic, NUEVAS.liderCesado, NUEVAS.liderPendiente, NUEVAS.adminQueNoEsLider]);
    const debenCallar = nombresDe([SEED.felipe, SEED.sandra, NUEVAS.liderSinAdmin, NUEVAS.liderSinSede, NUEVAS.liderYTerminal, NUEVAS.terminalVentas, NUEVAS.terminalAdmin, NUEVAS.sinFila]).concat("sin sesión");
    const faltan = debenSalir.filter((n) => !rotas.get(n)?.includes("fn_es_lider"));
    const sobran = debenCallar.filter((n) => rotas.has(n));
    return faltan.length || sobran.length
      ? `no acusó a: ${faltan.join(", ") || "—"}; acusó de más a: ${sobran.map((n) => `${n} (${rotas.get(n).join(", ")})`).join("; ") || "—"}`
      : null;
  }
);
// Una puerta `immutable`: Postgres calcula su respuesta al planificar y la deja DENTRO del plan guardado de quien la llama, así que
// se la da a la cuenta siguiente. Es el error que la pasada «al revés» busca. Aquí la primera en preguntar es Felipe (líder) y las
// demás heredan su «sí» en `fn_mis_modulos`, que la llama dentro de su consulta. (Con una ficha no se puede armar este control:
// devuelve un registro, y Postgres nunca calcula por adelantado una función que devuelve un registro.)
control(
  "control: con «¿es líder?» congelada dentro del plan (immutable), sale en rojo en las cuentas que preguntan después de la primera",
  "alter function retail.fn_es_lider() immutable;",
  (rotas) => {
    const debenSalir = nombresDe([SEED.micaela, NUEVAS.terminalVentas, NUEVAS.rolPropio, NUEVAS.sinFila, NUEVAS.cesada]).concat("sin sesión");
    const faltan = debenSalir.filter((n) => !rotas.get(n)?.includes("fn_mis_modulos"));
    const primera = rotas.has("admin (Felipe)");
    return faltan.length || primera ? `no acusó a: ${faltan.join(", ") || "—"}${primera ? "; y acusó a la primera cuenta, que sí recibe su propia respuesta" : ""}` : null;
  }
);

console.log(`\n${casos - fallas}/${casos} casos en verde${fallas ? ` — ${fallas} en rojo` : ""} (base: ${BASE})`);
process.exit(fallas ? 1 : 0);
