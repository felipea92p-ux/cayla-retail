#!/usr/bin/env node
/**
 * Prueba de `20261223222000_cuadrar_no_da_por_guardado_otro_envio.sql`: «Cuadrar depósitos» ya no da por guardado un envío anterior
 * cuando lo que se manda ahora es distinto.
 *
 * QUÉ CUBRE
 *   · CUADRAR: el mismo envío con otro neto, otros días, otra máquina o con un día que venció después no devuelve el depósito anterior
 *     como si fuera el nuevo, ni uno ya deshecho. El doble clic (mismo contenido, días en cualquier orden) sigue devolviendo el mismo.
 *   · CAMBIAR LO ESTIMADO POR LO REAL: tras un envío sin respuesta, corregir el monto, la fecha o la nota ya no devuelve lo anterior.
 *     Otra hoja u otra persona con la pantalla vieja tampoco: solo si manda justo lo que quedó guardado. Ni un depósito ya anulado.
 *
 * CONTROL (`--sin-arreglo`): la misma prueba sin aplicar la migración. Los casos de arriba TIENEN que caer: es la prueba de que
 * fallaban antes. Solo sirve contra una base que todavía no tiene la migración.
 *
 * CÓMO. Cada escena corre dentro de UNA transacción con ROLLBACK: nada queda escrito. Cada intento que se espera rechazado corre en su
 * propio bloque que se deshace (`pg_temp.intenta`), así uno que sí guarda no ensucia el siguiente.
 *
 * USO
 *   node scripts/pruebas/cuadrar_mismo_envio.mjs                                   → contra el local compartido
 *   node scripts/pruebas/cuadrar_mismo_envio.mjs --sin-arreglo                     → el control: cae
 *   pnpm pruebas:cuadrar-mismo-envio -- --contenedor supabase_db_<pila>            → contra una pila propia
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
const MIGRACION = SIN_ARREGLO ? "" : readFileSync(join(RAIZ, "supabase", "migrations", "20261223222000_cuadrar_no_da_por_guardado_otro_envio.sql"), "utf8");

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

const venta = (nombre, monto, dia) => `
update retail.variantes set precio = ${monto} where id = :'v';
select retail.registrar_venta(:'tru',
  jsonb_build_array(jsonb_build_object('variante_id', :'v', 'cantidad', 1, 'precio_unitario', ${monto}, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', ${monto})),
  null, gen_random_uuid(), p_descuento_pct => 0) as ${nombre} \\gset
update retail.ventas set created_at = (:'${dia}'::date + time '12:00') at time zone 'America/Lima' where id = :'${nombre}';
`;
const token = (n) => `'00000000-0000-4000-8000-0000000c${String(n).padStart(4, "0")}'`;
// Lee la vista de «Cuadrar depósitos» tal como la hoja la mostraría: los días y lo que debería haber llegado.
const vista = (claves, neto) => `select claves as ${claves}, neto as ${neto} from retail.fn_cuadrar_depositos_vista() where cuenta_id = :'puente' \\gset\n`;

// Dos cobros con tarjeta en Trujillo. Las fechas salen de hoy: `d1` y `d2` ya vencieron al armar la escena; `d3` vence después.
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
update retail.parametros_finanzas set inicio_finanzas = date_trunc('month', retail.fn_hoy_lima() - 400)::date;
select (retail.fn_hoy_lima() - 12)::text as d1, (retail.fn_hoy_lima() - 9)::text as d2, (retail.fn_hoy_lima() - 4)::text as d3 \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as ibk from retail.cuentas_dinero where nombre = 'Interbank' and archivada_en is null \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = :'tru' and s.tipo = 'piso_venta');
update retail.series_comprobantes set serie = case tipo when 'boleta' then 'BT94' when 'factura' then 'FT94' else serie end, siguiente_numero = 1 where ubicacion_id = :'tru' and tipo in ('boleta', 'factura');
select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'tru' and estado = 'abierta') x) as _previa \\gset
select retail.abrir_caja(:'tru', 1000.00, 'prueba automatizada') as caja \\gset
select id as v from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'v', :'tru', retail.fn_sububicacion_por_defecto(:'tru', 'venta'), 'entrada', 50, 'colchón de prueba');
select count(*) as _st from (select retail.fn_aplicar_movimiento(m.id) from retail.movimientos m where m.variante_id = :'v' and m.motivo = 'colchón de prueba' and m.created_at = now()) x \\gset
-- La base local compartida puede traer cobros de esta máquina: la escena empieza sin ninguno.
update retail.ventas set es_prueba = true where id in (select venta_id from retail.venta_pagos where cuenta_dinero_id in (select cuenta_id from retail.pos_maquinas));
${venta("q1", 100.0, "d1")}
${venta("q2", 33.33, "d2")}
-- La máquina es la que cobró esa tarjeta (no se supone cuál usa la tienda), y otra cualquiera para el caso «otra máquina».
select cuenta_dinero_id as puente from retail.venta_pagos where venta_id = :'q1' \\gset
select id as maq from retail.pos_maquinas where cuenta_id = :'puente' and archivada_en is null \\gset
select cuenta_id as otra from retail.pos_maquinas where cuenta_id <> :'puente' and archivada_en is null order by nombre limit 1 \\gset
select retail.guardar_banco_de_maquina(:'maq', :'ibk') as _banco \\gset
-- La tarifa de la tarjeta: la escena no depende de la que traiga la base.
insert into retail.pos_tarifas (maquina_id, medio, tasa_pct, igv_sobre_tasa, cargo_fijo, dias_abono, vigente_desde)
select :'maq', 'tarjeta', 2.30, true, 0, 1, retail.fn_hoy_lima() - 400
 where not exists (select 1 from retail.pos_tarifas t where t.maquina_id = :'maq' and t.medio = 'tarjeta');
${vista("claves", "neto")}
`;

// ---------- 1. «Cuadrar depósitos» ----------
const cuadrar = ({ cuenta = "puente", claves = ":'claves'", neto = ":'neto'", t = token(1) } = {}) =>
  `format($q$select retail.cuadrar_deposito_maquina(%L, %L::text[], %L::numeric, ${t})$q$, :'${cuenta}', ${claves}, ${neto})`;
const clavesAlReves = `(select array_agg(c order by c desc) from unnest(:'claves'::text[]) c)::text`;
verificar("cuadrar", correr(`${ESCENA}
select retail.cuadrar_deposito_maquina(:'puente', :'claves'::text[], :neto, ${token(1)}) as dep \\gset
select 'doble_clic|' || (pg_temp.intenta(${cuadrar()}) = 'guardó:' || :'dep');
select 'dias_en_otro_orden|' || (pg_temp.intenta(${cuadrar({ claves: clavesAlReves })}) = 'guardó:' || :'dep');
select 'otro_neto|' || pg_temp.intenta(${cuadrar({ neto: "(:neto - 1)" })});
select 'otros_dias|' || pg_temp.intenta(${cuadrar({ claves: "(:'claves'::text[])[1:1]::text" })});
select 'otra_maquina|' || pg_temp.intenta(${cuadrar({ cuenta: "otra" })});
-- El envío anterior sí llegó; vence un día más de la misma máquina, la hoja lo muestra y la web manda el mismo envío.
${venta("q3", 50.0, "d3")}
${vista("claves_nuevas", "neto_nuevo")}
select 'vence_un_dia_mas|' || pg_temp.intenta(${cuadrar({ claves: ":'claves_nuevas'", neto: ":'neto_nuevo'" })});
select 'el_dia_nuevo_sigue_pendiente|' || count(*) from retail.fn_cuadrar_depositos_vista() where cuenta_id = :'puente';
-- Con la hoja vuelta a abrir (otro envío) el día nuevo sí se cuadra.
select 'hoja_nueva|' || (retail.cuadrar_deposito_maquina(:'puente', :'claves_nuevas'::text[], :neto_nuevo, ${token(2)}) <> :'dep');
select retail.anular_movimiento_dinero(:'dep', 'Se registró dos veces') as _a \\gset
select 'deshecho|' || pg_temp.intenta(${cuadrar()});
`), {
  doble_clic: "true",
  dias_en_otro_orden: "true",
  otro_neto: "token_reusado",
  otros_dias: "token_reusado",
  otra_maquina: "token_reusado",
  vence_un_dia_mas: "token_reusado",
  el_dia_nuevo_sigue_pendiente: "1",
  hoja_nueva: "true",
  deshecho: "deposito_deshecho",
});

// ---------- 2. «Cambiar por lo real» ----------
const cambiar = ({ neto = "(:neto - 0.71)", fecha = "null", nota = "'OP-77'", t = token(4) } = {}) =>
  `format($q$select retail.reemplazar_deposito_estimado(%L, %L::numeric, %L::date, %L, ${t})$q$, :'dep', ${neto}, ${fecha}, ${nota})`;
verificar("cambiar por lo real", correr(`${ESCENA}
select retail.cuadrar_deposito_maquina(:'puente', :'claves'::text[], :neto, ${token(3)}) as dep \\gset
select retail.reemplazar_deposito_estimado(:'dep', :neto - 0.71, null, 'OP-77', ${token(4)}) as real \\gset
select 'doble_clic|' || (pg_temp.intenta(${cambiar()}) = 'guardó:' || :'real');
select 'nota_con_espacios|' || (pg_temp.intenta(${cambiar({ nota: "'  OP-77 '" })}) = 'guardó:' || :'real');
-- El envío quedó sin respuesta y la persona corrige: nada de eso está guardado.
select 'otro_monto|' || pg_temp.intenta(${cambiar({ neto: "(:neto - 1.71)" })});
select 'otra_fecha|' || pg_temp.intenta(${cambiar({ fecha: ":'d3'" })});
select 'otra_nota|' || pg_temp.intenta(${cambiar({ nota: "'OP-78'" })});
-- Otra hoja u otra persona (otro envío, o ninguno) con la pantalla vieja: solo vale mandar justo lo que quedó.
select 'otra_hoja_otro_monto|' || pg_temp.intenta(${cambiar({ neto: "(:neto - 1.71)", t: token(5) })});
select 'otra_hoja_otra_nota|' || pg_temp.intenta(${cambiar({ nota: "'OP-78'", t: token(5) })});
select 'sin_envio_otro_monto|' || pg_temp.intenta(${cambiar({ neto: "(:neto - 1.71)", t: "null" })});
select 'otra_hoja_lo_mismo|' || (pg_temp.intenta(${cambiar({ t: token(5) })}) = 'guardó:' || :'real');
select 'queda_lo_primero|' || (monto = :neto - 0.71 and referencia = 'OP-77') from retail.movimientos_dinero where id = :'real';
select retail.anular_movimiento_dinero(:'real', 'Se registró mal') as _a \\gset
select 'deshecho|' || pg_temp.intenta(${cambiar()});
select 'deshecho_otra_hoja|' || pg_temp.intenta(${cambiar({ t: token(5) })});
`), {
  doble_clic: "true",
  nota_con_espacios: "true",
  otro_monto: "token_reusado",
  otra_fecha: "token_reusado",
  otra_nota: "token_reusado",
  otra_hoja_otro_monto: "ya_reemplazado",
  otra_hoja_otra_nota: "ya_reemplazado",
  sin_envio_otro_monto: "ya_reemplazado",
  otra_hoja_lo_mismo: "true",
  queda_lo_primero: "true",
  deshecho: "deposito_deshecho",
  deshecho_otra_hoja: "deposito_deshecho",
});

// ---------- 3. Pegarla dos veces no cambia nada ----------
const HUELLAS = `md5(pg_get_functiondef('retail.cuadrar_deposito_maquina(uuid,text[],numeric,uuid)'::regprocedure)
  || pg_get_functiondef('retail.reemplazar_deposito_estimado(uuid,numeric,date,text,uuid)'::regprocedure))`;
verificar("pegar dos veces", correr(`begin;
${MIGRACION}
create temp table antes as select ${HUELLAS} as h;
${MIGRACION}
select 'igual|' || (a.h = ${HUELLAS}) from antes a;
`), { igual: "true" });

console.log(`\n${fallos === 0 ? "✓" : "✗"} ${casos - fallos}/${casos} casos.`);
process.exit(fallos === 0 ? 0 : 1);
