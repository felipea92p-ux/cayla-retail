#!/usr/bin/env node
/**
 * Prueba de `20261205144000_sobrante_sale_de_la_fila_sin_lugar.sql` (ADR-0404, actualización 2026-12-05).
 *
 * EL PROBLEMA QUE PRUEBA. El Taller no tiene lugares: su stock vive en la fila sin sububicación, y de ahí sale cada caja suya
 * (`iniciar_traslado`). Trujillo cuenta una blusa de más en una caja del Taller y quien revisa elige «Salió del Taller sin anotarse»:
 * `resolver_sobrante_traslado` respondía «Taller no tiene esa prenda libre» aunque la tuviera, porque buscaba con un join interno a
 * `sububicaciones`, que deja fuera la fila sin lugar. Con control: sin el arreglo, frena.
 *
 * Prueba la función VIVA, la que dejan todas las migraciones: no vuelve a pegar migraciones viejas (la prueba de ADR-0404 sí lo hace,
 * y por eso corre contra la versión de antes). El control deshace solo el tramo del arreglo, con los mismos textos de la migración, y
 * así sirve igual si otra migración parcha otro tramo de la función (ADR-0734 parcha el candado). Cada caso corre en una transacción que
 * termina en ROLLBACK. Las prendas son las del seed (`BLU-EMMA-NEG-L` y `-M`) y el stock lo pone la prueba.
 *
 * USO: pnpm pruebas:traslado-sobrante-sin-lugar   (necesita el stack local: `npx supabase start`)
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const MIG = readFileSync(join(RAIZ, "supabase/migrations/20261205144000_sobrante_sale_de_la_fila_sin_lugar.sql"), "utf8");
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const FUNCION = "retail.resolver_sobrante_traslado(uuid,text,text)";
const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS, { input: `${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, salida: String(e.stdout ?? "").trim(), error: String(e.stderr ?? e.message) };
  }
}

// Los dos textos del reemplazo anclado, tal cual están en la migración: el control los usa al revés.
const TEXTOS = MIG.match(/select pg_temp\.reemplazar_sobrante_sin_lugar\(\s*'retail\.resolver_sobrante_traslado\(uuid,text,text\)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$\s*\);/);
if (!TEXTOS) throw new Error("no encontré el reemplazo anclado de resolver_sobrante_traslado en la migración");
const [, VIEJO, NUEVO] = TEXTOS;

/** La función como estaba antes del arreglo (solo este tramo). Si no puede, lo dice: un control que no deshace nada no prueba nada. */
const SIN_EL_ARREGLO = `do $d$
declare
  v_def text := pg_get_functiondef('${FUNCION}'::regprocedure);
begin
  if position($n$${NUEVO}$n$ in v_def) > 0 then
    execute replace(v_def, $n$${NUEVO}$n$, $n$${VIEJO}$n$);
    v_def := pg_get_functiondef('${FUNCION}'::regprocedure);
  end if;
  if position($n$${VIEJO}$n$ in v_def) = 0 or position($n$${NUEVO}$n$ in v_def) > 0 then
    raise exception 'CONTROL_ROTO: no pude volver resolver_sobrante_traslado a como estaba antes del arreglo';
  end if;
end $d$;`;

/** Una entrada de `cantidad` (expresión SQL) de la prenda `v` en la sede y el lugar dados (`null` = la fila sin lugar). */
const entrada = (v, sede, sub, cantidad) => `
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'${v}', :'${sede}', ${sub}, 'entrada', ${cantidad}, 'colchón de prueba') returning id as _mov \\gset
select retail.fn_aplicar_movimiento(:'_mov') as _aplicado \\gset`;
/** Lo que hay de la prenda `v` en una fila de una sede (`sub` es una expresión SQL; `null` = la fila sin lugar). */
const fila = (v, sede, sub) =>
  `(select coalesce(sum(cantidad), 0) from retail.stock where variante_id = :'${v}' and ubicacion_id = :'${sede}' and sububicacion_id is not distinct from ${sub})`;
const total = (v, sede) => `(select coalesce(sum(cantidad), 0) from retail.stock where variante_id = :'${v}' and ubicacion_id = :'${sede}')`;
const sobrante = (v) => `(select id from retail.traslado_sobrantes where transferencia_id = :'tr' and variante_id = :'${v}')`;
const resolver = (v) => `select retail.resolver_sobrante_traslado(${sobrante(v)}, 'salio_del_origen', 'revisamos la caja con calma')`;
/** De qué lugar salió la prenda de más: «sin_lugar», «almacen», «rack» u «otro». */
const deDondeSalio = (v) => `select 'salio_${v}|' || case when m.sububicacion_id is null then 'sin_lugar' when m.sububicacion_id = :'alm' then 'almacen'
         when m.sububicacion_id = :'rack' then 'rack' else 'otro' end || '|' || (m.ubicacion_id = :'origen') || '|' || m.motivo
  from retail.traslado_sobrantes s join retail.movimientos m on m.id = s.movimiento_salida_id where s.id = ${sobrante(v)};`;

/**
 * La escena: `preparar` pone el stock del origen; el origen (el Taller o Lima) envía `enviar` de vl a Trujillo; Trujillo cuenta
 * `contarVl` de vl y `contarVm` de vm (que no venía), confirma, y el líder cierra con la diferencia. Deja en psql: taller, lima, tru,
 * origen, alm (el almacén de Lima), rack (un rack del Taller), cuar (la cuarentena del Taller), vl, vm y tr.
 */
function escena({ sinArreglo = false, origen = "taller", preparar = "", enviar = 2, contarVl = 3, contarVm = 1 } = {}) {
  return `
begin;
${sinArreglo ? SIN_EL_ARREGLO : ""}
set local request.jwt.claim.sub = '${FELIPE}';
select id as taller from retail.ubicaciones where nombre = 'Taller' \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select :'${origen}' as origen \\gset
select id as alm from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'almacen_tienda' \\gset
select id as vl from retail.variantes where sku = 'BLU-EMMA-NEG-L' \\gset
select id as vm from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
-- Un rack y la cuarentena del Taller, propios de la prueba (el seed puede no tenerlos; la cuarentena es una por sede).
insert into retail.sububicaciones (ubicacion_id, nombre, tipo) values (:'taller', 'Rack de la prueba de sobrantes', 'rack') returning id as rack \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'taller', 'Cuarentena de la prueba de sobrantes', 'cuarentena'
   where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'taller' and tipo = 'cuarentena');
select id as cuar from retail.sububicaciones where ubicacion_id = :'taller' and tipo = 'cuarentena' \\gset
${preparar}
select retail.iniciar_traslado(:'origen', :'tru', jsonb_build_array(jsonb_build_object('variante_id', :'vl', 'cantidad', ${enviar})),
  now() + interval '1 day', null, gen_random_uuid()) as tr \\gset
select retail.registrar_recepcion_traslado(:'tr', :'vl', ${contarVl}) as _r1 \\gset
${contarVm > 0 ? `select retail.registrar_recepcion_traslado(:'tr', :'vm', ${contarVm}) as _r2 \\gset` : ""}
select resultado as _confirmado from retail.confirmar_traslado(:'tr') \\gset
select lineas_recibidas as _lineas from retail.cerrar_traslado_con_diferencia(:'tr', 'contamos de más en la caja') \\gset
`;
}
const TALLER_CON_STOCK = `${entrada("vl", "taller", "null", 20)}\n${entrada("vm", "taller", "null", 20)}`;
const valor = (r, clave) => r.salida.match(new RegExp(`^${clave}\\|(.*)$`, "m"))?.[1];

let fallas = 0;
let total_ = 0;
function esperar(nombre, ok, detalle) {
  total_++;
  if (ok) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    ${String(detalle ?? "").split("\n").filter(Boolean).slice(0, 6).join("\n    ")}`);
  }
}
const rechaza = (r, hint) => !r.ok && r.error.includes(hint);
const ver = (r) => [r.salida, r.error].filter(Boolean).join("\n");

// --- Control: sin el arreglo, el Taller tiene la prenda libre en su fila sin lugar y «salió del Taller» frena ---
{
  const r = correr(`${escena({ sinArreglo: true, preparar: TALLER_CON_STOCK })}
select 'libre|' || (${fila("vl", "taller", "null")} > 0);
${resolver("vl")};`);
  esperar(
    "CONTROL sin el arreglo: el Taller tiene la blusa libre en su fila sin lugar y «salió del Taller» igual dice que no la tiene",
    valor(r, "libre") === "true" && rechaza(r, "sobrante_origen_sin_stock") && r.error.includes("Taller no tiene esa prenda libre"),
    ver(r),
  );
}

// --- Con el arreglo: sale de la fila sin lugar del Taller, enlazada como parte del viaje ---
{
  const r = correr(`${escena({ preparar: TALLER_CON_STOCK })}
select ${fila("vl", "taller", "null")} as t_vl, ${fila("vm", "taller", "null")} as t_vm, ${total("vl", "tru")} as tru_vl, ${total("vm", "tru")} as tru_vm \\gset
${resolver("vl")} \\gset
${resolver("vm")} \\gset
select 'delta|' || (${fila("vl", "taller", "null")} - :t_vl) || '|' || (${fila("vm", "taller", "null")} - :t_vm) || '|'
  || (${total("vl", "tru")} - :tru_vl) || '|' || (${total("vm", "tru")} - :tru_vm);
${deDondeSalio("vl")}
${deDondeSalio("vm")}
select 'enlace_vl|' || (m.transferencia_item_id is not null) || '|' || (m.transferencia_recepcion_id is null)
  from retail.traslado_sobrantes s join retail.movimientos m on m.id = s.movimiento_salida_id where s.id = ${sobrante("vl")};
select 'enlace_vm|' || (m.transferencia_item_id is null) || '|' || (m.transferencia_recepcion_id is not null)
  from retail.traslado_sobrantes s join retail.movimientos m on m.id = s.movimiento_salida_id where s.id = ${sobrante("vm")};
select 'entradas|' || string_agg(m.motivo || ':' || (m.ubicacion_id = :'tru') || ':' || (m.transferencia_recepcion_id is not null), ',')
  from retail.traslado_sobrantes s join retail.movimientos m on m.id = s.movimiento_entrada_id where s.transferencia_id = :'tr';
select 'estados|' || string_agg(estado, ',' order by estado) from retail.traslado_sobrantes where transferencia_id = :'tr';
select 'perdidas|' || coalesce(string_agg(lado || ':' || unidades, ','), 'ninguna')
  from retail.fn_perdidas_de_traslados(null, now() - interval '1 hour', now() + interval '1 hour') where transferencia_id = :'tr';`);
  esperar("«salió del Taller»: el Taller baja 1 de cada una en su fila sin lugar y Trujillo sube 1 de cada una", r.ok && valor(r, "delta") === "-1|-1|1|1", ver(r));
  esperar("las dos salidas son del Taller, de su fila sin lugar, como traslado", r.ok && valor(r, "salio_vl") === "sin_lugar|true|traslado_salida" && valor(r, "salio_vm") === "sin_lugar|true|traslado_salida", ver(r));
  esperar("la de la blusa va enlazada a su línea del envío; la de la prenda que no venía, a la línea contada", r.ok && valor(r, "enlace_vl") === "true|true" && valor(r, "enlace_vm") === "true|true", ver(r));
  esperar("las dos entradas son de Trujillo, del traslado, enlazadas a su línea contada", r.ok && valor(r, "entradas") === "traslado_entrada:true:true,traslado_entrada:true:true", ver(r));
  esperar("las dos quedan revisadas y Pérdidas no ve ni pérdida ni aparecida: la prenda viajó", r.ok && valor(r, "estados") === "salio_del_origen,salio_del_origen" && valor(r, "perdidas") === "ninguna", ver(r));
}

// --- La cuarentena sigue fuera: si el Taller solo tiene la prenda ahí, «salió del Taller» frena ---
{
  const aLaCuarentena = `${TALLER_CON_STOCK}
-- Todo lo libre de vm en el Taller pasa a su cuarentena (una prenda dañada no sale en una caja).
with ins as (
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, ubicacion_destino_id, sububicacion_destino_id, tipo, cantidad, motivo)
  select st.variante_id, st.ubicacion_id, st.sububicacion_id, st.ubicacion_id, :'cuar', 'traslado', st.cantidad - st.cantidad_apartada, 'danada'
    from retail.stock st left join retail.sububicaciones sb on sb.id = st.sububicacion_id
   where st.ubicacion_id = :'taller' and st.variante_id = :'vm' and sb.tipo is distinct from 'cuarentena' and st.cantidad - st.cantidad_apartada > 0
  returning id)
select count(*) as _a_la_cuarentena from (select retail.fn_aplicar_movimiento(id) from ins) x \\gset`;
  const r = correr(`${escena({ preparar: aLaCuarentena })}
select 'libre|' || (select coalesce(sum(st.cantidad - st.cantidad_apartada), 0) from retail.stock st left join retail.sububicaciones sb on sb.id = st.sububicacion_id
                     where st.ubicacion_id = :'taller' and st.variante_id = :'vm' and sb.tipo is distinct from 'cuarentena')
  || '|' || ${fila("vm", "taller", ":'cuar'")};
${resolver("vm")};`);
  esperar(
    "si el Taller tiene la prenda solo en la cuarentena, «salió del Taller» frena y lo dice (sobrante_origen_sin_stock)",
    /^libre\|0\|[1-9]/m.test(r.salida) && rechaza(r, "sobrante_origen_sin_stock") && r.error.includes("Taller no tiene esa prenda libre"),
    ver(r),
  );
}

// --- El orden: primero el lugar de envío del origen ---
{
  // Lima tiene almacén (su lugar de envío) y además una fila sin lugar con MÁS prendas: sale del almacén. Con `=` en el orden, la fila
  // sin lugar daba nulo y un nulo va primero en un `desc`: habría salido de ahí.
  const limaConAlmacenYFilaSinLugar = `${entrada("vl", "lima", ":'alm'", 20)}
select ${fila("vl", "lima", ":'alm'")} + 10 as mas_que_el_almacen \\gset
${entrada("vl", "lima", "null", ":mas_que_el_almacen")}`;
  const r = correr(`${escena({ origen: "lima", preparar: limaConAlmacenYFilaSinLugar, contarVm: 0 })}
select ${fila("vl", "lima", ":'alm'")} as l_alm, ${fila("vl", "lima", "null")} as l_sin \\gset
${resolver("vl")} \\gset
${deDondeSalio("vl")}
select 'delta|' || (${fila("vl", "lima", ":'alm'")} - :l_alm) || '|' || (${fila("vl", "lima", "null")} - :l_sin);`);
  esperar(
    "una tienda con almacén y una fila sin lugar más llena: la prenda de más sale del almacén, su lugar de envío",
    r.ok && valor(r, "salio_vl") === "almacen|true|traslado_salida" && valor(r, "delta") === "-1|0",
    ver(r),
  );
}
{
  // El Taller tiene la prenda en su fila sin lugar y en un rack con MÁS prendas: sale de la fila sin lugar, de donde salió la caja.
  const tallerConRack = `${TALLER_CON_STOCK}
select ${fila("vl", "taller", "null")} + 10 as mas_que_la_fila \\gset
${entrada("vl", "taller", ":'rack'", ":mas_que_la_fila")}`;
  const r = correr(`${escena({ preparar: tallerConRack, contarVm: 0 })}
select ${fila("vl", "taller", "null")} as t_sin, ${fila("vl", "taller", ":'rack'")} as t_rack \\gset
${resolver("vl")} \\gset
${deDondeSalio("vl")}
select 'delta|' || (${fila("vl", "taller", "null")} - :t_sin) || '|' || (${fila("vl", "taller", ":'rack'")} - :t_rack);`);
  esperar(
    "el Taller con la prenda también en un rack más lleno: sale de la fila sin lugar, de donde salió la caja",
    r.ok && valor(r, "salio_vl") === "sin_lugar|true|traslado_salida" && valor(r, "delta") === "-1|0",
    ver(r),
  );
}

// --- La migración: se puede pegar dos veces, se detiene si el tramo cambió y no toca el candado (el ancla de ADR-0734) ---
const veces = (texto) =>
  `(select (length(d) - length(replace(d, $n$${texto}$n$, ''))) / length($n$${texto}$n$) from (select pg_get_functiondef('${FUNCION}'::regprocedure) d) x)`;
const CANDADO = `  -- ADR-0190: stock primero (las dos sedes, en orden de id: una sola prenda), la fila del sobrante después.
  if s.ubicacion_origen_id < s.ubicacion_id then`;
{
  const r = correr(`begin;
${MIG}
select md5(prosrc) as una from pg_proc where oid = '${FUNCION}'::regprocedure \\gset
${MIG}
select 'dos_veces|' || (md5(prosrc) = :'una') || '|' || ${veces(NUEVO)} || '|' || ${veces(VIEJO)} from pg_proc where oid = '${FUNCION}'::regprocedure;
select 'candado|' || ${veces(CANDADO)};`);
  esperar("pegada dos veces, la función queda igual: el tramo nuevo una vez y el viejo ninguna", r.ok && valor(r, "dos_veces") === "true|1|0", ver(r));
  esperar("el tramo del candado (ADR-0190, donde ancla ADR-0734) sigue una sola vez, intacto", r.ok && valor(r, "candado") === "1", ver(r));
}
{
  const cambiado = correr(`begin;
${SIN_EL_ARREGLO}
do $d$ begin execute replace(pg_get_functiondef('${FUNCION}'::regprocedure), 'Sale de donde el origen la tenga libre', 'Sale de donde el origen tenga libre'); end $d$;
${MIG}`);
  esperar("si alguien cambió ese tramo, la migración se detiene sin tocar nada", rechaza(cambiado, "cambió desde que se escribió"), ver(cambiado));
}

console.log(fallas ? `\n${fallas} de ${total_} en rojo.` : `\n${total_}/${total_} pruebas en verde.`);
process.exit(fallas ? 1 : 0);
