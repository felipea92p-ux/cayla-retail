#!/usr/bin/env node
/**
 * PRUEBA EN ROJO, a la espera de una decisión de negocio (2026-12-07): el costo de una tanda deshecha no debe volver a entrar solo.
 *
 * LO QUE PASA HOY. «Llevar al stock» guarda el costo escrito en `despacho_conteos.costos_prendas`. `corregir_salida` devuelve el costo de la
 * ficha (ADR-0735) pero deja ese guardado: la siguiente tanda en la que nadie escribe costo entra con el descartado, y la hoja de cerrar el
 * envío lo trae escrito en su caja.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK, en un envío sin guía, que es donde se han deshecho tandas).
 *   C  control: pasa hoy y debe seguir pasando. Sin deshacer nada, el costo escrito se recuerda para la tanda siguiente.
 *   F  fallan hoy. Deshecha una tanda por «Precio o costo», ese costo no vuelve a entrar y queda guardado el de antes de la tanda.
 * No dice qué pasa al deshacer por talla o color (si el costo se conserva o no): eso se decide antes de escribir la migración.
 *
 * USO
 *   node scripts/pruebas/costo_descartado_al_deshacer.mjs [--contenedor supabase_db_x] [--base otra]
 * Todavía NO está en `package.json` ni en el CI: entra junto con la migración que la pone en verde.
 */

import { execFileSync } from "node:child_process";

const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");

const LIDER = "22222222-2222-4222-8222-000000000001"; // la cuenta líder del seed: ve el dinero de Compras

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

// La cuenta y quién firma (el combo «Responsable» llega por encabezado).
const SOY_LIDER = `set local request.jwt.claim.sub = '${LIDER}';
set local request.jwt.claims = '{"sub":"${LIDER}","role":"authenticated"}';
set local role authenticated;
select set_config('request.headers', json_build_object('x-responsable', :'lider_p', 'x-ubicacion', :'tru')::text, true) \\g /dev/null
`;

// Cada llamada devuelve su respuesta (jsonb) o {error, hint}.
const atrapa = (nombre, firma, llamada) => `
create function pg_temp.${nombre}(${firma}) returns jsonb language plpgsql as $f$
declare v_estado text; v_hint text;
begin
  return (${llamada})::jsonb;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''));
end;
$f$;
grant execute on function pg_temp.${nombre}(${firma.replace(/p_\w+ /g, "")}) to authenticated;`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
create function pg_temp.h(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then coalesce(p ->> 'hint', p ->> 'error') else 'OK' end;
$f$;
grant execute on function pg_temp.h(jsonb) to authenticated;
${atrapa("sinaviso", "p_u uuid, p_prov uuid, p_token uuid", "retail.abrir_envio_sin_aviso(p_u, p_prov, 'G-88', null, p_token)")}
${atrapa("guarda", "p_d uuid, p_sep jsonb, p_cat uuid, p_marca uuid", "retail.guardar_conteo_envio(p_d, null, 30, p_sep, null, null, null, p_cat, p_marca)")}
${atrapa(
  "lleva",
  "p_d uuid, p_extra integer, p_ver integer, p_prod uuid, p_vars jsonb, p_costo numeric, p_conf boolean",
  "retail.llevar_al_stock_ahora(p_d, null, p_extra, p_ver, p_prod, p_vars, p_costo, p_conf, gen_random_uuid())",
)}
${atrapa("corrige", "p_id uuid", "retail.corregir_salida(p_id, 'Precio o costo', gen_random_uuid())")}

-- Datos propios: una prenda de una talla, con S/ 25 de costo en su ficha, y 30 contadas en un envío sin guía.
select set_config('request.jwt.claim.sub', '${LIDER}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${LIDER}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Costo Descartado') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Costo Descartado') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Chompas Costo Descartado', 'accesorios') returning id as cat \\gset
select id as talla from retail.tallas where valor = 'S' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'talla');
select codigo as color from retail.colores where activo order by orden, codigo limit 1 \\gset
select p.id as lider_p from public.personas p where p.auth_user_id = '${LIDER}' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Costo Descartado', :'marca', :'prov')
  returning id as prod \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod', :'talla', :'color', 79.90, 25)
  returning id as v \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null
${SOY_LIDER}
select pg_temp.sinaviso(:'tru', :'prov', gen_random_uuid()) ->> 'despacho_id' as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', jsonb_build_object('prendas', jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'cantidad', 30)),
  'nuevas', jsonb_build_array()), :'cat', :'marca')) as contado \\gset
reset role;
select k.extra_posicion as extra from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
`;

// Una tanda de 4: con costo escrito (y confirmado por su monto, ADR-0668) o sin escribir nada.
const TANDA = (nombre, costo) => `
reset role;
select k.version as ver from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
${SOY_LIDER}
select pg_temp.lleva(:'d', :extra, :ver, :'prod', jsonb_build_array(jsonb_build_object('variante_id', :'v', 'cantidad', 4, 'danadas', 0,
  'danada_solucion', null::text)), ${costo ?? "null::numeric"}, ${costo !== null}) as ${nombre} \\gset
reset role;
`;
const DESHACE = (como, nombre) => `
${SOY_LIDER}
select pg_temp.corrige((:'${nombre}'::jsonb ->> 'salida_id')::uuid) as ${como} \\gset
reset role;
`;

// Se compara como número: «20» y «20.00» son el mismo costo.
const GUARDADO = `coalesce((select trim_scale((k.costos_prendas ->> lower(:'prod'))::numeric)::text from retail.despacho_conteos k where k.despacho_id = :'d'), '-')`;
const ENTRADAS_A = (costo) => `(select coalesce(sum(r.cantidad), 0) from retail.despacho_recibidos r where r.despacho_id = :'d' and r.costo_unitario = ${costo})`;
const FICHA = `(select costo from retail.variantes where id = :'v')`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  if (obtenido === esperado) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

caso(
  "C1 sin deshacer nada, la tanda siguiente entra con el costo que se escribió",
  `${TANDA("t1", 33)}
   ${TANDA("t2", null)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'t2'::jsonb), ${GUARDADO}, ${ENTRADAS_A(33)}, ${FICHA});`,
  "OK / OK / 33 / 8 / 33.00",
);

caso(
  "F1 deshecha por «Precio o costo», ese costo deja de estar guardado y no vuelve a entrar sin que alguien lo escriba",
  `${TANDA("t1", 33)}
   ${DESHACE("c", "t1")}
   select ${GUARDADO} as guardado \\gset
   ${TANDA("t2", null)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'c'::jsonb), :'guardado', ${ENTRADAS_A(33)}, ${FICHA});`,
  "OK / OK / - / 0 / 25.00",
);

caso(
  "F2 si antes de esa tanda ya había un costo guardado (S/ 20), vuelve ese y la siguiente entra con él",
  `${TANDA("t1", 20)}
   ${TANDA("t2", 33)}
   ${DESHACE("c", "t2")}
   select ${GUARDADO} as guardado \\gset
   ${TANDA("t3", null)}
   select concat_ws(' / ', pg_temp.h(:'t2'::jsonb), pg_temp.h(:'c'::jsonb), :'guardado', ${ENTRADAS_A(33)}, ${ENTRADAS_A(20)}, ${FICHA});`,
  "OK / OK / 20 / 0 / 8 / 20.00",
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
