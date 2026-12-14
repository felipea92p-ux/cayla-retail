#!/usr/bin/env node
/**
 * Prueba del resto del día de compras (ADR-0480, actividad 5): `20261023114000_compras_simple_gasto_envio_y_cierre.sql`.
 *
 * QUÉ PROMETE
 *   · El módulo es la llave: anotar un gasto, mandar a la tienda y terminar el día piden «Mi plata para compras» (`ordenes_compra`).
 *   · «Gasté en otra cosa» queda por completar, no mueve plata en los libros y baja «tienes para comprar». Con «Otro», dice qué fue.
 *     Repetir lo mismo devuelve lo mismo; con otros datos, `gasto_rapido_otros_datos`. No se borra ni cambia lo anotado.
 *   · «Mandar a la tienda» manda en un envío todo lo que compró para esa tienda y no salió, con sus fardos; la otra tienda queda por
 *     mandar. Repetir con la misma marca devuelve el mismo envío; sin nada pendiente, `compra_mandar_nada`.
 *   · «Terminé de comprar hoy» guarda lo que tenía (lo calcula la base) y qué hace con eso. Con plata, hay que elegir; en negativo, CAYLA le
 *     debe. Volver a cerrar el mismo día lo reemplaza, hasta que Compras lo resuelve.
 *   · `anon` no ejecuta nada y las tablas no se leen directo.
 *   · Candados de la auditoría (20261027231000, ADR-0543): anotar una compra o un gasto toma el candado de la ronda (H11); cerrar dos veces
 *     seguidas devuelve el mismo cierre con `ya_estaba` y, pasados 2 minutos, el error de siempre (H10); «te dieron» suma lo que Compras
 *     confirmó (H14); las lecturas de la ronda no se llaman desde afuera y la tabla de lo recibido antes no se lee directo (H3, H22).
 *
 * CÓMO. Sesión simulada con `request.jwt.claim.sub`, la migración pegada dos veces y ROLLBACK siempre. Usa «Compré ropa» (actividad 3),
 * que ya tiene que estar en la base.
 *
 * USO
 *   pnpm pruebas:compras-simple-dia                                  → contra el Postgres local (supabase_db_cayla-retail)
 *   node scripts/pruebas/compras_simple_dia.mjs --contenedor <otro>  → contra otro contenedor
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRENDAS_DE_COMPRA } from "./_prendas_de_compra.mjs";


const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const REBOBINAR_COMPRA = readFileSync(join(RAIZ, "scripts", "pruebas", "rebobinar_registrar_compra.sql"), "utf8");
// `anotar_plata_compras` vuelve a su firma de 5 parámetros antes de pegar lo viejo (20261110025000 le sumó `p_fecha`: ver `rebobinar_anotar_plata.sql`).
const REBOBINAR_ANOTAR = readFileSync(join(RAIZ, "scripts", "pruebas", "rebobinar_anotar_plata.sql"), "utf8");
const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261023114000_compras_simple_gasto_envio_y_cierre.sql"), "utf8").replace(
  /^set lock_timeout.*$/gm,
  "",
);

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: revisa
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante — Tienda Trujillo

// La ronda de compras (20261023183000): sin una abierta, la base no deja anotar una compra ni un gasto. Se vuelve a pegar después de la
// migración de este archivo (que deja funciones de antes) y cada persona de la semilla empieza con su ronda abierta.
const RONDA = readFileSync(join(RAIZ, "supabase", "migrations", "20261023183000_compras_simple_ronda_de_compras.sql"), "utf8").replace(
  /^set lock_timeout.*$/gm,
  "",
);
// «Mis envíos» (20261026174000): lo que mandó cada compradora, con su código y su ronda. Solo lectura.
const ENVIOS = readFileSync(join(RAIZ, "supabase", "migrations", "20261026174000_mis_compras_mis_envios.sql"), "utf8").replace(
  /^set lock_timeout.*$/gm,
  "",
);
// Los candados de la auditoría (20261027231000, ADR-0543): después de todo lo anterior, como en la base.
const AUDITORIA = readFileSync(join(RAIZ, "supabase", "migrations", "20261027231000_mis_compras_auditoria_candados.sql"), "utf8").replace(
  /^set lock_timeout.*$/gm,
  "",
);

// «Faltaron» de verdad (20261112154000): lo que faltó y sobró sale de las diferencias del cierre, y «contadas» es todo lo contado.
const FALTARON_REALES = readFileSync(join(RAIZ, "supabase", "migrations", "20261112154000_mis_envios_faltaron_reales.sql"), "utf8").replace(
  /^set lock_timeout.*$/gm,
  "",
);

// Esta función se rebobina antes de pegar las migraciones viejas (`rebobinar_terminar_dia.sql`): en una base que ya pasó por 20261029170000 solo existe la de
// dos parámetros, y las migraciones de octubre que esta prueba pega crean o parchan la de UNO (el parche falla con «does not exist», o la recreada queda
// al lado de la nueva y toda llamada con un argumento es ambigua). Rebobinada, la prueba corre en el mundo para el que se escribió.
const REBOBINAR = readFileSync(join(RAIZ, "scripts", "pruebas", "rebobinar_terminar_dia.sql"), "utf8");
const RONDAS_ABIERTAS = `
insert into retail.compra_rondas (persona_id, abierta_por)
select distinct c.persona_id, c.persona_id from retail.colaboradores c
 where not exists (select 1 from retail.compra_rondas r where r.persona_id = c.persona_id and r.cerrada_en is null);`;

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}
const como = (auth, clave) =>
  `reset role;\nset local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n` +
  `select set_config('request.headers', '${JSON.stringify(clave ? { "x-responsable-omitido": clave } : {})}', true) \\g /dev/null\n` +
  `set local role authenticated;\n`;

const PRELUDIO = `
begin;
${REBOBINAR_COMPRA}
${REBOBINAR_ANOTAR}
${REBOBINAR}
${MIGRACION}
${MIGRACION}
${RONDA}
${RONDA}
${ENVIOS}
${ENVIOS}
${AUDITORIA}
${AUDITORIA}
${FALTARON_REALES}
${FALTARON_REALES}
${RONDAS_ABIERTAS}
set local search_path = retail, public, extensions;
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_msg text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint, v_msg = message_text;
  return v_estado || '|' || coalesce(v_hint, '') || '|' || v_msg;
end;
$f$;
grant execute on function pg_temp.intento(text) to authenticated;
-- ¿Esta sesión tiene el candado de la ronda de esa persona (el de abrir y cerrar, «compra_ronda:persona»)?
create function pg_temp.tiene_candado(p_persona uuid) returns boolean language sql as $f$
  select exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted
                    and ((classid::bigint << 32) | objid::bigint) = hashtextextended('compra_ronda:' || p_persona::text, 0));
$f$;
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as micaela from public.personas where auth_user_id = '${MICAELA}' \\gset
-- Un proveedor al que se le compra y sus dos prendas («_prendas_de_compra.mjs»: el del seed es el Taller, archivado desde ADR-0734).
${PRENDAS_DE_COMPRA}select id as p1 from retail.productos where proveedor_id = :'prov' and estado = 'activo' and not es_prueba order by referencia limit 1 \\gset
select id as p2 from retail.productos where proveedor_id = :'prov' and estado = 'activo' and not es_prueba order by referencia offset 1 limit 1 \\gset
select set_config('t.prov', :'prov', true), set_config('t.p1', :'p1', true), set_config('t.p2', :'p2', true), set_config('t.tru', :'tru', true),
       set_config('t.lima', :'lima', true) \\g /dev/null
-- Micaela compra solo con su rol de prueba: «Mi plata para compras».
insert into retail.roles (nombre) values ('ZZ Compradora ADR-0480 dia') returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'ordenes_compra');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela';
`;

// Una compra: seis de p1 a Trujillo y cuatro de p2 a Lima, en boleta de S/ 500.
const COMPRA = `${como(MICAELA, "compra_rapida")}
select retail.registrar_compra_rapida('aaaaaaaa-0480-4000-8000-0000000000d1', current_setting('t.prov')::uuid, 'boleta', 500, 'papeles/x.jpg', jsonb_build_array(
  jsonb_build_object('producto_id', current_setting('t.p1')::uuid, 'cantidad', 6, 'costo', 50, 'precio_venta', 129.90, 'destino_id', current_setting('t.tru')::uuid),
  jsonb_build_object('producto_id', current_setting('t.p2')::uuid, 'cantidad', 4, 'costo', 45, 'precio_venta', 149.90, 'destino_id', current_setting('t.lima')::uuid))) \\g /dev/null
`;
const GID = "aaaaaaaa-0480-4000-8000-0000000000e1";
const GASTO = (id = GID, concepto = "taxi", nota = "null", monto = 18) =>
  `select retail.registrar_gasto_rapido('${id}', '${concepto}', ${nota}, ${monto}, null)`;
const TOKEN = "aaaaaaaa-0480-4000-8000-0000000000f1";
const MANDAR = (destino = "t.tru", bultos = 2, token = TOKEN) =>
  `select retail.mandar_compras_a_tienda(current_setting('${destino}')::uuid, ${bultos}, '${token}')`;
const intento = (sql) => `pg_temp.intento($q$${sql}$q$)`;
const hint = (sql) => `split_part(${intento(sql)}, '|', 2)`;

let casos = 0;
let fallas = 0;
function caso(nombre, sql, esperado) {
  casos++;
  let obtenido;
  try {
    obtenido = psql(`${PRELUDIO}${sql}\nrollback;`).trim().split("\n").filter(Boolean).join(" / ");
  } catch (e) {
    obtenido = `ERROR: ${String(e.stderr ?? e.message).split("\n").filter((l) => !l.includes("NOTICE")).slice(0, 4).join(" ")}`;
  }
  const ok = typeof esperado === "function" ? esperado(obtenido) : obtenido === esperado;
  if (ok) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${typeof esperado === "function" ? "(ver la condición)" : esperado}\n    obtenido: ${obtenido}`);
  }
}

caso(
  "sin «Mi plata para compras» no se anota un gasto, no se manda ni se termina el día (42501)",
  `reset role;
delete from retail.rol_modulos where rol_id = :'rol';
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'existencias');
${como(MICAELA, "gasto_rapido")}
select left(${intento(GASTO())}, 5), left(${intento(MANDAR())}, 5), left(${intento("select retail.terminar_dia_compras('se_queda')")}, 5);`,
  "42501|42501|42501",
);

caso(
  "un gasto queda por completar, no mueve plata en los libros y baja lo que tiene para comprar",
  `reset role;
select count(*) as movs from retail.movimientos_dinero \\gset
select retail.fn_mi_plata_tiene(:'micaela') as antes \\gset
${como(MICAELA, "gasto_rapido")}
${GASTO()} \\g /dev/null
select (retail.fn_mi_plata_compras() ->> 'gastos_por_completar')::numeric, retail.fn_mi_plata_compras() -> 'gastos' -> 0 ->> 'concepto',
       (retail.fn_mi_plata_compras() -> 'hoy' ->> 'gastaste')::numeric;
reset role;
select (select count(*) from retail.movimientos_dinero) - :'movs', :'antes'::numeric - retail.fn_mi_plata_tiene(:'micaela'),
       (select estado from retail.compra_gastos where id = '${GID}');`,
  "18.00|taxi|18.00 / 0|18.00|por_completar",
);

caso(
  "validaciones del gasto: concepto, «Otro» sin decir qué, monto, decimales, foto de otra carpeta; lo rechazado no deja nada",
  `${como(MICAELA, "gasto_rapido")}
select ${hint("select retail.registrar_gasto_rapido(gen_random_uuid(), 'pasaje', null, 10, null)")},
       ${hint("select retail.registrar_gasto_rapido(gen_random_uuid(), 'otro', '  ', 10, null)")},
       ${hint("select retail.registrar_gasto_rapido(gen_random_uuid(), 'taxi', null, 0, null)")},
       ${hint("select retail.registrar_gasto_rapido(gen_random_uuid(), 'taxi', null, 10.555, null)")},
       ${hint("select retail.registrar_gasto_rapido(gen_random_uuid(), 'taxi', null, 10, 'papeles/x.jpg')")},
       ${intento("select retail.registrar_gasto_rapido(gen_random_uuid(), 'otro', 'Candado para el fardo', 10, 'gastos/x.jpg')")};
reset role;
select count(*) from retail.compra_gastos where persona_id = :'micaela';`,
  "gasto_rapido_concepto|gasto_rapido_sin_nota|monto_invalido|monto_invalido|gasto_rapido_foto|SIN_ERROR / 1",
);

caso(
  "repetir el mismo gasto devuelve lo mismo; con otro monto, gasto_rapido_otros_datos",
  `${como(MICAELA, "gasto_rapido")}
${GASTO()} \\g /dev/null
${GASTO()} \\g /dev/null
select ${hint(GASTO(GID, "taxi", "null", 20))};
reset role;
select count(*) from retail.compra_gastos where persona_id = :'micaela';`,
  "gasto_rapido_otros_datos / 1",
);

caso(
  "el gasto no se borra ni cambia lo anotado (ni como postgres); su estado sí",
  `${como(MICAELA, "gasto_rapido")}
${GASTO()} \\g /dev/null
reset role;
select split_part(${intento(`update retail.compra_gastos set monto = 1 where id = '${GID}'`)}, '|', 3),
       split_part(${intento(`delete from retail.compra_gastos where id = '${GID}'`)}, '|', 3),
       ${intento(`update retail.compra_gastos set estado = 'completado' where id = '${GID}'`)};`,
  "Lo que anotó la compradora no cambia: Compras lo corrige al revisarlo.|Un gasto anotado no se borra.|SIN_ERROR",
);

caso(
  "lo comprado sale por mandar en cada tienda; mandar a Trujillo arma un envío en camino con sus fardos y Lima queda por mandar",
  `${COMPRA}
select string_agg((t ->> 'tienda') || '=' || (t ->> 'unidades'), ',' order by t ->> 'tienda') from jsonb_array_elements(retail.fn_mi_plata_compras() -> 'por_mandar') t;
${como(MICAELA, "compra_mandar")}
select (${MANDAR().slice(7)}) ->> 'unidades';
${como(MICAELA, "compra_rapida")}
select string_agg(t ->> 'tienda', ',') from jsonb_array_elements(retail.fn_mi_plata_compras() -> 'por_mandar') t;
select retail.fn_mi_plata_compras() -> 'compras' -> 0 -> 'por_mandar';
reset role;
select d.estado || ':' || d.bultos || ':' || (select sum(cantidad) from retail.despacho_items where despacho_id = d.id) || ':' || (d.despachado_por = :'micaela')
  from retail.despachos d where d.token_cliente = '${TOKEN}';`,
  `Tienda Lima=4,Tienda Trujillo=6 / 6 / Tienda Lima / ["Tienda Lima"] / en_camino:2:6:true`,
);

caso(
  "repetir con la misma marca devuelve el mismo envío; otra vez a Trujillo ya no hay nada; los fardos van de 1 a 99",
  `${COMPRA}
${como(MICAELA, "compra_mandar")}
${MANDAR()} \\g /dev/null
select (${MANDAR().slice(7)}) ->> 'bultos';
select ${hint(MANDAR("t.tru", 1, "aaaaaaaa-0480-4000-8000-0000000000f2"))}, ${hint(MANDAR("t.lima", 0, "aaaaaaaa-0480-4000-8000-0000000000f3"))};
reset role;
select count(*) from retail.despachos where despachado_por = :'micaela' and token_cliente::text like 'aaaaaaaa-0480%';`,
  "2 / compra_mandar_nada|compra_mandar_bultos / 1",
);

caso(
  "cerrar la ronda con plata pide elegir; «devuelve» guarda lo que tenía y cierra la ronda; cerrar otra vez justo después devuelve el mismo cierre (ya_estaba) sin escribir otro",
  `reset role;
-- Le damos plata por confirmar, para que tenga.
insert into retail.fondo_plata_anotada (persona_id, medio, monto, fecha, anotada_por)
values (:'micaela', 'efectivo', 300, retail.fn_hoy_lima(), :'micaela');
select retail.fn_mi_plata_tiene(:'micaela') as tiene \\gset
${como(MICAELA, "compra_terminar_dia")}
select ${hint("select retail.terminar_dia_compras(null)")};
select (retail.terminar_dia_compras('devuelve') ->> 'monto')::numeric = :'tiene'::numeric;
select (retail.terminar_dia_compras('se_queda') ->> 'ya_estaba') || '|' || (retail.terminar_dia_compras('se_queda') ->> 'decision');
select retail.fn_mi_plata_compras() -> 'ronda' -> 'ultima_cerrada' ->> 'decision', retail.fn_mi_plata_compras() -> 'ronda' ->> 'abierta';
reset role;
select count(*), count(*) filter (where k.ronda_id is not null and r.cierre_id = k.id) from retail.compra_cierres k
  left join retail.compra_rondas r on r.id = k.ronda_id where k.persona_id = :'micaela';`,
  "compra_cierre_decision / t / true|devuelve / devuelve| / 1|1",
);

caso(
  "en negativo, CAYLA le debe (sin elegir); después abre otra ronda, con otro número, y abrir otra vez devuelve la misma",
  `reset role;
select greatest(retail.fn_mi_plata_tiene(:'micaela'), 0) + 50 as gasto \\gset
${como(MICAELA, "gasto_rapido")}
select retail.registrar_gasto_rapido(gen_random_uuid(), 'otro', 'Más de lo que tenía', :'gasto', null) \\g /dev/null
${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras(null) ->> 'decision';
${como(MICAELA, "compra_ronda_abrir")}
select retail.abrir_ronda_compras() as r1 \\gset
select (:'r1'::jsonb ->> 'ya_estaba'), (:'r1'::jsonb ->> 'texto') ~ '^RC-[0-9]{6}$',
       (retail.abrir_ronda_compras() ->> 'id') = (:'r1'::jsonb ->> 'id');
reset role;
select count(*) from retail.compra_rondas where persona_id = :'micaela' and cerrada_en is null;`,
  "le_deben / false|t|t / 1",
);

caso(
  "sin ronda abierta no se anota un gasto (compra_ronda_sin_abrir) pero sí la plata, que queda sin ronda; con ronda, el gasto queda en ella",
  `reset role;
${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras('se_queda') \\g /dev/null
${como(MICAELA, "gasto_rapido")}
select ${hint(GASTO())};
${como(MICAELA, "plata_anotar")}
select retail.anotar_plata_compras('efectivo', 20, null, gen_random_uuid()) \\g /dev/null
${como(MICAELA, "compra_ronda_abrir")}
select retail.abrir_ronda_compras() ->> 'id' as ronda \\gset
${como(MICAELA, "gasto_rapido")}
${GASTO("aaaaaaaa-0480-4000-8000-0000000000e9")} \\g /dev/null
reset role;
select (select count(*) from retail.fondo_plata_anotada where persona_id = :'micaela' and ronda_id is null and monto = 20),
       (select ronda_id::text = :'ronda' from retail.compra_gastos where id = 'aaaaaaaa-0480-4000-8000-0000000000e9');`,
  "compra_ronda_sin_abrir / 1|t",
);

caso(
  "una sola ronda abierta por persona; cerrada dice su número RC y no cambia ni se borra; la ronda de un gasto no cambia",
  `reset role;
select split_part(pg_temp.intento(format($q$insert into retail.compra_rondas (persona_id, abierta_por) values (%L, %L)$q$, :'micaela', :'micaela')), '|', 1);
${como(MICAELA, "gasto_rapido")}
${GASTO()} \\g /dev/null
${como(MICAELA, "compra_terminar_dia")}
select (retail.terminar_dia_compras('se_queda') ->> 'ronda') ~ '^RC-[0-9]{6}$';
reset role;
select id as cerrada from retail.compra_rondas where persona_id = :'micaela' and cerrada_en is not null order by cerrada_en desc limit 1 \\gset
select split_part(pg_temp.intento(format($q$update retail.compra_rondas set cerrada_en = now() where id = %L$q$, :'cerrada')), '|', 2),
       split_part(pg_temp.intento(format($q$delete from retail.compra_rondas where id = %L$q$, :'cerrada')), '|', 1),
       split_part(pg_temp.intento(format($q$update retail.compra_gastos set ronda_id = null where id = %L$q$, '${GID}')), '|', 1);`,
  "23505 / t / compra_ronda_cerrada|P0001|P0001",
);

caso(
  "dos rondas cerradas el mismo día: cada una con su cierre, y Mi plata se sigue leyendo (lee el último)",
  `${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras('se_queda') \\g /dev/null
${como(MICAELA, "compra_ronda_abrir")}
select retail.abrir_ronda_compras() \\g /dev/null
${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras('se_queda') \\g /dev/null
select (retail.fn_mi_plata_compras() -> 'hoy' -> 'cierre' ->> 'decision') is not null, retail.fn_mi_plata_compras() -> 'ronda' ->> 'abierta';
reset role;
select count(*) from retail.compra_cierres where persona_id = :'micaela' and fecha = retail.fn_hoy_lima() and ronda_id is not null;`,
  "t| / 2",
);

caso(
  "Revisar compras ve la ronda abierta con lo que lleva; cerrada, su cierre trae el cuaderno y la plata dice su ronda (20261023210000)",
  `${como(MICAELA, "gasto_rapido")}
${GASTO()} \\g /dev/null
${como(MICAELA, "plata_anotar")}
select retail.anotar_plata_compras('efectivo', 40, null, gen_random_uuid()) \\g /dev/null
${como(FELIPE, null)}
select (r -> 'cuenta' ->> 'gastos') || '|' || (r -> 'cuenta' ->> 'gastaste') || '|' || (r -> 'cuenta' ->> 'dieron') || '|' || (r ->> 'texto' ~ '^RC-')
  from jsonb_array_elements(retail.fn_revisar_compras() -> 'rondas_abiertas') r where r ->> 'persona_id' = :'micaela';
select (p ->> 'ronda') ~ '^RC-' from jsonb_array_elements(retail.fn_plata_por_confirmar()) p where p ->> 'persona_id' = :'micaela' and (p ->> 'monto')::numeric = 40;
${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras('devuelve') \\g /dev/null
${como(FELIPE, null)}
select (k -> 'cuaderno' ->> 'gastaste') || '|' || (k -> 'cuaderno' ->> 'dieron'), (select count(*) from jsonb_array_elements(retail.fn_revisar_compras() -> 'rondas_abiertas') r where r ->> 'persona_id' = :'micaela')
  from jsonb_array_elements(retail.fn_revisar_compras() -> 'cierres') k where k ->> 'persona_id' = :'micaela';`,
  "1|18.00|40.00|true / t / 18.00|40.00|0",
);

caso(
  "Mis envíos: cada compradora ve los que mandó, con su código, su tienda, lo que llevaba y su ronda (también cerrada); otra persona no los ve (20261026174000)",
  `${COMPRA}
${como(MICAELA, "compra_mandar")}
${MANDAR()} \\g /dev/null
${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras('se_queda') \\g /dev/null
select jsonb_array_length(retail.fn_mis_envios()),
       retail.fn_mis_envios() -> 0 ->> 'numero' ~ '^ENV-[0-9]{6}$',
       retail.fn_mis_envios() -> 0 ->> 'estado', retail.fn_mis_envios() -> 0 ->> 'destino',
       retail.fn_mis_envios() -> 0 ->> 'bultos', retail.fn_mis_envios() -> 0 ->> 'unidades', retail.fn_mis_envios() -> 0 ->> 'contadas',
       retail.fn_mis_envios() -> 0 ->> 'ronda' ~ '^RC-[0-9]{6}$', (retail.fn_mis_envios() -> 0 ->> 'ronda_cerrada_en') is not null,
       jsonb_array_length(retail.fn_mis_envios() -> 0 -> 'lineas');
reset role;
select id as envio from retail.despachos where token_cliente = '${TOKEN}' \\gset
${como(FELIPE, null)}
select count(*) from jsonb_array_elements(retail.fn_mis_envios()) e where e ->> 'id' = :'envio';`,
  "1|t|en_camino|Tienda Trujillo|2|6|0|t|t|1 / 0",
);

// Corrida de /flujo-de-negocio `recibir/con-aviso-de-compras` (2026-11-12): la tienda contó todo, faltó uno, sobraron dos y lo nuevo quedó
// «para después», sin entrar al stock. «Mis envíos» decía «faltaron 10» porque contaba solo lo que ya estaba en el stock (20261112154000).
caso(
  "Mis envíos: lo que faltó y sobró sale de las diferencias vigentes del cierre, y «contadas» es todo lo contado aunque nada esté en el stock (20261112154000)",
  `${COMPRA}
${como(MICAELA, "compra_mandar")}
${MANDAR()} \\g /dev/null
reset role;
select id as envio from retail.despachos where token_cliente = '${TOKEN}' \\gset
select id as item, categoria_id as cat from retail.despacho_items where despacho_id = :'envio' limit 1 \\gset
-- El cierre tal como queda en la base: 5 de las 6 contadas, 2 de más de otra prenda, nada en el stock todavía. Se arma sin disparadores,
-- solo dentro de esta transacción: el camino de pantalla (abrir, contar, cerrar) lo prueban las suites de Recibir.
set local session_replication_role = replica;
update retail.despachos set estado = 'cerrado', abierto_por = :'micaela', abierto_en = now(), cerrado_por = :'micaela', cerrado_en = now()
 where id = :'envio';
insert into retail.despacho_conteos (despacho_id, despacho_item_id, contadas, contado_por) values (:'envio', :'item', 5, :'micaela');
insert into retail.despacho_conteos (despacho_id, extra_posicion, proveedor_id, categoria_id, contadas, contado_por)
  values (:'envio', 1, :'prov', :'cat', 2, :'micaela');
insert into retail.despacho_diferencias (despacho_id, despacho_item_id, proveedor_id, categoria_id, tipo, causa, cantidad, costo_unitario, creado_por)
  values (:'envio', :'item', :'prov', :'cat', 'faltante', 'no_vino', 1, 50, :'micaela');
insert into retail.despacho_diferencias (despacho_id, extra_posicion, proveedor_id, categoria_id, tipo, causa, cantidad, costo_unitario, creado_por)
  values (:'envio', 1, :'prov', :'cat', 'sobrante', 'cobra_aparte', 2, 30, :'micaela');
-- La de un cierre anterior que se reabrió ya no vale: no cuenta.
insert into retail.despacho_diferencias (despacho_id, despacho_item_id, proveedor_id, categoria_id, tipo, causa, cantidad, costo_unitario, creado_por, vigente)
  values (:'envio', :'item', :'prov', :'cat', 'faltante', 'se_perdio', 3, 50, :'micaela', false);
set local session_replication_role = origin;
${como(MICAELA, null)}
select e ->> 'estado', e ->> 'unidades', e ->> 'contadas', e ->> 'faltaron', e ->> 'sobraron'
  from jsonb_array_elements(retail.fn_mis_envios()) e where e ->> 'id' = :'envio';`,
  "cerrado|6|7|1|2",
);

caso(
  "Mis envíos pide el módulo (42501) y anon no lo ejecuta",
  `reset role;
delete from retail.rol_modulos where rol_id = :'rol';
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'existencias');
${como(MICAELA, null)}
select left(${intento("select retail.fn_mis_envios()")}, 5);
reset role;
select has_function_privilege('anon', 'retail.fn_mis_envios()', 'execute');`,
  "42501 / f",
);

caso(
  "anon no ejecuta ninguna; las tablas nuevas no se leen directo; las ayudas internas no se llaman desde afuera",
  `reset role;
select has_function_privilege('anon', 'retail.registrar_gasto_rapido(uuid, text, text, numeric, text)', 'execute'),
       has_function_privilege('anon', 'retail.mandar_compras_a_tienda(uuid, integer, uuid)', 'execute'),
       has_function_privilege('anon', 'retail.terminar_dia_compras(text)', 'execute'),
       has_function_privilege('authenticated', 'retail.fn_mi_plata_tiene(uuid)', 'execute'),
       has_table_privilege('authenticated', 'retail.compra_gastos', 'select'),
       has_table_privilege('authenticated', 'retail.compra_cierres', 'select');`,
  "f|f|f|f|f|f",
);

caso(
  "la actividad anota el gasto y el cierre sin montos",
  `${como(MICAELA, "gasto_rapido")}
${GASTO()} \\g /dev/null
${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras('se_queda') \\g /dev/null
reset role;
select string_agg(accion || ':' || (descripcion ~ 'S/'), ',' order by accion) from retail.actividad
 where accion in ('gasto_rapido_anotado', 'dia_compras_terminado') and persona_id = :'micaela';`,
  "dia_compras_terminado:false,gasto_rapido_anotado:false",
);


// ---------- Candados de la auditoría de «Mis compras» (20261027231000, ADR-0543) ----------
caso(
  "H11: anotar un gasto toma el candado de la ronda de quien lo anota, el mismo que abrir y cerrar",
  `reset role;
select pg_temp.tiene_candado(:'micaela') as antes \\gset
${como(MICAELA, "gasto_rapido")}
${GASTO()} \\g /dev/null
reset role;
select :'antes', pg_temp.tiene_candado(:'micaela');`,
  "f|t",
);

caso(
  "H11: anotar una compra toma el candado de la ronda de quien compra",
  `reset role;
select pg_temp.tiene_candado(:'micaela') as antes \\gset
${COMPRA}reset role;
select :'antes', pg_temp.tiene_candado(:'micaela');`,
  "f|t",
);

caso(
  "H10: cerrar dos veces seguidas devuelve el mismo cierre (ya_estaba) y no escribe nada nuevo; pasados 2 minutos vuelve el error de siempre",
  `reset role;
insert into retail.fondo_plata_anotada (persona_id, medio, monto, fecha, anotada_por) values (:'micaela', 'efectivo', 120, retail.fn_hoy_lima(), :'micaela');
select count(*) as cierres0 from retail.compra_cierres where persona_id = :'micaela' \\gset
select count(*) as actividad0 from retail.actividad where accion = 'dia_compras_terminado' and persona_id = :'micaela' \\gset
${como(MICAELA, "compra_terminar_dia")}
select retail.terminar_dia_compras('devuelve') as r1 \\gset
select retail.terminar_dia_compras('se_queda') as r2 \\gset
select (:'r1'::jsonb ->> 'ya_estaba') is null, (:'r2'::jsonb ->> 'ya_estaba'),
       (:'r2'::jsonb ->> 'decision') = (:'r1'::jsonb ->> 'decision'),
       (:'r2'::jsonb ->> 'monto')::numeric = (:'r1'::jsonb ->> 'monto')::numeric,
       (:'r2'::jsonb ->> 'ronda') = (:'r1'::jsonb ->> 'ronda'), (:'r2'::jsonb ->> 'fecha') = (:'r1'::jsonb ->> 'fecha');
reset role;
select (select count(*) from retail.compra_cierres where persona_id = :'micaela') - :cierres0,
       (select count(*) from retail.actividad where accion = 'dia_compras_terminado' and persona_id = :'micaela') - :actividad0;
-- Una ronda cerrada no cambia: para envejecerla se apaga un momento su candado (todo se deshace con el ROLLBACK).
alter table retail.compra_rondas disable trigger compra_rondas_fija;
update retail.compra_rondas set cerrada_en = now() - interval '5 minutes' where persona_id = :'micaela' and cerrada_en is not null;
alter table retail.compra_rondas enable trigger compra_rondas_fija;
${como(MICAELA, "compra_terminar_dia")}
select ${hint("select retail.terminar_dia_compras('se_queda')")};`,
  "t|true|t|t|t|t / 1|1 / compra_ronda_sin_abrir",
);

caso(
  "H14: «te dieron» en la ronda suma lo que Compras confirmó, no lo anotado (en Mis compras y en el cuaderno de Revisar compras)",
  `${como(MICAELA, "plata_anotar")}
select retail.anotar_plata_compras('yape_plin', 300, null, 'aaaaaaaa-0480-4000-8000-0000000000a1') as a \\gset
select retail.fn_mi_plata_compras() -> 'ronda' -> 'abierta' ->> 'dieron';
reset role;
select id as banco from retail.cuentas_dinero where tipo = 'banco' and archivada_en is null order by nombre limit 1 \\gset
${como(FELIPE, "plata_confirmar")}
select retail.confirmar_plata_compras(:'a', 280, :'banco') \\g /dev/null
${como(MICAELA, null)}
select retail.fn_mi_plata_compras() -> 'ronda' -> 'abierta' ->> 'dieron';
${como(FELIPE, null)}
select r -> 'cuenta' ->> 'dieron' from jsonb_array_elements(retail.fn_revisar_compras() -> 'rondas_abiertas') r where r ->> 'persona_id' = :'micaela';`,
  "300.00 / 280.00 / 280.00",
);

caso(
  "H3 y H22: las lecturas de la ronda y sus ayudas no se llaman desde afuera; abrir la ronda sí (con su módulo); lo recibido antes del comprobante no se lee directo",
  `reset role;
select has_function_privilege('authenticated', 'retail.fn_ronda_compras_texto(uuid)', 'execute'),
       has_function_privilege('authenticated', 'retail.fn_ronda_compras_de(uuid)', 'execute'),
       has_function_privilege('anon', 'retail.fn_ronda_compras_de(uuid)', 'execute'),
       has_function_privilege('authenticated', 'retail.fn_ronda_compras_candado(uuid)', 'execute'),
       has_function_privilege('authenticated', 'retail.fn_compra_en_su_ronda()', 'execute'),
       has_function_privilege('authenticated', 'retail.abrir_ronda_compras()', 'execute'),
       has_function_privilege('anon', 'retail.abrir_ronda_compras()', 'execute'),
       has_table_privilege('authenticated', 'retail.compra_item_recibido_antes', 'select'),
       has_table_privilege('authenticated', 'retail.compra_item_recibido_antes', 'insert'),
       has_table_privilege('anon', 'retail.compra_item_recibido_antes', 'select');`,
  "f|f|f|f|f|t|f|f|f|f",
);

caso(
  "H3: una cuenta no puede leer por RPC la ronda de otra persona (42501), y abrir la ronda sin el módulo tampoco (42501)",
  `reset role;
delete from retail.rol_modulos where rol_id = :'rol';
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'ordenes_compra');
${como(MICAELA, null)}
select left(${intento("select retail.fn_ronda_compras_de(gen_random_uuid())")}, 5),
       left(${intento("select retail.fn_ronda_compras_texto(gen_random_uuid())")}, 5);
reset role;
delete from retail.rol_modulos where rol_id = :'rol';
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'existencias');
${como(MICAELA, "compra_ronda_abrir")}
select left(${intento("select retail.abrir_ronda_compras()")}, 5);`,
  "42501|42501 / 42501",
);

console.log(`\n${casos - fallas}/${casos} casos en verde`);
if (fallas) process.exit(1);
