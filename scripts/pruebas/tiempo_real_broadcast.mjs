#!/usr/bin/env node
/**
 * El aviso en tiempo real de `stock` y `ventas` por Broadcast (ADR-0759; migraciones 20261223015000 y 20261223020000).
 *
 * QUÉ PRUEBA
 *   A. Los avisos. Una venta avisa una vez de `stock` y una de `ventas` a su sede, aunque lleve varias prendas y aunque haya dos
 *      ventas en la misma transacción. Un traslado avisa a las dos sedes. Una sentencia que toca dos sedes avisa a las dos; una que
 *      no toca filas, a nadie; lo que se deshace no avisa. El aviso no lleva datos: `{"tabla": …}` y el `id` que le pone Realtime.
 *   B. Una venta nunca falla por el aviso. Si `realtime.send` lanza un error, la venta se guarda igual y no se vuelve a intentar en
 *      esa transacción; sin `realtime.send`, y sin nada de Realtime, tampoco falla nada.
 *   C. Quién escucha qué canal. Líder, integrante de cada sede, terminal, terminal apagada, persona cesada, colaborador pendiente,
 *      cuenta que solo es de Dynamic y sin sesión: cada una escucha exactamente las sedes que lee en `retail.stock` y `retail.ventas`
 *      (se compara con lo que la base le deja leer, cuenta por cuenta). Con la política de Dynamic al lado, ninguna abre los canales
 *      de la otra. Nadie manda avisos desde la API.
 *   D. Las dos migraciones se pueden pegar dos veces. La segunda deja `stock` y `ventas` fuera de la publicación sin tocar la
 *      identidad de réplica, aborta si quedan pestañas de la web de antes, y se deshace en el orden seguro.
 *   E. Controles: con algo roto a propósito, la prueba lo ve (sin el disparador, sin la marca, sin el manejador de errores, con la
 *      política de ejemplo de la documentación, y el incidente del 2026-11-02 con la identidad de fábrica).
 *
 * CÓMO. Cada caso en UNA transacción que termina en ROLLBACK. El servicio de tiempo real no corre en local ni en el CI (su esquema
 * existe y está vacío), así que la prueba lo imita dentro de la transacción: `realtime.messages`, `realtime.topic()` y un
 * `realtime.send` con el mismo cuerpo que el del servicio. Para crearlos entra como `supabase_admin` (dueño de ese esquema) y
 * enseguida pasa a `postgres`, que es quien pega en el SQL Editor y con quien corre por dentro una función `security definer`.
 * «Puede escuchar» se pregunta como lo pregunta el servicio al unirse a un canal privado: con el rol y la sesión de la cuenta y
 * `realtime.topic` puesto, ¿lee la fila de ese canal en `realtime.messages`?
 *
 * QUÉ DA POR SENTADO. El seed local (Tienda Trujillo, Tienda Lima, Taller; Felipe y Micaela; `BLU-EMMA-NEG-M` y `VES-SOFI-NEG-M`) y
 * las migraciones aplicadas, como en el CI. Casi todos los casos vuelven a pegar las suyas dentro de la transacción; el de «ninguna
 * tabla de retail está publicada» mira la base tal como quedó, y sale en rojo si `20261223020000` no está aplicada.
 *
 * USO
 *   node scripts/pruebas/tiempo_real_broadcast.mjs                 → contra la base `postgres` del stack local
 *   node scripts/pruebas/tiempo_real_broadcast.mjs --base cayla_x  → contra otra base del mismo contenedor
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const leer = (m) => readFileSync(join(RAIZ, "supabase", "migrations", m), "utf8");
const MIG_AVISOS = leer("20261223015000_tiempo_real_por_broadcast.sql");
const MIG_PUBLICACION = leer("20261223020000_stock_y_ventas_fuera_de_la_publicacion.sql");
const MIG_ADR_0603 = leer("20261102212000_realtime_stock_y_ventas.sql");

// Seed local: Felipe (líder; Admin en Dynamic) y Micaela (integrante de Tienda Trujillo). Las demás cuentas se crean dentro.
const FELIPE = "22222222-2222-4222-8222-000000000001";
const MICAELA = "22222222-2222-4222-8222-000000000003";
const id = (n) => `66666666-6666-4666-8666-0000000000${n}`;
const NUEVAS = { integranteLima: id("01"), terminalTru: id("02"), terminalApagada: id("03"), soloDynamic: id("04"), cesada: id("05"), pendiente: id("06") };

/** Corre `sql` en una transacción que siempre se deshace. Devuelve las líneas «clave|valor» y los WARNING que salieron. */
function correr(sql) {
  const r = spawnSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "supabase_admin", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    // El tope de 120 s es de la sesión de la prueba: una consulta colgada no puede dejar trabado el contenedor que comparten las demás.
    { input: `set statement_timeout = '120s';\nbegin;\n${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  const valores = new Map();
  for (const linea of (r.stdout ?? "").split("\n")) {
    const corte = linea.indexOf("|");
    if (corte > 0) valores.set(linea.slice(0, corte), linea.slice(corte + 1));
  }
  const stderr = r.stderr ?? "";
  return {
    ok: r.status === 0,
    valor: (clave) => valores.get(clave),
    error: stderr.split("\n").find((l) => l.includes("ERROR")) ?? stderr.trim(),
    avisos: stderr.split("\n").filter((l) => l.includes("WARNING")),
    notas: stderr,
  };
}

let casos = 0;
let fallas = 0;
function esperar(nombre, ok, detalle) {
  casos++;
  if (ok) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    ${String(detalle ?? "").split("\n").filter(Boolean).slice(0, 8).join("\n    ")}`);
  }
}
/** El caso pasa si corrió y cada clave vale lo esperado. */
function esperarValores(nombre, r, esperado) {
  const malas = Object.entries(esperado).filter(([clave, v]) => r.valor(clave) !== v);
  esperar(nombre, r.ok && malas.length === 0, r.ok ? malas.map(([clave, v]) => `${clave}: dio «${r.valor(clave)}», se esperaba «${v}»`).join("\n") : r.error);
}

// ───────────────────────────── Las piezas de cada caso ─────────────────────────────

// `supabase_admin` es dueño del esquema `realtime`; `postgres` es quien pega en el SQL Editor y el dueño de las funciones de retail.
const ADMIN = "set local session authorization default;\n";
const DUENO = "set local session authorization postgres;\n";

/** La imitación de Realtime, todavía SIN `realtime.send`: con solo esto el disparador no hace nada. */
const REALTIME = `${ADMIN}
create table if not exists realtime.messages (
  id uuid not null default gen_random_uuid(),
  topic text not null,
  extension text not null,
  payload jsonb,
  event text,
  private boolean default false,
  updated_at timestamp without time zone not null default now(),
  inserted_at timestamp without time zone not null default now(),
  primary key (id, inserted_at)
);
alter table realtime.messages enable row level security;
grant usage on schema realtime to anon, authenticated;
grant select, insert, update on realtime.messages to anon, authenticated;
create or replace function realtime.topic() returns text language sql stable as $f$ select nullif(current_setting('realtime.topic', true), '')::text $f$;
create sequence realtime.llamadas_de_prueba;
grant usage, select on sequence realtime.llamadas_de_prueba to public;
${DUENO}`;

/** `realtime.send` con el cuerpo del servicio (agrega el `id`, pone `realtime.topic`, inserta la fila y atrapa sus errores). */
const SEND = `${ADMIN}
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $f$
declare
  generated_id uuid;
  final_payload jsonb;
begin
  begin
    generated_id := gen_random_uuid();
    if payload ? 'id' then final_payload := payload; else final_payload := jsonb_set(payload, '{id}', to_jsonb(generated_id)); end if;
    execute format('set local realtime.topic to %L', topic);
    insert into realtime.messages (id, payload, event, topic, private, extension) values (generated_id, final_payload, event, topic, private, 'broadcast');
  exception when others then
    raise warning 'WarnSendingBroadcastMessage: %', sqlerrm;
  end;
end $f$;
${DUENO}`;

/** Un `realtime.send` que lanza un error que el servicio no atraparía. La secuencia cuenta las llamadas aunque todo se deshaga. */
const SEND_QUE_LANZA = `${ADMIN}
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $f$
begin
  perform nextval('realtime.llamadas_de_prueba');
  raise exception 'el servicio de tiempo real no responde (prueba)';
end $f$;
${DUENO}`;

const sesion = (uid) => `set local request.jwt.claim.sub = '${uid}';\nset local request.jwt.claims = '{"sub":"${uid}","role":"authenticated"}';\n`;
const SIN_SESION = `set local request.jwt.claim.sub = '';\nset local request.jwt.claims = '';\n`;

/**
 * La escena, armada ANTES de que exista `realtime.send` (así no avisa ni deja marca): Trujillo con caja abierta y dos prendas en
 * el piso, Lima con una de ellas en su almacén y su caja, una fila de stock en el Taller y una venta vacía en cada tienda.
 * Deja en psql: tru, lima, taller, v, w, precio_v, precio_w, venta_tru, venta_lima.
 */
const ESCENA = `${sesion(FELIPE)}
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as taller from retail.ubicaciones where nombre = 'Taller' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', 'Piso de venta', 'piso_venta'
   where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'piso_venta');
select count(*) as _cerradas from (select retail.cerrar_caja(c.id, 0) from retail.cajas c where c.ubicacion_id in (:'tru', :'lima') and c.estado = 'abierta') x \\gset
select retail.abrir_caja(:'tru', 100, 'prueba tiempo real') as caja_tru \\gset
select retail.abrir_caja(:'lima', 100, 'prueba tiempo real') as caja_lima \\gset
update retail.series_comprobantes
   set serie = case tipo when 'boleta' then 'BT96' when 'factura' then 'FT96' when 'nota_credito' then 'BC96' else serie end, siguiente_numero = 1
 where ubicacion_id = :'tru' and tipo in ('boleta', 'factura', 'nota_credito');
select id as v, precio as precio_v from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
select id as w, precio as precio_w from retail.variantes where sku = 'VES-SOFI-NEG-M' \\gset
select retail.fn_sububicacion_por_defecto(:'tru', 'venta') as piso_tru \\gset
select id as alm_lima from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'almacen_tienda' limit 1 \\gset
with m as (
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values
    (:'v', :'tru', :'piso_tru', 'entrada', 50, 'colchón de prueba'),
    (:'w', :'tru', :'piso_tru', 'entrada', 50, 'colchón de prueba'),
    (:'v', :'lima', :'alm_lima', 'entrada', 50, 'colchón de prueba'),
    (:'v', :'taller', null, 'entrada', 5, 'colchón de prueba')
  returning id)
select count(*) as _aplicados from (select retail.fn_aplicar_movimiento(m.id) from m) x \\gset
insert into retail.ventas (ubicacion_id, caja_id, created_at) values (:'tru', :'caja_tru', now()) returning id as venta_tru \\gset
insert into retail.ventas (ubicacion_id, caja_id, created_at) values (:'lima', :'caja_lima', now()) returning id as venta_lima \\gset
`;

const persona = (uid, nombre, { rolDynamic = "integrante", estado = "activo", estadoRetail = "activo", sede = "tru", conColaborador = true } = {}) => `
insert into auth.users (id, aud, role, email) values ('${uid}', 'authenticated', 'authenticated', '${uid.slice(-4)}@prueba-tiempo-real.local');
insert into public.personas (id, auth_user_id, nombres, apellidos, rol, estado, sede_base_id)
  values ('${uid}', '${uid}', '${nombre}', 'Prueba', '${rolDynamic}', '${estado}', (select u.sede_dynamic_id from retail.ubicaciones u where u.id = :'${sede}'));
${conColaborador ? `insert into retail.colaboradores (persona_id, rol, estado, ubicacion_asignada_id, rol_id)
  values ('${uid}', 'colaborador', '${estadoRetail}', :'${sede}', retail.fn_rol_por_clave('integrante'));` : ""}`;
const terminal = (uid, nombre, activo) => `
insert into auth.users (id, aud, role, email) values ('${uid}', 'authenticated', 'authenticated', '${uid.slice(-4)}@prueba-tiempo-real.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
  values (:'tru', '${nombre}', retail.fn_rol_por_clave('terminal_ventas'), '${uid}', ${activo});`;

const CUENTAS_NUEVAS = `
${persona(NUEVAS.integranteLima, "Integrante de Lima", { sede: "lima" })}
${terminal(NUEVAS.terminalTru, "Terminal prueba tiempo real", true)}
${terminal(NUEVAS.terminalApagada, "Terminal apagada prueba tiempo real", false)}
${persona(NUEVAS.soloDynamic, "Solo Dynamic", { rolDynamic: "supervisor_sede", conColaborador: false })}
${persona(NUEVAS.cesada, "Cesada", { estado: "cesado" })}
${persona(NUEVAS.pendiente, "Pendiente", { estadoRetail: "pendiente_aprobacion" })}
`;

/** La base como la deja `main` con todo pegado y Realtime presente: la imitación, la migración de los avisos, la escena y `send`. */
const preparar = ({ send = SEND, antesDeSend = "" } = {}) => `${REALTIME}${MIG_AVISOS}\nreset search_path;\n${ESCENA}${antesDeSend}${send}`;

const venta = (como = "venta") => `${sesion(MICAELA)}set local role authenticated;
select retail.registrar_venta(:'tru', jsonb_build_array(
    jsonb_build_object('variante_id', :'v', 'cantidad', 1, 'precio_unitario', :'precio_v'::numeric, 'descuento_unitario', 0),
    jsonb_build_object('variante_id', :'w', 'cantidad', 2, 'precio_unitario', :'precio_w'::numeric, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', :'precio_v'::numeric + 2 * :'precio_w'::numeric)), null, gen_random_uuid(), null) as ${como} \\gset
reset role;
${sesion(FELIPE)}`;

const sede = (columna) => `case ${columna} when 'retail:sede:' || :'tru' then 'TRU' when 'retail:sede:' || :'lima' then 'LIM' when 'retail:sede:' || :'taller' then 'TAL' else ${columna} end`;
/** Los avisos que salieron, como «stock@TRU,ventas@TRU», y si todos van sin datos por un canal privado de Broadcast. */
const AVISOS = `
select 'avisos|' || coalesce(string_agg(m.event || '@' || ${sede("m.topic")}, ',' order by m.event, ${sede("m.topic")}), '') from realtime.messages m;
select 'sin_datos|' || coalesce(bool_and(m.private and m.extension = 'broadcast' and m.payload - 'id' = jsonb_build_object('tabla', m.event) and m.payload ? 'id')::text, 'ninguno') from realtime.messages m;`;
const stockDe = (variante, donde) => `(select coalesce(sum(s.cantidad), 0) from retail.stock s where s.variante_id = :'${variante}' and s.ubicacion_id = :'${donde}')`;

// ───────────────────────────── A. Los avisos ─────────────────────────────

{
  const r = correr(`${preparar()}${venta()}${AVISOS}
select 'venta|' || v.estado || '|' || (v.ubicacion_id = :'tru') from retail.ventas v where v.id = :'venta';
select 'marca|' || (current_setting('retail.tiempo_real_avisado', true) like '%|stock:' || :'tru' || '|%' and current_setting('retail.tiempo_real_avisado', true) like '%|ventas:' || :'tru' || '|%');`);
  esperarValores("una venta de dos prendas avisa una vez de stock y una de ventas a su sede", r, { avisos: "stock@TRU,ventas@TRU", venta: "completada|true", marca: "true" });
  esperarValores("el aviso no lleva datos: solo {\"tabla\": …} y el id que le pone Realtime, por un canal privado", r, { sin_datos: "true" });
}
{
  const r = correr(`${preparar()}${venta("venta_1")}${venta("venta_2")}${AVISOS}
select 'ventas|' || count(*) from retail.ventas v where v.id in (:'venta_1', :'venta_2') and v.estado = 'completada';`);
  esperarValores("dos ventas en la misma transacción siguen siendo un aviso por tabla y sede (2, no 4)", r, { avisos: "stock@TRU,ventas@TRU", ventas: "2" });
}
{
  const r = correr(`${preparar()}
select retail.iniciar_traslado(:'lima', :'tru', jsonb_build_array(jsonb_build_object('variante_id', :'v', 'cantidad', 2)), now() + interval '1 day', null, gen_random_uuid()) as tr \\gset
select 'tras_enviar|' || coalesce(string_agg(m.event || '@' || ${sede("m.topic")}, ',' order by m.event, ${sede("m.topic")}), '') from realtime.messages m;
select retail.registrar_recepcion_traslado(:'tr', :'v', 2) as _r \\gset
select resultado as _confirmado from retail.confirmar_traslado(:'tr') \\gset
${AVISOS}
select 'traslado|' || t.estado from retail.transferencias t where t.id = :'tr';`);
  esperarValores("un traslado avisa a las dos sedes: a la que envía al salir y a la que recibe al entrar", r, { tras_enviar: "stock@LIM", avisos: "stock@LIM,stock@TRU", sin_datos: "true", traslado: "cerrada" });
}
{
  const r = correr(`${preparar()}
update retail.stock set updated_at = now() where variante_id = :'v';
${AVISOS}`);
  esperarValores("una sola sentencia que toca tres sedes avisa a las tres", r, { avisos: "stock@LIM,stock@TAL,stock@TRU", sin_datos: "true" });
}
{
  const r = correr(`${preparar()}
update retail.stock set updated_at = now() where false;
update retail.ventas set nota = nota where false;
delete from retail.stock where false;
${AVISOS}`);
  esperarValores("una sentencia que no tocó ninguna fila no avisa", r, { avisos: "", sin_datos: "ninguno" });
}
{
  const r = correr(`${preparar()}
update retail.ventas set nota = 'prueba tiempo real' where id = :'venta_lima';
${AVISOS}`);
  esperarValores("cambiar una venta (el camino de una anulación) avisa de ventas a su sede", r, { avisos: "ventas@LIM", sin_datos: "true" });
}
{
  const r = correr(`${preparar()}
savepoint antes;
${venta()}
select 'dentro|' || count(*) from realtime.messages;
rollback to savepoint antes;
select 'deshecho|' || count(*) || '|' || coalesce(current_setting('retail.tiempo_real_avisado', true), '') from realtime.messages;
${venta("venta_2")}${AVISOS}`);
  esperarValores("lo que se deshace no avisa, y la venta siguiente sí (la marca se deshace con ella)", r, { dentro: "2", deshecho: "0|", avisos: "stock@TRU,ventas@TRU" });
}

// ───────────────────────────── B. Una venta nunca falla por el aviso ─────────────────────────────

{
  const r = correr(`${preparar({ send: SEND_QUE_LANZA })}
select ${stockDe("v", "tru")} as antes \\gset
${venta()}${AVISOS}
select 'venta|' || v.estado from retail.ventas v where v.id = :'venta';
select 'stock|' || (:antes - ${stockDe("v", "tru")});
select 'llamadas|' || last_value || '|' || is_called from realtime.llamadas_de_prueba;
select 'marca|' || current_setting('retail.tiempo_real_avisado', true);`);
  esperarValores("si realtime.send lanza un error, la venta se guarda igual y el stock baja", r, { venta: "completada", stock: "1", avisos: "" });
  esperarValores("…y no se insiste: un solo intento en toda la venta (3 sentencias), con su aviso en el registro", r, { llamadas: "1|true", marca: "*" });
  const delDisparador = r.avisos.filter((l) => l.includes("fn_tiempo_real_avisar"));
  esperar(
    "…que deja UN aviso en el registro, con la tabla y el motivo",
    r.ok && delDisparador.length === 1 && /fn_tiempo_real_avisar\(ventas\): no salió el aviso \(el servicio de tiempo real no responde/.test(delDisparador[0]),
    delDisparador.join("\n") || r.avisos.join("\n") || r.error,
  );
}
{
  // El servicio borra una vez al día la partición vieja de realtime.messages y para eso la pide en exclusiva: un aviso que hiciera
  // cola detrás frenaría la venta. Dentro del disparador el candado se espera 250 ms como mucho (con dos sesiones, medido en el
  // ADR-0759: 0,6 s contra 7,7 s). Aquí, que el tope rige adentro y no se queda puesto afuera.
  const SEND_QUE_DICE_EL_TOPE = SEND.replace("generated_id := gen_random_uuid();", "generated_id := gen_random_uuid();\n    raise warning 'tope adentro: %', current_setting('lock_timeout');");
  const r = correr(`${preparar({ send: SEND_QUE_DICE_EL_TOPE })}
select current_setting('lock_timeout') as tope_antes \\gset
${venta()}${AVISOS}
select 'tope_afuera|' || (current_setting('lock_timeout') = :'tope_antes');`);
  const topes = r.avisos.filter((l) => l.includes("tope adentro"));
  esperarValores("el tope de espera del candado no se queda puesto después de la venta", r, { avisos: "stock@TRU,ventas@TRU", tope_afuera: "true" });
  esperar("…y dentro del disparador es de 250 ms (si realtime.messages está tomada, el aviso se deja pasar y la venta sigue)", r.ok && topes.length === 2 && topes.every((l) => /tope adentro: 250ms/.test(l)), topes.join("\n") || r.error);
}
{
  const r = correr(`${preparar({ send: "" })}${venta()}${AVISOS}
select 'venta|' || v.estado from retail.ventas v where v.id = :'venta';
select 'marca|' || coalesce(current_setting('retail.tiempo_real_avisado', true), '');`);
  esperarValores("sin realtime.send no falla nada: la venta se guarda y no sale ningún aviso", r, { venta: "completada", avisos: "", marca: "" });
}
{
  // El local y el CI de verdad: el esquema `realtime` vacío. La migración entera se pega y dice que no hay a quién avisar.
  const r = correr(`${DUENO}${MIG_AVISOS}\nreset search_path;\n${ESCENA}${venta()}
select 'venta|' || v.estado from retail.ventas v where v.id = :'venta';
select 'disparadores|' || count(*) from pg_trigger t where t.tgrelid in ('retail.stock'::regclass, 'retail.ventas'::regclass) and t.tgname like 'tiempo\\_real\\_al\\_%' and t.tgenabled = 'O';`);
  esperarValores("sin el Realtime de Supabase la migración se pega igual y una venta se guarda", r, { venta: "completada", disparadores: "6" });
  esperar("…y la pegada lo dice en vez de fallar (la parte de la política avisa que no la crea)", r.ok && /no se crea la política/.test(r.notas), r.notas);
}

// ───────────────────────────── C. Quién escucha qué canal ─────────────────────────────

// Como pregunta el servicio al unirse: con el rol y la sesión de la cuenta y `realtime.topic` puesto, ¿lee la fila del canal?
const PREGUNTAS = `
create function pg_temp.escucha(p_topic text, p_extension text default 'broadcast') returns boolean language plpgsql as $f$
begin
  perform set_config('realtime.topic', coalesce(p_topic, ''), true);
  return exists (select 1 from realtime.messages m where m.topic is not distinct from coalesce(p_topic, 'sin canal') and m.extension = p_extension);
exception when insufficient_privilege then
  return false;
end $f$;
create function pg_temp.lee(p_tabla text, p_sede uuid) returns boolean language plpgsql as $f$
declare v boolean;
begin
  execute format('select exists (select 1 from retail.%I t where t.ubicacion_id = $1)', p_tabla) using p_sede into v;
  return v;
exception when insufficient_privilege then
  return false;
end $f$;
grant execute on function pg_temp.escucha(text, text), pg_temp.lee(text, uuid) to anon, authenticated;
create temp table sedes_de_prueba on commit drop as
  select * from (values (1, :'tru'::uuid, true), (2, :'lima'::uuid, true), (3, :'taller'::uuid, false)) s(orden, sede, es_tienda);
grant select on sedes_de_prueba to anon, authenticated;
-- La fila que el servicio inserta para preguntar, una por canal (y una de presencia: solo se abre Broadcast).
insert into realtime.messages (topic, extension)
  select 'retail:sede:' || s.sede, e from sedes_de_prueba s, unnest(array['broadcast', 'presence']) e
  union all
  select t, 'broadcast' from unnest(array['dynamic:asistencia', 'retail:sede:' || upper(:'tru'), 'retail:sede:' || :'tru' || ':extra', 'retail:sede:', 'retail:otra:' || :'tru', 'otra:cosa', 'sin canal']) t;
`;
const bits = (expr) => `coalesce((select string_agg((${expr})::int::text, '' order by s.orden) from sedes_de_prueba s), '')`;
const mirar = (nombre, uid) => `${uid ? sesion(uid) : SIN_SESION}set local role ${uid ? "authenticated" : "anon"};
select '${nombre}|canal=' || ${bits("pg_temp.escucha('retail:sede:' || s.sede)")} || ' stock=' || ${bits("pg_temp.lee('stock', s.sede)")}
       || ' ventas=' || coalesce((select string_agg(pg_temp.lee('ventas', s.sede)::int::text, '' order by s.orden) from sedes_de_prueba s where s.es_tienda), '')
       || ' dynamic=' || pg_temp.escucha('dynamic:asistencia')::int;
reset role;
`;
// Lo que hace Dynamic en este mismo proyecto (su migración 0604): su función, con el mismo nombre en `public`, y su política.
// En local `postgres` no crea funciones en `public` (allá el dueño es Dynamic): las pone la cuenta de administración.
const POLITICA_DE_DYNAMIC = `${ADMIN}
create or replace function public.fn_tiempo_real_puede_escuchar(p_topic text) returns boolean language sql stable security definer set search_path = public, pg_temp as $f$
  select case when p_topic in ('dynamic:asistencia', 'dynamic:horarios', 'dynamic:personas')
              then coalesce(public.fn_rol_actual() in ('admin', 'lider_do', 'supervisor_sede'), false)
              else false end $f$;
revoke execute on function public.fn_tiempo_real_puede_escuchar(text) from public, anon;
grant execute on function public.fn_tiempo_real_puede_escuchar(text) to authenticated;
create policy tiempo_real_escuchar on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast' and public.fn_tiempo_real_puede_escuchar(realtime.topic()));
${DUENO}`;
const LISTA = [
  // [nombre, cuenta, canales de TRU·LIM·TALLER que escucha, si escucha el de Dynamic con su política al lado]
  ["lider", FELIPE, "111", "1"],
  ["integrante_trujillo", MICAELA, "100", "0"],
  ["integrante_lima", NUEVAS.integranteLima, "010", "0"],
  ["terminal_trujillo", NUEVAS.terminalTru, "100", "0"],
  ["terminal_apagada", NUEVAS.terminalApagada, "000", "0"],
  ["solo_dynamic", NUEVAS.soloDynamic, "000", "1"],
  ["cesada", NUEVAS.cesada, "000", "0"],
  ["pendiente", NUEVAS.pendiente, "000", "0"],
  ["sin_sesion", null, "000", "0"],
];
{
  const r = correr(`${preparar({ send: "" })}${CUENTAS_NUEVAS}${POLITICA_DE_DYNAMIC}${PREGUNTAS}${LISTA.map(([nombre, uid]) => mirar(nombre, uid)).join("")}`);
  const parte = (nombre, clave) => r.valor(nombre)?.match(new RegExp(`${clave}=(\\d*)`))?.[1];
  esperar("la prueba corre con las nueve cuentas", r.ok, r.error);
  for (const [nombre, , canales] of LISTA) {
    esperar(`${nombre.replaceAll("_", " ")}: escucha ${canales === "111" ? "las tres sedes" : canales === "000" ? "ninguna sede" : canales === "100" ? "solo Trujillo" : "solo Lima"}`, parte(nombre, "canal") === canales, r.valor(nombre) ?? r.error);
  }
  const distintas = LISTA.filter(([nombre]) => parte(nombre, "canal") !== parte(nombre, "stock") || parte(nombre, "canal")?.slice(0, 2) !== parte(nombre, "ventas"));
  esperar(
    "cada cuenta escucha exactamente las sedes que lee en retail.stock y en retail.ventas (comparado con lo que la base le deja leer)",
    r.ok && distintas.length === 0,
    distintas.map(([nombre]) => `${nombre}: ${r.valor(nombre)}`).join("\n"),
  );
  esperar(
    "con la política de Dynamic al lado: la cuenta que solo es de Dynamic escucha lo suyo y ningún canal de Retail",
    parte("solo_dynamic", "canal") === "000" && parte("solo_dynamic", "dynamic") === "1",
    r.valor("solo_dynamic") ?? r.error,
  );
  const abrenDynamic = LISTA.filter(([nombre, , , dynamic]) => parte(nombre, "dynamic") !== dynamic);
  esperar(
    "…y la política de Retail no le abre un canal de Dynamic a nadie (integrante, terminal y sin sesión siguen sin escucharlo)",
    r.ok && abrenDynamic.length === 0,
    abrenDynamic.map(([nombre]) => `${nombre}: ${r.valor(nombre)}`).join("\n"),
  );
}
{
  // Sin la política de Dynamic: lo que decide la de Retail sola, como líder (la cuenta que más puede).
  const r = correr(`${preparar({ send: "" })}${PREGUNTAS}${sesion(FELIPE)}set local role authenticated;
select 'raros|' || concat_ws(',', pg_temp.escucha('dynamic:asistencia'), pg_temp.escucha('retail:sede:' || upper(:'tru')), pg_temp.escucha('retail:sede:' || :'tru' || ':extra'),
                              pg_temp.escucha('retail:sede:'), pg_temp.escucha('retail:otra:' || :'tru'), pg_temp.escucha('otra:cosa'), pg_temp.escucha(null));
select 'presencia|' || pg_temp.escucha('retail:sede:' || :'tru', 'presence');
select 'funcion|' || concat_ws(',', retail.fn_tiempo_real_puede_escuchar('retail:sede:' || :'tru'), retail.fn_tiempo_real_puede_escuchar(null), retail.fn_tiempo_real_puede_escuchar(''),
                                retail.fn_tiempo_real_puede_escuchar('retail:sede:no-es-un-uuid'), retail.fn_tiempo_real_puede_escuchar(repeat('x', 5000)));
reset role;`);
  esperarValores("un canal que no es retail:sede:<uuid> queda cerrado hasta para el líder, y la regla no falla con textos raros", r, {
    raros: "f,f,f,f,f,f,f",
    funcion: "t,f,f,f,f",
  });
  esperarValores("solo se abre Broadcast: la presencia del mismo canal no", r, { presencia: "false" });
}
{
  const r = correr(`${preparar({ send: "" })}${PREGUNTAS}
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate;
end $f$;
grant execute on function pg_temp.intento(text) to authenticated;
${sesion(FELIPE)}set local role authenticated;
select 'mandar|' || pg_temp.intento(format('insert into realtime.messages (topic, extension, event, private) values (%L, %L, %L, true)', 'retail:sede:' || :'tru', 'broadcast', 'stock'));
select 'disparador|' || pg_temp.intento('select retail.fn_tiempo_real_avisar()');
reset role;
select 'politicas|' || coalesce(string_agg(p.polname || ':' || p.polcmd::text, ',' order by p.polname), '') from pg_policy p where p.polrelid = 'realtime.messages'::regclass;
select 'avisar|' || p.prosecdef || '|' || coalesce(array_to_string(p.proconfig, ';'), '-') || '|' || has_function_privilege('authenticated', p.oid, 'execute') || '|' || has_function_privilege('anon', p.oid, 'execute')
  from pg_proc p where p.oid = 'retail.fn_tiempo_real_avisar()'::regprocedure;
select 'escuchar|' || p.prosecdef || '|' || coalesce(array_to_string(p.proconfig, ';'), '-') || '|' || has_function_privilege('authenticated', p.oid, 'execute') || '|' || has_function_privilege('anon', p.oid, 'execute')
  from pg_proc p where p.oid = 'retail.fn_tiempo_real_puede_escuchar(text)'::regprocedure;`);
  esperarValores("nadie manda avisos desde la API: ni insertando en realtime.messages ni llamando al disparador", r, { mandar: "42501", disparador: "42501", politicas: "retail_tiempo_real_escuchar:r" });
  esperarValores("permisos: el disparador no se ejecuta desde afuera; la regla de quién escucha la llama authenticated y no anon", r, {
    avisar: "true|search_path=retail, public, extensions;lock_timeout=250ms|false|false",
    escuchar: "true|search_path=retail, public, extensions|true|false",
  });
}

// ───────────────────────────── D. Las migraciones se pueden pegar dos veces ─────────────────────────────

const HUELLA = `(select md5(string_agg(md5(p.prosrc), ',' order by p.proname)) from pg_proc p where p.oid in ('retail.fn_tiempo_real_avisar()'::regprocedure, 'retail.fn_tiempo_real_puede_escuchar(text)'::regprocedure))`;
{
  const r = correr(`${REALTIME}${POLITICA_DE_DYNAMIC}${MIG_AVISOS}\nreset search_path;
select ${HUELLA} as antes \\gset
select pg_get_expr(p.polqual, p.polrelid) as dynamic_antes from pg_policy p where p.polrelid = 'realtime.messages'::regclass and p.polname = 'tiempo_real_escuchar' \\gset
${MIG_AVISOS}\nreset search_path;
select 'funciones|' || (${HUELLA} = :'antes');
select 'disparadores|' || coalesce(string_agg(c.relname || ':' || n, ',' order by c.relname), '')
  from (select t.tgrelid, count(*) as n from pg_trigger t where t.tgname like 'tiempo\\_real\\_al\\_%' and not t.tgisinternal group by 1) x join pg_class c on c.oid = x.tgrelid;
select 'politicas|' || coalesce(string_agg(p.polname, ',' order by p.polname), '') from pg_policy p where p.polrelid = 'realtime.messages'::regclass;
select 'dynamic|' || (pg_get_expr(p.polqual, p.polrelid) = :'dynamic_antes') from pg_policy p where p.polrelid = 'realtime.messages'::regclass and p.polname = 'tiempo_real_escuchar';`);
  esperarValores("la migración de los avisos pegada dos veces deja lo mismo: 3 disparadores por tabla, una política, y la de Dynamic intacta", r, {
    funciones: "true",
    disparadores: "stock:3,ventas:3",
    politicas: "retail_tiempo_real_escuchar,tiempo_real_escuchar",
    dynamic: "true",
  });
}

// Producción como está hoy: las dos tablas publicadas y `stock` con identidad completa (lo que dejó ADR-0603).
const COMO_HOY = `${ADMIN}
do $d$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
    alter publication supabase_realtime owner to postgres;
  end if;
end $d$;
${DUENO}${MIG_ADR_0603}\nreset search_path;\n`;
const PUBLICACION = (clave) => `
select '${clave}|' || coalesce((select string_agg(pt.tablename, ',' order by pt.tablename) from pg_publication_tables pt where pt.pubname = 'supabase_realtime' and pt.schemaname = 'retail'), '')
       || '|' || (select c.relreplident::text from pg_class c where c.oid = 'retail.stock'::regclass);`;
const TOCAR_STOCK = `update retail.stock set updated_at = updated_at where ctid = (select min(s.ctid) from retail.stock s);`;
{
  const r = correr(`${COMO_HOY}${PUBLICACION("hoy")}
${MIG_PUBLICACION}\nreset search_path;${PUBLICACION("una_vez")}
${TOCAR_STOCK}
${MIG_PUBLICACION}\nreset search_path;${PUBLICACION("dos_veces")}
${TOCAR_STOCK}
select 'stock_se_puede_cambiar|si';
${MIG_ADR_0603}\nreset search_path;${PUBLICACION("deshecho")}
${TOCAR_STOCK}
select 'deshecho_se_puede_cambiar|si';`);
  esperarValores("la segunda migración saca stock y ventas de la publicación y no toca la identidad de réplica; pegada dos veces, igual", r, {
    hoy: "stock,ventas|f",
    una_vez: "|f",
    dos_veces: "|f",
    stock_se_puede_cambiar: "si",
  });
  esperarValores("se deshace pegando otra vez la de ADR-0603: vuelven las dos tablas y stock se sigue pudiendo cambiar", r, { deshecho: "stock,ventas|f", deshecho_se_puede_cambiar: "si" });
}
{
  // Una pestaña con la web de antes sigue suscrita: una fila en realtime.subscription.
  const PESTANA_VIEJA = `${ADMIN}
create table realtime.subscription (id bigint generated always as identity primary key, subscription_id uuid not null, entity regclass not null, claims jsonb not null default '{}', created_at timestamp not null default now());
grant select on realtime.subscription to postgres;
insert into realtime.subscription (subscription_id, entity) values (gen_random_uuid(), 'retail.stock'::regclass), (gen_random_uuid(), 'retail.ventas'::regclass);
${DUENO}`;
  const aborta = correr(`${COMO_HOY}${PESTANA_VIEJA}${MIG_PUBLICACION}`);
  esperar(
    "con pestañas de la web de antes abiertas, la segunda migración aborta sin cambiar nada y dice cuántas quedan",
    !aborta.ok && /Quedan 2 suscripciones a los cambios de stock o ventas/.test(aborta.error),
    aborta.error || "se pegó y debía abortar",
  );
  const forzada = correr(`${COMO_HOY}${PESTANA_VIEJA}set local retail.tiempo_real_con_pestanas_viejas = 'si';\n${MIG_PUBLICACION}\nreset search_path;${PUBLICACION("forzada")}`);
  esperarValores("…y con la línea que lo acepta, se pega", forzada, { forzada: "|f" });
  const sinPestanas = correr(`${COMO_HOY}${PESTANA_VIEJA}${ADMIN}delete from realtime.subscription;\n${DUENO}${MIG_PUBLICACION}\nreset search_path;${PUBLICACION("libre")}`);
  esperarValores("…y cuando esas pestañas ya se recargaron, también", sinPestanas, { libre: "|f" });
}

{
  // La base tal como queda con todas las migraciones aplicadas (el CI): si una migración posterior vuelve a publicar una tabla de
  // retail, vuelve el sondeo de «Postgres Changes»; y si la publica sin identidad de réplica, es el incidente del 2026-11-02.
  const r = correr(`
select 'en_supabase_realtime|' || coalesce(string_agg(pt.tablename, ',' order by pt.tablename), '') from pg_publication_tables pt where pt.pubname = 'supabase_realtime' and pt.schemaname = 'retail';
select 'publicadas_sin_identidad|' || coalesce(string_agg(distinct pt.pubname || ':' || pt.tablename, ','), '')
  from pg_publication_tables pt
  join pg_class c on c.oid = format('%I.%I', pt.schemaname, pt.tablename)::regclass
 where pt.schemaname = 'retail'
   and (c.relreplident = 'n' or (c.relreplident = 'd' and not exists (select 1 from pg_index x where x.indrelid = c.oid and x.indisprimary)));`);
  esperarValores("con todas las migraciones aplicadas, ninguna tabla de retail está en supabase_realtime (el aviso va por Broadcast)", r, { en_supabase_realtime: "" });
  esperarValores("…y ninguna tabla de retail publicada en otra parte carece de identidad de réplica", r, { publicadas_sin_identidad: "" });
}

// ───────────────────────────── E. Controles: roto a propósito, la prueba lo ve ─────────────────────────────

/** Cambia un trozo del cuerpo vivo del disparador; falla si el trozo ya no está (la prueba no puede quedar ciega). */
const romper = (de, a) => `
do $d$
declare v text := pg_get_functiondef('retail.fn_tiempo_real_avisar()'::regprocedure);
begin
  if position($t$${de}$t$ in v) = 0 then raise exception 'el control no encontró «%» en fn_tiempo_real_avisar', $t$${de}$t$; end if;
  execute replace(v, $t$${de}$t$, $t$${a}$t$);
end $d$;
`;
{
  const r = correr(`${preparar({ antesDeSend: "set constraints all immediate;\nalter table retail.stock disable trigger tiempo_real_al_actualizar;\n" })}${venta()}${AVISOS}`);
  esperarValores("CONTROL: sin el disparador de stock, la misma venta no avisa del stock (el caso A lo vería)", r, { avisos: "ventas@TRU" });
}
{
  const r = correr(`${preparar({ antesDeSend: romper("if position(v_clave in v_avisado) = 0 then", "if true then") })}${venta()}${AVISOS}`);
  esperarValores("CONTROL: sin la marca de la transacción, una venta de dos prendas avisa dos veces del stock", r, { avisos: "stock@TRU,stock@TRU,ventas@TRU" });
}
{
  const r = correr(`${preparar({ send: SEND_QUE_LANZA, antesDeSend: romper("exception when others then", "exception when division_by_zero then") })}${venta()}
select 'venta|guardada';`);
  esperar(
    "CONTROL: sin el manejador de errores, el mismo realtime.send que lanza tumba la venta",
    !r.ok && /el servicio de tiempo real no responde/.test(r.error) && r.valor("venta") === undefined,
    r.ok ? "la venta se guardó y debía caerse" : r.error,
  );
}
{
  // La política que trae de ejemplo la documentación de Supabase para recibir Broadcast: `using (true)`.
  const r = correr(`${preparar({ send: "" })}${CUENTAS_NUEVAS}${PREGUNTAS}
create policy "authenticated can receive broadcasts" on realtime.messages for select to authenticated using (true);
${mirar("solo_dynamic", NUEVAS.soloDynamic)}`);
  esperar(
    "CONTROL: con la política de ejemplo de la documentación, la cuenta que solo es de Dynamic escucharía las tres sedes",
    r.ok && /canal=111 stock=000/.test(r.valor("solo_dynamic") ?? ""),
    r.valor("solo_dynamic") ?? r.error,
  );
}
{
  // El incidente del 2026-11-02 (ADR-0603): `stock` no tiene llave primaria; con identidad de fábrica y publicada rechaza todo UPDATE.
  const incidente = correr(`${COMO_HOY}alter table retail.stock replica identity default;\n${TOCAR_STOCK}`);
  esperar(
    "CONTROL: stock publicada y con identidad de fábrica rechaza un UPDATE (por eso la identidad se queda completa)",
    !incidente.ok && /does not have a replica identity and publishes updates/.test(incidente.error),
    incidente.error || "el UPDATE pasó y debía fallar",
  );
  // El orden seguro, por si un día se decide: primero fuera de la publicación; y para volver, primero la identidad completa.
  const ordenado = correr(`${COMO_HOY}${MIG_PUBLICACION}\nreset search_path;
alter table retail.stock replica identity default;
${TOCAR_STOCK}
alter table retail.stock replica identity full;
alter publication supabase_realtime add table retail.stock, retail.ventas;
${TOCAR_STOCK}${PUBLICACION("vuelta")}`);
  esperarValores("…y en el orden del ADR (fuera de la publicación antes; identidad completa antes de volver) nunca falla", ordenado, { vuelta: "stock,ventas|f" });
}

console.log(`\n${casos - fallas}/${casos} casos en verde${fallas ? ` — ${fallas} en rojo` : ""} (base: ${BASE})`);
process.exit(fallas ? 1 : 0);
