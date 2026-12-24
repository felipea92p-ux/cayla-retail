#!/usr/bin/env node
/**
 * Toda función que una cuenta puede llamar pregunta si es del equipo (ADR-0770, `20261223220000_…`), contra el Postgres LOCAL.
 *
 * POR QUÉ EXISTE. Una función `security definer` corre como el dueño: las reglas de fila no la alcanzan, así que la pregunta «¿quién
 * llama?» tiene que estar escrita en ella. Y tener sesión en este proyecto no es ser del equipo (20261015221000). Hasta aquí dependía de
 * que cada quien se acordara, y nada avisaba.
 *
 * QUÉ PROMETE. Toda función `security definer` de `retail` que `authenticated` puede ejecutar cumple las dos cosas, o está en `PUBLICAS`
 * con su motivo:
 *   (a) llega a una puerta del equipo (`PUERTAS`), por ella misma o por una función que llama;
 *   (b) la obedece: llamada DE VERDAD como cuatro cuentas sin acceso (solo Dynamic, alta pendiente, cesada, sin persona), con los mismos
 *       datos con que se llama como el líder, no devuelve un dato ni escribe una fila.
 * Una función nueva que no cumple sale roja con su nombre y con qué hacer. Una declarada que ya no hace falta, también: la lista no guarda
 * permisos viejos.
 *
 * Y LO MISMO EN LAS SUBIDAS (ADR-0775). Un archivo no pasa por una función: quién lo sube lo decide la política de `storage.objects`. Toda
 * política que deja escribir en un bucket `retail-…` cumple las mismas dos cosas: (a) cada condición suya llama a una función que llega a una
 * puerta; (b) con las cuatro cuentas sin acceso, y sin sesión, no se sube, cambia ni borra un archivo en ningún bucket de Retail.
 *
 * CÓMO. En una base PROPIA (`puerta_<pid>`, copia de la local, que se borra al final): la compartida no se toca. Ahí se quitan los candados
 * de forma y se siembra una fila comodín en cada tabla, todas con el mismo id y enlazadas entre sí; cada función recibe ese id y valores
 * armados con el nombre y el tipo de cada parámetro. No depende de lo que traiga el seed. Cada llamada va en su transacción y se deshace.
 *
 * LO QUE NO VE. (1) Una función que solo responde con una combinación de valores que la sonda no arma: ahí queda (a). (2) Repetir un envío
 * con el MISMO identificador al azar y el mismo contenido devuelve la respuesta que ya se dio (`fn_intento_con_huella`): es a propósito, y
 * aquí cada identificador es nuevo. (3) Quién entra a QUÉ módulo: eso es de `pnpm pruebas:roles`. (4) Sin sesión: `anon` solo puede ejecutar
 * las cinco de `candado_produccion_y_anon.mjs`. (5) En una subida, que la política pida el permiso JUSTO a quien sí es del equipo (otra sede,
 * otro módulo): eso es de la prueba de cada pantalla (D13 de `danadas_reportar_arreglar.mjs`).
 *
 * USO
 *   pnpm pruebas:puerta-de-cada-funcion     → necesita el stack local (`npx supabase start`)
 *   … --base <otra>                         → sobre otra base del mismo contenedor · RETAIL_CONTENEDOR_PG=<otro contenedor>
 *   … --ver                                 → además, qué respondió cada función en rojo y cuáles quedaron sin contraste
 *   … --volver-atras                        → no prueba nada: imprime el SQL que deja las funciones como estaban antes de 20261223220000
 */

import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? process.env.CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const arg = (nombre, porDefecto) => (process.argv.includes(nombre) ? process.argv[process.argv.indexOf(nombre) + 1] : porDefecto);
const BASE = arg("--base", "postgres");
const VER = process.argv.includes("--ver");
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRACION = readFileSync(join(RAIZ, "supabase/migrations/20261223220000_cada_funcion_pregunta_si_eres_del_equipo.sql"), "utf8");

/** Las que de verdad dicen «eres del equipo». Las demás (`fn_mi_persona_id`, `fn_terminal_actual`…) dicen quién eres, no si entras. */
const PUERTAS = new Set(["fn_tiene_acceso_retail", "fn_es_lider", "fn_es_admin", "fn_ve_modulo", "fn_mi_rol_id"]);

/** Le responden a cualquier cuenta con sesión A PROPÓSITO, con su motivo. Antes de sumar una: ¿qué vería alguien que ya no trabaja aquí? */
const PUBLICAS = {
  "Vocabulario: temporadas, canales, categorías, empresas y el IGV": [
    "fn_temporadas()", "fn_calendario_estaciones()", "fn_ocurrencia_temporada(text,timestamp with time zone)", "fn_tasa_igv(date)",
    "fn_canales_venta()", "fn_categorias_gasto()", "fn_tipos_activo()", "fn_empresas()", "fn_empresas_de_sede(uuid)", "fn_empresa_casa_id()",
    "empresas_de_la_venta(ventas)",
  ],
  "La página del club, que se ve sin cuenta": [
    "fn_club_pagina(uuid)", "fn_club_puntos_vigentes()", "fn_club_textos_legales()", "fn_club_textos_vigentes()",
  ],
  // Las dos que reciben una fecha piden la puerta si es una que viene (caso «lo que viene»).
  "Las ofertas de HOY, que también muestra la tienda web": [
    "fn_campanas_en_sede(date,integer,uuid[],uuid)", "fn_campana_rige_en_sede(uuid,uuid)", "fn_ofertas_de_grupo(date,uuid,jsonb,integer)",
    "ofertas_de_grupo_vigentes(uuid)", "ofertas_de_monto_vigentes(uuid)",
  ],
  // `campanas_firma` es una llave de contadores y el día (ADR-0758): dice que algo cambió, no qué.
  "Una fecha, un contador o un identificador: no dice nada del negocio": [
    "fn_catalogo_version()", "campanas_firma(uuid)", "fn_fecha_contable(uuid,date)", "fn_rol_por_clave(text)", "fn_exige_responsable()",
    "fn_mermas_asientan_desde()", "fn_sobrantes_asientan_desde()", "fn_cambios_con_documentos_desde()",
  ],
  "Quién soy: solo contesta sobre la cuenta que pregunta": [
    "fn_mi_sesion()", "fn_mi_persona_id()", "fn_actor_persona_id(boolean)", "fn_guia_quien()", "fn_mi_sede_de_partida()",
    "fn_ubicacion_actual_persona()", "fn_persona_actual_resumen()", "fn_mi_pantalla_principal()", "fn_mensaje_pedidos_web_mio()",
    "fn_alcanzo_a(uuid)", "fn_modulos_que_no_tengo(text[])", "fn_terminal_actual()", "fn_mi_terminal()", "fn_terminal_firma_respaldo()",
  ],
  "Lo suyo fuera del ERP: su foto de perfil, que es de Dynamic, y apagar los avisos de su propio teléfono": [
    "actualizar_mi_foto_perfil(text)", "pedidos_web_push_apagar(text)", "fn_pedidos_web_push_estado(text)",
  ],
  "Contesta que no, con palabras en vez de un error": [
    "validar_precio_en_recepcion(uuid,uuid,numeric,text)", "validar_precios_en_recepcion(uuid,uuid,jsonb,text)",
  ],
  "Retirada: siempre contesta que ya no se usa": ["agregar_terminal(uuid,uuid,text)"],
};

/** Cambian en otra migración que va en camino: mientras tanto valen de las dos maneras. Cuando esa llega a `main`, salen de aquí (y la que
 *  queda pública pasa a PUBLICAS, con su motivo). La prueba avisa, sin ponerse roja. Hoy, ninguna.
 *  Forma: "fn_nombre(uuid)": { en: "20261231000000 (ADR-0000)", queda: "con puerta" | "pública" } */
const EN_CAMINO = {};

/** Los buckets donde nadie sube con su cuenta, con su motivo. Los demás los tiene que poder usar el líder (si no, el caso no prueba nada). */
const SOLO_EL_SERVIDOR = { "retail-fotos-por-qr": "la foto llega por un código, sin cuenta: la guarda el servidor con su llave" };

// ============================== La migración, leída de su archivo ==============================
const REEMPLAZOS = [...MIGRACION.matchAll(/^select pg_temp\.reemplazar_anclado\(\n  '([^']+)',\n  \$v\$([\s\S]*?)\$v\$,\n  \$n\$([\s\S]*?)\$n\$\n\);/gm)]
  .map(([, firma, viejo, nuevo]) => ({ firma, viejo, nuevo }));
const MD5_DE_ANTES = new Map([...MIGRACION.matchAll(/^    \('([^']+)', array\['([0-9a-f]{32})', '[0-9a-f]{32}'\]\)/gm)].map(([, f, m]) => [f, m]));
const INTERNAS = [...MIGRACION.matchAll(/^revoke execute on function (retail\.[^;]+?) from public, anon, authenticated;/gm)].map((m) => m[1]);
const firmaCorta = (f) => f.replace("retail.", "").replaceAll(", ", ",");
const DE_LA_MIGRACION = new Set(REEMPLAZOS.map((r) => firmaCorta(r.firma)));
if (REEMPLAZOS.length !== MD5_DE_ANTES.size || REEMPLAZOS.length === 0 || INTERNAS.length === 0) {
  throw new Error("No pude leer los reemplazos de la migración: cambió su forma. Ajusta las tres expresiones de arriba.");
}

if (process.argv.includes("--volver-atras")) {
  console.log(`-- Vuelta atrás de 20261223220000 (ADR-0770): las ${REEMPLAZOS.length} funciones con el cuerpo de antes y las ${INTERNAS.length} piezas internas con su permiso. Una sola ejecución.
set search_path = retail, public, extensions;
set lock_timeout = '3s';
do $volver$
begin
${REEMPLAZOS.map((r) => `  execute replace(pg_get_functiondef('${r.firma}'::regprocedure), $n$${r.nuevo}$n$, $v$${r.viejo}$v$);`).join("\n")}
end
$volver$;
${INTERNAS.map((f) => `grant execute on function ${f} to authenticated;`).join("\n")}
do $comprobar$
declare r record;
begin
  for r in select * from (values
${[...MD5_DE_ANTES].map(([f, m]) => `    ('${f}', '${m}')`).join(",\n")}
  ) as t(firma, md5_de_antes) loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = r.firma::regprocedure) <> r.md5_de_antes then
      raise exception '% no volvió a su cuerpo de antes: no se cambió nada.', r.firma;
    end if;
  end loop;
end
$comprobar$;
select 'VOLVIÓ ATRÁS: las ${REEMPLAZOS.length + INTERNAS.length} funciones están como antes de 20261223220000' as resultado;`);
  process.exit(0);
}

// ============================== La base propia ==============================
const inicio = Date.now();
const PROPIA = `puerta_${process.pid}`;
const U = "77777777-7777-4777-8777-777777777777"; // el comodín: la cuenta, la persona y cada fila sembrada
const TERMINAL = "77777777-7777-4777-8777-7777777777a2";
const INTEGRANTE = "77777777-7777-4777-8777-7777777777a3";

const docker = (args, input) => execFileSync("docker", ["exec", ...(input === undefined ? [] : ["-i"]), CONTENEDOR, ...args], { input, encoding: "utf8", maxBuffer: 1 << 29, stdio: ["pipe", "pipe", "pipe"] });
const argsPsql = (base, parar = 1) => ["psql", "-q", "-U", "supabase_admin", "-d", base, "-v", `ON_ERROR_STOP=${parar}`, "-At", "-f", "-"];
const psql = (sql, base) => docker(argsPsql(base), sql);
/** Lo mismo sin esperar: las cuentas corren a la vez, cada una en su copia. */
const psqlAparte = (sql, base) => new Promise((listo, fallo) => {
  const hijo = spawn("docker", ["exec", "-i", CONTENEDOR, ...argsPsql(base, 0)]);
  let salida = "", errores = "";
  hijo.stdout.on("data", (d) => (salida += d));
  hijo.stderr.on("data", (d) => (errores += d));
  hijo.on("error", fallo);
  hijo.on("close", (codigo) => (codigo ? fallo(new Error(errores)) : listo({ salida, errores })));
  hijo.stdin.end(sql);
});
const administrar = (sql) => psql(sql, "postgres");
const lit = (s) => `'${String(s).replaceAll("'", "''")}'`;

/** Cada cuenta sin acceso, por lo que le falta. Cada una en su copia de la base. */
const SIN_ACCESO = {
  solo_dynamic: `delete from retail.colaboradores where persona_id = '${U}';`,
  pendiente: `update retail.colaboradores set estado = 'pendiente_aprobacion' where persona_id = '${U}';`,
  cesada: `update public.personas set estado = 'cesado' where id = '${U}';`,
  sin_persona: `update public.personas set auth_user_id = null where id = '${U}';`,
};
const COPIAS = Object.keys(SIN_ACCESO).map((c) => `${PROPIA}_${c}`);
const limpiar = () => {
  for (const b of [...COPIAS, PROPIA]) try { administrar(`drop database if exists ${b} with (force);`); } catch { /* relleno-a-proposito: si no se pudo borrar, la próxima corrida lo barre */ }
};
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { limpiar(); process.exit(130); });

/** Una fila comodín por tabla: mismo id en todas, enlazadas; los catálogos con llave de texto, por su primera fila. */
const ESCENA = `
create schema sonda;
-- El primer valor de cada lista cerrada (estado, tipo, medio…), leído de su candado antes de quitarlos.
create table sonda.valores as
  select conrelid as tabla, conkey[1] as columna, min((regexp_match(pg_get_constraintdef(oid), 'ANY \\(\\(?ARRAY\\[''([^'']*)'''))[1]) as valor
    from pg_constraint where connamespace = 'retail'::regnamespace and contype = 'c' and cardinality(conkey) = 1 group by 1, 2;
do $$ declare r record; begin
  for r in select conrelid::regclass as t, conname from pg_constraint where connamespace = 'retail'::regnamespace and contype = 'c' loop
    execute format('alter table %s drop constraint %I', r.t, r.conname);
  end loop;
end $$;
create table sonda.sin_fila (tabla text, porque text);
create function sonda.por_tipo(t text) returns text language sql immutable as $$
  select case
    when t = 'uuid' then '${`''${U}''::uuid`}'
    when t = 'uuid[]' then 'array[''${U}''::uuid]'
    when t like 'timestamp%' then 'now() - interval ''1 day'''
    when t = 'date' then '(now() at time zone ''America/Lima'')::date'
    when t = 'boolean' then 'true'
    when t in ('integer', 'bigint', 'smallint', 'numeric', 'real', 'double precision') then '1'
    when t in ('jsonb', 'json') then '''{}''::jsonb'
    when t like 'time%' then '''10:00''::time'
    when t = 'interval' then '''1 day''::interval'
    when t = 'inet' then '''127.0.0.1''::inet'
    when t = 'bytea' then '''\\x00''::bytea'
    when t like '%range' then format('%s(null, null)', t)
    when t like '%[]' then format('array[%s]::%s', case when t = 'text[]' then '''zz''' else '1' end, t)
    else format('''zz''::%s', t)
  end
$$;
do $sembrar$
declare t record; v_sql text;
begin
  set local session_replication_role = replica;
  for t in select c.oid, c.oid::regclass as tabla from pg_class c
            where c.relnamespace = 'retail'::regnamespace and c.relkind in ('r', 'p') and not c.relispartition order by 2::text loop
    select coalesce(format('insert into %s (%s) values (%s)', t.tabla, string_agg(quote_ident(x.columna), ', ' order by x.n), string_agg(x.valor, ', ' order by x.n)),
                    format('insert into %s default values', t.tabla))
      into v_sql
      from (
        select a.attname as columna, a.attnum as n,
               case when b.tipo = 'uuid' then sonda.por_tipo('uuid')
                    when k.confrelid is not null then format('coalesce((select %I from %s order by 1 limit 1), %s)', rk.attname, k.confrelid::regclass, sonda.por_tipo(b.tipo))
                    when v.valor is not null then format('%L::%s', v.valor, b.tipo)
                    else sonda.por_tipo(b.tipo) end as valor
          from pg_attribute a
          cross join lateral (select format_type(a.atttypid, null) as tipo) b
          left join sonda.valores v on v.tabla = a.attrelid and v.columna = a.attnum
          left join lateral (select f.confrelid, f.confkey[1] as llave from pg_constraint f
                              where f.contype = 'f' and f.conrelid = a.attrelid and f.conkey = array[a.attnum] limit 1) k on true
          left join pg_attribute rk on rk.attrelid = k.confrelid and rk.attnum = k.llave
         where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and a.attidentity = ''
           -- Con valor por defecto, el suyo. Una fecha que puede faltar (cerrada, anulada, archivada…), sin poner: la fila está viva.
           and (b.tipo = 'uuid' or not a.atthasdef)
           and (a.attnotnull or b.tipo !~ '^(timestamp|date)')
      ) x;
    begin
      execute v_sql;
    exception when others then insert into sonda.sin_fila values (t.tabla::text, sqlerrm);
    end;
  end loop;
end $sembrar$;
-- Las tres cuentas con acceso: el líder (el comodín), una integrante y una terminal.
set session_replication_role = replica;
insert into auth.users (id, aud, role, email) select x, 'authenticated', 'authenticated', x || '@prueba.invalid' from unnest(array['${U}', '${TERMINAL}', '${INTEGRANTE}']::uuid[]) x;
insert into public.sedes (id, codigo, nombre, tipo, ciudad) values ('${U}', 'ZZ', 'Tienda comodín', 'tienda', 'Lima');
insert into public.personas (id, auth_user_id, nombres, apellidos, rol, estado, sede_base_id, foto_url) values
  ('${U}', '${U}', 'Persona', 'Comodín', 'admin', 'activo', '${U}', 'https://prueba.invalid/foto.jpg'),
  ('${INTEGRANTE}', '${INTEGRANTE}', 'Integrante', 'Comodín', 'integrante', 'activo', '${U}', null);
update retail.ubicaciones set nombre = 'Tienda comodín', activo = true, tipo = 'tienda' where id = '${U}';
update retail.sububicaciones set tipo = 'piso_venta' where id = '${U}';
update retail.colaboradores set rol = 'lider', rol_id = (select id from retail.roles where clave = 'lider'), estado = 'activo', terminal = null where persona_id = '${U}';
insert into retail.colaboradores (persona_id, rol, estado, ubicacion_asignada_id, rol_id)
  values ('${INTEGRANTE}', 'colaborador', 'activo', '${U}', (select id from retail.roles where clave = 'integrante'));
update retail.terminales set auth_user_id = '${TERMINAL}', activo = true, tipo = 'ventas', rol_id = (select id from retail.roles where clave = 'terminal_ventas') where id = '${U}';
delete from retail.colaboradores_suspendidos where persona_id = '${U}';
-- La cuenta de dinero es el fondo de la persona comodín, con una rendición por aprobar; y hay stock y una venta de hoy.
update retail.cuentas_dinero set tipo = 'fondo' where id = '${U}';
update retail.stock set cantidad = 5 where variante_id = '${U}';
-- La oferta comodín es de grupo (lleva 2, paga 1), rige 60 días y no le cede a otra; y la prenda vale distinto en su tienda que en su grilla.
update retail.campana_reglas set estado = 'activa', tipo = 'nxm', lleva = 2, paga = 1, porcentaje = null, hasta = desde + 60, incluye_claure = true where id = '${U}';
update retail.empresas set entra_a_campanas = true where id = '${U}';
delete from retail.campana_regla_cesiones where cede_regla_id = '${U}';
update retail.precios_sede_variante set precio = 2 where variante_id = '${U}';
set session_replication_role = origin;

-- La sonda: corre \`p_sql\` como \`authenticated\` y cuenta qué devolvió, en qué tablas escribió o con qué error salió. Quien la llama deshace.
create function sonda.escrito() returns jsonb language sql volatile as $$
  select coalesce(jsonb_agg(c.oid::regclass::text), '[]') from pg_class c
   where c.relkind = 'r' and c.relnamespace <> 'sonda'::regnamespace
     and pg_stat_get_xact_tuples_inserted(c.oid) + pg_stat_get_xact_tuples_updated(c.oid) + pg_stat_get_xact_tuples_deleted(c.oid) > 0
$$;
create function sonda.llamar(p_oid oid, p_variante text, p_sql text, p_void boolean, p_rol text default 'authenticated') returns jsonb language plpgsql volatile as $$
declare v jsonb; v_mensaje text; v_codigo text; v_id jsonb := jsonb_build_object('oid', p_oid::int, 'v', p_variante);
begin
  execute format('set local role %I', p_rol);
  if p_void then execute p_sql; else execute p_sql into v; end if;
  set local role supabase_admin;
  -- Sin número de transacción no se escribió nada: así casi ninguna llamada paga el recorrido de las tablas.
  if pg_current_xact_id_if_assigned() is not null then
    v_id := v_id || jsonb_build_object('w', sonda.escrito());
    perform pg_stat_force_next_flush();  -- la cuenta empieza de cero en la llamada siguiente
  end if;
  return v_id || jsonb_build_object('r', v);
exception when others then
  get stacked diagnostics v_mensaje = message_text, v_codigo = returned_sqlstate;
  if pg_current_xact_id_if_assigned() is not null then perform pg_stat_force_next_flush(); end if;
  return v_id || jsonb_build_object('e', v_codigo, 'm', v_mensaje);
end $$;
grant usage on schema sonda to authenticated, service_role;
`;

/** El control: cinco funciones hechas a propósito. Cuatro tienen que salir rojas, cada una por su motivo; la quinta, verde. */
const CONTROL = `
create function retail.fn_zz_lee() returns table (id uuid, codigo text) language sql stable security definer set search_path = retail as 'select p.id, p.codigo from productos p';
create function retail.fn_zz_escribe(p_producto_id uuid) returns void language sql volatile security definer set search_path = retail as 'update productos set codigo = codigo where id = p_producto_id';
create function retail.fn_zz_pregunta_y_no_obedece() returns table (id uuid, del_equipo boolean) language sql stable security definer set search_path = retail as 'select p.id, retail.fn_tiene_acceso_retail() from productos p';
create function retail.fn_zz_vacia_sin_puerta(p_codigo text) returns setof uuid language sql stable security definer set search_path = retail as 'select p.id from productos p where p.codigo = p_codigo || ''-no-existe''';
create function retail.fn_zz_con_puerta() returns table (id uuid, codigo text) language sql stable security definer set search_path = retail as 'select p.id, p.codigo from productos p where (select retail.fn_tiene_acceso_retail())';
grant execute on function retail.fn_zz_lee(), retail.fn_zz_escribe(uuid), retail.fn_zz_pregunta_y_no_obedece(), retail.fn_zz_vacia_sin_puerta(text), retail.fn_zz_con_puerta() to authenticated;
`;
const DEL_CONTROL = {
  "fn_zz_lee()": "responde",
  "fn_zz_escribe(uuid)": "escribe",
  "fn_zz_pregunta_y_no_obedece()": "responde",
  "fn_zz_vacia_sin_puerta(text)": "sin puerta",
  "fn_zz_con_puerta()": null,
};

/** Los archivos: uno sembrado en cada bucket de Retail y una sonda que, con la cuenta de la sesión, intenta subir otro y cambiar y borrar ese.
 *  Leer queda abierto en esta base: aquí se mide quién ESCRIBE, y una lectura cerrada lo taparía (un `where` solo alcanza lo que se lee). */
const SONDA_STORAGE = `
insert into storage.buckets (id, name) select x, x from unnest(array['retail-zz-abierto', 'retail-zz-no-obedece', 'retail-zz-con-permiso']) x;
create policy retail_zz_abierto on storage.objects using (bucket_id = 'retail-zz-abierto') with check (bucket_id = 'retail-zz-abierto');
create policy retail_zz_no_obedece on storage.objects for insert to authenticated
  with check (bucket_id = 'retail-zz-no-obedece' and (select retail.fn_tiene_acceso_retail()) is not null);
create policy retail_zz_con_permiso on storage.objects to authenticated
  using (bucket_id = 'retail-zz-con-permiso' and (select retail.fn_tiene_acceso_retail()))
  with check (bucket_id = 'retail-zz-con-permiso' and (select retail.fn_tiene_acceso_retail()));
create policy zz_leer_todo on storage.objects for select using (true);
insert into storage.objects (bucket_id, name) select id, '${U}/foto.jpg' from storage.buckets where id like 'retail-%';
create function sonda.en_storage(p_rol text) returns jsonb language plpgsql volatile as $$
declare v_bucket text; v_orden text; v_filas bigint; v_hizo jsonb := '[]';
begin
  perform set_config('storage.allow_delete_query', 'true', true);  -- como borra Storage: sin esto un disparador frena a todos y no se mide la política
  for v_bucket, v_orden in select b.id, o from storage.buckets b, unnest(array['sube', 'cambia', 'borra']) o where b.id like 'retail-%' order by 1, 2 desc loop
    begin
      execute format('set local role %I', p_rol);
      case v_orden
        when 'sube' then insert into storage.objects (bucket_id, name) values (v_bucket, '${U}/otra.jpg');
        when 'cambia' then update storage.objects set metadata = '{}' where bucket_id = v_bucket and name = '${U}/foto.jpg';
        else delete from storage.objects where bucket_id = v_bucket and name = '${U}/foto.jpg';
      end case;
      get diagnostics v_filas = row_count;
      set local role supabase_admin;
      if v_filas > 0 then v_hizo := v_hizo || to_jsonb(v_orden || ' ' || v_bucket); end if;
    exception when insufficient_privilege then null;  -- «no tienes permiso»; cualquier otro error corta la prueba
    end;
  end loop;
  return v_hizo;
end $$;
`;
/** Las políticas que dejan escribir en los buckets de Retail (por su nombre o por el bucket que nombran), con cada condición que ponen. */
const POLITICAS_DE_ESCRITURA = `
select coalesce(jsonb_agg(jsonb_build_object('nombre', polname, 'condiciones', to_jsonb(array_remove(array[usa, con], null))) order by polname), '[]')
  from pg_policy, lateral (select pg_get_expr(polqual, polrelid) as usa, pg_get_expr(polwithcheck, polrelid) as con) x
 where polrelid = 'storage.objects'::regclass and polcmd <> 'r' and polpermissive and (polname like 'retail\\_%' or concat(usa, con) like '%retail-%');`;
/** El control de las subidas: una política que no pregunta, una que pregunta y no obedece, y una bien hecha. */
const TODO = (bucket) => ["sube", "cambia", "borra"].map((o) => `${o} ${bucket}`);
const DEL_CONTROL_STORAGE = {
  sin_pregunta: ["retail_zz_abierto"],
  sin_acceso: [...TODO("retail-zz-abierto"), "sube retail-zz-no-obedece"],
  sin_sesion: TODO("retail-zz-abierto"),
  lider: [...TODO("retail-zz-abierto"), "sube retail-zz-no-obedece", ...TODO("retail-zz-con-permiso")],
};

// ============================== Con qué se llama cada función ==============================
const POR_NOMBRE = [
  [/color/, "NEG"], [/ruc|num_doc|numero_doc/, "20123456789"], [/dni|documento/, "12345678"], [/cel|telefono|whatsapp|contacto/, "999999999"],
  [/correo|email/, "a@prueba.invalid"], [/modulo/, "vender"], [/serie/, "B001"], [/moneda/, "PEN"], [/temporada/, "verano"],
  [/medio|metodo|forma_pago/, "efectivo"], [/canal/, "retail"], [/hora/, "10:00"], [/^(p_)?numero/, "1"], [/busqueda|termino/, "z"],
  [/motivo|nota|comentario|detalle|descripcion|razon|explicacion/, "Motivo de prueba, largo y claro"],
];
/** Un texto que la función acepte: el primero con que ella misma compara ese parámetro (`p_tipo in ('a', …)`); si no compara, por su nombre. */
function textoPara(nombre, cuerpo) {
  const suyo = `${nombre}'?\\)?`;
  for (const forma of [`${suyo}\\s*(?:not\\s+)?in\\s*\\(\\s*'([^']+)'`, `${suyo}\\s*(?:=|<>|is distinct from|is not distinct from)\\s*'([^']+)'`,
    `coalesce\\(\\s*${nombre}\\s*,\\s*'[^']*'\\s*\\)\\s*(?:not\\s+)?in\\s*\\(\\s*'([^']+)'`, `case\\s+${nombre}\\s+when\\s+'([^']+)'`]) {
    const m = cuerpo.match(new RegExp(forma, "i"));
    if (m) return m[1];
  }
  return POR_NOMBRE.find(([re]) => re.test(nombre))?.[1] ?? "zz";
}
const HOY = new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10); // en Lima
/** El contenido de un jsonb: las llaves que la función lee, cada una con un valor por su nombre. */
function jsonPara(nombre, cuerpo) {
  if (new RegExp(`jsonb_array_elements_text\\s*\\(\\s*(?:coalesce\\()?\\s*${nombre}\\b`, "i").test(cuerpo)) return [U];
  const llaves = new Set([...cuerpo.matchAll(/(?:->>?|\?)\s*'([a-z][a-z0-9_]*)'/gi)].map((m) => m[1]));
  for (const m of cuerpo.matchAll(/jsonb_to_record(?:set)?\s*\([^)]*\)\s*(?:as)?\s*\w*\s*\(([^)]*)\)/gi)) for (const c of m[1].split(",")) llaves.add(c.trim().split(/\s+/)[0]);
  const objeto = Object.fromEntries([...llaves].slice(0, 60).map((k) => [k,
    /(^|_)id$|_por$/.test(k) ? U : /ids$/.test(k) ? [U]
      : /fecha|^desde|^hasta|vence|_el$|_en$/.test(k) ? HOY
        : /cantidad|monto|precio|costo|total|pct|neto|igv|saldo|valor|puntos|orden|dias|metros|unidades|importe|descuento|contad/.test(k) ? 1
          : /^(es_|incluye|confirm|activ|aplica|sin_|con_)/.test(k) ? false
            : /items|lineas|variantes|pagos|prendas|colores|tallas|filas|telas/.test(k) ? [] : textoPara(k, cuerpo)]));
  return /s$/.test(nombre) || new RegExp(`jsonb_(?:array_elements|array_length|to_recordset)\\s*\\(\\s*(?:coalesce\\()?\\s*${nombre}\\b`, "i").test(cuerpo) ? [objeto] : objeto;
}
function valorPara(nombre, tipo, cuerpo, distinto) {
  if (tipo === "uuid") return /token|llave|lote$/.test(nombre) ? "gen_random_uuid()" : `${lit(U)}::uuid`; // el de un envío, siempre nuevo
  if (tipo === "uuid[]") return `array[${lit(U)}]::uuid[]`;
  if (tipo === "text" || tipo === "character varying") return lit(textoPara(nombre, cuerpo));
  if (tipo === "text[]") return `array[${lit(textoPara(nombre.replace(/s$/, ""), cuerpo))}]::text[]`;
  if (tipo === "jsonb" || tipo === "json") return `${lit(JSON.stringify(jsonPara(nombre, cuerpo)))}::${tipo}`;
  if (tipo === "boolean") return String(distinto);
  if (tipo === "date") return /mes/.test(nombre) ? `date_trunc('month', date ${lit(HOY)})::date` : `date ${lit(HOY)} ${/desde/.test(nombre) ? "- 30" : /vence|prometida|estimada|entrega/.test(nombre) ? "+ 10" : "+ 0"}`;
  if (tipo.startsWith("timestamp")) return /desde|cursor/.test(nombre) ? "now() - interval '30 days'" : /estimada|vence/.test(nombre) ? "now() + interval '5 days'" : "now()";
  if (tipo === "interval") return "interval '30 days'";
  if (tipo.startsWith("time")) return "time '10:00'";
  if (/^(integer|bigint|smallint)$/.test(tipo)) return /limite|dias|minutos|horas/.test(nombre) ? "30" : /anio/.test(nombre) ? HOY.slice(0, 4) : `1::${tipo}`;
  if (tipo === "numeric") return "10";
  if (/^(integer|bigint|smallint|numeric)\[\]$/.test(tipo)) return `array[1]::${tipo}`;
  return `null::${tipo}`;
}
/** Las formas de llamarla: solo lo obligatorio, todo, y todo con lo que es sí/no al revés. */
function llamadasDe(f) {
  const con = (cuantos, distinto) => f.tipos.slice(0, cuantos).map((t, i) => (f.nombres[i] ? `${f.nombres[i]} => ` : "") + valorPara(f.nombres[i] ?? "", t, f.cuerpo, distinto)).join(", ");
  const formas = new Map([[con(f.tipos.length - f.opcionales, false), "minima"]]);
  for (const [variante, distinto] of [["llena", false], ["al_reves", true]]) { const a = con(f.tipos.length, distinto); if (!formas.has(a)) formas.set(a, variante); }
  if (f.nombres.includes("p_hoy")) formas.set(con(f.tipos.length, false).replace(/(p_hoy => date '[^']+' \+) 0/, "$1 20"), "lo_que_viene");
  return [...formas].map(([args, variante]) => {
    const llamada = `retail.${f.nombre}(${args})`;
    const sql = f.retorno === "void" ? `select ${llamada}` : f.en_filas ? `select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (select * from ${llamada} limit 200) t` : `select to_jsonb(${llamada})`;
    return { variante, sql, void: f.retorno === "void" };
  });
}
const sesion = (cuenta) => `select set_config('request.jwt.claim.sub', '${cuenta}', false), set_config('request.jwt.claims', '${cuenta ? JSON.stringify({ sub: cuenta, role: "authenticated" }) : ""}', false);\n`;
const guion = (funciones, cuenta, rol = "authenticated") => `set statement_timeout = '30s'; set lock_timeout = '5s';\n${sesion(cuenta)}`
  + funciones.flatMap((f) => f.llamadas.map((l) => `begin; select 'R' || sonda.llamar(${f.oid}, '${l.variante}', $sonda$${l.sql}$sonda$, ${l.void}, '${rol}')::text; rollback;`)).join("\n");
/** oid → forma → respuesta. */
async function llamar(funciones, cuenta, base, rol) {
  const { salida, errores } = await psqlAparte(guion(funciones, cuenta, rol), base);
  if (/ERROR/.test(errores)) throw new Error(`La sonda falló en ${base}: ${errores.slice(0, 600)}`);
  const r = new Map();
  for (const linea of salida.split("\n")) if (linea.startsWith("R{")) { const x = JSON.parse(linea.slice(1)); r.set(`${x.oid}/${x.v}`, x); }
  return r;
}

// ============================== El veredicto ==============================
/** Nada que contar: null, vacío, cero, «no», o un objeto o una lista solo con eso. */
const vacio = (x) => x === null || x === undefined || x === "" || x === false || x === 0 || (typeof x === "object" && Object.values(x).every(vacio));
const escribio = (r) => (r?.w ?? []).length > 0;

const nombradas = (texto) => [...texto.matchAll(/\b([a-z_][a-z0-9_]*)\s*\(/g)].map((m) => m[1]);
/** ¿Esta función llega a una puerta, por ella misma o por una que llama? */
function alcance(cuerpos) {
  const hijas = new Map([...cuerpos].map(([n, c]) => [n, new Set(nombradas(c).filter((x) => cuerpos.has(x) && x !== n))]));
  return (nombre) => {
    const cola = [nombre], vistas = new Set(cola);
    for (const n of cola) { if (n !== nombre && PUERTAS.has(n)) return true; for (const h of hijas.get(n) ?? []) if (!vistas.has(h)) { vistas.add(h); cola.push(h); } }
    return PUERTAS.has(nombre);
  };
}

function juzgar(funciones, porCuenta, llega) {
  return funciones.map((f) => {
    const v = { firma: f.firma, problema: null, ejemplo: "", contraste: false };
    for (const l of f.llamadas) {
      const lider = porCuenta.lider.get(`${f.oid}/${l.variante}`);
      for (const c of Object.keys(SIN_ACCESO)) {
        const r = porCuenta[c].get(`${f.oid}/${l.variante}`);
        if (!r || !lider) throw new Error(`${f.firma} no contestó (${c}, ${l.variante})`);
        if (/^(57014|40P01|55P03|53)/.test(r.e ?? "")) throw new Error(`${f.firma} no se pudo medir como ${c}: ${r.e} ${r.m}`);
        const problema = escribio(r) ? "escribe" : "r" in r && !vacio(r.r) ? "responde" : null;
        if (problema && v.problema !== "escribe") Object.assign(v, { problema, ejemplo: `${c}: ${escribio(r) ? r.w.join(", ") : JSON.stringify(r.r).slice(0, 200)}` });
        if (JSON.stringify([lider.r, lider.w, lider.e, lider.m]) !== JSON.stringify([r.r, r.w, r.e, r.m])) v.contraste = true;
        v.lider = JSON.stringify(lider.e ? [lider.e, lider.m] : lider.r).slice(0, 160);
      }
    }
    if (!v.problema && !llega(f.nombre)) v.problema = "sin puerta";
    return v;
  });
}

// ============================== La corrida ==============================
let casos = 0, rojos = 0;
function esperar(nombre, bien, detalle) {
  casos++;
  if (bien) return console.log(`✓ ${nombre}`);
  rojos++;
  console.log(`✗ ${nombre}\n    ${(Array.isArray(detalle) ? detalle.join("\n    ") : String(detalle ?? ""))}`);
}
const seg = () => `${((Date.now() - inicio) / 1000).toFixed(0)} s`;

async function correr() {
  // Lo que dejó una corrida cortada hace más de una hora no se queda ocupando disco.
  for (const b of administrar(`select datname from pg_database where datname ~ '^puerta_[0-9]+' and (pg_stat_file('base/' || oid || '/PG_VERSION')).modification < now() - interval '1 hour';`).split("\n").filter(Boolean)) administrar(`drop database if exists ${b} with (force);`);
  // Desde `template0`, que nadie usa: con `template1` (lo de siempre) dos corridas a la vez se estorban.
  administrar(`create database ${PROPIA} template template0;`);
  // Sin esperar al disco en cada objeto (son miles): si algo se cortara, esta base igual se bota.
  docker(["bash", "-c", `pg_dump -U supabase_admin -d ${BASE} | PGOPTIONS='-c synchronous_commit=off' psql -q -U supabase_admin -d ${PROPIA} > /dev/null 2>&1`]);
  psql(`${ESCENA}\n${CONTROL}`, PROPIA);
  const conStorage = psql("select to_regclass('storage.objects') is not null;", PROPIA).trim() === "t";
  if (conStorage) psql(SONDA_STORAGE, PROPIA);
  const sinFila = psql("select tabla || ': ' || porque from sonda.sin_fila order by 1;", PROPIA).split("\n").filter(Boolean);
  const funciones = JSON.parse(psql(`
    select jsonb_agg(jsonb_build_object('oid', p.oid::int, 'nombre', p.proname, 'firma', replace(p.oid::regprocedure::text, 'retail.', ''), 'cuerpo', p.prosrc,
             'tipos', (select coalesce(jsonb_agg(format_type(t, null) order by n), '[]') from unnest(p.proargtypes::oid[]) with ordinality x(t, n)),
             'nombres', coalesce(to_jsonb(p.proargnames), '[]'), 'opcionales', p.pronargdefaults, 'retorno', p.prorettype::regtype::text,
             'en_filas', p.proretset or t.typtype <> 'b') order by p.proname, p.oid)
      from pg_proc p join pg_type t on t.oid = p.prorettype
     where p.pronamespace = 'retail'::regnamespace and p.prosecdef and p.prokind = 'f' and t.typname not in ('trigger', 'event_trigger')
       and has_function_privilege('authenticated', p.oid, 'execute');`, PROPIA));
  for (const f of funciones) f.llamadas = llamadasDe(f);
  const cuerpos = new Map();
  for (const [n, c] of JSON.parse(psql("select jsonb_agg(jsonb_build_array(proname, prosrc)) from pg_proc where pronamespace = 'retail'::regnamespace;", PROPIA))) {
    cuerpos.set(n, `${cuerpos.get(n) ?? ""}\n${c.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, "")}`);
  }
  console.log(`  (base propia y escena listas en ${seg()}: ${funciones.length} funciones, ${funciones.reduce((s, f) => s + f.llamadas.length, 0)} llamadas por cuenta)`);

  for (const [c, sql] of Object.entries(SIN_ACCESO)) {
    administrar(`create database ${PROPIA}_${c} template ${PROPIA};`);
    psql(`set session_replication_role = replica; ${sql}`, `${PROPIA}_${c}`);
  }
  const cuentas = ["lider", ...Object.keys(SIN_ACCESO)];
  const respuestas = await Promise.all(cuentas.map((c) => llamar(funciones, U, c === "lider" ? PROPIA : `${PROPIA}_${c}`)));
  const porCuenta = Object.fromEntries(cuentas.map((c, i) => [c, respuestas[i]]));
  // Las de la migración, además, como las otras dos cuentas que sí entran y sin persona (en la misma base que el líder: después de él).
  const suyas = funciones.filter((f) => DE_LA_MIGRACION.has(f.firma));
  porCuenta.integrante = await llamar(suyas, INTEGRANTE, PROPIA);
  porCuenta.terminal = await llamar(suyas, TERMINAL, PROPIA);
  porCuenta.sin_sesion = await llamar(suyas, "", PROPIA, "postgres");
  const llega = alcance(cuerpos);
  const subidas = conStorage ? await probarSubidas(llega) : null;
  console.log(`  (llamadas y subidas hechas a los ${seg()})`);
  return { funciones, suyas, sinFila, porCuenta, subidas, veredictos: juzgar(funciones, porCuenta, llega) };
}

/** Qué política no pregunta, leída en su texto; y qué logra escribir cada cuenta, intentándolo. */
async function probarSubidas(llega) {
  const politicas = JSON.parse(psql(POLITICAS_DE_ESCRITURA, PROPIA));
  const buckets = psql("select id from storage.buckets where id like 'retail-%' order by 1;", PROPIA).split("\n").filter(Boolean);
  const intentar = async (cuenta, base, rol = "authenticated") => {
    const { salida, errores } = await psqlAparte(`${sesion(cuenta)}begin; select 'S' || sonda.en_storage('${rol}')::text; rollback;`, base);
    const linea = salida.split("\n").find((l) => l.startsWith("S["));
    if (!linea) throw new Error(`La sonda de los archivos falló en ${base} como ${rol}: ${errores.slice(0, 600)}`);
    return JSON.parse(linea.slice(1));
  };
  const sinAcceso = Object.keys(SIN_ACCESO);
  const [lider, sin_sesion, ...resto] = await Promise.all([intentar(U, PROPIA), intentar("", PROPIA, "anon"), ...sinAcceso.map((c) => intentar(U, `${PROPIA}_${c}`))]);
  return {
    politicas, buckets, lider, sinPermiso: { sin_sesion, ...Object.fromEntries(sinAcceso.map((c, i) => [c, resto[i]])) },
    sinPregunta: politicas.filter((p) => p.condiciones.some((c) => !nombradas(c).some(llega))).map((p) => p.nombre),
  };
}

const QUE_HACER = `Con cada una, lo que le toque:
      · que pregunte UNA vez si la cuenta es del equipo: \`(select retail.fn_tiene_acceso_retail())\` en su where (como fn_temporada_efectiva),
        \`if retail.fn_tiene_acceso_retail() is not true then …\` (como fn_productos), o su módulo, \`retail.fn_ve_modulo('…')\`;
      · si solo la usan otras funciones: \`revoke execute on function … from public, anon, authenticated;\`
      · si le contesta a cualquiera A PROPÓSITO: súmala a PUBLICAS, arriba, con su motivo.`;
const QUE_HACER_SUBIDA = `En la condición de la política, pregunta por el permiso con una función, como las demás:
      · lo de un módulo, \`(select retail.fn_ve_modulo('…'))\`; lo de todo el equipo, \`(select retail.fn_tiene_acceso_retail())\`;
      · si la carpeta es el id de algo, además la función que dice si la cuenta lo alcanza (retail_danadas_fotos_insert, 20261224192000).
      Va sola en su migración, con \`alter policy\` y \`lock_timeout\` (ADR-0195).`;
/** De las que cerró 20261223220000, las que solo le contestan a su dueña (en la escena, el líder). */
const DE_SU_DUENA = new Set(["devolver_rendicion_fondo", "fn_fotos_por_qr_llegadas", "fn_guardar_mensaje_pedidos_web", "fn_mi_fondo", "fn_mis_ventas_del_dia",
  "fn_mis_ventas_por_dia", "marcar_foto_por_qr_recogida"]);

try {
  const { funciones, suyas, sinFila, porCuenta, subidas, veredictos } = await correr();
  const de = (cuenta, f, l) => porCuenta[cuenta].get(`${f.oid}/${l.variante}`);
  const dicho = (x) => (x.e ? `${x.e} ${x.m}` : `${JSON.stringify(x.r)}${escribio(x) ? ` · escribe en ${x.w.join(", ")}` : ""}`).slice(0, 220);
  const contesta = (x) => escribio(x) || ("r" in x && !vacio(x.r));
  const problemas = new Map(veredictos.filter((v) => v.problema).map((v) => [v.firma, v]));
  const declaradas = new Set(Object.values(PUBLICAS).flat());

  const rojas = [...problemas.values()].filter((v) => !declaradas.has(v.firma) && !(v.firma in EN_CAMINO) && !(v.firma in DEL_CONTROL));
  esperar(`las ${funciones.length - Object.keys(DEL_CONTROL).length} funciones que una cuenta puede llamar preguntan si es del equipo y obedecen, o están declaradas (${declaradas.size})`,
    rojas.length === 0, [
      ...rojas.map((v) => `${v.firma}: ${v.problema === "sin puerta" ? "nunca pregunta si la cuenta es del equipo" : `${v.problema} sin ser del equipo · ${v.ejemplo}`}`),
      ...(rojas.some((v) => DE_LA_MIGRACION.has(v.firma)) ? ["¿A esta base le falta 20261223220000? Ponla al día (`npx supabase migration up`) y vuelve a correr."] : []), QUE_HACER]);
  const deMas = [...declaradas].filter((f) => !problemas.has(f));
  esperar("la lista de las públicas está al día: todas existen y todas hacen falta", deMas.length === 0,
    deMas.map((f) => `${f}: ${funciones.some((x) => x.firma === f) ? "ya no le contesta a una cuenta sin acceso" : "ya no existe, o ninguna cuenta la puede llamar"}. Quítala de PUBLICAS.`));
  for (const [f, { en, queda }] of Object.entries(EN_CAMINO)) if (problemas.has(f) === (queda === "pública")) console.log(`  (Llegó ${en}: ${f} ya quedó ${queda}. ${queda === "pública" ? "Pásala de EN_CAMINO a PUBLICAS" : "Quítala de EN_CAMINO"}.)`);

  const control = Object.entries(DEL_CONTROL).filter(([f, motivo]) => (problemas.get(f)?.problema ?? null) !== motivo);
  esperar("CONTROL: una función abierta a propósito sale roja (la que lee, la que escribe, la que pregunta y no obedece, la que calla sin preguntar); la que tiene puerta, no",
    control.length === 0, control.map(([f, motivo]) => `${f}: se esperaba «${motivo ?? "sin problema"}» y salió «${problemas.get(f)?.problema ?? "sin problema"}»`));

  // Si la escena se vacía, nadie contesta nada y todo pasa: el líder tiene que recibir otra cosa que una cuenta sin acceso.
  const conPuerta = veredictos.filter((v) => !declaradas.has(v.firma) && !(v.firma in DEL_CONTROL));
  const distinguidas = conPuerta.filter((v) => v.contraste).length;
  esperar(`la escena alcanza: en ${distinguidas} de ${conPuerta.length} el líder recibe otra cosa que una cuenta sin acceso (al menos 9 de cada 10)`, distinguidas >= conPuerta.length * 0.9,
    `sin fila comodín: ${sinFila.join(" · ") || "ninguna"}. Con --ver salen las que no se distinguen.`);

  const calladas = suyas.filter((f) => f.nombre !== "fn_emitir_notas_de_cambios_pendientes") // sin notas pendientes no tiene qué contar: la prueba de verdad es cambio_con_comprobantes.mjs
    .flatMap((f) => (DE_SU_DUENA.has(f.nombre) ? ["lider"] : ["lider", "integrante", "terminal"]).filter((c) => !f.llamadas.some((l) => contesta(de(c, f, l)))).map((c) => `${f.firma} · ${c}: ${dicho(de(c, f, f.llamadas[0]))}`));
  esperar(`las que cerró 20261223220000 le siguen contestando a quien sí entra: el líder, una integrante y una terminal (${suyas.length} funciones)`, calladas.length === 0, calladas);

  const sinSesion = suyas.filter((f) => REEMPLAZOS.some((r) => firmaCorta(r.firma) === f.firma && /auth\.uid\(\) is /.test(r.nuevo)));
  const cambiadas = sinSesion.flatMap((f) => f.llamadas.filter((l) => dicho(de("sin_sesion", f, l)) !== dicho(de("lider", f, l))).map((l) => `${f.firma} · ${l.variante}: ${dicho(de("sin_sesion", f, l))}`));
  esperar(`las ${sinSesion.length} que también corren sin sesión (la tienda web, el barrido de las notas, una migración) contestan sin ella lo mismo que al líder`, sinSesion.length === 8 && cambiadas.length === 0, cambiadas);

  const porFecha = funciones.filter((f) => declaradas.has(f.firma) && f.llamadas.some((l) => l.variante === "lo_que_viene"));
  const adelantadas = porFecha.flatMap((f) => {
    const l = f.llamadas.find((x) => x.variante === "lo_que_viene");
    return [...(contesta(de("lider", f, l)) ? [] : [`${f.firma}: el líder no recibe nada, el caso no prueba`]), ...Object.keys(SIN_ACCESO).filter((c) => contesta(de(c, f, l))).map((c) => `${f.firma} · ${c}: ${dicho(de(c, f, l))}`)];
  });
  esperar("de las ofertas, lo que viene (una fecha de aquí a 20 días) solo lo ve el equipo", porFecha.length === 2 && adelantadas.length === 0, adelantadas);

  esperar("este Postgres tiene Storage: sin él, las subidas no se podrían comprobar", subidas !== null,
    "El stack local y el del CI lo traen (`[storage] enabled = true` en supabase/config.toml). Sin él, esta prueba no puede decir nada de los archivos.");
  if (subidas) {
    const delControl = (x) => /retail[-_]zz/.test(x);
    const suyos = subidas.buckets.filter((b) => !delControl(b)), politicas = subidas.politicas.filter((p) => !delControl(p.nombre));
    const logros = new Map(); // «sube retail-…» → las cuentas que lo lograron
    for (const [c, hizo] of Object.entries(subidas.sinPermiso)) for (const x of hizo.filter((h) => !delControl(h))) logros.set(x, [...(logros.get(x) ?? []), c]);
    const mudas = subidas.sinPregunta.filter((n) => !delControl(n));
    esperar(`las ${politicas.length} políticas que dejan escribir en los ${suyos.length} buckets de Retail preguntan por el permiso, y sin él no se sube, cambia ni borra un archivo`,
      politicas.length > 0 && mudas.length === 0 && logros.size === 0, [
        ...mudas.map((n) => `${n}: una condición suya no pregunta por el permiso`), ...[...logros].map(([x, cuentas]) => `${x} sin tener permiso: ${cuentas.join(", ")}`),
        ...(mudas.includes("retail_danadas_fotos_insert") ? ["¿A esta base le falta 20261224192000? Ponla al día (`npx supabase migration up`) y vuelve a correr."] : []), QUE_HACER_SUBIDA]);

    const alReves = suyos.filter((b) => subidas.lider.includes(`sube ${b}`) === b in SOLO_EL_SERVIDOR);
    esperar(`el líder sí sube a ${suyos.length - Object.keys(SOLO_EL_SERVIDOR).length} de los ${suyos.length}; a los demás solo escribe el servidor (${Object.keys(SOLO_EL_SERVIDOR).length})`,
      alReves.length === 0 && Object.keys(SOLO_EL_SERVIDOR).every((b) => suyos.includes(b)), alReves.map((b) => (b in SOLO_EL_SERVIDOR
        ? `${b}: una cuenta ya puede subir. Quítalo de SOLO_EL_SERVIDOR.`
        : `${b}: ni el líder pudo, así que el caso de arriba no prueba nada de él. Si solo escribe el servidor, súmalo a SOLO_EL_SERVIDOR con su motivo; si no, su política pide algo que la escena no tiene.`)));

    const salio = { sin_pregunta: subidas.sinPregunta, ...subidas.sinPermiso, lider: subidas.lider };
    const distintos = Object.entries(salio).map(([quien, x]) => [quien, x.filter(delControl), DEL_CONTROL_STORAGE[quien in SIN_ACCESO ? "sin_acceso" : quien]])
      .filter(([, x, esperado]) => JSON.stringify([...x].sort()) !== JSON.stringify([...esperado].sort()));
    esperar("CONTROL: una política abierta a propósito sale roja (la que no pregunta deja subir, cambiar y borrar a cualquiera; la que pregunta y no obedece, subir); la que tiene puerta, no",
      distintos.length === 0, distintos.map(([quien, x, esperado]) => `${quien}: se esperaba [${esperado.join(", ")}] y salió [${x.join(", ")}]`));
  }

  if (VER) {
    for (const v of problemas.values()) console.log(`  ${v.firma} · ${v.problema} · ${v.ejemplo}`);
    for (const v of conPuerta.filter((x) => !x.contraste)) console.log(`  no se distingue · ${v.firma} · el líder recibe ${v.lider}`);
  }
} finally {
  limpiar();
}
console.log(`\n${casos - rojos} de ${casos} (${seg()})`);
process.exit(rojos ? 1 : 0);
