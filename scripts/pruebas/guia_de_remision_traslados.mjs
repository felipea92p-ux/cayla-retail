#!/usr/bin/env node
/**
 * Prueba de ADR-0745 — La guía de remisión electrónica de un traslado (`20261215200000_guia_de_remision_de_traslados.sql`,
 * `20261216214000_guia_de_remision_vale_hoy_o_manana.sql` y `20261216215000_transportistas_solo_un_lider_los_cambia.sql`).
 *
 * EL PROBLEMA. Un traslado Taller → tienda necesita su guía de remisión. La guía tiene que nacer ligada al traslado, con un número que no se
 * repite, con lo que dice copiado al emitirse, y sin que una cuenta de tienda pueda escribir lo que SUNAT respondió.
 *
 * QUÉ CUBRE
 *   1. sin dirección, ubigeo o código de establecimiento en una de las dos sedes, la reserva frena y NO gasta el número;
 *   2. sin serie de guías en la sede que envía, frena con su pista;
 *   3. reservar da serie y número, y la guía copia lo que dirá (partida, llegada, destinatario, prendas, transportista);
 *   4. pedirla otra vez devuelve la misma guía y no gasta otro número; otro traslado se lleva el número siguiente;
 *   5. lo que valida: fecha de entrega, peso, bultos, transportista registrado, traslado anulado;
 *   6. quién puede: la sede que envía y el líder sí; la sede que RECIBE no la reserva ni la lee;
 *   7. lo copiado no cambia aunque después cambie la dirección de la sede;
 *   8. la respuesta de SUNAT: se guarda, una guía aceptada no retrocede, un rechazo guarda su motivo, un fallo suma un intento;
 *   9. «traslados sin guía»: aparece el que salió después de la serie, no el de antes, y se va al reservar;
 *  10. transportistas: cualquiera da de alta uno nuevo; solo un líder cambia uno guardado o lo deja por defecto; hay uno solo por defecto y se
 *      ofrece primero;
 *  11. nadie toca las tablas por la API, y la respuesta de SUNAT solo la escribe el servidor;
 *  12. la entrega es hoy o mañana; al corregir una guía pendiente o rechazada se fecha de hoy; y lo imposible se dice en frases de tienda.
 *
 * CÓMO. Cada escenario en su transacción con ROLLBACK (la base local la comparten varias sesiones) y la sesión simulada con
 * `request.jwt.claim.sub`, como las demás pruebas de traslados.
 *
 * USO
 *   pnpm pruebas:guia-de-remision-traslados
 *   pnpm pruebas:guia-de-remision-traslados -- --con-migracion supabase/migrations/20261216214000_guia_de_remision_vale_hoy_o_manana.sql
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const ARG_MIGRACION = process.argv.indexOf("--con-migracion");
const MIGRACION_EN_LA_TRANSACCION = ARG_MIGRACION > 0 ? readFileSync(process.argv[ARG_MIGRACION + 1], "utf8") : "";
const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora de Tienda Trujillo
const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

function correr(sql) {
  try {
    const salida = execFileSync("docker", ARGS, { input: `${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
    return { ok: true, salida: salida.trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const cambiaA = (id) => `set local request.jwt.claim.sub = '${id}';\n`;

/** `intento` devuelve la pista del error (`hint`) o, sin pista, su código; `SIN_ERROR` si pasó. `mensaje`, el texto del error. */
const INTENTO = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_hint text; v_estado text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint, v_estado = returned_sqlstate;
  if v_estado = '42501' and coalesce(v_hint, '') like 'Grant the required privileges%' then
    return v_estado;
  end if;
  return coalesce(nullif(v_hint, ''), v_estado);
end;
$f$;
create function pg_temp.mensaje(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  return sqlerrm;
end;
$f$;
create function pg_temp.cargar(p_var uuid, p_ubic uuid, p_cant int) returns void language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
    values (p_var, p_ubic, retail.fn_sububicacion_por_defecto(p_ubic, 'entrada'), 'entrada', p_cant, 'carga_inicial') returning id into v_mov;
  perform retail.fn_aplicar_movimiento(v_mov);
end $f$;
create function pg_temp.reservar(p_tras uuid, p_fecha date default retail.fn_hoy_lima(), p_peso numeric default 4.5, p_bultos integer default 1,
                                  p_ruc text default '20512528458') returns uuid language sql as $f$
  select retail.reservar_guia_traslado(p_tras, p_ruc, p_fecha, p_peso, p_bultos, 'Caja 1')
$f$;
create function pg_temp.enviar(p_origen uuid, p_destino uuid, p_var uuid, p_cant int) returns uuid language sql as $f$
  select retail.iniciar_traslado(p_origen, p_destino, jsonb_build_array(jsonb_build_object('variante_id', p_var, 'cantidad', p_cant)), now() + interval '1 day')
$f$;
`;

/** El Taller, la tienda de Micaela (Trujillo) y otra tienda; una prenda con 20 en el Taller; un traslado Taller → Trujillo con 3. */
const ESCENA = `
begin;
${MIGRACION_EN_LA_TRANSACCION}
${INTENTO}
-- La base local la comparten varias sesiones y puede traer guías, series, transportistas y datos de sede de otras pruebas (o de producción
-- copiada): se vacían AQUÍ, dentro de la transacción (ROLLBACK), para que cada caso parta de cero y cuente números desde el 1.
delete from retail.guias_remision;
delete from retail.series_guias;
delete from retail.transportistas;
delete from retail.ubicacion_datos_fiscales;
${cambiaA(FELIPE)}
select set_config('request.headers', '{}', true) as _h \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
select c.ubicacion_asignada_id as tienda from public.personas p join retail.colaboradores c on c.persona_id = p.id where p.auth_user_id = '${MICAELA}' \\gset
select id as tienda2 from retail.ubicaciones where tipo = 'tienda' and id <> :'tienda' order by created_at limit 1 \\gset
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Guia de remision A', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_a \\gset
insert into retail.variantes (producto_id, sku, precio, costo, color_codigo, talla_id, activo)
  values (:'prod_a', 'ZZ-GRE-A', 100, 0, (select codigo from retail.colores order by codigo limit 1), (select id from retail.tallas order by id limit 1), true)
  returning id as a1 \\gset
select pg_temp.cargar(:'a1', :'taller', 20) as _c \\gset
select pg_temp.enviar(:'taller', :'tienda', :'a1', 3) as tras \\gset
`;

/** Lo que la reserva necesita: la empresa, los datos de las tres sedes, la serie del Taller y de Trujillo, y Marvisur por defecto. */
const DATOS = `
insert into retail.configuracion_empresa (ruc, razon_social) values ('20123456789', 'CAYLA SAC')
  on conflict (id) do update set ruc = excluded.ruc, razon_social = excluded.razon_social;
select retail.registrar_datos_de_sede_para_guia(:'taller', '0001', 'Av. Lurigancho 626, Lima', '150132') as _d1 \\gset
select retail.registrar_datos_de_sede_para_guia(:'tienda', '0002', 'Jr. Pizarro 100, Trujillo', '130101') as _d2 \\gset
select retail.registrar_datos_de_sede_para_guia(:'tienda2', '0003', 'Av. Larco 200, Lima', '150122') as _d3 \\gset
select retail.registrar_serie_guia(:'taller', 'T001') as _s1 \\gset
select retail.registrar_serie_guia(:'tienda', 't002') as _s2 \\gset
select retail.registrar_transportista('20512528458', 'MARVISUR S.A.C.', null, null, null, true) as _t \\gset
`;

/** La llamada a `reservar_guia_traslado` por su ayuda (peso 4.5 kg, un bulto, Marvisur, hoy): solo se escriben los argumentos que cambian. */
const RESERVAR = (tras = ":'tras'", ...resto) => `pg_temp.reservar(${[tras, ...resto].join(", ")})`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 1800)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n") : []);

// 1 y 2. Sin datos de la sede, o sin serie: frena, con su pista, y no gasta el número.
{
  const r = correr(`${ESCENA}
select retail.registrar_serie_guia(:'taller', 'T001') as _s1 \\gset
insert into retail.configuracion_empresa (ruc, razon_social) values ('20123456789', 'CAYLA SAC')
  on conflict (id) do update set ruc = excluded.ruc, razon_social = excluded.razon_social;
select retail.registrar_transportista('20512528458', 'MARVISUR S.A.C.', null, null, null, true) as _t \\gset
select pg_temp.intento(format('select ${RESERVAR("%L")}', :'tras'));
select siguiente_numero from retail.series_guias where ubicacion_id = :'taller';`);
  const [pista, numero] = lineas(r);
  esperar("sin dirección, ubigeo ni código de establecimiento la reserva frena con su pista", r.ok && pista === "sede_sin_datos_de_guia", r);
  esperar("y no gasta el número", r.ok && numero === "1", r);

  const r2 = correr(`${ESCENA}
insert into retail.configuracion_empresa (ruc, razon_social) values ('20123456789', 'CAYLA SAC')
  on conflict (id) do update set ruc = excluded.ruc, razon_social = excluded.razon_social;
select retail.registrar_datos_de_sede_para_guia(:'taller', '0001', 'Av. Lurigancho 626, Lima', '150132') as _d1 \\gset
select retail.registrar_datos_de_sede_para_guia(:'tienda', '0002', 'Jr. Pizarro 100, Trujillo', '130101') as _d2 \\gset
select retail.registrar_transportista('20512528458', 'MARVISUR S.A.C.', null, null, null, true) as _t \\gset
select pg_temp.intento(format('select ${RESERVAR("%L")}', :'tras'));`);
  const [sinSerie] = lineas(r2);
  esperar("sin serie de guías en la sede que envía frena con su pista", r2.ok && sinSerie === "sede_sin_serie_de_guia", r2);
}

// 3 y 4. La reserva feliz copia lo que dirá; pedirla otra vez no gasta número; otro traslado se lleva el siguiente.
{
  const r = correr(`${ESCENA}
${DATOS}
select ${RESERVAR()} as g1 \\gset
select ${RESERVAR()} as g1_otra_vez \\gset
select :'g1' = :'g1_otra_vez';
select serie || '-' || numero, estado, motivo_traslado, modalidad_transporte, peso_bruto_total, numero_bultos from retail.guias_remision where id = :'g1';
select punto_partida ->> 'codigo_establecimiento', punto_partida ->> 'ubigeo', punto_llegada ->> 'codigo_establecimiento', punto_llegada ->> 'sede',
       destinatario ->> 'numero_de_documento', destinatario ->> 'direccion', transportista ->> 'denominacion'
  from retail.guias_remision where id = :'g1';
select jsonb_array_length(items), items -> 0 ->> 'cantidad', items -> 0 ->> 'unidad_de_medida', items -> 0 ->> 'descripcion' ilike 'ZZ Guia de remision A%'
  from retail.guias_remision where id = :'g1';
select (select siguiente_numero from retail.series_guias where ubicacion_id = :'taller'), (select count(*) from retail.guias_remision);
select pg_temp.enviar(:'taller', :'tienda', :'a1', 2) as tras2 \\gset
select ${RESERVAR(":'tras2'")} as g2 \\gset
select serie || '-' || numero from retail.guias_remision where id = :'g2';`);
  const [mismaGuia, cabecera, copia, prendas, contador, segunda] = lineas(r);
  esperar("pedir la guía dos veces devuelve la misma", r.ok && mismaGuia === "t", r);
  esperar("la guía nace pendiente, con motivo 04 y transporte público", r.ok && cabecera === "T001-1|pendiente|04|01|4.500|1", r);
  esperar(
    "copia partida, llegada, destinatario (la misma empresa) y transportista",
    r.ok && copia === "0001|150132|0002|Tienda Trujillo|20123456789|Jr. Pizarro 100, Trujillo|MARVISUR S.A.C.",
    r,
  );
  esperar("copia las prendas con su unidad y su descripción", r.ok && prendas === "1|3|NIU|t", r);
  esperar("el doble pedido no gastó otro número y hay una sola guía", r.ok && contador === "2|1", r);
  esperar("el traslado siguiente se lleva el número siguiente", r.ok && segunda === "T001-2", r);
}

// 4b. Corregir: una guía pendiente o rechazada se corrige con el mismo número; una enviada o aceptada no se toca.
{
  const r = correr(`${ESCENA}
${DATOS}
select ${RESERVAR()} as g1 \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima() + 1, 9.25, 3) as g1_corregida \\gset
select (:'g1' = :'g1_corregida')::text || '|' || peso_bruto_total || '|' || numero_bultos || '|' || fecha_entrega_transportista - retail.fn_hoy_lima() || '|' || serie || '-' || numero
  from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'rechazado', 'sandbox', null, null, null, null, null, 'Ubigeo inválido') as _r \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima(), 6, 2) as g1_otra_vez \\gset
select peso_bruto_total || '|' || numero_bultos || '|' || estado || '|' || serie || '-' || numero from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'enviado', 'sandbox') as _e \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima(), 1, 1) as g1_enviada \\gset
select peso_bruto_total || '|' || numero_bultos || '|' || estado from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'aceptado', 'sandbox') as _a \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima(), 2, 2) as g1_aceptada \\gset
select peso_bruto_total || '|' || numero_bultos || '|' || estado from retail.guias_remision where id = :'g1';
select (select siguiente_numero from retail.series_guias where ubicacion_id = :'taller'), (select count(*) from retail.guias_remision);`);
  const [pendiente, rechazada, enviada, aceptada, contador] = lineas(r);
  esperar("una guía pendiente se corrige con los datos nuevos y el mismo número", r.ok && pendiente === "true|9.250|3|1|T001-1", r);
  esperar("una guía rechazada también se corrige, con el mismo número", r.ok && rechazada === "6.000|2|rechazado|T001-1", r);
  esperar("una guía enviada a SUNAT no se toca", r.ok && enviada === "6.000|2|enviado", r);
  esperar("una guía aceptada tampoco", r.ok && aceptada === "6.000|2|aceptado", r);
  esperar("y ninguna corrección gastó otro número", r.ok && contador === "2|1", r);
}

// 5. Lo que valida.
{
  const r = correr(`${ESCENA}
${DATOS}
select pg_temp.intento(format('select ${RESERVAR("%L", "(retail.fn_hoy_lima() - 1)")}', :'tras'));
select pg_temp.intento(format('select ${RESERVAR("%L", "retail.fn_hoy_lima()", "0")}', :'tras'));
select pg_temp.intento(format('select ${RESERVAR("%L", "retail.fn_hoy_lima()", "4.5", "0")}', :'tras'));
select pg_temp.intento(format('select ${RESERVAR("%L", "retail.fn_hoy_lima()", "4.5", "1", "''20999999999''")}', :'tras'));
update retail.transferencias set estado = 'anulada', anulado_en = now(), motivo_anulacion = 'Prueba' where id = :'tras';
select pg_temp.mensaje(format('select ${RESERVAR("%L")}', :'tras'));
select (select count(*) from retail.guias_remision), (select siguiente_numero from retail.series_guias where ubicacion_id = :'taller');`);
  const [ayer, pesoCero, sinBultos, desconocido, anulado, nada] = lineas(r);
  esperar("una fecha de entrega anterior a hoy se frena", r.ok && ayer !== "SIN_ERROR", r);
  esperar("un peso en cero se frena", r.ok && pesoCero !== "SIN_ERROR", r);
  esperar("sin bultos se frena", r.ok && sinBultos !== "SIN_ERROR", r);
  esperar("un transportista que no está registrado se frena con su pista", r.ok && desconocido === "transportista_desconocido", r);
  esperar("un traslado anulado no lleva guía", r.ok && anulado === "Este traslado está anulado: no lleva guía", r);
  esperar("nada de eso creó una guía ni gastó un número", r.ok && nada === "0|1", r);
}

// 6. Quién puede: la sede que envía y el líder sí; la que recibe, no.
{
  const r = correr(`${ESCENA}
${DATOS}
-- Micaela es de Trujillo: la sede que RECIBE este traslado.
${cambiaA(MICAELA)}
select pg_temp.intento(format('select ${RESERVAR("%L")}', :'tras'));
${cambiaA(FELIPE)}
select ${RESERVAR()} as g1 \\gset
${cambiaA(MICAELA)}
select count(*) from retail.fn_guia_del_traslado(:'tras');
${cambiaA(FELIPE)}
select count(*) from retail.fn_guia_del_traslado(:'tras');
-- Y al revés: un traslado que SALE de Trujillo, lo pide Micaela (ya hay serie 't002' → T002).
select pg_temp.cargar(:'a1', :'tienda', 5) as _c2 \\gset
${cambiaA(MICAELA)}
select pg_temp.enviar(:'tienda', :'taller', :'a1', 1) as tras_t \\gset
select ${RESERVAR(":'tras_t'")} as g_t \\gset
select serie || '-' || numero from retail.guias_remision where id = :'g_t';
select count(*) from retail.fn_guia_del_traslado(:'tras_t');`);
  const [recibe, leeRecibe, leeLider, serieTrujillo, leeEnvia] = lineas(r);
  esperar("la sede que RECIBE no puede reservar la guía", r.ok && recibe === "42501", r);
  esperar("la sede que RECIBE no la lee (cuenta a ciegas)", r.ok && leeRecibe === "0", r);
  esperar("el líder la lee", r.ok && leeLider === "1", r);
  esperar("la sede que envía reserva con su propia serie (la serie se guarda en mayúsculas)", r.ok && serieTrujillo === "T002-1", r);
  esperar("y la lee", r.ok && leeEnvia === "1", r);
}

// 7. Lo copiado no se reescribe.
{
  const r = correr(`${ESCENA}
${DATOS}
select ${RESERVAR()} as g1 \\gset
select retail.registrar_datos_de_sede_para_guia(:'tienda', '0009', 'Otra dirección 999', '130102') as _d \\gset
select punto_llegada ->> 'direccion', punto_llegada ->> 'codigo_establecimiento' from retail.guias_remision where id = :'g1';
select direccion, codigo_establecimiento from retail.ubicacion_datos_fiscales where ubicacion_id = :'tienda';`);
  const [guia, sede] = lineas(r);
  esperar("la guía ya emitida conserva la dirección de entonces", r.ok && guia === "Jr. Pizarro 100, Trujillo|0002", r);
  esperar("y la sede ya tiene la nueva", r.ok && sede === "Otra dirección 999|0009", r);
}

// 8. Lo que respondió SUNAT.
{
  const r = correr(`${ESCENA}
${DATOS}
select ${RESERVAR()} as g1 \\gset
select retail.registrar_fallo_transmision_guia(:'g1', 'Lucode no respondió a tiempo') as _f \\gset
select estado || '|' || intentos_transmision || '|' || ultimo_error from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'rechazado', 'sandbox', '{"x":1}'::jsonb, null, null, null, null, 'El código de establecimiento no existe') as _r \\gset
select estado || '|' || motivo_rechazo || '|' || intentos_transmision || '|' || (ultimo_error is null) from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'aceptado', 'sandbox', '{"ok":true}'::jsonb, 'HASH', 'https://x/xml', 'https://x/cdr', 'https://x/pdf', null) as _a \\gset
select estado || '|' || (motivo_rechazo is null) || '|' || hash || '|' || xml_url || '|' || cdr_url || '|' || pdf_url || '|' || entorno_transmision || '|' || intentos_transmision from retail.guias_remision where id = :'g1';
-- Una respuesta tardía o repetida no la baja: ni de aceptada a rechazada, ni con un fallo de red.
select retail.actualizar_transmision_guia(:'g1', 'rechazado', 'sandbox', null, null, null, null, null, 'tarde') as _t1 \\gset
select retail.registrar_fallo_transmision_guia(:'g1', 'otro intento') as _t2 \\gset
select estado || '|' || (motivo_rechazo is null) || '|' || intentos_transmision || '|' || (ultimo_error is null) from retail.guias_remision where id = :'g1';
select pg_temp.intento(format('select retail.actualizar_transmision_guia(%L, ''pendiente'', ''sandbox'')', :'g1'));
select pg_temp.intento(format('select retail.actualizar_transmision_guia(%L, ''aceptado'', ''pruebas'')', :'g1'));`);
  const [fallo, rechazada, aceptada, intacta, noPendiente, entornoRaro] = lineas(r);
  esperar("un fallo de red suma un intento y deja dicho por qué, y la guía sigue pendiente", r.ok && fallo === "pendiente|1|Lucode no respondió a tiempo", r);
  esperar("un rechazo guarda su motivo y limpia el error", r.ok && rechazada === "rechazado|El código de establecimiento no existe|2|true", r);
  esperar(
    "una aceptación guarda hash y enlaces, borra el motivo y dice en qué entorno",
    r.ok && aceptada === "aceptado|true|HASH|https://x/xml|https://x/cdr|https://x/pdf|sandbox|3",
    r,
  );
  esperar("una guía aceptada no retrocede ni con otro rechazo ni con un fallo de red", r.ok && intacta === "aceptado|true|3|true", r);
  esperar("«pendiente» no es una respuesta de SUNAT", r.ok && noPendiente !== "SIN_ERROR", r);
  esperar("un entorno que no existe se rechaza", r.ok && entornoRaro !== "SIN_ERROR", r);
}

// 9. «Traslados sin guía».
{
  const r = correr(`${ESCENA}
${DATOS}
-- El traslado de la escena salió después de que el Taller tuvo serie: se espera. Uno de antes de la serie no se reclama.
select pg_temp.enviar(:'taller', :'tienda', :'a1', 1) as tras_viejo \\gset
update retail.transferencias set created_at = now() - interval '30 days' where id = :'tras_viejo';
select count(*), bool_or(transferencia_id = :'tras'), bool_or(transferencia_id = :'tras_viejo') from retail.fn_traslados_sin_guia();
select ${RESERVAR()} as g1 \\gset
select count(*) from retail.fn_traslados_sin_guia();
${cambiaA(MICAELA)}
select count(*) from retail.fn_traslados_sin_guia();`);
  const [antes, despues, destino] = lineas(r);
  esperar("el traslado nuevo sin guía aparece y el anterior a la serie no", r.ok && antes === "1|t|f", r);
  esperar("al reservar su guía se va de la lista", r.ok && despues === "0", r);
  esperar("la sede que recibe no ve la lista de la que envía", r.ok && destino === "0", r);
}

// 10. Transportistas.
{
  const r = correr(`${ESCENA}
${DATOS}
${cambiaA(MICAELA)}
select retail.registrar_transportista('20100000001', 'Olva Courier S.A.C.') as _o \\gset
select pg_temp.intento($$select retail.registrar_transportista('20100000002', 'Shalom', null, null, null, true)$$);
select pg_temp.intento($$select retail.registrar_transportista('123', 'RUC corto')$$);
select pg_temp.intento($$select retail.registrar_transportista('20100000003', '   ')$$);
${cambiaA(FELIPE)}
select retail.registrar_transportista('20100000004', 'Shalom Empresarial S.A.C.', 'MTC-77', null, null, true) as _s \\gset
select count(*) filter (where predeterminado), (array_agg(ruc order by predeterminado desc, razon_social))[1] from retail.transportistas;
select string_agg(ruc, ',' order by ordinality) from retail.fn_transportistas_para_guia() with ordinality;
-- Volver a dar de alta uno que ya existe no le borra lo que tenía.
select retail.registrar_transportista('20100000004', 'Shalom Empresarial S.A.C.') as _s2 \\gset
select numero_registro_mtc from retail.transportistas where ruc = '20100000004';`);
  const [noLider, rucCorto, sinNombre, defecto, orden, conserva] = lineas(r);
  esperar("cualquiera con acceso da de alta un transportista", r.ok && lineas(r).length >= 6, r);
  esperar("pero solo un líder lo deja por defecto", r.ok && noLider === "42501", r);
  esperar("un RUC que no son 11 números se rechaza", r.ok && rucCorto !== "SIN_ERROR", r);
  esperar("un nombre vacío se rechaza", r.ok && sinNombre !== "SIN_ERROR", r);
  esperar("hay un solo transportista por defecto: el último que un líder eligió", r.ok && defecto === "1|20100000004", r);
  esperar("la hoja de la guía ofrece primero el que sale por defecto", r.ok && orden.startsWith("20100000004,"), r);
  esperar("volver a dar de alta uno no le borra su registro MTC", r.ok && conserva === "MTC-77", r);
}

// 10b. Uno ya guardado solo lo cambia un líder (20261216215000). Cada lectura va en su propia sentencia, para ver lo que quedó.
{
  const r = correr(`${ESCENA}
${DATOS}
${cambiaA(MICAELA)}
select retail.registrar_transportista('20512528458', 'OTRO NOMBRE', 'MTC-X');
select razon_social || '|' || coalesce(numero_registro_mtc, '-') || '|' || predeterminado from retail.transportistas where ruc = '20512528458';
select retail.registrar_transportista('20100000001', 'Olva Courier S.A.C.') as _o \\gset
update retail.transportistas set activo = false where ruc = '20100000001';
select pg_temp.mensaje($$select retail.registrar_transportista('20100000001', 'Olva')$$);
${cambiaA(FELIPE)}
select retail.registrar_transportista('20512528458', 'MARVISUR EIRL') as _l \\gset
select razon_social from retail.transportistas where ruc = '20512528458';
select retail.registrar_transportista('20100000001', 'Olva Courier S.A.C.') as _a \\gset
select activo from retail.transportistas where ruc = '20100000001';`);
  const [devuelto, quedo, desactivada, corregido, activada] = lineas(r);
  esperar("volver a dar de alta uno guardado devuelve su RUC", r.ok && devuelto === "20512528458", r);
  esperar("y quien no es líder no le cambia el nombre ni los registros", r.ok && quedo === "MARVISUR S.A.C.|-|true", r);
  esperar("uno desactivado no lo reactiva quien no es líder: se le dice", r.ok && desactivada === "Esa empresa de transporte está desactivada: pídele a un líder que la active", r);
  esperar("un líder sí corrige el nombre", r.ok && corregido === "MARVISUR EIRL", r);
  esperar("y lo vuelve a activar", r.ok && activada === "t", r);
}

// 11. Nadie toca las tablas por la API, y la respuesta de SUNAT es del servidor.
{
  const r = correr(`${ESCENA}
select has_table_privilege('authenticated', 'retail.guias_remision', 'select'),
       has_table_privilege('authenticated', 'retail.guias_remision', 'insert'),
       has_table_privilege('authenticated', 'retail.transportistas', 'select'),
       has_table_privilege('authenticated', 'retail.series_guias', 'update');
select has_function_privilege('authenticated', 'retail.actualizar_transmision_guia(uuid, text, text, jsonb, text, text, text, text, text)', 'execute'),
       has_function_privilege('service_role', 'retail.actualizar_transmision_guia(uuid, text, text, jsonb, text, text, text, text, text)', 'execute'),
       has_function_privilege('authenticated', 'retail.registrar_fallo_transmision_guia(uuid, text)', 'execute'),
       has_function_privilege('service_role', 'retail.registrar_fallo_transmision_guia(uuid, text)', 'execute');
select has_function_privilege('authenticated', 'retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text)', 'execute'),
       has_function_privilege('anon', 'retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text)', 'execute');
select relrowsecurity from pg_class where oid = 'retail.guias_remision'::regclass;
select (select count(*) from pg_policies where schemaname = 'retail' and tablename in ('guias_remision', 'transportistas', 'series_guias'));`);
  const [tablas, servidor, reserva, rls, politicas] = lineas(r);
  esperar("la API de tablas no lee ni escribe guías, transportistas ni series", r.ok && tablas === "f|f|f|f", r);
  esperar("la respuesta de SUNAT solo la escribe el servidor (service_role), no una cuenta de tienda", r.ok && servidor === "f|t|f|t", r);
  esperar("reservar la guía es de quien ha iniciado sesión, no del anónimo", r.ok && reserva === "t|f", r);
  esperar("las tablas tienen RLS encendido y ninguna política (solo se leen por funciones)", r.ok && rls === "t" && politicas === "0", r);
}

// 12. La guía vale hoy o mañana, al corregirla se fecha de hoy, y lo imposible se dice en frases de tienda (20261216214000).
{
  const r = correr(`${ESCENA}
${DATOS}
select pg_temp.mensaje(format('select ${RESERVAR("%L", "(retail.fn_hoy_lima() + 2)")}', :'tras'));
select pg_temp.mensaje(format('select ${RESERVAR("%L", "''infinity''::date")}', :'tras'));
select pg_temp.mensaje(format('select ${RESERVAR("%L", "retail.fn_hoy_lima()", "''NaN''::numeric")}', :'tras'));
select pg_temp.mensaje(format('select ${RESERVAR("%L", "retail.fn_hoy_lima()", "0.0004")}', :'tras'));
select pg_temp.mensaje(format('select ${RESERVAR("%L", "retail.fn_hoy_lima()", "1e30")}', :'tras'));
select pg_temp.mensaje(format('select ${RESERVAR("%L", "retail.fn_hoy_lima()", "4.5", "2147483647")}', :'tras'));
select pg_temp.mensaje(format('select retail.reservar_guia_traslado(%L, ''20512528458'', retail.fn_hoy_lima(), 1, 1, repeat(''a'', 251))', :'tras'));
select (select count(*) from retail.guias_remision), (select siguiente_numero from retail.series_guias where ubicacion_id = :'taller');`);
  const [pasado, infinito, nan, casiCero, enorme, muchos, nota, nada] = lineas(r);
  const HOY_O_MANANA = "La caja se entrega hoy o mañana: la guía no vale para después";
  esperar("una entrega pasado mañana se frena", r.ok && pasado === HOY_O_MANANA, r);
  esperar("y «infinity» también", r.ok && infinito === HOY_O_MANANA, r);
  esperar("un peso que no es número o que se guardaría como cero se dice", r.ok && nan === "Falta el peso de la caja en kilos" && casiCero === nan, r);
  esperar("un peso y unos bultos imposibles se dicen", r.ok && enorme === "Ese peso no parece una caja" && muchos === "Esos bultos no parecen una caja", r);
  esperar("una nota de 251 letras se dice", r.ok && nota === "La nota no puede pasar de 250 letras", r);
  esperar("nada de eso creó una guía ni gastó un número", r.ok && nada === "0|1", r);

  // La guía de otro día: se simula moviendo su fecha de emisión, sin mirar el reloj de la máquina.
  const r2 = correr(`${ESCENA}
${DATOS}
select ${RESERVAR()} as g1 \\gset
update retail.guias_remision set fecha_emision = retail.fn_hoy_lima() - 3 where id = :'g1';
select ${RESERVAR()} as _a \\gset
select fecha_emision - retail.fn_hoy_lima() from retail.guias_remision where id = :'g1';
update retail.guias_remision set estado = 'rechazado', fecha_emision = retail.fn_hoy_lima() - 1 where id = :'g1';
select ${RESERVAR()} as _b \\gset
select fecha_emision - retail.fn_hoy_lima() from retail.guias_remision where id = :'g1';
update retail.guias_remision set estado = 'enviado', fecha_emision = retail.fn_hoy_lima() - 1 where id = :'g1';
select ${RESERVAR()} as _c \\gset
select fecha_emision - retail.fn_hoy_lima() from retail.guias_remision where id = :'g1';`);
  const [pendiente, rechazada, enviada] = lineas(r2);
  esperar("al corregir una guía pendiente de otro día se fecha de hoy", r2.ok && pendiente === "0", r2);
  esperar("y una rechazada también", r2.ok && rechazada === "0", r2);
  esperar("una guía que ya está en SUNAT conserva su fecha", r2.ok && enviada === "-1", r2);
}

console.log(`\n${casos - fallos}/${casos} casos en verde.`);
process.exit(fallos === 0 ? 0 : 1);
