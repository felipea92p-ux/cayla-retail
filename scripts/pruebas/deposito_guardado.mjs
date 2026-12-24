#!/usr/bin/env node
/**
 * Prueba de `20261223213000_guardar_no_toma_otro_envio_por_el_mismo.sql`: los dos fallos al guardar en la hoja «Depósito de la máquina».
 *
 * QUÉ CUBRE
 *   · LO QUE SE VIO: por días, si entra un cobro de un día marcado entre abrir la hoja y guardar, la base NO guarda (antes subía la
 *     comisión sin que nadie la viera). Sin la cabecera `x-cobrado-visto` («Cuadrar depósitos», la web de antes) sigue como hoy.
 *   · EL MISMO ENVÍO CON OTRO CONTENIDO: otro monto, otra máquina, otros días o pagos, otra clase de movimiento o un depósito deshecho
 *     no devuelven el depósito anterior como si fuera el nuevo. El doble clic (mismo contenido) sigue devolviendo el mismo.
 *   · LAS OTRAS RAMAS DE LA HOJA que usan el mismo envío: Pagar a SUNAT (las líneas), la planilla (parte y mes) y un retiro (quién se
 *     la lleva, aliada).
 *
 * CONTROL (`--sin-arreglo`): la misma prueba sin aplicar la migración. Los casos de arriba TIENEN que caer: es la prueba de que
 * fallaban antes. Solo sirve contra una base que todavía no tiene la migración.
 *
 * CÓMO. Cada escena corre dentro de UNA transacción con ROLLBACK: nada queda escrito. Cada intento que se espera rechazado corre en su
 * propio bloque que se deshace (`pg_temp.intenta`), así uno que sí guarda no ensucia el siguiente.
 *
 * USO
 *   node scripts/pruebas/deposito_guardado.mjs                                    → contra el local compartido
 *   node scripts/pruebas/deposito_guardado.mjs --sin-arreglo                      → el control: cae
 *   pnpm pruebas:deposito-guardado -- --contenedor supabase_db_<pila>  → contra una pila propia
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const a = process.argv.indexOf("--contenedor");
const CONTENEDOR = a > 0 ? process.argv[a + 1] : "supabase_db_cayla-retail";
const SIN_ARREGLO = process.argv.includes("--sin-arreglo");
const FELIPE = "22222222-2222-4222-8222-000000000001";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRACION = SIN_ARREGLO ? "" : readFileSync(join(RAIZ, "supabase", "migrations", "20261223213000_guardar_no_toma_otro_envio_por_el_mismo.sql"), "utf8");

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
let fallos = 0;
let casos = 0;
function verificar(titulo, r, esperados) {
  const lineas = r.ok ? Object.fromEntries(r.salida.split("\n").filter((l) => l.includes("|")).map((l) => [l.slice(0, l.indexOf("|")), l.slice(l.indexOf("|") + 1)])) : {};
  for (const [caso, valor] of Object.entries(esperados)) {
    casos++;
    const ok = r.ok && lineas[caso] === valor;
    console.log(`${ok ? "✓" : "✗"} ${titulo}: ${caso}`);
    if (!ok) {
      fallos++;
      console.log(r.ok ? `    esperado ${valor}, salió ${lineas[caso]}` : `    ${r.mensaje.slice(0, 1200)}`);
    }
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
const pago = (n) => `jsonb_build_object('origen', 'venta_pago', 'origen_id', :'${n}_pago')`;
const pagos = (...ns) => `jsonb_build_array(${ns.map(pago).join(", ")})`;
const token = (n) => `'00000000-0000-4000-8000-0000000d${String(n).padStart(4, "0")}'`;
const cabeceras = (obj) => `select set_config('request.headers', ${obj}, true) as _h \\gset\n`;
const visto = (monto) => cabeceras(`'{"x-cobrado-visto":"${monto}"}'`);
const SIN_CABECERAS = cabeceras(`''`);

// Trujillo cobra el QR y la tarjeta con Izipay. Las fechas salen de hoy: `d1` es el día de los cobros, `d2` uno posterior (también el
// del depósito pago por pago) y `m1`/`m2` los dos meses anteriores (SUNAT y la planilla).
const ESCENA = `
begin;
set local request.jwt.claim.sub = '${FELIPE}';
${MIGRACION}
reset lock_timeout;
-- Intenta una llamada y la deshace: devuelve 'guardó:<resultado>' o el hint (o el código) con que se rechazó.
create function pg_temp.intenta(p_sql text) returns text language plpgsql as $f$
declare v_r text; v_hint text; v_msg text;
begin
  begin
    execute p_sql into v_r;
    raise exception using errcode = 'XX999', message = coalesce(v_r, '');
  exception
    when sqlstate 'XX999' then
      get stacked diagnostics v_msg = message_text;
      return 'guardó:' || v_msg;
    when others then
      get stacked diagnostics v_hint = pg_exception_hint;
      return coalesce(nullif(v_hint, ''), sqlstate);
  end;
end $f$;
update retail.parametros_finanzas set inicio_finanzas = '2019-01-01';
select (retail.fn_hoy_lima() - 12)::text as d1, (retail.fn_hoy_lima() - 6)::text as d2, retail.fn_hoy_lima()::text as hoy,
  (date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date::text as m1,
  (date_trunc('month', retail.fn_hoy_lima()) - interval '2 month')::date::text as m2 \\gset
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
update retail.ventas set es_prueba = true where id in (select venta_id from retail.venta_pagos where cuenta_dinero_id in (select cuenta_id from retail.pos_maquinas));
${venta("q1", "qr", 45.90, "d1", "10:15")}
${venta("q2", "qr", 89.90, "d1", "11:40")}
select 'cobros:' || :'d1' || ':' || :'tru' || ':qr' as clave \\gset
`;

const porDias = ({ cuenta = "izi", neto = "135.00", claves = "clave", t }) =>
  `format($q$select retail.registrar_abono_pos(%L, %L, %L, ${neto}, array[%L], 'por día', ${t}) ->> 'movimiento_id'$q$, :'${cuenta}', :'ibk', :'d1', :'${claves}')`;

// ---------- 1. Lo que la persona vio ----------
verificar("lo cobrado cambió", correr(`${ESCENA}
${visto("135.80")}
-- Entra un cobro del mismo día entre abrir la hoja y guardar.
${venta("q3", "qr", 139.80, "d1", "18:55")}
select 'entra_un_cobro|' || pg_temp.intenta(${porDias({ t: token(1) })});
select 'no_guardo|' || count(*) from retail.movimientos_dinero where token_cliente = ${token(1)};
-- Vuelve a leer y ahora sí guarda, con lo mismo que devuelve hoy.
${visto("275.60")}
select retail.registrar_abono_pos(:'izi', :'ibk', :'d1', 270.00, array[:'clave'], 'por día', ${token(1)}) as r \\gset
select 'guarda_lo_visto|' || ((:'r'::jsonb) - 'movimiento_id')::text;
-- El doble clic: ya no queda nada pendiente de ese día, y aun así devuelve el mismo depósito.
select 'doble_clic|' || (retail.registrar_abono_pos(:'izi', :'ibk', :'d1', 270.00, array[:'clave'], 'por día', ${token(1)}) ->> 'movimiento_id' = (:'r'::jsonb) ->> 'movimiento_id');
-- Sin la cabecera («Cuadrar depósitos», la web de antes) sigue como hoy.
${SIN_CABECERAS}
${venta("p1", "qr", 100.00, "d2", "12:00")}
select 'sin_cabecera|' || (retail.registrar_abono_pos(:'izi', :'ibk', :'d2', 97.00, array['cobros:' || :'d2' || ':' || :'tru' || ':qr'], null, null) ->> 'comision');
`), {
  entra_un_cobro: "cobrado_cambio",
  no_guardo: "0",
  guarda_lo_visto: '{"dias": 1, "neto": 270.00, "bruto": 275.60, "comision": 5.60}',
  doble_clic: "true",
  sin_cabecera: "3.00",
});

// ---------- 2. El mismo envío, otro contenido: por días ----------
verificar("mismo envío, por días", correr(`${ESCENA}
${venta("t1", "tarjeta", 250.00, "d1", "16:00")}
select 'cobros:' || :'d1' || ':' || :'tru' || ':tarjeta' as clave_t \\gset
select retail.registrar_abono_pos(:'izi', :'ibk', :'d1', 135.00, array[:'clave'], 'por día', ${token(2)}) ->> 'movimiento_id' as dep \\gset
select 'mismo_contenido|' || (pg_temp.intenta(${porDias({ t: token(2) })}) = 'guardó:' || :'dep');
select 'otro_monto|' || pg_temp.intenta(${porDias({ neto: "134.00", t: token(2) })});
select 'otra_maquina|' || pg_temp.intenta(${porDias({ cuenta: "ven", t: token(2) })});
select 'otros_dias|' || pg_temp.intenta(${porDias({ claves: "clave_t", t: token(2) })});
-- Un envío gastado en un depósito por días no es un depósito pago por pago.
select 'otra_clase_pagos|' || pg_temp.intenta(format($q$select retail.registrar_abono_pos_pagos(%L, %L, %L, 135.00, %L::jsonb, 'por día', ${token(2)}) ->> 'movimiento_id'$q$, :'izi', :'ibk', :'d1', ${pagos("q1", "q2")}::text));
-- Uno gastado en un retiro (la persona cambió «Qué pasó» tras un envío sin respuesta) no es un depósito.
select c.persona_id as quien from retail.colaboradores c order by c.persona_id limit 1 \\gset
${cabeceras(`json_build_object('x-se-la-lleva', :'quien')::text`)}
select retail.registrar_movimiento_dinero('retiro', 135.00, :'ibk', null, :'d1', 'Para la casa', 0, null, null, ${token(3)}) as retiro \\gset
${SIN_CABECERAS}
select 'otra_clase_retiro|' || pg_temp.intenta(${porDias({ claves: "clave_t", t: token(3) })});
-- Un depósito deshecho no se devuelve como recién hecho.
select retail.anular_movimiento_dinero(:'dep', 'Se registró dos veces');
select 'deshecho|' || pg_temp.intenta(${porDias({ t: token(2) })});
`), {
  mismo_contenido: "true",
  otro_monto: "token_reusado",
  otra_maquina: "token_reusado",
  otros_dias: "token_reusado",
  otra_clase_pagos: "token_reusado",
  otra_clase_retiro: "token_reusado",
  deshecho: "deposito_deshecho",
});

// ---------- 3. El mismo envío, otro contenido: pago por pago ----------
const porPagos = (lista, { neto = "135.80", t = token(4) } = {}) =>
  `format($q$select retail.registrar_abono_pos_pagos(%L, %L, %L, ${neto}, %L::jsonb, 'dos', ${t}) ->> 'movimiento_id'$q$, :'izi', :'ibk', :'d2', ${pagos(...lista)}::text)`;
verificar("mismo envío, pago por pago", correr(`${ESCENA}
${venta("q3", "qr", 139.80, "d1", "18:55")}
select retail.registrar_abono_pos_pagos(:'izi', :'ibk', :'d2', 135.80, ${pagos("q1", "q2")}, 'dos', ${token(4)}) as r \\gset
select 'guarda|' || ((:'r'::jsonb) - 'movimiento_id')::text;
select (:'r'::jsonb) ->> 'movimiento_id' as dep \\gset
select 'mismo_contenido_en_otro_orden|' || (pg_temp.intenta(${porPagos(["q2", "q1"])}) = 'guardó:' || :'dep');
select 'otros_pagos|' || pg_temp.intenta(${porPagos(["q1", "q3"])});
select 'otro_monto|' || pg_temp.intenta(${porPagos(["q1", "q2"], { neto: "130.00" })});
select 'como_dias|' || pg_temp.intenta(${porDias({ neto: "135.80", t: token(4) })});
select retail.anular_movimiento_dinero(:'dep', 'Se registró dos veces');
select 'deshecho|' || pg_temp.intenta(${porPagos(["q1", "q2"])});
`), {
  guarda: '{"dias": 1, "neto": 135.80, "bruto": 135.80, "pagos": 2, "comision": 0.00}',
  mismo_contenido_en_otro_orden: "true",
  otros_pagos: "token_reusado",
  otro_monto: "token_reusado",
  como_dias: "token_reusado",
  deshecho: "deposito_deshecho",
});

// ---------- 4. Las otras ramas de la hoja ----------
const lineas = (mes, ...partes) => `jsonb_build_array(${partes.map(([c, m]) => `jsonb_build_object('mes', :'${mes}', 'concepto', '${c}', 'monto', ${m})`).join(", ")})`;
const sunat = (jsonb) => `format($q$select retail.registrar_pago_sunat(%L, %L, %L::jsonb, 'El mes', ${token(5)})$q$, :'ibk', :'hoy', ${jsonb}::text)`;
const planilla = (concepto, mes, { t = token(6) } = {}) =>
  `format($q$select retail.registrar_pago_de_planilla(%L, %L, 500, '${concepto}', %L, 'La nota', ${t})$q$, :'ibk', :'hoy', :'${mes}')`;
const retiro = (t = token(8)) => `format($q$select retail.registrar_movimiento_dinero('retiro', 100, %L, null, %L, 'Para la casa', 0, null, null, ${t})$q$, :'ibk', :'hoy')`;
verificar("las otras ramas", correr(`${ESCENA}
-- Pagar a SUNAT: el total y la nota iguales, otro reparto u otro mes.
select retail.registrar_pago_sunat(:'ibk', :'hoy', ${lineas("m1", ["igv", 300], ["renta", 100])}, 'El mes', ${token(5)}) as s \\gset
select 'sunat_mismo|' || (pg_temp.intenta(${sunat(lineas("m1", ["renta", 100], ["igv", 300]))}) = 'guardó:' || :'s');
select 'sunat_otro_reparto|' || pg_temp.intenta(${sunat(lineas("m1", ["igv", 100], ["renta", 300]))});
select 'sunat_otro_mes|' || pg_temp.intenta(${sunat(lineas("m2", ["igv", 300], ["renta", 100]))});
-- La planilla: otra parte u otro mes.
select retail.registrar_pago_de_planilla(:'ibk', :'hoy', 500, 'aportes', :'m1', 'La nota', ${token(6)}) as pl \\gset
select 'planilla_mismo|' || (pg_temp.intenta(${planilla("aportes", "m1")}) = 'guardó:' || :'pl');
select 'planilla_otra_parte|' || pg_temp.intenta(${planilla("cts", "m1")});
select 'planilla_otro_mes|' || pg_temp.intenta(${planilla("aportes", "m2")});
-- Sueldos (van por el movimiento de siempre) y después otra parte, con la misma nota.
select retail.registrar_movimiento_dinero('pago_planilla', 500, :'ibk', null, :'hoy', 'La nota', 0, null, null, ${token(7)}) as sueldos \\gset
select 'sueldos_a_otra_parte|' || pg_temp.intenta(${planilla("aportes", "m1", { t: token(7) })});
-- Un retiro: quién se la lleva y la aliada viajan en la cabecera.
select c.persona_id as quien from retail.colaboradores c order by c.persona_id limit 1 \\gset
select c.persona_id as otra from retail.colaboradores c order by c.persona_id offset 1 limit 1 \\gset
${cabeceras(`json_build_object('x-se-la-lleva', :'quien')::text`)}
select retail.registrar_movimiento_dinero('retiro', 100, :'ibk', null, :'hoy', 'Para la casa', 0, null, null, ${token(8)}) as ret \\gset
select 'retiro_mismo|' || (pg_temp.intenta(${retiro()}) = 'guardó:' || :'ret');
${cabeceras(`json_build_object('x-se-la-lleva', :'otra')::text`)}
select 'retiro_otra_persona|' || pg_temp.intenta(${retiro()});
${cabeceras(`json_build_object('x-se-la-lleva', :'quien', 'x-aliada', 'otra-aliada')::text`)}
select 'retiro_otra_aliada|' || pg_temp.intenta(${retiro()});
`), {
  sunat_mismo: "true",
  sunat_otro_reparto: "token_reusado",
  sunat_otro_mes: "token_reusado",
  planilla_mismo: "true",
  planilla_otra_parte: "token_reusado",
  planilla_otro_mes: "token_reusado",
  sueldos_a_otra_parte: "token_reusado",
  retiro_mismo: "true",
  retiro_otra_persona: "token_reusado",
  retiro_otra_aliada: "token_reusado",
});

console.log(`\n${fallos === 0 ? "✓" : "✗"} ${casos - fallos}/${casos} casos.`);
process.exit(fallos === 0 ? 0 : 1);
