#!/usr/bin/env node
/**
 * «Dar más tiempo» y «Volver a abrir» un pedido web (ADR-0724) contra el Postgres local — CAYLA V2.
 *
 * QUÉ PRUEBA. `20261130142000_pedidos_web_mas_tiempo_y_reabrir.sql`:
 *   A. Por confirmar: el tiempo extra mueve el cierre (la lectura, el cierre programado y confirmar dicen lo mismo); se acumula; no se
 *      da a uno que ya se lee vencido; las horas van de 1 a 168.
 *   B. Confirmado: mueve el plazo para pagar y la anulación sola; si el aviso ya pasó, cuenta desde ahora; el extra de «por confirmar»
 *      no pasa a la etapa de pagar; sin plazo (espera una prenda con su adelanto), no se da.
 *   C. Pagado: mueve el aviso «sin recoger»; sin plazo (no está listo), no se da; entregado o anulado, no.
 *   D. Reabrir: un vencido vuelve a «por confirmar» con el plazo entero desde ahora, su cierre anotado, sus prendas y precios, y se
 *      confirma; también uno que se lee vencido sin haberse cerrado; no un anulado (a mano o por no pagar), no uno vigente, no uno de
 *      hace más de 7 días, no uno con su cupón devuelto. Y el cliente ve su plazo nuevo.
 *   E. Candados: escribiendo directo en las tablas no se reabre, no se toca el extra, no se acorta y la constancia no se borra.
 *   F. Permisos: sin el módulo, no; como `authenticated` responden las dos y nadie de afuera las ejecuta.
 *   G. La migración se puede pegar dos veces.
 *
 * CÓMO. Como `pedidos_web_motor.mjs`: cada escenario en su transacción, terminada en ROLLBACK (nunca se commitea en el Postgres local
 * compartido); el paso del tiempo apaga, solo en esa transacción, el disparador que protege las fechas y las corre hacia atrás. Los
 * errores se reconocen por su HINT. Dentro de una transacción `now()` no se mueve: los plazos se comparan exactos.
 *
 * PROBAR ANTES DE APLICAR. `APLICAR_ANTES=supabase/migrations/20261130142000_pedidos_web_mas_tiempo_y_reabrir.sql` la mete dentro de
 * cada transacción (que se revierte). Sin la variable, prueba lo que la base ya tiene (lo que hace el CI).
 *
 * USO
 *   pnpm pruebas:pedidos-web-mas-tiempo
 *   pnpm pruebas:pedidos-web-mas-tiempo -- --contenedor supabase_db_<mi-pila>
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const MIGRACION = "supabase/migrations/20261130142000_pedidos_web_mas_tiempo_y_reabrir.sql";
const APLICAR_ANTES = process.env.APLICAR_ANTES
  ? process.env.APLICAR_ANTES.split(",").map((f) => readFileSync(f.trim(), "utf8")).join("\n")
  : "";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: ve todos los módulos y opera todas las tiendas
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de Trujillo, sin el módulo «Pedidos web»

const ARGS_PSQL = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

let fallos = 0;
let total = 0;
function esperar(nombre, ok, detalle) {
  total++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 8).join("\n    ")}`);
  }
}

// ---- El piso de partida -------------------------------------------------------------------------------------------------------

const AYUDAS = `
create function pg_temp.probar(p_sql text) returns text language plpgsql as $f$
declare v_hint text; v_msg text;
begin
  begin
    execute p_sql;
    raise exception 'PROBAR_OK';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint, v_msg = message_text;
    if v_msg = 'PROBAR_OK' then return 'ok'; end if;
    return 'error|' || coalesce(v_hint, '') || '|' || v_msg;
  end;
end $f$;
create function pg_temp.dejar(p_v uuid, p_u uuid, p_sub uuid, p_n integer) returns void language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, nota)
    values (p_v, p_u, p_sub, 'entrada', p_n, 'prueba', 'prueba pedidos web: colchón') returning id into v_mov;
  perform retail.fn_aplicar_movimiento(v_mov);
end $f$;
create function pg_temp.vaciar(p_v uuid, p_u uuid) returns void language plpgsql as $f$
declare r record; v_mov uuid;
begin
  for r in select st.sububicacion_id, st.cantidad - st.cantidad_apartada as libres
             from retail.stock st left join retail.sububicaciones s on s.id = st.sububicacion_id
            where st.variante_id = p_v and st.ubicacion_id = p_u and st.cantidad - st.cantidad_apartada > 0
              and (s.id is null or s.tipo in ('almacen_tienda', 'piso_venta'))
  loop
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, nota)
      values (p_v, p_u, r.sububicacion_id, 'apartado', r.libres, 'apartado', 'prueba pedidos web: piso de partida') returning id into v_mov;
    perform retail.fn_aplicar_movimiento(v_mov);
  end loop;
end $f$;
create function pg_temp.todas(p_pedido uuid, p_decision text) returns jsonb language sql as $f$
  select jsonb_agg(jsonb_build_object('linea_id', l.id, 'decision', p_decision,
                                      'fecha', case when p_decision = 'por_conseguir' then retail.fn_hoy_lima() + 7 end) order by l.posicion)
    from retail.pedido_web_lineas l where l.pedido_id = p_pedido
$f$;
create function pg_temp.linea(p_pedido uuid, p_pos integer) returns uuid language sql as $f$
  select id from retail.pedido_web_lineas where pedido_id = p_pedido and posicion = p_pos
$f$;
create function pg_temp.caja(p_u uuid) returns uuid language plpgsql as $f$
declare v uuid;
begin
  select id into v from retail.cajas where ubicacion_id = p_u and estado = 'abierta';
  if v is null then
    v := retail.abrir_caja(p_u, 0, 'prueba pedidos web');
  end if;
  return v;
end $f$;
`;

const PREPARAR = `
begin;
${APLICAR_ANTES}
set local request.jwt.claim.sub = '${FELIPE}';
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', 'Piso de venta', 'piso_venta'
  where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'piso_venta');
select id as tru_piso from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'piso_venta' limit 1 \\gset
select v.id as v, v.precio::text as p_v from retail.variantes v
 where v.activo and v.precio > 0 and v.id <> '22222222-2222-4222-8222-222222222222'
   and retail.fn_variante_permitida_en_sede(v.id, :'tru')
   and not exists (select 1 from retail.fn_campanas_por_variante(retail.fn_hoy_lima(), 0, array[v.id]))
 order by v.id limit 1 \\gset
select v.id as v2, v.precio::text as p_v2 from retail.variantes v
 where v.activo and v.precio > 0 and v.id <> '22222222-2222-4222-8222-222222222222' and v.id <> :'v'
   and retail.fn_variante_permitida_en_sede(v.id, :'tru')
   and not exists (select 1 from retail.fn_campanas_por_variante(retail.fn_hoy_lima(), 0, array[v.id]))
 order by v.id limit 1 \\gset
${AYUDAS}
select pg_temp.vaciar(:'v', :'tru'), pg_temp.vaciar(:'v2', :'tru');
select pg_temp.dejar(:'v', :'tru', :'tru_piso', 3), pg_temp.dejar(:'v2', :'tru', :'tru_piso', 3);
update retail.series_comprobantes
   set serie = case tipo when 'boleta' then 'B' else 'F' end || 'T97', siguiente_numero = 1
 where ubicacion_id = :'tru' and tipo in ('boleta', 'factura') and archivada_at is null;
select pg_temp.caja(:'tru') is not null as _caja \\gset
insert into retail.clientas (nombre, telefono_whatsapp) values ('ZZ Cliente prueba más tiempo', '999888776') returning id as cli \\gset
select horas_para_confirmar as hc, horas_aviso_sin_pagar as hp, dias_aviso_sin_recoger as dr from retail.fn_pedido_web_plazos() \\gset
`;

const separar = (alias, prendas = ["v"]) => `
select (retail.crear_pedido_web(:'cli', :'tru', jsonb_build_array(${prendas
  .map((p) => `jsonb_build_object('variante_id', :'${p}', 'precio_lista', :'p_${p}'::numeric)`)
  .join(", ")})) ->> 'pedido_id') as ${alias} \\gset
`;
const confirmar = (alias) => `select retail.confirmar_pedido_web(:'${alias}', pg_temp.todas(:'${alias}', 'reservar')) is not null as _c \\gset\n`;
let operacion = 70000000;
const pagarTodo = (alias) =>
  `select retail.registrar_pago_pedido_web(:'${alias}', (select total from retail.pedidos_web where id = :'${alias}'), 'yape', '${++operacion}') is not null as _p \\gset\n`;
// El paso del tiempo, solo en esta transacción (como en la prueba del motor).
const VIAJAR = (sql) => `
set constraints all immediate;
alter table retail.pedidos_web disable trigger pedidos_web_reglas;
alter table retail.pedido_web_lineas disable trigger pedido_web_lineas_reglas;
${sql}
alter table retail.pedidos_web enable trigger pedidos_web_reglas;
alter table retail.pedido_web_lineas enable trigger pedido_web_lineas_reglas;
set constraints all deferred;
`;
const hint = (llamada) => `split_part(pg_temp.probar(${llamada}), '|', 2)`;
const aplazar = (alias, horas) => `format('select retail.aplazar_pedido_web(%L, ${horas})', :'${alias}')`;
const reabrir = (alias) => `format('select retail.reabrir_pedido_web(%L)', :'${alias}')`;

function escenario(nombre, cuerpo, esperado) {
  const r = correr(`${PREPARAR}${cuerpo}\nrollback;\n`);
  const ultima = r.ok ? r.salida.split("\n").pop() : null;
  esperar(nombre, r.ok && ultima === esperado, r.ok ? `dio «${ultima}», se esperaba «${esperado}»` : r.mensaje);
}

function main() {
  if (!correr("select 1;").ok) {
    console.error(`No hay Postgres local en el contenedor ${CONTENEDOR_LOCAL}. Levántalo con: npx supabase start`);
    process.exit(2);
  }
  if (!APLICAR_ANTES) {
    const hay = correr("select count(*) from pg_proc where pronamespace = 'retail'::regnamespace and proname in ('aplazar_pedido_web', 'reabrir_pedido_web');");
    if (!hay.ok || hay.salida !== "2") {
      console.error(`La base no tiene ${MIGRACION}. Aplícala o corre con APLICAR_ANTES=${MIGRACION}`);
      process.exit(2);
    }
  }

  // =============================================================================================================================
  console.log("— A. Por confirmar —");
  escenario(
    "dar 24 h más mueve el cierre: se lee vigente, el cierre programado no lo cierra y se confirma; queda anotado con su responsable",
    `${separar("a")}
${separar("b")}
${VIAJAR(`update retail.pedidos_web set creado_en = now() - make_interval(hours => :hc - 2) where id in (:'a', :'b');`)}
select (retail.aplazar_pedido_web(:'a', 24) ->> 'vence_en')::timestamptz as vence \\gset
${VIAJAR(`update retail.pedidos_web set creado_en = creado_en - interval '5 hours' where id in (:'a', :'b');`)}
select retail.fn_cerrar_pedidos_web_vencidos(:hc) as cerrados \\gset
select (select estado from retail.pedidos_web where id = :'a') = 'por_confirmar'
   and (select estado from retail.pedidos_web where id = :'b') = 'vencido'
   and (select estado from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = 'por_confirmar'
   and :'vence'::timestamptz = now() + interval '2 hours' + interval '24 hours'
   and (select vence_en from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = :'vence'::timestamptz - interval '5 hours'
   and (select count(*) from retail.pedido_web_prorrogas x
         where x.pedido_id = :'a' and x.que = 'aplazar' and x.etapa = 'por_confirmar' and x.horas = 24 and x.persona_id is not null) = 1
   and ${hint(`format('select retail.confirmar_pedido_web(%L, %L)', :'a', pg_temp.todas(:'a', 'reservar'))`)} = '';`,
    "t",
  );
  escenario(
    "se acumula (24 + 48 = 72 h) y se cuenta desde que vencía",
    `${separar("a")}
select (select vence_en from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') as antes \\gset
select retail.aplazar_pedido_web(:'a', 24) is not null as _1, retail.aplazar_pedido_web(:'a', 48) is not null as _2 \\gset
select (select vence_en from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = :'antes'::timestamptz + interval '72 hours'
   and (select prorroga = interval '72 hours' and prorroga_estado = 'por_confirmar' from retail.pedidos_web where id = :'a')
   and (select count(*) from retail.pedido_web_prorrogas where pedido_id = :'a') = 2;`,
    "t",
  );
  escenario(
    "no se le da tiempo a uno que ya se lee vencido (se reabre), y las horas van de 1 a 168",
    `${separar("a")}
${separar("b")}
${VIAJAR(`update retail.pedidos_web set creado_en = now() - make_interval(hours => :hc + 1) where id = :'a';`)}
select ${hint(aplazar("a", 24))} || ',' || ${hint(aplazar("b", 0))} || ',' || ${hint(aplazar("b", 169))} || ',' || ${hint(aplazar("b", 168))};`,
    "pedido_web_ya_vencio,pedido_web_horas,pedido_web_horas,",
  );

  // =============================================================================================================================
  console.log("— B. Confirmado, sin pagar —");
  escenario(
    "dar 24 h más mueve el plazo para pagar: no avisa y no se anula solo (sin el extra, sí)",
    `${separar("a")}
${confirmar("a")}
${separar("b", ["v2"])}
${confirmar("b")}
${VIAJAR(`update retail.pedidos_web set confirmado_en = now() - make_interval(hours => :hp - 1) where id in (:'a', :'b');`)}
select retail.aplazar_pedido_web(:'a', 24) is not null as _ap \\gset
${VIAJAR(`update retail.pedidos_web set confirmado_en = confirmado_en - interval '3 hours' where id in (:'a', :'b');`)}
select retail.fn_anular_pedidos_web_sin_pagar(:hp) as anulados \\gset
select (select estado from retail.pedidos_web where id = :'a') = 'confirmado'
   and (select estado || '/' || cierre_motivo from retail.pedidos_web where id = :'b') = 'anulado/cliente_no_pago'
   and not (select sin_pagar from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a')
   and (select pagar_hasta from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = now() + interval '1 hour' - interval '3 hours' + interval '24 hours'
   and (retail.fn_pedido_web(:'a') ->> 'pagar_hasta')::timestamptz = now() + interval '22 hours';`,
    "t",
  );
  escenario(
    "si el aviso ya pasó, el tiempo extra cuenta desde ahora; el extra de «por confirmar» no pasa a pagar",
    `${separar("a")}
select retail.aplazar_pedido_web(:'a', 24) is not null as _ap \\gset
${confirmar("a")}
select (select pagar_hasta from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = (select confirmado_en from retail.pedidos_web where id = :'a') + make_interval(hours => :hp) as sin_heredar \\gset
${VIAJAR(`update retail.pedidos_web set confirmado_en = now() - make_interval(hours => :hp + 12) where id = :'a';`)}
select (select sin_pagar from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') as avisaba \\gset
select (retail.aplazar_pedido_web(:'a', 24) ->> 'vence_en')::timestamptz as vence \\gset
select :'sin_heredar'::boolean and :'avisaba'::boolean
   and :'vence'::timestamptz = now() + interval '24 hours'
   and (select pagar_hasta from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = now() + interval '24 hours'
   and not (select sin_pagar from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a')
   and (select prorroga_estado from retail.pedidos_web where id = :'a') = 'confirmado';`,
    "t",
  );
  escenario(
    "sin plazo para pagar (espera una prenda y ya dejó su adelanto), no se le da tiempo",
    `${separar("a", ["v", "v2"])}
select retail.confirmar_pedido_web(:'a', jsonb_build_array(
  jsonb_build_object('linea_id', pg_temp.linea(:'a', 1), 'decision', 'reservar'),
  jsonb_build_object('linea_id', pg_temp.linea(:'a', 2), 'decision', 'por_conseguir', 'fecha', retail.fn_hoy_lima() + 3))) is not null as _c \\gset
select retail.registrar_pago_pedido_web(:'a', 10, 'yape', '${++operacion}') is not null as _p \\gset
select (select pagar_hasta is null from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') || ',' || ${hint(aplazar("a", 24))};`,
    "true,pedido_web_sin_plazo",
  );

  // =============================================================================================================================
  console.log("— C. Pagado, sin recoger —");
  escenario(
    "dar 3 días más a uno que no recoge: deja de avisar y su plazo va desde ahora",
    `${separar("a")}
${confirmar("a")}
${pagarTodo("a")}
${VIAJAR(`update retail.pedidos_web set pagado_en = now() - make_interval(days => :dr + 1) where id = :'a';
update retail.pedido_web_lineas set reservada_en = now() - make_interval(days => :dr + 1) where pedido_id = :'a';`)}
select (select sin_recoger from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') as avisaba \\gset
select retail.aplazar_pedido_web(:'a', 72) is not null as _ap \\gset
select :'avisaba'::boolean
   and not (select sin_recoger from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a')
   and (select recoger_hasta from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = now() + interval '72 hours'
   and (select (x ->> 'recoger_hasta')::timestamptz from jsonb_array_elements(retail.fn_pedidos_web_de_clienta(:'cli')) x where x ->> 'pedido_id' = :'a') = now() + interval '72 hours';`,
    "t",
  );
  escenario(
    "pagado pero sin todo en la tienda: no tiene plazo; entregado o anulado: no se le da tiempo",
    `${separar("a", ["v", "v2"])}
select retail.confirmar_pedido_web(:'a', jsonb_build_array(
  jsonb_build_object('linea_id', pg_temp.linea(:'a', 1), 'decision', 'reservar'),
  jsonb_build_object('linea_id', pg_temp.linea(:'a', 2), 'decision', 'por_conseguir', 'fecha', retail.fn_hoy_lima() + 3))) is not null as _c \\gset
${pagarTodo("a")}
${separar("b")}
select retail.no_confirmar_pedido_web(:'b', 'cliente_desistio') is not null as _n \\gset
select ${hint(aplazar("a", 24))} || ',' || ${hint(aplazar("b", 24))};`,
    "pedido_web_sin_plazo,pedido_web_estado",
  );

  // =============================================================================================================================
  console.log("— D. Volver a abrir —");
  escenario(
    "un vencido vuelve a «por confirmar» con el plazo entero desde ahora, su cierre anotado, sus mismos precios, y se confirma",
    `${separar("a", ["v", "v2"])}
${VIAJAR(`update retail.pedidos_web set creado_en = now() - make_interval(hours => :hc + 30) where id = :'a';`)}
select retail.fn_cerrar_pedidos_web_vencidos(:hc) as n \\gset
select cerrado_en as cerro, total::text as total from retail.pedidos_web where id = :'a' \\gset
select (retail.reabrir_pedido_web(:'a') ->> 'vence_en')::timestamptz as vence \\gset
select (select estado || '/' || coalesce(cierre_motivo, '-') || '/' || coalesce(cerrado_en::text, '-') || '/' || coalesce(cerrado_por::text, '-')
          from retail.pedidos_web where id = :'a') = 'por_confirmar/-/-/-'
   and :'vence'::timestamptz = now() + make_interval(hours => :hc)
   and (select vence_en from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') = :'vence'::timestamptz
   and (select total::text from retail.pedidos_web where id = :'a') = :'total'
   and (select count(*) from retail.pedido_web_lineas where pedido_id = :'a' and estado = 'pendiente') = 2
   and (select count(*) from retail.pedido_web_prorrogas x
         where x.pedido_id = :'a' and x.que = 'reabrir' and x.cerrado_en_antes = :'cerro'::timestamptz and x.vence_en = :'vence'::timestamptz) = 1
   and (select (x ->> 'vence_en')::timestamptz from jsonb_array_elements(retail.fn_pedidos_web_de_clienta(:'cli')) x where x ->> 'pedido_id' = :'a') = :'vence'::timestamptz
   and (select jsonb_array_length(retail.fn_pedido_web(:'a') -> 'prorrogas')) = 1 as reabierto \\gset
select :'reabierto'::boolean and retail.confirmar_pedido_web(:'a', pg_temp.todas(:'a', 'reservar')) ->> 'estado' = 'confirmado';`,
    "t",
  );
  escenario(
    "uno que se lee vencido sin que el cierre programado haya pasado también se reabre; y vuelve a vencer y a reabrirse",
    `${separar("a")}
${VIAJAR(`update retail.pedidos_web set creado_en = now() - make_interval(hours => :hc + 1) where id = :'a';`)}
select retail.fn_pedido_web(:'a') ->> 'no_se_reabre' is null as se_puede \\gset
select retail.reabrir_pedido_web(:'a') is not null as _r \\gset
select (select estado from retail.fn_pedidos_web_sede(:'tru') where pedido_id = :'a') as tras_1 \\gset
${VIAJAR(`update retail.pedidos_web set creado_en = creado_en - make_interval(hours => :hc + 1) where id = :'a';`)}
select retail.fn_cerrar_pedidos_web_vencidos(:hc) as n \\gset
select (select estado from retail.pedidos_web where id = :'a') as vencio_otra \\gset
select retail.reabrir_pedido_web(:'a') is not null as _r2 \\gset
select :'se_puede'::boolean || '|' || :'tras_1' || '|' || :'vencio_otra' || '|' || (select estado from retail.pedidos_web where id = :'a')
       || '|' || (select count(*) from retail.pedido_web_prorrogas where pedido_id = :'a' and que = 'reabrir');`,
    "true|por_confirmar|vencido|por_confirmar|2",
  );
  escenario(
    "no se reabre: uno vigente, uno cerrado a mano, uno anulado solo por no pagar, uno de hace más de 7 días, uno con su cupón devuelto",
    `${separar("vigente")}
${separar("amano")}
select retail.no_confirmar_pedido_web(:'amano', 'sin_stock') is not null as _n \\gset
${separar("nopago", ["v2"])}
${confirmar("nopago")}
${separar("viejo")}
${VIAJAR(`update retail.pedidos_web set confirmado_en = now() - make_interval(hours => :hp + 1) where id = :'nopago';
update retail.pedidos_web set creado_en = now() - interval '30 days' where id = :'viejo';`)}
select retail.fn_anular_pedidos_web_sin_pagar(:hp) as an, retail.fn_cerrar_pedidos_web_vencidos(:hc) as ce \\gset
${VIAJAR(`update retail.pedidos_web set cerrado_en = now() - interval '8 days' where id = :'viejo';`)}
select string_agg(${hint("x.llamada")}, ',' order by x.n) || ',' ||
       retail.fn_pedido_web_por_que_no_reabrir(
         jsonb_populate_record(w, jsonb_build_object('cupon_id', gen_random_uuid(), 'cupon_liberado_motivo', 'pedido_vencido', 'cerrado_en', now())),
         'vencido')
  from (values (1, ${reabrir("vigente")}), (2, ${reabrir("amano")}), (3, ${reabrir("nopago")}), (4, ${reabrir("viejo")})) x(n, llamada),
       retail.pedidos_web w
 where w.id = :'vigente'
 group by w.*;`,
    "pedido_web_estado,pedido_web_estado,pedido_web_estado,pedido_web_reabrir_viejo,cupon",
  );

  // =============================================================================================================================
  console.log("— E. Candados —");
  escenario(
    "escribiendo directo: no se reabre sin su constancia, el extra no se toca ni se acorta, y la constancia no se cambia ni se borra",
    `${separar("a")}
${separar("b")}
${VIAJAR(`update retail.pedidos_web set creado_en = now() - make_interval(hours => :hc + 1) where id = :'a';`)}
select retail.fn_cerrar_pedidos_web_vencidos(:hc) as n \\gset
select retail.aplazar_pedido_web(:'b', 48) is not null as _ap \\gset
select ${hint(`format('update retail.pedidos_web set estado = %L, cerrado_en = null, cierre_motivo = null where id = %L', 'por_confirmar', :'a')`)}
       || ',' || ${hint(`format('update retail.pedidos_web set prorroga = interval %L, prorroga_estado = %L where id = %L', '5 days', 'por_confirmar', :'a')`)}
       || ',' || ${hint(`format('update retail.pedidos_web set prorroga = interval %L where id = %L', '1 hour', :'b')`)}
       || ',' || ${hint(`format('update retail.pedido_web_prorrogas set horas = 1 where pedido_id = %L', :'b')`)}
       || ',' || ${hint(`format('delete from retail.pedido_web_prorrogas where pedido_id = %L', :'b')`)};`,
    "pedido_web_transicion,pedido_web_inmutable,pedido_web_inmutable,pedido_web_no_se_borra,pedido_web_no_se_borra",
  );

  // =============================================================================================================================
  console.log("— F. Permisos —");
  escenario(
    "sin el módulo «Pedidos web» no se da tiempo ni se reabre (Micaela, integrante)",
    `${separar("a")}
${separar("b")}
${VIAJAR(`update retail.pedidos_web set creado_en = now() - make_interval(hours => :hc + 1) where id = :'b';`)}
set local request.jwt.claim.sub = '${MICAELA}';
select ${hint(aplazar("a", 24))} || ',' || ${hint(reabrir("b"))};`,
    "pedido_web_sin_modulo,pedido_web_sin_modulo",
  );
  escenario(
    "las dos responden a authenticated; anon y la tienda no las ejecutan; las piezas internas, nadie de afuera",
    `select string_agg(format('%s:%s:%s', p.proname, has_function_privilege('authenticated', p.oid, 'EXECUTE'),
                          has_function_privilege('anon', p.oid, 'EXECUTE')
                          or (exists (select 1 from pg_roles where rolname = 'tienda_web') and has_function_privilege('tienda_web', p.oid, 'EXECUTE'))),
                  ',' order by p.proname)
  from pg_proc p
 where p.pronamespace = 'retail'::regnamespace
   and p.proname in ('aplazar_pedido_web', 'reabrir_pedido_web', 'fn_pedido_web_reabriendo', 'fn_pedido_web_prorrogas_de', 'fn_pedidos_web_estado_hoy');`,
    "aplazar_pedido_web:t:f,fn_pedido_web_prorrogas_de:f:f,fn_pedido_web_reabriendo:f:f,fn_pedidos_web_estado_hoy:f:f,reabrir_pedido_web:t:f",
  );

  // =============================================================================================================================
  console.log("— G. Se pega dos veces —");
  {
    const archivo = readFileSync(MIGRACION, "utf8");
    const r = correr(`begin;\n${archivo}\n${archivo}\nselect count(*) from pg_proc where pronamespace = 'retail'::regnamespace and proname in ('fn_pedidos_web_estado_hoy', 'fn_pedidos_web_sede');\nrollback;\n`);
    esperar("la migración se puede pegar dos veces y deja una sola firma de cada lectura", r.ok && r.salida.split("\n").pop() === "2", r.ok ? r.salida : r.mensaje);
  }
}

main();
console.log(`\n${total - fallos}/${total} escenarios en verde.`);
if (fallos > 0) process.exit(1);
