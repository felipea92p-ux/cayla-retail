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
 *  12. la entrega es hoy o mañana; al corregir una guía pendiente o rechazada se fecha de hoy; y lo imposible se dice en frases de tienda;
 *  13 a 15. transporte privado, la guía sin traslado y los vehículos y conductores guardados (20261216225000);
 *  16. en auto o moto la guía va sin placa ni conductor, sin tenerlos registrados (20261217224000);
 *  17. dar de baja: solo una aceptada, de la sede que la envió, con uno de los dos motivos de SUNAT; queda anotada, no retrocede, el traslado
 *      vuelve a pedir guía y la nueva sale con el número siguiente, con la dada de baja en su historia (20261217224000).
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
delete from retail.vehiculos;
delete from retail.conductores;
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

// 4b. Corregir: una guía pendiente se corrige con el mismo número; una rechazada, con el siguiente de su serie (Lucode ya tiene el rechazado,
// 20261217201000), y el rechazo queda anotado; una enviada o aceptada no se toca.
{
  const r = correr(`${ESCENA}
${DATOS}
select ${RESERVAR()} as g1 \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima() + 1, 9.25, 3) as g1_corregida \\gset
select (:'g1' = :'g1_corregida')::text || '|' || peso_bruto_total || '|' || numero_bultos || '|' || fecha_entrega_transportista - retail.fn_hoy_lima() || '|' || serie || '-' || numero
  from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'rechazado', 'sandbox', '{"x":1}'::jsonb, 'H', 'http://x/xml', 'http://x/cdr', 'http://x/pdf', 'Ubigeo inválido') as _r \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima(), 6, 2) as g1_otra_vez \\gset
select (:'g1' = :'g1_otra_vez')::text || '|' || peso_bruto_total || '|' || numero_bultos || '|' || estado || '|' || serie || '-' || numero || '|' || intentos_transmision
       || '|' || (hash is null and xml_url is null and cdr_url is null and pdf_url is null and respuesta_lucode is null and motivo_rechazo is null and entorno_transmision is null)
  from retail.guias_remision where id = :'g1';
select r ->> 'serie' || '-' || (r ->> 'numero') || '|' || (r ->> 'motivo') || '|' || (r ->> 'entorno') || '|' || (r ->> 'rechazada_en' is not null) || '|' || jsonb_array_length(g.rechazos)
  from retail.guias_remision g, jsonb_array_elements(g.rechazos) r where g.id = :'g1';
select pg_temp.reservar(:'tras', retail.fn_hoy_lima(), 7, 2) as g1_pendiente_otra_vez \\gset
select serie || '-' || numero || '|' || jsonb_array_length(rechazos) from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'enviado', 'sandbox') as _e \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima(), 1, 1) as g1_enviada \\gset
select peso_bruto_total || '|' || numero_bultos || '|' || estado from retail.guias_remision where id = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'aceptado', 'sandbox') as _a \\gset
select pg_temp.reservar(:'tras', retail.fn_hoy_lima(), 2, 2) as g1_aceptada \\gset
select peso_bruto_total || '|' || numero_bultos || '|' || estado from retail.guias_remision where id = :'g1';
select (select siguiente_numero from retail.series_guias where ubicacion_id = :'taller'), (select count(*) from retail.guias_remision);`);
  const [pendiente, rechazada, anotada, otraVez, enviada, aceptada, contador] = lineas(r);
  esperar("una guía pendiente se corrige con los datos nuevos y el mismo número", r.ok && pendiente === "true|9.250|3|1|T001-1", r);
  esperar("una guía rechazada se corrige con el número siguiente, pendiente y sin lo que respondió SUNAT", r.ok && rechazada === "true|6.000|2|pendiente|T001-2|0|true", r);
  esperar("el número rechazado queda anotado con su motivo, su ambiente y cuándo", r.ok && anotada === "T001-1|Ubigeo inválido|sandbox|true|1", r);
  esperar("corregirla otra vez antes de enviarla no gasta otro número", r.ok && otraVez === "T001-2|1", r);
  esperar("una guía enviada a SUNAT no se toca", r.ok && enviada === "7.000|2|enviado", r);
  esperar("una guía aceptada tampoco", r.ok && aceptada === "7.000|2|aceptado", r);
  esperar("solo la corrección de la rechazada gastó un número", r.ok && contador === "3|1", r);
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

// 13 a 15. Transporte privado, guía sin traslado y los vehículos y conductores guardados (20261216225000, ADR-0748).
// La llamada a la función nueva con lo de siempre (público, hoy, 1.5 kg, un bulto); `resto` agrega o cambia argumentos con nombre.
const RESERVAR2 = (args) => {
  const porNombre = new Map();
  for (const a of ["p_modalidad => '01'", "p_transportista_ruc => '20512528458'", "p_fecha => retail.fn_hoy_lima()", "p_peso_bruto => 1.5", "p_bultos => 1", ...args]) porNombre.set(a.split(" => ")[0], a);
  return `retail.reservar_guia_remision(${[...porNombre.values()].join(", ")})`;
};
const PRIVADO = ["p_modalidad => '02'", "p_transportista_ruc => null", "p_placa => 'abc-123'", "p_conductor_documento => '47101979'"];
const CATEGORIA = `select id as cat, nombre as cat_nombre, coalesce(prefijo, '') as cat_prefijo from retail.categorias where activo order by nombre limit 1 \\gset
select id as cat2 from retail.categorias where activo and id <> :'cat' order by nombre limit 1 \\gset`;

// 13. Transporte privado.
{
  const r = correr(`${ESCENA}
${DATOS}
select pg_temp.intento(format($f$select ${RESERVAR2(["p_transferencia_id => %L", ...PRIVADO])}$f$, :'tras'));
select retail.registrar_vehiculo('abc-123', true, 'Auto del Taller') as _v \\gset
select pg_temp.intento(format($f$select ${RESERVAR2(["p_transferencia_id => %L", ...PRIVADO])}$f$, :'tras'));
select retail.registrar_conductor('47101979', 'Juan Vinicio', 'Gonzales Macedo', 'q4310-1919') as _c \\gset
select pg_temp.mensaje(format($f$select ${RESERVAR2(["p_transferencia_id => %L", ...PRIVADO, "p_fecha => retail.fn_hoy_lima() + 2"])}$f$, :'tras'));
select ${RESERVAR2(["p_transferencia_id => :'tras'", ...PRIVADO])} as g1 \\gset
select modalidad_transporte || '|' || (fecha_inicio_traslado = retail.fn_hoy_lima()) || '|' || (fecha_entrega_transportista is null) || '|' || (transportista is null)
       || '|' || (vehiculo ->> 'placa') || '|' || (conductor ->> 'licencia') || '|' || (conductor ->> 'apellidos') || '|' || vehiculo_m1_l
  from retail.guias_remision where id = :'g1';
select ${RESERVAR2(["p_transferencia_id => :'tras'"])} as g1b \\gset
select (:'g1' = :'g1b')::text || '|' || modalidad_transporte || '|' || (vehiculo is null) || '|' || (conductor is null) || '|' || (transportista ->> 'denominacion')
  from retail.guias_remision where id = :'g1';
select pg_temp.intento($$select retail.reservar_guia_traslado(null, '20512528458', retail.fn_hoy_lima(), 1, 1)$$);`);
  const [sinVehiculo, sinConductor, pasado, privada, aPublica] = lineas(r);
  esperar("privado sin el vehículo registrado se frena con su pista", r.ok && sinVehiculo === "vehiculo_desconocido", r);
  esperar("ni sin el conductor registrado", r.ok && sinConductor === "conductor_desconocido", r);
  esperar("privado: la caja sale hoy o mañana", r.ok && pasado === "La caja sale hoy o mañana: la guía no vale para después", r);
  esperar(
    "la guía privada guarda la fecha de inicio, la placa y el conductor (sin transportista), y si es auto o moto",
    r.ok && privada === "02|true|true|true|ABC123|Q43101919|Gonzales Macedo|true",
    r,
  );
  esperar("una guía pendiente pasa de privada a pública con el mismo número", r.ok && aPublica === "true|01|true|true|MARVISUR S.A.C.", r);
}

// 14. La guía sin traslado: entre dos sedes, por categoría, sin tocar el stock.
{
  const r = correr(`${ESCENA}
${DATOS}
${CATEGORIA}
select count(*) as movs_antes from retail.movimientos \\gset
${cambiaA(MICAELA)}
select ${RESERVAR2(["p_ubicacion_origen_id => :'tienda'", "p_ubicacion_destino_id => :'taller'", "p_lineas => jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 3), jsonb_build_object('categoria_id', :'cat', 'cantidad', 2), jsonb_build_object('categoria_id', :'cat2', 'cantidad', 1))"])} as s1 \\gset
select serie || '-' || numero || '|' || (transferencia_id is null) || '|' || (ubicacion_destino_id = :'taller') || '|' || jsonb_array_length(items)
  from retail.guias_remision where id = :'s1';
select (items -> 0 ->> 'descripcion') = :'cat_nombre' and (items -> 0 ->> 'codigo_interno') = coalesce(nullif(:'cat_prefijo', ''), left(:'cat', 8)), items -> 0 ->> 'cantidad'
  from retail.guias_remision where id = :'s1' and items -> 0 ->> 'descripcion' = :'cat_nombre';
select (select count(*) from retail.movimientos) = :movs_antes;
select pg_temp.intento(format($f$select ${RESERVAR2(["p_ubicacion_origen_id => %L", "p_ubicacion_destino_id => %L", "p_lineas => %L::jsonb"])}$f$, :'taller', :'tienda', jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 1))::text));
select pg_temp.mensaje(format($f$select ${RESERVAR2(["p_ubicacion_origen_id => %L", "p_ubicacion_destino_id => %L", "p_lineas => %L::jsonb"])}$f$, :'tienda', :'tienda', jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 1))::text));
select pg_temp.mensaje(format($f$select ${RESERVAR2(["p_ubicacion_origen_id => %L", "p_ubicacion_destino_id => %L", "p_lineas => '[]'::jsonb"])}$f$, :'tienda', :'taller'));
select pg_temp.mensaje(format($f$select ${RESERVAR2(["p_ubicacion_origen_id => %L", "p_ubicacion_destino_id => %L", "p_lineas => %L::jsonb"])}$f$, :'tienda', :'taller', jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 0))::text));
select pg_temp.mensaje(format($f$select ${RESERVAR2(["p_ubicacion_origen_id => %L", "p_ubicacion_destino_id => %L", "p_lineas => %L::jsonb"])}$f$, :'tienda', :'taller', jsonb_build_array(jsonb_build_object('categoria_id', gen_random_uuid(), 'cantidad', 1))::text));
select ${RESERVAR2(["p_guia_id => :'s1'", "p_lineas => jsonb_build_array(jsonb_build_object('categoria_id', :'cat2', 'cantidad', 7))", "p_peso_bruto => 3"])} as s1b \\gset
select (:'s1' = :'s1b')::text || '|' || serie || '-' || numero || '|' || jsonb_array_length(items) || '|' || (items -> 0 ->> 'cantidad') || '|' || peso_bruto_total
  from retail.guias_remision where id = :'s1';
select pg_temp.mensaje(format($f$select ${RESERVAR2(["p_guia_id => %L", "p_ubicacion_origen_id => %L", "p_lineas => %L::jsonb"])}$f$, :'s1', :'tienda2', jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 1))::text));
select count(*) from retail.fn_guia_remision(:'s1');
select count(*) filter (where traslado_numero is null and destino = 'Taller' or traslado_numero is null), max(unidades) from retail.fn_guias_remision();
${cambiaA(FELIPE)}
select count(*) from retail.fn_guia_remision(:'s1');`);
  const [cabecera, linea, stock, noEnvia, misma, vacia, cero, inexistente, corregida, cambiaOrigen, leeOrigen, lista, leeLider] = lineas(r);
  esperar("la guía sin traslado sale con la serie de la sede que envía, sin traslado y con su destino", r.ok && cabecera === "T002-1|true|true|2", r);
  esperar("declara la categoría con su prefijo y suma la cantidad repetida", r.ok && linea === "t|5", r);
  esperar("y no toca el stock", r.ok && stock === "t", r);
  esperar("no se emite desde una sede que esta cuenta no opera", r.ok && noEnvia === "42501", r);
  esperar("no sale y llega a la misma sede", r.ok && misma === "La sede que envía y la que recibe no pueden ser la misma", r);
  esperar("sin líneas se dice", r.ok && vacia === "Agrega al menos una categoría con su cantidad", r);
  esperar("una cantidad en cero se dice", r.ok && cero === "Cada categoría lleva una cantidad de 1 a 99999", r);
  esperar("una categoría que no existe se dice", r.ok && inexistente === "Una de las categorías ya no existe", r);
  esperar("corregirla cambia las líneas y el peso con el mismo número", r.ok && corregida === "true|T002-1|1|7|3.000", r);
  esperar("al corregirla no se cambia la sede que envía", r.ok && cambiaOrigen === "La sede que envía no se cambia: la serie de la guía es suya", r);
  esperar("la sede que envía la lee", r.ok && leeOrigen === "1", r);
  esperar("la lista de guías la trae, sin número de traslado, con sus unidades", r.ok && lista === "1|7", r);
  esperar("y un líder también la lee", r.ok && leeLider === "1", r);
}

// 14b. La misma clave dos veces (doble clic, reintento) da la misma guía y gasta un solo número (/chaos 2026-12-16).
{
  const r = correr(`${ESCENA}
${DATOS}
${CATEGORIA}
select gen_random_uuid() as clave \\gset
select ${RESERVAR2(["p_ubicacion_origen_id => :'taller'", "p_ubicacion_destino_id => :'tienda'", "p_lineas => jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 2))", "p_clave => :'clave'"])} as k1 \\gset
select ${RESERVAR2(["p_ubicacion_origen_id => :'taller'", "p_ubicacion_destino_id => :'tienda'", "p_lineas => jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 2))", "p_clave => :'clave'"])} as k2 \\gset
select ${RESERVAR2(["p_ubicacion_origen_id => :'taller'", "p_ubicacion_destino_id => :'tienda'", "p_lineas => jsonb_build_array(jsonb_build_object('categoria_id', :'cat', 'cantidad', 2))", "p_clave => gen_random_uuid()"])} as k3 \\gset
select (:'k1' = :'k2')::text || '|' || (:'k1' <> :'k3')::text || '|' || (select count(*) from retail.guias_remision) || '|' || (select siguiente_numero from retail.series_guias where ubicacion_id = :'taller');`);
  const [clave] = lineas(r);
  esperar("la misma clave da la misma guía; otra clave, otra; y solo se gastan dos números", r.ok && clave === "true|true|2|3", r);
}

// 15. Vehículos y conductores: uno nuevo lo da de alta cualquiera; uno guardado solo lo cambia un líder.
{
  const r = correr(`${ESCENA}
${DATOS}
${cambiaA(MICAELA)}
select retail.registrar_vehiculo('B1C-234', false) as _v \\gset
select retail.registrar_vehiculo('b1c234', true, 'Otro nombre') as _v2 \\gset
select categoria_m1_l::text || '|' || coalesce(descripcion, '-') from retail.vehiculos where placa = 'B1C234';
select pg_temp.mensaje($$select retail.registrar_vehiculo('AB1')$$);
select pg_temp.mensaje($$select retail.registrar_conductor('1234', 'Ana', 'Ríos', 'Q12345678')$$);
select pg_temp.mensaje($$select retail.registrar_conductor('12345678', 'Ana', 'Ríos', '#')$$);
select retail.registrar_conductor('12345678', 'Ana', 'Ríos', 'Q12345678') as _c \\gset
select retail.registrar_conductor('12345678', 'Otra', 'Persona', 'Q99999999') as _c2 \\gset
select nombres || '|' || licencia from retail.conductores where numero_documento = '12345678';
select count(*) filter (where puede_enviar), count(*) from retail.fn_sedes_para_guia();
${cambiaA(FELIPE)}
select retail.registrar_vehiculo('B1C234', true) as _v3 \\gset
select categoria_m1_l from retail.vehiculos where placa = 'B1C234';
select has_table_privilege('authenticated', 'retail.vehiculos', 'select'), has_table_privilege('authenticated', 'retail.conductores', 'select'),
       (select count(*) from pg_policies where schemaname = 'retail' and tablename in ('vehiculos', 'conductores')),
       has_function_privilege('anon', 'retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid, boolean)', 'execute');`);
  const [vehiculoQueda, placaMala, dniMalo, licenciaMala, conductorQueda, sedes, lider, permisos] = lineas(r);
  esperar("quien no es líder da de alta un vehículo pero no cambia uno guardado", r.ok && vehiculoQueda === "false|-", r);
  esperar("una placa corta se dice", r.ok && placaMala === "La placa son 6 letras o números, como ABC123", r);
  esperar("un DNI que no son 8 números se dice", r.ok && dniMalo === "El DNI son 8 números", r);
  esperar("una licencia que no es de letras y números se dice", r.ok && licenciaMala === "La licencia de conducir son letras y números, como Q43101919", r);
  esperar("ni cambia un conductor guardado", r.ok && conductorQueda === "Ana|Q12345678", r);
  esperar("las sedes de la guía dicen de cuál puede enviar la cuenta", r.ok && sedes === "1|3", r);
  esperar("un líder sí cambia el vehículo", r.ok && lider === "t", r);
  esperar("vehículos y conductores no se tocan por la API, y la reserva no es del anónimo", r.ok && permisos === "f|f|0|f", r);
}

// 16. En auto o moto la guía no lleva placa ni conductor, y no hace falta tenerlos registrados (20261217224000, T003-1).
{
  const r = correr(`${ESCENA}
${DATOS}
select ${RESERVAR2(["p_transferencia_id => :'tras'", "p_modalidad => '02'", "p_transportista_ruc => null", "p_auto_o_moto => true"])} as g1 \\gset
select modalidad_transporte || '|' || vehiculo_m1_l || '|' || (vehiculo is null) || '|' || (conductor is null) || '|' || (fecha_inicio_traslado = retail.fn_hoy_lima())
  from retail.guias_remision where id = :'g1';
select retail.registrar_vehiculo('abc-123', false, 'Camioneta del Taller') as _v \\gset
select retail.registrar_conductor('47101979', 'Juan Vinicio', 'Gonzales Macedo', 'q4310-1919') as _c \\gset
select ${RESERVAR2(["p_guia_id => :'g1'", ...PRIVADO])} as g1b \\gset
select (:'g1' = :'g1b')::text || '|' || vehiculo_m1_l || '|' || (vehiculo ->> 'placa') || '|' || (conductor ->> 'numero_documento')
  from retail.guias_remision where id = :'g1';
select pg_temp.intento(format($f$update retail.guias_remision set vehiculo = null, conductor = null where id = %L$f$, :'g1'));`);
  const [autoMoto, aCamioneta, sinVehiculo] = lineas(r);
  esperar("en auto o moto la guía privada va sin vehículo ni conductor, y sin tenerlos registrados", r.ok && autoMoto === "02|true|true|true|true", r);
  esperar("al corregirla a camioneta guarda la placa y el conductor con el mismo número", r.ok && aCamioneta === "true|false|ABC123|47101979", r);
  esperar("una guía privada que no es de auto o moto no queda sin vehículo ni conductor", r.ok && sinVehiculo === "23514", r);
}

// 17. Dar de baja: se hace en SUNAT con la clave SOL (RS 255-2015, art. 8) y el ERP lo anota; el traslado vuelve a pedir guía.
{
  const r = correr(`${ESCENA}
${DATOS}
select ${RESERVAR()} as g1 \\gset
select pg_temp.enviar(:'taller', :'tienda', :'a1', 2) as tras2 \\gset
select ${RESERVAR(":'tras2'")} as g2 \\gset
select retail.actualizar_transmision_guia(:'g1', 'aceptado', 'sandbox', '{"x":1}'::jsonb, 'HASH1', 'http://x/xml', 'http://x/cdr', 'http://x/pdf') as _a \\gset
select pg_temp.intento(format($f$select retail.registrar_baja_guia_remision(%L, 'no_se_inicio')$f$, :'g2'));
select pg_temp.mensaje(format($f$select retail.registrar_baja_guia_remision(%L, 'otra cosa')$f$, :'g1'));
${cambiaA(MICAELA)}
select pg_temp.intento(format($f$select retail.registrar_baja_guia_remision(%L, 'no_se_inicio')$f$, :'g1'));
${cambiaA(FELIPE)}
select count(*) from retail.fn_traslados_sin_guia() where transferencia_id = :'tras';
select retail.registrar_baja_guia_remision(:'g1', 'cambio_destinatario') = :'g1';
select estado || '|' || baja_motivo || '|' || (baja_en is not null) || '|' || (baja_por is not null) || '|' || hash from retail.guias_remision where id = :'g1';
select retail.registrar_baja_guia_remision(:'g1', 'no_se_inicio') = :'g1';
select retail.actualizar_transmision_guia(:'g1', 'aceptado', 'produccion', null, 'OTRO') as _t \\gset
select retail.registrar_fallo_transmision_guia(:'g1', 'tarde') as _f \\gset
select estado || '|' || baja_motivo || '|' || hash || '|' || intentos_transmision || '|' || (ultimo_error is null) from retail.guias_remision where id = :'g1';
select count(*) from retail.fn_traslados_sin_guia() where transferencia_id = :'tras';
select pg_temp.intento(format($f$update retail.guias_remision set estado = 'anulado' where id = %L$f$, :'g2'));
select ${RESERVAR()} as g1c \\gset
select (:'g1' = :'g1c')::text || '|' || serie || '-' || numero || '|' || estado || '|' || (baja_en is null and baja_motivo is null and hash is null)
  from retail.guias_remision where id = :'g1';
select r ->> 'tipo' || '|' || (r ->> 'serie') || '-' || (r ->> 'numero') || '|' || (r ->> 'motivo') || '|' || (r ->> 'hash') || '|' || (r ->> 'cdr_url') || '|' || (r ->> 'baja_por' is not null)
  from retail.guias_remision g, jsonb_array_elements(g.rechazos) r where g.id = :'g1';`);
  const [noAceptada, motivoMalo, otraSede, antes, devuelve, anulada, otraVez, tardia, despues, aMano, reemitida, historia] = lineas(r);
  esperar("solo se da de baja una guía aceptada", r.ok && noAceptada === "guia_no_aceptada", r);
  esperar("el motivo de la baja es uno de los dos de SUNAT", r.ok && motivoMalo === "Elige por qué se dio de baja: no se inició el traslado, o cambió el destinatario", r);
  esperar("una cuenta que no opera la sede que envió no la da de baja", r.ok && otraSede === "42501", r);
  esperar("con la guía aceptada, el traslado no pide guía", r.ok && antes === "0", r);
  esperar("la baja devuelve la guía", r.ok && devuelve === "t", r);
  esperar("la guía queda dada de baja con su motivo, cuándo, quién, y su XML", r.ok && anulada === "anulado|Cambió el destinatario|true|true|HASH1", r);
  esperar("anotarla otra vez no la cambia", r.ok && otraVez === "t", r);
  esperar("una respuesta tardía de Lucode ni un fallo la devuelven atrás", r.ok && tardia === "anulado|Cambió el destinatario|HASH1|1|true", r);
  esperar("dada de baja, el traslado vuelve a pedir guía", r.ok && despues === "1", r);
  esperar("una guía no queda dada de baja sin cuándo ni por qué", r.ok && aMano === "23514", r);
  esperar("la guía nueva del traslado sale con el número siguiente, pendiente y limpia", r.ok && reemitida === "true|T001-3|pendiente|true", r);
  esperar("la dada de baja queda en su historia con su motivo, su XML y su constancia", r.ok && historia === "baja|T001-1|Cambió el destinatario|HASH1|http://x/cdr|true", r);
}

console.log(`\n${casos - fallos}/${casos} casos en verde.`);
process.exit(fallos === 0 ? 0 : 1);
