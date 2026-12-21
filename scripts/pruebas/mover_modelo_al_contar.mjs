#!/usr/bin/env node
/**
 * Pruebas de «pasar un modelo contado a otra categoría o marca en una sola transacción» (Felipe 2026-12-21) — migración
 * `20261221224000_mover_modelo_al_contar.sql`. CAYLA V2.
 *
 * LO QUE VIGILA. «Editar» un modelo agregado al contar cambia su categoría y su marca, y eso es pasarlo, con lo contado, a otra línea del envío.
 * Con dos guardados sueltos, /chaos (semilla 2112) lo perdió con un corte de red (8 → 5) y lo contó dos veces al reintentar (8 → 11).
 * `mover_modelo_al_contar` escribe las dos líneas en una transacción y se puede pedir dos veces sin daño.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; la migración se carga antes de cada caso).
 *   M  la migración se vuelve a cargar sin error; la cuenta la llama, el anónimo no, y corre como su dueña.
 *   T  pasa a una línea que ya está (lo contado entre las dos no cambia); a una línea nueva (se crea con lo suyo); pedirlo otra vez no
 *      escribe nada (`ya_estaba`); lo contado sin modelo del destino se respeta; con la misma categoría y marca solo cambia el nombre; un
 *      nombre con espacios de más o caracteres invisibles es el mismo.
 *   R  los rechazos, sin dejar NADA escrito: otro con ese nombre en el destino; el modelo que ya no está; si la segunda escritura falla, la
 *      primera tampoco queda; sin el módulo o sin responsable; un envío anulado.
 *
 * USO
 *   node scripts/pruebas/mover_modelo_al_contar.mjs                            → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/mover_modelo_al_contar.mjs --contenedor supabase_db_x → contra otro stack
 *   node scripts/pruebas/mover_modelo_al_contar.mjs --base otra                → contra otra base del mismo contenedor
 *   node scripts/pruebas/mover_modelo_al_contar.mjs --sin-migracion            → sin cargar la migración (en una base que no la tenga, falla)
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");
const SIN_MIGRACION = process.argv.includes("--sin-migracion");
const sinCandadosDePegado = (sql) => sql.replace(/^set lock_timeout.*$/gm, "").replace(/^reset lock_timeout;$/gm, "");
const MIGRACION = SIN_MIGRACION ? "" : sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", "20261221224000_mover_modelo_al_contar.sql"), "utf8"));

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // con un rol de prueba que solo ve «Recibir»

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const como = (auth) =>
  `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\nset local role authenticated;\n`;
// Quién firma y en qué sede: el combo «Responsable» (ADR-0162) llega por encabezado.
const encabezados = (persona, sede = "tru") =>
  `select set_config('request.headers', json_build_object('x-responsable', :'${persona}', 'x-ubicacion', :'${sede}')::text, true) \\g /dev/null\n`;
const SIN_ENCABEZADOS = `select set_config('request.headers', '', true) \\g /dev/null\n`;
const SOY_MICAELA = `${como(MICAELA)}${encabezados("micaela_p")}`;
const rolDeMicaela = (...modulos) => `
reset role;
insert into retail.roles (nombre) values ('ZZ Prueba mover ' || substr(md5(random()::text), 1, 8)) returning id as rol_b \\gset
${modulos.map((m) => `insert into retail.rol_modulos (rol_id, modulo) values (:'rol_b', '${m}');`).join("\n")}
update retail.colaboradores set rol_id = :'rol_b' where persona_id = :'micaela_p';
`;

// Cada llamada devuelve su respuesta (jsonb) o {error, hint, msg, detail}.
const atrapa = (nombre, firma, llamada) => `
create function pg_temp.${nombre}(${firma}) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text; v_detail text;
begin
  return (${llamada})::jsonb;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint, v_detail = pg_exception_detail;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg, 'detail', nullif(v_detail, ''));
end;
$f$;
grant execute on function pg_temp.${nombre}(${firma.replace(/p_\w+ /g, "")}) to authenticated;`;

// Un separado con modelos sin prenda: [['Blusa Caos', 5], …].
const NUEVAS = (...ms) =>
  `jsonb_build_object('prendas', '[]'::jsonb, 'nuevas', jsonb_build_array(${ms.map(([d, n]) => `jsonb_build_object('cantidad', ${n}, 'descripcion', '${d}')`).join(", ")}))`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
${MIGRACION}
set local search_path = retail, public, extensions;
-- «OK» si respondió, o la pista (o el código) del error.
create function pg_temp.h(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then coalesce(p ->> 'hint', p ->> 'error') else 'OK' end;
$f$;
grant execute on function pg_temp.h(jsonb) to authenticated;
${atrapa("sinaviso", "p_u uuid, p_prov uuid, p_guia text, p_nota text, p_token uuid", "retail.abrir_envio_sin_aviso(p_u, p_prov, p_guia, p_nota, p_token)")}
${atrapa(
  "guarda",
  "p_d uuid, p_item uuid, p_cont integer, p_sep jsonb, p_ver integer, p_extra integer, p_prov uuid, p_cat uuid, p_marca uuid",
  "retail.guardar_conteo_envio(p_d, p_item, p_cont, p_sep, p_ver, p_extra, p_prov, p_cat, p_marca)",
)}
${atrapa(
  "mueve",
  "p_d uuid, p_item uuid, p_extra integer, p_nombre text, p_nuevo text, p_nota text, p_cat uuid, p_marca uuid",
  "retail.mover_modelo_al_contar(p_d, p_item, p_extra, p_nombre, p_nuevo, p_nota, p_cat, p_marca)",
)}

-- Datos propios de la prueba, creados como Felipe (líder).
select set_config('request.jwt.claim.sub', '${FELIPE}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Mover Modelo') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Mover Modelo') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Blusas Mover Modelo', 'accesorios') returning id as cat_a \\gset
insert into retail.categorias (nombre, familia) values ('Pantalones Mover Modelo', 'accesorios') returning id as cat_b \\gset
insert into retail.categorias (nombre, familia) values ('Abrigos Mover Modelo', 'accesorios') returning id as cat_c \\gset
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
select id as tru, sede_dynamic_id as sede_tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
-- Como en producción: el responsable obligatorio encendido; Micaela marcó su entrada en Trujillo.
insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
  on conflict (id) do update set exige_responsable = true;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  values (:'micaela_p', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null

-- Micaela con un rol de prueba que ve SOLO «Recibir». Se va con el ROLLBACK.
reset role;
insert into retail.roles (nombre) values ('ZZ Prueba mover ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';

-- Micaela abre un envío sin aviso en Trujillo y cuenta dos líneas: Blusas de la marca con «Blusa Caos» (5) y Pantalones sin marca con
-- «Pantalón Rayo» (3). 8 en total.
${SOY_MICAELA}
select pg_temp.sinaviso(:'tru', :'prov', 'G-M1', null, gen_random_uuid()) as sa \\gset
select (:'sa'::jsonb ->> 'despacho_id') as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', null, 5, ${NUEVAS(["Blusa Caos", 5])}, null::int, null::int, null::uuid, :'cat_a', :'marca')) as g1 \\gset
select pg_temp.h(pg_temp.guarda(:'d', null, 3, ${NUEVAS(["Pantalón Rayo", 3])}, null::int, null::int, null::uuid, :'cat_b', null::uuid)) as g2 \\gset
reset role;
select k.extra_posicion as pos_a from retail.despacho_conteos k where k.despacho_id = :'d' and k.categoria_id = :'cat_a' \\gset
select k.extra_posicion as pos_b from retail.despacho_conteos k where k.despacho_id = :'d' and k.categoria_id = :'cat_b' \\gset
`;

// El envío en una línea: «total / líneas / cada línea con sus modelos», para comparar antes y después.
const FOTO = (d = "d") => `(select concat_ws(' / ',
    (select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = :'${d}'),
    (select count(*) from retail.despacho_conteos k where k.despacho_id = :'${d}'),
    (select string_agg(concat(c.nombre, '=', k.contadas, coalesce('[' || (select string_agg(n ->> 'descripcion' || ':' || (n ->> 'cantidad'), ',' order by n ->> 'descripcion')
                                                                       from jsonb_array_elements(k.separado -> 'nuevas') n) || ']', '[]')), ' ' order by k.extra_posicion)
       from retail.despacho_conteos k join retail.categorias c on c.id = k.categoria_id where k.despacho_id = :'${d}')))`;
const ANTES = `select ${FOTO()} as antes \\gset\n`;
// Micaela mueve: su resultado queda en :<nombre>.
const MUEVE = (nombre, { extra = ":pos_b", nombreModelo = "'Pantalón Rayo'", nuevo = "'Pantalón Rayo'", nota = "null::text", cat = ":'cat_a'", marca = ":'marca'", item = "null::uuid" } = {}) =>
  `select pg_temp.mueve(:'d', ${item}, ${extra}, ${nombreModelo}, ${nuevo}, ${nota}, ${cat}, ${marca}) as ${nombre} \\gset\n`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  const bien = typeof esperado === "function" ? esperado(obtenido) : obtenido === esperado;
  if (bien) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${typeof esperado === "function" ? "(condición)" : esperado}\n    obtenido: ${obtenido}`);
  }
}

// M. LA MIGRACIÓN ----------------------------------------------------------------------------------------------------------
caso(
  "M1 la migración se vuelve a cargar sin error; la cuenta la llama, el anónimo no, y corre como su dueña",
  `${MIGRACION}
   set local search_path = retail, public, extensions;
   select concat_ws(' / ', :'g1', :'g2',
     has_function_privilege('authenticated', 'retail.mover_modelo_al_contar(uuid,uuid,integer,text,text,text,uuid,uuid)', 'execute')::text,
     has_function_privilege('anon', 'retail.mover_modelo_al_contar(uuid,uuid,integer,text,text,text,uuid,uuid)', 'execute')::text,
     (select p.prosecdef from pg_proc p where p.oid = 'retail.mover_modelo_al_contar(uuid,uuid,integer,text,text,text,uuid,uuid)'::regprocedure)::text,
     ${FOTO()});`,
  "OK / OK / true / false / true / 8 / 2 / Blusas Mover Modelo=5[Blusa Caos:5] Pantalones Mover Modelo=3[Pantalón Rayo:3]",
);

// T. EL CAMINO FELIZ -------------------------------------------------------------------------------------------------------
caso(
  "T1 pasa a una línea que ya está: entra con lo suyo, sale de la suya, y el envío sigue en 8",
  `${SOY_MICAELA}
   ${MUEVE("r")}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), :'r'::jsonb ->> 'ya_estaba', ${FOTO()});`,
  "OK / false / 8 / 2 / Blusas Mover Modelo=8[Blusa Caos:5,Pantalón Rayo:3] Pantalones Mover Modelo=0[]",
);

caso(
  "T2 pasa a una categoría sin línea: se crea con lo suyo (3) y su nombre nuevo, y el envío sigue en 8",
  `${SOY_MICAELA}
   ${MUEVE("r", { cat: ":'cat_c'", marca: "null::uuid", nuevo: "'Abrigo Rayo'", nota: "'Con capucha'" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), ${FOTO()},
     (select k.separado -> 'nuevas' -> 0 ->> 'nota' from retail.despacho_conteos k where k.despacho_id = :'d' and k.categoria_id = :'cat_c'),
     (select (k.proveedor_id = :'prov'::uuid)::text from retail.despacho_conteos k where k.despacho_id = :'d' and k.categoria_id = :'cat_c'));`,
  "OK / 8 / 3 / Blusas Mover Modelo=5[Blusa Caos:5] Pantalones Mover Modelo=0[] Abrigos Mover Modelo=3[Abrigo Rayo:3] / Con capucha / true",
);

caso(
  "T3 pedirlo otra vez (el reintento, el segundo toque) no escribe nada: responde ya_estaba y el envío sigue en 8 con 3 líneas",
  `${SOY_MICAELA}
   ${MUEVE("r1", { cat: ":'cat_c'", marca: "null::uuid" })}
   reset role;
   select ${FOTO()} as tras_uno \\gset
   select max(k.version) as ver_uno from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
   ${SOY_MICAELA}
   ${MUEVE("r2", { cat: ":'cat_c'", marca: "null::uuid" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r1'::jsonb), pg_temp.h(:'r2'::jsonb), :'r2'::jsonb ->> 'ya_estaba', (${FOTO()} = :'tras_uno')::text,
     ((select max(k.version) from retail.despacho_conteos k where k.despacho_id = :'d') = :'ver_uno'::int)::text, ${FOTO()});`,
  "OK / OK / true / true / true / 8 / 3 / Blusas Mover Modelo=5[Blusa Caos:5] Pantalones Mover Modelo=0[] Abrigos Mover Modelo=3[Pantalón Rayo:3]",
);

caso(
  "T4 lo contado sin modelo del destino se respeta: Blusas con 10 sin decir cuál más los 3 que llegan da 13 (antes el destino lo absorbía)",
  `${SOY_MICAELA}
   select pg_temp.h(pg_temp.guarda(:'d', null, 10, ${NUEVAS(["Blusa Caos", 5])}, null::int, :pos_a, null::uuid, null::uuid, null::uuid)) as sueltas \\gset
   ${MUEVE("r")}
   reset role;
   select concat_ws(' / ', :'sueltas', pg_temp.h(:'r'::jsonb), ${FOTO()});`,
  "OK / OK / 13 / 2 / Blusas Mover Modelo=13[Blusa Caos:5,Pantalón Rayo:3] Pantalones Mover Modelo=0[]",
);

caso(
  "T5 con la misma categoría y marca solo cambia el nombre (y deja de ser provisional); lo contado no se mueve",
  `${SOY_MICAELA}
   select pg_temp.h(pg_temp.guarda(:'d', null, 3, jsonb_build_object('prendas', '[]'::jsonb, 'nuevas',
     jsonb_build_array(jsonb_build_object('cantidad', 3, 'descripcion', 'Pantalón 1', 'por_defecto', true))), null::int, :pos_b, null::uuid, null::uuid, null::uuid)) as prov \\gset
   ${MUEVE("r", { nombreModelo: "'Pantalón 1'", nuevo: "'Pantalón Luna'", cat: ":'cat_b'", marca: "null::uuid" })}
   reset role;
   select concat_ws(' / ', :'prov', pg_temp.h(:'r'::jsonb), ${FOTO()},
     (select (k.separado -> 'nuevas' -> 0 ? 'por_defecto')::text from retail.despacho_conteos k where k.despacho_id = :'d' and k.categoria_id = :'cat_b'));`,
  "OK / OK / 8 / 2 / Blusas Mover Modelo=5[Blusa Caos:5] Pantalones Mover Modelo=3[Pantalón Luna:3] / false",
);

caso(
  "T6 el nombre se compara sin mayúsculas, sin espacios de más y sin caracteres invisibles: «  pantalón\\u200B  rayo » es el mismo modelo",
  `${SOY_MICAELA}
   ${MUEVE("r", { nombreModelo: "E'  pantalón\\u200B  rayo '", nuevo: "'Pantalón  Rayo'" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), ${FOTO()});`,
  "OK / 8 / 2 / Blusas Mover Modelo=8[Blusa Caos:5,Pantalón Rayo:3] Pantalones Mover Modelo=0[]",
);

// R. LOS RECHAZOS ----------------------------------------------------------------------------------------------------------
caso(
  "R1 en el destino ya hay otro con ese nombre (aunque cambie una mayúscula o un espacio invisible): se rechaza y no deja nada",
  `${ANTES}
   ${SOY_MICAELA}
   ${MUEVE("r", { nuevo: "E'BLUSA\\u200B caos'" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), (${FOTO()} = :'antes')::text);`,
  "modelo_repetido / true",
);

caso(
  "R2 el modelo que ya no está en su línea (ni en el destino) se rechaza y no deja nada; tampoco sin nombre ni sin línea",
  `${ANTES}
   ${SOY_MICAELA}
   ${MUEVE("no_esta", { nombreModelo: "'Vestido Fantasma'", nuevo: "'Vestido Fantasma'" })}
   ${MUEVE("sin_nombre", { nuevo: "'   '" })}
   ${MUEVE("sin_linea", { extra: "null::int" })}
   ${MUEVE("otra_linea", { extra: "999" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'no_esta'::jsonb), pg_temp.h(:'sin_nombre'::jsonb), pg_temp.h(:'sin_linea'::jsonb), pg_temp.h(:'otra_linea'::jsonb),
     (${FOTO()} = :'antes')::text);`,
  "modelo_no_esta / modelo_sin_nombre / conteo_linea / conteo_extra_no_existe / true",
);

caso(
  "R3 si la segunda escritura (salir del origen) falla, la primera (entrar al destino) tampoco queda: nada se pierde ni se cuenta dos veces",
  `${ANTES}
   reset role;
   create function retail.zz_falla_al_salir() returns trigger language plpgsql as $t$
   begin
     if new.contadas = 0 then raise exception 'corte simulado' using hint = 'corte_simulado'; end if;
     return new;
   end;
   $t$;
   create trigger zz_falla_al_salir before update on retail.despacho_conteos for each row execute function retail.zz_falla_al_salir();
   ${SOY_MICAELA}
   ${MUEVE("r")}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), (${FOTO()} = :'antes')::text, ${FOTO()});`,
  "corte_simulado / true / 8 / 2 / Blusas Mover Modelo=5[Blusa Caos:5] Pantalones Mover Modelo=3[Pantalón Rayo:3]",
);

caso(
  "R4 sin el módulo Recibir o sin responsable se rechaza y no deja nada",
  `${ANTES}
   ${rolDeMicaela("existencias")}
   ${SOY_MICAELA}
   ${MUEVE("sin_modulo")}
   ${rolDeMicaela("recibir")}
   ${como(MICAELA)}${SIN_ENCABEZADOS}
   ${MUEVE("sin_resp")}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'sin_modulo'::jsonb), pg_temp.h(:'sin_resp'::jsonb), (${FOTO()} = :'antes')::text);`,
  "recibir_sin_modulo / responsable_requerido / true",
);

caso(
  "R5 un envío anulado se rechaza y no deja nada",
  `${ANTES}
   reset role;
   select set_config('retail.cancelando', 'si', true) \\g /dev/null
   update retail.despachos set estado = 'anulado', anulado_por = :'felipe_p', anulado_en = now(), motivo_anulacion = 'Prueba de mover'
    where id = :'d';
   select set_config('retail.cancelando', '', true) \\g /dev/null
   ${SOY_MICAELA}
   ${MUEVE("r")}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), (${FOTO()} = :'antes')::text);`,
  "envio_anulado / true",
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
