#!/usr/bin/env node
/**
 * Prueba de `20261223210000_pagos_por_depositar_rapido.sql`: la consulta de «Depósito de la máquina», rápida y con las mismas filas.
 *
 * QUÉ CUBRE
 *   · MISMAS FILAS QUE ANTES: para Izipay y Vendemás, `fn_pos_pagos_por_depositar` devuelve exactamente lo que devolvía la versión anterior
 *     (`except all` en los dos sentidos). La «anterior» se arma en pg_temp: la definición viva sin `materialized` y con la comisión en SQL que
 *     está en producción desde 20261223194000. La escena trae de todo: QR en día gratis y cobrado, tarjeta, un depósito pago por pago, uno
 *     por día (deja el día «sin detalle»), un día mixto, uno por día anulado y uno pago por pago anulado.
 *   · LA COMISIÓN, IGUAL PAGO POR PAGO: en una rejilla de máquinas, medios, montos y días, con tarifas con cargo fijo, días gratis y sin IGV.
 *     Con esas tarifas puestas, las dos listas vuelven a compararse.
 *   · PEGAR DOS VECES no cambia nada y los permisos quedan como estaban.
 *
 * Los cambios de prenda con diferencia (otra fuente de la misma consulta) los cubre `pruebas:cambio-varios-medios`.
 *
 * CONTROL (`--mutante`): la misma prueba con la comisión nueva sin IGV. Las comparaciones TIENEN que caer: si no caen, no comparan nada.
 *
 * CÓMO. La escena corre dentro de UNA transacción con ROLLBACK: nada queda escrito. Los días son los del mes pasado, contados desde hoy.
 *
 * USO
 *   pnpm pruebas:pagos-por-depositar                                    → contra el local compartido
 *   pnpm pruebas:pagos-por-depositar -- --contenedor supabase_db_<pila>  → contra una pila propia
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const a = process.argv.indexOf("--contenedor");
const CONTENEDOR = a > 0 ? process.argv[a + 1] : "supabase_db_cayla-retail";
const MUTANTE = process.argv.includes("--mutante");
const FELIPE = "22222222-2222-4222-8222-000000000001";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const leer = (archivo) => readFileSync(join(RAIZ, "supabase", "migrations", archivo), "utf8");

// La comisión como está hoy en producción: el cuerpo en SQL de 20261223194000, copiado a pg_temp.
const ANTERIOR = leer("20261223194000_comision_de_un_pago_pide_la_tarifa_una_vez.sql");
const COMISION_ANTERIOR = ANTERIOR.match(/create or replace function retail\.fn_pos_comision_pago\([\s\S]*?\n\$\$;/)?.[0];
if (!COMISION_ANTERIOR) throw new Error("La prueba no encuentra la comisión anterior en 20261223194000: actualízala.");
const COMISION_ANTES = COMISION_ANTERIOR.replace("retail.fn_pos_comision_pago(", "pg_temp.comision_antes(");

const NUEVA = leer("20261223210000_pagos_por_depositar_rapido.sql");
const CUENTA_IGV = "round(v_base * retail.fn_tasa_igv(p_fecha), 2)";
if (!NUEVA.includes(CUENTA_IGV)) throw new Error("La prueba no encuentra la cuenta del IGV que muta: actualiza CUENTA_IGV.");
const MIGRACION = MUTANTE ? NUEVA.replace(CUENTA_IGV, "0") : NUEVA;

function correr(sql) {
  try {
    const salida = execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"], {
      input: `${sql}\nrollback;\n`,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
    return { ok: true, salida: salida.trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const venta = (nombre, metodo, monto, dia, hora) => `
update retail.variantes set precio = ${monto} where id = :'v';
select retail.registrar_venta(:'tru',
  jsonb_build_array(jsonb_build_object('variante_id', :'v', 'cantidad', 1, 'precio_unitario', ${monto}, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', '${metodo}', 'monto', ${monto})),
  null, gen_random_uuid(), p_descuento_pct => 0) as ${nombre} \\gset
update retail.ventas set created_at = (:'${dia}'::date + time '${hora}') at time zone 'America/Lima' where id = :'${nombre}';
select id as ${nombre}_pago from retail.venta_pagos where venta_id = :'${nombre}' \\gset
`;
const pagos = (...ns) => `jsonb_build_array(${ns.map((n) => `jsonb_build_object('origen', 'venta_pago', 'origen_id', :'${n}_pago')`).join(", ")})`;
const clave = (dia, medio) => `array['cobros:' || :'${dia}' || ':' || :'tru' || ':${medio}']`;

const LISTA = (cuenta) => `retail.fn_pos_pagos_por_depositar(:'${cuenta}', :'desde', :'hasta')`;
const ANTES = (cuenta) => `pg_temp.pagos_antes(:'${cuenta}', :'desde', :'hasta')`;
const distintas = (cuenta) => `(select count(*) from (select * from ${ANTES(cuenta)} except all select * from ${LISTA(cuenta)}) x)
  + (select count(*) from (select * from ${LISTA(cuenta)} except all select * from ${ANTES(cuenta)}) y)`;
const mias = (...ns) => `origen_id in (${ns.map((n) => `:'${n}_pago'`).join(", ")})`;
const IZI = ["q1", "q2", "q3", "q4", "q6", "p1", "p2"];
const VEN = ["t1", "t2"];

const ESCENA = `
begin;
set local request.jwt.claim.sub = '${FELIPE}';
${MIGRACION}
${MIGRACION}
reset lock_timeout;
${COMISION_ANTES}
-- La consulta como era: la de hoy, sin materialized y con la comisión de antes.
do $ref$
declare v_def text;
begin
  v_def := pg_get_functiondef('retail.fn_pos_pagos_por_depositar(uuid,date,date)'::regprocedure);
  if position('sin_detalle as materialized (' in v_def) = 0 or position('retail.fn_pos_comision_pago(' in v_def) = 0 then
    raise exception 'La prueba ya no reconoce fn_pos_pagos_por_depositar: actualízala.';
  end if;
  v_def := replace(v_def, 'FUNCTION retail.fn_pos_pagos_por_depositar(', 'FUNCTION pg_temp.pagos_antes(');
  v_def := replace(v_def, 'sin_detalle as materialized (', 'sin_detalle as (');
  execute replace(v_def, 'retail.fn_pos_comision_pago(', 'pg_temp.comision_antes(');
end $ref$;

update retail.parametros_finanzas set inicio_finanzas = '2019-01-01';
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as ibk from retail.cuentas_dinero where nombre = 'Interbank' and archivada_en is null \\gset
select id as izi from retail.cuentas_dinero where nombre = 'Por depositar Izipay' and archivada_en is null \\gset
select id as ven from retail.cuentas_dinero where nombre = 'Por depositar Vendemás' and archivada_en is null \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = :'tru' and s.tipo = 'piso_venta');
update retail.series_comprobantes set serie = case tipo when 'boleta' then 'BT95' when 'factura' then 'FT95' else serie end, siguiente_numero = 1 where ubicacion_id = :'tru' and tipo in ('boleta', 'factura');
select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'tru' and estado = 'abierta') x) as _previa \\gset
select retail.abrir_caja(:'tru', 1000.00, 'prueba automatizada') as caja \\gset
select id as v from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'v', :'tru', retail.fn_sububicacion_por_defecto(:'tru', 'venta'), 'entrada', 50, 'colchón de prueba');
select count(*) as _st from (select retail.fn_aplicar_movimiento(m.id) from retail.movimientos m where m.variante_id = :'v' and m.motivo = 'colchón de prueba' and m.created_at = now()) x \\gset
-- La base local puede traer cobros de estas máquinas: la escena empieza sin ninguno.
update retail.ventas set es_prueba = true where id in (select venta_id from retail.venta_pagos where cuenta_dinero_id in (select cuenta_id from retail.pos_maquinas));

select (date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date as desde, retail.fn_hoy_lima() as hasta \\gset
select :'desde'::date + 4 as d5, :'desde'::date + 6 as d7, :'desde'::date + 8 as d9, :'desde'::date + 11 as d12 \\gset
${venta("q1", "qr", 45.9, "d5", "10:15")}
${venta("q2", "qr", 89.9, "d5", "11:40")}
${venta("q3", "qr", 139.8, "d5", "18:55")}
${venta("t1", "tarjeta", 250, "d5", "16:00")}
${venta("q4", "qr", 61.5, "d7", "09:30")}
${venta("q6", "qr", 33.33, "d9", "13:05")}
${venta("p1", "qr", 100, "d12", "12:00")}
${venta("p2", "qr", 77.77, "d12", "12:30")}
${venta("t2", "tarjeta", 120.45, "d12", "17:20")}

-- Izipay, d5: dos pago por pago y el resto por día (el día queda «sin detalle»).
select retail.registrar_abono_pos_pagos(:'izi', :'ibk', :'d5'::date + 1, 135.80, ${pagos("q1", "q2")}, 'dos de tres', null);
select retail.registrar_abono_pos(:'izi', :'ibk', :'d5'::date + 2, 139.80, ${clave("d5", "qr")}, 'el resto, por día', null);
-- d7: por día y anulado (vuelve a estar libre).
select retail.registrar_abono_pos(:'izi', :'ibk', :'d7'::date + 1, 61.50, ${clave("d7", "qr")}, 'se anula', null) ->> 'movimiento_id' as anulado_dia \\gset
select retail.anular_movimiento_dinero(:'anulado_dia', 'prueba');
-- d9: por día, sin decir qué pagos.
select retail.registrar_abono_pos(:'izi', :'ibk', :'d9'::date + 1, 33.33, ${clave("d9", "qr")}, 'por día', null);
-- d12: uno de los dos, pago por pago.
select retail.registrar_abono_pos_pagos(:'izi', :'ibk', :'d12'::date + 1, 97.19, ${pagos("p1")}, 'uno de dos', null);
-- Vendemás, d5: pago por pago y anulado.
select retail.registrar_abono_pos_pagos(:'ven', :'ibk', :'d5'::date + 1, 240, ${pagos("t1")}, 'se anula', null) ->> 'movimiento_id' as anulado_pago \\gset
select retail.anular_movimiento_dinero(:'anulado_pago', 'prueba');

select 'izi_distintas|' || (${distintas("izi")});
select 'ven_distintas|' || (${distintas("ven")});
select 'izi_mias|' || count(*) from ${LISTA("izi")} where ${mias(...IZI)};
select 'izi_depositadas|' || count(*) from ${LISTA("izi")} where depositado and ${mias(...IZI)};
select 'izi_sin_detalle|' || count(*) from ${LISTA("izi")} where dia_sin_detalle and ${mias(...IZI)};
select 'izi_gratis_y_cobrado|' || (bool_or(neto_esperado = monto) and bool_or(neto_esperado < monto)) from ${LISTA("izi")} where ${mias(...IZI)};
select 'ven_mias|' || count(*) || ',' || count(*) filter (where depositado) || ',' || count(*) filter (where neto_esperado < monto) from ${LISTA("ven")} where ${mias(...VEN)};

-- Tarifas con cargo fijo, sin IGV y con otros días gratis, para que la rejilla (y las listas otra vez) pasen por cada rama.
insert into retail.pos_tarifas (maquina_id, medio, tasa_pct, igv_sobre_tasa, cargo_fijo, dias_abono, vigente_desde, gratis_hasta_dia)
  select id, 'tarjeta', 3.45, true, 0.30, 1, :'hasta'::date - 30, 0 from retail.pos_maquinas where nombre = 'Vendemás' and archivada_en is null;
insert into retail.pos_tarifas (maquina_id, medio, tasa_pct, igv_sobre_tasa, cargo_fijo, dias_abono, vigente_desde, gratis_hasta_dia)
  select id, 'qr', 1.99, false, 0, 1, :'hasta'::date - 20, 7 from retail.pos_maquinas where nombre = 'Izipay' and archivada_en is null;
create temp table rejilla on commit drop as
  select retail.fn_pos_comision_pago(m.id, medio, monto, :'hasta'::date - n) as ahora, pg_temp.comision_antes(m.id, medio, monto, :'hasta'::date - n) as antes
    from retail.pos_maquinas m
   cross join unnest(array['qr', 'tarjeta', 'yape']) as medio
   cross join unnest(array[0.01, 0.50, 1, 9.90, 33.33, 45.90, 100, 250.55, 1234.57, 99999.99]::numeric[]) as monto
   cross join (select generate_series(0, 39) as n union all select unnest(array[120, 400, 800])) dias;
select 'rejilla_distinta|' || count(*) from rejilla where ahora is distinct from antes;
select 'rejilla_variada|' || (bool_or(ahora is null) and bool_or(ahora = 0) and bool_or(ahora > 0)) from rejilla;
select 'con_tarifas_nuevas|' || ((${distintas("izi")}) + (${distintas("ven")}));

select 'comision_solo_por_dentro|' || has_function_privilege('authenticated', 'retail.fn_pos_comision_pago(uuid,text,numeric,date)', 'execute');
select 'lista_para_el_lider|' || has_function_privilege('authenticated', 'retail.fn_pos_pagos_por_depositar(uuid,date,date)', 'execute');
select 'lista_no_anonima|' || has_function_privilege('anon', 'retail.fn_pos_pagos_por_depositar(uuid,date,date)', 'execute');
`;

const ESPERADO = {
  izi_distintas: "0",
  ven_distintas: "0",
  izi_mias: "7",
  izi_depositadas: "3",
  izi_sin_detalle: "4",
  izi_gratis_y_cobrado: "true",
  ven_mias: "2,0,2",
  rejilla_distinta: "0",
  rejilla_variada: "true",
  con_tarifas_nuevas: "0",
  comision_solo_por_dentro: "false",
  lista_para_el_lider: "true",
  lista_no_anonima: "false",
};

const r = correr(ESCENA);
const lineas = r.ok ? Object.fromEntries(r.salida.split("\n").filter((l) => l.includes("|")).map((l) => [l.slice(0, l.indexOf("|")), l.slice(l.indexOf("|") + 1)])) : {};
let fallos = 0;
for (const [caso, valor] of Object.entries(ESPERADO)) {
  const ok = r.ok && lineas[caso] === valor;
  console.log(`${ok ? "✓" : "✗"} ${caso}`);
  if (!ok) {
    fallos++;
    if (r.ok) console.log(`    esperado ${valor}, salió ${lineas[caso]}`);
  }
}
const quedoBien = r.ok && (r.salida.match(/QUEDÓ BIEN/g) ?? []).length === 2;
console.log(`${quedoBien ? "✓" : "✗"} pegar_dos_veces`);
if (!quedoBien) fallos++;
if (!r.ok) console.log(r.mensaje.slice(0, 3000));

console.log(`\n${Object.keys(ESPERADO).length + 1 - fallos} de ${Object.keys(ESPERADO).length + 1} casos.`);
if (MUTANTE) {
  // Sin IGV en la comisión nueva, las comparaciones tienen que dar distinto: si dan «0», la prueba no compara nada.
  const cayeron = r.ok && ["izi_distintas", "ven_distintas", "rejilla_distinta", "con_tarifas_nuevas"].every((c) => lineas[c] !== "0");
  console.log(cayeron ? "CONTROL: las comparaciones cayeron con la comisión mutada, como debe ser." : "CONTROL: las comparaciones NO cayeron con la comisión mutada.");
  process.exit(cayeron ? 0 : 1);
}
process.exit(fallos > 0 ? 1 : 0);
