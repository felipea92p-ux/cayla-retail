#!/usr/bin/env node
/**
 * Pruebas de la fase F3 del ADR-0162 (migración `20260923100000_actor_firma_las_operaciones.sql`) — CAYLA V2.
 *
 * QUÉ PRUEBA.
 *   (a) Estructura: ninguna función de `retail` conserva `select id into … from personas where auth_user_id = auth.uid();`
 *       salvo las de permiso/identidad listadas; el conjunto COMPLETO de funciones que miran `auth_user_id = auth.uid()`
 *       es exactamente el esperado (una nueva obliga a clasificarla); cuántas firman con el actor de tienda y cuántas no;
 *       la migración se puede pegar dos veces y ABORTA ante una función con el patrón que no está clasificada.
 *   (b) Comportamiento sobre las más importantes — venta, caja (abrir, mover, cerrar), ajuste de stock, traslado (iniciar,
 *       recibir, confirmar), Catálogo por la API y Compras:
 *         · terminal + responsable presente → firma el responsable (`usuario_id`/`*_por`) y queda `terminal_id`;
 *         · terminal sin responsable → 42501 (`responsable_requerido`), nada se escribe;
 *         · persona sin encabezado → firma ella (interruptor `fn_exige_responsable()` apagado), `terminal_id` vacío;
 *         · Compras (desde 20260923230000 también `true`): con `x-responsable` firma el responsable, no la cuenta.
 *   (c) Las dos A MANO: el permiso sigue en la CUENTA — una terminal descuenta SIN tope ni autorización (Felipe,
 *       2026-09-22), aunque la responsable sea una integrante con tope 10 %, y una terminal libera apartados siempre; la persona conserva su comportamiento de hoy.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK (la base local la comparten ~20 sesiones). Las terminales (con su
 * `auth.users`, SIN persona), Rosa (integrante de Trujillo, la responsable) y la asistencia de Dynamic
 * (`public.marcajes`, que la base local no tiene) se crean DENTRO del caso. El encabezado HTTP se simula con
 * `request.headers`, que es lo que PostgREST hace con cada petición.
 *
 * USO
 *   pnpm pruebas:actor-firma                  → contra la base `postgres` del stack local (la del CI)
 *   pnpm pruebas:actor-firma --base cayla_f3  → contra otra base del mismo contenedor
 *   … --en-seco                                → carga la migración F3 dentro de cada caso (la F2 ya aplicada)
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const EN_SECO = process.argv.includes("--en-seco");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20260923100000_actor_firma_las_operaciones.sql"), "utf8");

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora de Trujillo (seed), tope de descuento 10 %
const T_VENTAS = "33333333-3333-4333-8333-0000000000a1"; // cuenta de la terminal de ventas de Trujillo
const T_ADMIN = "33333333-3333-4333-8333-0000000000a2"; // cuenta de la terminal administrativa de Trujillo
const ROSA = "33333333-3333-4333-8333-0000000000b1"; // integrante de Trujillo, sin cuenta: la responsable

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }
  );
}
function correr(sql) {
  try {
    return { ok: true, salida: psql(sql).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const PRELUDIO = `
begin;
${EN_SECO ? MIGRACION : ""}
set local search_path = retail, public, extensions;
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return v_estado || '|' || coalesce(nullif(v_hint, ''), v_msg);
end;
$f$;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
select id as tru, sede_dynamic_id as sede_tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as felipe from public.personas where auth_user_id = '${FELIPE}' \\gset
select id as micaela from public.personas where auth_user_id = '${MICAELA}' \\gset
insert into auth.users (id, aud, role, email) values
  ('${T_VENTAS}', 'authenticated', 'authenticated', 'terminal-ventas-tru@prueba.local'),
  ('${T_ADMIN}', 'authenticated', 'authenticated', 'terminal-admin-tru@prueba.local');
insert into retail.terminales (ubicacion_id, nombre, tipo, auth_user_id) values (:'tru', 'Terminal Ventas TRU', 'ventas', '${T_VENTAS}') returning id as t_ventas \\gset
insert into retail.terminales (ubicacion_id, nombre, tipo, auth_user_id) values (:'tru', 'Terminal Administrativa TRU', 'administrativa', '${T_ADMIN}') returning id as t_admin \\gset
-- ADR-0306 (2026-10-02): «Ajustar» es una función de Existencias/Conteos/Traslados (ADR-0250 la había separado en un
-- módulo «Ajustar stock» que ya no existe). Se asegura Existencias en la terminal administrativa, sea cual sea la
-- siembra: los casos de abajo siguen probando el candado de responsable (D-13/ADR-0162) sobre registrar_movimiento.
insert into retail.rol_modulos (rol_id, modulo)
  select retail.fn_rol_por_clave('terminal_administrativa'), 'existencias'
  where not exists (select 1 from retail.rol_modulos where rol_id = retail.fn_rol_por_clave('terminal_administrativa') and modulo = 'existencias');
insert into public.personas (id, nombres, apellidos, estado, sede_base_id) values ('${ROSA}', 'Rosa', 'Prueba', 'activo', :'sede_tru');
insert into retail.colaboradores (persona_id, rol, ubicacion_asignada_id) values ('${ROSA}', 'colaborador', :'tru');
-- Rosa y Felipe marcaron entrada en Trujillo hace un segundo (fecha de la jornada explícita: sin carrera de medianoche).
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada) values
  ('${ROSA}', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date),
  (:'felipe', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
-- Inventario: piso y almacén en las dos tiendas, y stock de sobra de BLU-EMMA-NEG-M.
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u, 'Piso de venta', 'piso_venta' from unnest(array[:'tru', :'lim']::uuid[]) u
  where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = u and s.tipo = 'piso_venta');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u, 'Almacén de tienda', 'almacen_tienda' from unnest(array[:'tru', :'lim']::uuid[]) u
  where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = u and s.tipo = 'almacen_tienda');
select id as v1, precio as v1_precio, producto_id as prod from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
select retail.fn_sububicacion_por_defecto(:'tru', 'venta') as sub_tru \\gset
select retail.fn_sububicacion_por_defecto(:'lim', 'venta') as sub_lim \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'v1', :'tru', :'sub_tru', 'entrada', 1000, 'colchón de prueba') returning id as m1 \\gset
select retail.fn_aplicar_movimiento(:'m1') as _a1 \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'v1', :'lim', :'sub_lim', 'entrada', 1000, 'colchón de prueba') returning id as m2 \\gset
select retail.fn_aplicar_movimiento(:'m2') as _a2 \\gset
-- El traslado sale de otra sububicación (almacén): colchón también ahí.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'v1', :'tru', retail.fn_sububicacion_por_defecto(:'tru', 'traslado_salida'), 'entrada', 1000, 'colchón de prueba') returning id as m3 \\gset
select retail.fn_aplicar_movimiento(:'m3') as _a3 \\gset
`;

/** Cambia de sesión. `resp`: variable psql con el uuid del responsable (o null = sin encabezado). */
const sesion = (auth, { resp = null, ubicacion = null } = {}) => {
  const campos = [resp ? `'x-responsable', :'${resp}'` : null, ubicacion ? `'x-ubicacion', :'${ubicacion}'` : null].filter(Boolean).join(", ");
  return `set local request.jwt.claim.sub = '${auth}';
set local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';
select set_config('request.headers', json_build_object(${campos})::text, true) as _h \\gset
`;
};
// psql no deja `:'rosa'` sin definirla: la dejamos como variable.
const ROSA_VAR = `\\set rosa '${ROSA}'\n`;
const COMO_API = `set local role authenticated;\n`;

/** Caja abierta en Trujillo, abierta por Felipe sin encabezado (cierra la que hubiera). */
const CAJA_TRU = `${sesion(FELIPE)}select count(*) as _c from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'tru' and estado = 'abierta') x \\gset
select retail.abrir_caja(:'tru', 100.00, 'prueba automatizada') as caja \\gset
`;
const venta = (extra = "") => `select retail.registrar_venta(:'tru',
  jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', 1, 'precio_unitario', :'v1_precio', 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', (:'v1_precio')::numeric)),
  null, gen_random_uuid()${extra})`;
const firmaVenta = `select concat_ws(',', v.usuario_id = :'rosa', v.usuario_id = :'micaela', coalesce(v.terminal_id = :'t_ventas', false), v.terminal_id is null,
  (select bool_and(m.usuario_id = v.usuario_id) from retail.venta_items vi join retail.movimientos m on m.venta_item_id = vi.id where vi.venta_id = v.id))
  from retail.ventas v where v.id = :'venta';`;

let fallas = 0;
let casos = 0;
function caso(nombre, cuerpo, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${ROSA_VAR}${cuerpo}\nrollback;`);
  const obtenido = r.ok ? r.salida : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").filter((l) => l.includes("ERROR")).join(" / ") || r.mensaje}`;
  const bien = typeof esperado === "function" ? esperado(obtenido) : obtenido === esperado;
  if (!bien) {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${typeof esperado === "function" ? "(condición)" : esperado}\n    obtenido: ${obtenido}`);
  } else {
    console.log(`✓ ${nombre}`);
  }
}
const rechazo = (hint) => (s) => s.startsWith(`42501|${hint}`);

/* ------------------------------------------------------------------ */
/* (a) Estructura                                                      */
/* ------------------------------------------------------------------ */

const PATRON = String.raw`select\s+id\s+into\s+\w+\s+from\s+(public\.)?personas\s+where\s+auth_user_id\s*=\s*auth\.uid\(\)`;
caso(
  "ninguna función conserva la búsqueda mecánica, salvo la de identidad (actualizar_mi_foto_perfil)",
  `select coalesce(string_agg(distinct proname, ',' order by proname), '-') from pg_proc
    where pronamespace = 'retail'::regnamespace and pg_get_functiondef(oid) ~* $p$${PATRON}$p$;`,
  "actualizar_mi_foto_perfil"
);

// Todas las que siguen mirando la CUENTA (auth_user_id = auth.uid()), en cualquier forma. Si aparece una nueva, este
// caso se pone rojo: hay que decidir si firma (→ lista de la migración) o si es un permiso (→ esta lista).
const MIRAN_LA_CUENTA = [
  "actualizar_mi_foto_perfil", "fn_actor_persona_id", "fn_colaboradores", "fn_compras_ubicaciones",
  "fn_es_admin", "fn_es_lider", "fn_mi_perfil", "fn_persona_actual_resumen", "fn_persona_nueva_resumen",
  "fn_stock_por_sede", "fn_terminal_actual", "fn_tiene_acceso_retail", "fn_ubicacion_actual_persona",
  "liberar_apartado", "listar_apartados", "registrar_venta",
  // ADR-0362 fase 4: «quién mira» en Recibir (la persona de la cuenta, null en una terminal) para avisar «tú hiciste la orden» antes
  // de que la base lo frene; es identidad, no firma: quien recibe firma con fn_actor_persona_id(true).
  "fn_recepcion_quien_mira",
  // ADR-0517 (20261026161000): la persona de la cuenta que mira, sin la excepción del Admin (`fn_recepcion_quien_mira` ahora la llama).
  // Es identidad, no firma: sirve para decir «tú compraste esto» en el detalle del envío.
  "fn_recepcion_mi_persona",
  // ADR-0362 fase 6 (20261013182000 y 20261013212000): el fondo por rendir es de UNA persona, y estas preguntan por la cuenta que
  // entró, no por el responsable del combo. Es permiso o identidad, no firma (entregar, devolver y anular firman con
  // fn_actor_persona_id(true)): nadie se entrega plata, registra su devolución ni anula lo de su propio fondo
  // (fn_fondo_exigir_otra_persona); la pantalla marca «tu fondo» y quién es «yo» (fn_fondos, fn_fondos_movimientos,
  // fn_fondos_opciones); desde un fondo paga solo su dueña, con su cuenta, nunca una terminal (fn_fondo_para_pagar); y «Mi fondo»
  // es el de quien mira (fn_mi_fondo). Desde la rendición (20261013233000 y 235000), lo que pregunta «¿es lo tuyo?» lo hace con UNA pieza,
  // fn_persona_de_la_cuenta (la tarjeta «Tu fondo», las fotos de un gasto del viaje, rendir, quién no aprueba, retirar la propia).
  "fn_fondo_exigir_otra_persona", "fn_fondos", "fn_fondos_movimientos", "fn_fondos_opciones", "fn_fondo_para_pagar", "fn_mi_fondo",
  "fn_persona_de_la_cuenta",
  // ADR-0533 (20261027140000): la persona de la cuenta que mira, o null (una terminal, sin sesión), sin rechazar. Es identidad, no firma ni
  // permiso: la leen `requirePersonaActualV2` (para proponerla en el combo «Responsable») y fn_mi_pantalla_principal. Antes eso era
  // fn_actor_persona_id(false), que a una terminal la rechazaba y llenaba el registro de Postgres.
  "fn_mi_persona_id",
  // ADR-0741 (20261213182000): «Propietario» y «anotar por otra persona». Es permiso e identidad de la CUENTA, nunca un responsable:
  // solo la cuenta Propietaria actúa por otro (fn_es_propietario, fn_propietarios, fn_por_cuenta_de, fn_por_quien_anotar), y lo que
  // guarda «quién lo tecleó de verdad» tiene que ser la cuenta que entró (la constancia, la actividad y las columnas de autoría).
  "fn_es_propietario", "fn_propietarios", "fn_por_cuenta_de", "fn_por_quien_anotar", "fn_constancia_por_otra_persona",
  "fn_actividad_por_otra_persona", "fn_firma_quien_anota", "fn_firma_orden_por_otra",
  // ADR-0755 (20261223002000): las dos fichas de identidad. Son lo único que busca a la persona y a la terminal de la cuenta por
  // `auth.uid()`; las puertas de arriba (fn_es_lider, fn_es_admin, fn_terminal_actual, fn_tiene_acceso_retail, fn_mi_persona_id,
  // fn_persona_actual_resumen, fn_ubicacion_actual_persona) ya no la buscan por su cuenta: le preguntan a la ficha. Siguen en la
  // lista por las bases sin esa migración. Es identidad, no firma.
  "fn_sesion_persona", "fn_sesion_terminal",
].sort();
// Las de roles por módulo (20260923030000) se clasifican y se vigilan en `roles_por_modulo.mjs`: `fn_mi_rol_id` mira la
// cuenta (permiso) y sus 6 RPC firman con el actor de no-tienda, una vez cada una. Se excluyen acá para que este conteo
// dé lo mismo con esa migración aplicada o sin ella.
const DE_ROLES = ["fn_mi_rol_id", "crear_rol", "guardar_modulos_rol", "renombrar_rol", "archivar_rol", "restaurar_rol", "asignar_rol"];
const SIN_ROLES = `proname <> all (array[${DE_ROLES.map((f) => `'${f}'`).join(", ")}])`;
caso(
  `las únicas que miran la cuenta con auth.uid() son las ${MIRAN_LA_CUENTA.length} de permiso/identidad (y los permisos de las 2 a mano)`,
  `select string_agg(distinct proname, ',' order by proname) from pg_proc
    where pronamespace = 'retail'::regnamespace and ${SIN_ROLES} and pg_get_functiondef(oid) ~* 'auth_user_id\\s*=\\s*auth\\.uid\\(\\)';`,
  // Subconjunto, no igualdad: una base armada desde cero (CI) no tiene funciones que solo existen en producción o en
  // el Postgres local (p. ej. fn_compras_ubicaciones). Lo que importa: NINGUNA fuera de esta lista mira la cuenta.
  (s) => s.split(",").filter(Boolean).every((f) => MIRAN_LA_CUENTA.includes(f))
);

caso(
  "firman con el actor: al menos 60 con el responsable (true); con (false) solo las de PERMISO (20260923230000)",
  `select concat_ws(',',
     count(*) filter (where d ~ 'fn_actor_persona_id\\(true\\)'),
     -- fn_mi_pantalla_principal (20260925220000): «mi» preferencia de aterrizaje, mismo patrón que fn_mi_terminal/fn_es_admin —
     -- mira la cuenta, nunca un responsable delegado (una terminal no tiene pantalla principal propia que otro le fije). Desde 20261027140000
     -- (ADR-0533) la cuenta se lee con fn_mi_persona_id() y ya no llama a fn_actor_persona_id(false); sigue en la lista de abajo por las bases sin esa migración.
     -- fn_mis_ventas_del_dia, fn_mi_meta y fn_mis_ventas_por_dia (ADR-0325, D-149): «lo mío» de la integrante. Preguntan por la CUENTA que
     -- consulta, no por un responsable: una terminal compartida recibe 0 filas y nadie ve lo de otra persona poniéndose un responsable.
     -- fn_guia_quien (ADR-0389, 20261007180000): «ya te ofrecí esta guía» es de la cuenta que mira la pantalla (persona o
     -- terminal), nunca del responsable del combo: elegir a otra persona no le marca a ella la demo como vista.
     -- fn_mensaje_pedidos_web_mio / fn_guardar_mensaje_pedidos_web (20261019120000): «mi» texto del mensaje de WhatsApp en pedidos
     -- web, mismo patrón que fn_mi_pantalla_principal: la preferencia es de la cuenta (false), nunca de un responsable delegado.
     -- fn_cuentas_bancarias_cambiadas (20261013161000): el aviso «una cuenta de proveedor cambió» no se le muestra a la CUENTA que
     -- hizo el cambio (ya lo sabe); compara con la cuenta que mira, como fn_guia_quien, nunca con un responsable del combo.
     count(*) filter (where d ~ 'fn_actor_persona_id\\(false\\)' and d !~ 'FUNCTION retail\\.(fn_alcanzo_a|quitar_colaborador|suspender_colaborador|fn_mi_pantalla_principal|fn_mensaje_pedidos_web_mio|fn_guardar_mensaje_pedidos_web|fn_mis_ventas_del_dia|fn_mi_meta|fn_mis_ventas_por_dia|regularizar_prenda|fn_guia_quien|fn_cuentas_bancarias_cambiadas)\\('),
     -- regularizar_prenda (20261004204000, ADR-0328): firma con el responsable (true) y compara la CUENTA (false) con quien vendió
     -- —«nadie regulariza su propia venta»—: un permiso, como fn_alcanzo_a.
     count(*) filter (where (length(d) - length(replace(d, 'fn_actor_persona_id(', ''))) / length('fn_actor_persona_id(') > 1
                        -- suspender: permiso (cuenta) + firma (responsable). guardar_proveedor_produccion (20260923240000): una
                        -- firma en el alta y otra en la edición, caminos excluyentes. guardar_oferta_completa (20261114060000, ADR-0655):
                        -- las dos con el responsable (true), una en la historia de las insignias y otra en la de la forma.
                        and d !~ 'FUNCTION retail\\.(suspender_colaborador|guardar_proveedor_produccion|regularizar_prenda|guardar_oferta_completa)\\('))
   from (select pg_get_functiondef(oid) d from pg_proc where pronamespace = 'retail'::regnamespace and proname <> 'fn_actor_persona_id' and ${SIN_ROLES}) x;`,
  // Pisos, no números exactos: el total depende de qué migraciones tiene la base (local 41/29 con Apartados y series;
  // CI desde cero 41/28). Que cada función calce con SU lista lo prueban la re-ejecución y la falla cerrada de abajo.
  (s) => {
    const [t, f, dobles] = s.split(",").map(Number);
    return t >= 60 && f === 0 && dobles === 0;
  }
);

caso(
  "la migración se puede pegar otra vez (no reemplaza nada, no duplica los guardias)",
  `${MIGRACION}
select concat_ws(',',
  (select (length(d) - length(replace(d, 'fn_terminal_actual()', ''))) / length('fn_terminal_actual()') from (select pg_get_functiondef('retail.registrar_venta'::regproc) d) x),
  (select (length(d) - length(replace(d, 'coalesce(a.creado_por', ''))) / length('coalesce(a.creado_por') from (select pg_get_functiondef('retail.liberar_apartado'::regproc) d) x));`,
  (s) => s.trim().endsWith("1,1")
);

caso(
  "FALLA CERRADA: una función nueva con el patrón y sin clasificar aborta la migración",
  `create function retail.zz_funcion_sin_clasificar() returns uuid language plpgsql as $f$
declare v_persona uuid;
begin
  select id into v_persona from personas where auth_user_id = auth.uid();
  return v_persona;
end;
$f$;
select pg_temp.intento($m$${MIGRACION}$m$);`,
  (s) => s.includes("no están clasificadas") && s.includes("zz_funcion_sin_clasificar")
);

/* ------------------------------------------------------------------ */
/* (b) Comportamiento                                                  */
/* ------------------------------------------------------------------ */

// ---- Venta ----
caso(
  "registrar_venta — terminal + responsable presente: firma Rosa, venta y movimiento, con terminal_id",
  `${CAJA_TRU}${sesion(T_VENTAS, { resp: "rosa" })}${venta()} as venta \\gset
${firmaVenta}`,
  "t,f,t,f,t"
);
const VENTA_FORMAT = `format($q$select retail.registrar_venta(%L,
  jsonb_build_array(jsonb_build_object('variante_id', %L, 'cantidad', 1, 'precio_unitario', %L::numeric, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', %L::numeric)), null, gen_random_uuid())$q$, :'tru', :'v1', :'v1_precio', :'v1_precio')`;
caso(
  "registrar_venta — terminal SIN responsable: 42501 y no se crea la venta",
  `${CAJA_TRU}select count(*) as antes from retail.ventas \\gset
${sesion(T_VENTAS)}select pg_temp.intento(${VENTA_FORMAT}) as r \\gset
select :'r' || ';' || ((select count(*) from retail.ventas) = :antes);`,
  (s) => s.startsWith("42501|responsable_requerido") && s.endsWith(";true")
);
caso(
  "registrar_venta — persona (Micaela) sin encabezado: firma ella, sin terminal_id",
  `${CAJA_TRU}${sesion(MICAELA)}${venta()} as venta \\gset
${firmaVenta}`,
  "f,t,f,t,t"
);

// ---- Caja ----
caso(
  "abrir_caja — terminal de ventas + Rosa: la abre Rosa, desde la terminal",
  `${CAJA_TRU}${sesion(FELIPE)}select retail.cerrar_caja(:'caja', 100) as _x \\gset
${sesion(T_VENTAS, { resp: "rosa" })}select retail.abrir_caja(:'tru', 50, 'prueba automatizada') as caja2 \\gset
select concat_ws(',', abierta_por = :'rosa', terminal_id = :'t_ventas') from retail.cajas where id = :'caja2';`,
  "t,t"
);
caso(
  "registrar_movimiento_caja y cerrar_caja — terminal de ventas + Rosa: firma Rosa (movimiento con terminal_id)",
  `${CAJA_TRU}${sesion(T_VENTAS, { resp: "rosa" })}select retail.registrar_movimiento_caja(:'caja', 'ingreso', 30, 'Otro', 'Ingreso de prueba') as mc \\gset
select retail.cerrar_caja(:'caja', 130) as _r \\gset
select concat_ws(',', (select usuario_id = :'rosa' and terminal_id = :'t_ventas' from retail.caja_movimientos where id = :'mc'),
  (select cerrada_por = :'rosa' and estado = 'cerrada' from retail.cajas where id = :'caja'));`,
  "t,t"
);
caso(
  "cerrar_caja — terminal de ventas SIN responsable: 42501 y la caja sigue abierta",
  `${CAJA_TRU}${sesion(T_VENTAS)}select pg_temp.intento(format('select retail.cerrar_caja(%L, 100)', :'caja')) as r \\gset
select :'r' || ';' || (select estado from retail.cajas where id = :'caja');`,
  (s) => s.startsWith("42501|responsable_requerido") && s.endsWith(";abierta")
);
caso(
  "registrar_movimiento_caja — Felipe (persona) sin encabezado: firma él",
  `${CAJA_TRU}select retail.registrar_movimiento_caja(:'caja', 'ingreso', 30, 'Otro', 'Ingreso de prueba') as mc \\gset
select (usuario_id = :'felipe' and terminal_id is null)::text from retail.caja_movimientos where id = :'mc';`,
  "true"
);

// ---- Ajuste de stock ----
const AJUSTE = `retail.registrar_movimiento(:'v1', :'tru', 'ajuste', 1, 'prueba actor', 'nota', :'sub_tru')`;
caso(
  "registrar_movimiento (ajuste) — terminal administrativa + Rosa: firma Rosa, con terminal_id",
  `${sesion(T_ADMIN, { resp: "rosa" })}select ${AJUSTE} as mov \\gset
select concat_ws(',', usuario_id = :'rosa', terminal_id = :'t_admin') from retail.movimientos where id = :'mov';`,
  "t,t"
);
caso(
  "registrar_movimiento (ajuste) — terminal administrativa SIN responsable: 42501",
  `${sesion(T_ADMIN)}select pg_temp.intento(format('select retail.registrar_movimiento(%L, %L, ''ajuste'', 1, ''x'', ''nota'', %L)', :'v1', :'tru', :'sub_tru'));`,
  rechazo("responsable_requerido")
);
caso(
  "registrar_movimiento (ajuste) — terminal con responsable AUSENTE (sin marcas): 42501",
  `delete from public.marcajes where persona_id = '${ROSA}';
${sesion(T_ADMIN, { resp: "rosa" })}select pg_temp.intento(format('select retail.registrar_movimiento(%L, %L, ''ajuste'', 1, ''x'', ''nota'', %L)', :'v1', :'tru', :'sub_tru'));`,
  rechazo("responsable_no_presente")
);
caso(
  "registrar_movimiento (ajuste) — Felipe sin encabezado: firma él",
  `${sesion(FELIPE)}select ${AJUSTE} as mov \\gset
select (usuario_id = :'felipe' and terminal_id is null)::text from retail.movimientos where id = :'mov';`,
  "true"
);

// ---- Traslados ----
const ITEMS_TRASLADO = `jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', 2))`;
caso(
  "iniciar_traslado — terminal + Rosa (Trujillo → Lima): lo crea Rosa, con terminal_id; la salida la firma Rosa",
  `${sesion(T_ADMIN, { resp: "rosa" })}select retail.iniciar_traslado(:'tru', :'lim', ${ITEMS_TRASLADO}, now() + interval '1 day') as tr \\gset
select concat_ws(',', t.creado_por = :'rosa', t.terminal_id = :'t_admin',
  (select bool_and(m.usuario_id = :'rosa') from retail.transferencia_items ti join retail.movimientos m on m.id = ti.movimiento_id where ti.transferencia_id = t.id))
  from retail.transferencias t where t.id = :'tr';`,
  "t,t,t"
);
caso(
  "recepción y confirmar_traslado — terminal + Rosa (Lima → Trujillo): recibe, confirma y cierra Rosa",
  `${sesion(FELIPE)}select retail.iniciar_traslado(:'lim', :'tru', ${ITEMS_TRASLADO}, now() + interval '1 day') as tr \\gset
${sesion(T_ADMIN, { resp: "rosa" })}select retail.registrar_recepcion_traslado(:'tr', :'v1', 2) as rec \\gset
select retail.confirmar_traslado(:'tr') as _c \\gset
select concat_ws(',', t.creado_por = :'felipe', t.confirmado_por = :'rosa', t.cerrado_por = :'rosa', t.estado,
  (select bool_and(r.registrado_por = :'rosa' and m.usuario_id = :'rosa' and m.terminal_id = :'t_admin')
     from retail.transferencia_recepciones r join retail.movimientos m on m.id = r.movimiento_id where r.transferencia_id = t.id))
  from retail.transferencias t where t.id = :'tr';`,
  "t,t,t,cerrada,t"
);
caso(
  "confirmar_traslado — terminal SIN responsable: 42501 y el traslado sigue en tránsito",
  `${sesion(FELIPE)}select retail.iniciar_traslado(:'lim', :'tru', ${ITEMS_TRASLADO}, now() + interval '1 day') as tr \\gset
${sesion(T_ADMIN, { resp: "rosa" })}select retail.registrar_recepcion_traslado(:'tr', :'v1', 2) as rec \\gset
${sesion(T_ADMIN)}select pg_temp.intento(format('select retail.confirmar_traslado(%L)', :'tr')) as r \\gset
select :'r' || ';' || (select estado from retail.transferencias where id = :'tr');`,
  (s) => s.startsWith("42501|responsable_requerido") && s.endsWith(";en_transito")
);

// ---- Catálogo (disparador, por la API directa) ----
const COLOR = `insert into retail.colores (codigo, nombre) values ('zz9', 'Color de prueba') returning concat_ws(',', estado, propuesto_por = :'rosa', coalesce(aprobado_por = :'rosa', false));`;
caso(
  "catálogo — terminal administrativa + Rosa crea un color: APROBADO y firmado por Rosa",
  `${sesion(T_ADMIN, { resp: "rosa" })}${COMO_API}${COLOR}`,
  (s) => s.startsWith("aprobado,") && s.endsWith(",t")
);
// ADR-0534 (20261027164000): lo que se crea nace aprobado para cualquiera; antes, la terminal de ventas (sin Catálogo) lo dejaba pendiente.
caso(
  "catálogo — terminal de ventas (sin Catálogo) + Rosa crea un color: también APROBADO (ADR-0534), propuesto y aprobado por Rosa",
  `${sesion(T_VENTAS, { resp: "rosa" })}${COMO_API}${COLOR}`,
  "aprobado,t,t"
);
caso(
  "catálogo — terminal administrativa SIN responsable: el disparador rechaza (42501)",
  `${sesion(T_ADMIN)}${COMO_API}insert into retail.colores (codigo, nombre) values ('zz9', 'Color de prueba');`,
  (s) => s.includes("ERROR_DE_SCRIPT") && s.includes("Elige quién hace esta operación")
);

// ---- Compras (desde 20260923230000 también la firma el responsable) ----
caso(
  "Compras (registrar_compra, true desde 20260923230000): Felipe con x-responsable Rosa → la compra la firma Rosa, igual que una de tienda",
  `insert into retail.proveedores (nombre, activo) values ('ZZ Prueba actor ' || substr(md5(random()::text), 1, 8), true) returning id as prov \\gset
${sesion(FELIPE, { resp: "rosa", ubicacion: "tru" })}select retail.registrar_compra(:'prov', 'TST', 'N' || substr(md5(random()::text), 1, 10), 'credito', :'tru',
  jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'variante_id', :'v1', 'cantidad', 3, 'costo_unitario', 10, 'confirma_costo', true)),
  p_tipo => 'factura', p_fecha_emision => retail.fn_hoy_lima(), p_fecha_vencimiento => retail.fn_hoy_lima() + 10, p_igv_porcentaje => 18) as compra \\gset
select ${AJUSTE} as mov \\gset
select concat_ws(',', (select usuario_id = :'rosa' from retail.compras where id = :'compra'), (select usuario_id = :'rosa' from retail.movimientos where id = :'mov'));`,
  "t,t"
);

/* ------------------------------------------------------------------ */
/* (c) Las dos A MANO: el permiso sigue en la cuenta                   */
/* ------------------------------------------------------------------ */

const VENTA_5 = `, p_descuento_pct => 5, p_motivo_descuento => 'prueba'`;
const VENTA_50 = `, p_descuento_pct => 50, p_motivo_descuento => 'prueba'`;
caso(
  "registrar_venta con 50 % de descuento — terminal con Rosa (integrante, tope 10 %): pasa SIN autorización y firma Rosa",
  `${CAJA_TRU}${sesion(T_VENTAS, { resp: "rosa" })}select pg_temp.intento(format($q$select retail.registrar_venta(%L,
  jsonb_build_array(jsonb_build_object('variante_id', %L, 'cantidad', 1, 'precio_unitario', %L::numeric, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', %L::numeric)), null, gen_random_uuid()${VENTA_50})$q$, :'tru', :'v1', :'v1_precio', :'v1_precio'));`,
  (s) => !s.includes("supera tu tope")
);
caso(
  "registrar_venta con 50 % de descuento — Micaela (tope 10 %) con su cuenta: igual pide autorización, como hoy",
  `${CAJA_TRU}${sesion(MICAELA)}select pg_temp.intento(format($q$select retail.registrar_venta(%L,
  jsonb_build_array(jsonb_build_object('variante_id', %L, 'cantidad', 1, 'precio_unitario', %L::numeric, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', %L::numeric)), null, gen_random_uuid()${VENTA_50})$q$, :'tru', :'v1', :'v1_precio', :'v1_precio'));`,
  (s) => s.startsWith("42501|") && s.includes("supera tu tope")
);
caso(
  "registrar_venta con 5 % de descuento — Micaela (tope 10 %) sin encabezado: pasa, como hoy",
  `${CAJA_TRU}${sesion(MICAELA)}${venta(VENTA_5)} as venta \\gset
select (usuario_id = :'micaela')::text from retail.ventas where id = :'venta';`,
  "true"
);
const APARTAR = `retail.apartar_stock(:'v1', :'tru', 1, 'Clienta de prueba', '999999999', (now() + interval '3 days')::date, null, null)`;
caso(
  "apartar_stock — terminal + Rosa: lo aparta Rosa (creado_por y movimiento)",
  `${sesion(T_VENTAS, { resp: "rosa" })}select ${APARTAR} as ap \\gset
select (creado_por = :'rosa')::text from retail.apartados where id = :'ap';`,
  "true"
);
caso(
  "liberar_apartado — la terminal libera SIEMPRE, aunque el apartado sea de otra persona (Felipe, 2026-09-22)",
  `${sesion(MICAELA)}select ${APARTAR} as ap \\gset
${sesion(T_VENTAS, { resp: "rosa" })}select pg_temp.intento(format('select retail.liberar_apartado(%L, ''entregada'')', :'ap'));`,
  "SIN_ERROR"
);
caso(
  "listar_apartados — en una terminal, puede_liberar es verdadero aunque lo haya apartado otra (igual que el candado)",
  `${sesion(MICAELA)}select ${APARTAR} as ap \\gset
${sesion(T_VENTAS, { resp: "rosa" })}select puede_liberar::text from retail.listar_apartados(:'tru') where id = :'ap';`,
  "true"
);
caso(
  "liberar_apartado — Micaela libera el suyo (como hoy); el movimiento lo firma ella",
  `${sesion(MICAELA)}select ${APARTAR} as ap \\gset
select retail.liberar_apartado(:'ap', 'entregada') as _l \\gset
select concat_ws(',', a.estado, a.cerrado_por = :'micaela') from retail.apartados a where a.id = :'ap';`,
  "liberado,t"
);

console.log(`\n${casos - fallas}/${casos} casos en verde${fallas ? ` — ${fallas} en rojo` : ""} (base: ${BASE}${EN_SECO ? ", en seco" : ""})`);
process.exit(fallas ? 1 : 0);
