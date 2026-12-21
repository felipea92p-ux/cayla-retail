#!/usr/bin/env node
/**
 * Pruebas de `20261215203000_personas_de_dynamic_llegan_solas.sql` (ADR-0746) contra el Postgres local.
 *
 * EL PROBLEMA QUE CIERRA. Tres personas que marcaban asistencia en Dynamic (recibo por honorarios: Taller y Tienda TRU) no salían en el
 * combo «Responsable» de retail: la lista y el guardado exigen una fila en `retail.colaboradores`, y esa fila solo la crea un líder a
 * mano. Nadie la creó. La migración hace que quien marca asistencia llegue solo, como `pendiente_aprobacion` (se puede elegir como
 * responsable; entrar al ERP sigue esperando a un líder, D-70/ADR-0157).
 *
 * QUÉ PRUEBA
 *   · quien marcó asistencia y no tiene fila entra como pendiente, Integrante, en la ubicación de su sede, sin autor;
 *   · queda su alta en el historial, sin autor y con el motivo de siempre; correr la sincronización dos veces no duplica;
 *   · NO entra: quien no marcó nunca, una cuenta de servicio (terminal), una persona inactiva, a quien un líder quitó (baja),
 *     a quien está suspendido, ni quien tiene una sede sin ubicación en retail; y a quien ya tiene fila no se le toca nada;
 *   · sin las tablas de asistencia, o sin una columna que Dynamic debería tener, devuelve 0 y no rompe (principio 9);
 *   · `fn_asesoras_de_turno` la incluye en la MISMA llamada en que marca, y `fn_actor_persona_id` la acepta de responsable;
 *   · la fila pendiente NO da acceso (ni al ERP ni a ningún módulo) hasta que un líder la aprueba desde Pendientes;
 *   · Pendientes la lista sin autor, y no se puede llamar a la sincronización desde afuera (sin EXECUTE para la web).
 *
 * CÓMO. Cada escenario en su transacción con ROLLBACK: nada se commitea. Las tablas de asistencia de Dynamic y la columna
 * `cuenta_de_servicio` NO existen en el stub local (ADR-0033): cada escenario las crea dentro de su transacción.
 * `--en-seco`: carga la migración dentro de cada escenario (sin aplicarla a la base compartida); sin la bandera, la prueba
 * espera que la base ya la tenga (como en el CI).
 *
 * `pnpm pruebas:personas-de-dynamic-llegan-solas`
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder del seed local (su sesión)

const EN_SECO = process.argv.includes("--en-seco");
const SQL_MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261215203000_personas_de_dynamic_llegan_solas.sql"), "utf8");
const PRELUDIO = EN_SECO ? SQL_MIGRACION : "";

function correr(sql) {
  const r = spawnSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8" }
  );
  const avisos = r.stderr ?? "";
  if (r.status === 0) return { ok: true, salida: (r.stdout ?? "").trim(), avisos };
  return { ok: false, mensaje: `${avisos}${r.error?.message ?? ""}`, avisos };
}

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
$f$;
`;

// Lo que Dynamic tiene en producción y el stub local no: la columna `cuenta_de_servicio` y las tablas de asistencia.
const DYNAMIC_COMPLETO = `
alter table public.personas add column if not exists cuenta_de_servicio boolean not null default false;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
delete from public.marcajes;
delete from public.jornadas;
`;

const NUEVA_AUTH = "bbbbbbbb-0000-4000-8000-0000000000a1";

// La persona nueva de Dynamic: activa, con su cuenta, en la sede de la Tienda Trujillo y SIN fila en retail.
const PERSONA_NUEVA = `
select u.id as ubi, u.sede_dynamic_id as sede from retail.ubicaciones u where u.nombre = 'Tienda Trujillo' \\gset
select gen_random_uuid() as nueva \\gset
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token)
values ('00000000-0000-0000-0000-000000000000', '${NUEVA_AUTH}', 'authenticated', 'authenticated',
  'prueba-sync-' || :'nueva' || '@cayla.local', 'x', now(), now(), now(), '{}'::jsonb, '{}'::jsonb,
  '', '', '', '', '', '', '', '');
insert into public.personas (id, auth_user_id, nombres, apellidos, sede_base_id, estado)
values (:'nueva', '${NUEVA_AUTH}', 'Nueva', 'Honorarios', :'sede', 'activo');
`;

const MARCA_HOY = `
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada, anulada_at)
values (:'nueva', :'sede', 'entrada', now(), (now() at time zone 'America/Lima')::date, null);
`;

const como = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n`;

// Lo que Dynamic tiene en esta escena: `completo` (tablas y columna), `sin_columna` (las tablas de asistencia pero no
// `cuenta_de_servicio`) o `nada` (como el stub local). `marca`: la persona nueva ya marcó entrada hoy.
const SOLO_TABLAS = `
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
delete from public.marcajes;
delete from public.jornadas;
`;
const DYNAMIC = { completo: DYNAMIC_COMPLETO, sin_columna: SOLO_TABLAS, nada: "" };

const escena = (cuerpo, { dynamic = "completo", marca = true } = {}) => `
begin;
${PRELUDIO}
${INTENTO}
${DYNAMIC[dynamic]}
${PERSONA_NUEVA}
${dynamic !== "nada" && marca ? MARCA_HOY : ""}
${como(FELIPE)}
${cuerpo}
rollback;
`;

let fallos = 0;
// Un `insert` rechazado por un disparador y tragado por la función también deja la fila en 0: la prueba pasaría «por casualidad».
// Por eso toda escena exige además CERO avisos de la sincronización: lo que no debe entrar tiene que quedar fuera ANTES del insert.
function verificar(nombre, res, esperado) {
  const texto = res.ok ? res.salida : res.mensaje;
  const avisoMalo = /No se pudo traer/.test(res.avisos ?? "");
  const bien = esperado.test(texto) && !avisoMalo;
  if (!bien) fallos++;
  console.log(`${bien ? "OK  " : "FALLA"} ${nombre}${bien ? "" : `\n      recibí: ${texto.slice(0, 400)}${avisoMalo ? `\n      y la sincronización avisó: ${res.avisos.trim().slice(0, 300)}` : ""}`}`);
}

const SINCRONIZAR = `select retail.fn_sincronizar_personas_de_dynamic();`;
const FILA = `select count(*) from retail.colaboradores where persona_id = :'nueva';`;

verificar(
  "quien marcó asistencia y no tiene fila entra como pendiente, Integrante, en la ubicación de su sede, sin autor y con tope 10",
  correr(
    escena(`
    ${SINCRONIZAR}
    select estado || '|' || rol || '|' || (ubicacion_asignada_id = :'ubi')::text || '|' || (rol_id = retail.fn_rol_por_clave('integrante'))::text
      || '|' || (agregado_por is null)::text || '|' || tope_descuento_pct::text
    from retail.colaboradores where persona_id = :'nueva';`)
  ),
  /(^|\n)pendiente_aprobacion\|integrante\|true\|true\|true\|10(\.0+)?$/
);

verificar(
  "devuelve cuántas llegaron (1) y la segunda corrida no duplica nada (0 y una sola fila en el historial)",
  correr(
    escena(`
    ${SINCRONIZAR}
    ${SINCRONIZAR}
    select count(*) from retail.colaboradores_historial where persona_id = :'nueva' and accion = 'alta';`)
  ),
  /(^|\n)1\n0\n1$/
);

verificar(
  "su alta queda en el historial sin autor, con el motivo que la web reconoce",
  correr(
    escena(`
    ${SINCRONIZAR}
    select accion || '|' || (por is null)::text || '|' || rol || '|' || (ubicacion_nueva_id = :'ubi')::text || '|' || motivo
    from retail.colaboradores_historial where persona_id = :'nueva';`)
  ),
  /(^|\n)alta\|true\|integrante\|true\|Llegó de Dynamic al marcar asistencia$/
);

verificar(
  "quien nunca marcó asistencia no entra",
  correr(escena(`${SINCRONIZAR}\n${FILA}`, { marca: false })),
  /(^|\n)0\n0$/
);

verificar(
  "una marca anulada no cuenta como haber marcado",
  correr(
    escena(`
    update public.marcajes set anulada_at = now() where persona_id = :'nueva';
    ${SINCRONIZAR}
    ${FILA}`)
  ),
  /(^|\n)0\n0$/
);

verificar(
  "una cuenta de servicio (la terminal ESTACIÓN) no entra aunque tenga marcas",
  correr(
    escena(`
    update public.personas set cuenta_de_servicio = true where id = :'nueva';
    ${SINCRONIZAR}
    ${FILA}`)
  ),
  /(^|\n)0\n0$/
);

verificar(
  "una persona inactiva en Dynamic no entra",
  correr(
    escena(`
    update public.personas set estado = 'inactivo' where id = :'nueva';
    ${SINCRONIZAR}
    ${FILA}`)
  ),
  /(^|\n)0\n0$/
);

verificar(
  "a quien un líder quitó (baja en el historial) no lo vuelve a crear",
  correr(
    escena(`
    insert into retail.colaboradores_historial (persona_id, accion, por, rol) values (:'nueva', 'baja', null, 'integrante');
    ${SINCRONIZAR}
    ${FILA}`)
  ),
  /(^|\n)0\n0$/
);

verificar(
  "a quien está suspendido no se le crea una fila de acceso",
  correr(
    escena(`
    insert into retail.colaboradores_suspendidos (persona_id, rol, ubicacion_asignada_id, agregado_en, suspendido_por, rol_id)
      values (:'nueva', 'integrante', :'ubi', now(), (select persona_id from retail.colaboradores where rol = 'lider' limit 1), retail.fn_rol_por_clave('integrante'));
    ${SINCRONIZAR}
    ${FILA}`)
  ),
  /(^|\n)0\n0$/
);

verificar(
  "una sede de Dynamic sin ubicación en retail no entra y no rompe (devuelve 0)",
  correr(
    escena(`
    insert into public.sedes (id, codigo, nombre, activa, tipo) values (gen_random_uuid(), 'XSD', 'Sede sin ubicación', true, 'tienda');
    update public.personas set sede_base_id = (select id from public.sedes where codigo = 'XSD') where id = :'nueva';
    ${SINCRONIZAR}
    ${FILA}`)
  ),
  /(^|\n)0\n0$/
);

verificar(
  "a quien ya tiene fila no se le toca nada (un líder sigue líder, activo y en su ubicación)",
  correr(
    escena(`
    insert into retail.colaboradores (persona_id, rol, ubicacion_asignada_id, estado) values (:'nueva', 'lider', null, 'activo');
    ${SINCRONIZAR}
    select rol || '|' || estado || '|' || (ubicacion_asignada_id is null)::text from retail.colaboradores where persona_id = :'nueva';`)
  ),
  /(^|\n)0\nlider\|activo\|true$/
);

verificar(
  "sin las tablas de asistencia de Dynamic no lanza error y no crea nada",
  correr(escena(`select pg_temp.intento('select retail.fn_sincronizar_personas_de_dynamic()');\n${FILA}`, { dynamic: "nada" })),
  /(^|\n)SIN_ERROR\n0$/
);

verificar(
  "si a Dynamic le falta una columna esperada (cuenta_de_servicio) no lanza error y no crea nada",
  correr(escena(`select pg_temp.intento('select retail.fn_sincronizar_personas_de_dynamic()');\n${FILA}`, { dynamic: "sin_columna" })),
  /(^|\n)SIN_ERROR\n0$/
);

verificar(
  "con Dynamic caído, la lista de turno no se cae (devuelve vacía, como siempre)",
  correr(escena(`select count(*) from retail.fn_asesoras_de_turno(:'ubi');`, { dynamic: "nada" })),
  /(^|\n)0$/
);

verificar(
  "la lista de turno la incluye en la MISMA llamada en que marca (antes no tenía fila, después está presente)",
  correr(
    escena(`
    ${FILA}
    select estado_ahora from retail.fn_asesoras_de_turno(:'ubi') where persona_id = :'nueva';
    ${FILA}`)
  ),
  /(^|\n)0\npresente\n1$/
);

verificar(
  "puede ser responsable de una operación: fn_actor_persona_id(true) la acepta (ya tiene fila y está presente)",
  correr(
    escena(`
    ${SINCRONIZAR}
    insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
      on conflict (id) do update set exige_responsable = true;
    select set_config('request.headers', json_build_object('x-responsable', :'nueva', 'x-ubicacion', :'ubi')::text, true) \\g /dev/null
    select (retail.fn_actor_persona_id(true) = :'nueva'::uuid)::text;`)
  ),
  /(^|\n)1\ntrue$/
);

verificar(
  "la fila pendiente NO da acceso: no entra al ERP ni tiene rol efectivo; al aprobarla, sí",
  correr(
    escena(`
    ${SINCRONIZAR}
    ${como(NUEVA_AUTH)}
    select 'pendiente=' || retail.fn_tiene_acceso_retail()::text || '/sin_rol=' || (retail.fn_mi_rol_id() is null)::text;
    ${como(FELIPE)}
    select retail.fn_aprobar_alta_colaborador(:'nueva') \\g /dev/null
    ${como(NUEVA_AUTH)}
    select 'aprobada=' || retail.fn_tiene_acceso_retail()::text || '/sin_rol=' || (retail.fn_mi_rol_id() is null)::text;`)
  ),
  /pendiente=false\/sin_rol=true\naprobada=true\/sin_rol=false$/
);

verificar(
  "un líder la ve en Pendientes, sin quién la pidió",
  correr(
    escena(`
    ${SINCRONIZAR}
    select count(*) || '|' || coalesce(max(propuesto_por), 'sin-autor') from retail.fn_colaboradores_pendientes() where persona_id = :'nueva';`)
  ),
  /(^|\n)1\n1\|sin-autor$/
);

verificar(
  "la web no puede llamar a la sincronización: sin EXECUTE para authenticated ni anon",
  correr(
    escena(`
    select has_function_privilege('authenticated', 'retail.fn_sincronizar_personas_de_dynamic()', 'execute')::text
      || '|' || has_function_privilege('anon', 'retail.fn_sincronizar_personas_de_dynamic()', 'execute')::text;`)
  ),
  /(^|\n)false\|false$/
);

console.log(fallos === 0 ? "\nTodo en orden." : `\n${fallos} prueba(s) fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
