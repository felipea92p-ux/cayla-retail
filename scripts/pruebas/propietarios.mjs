#!/usr/bin/env node
/**
 * Prueba de «Propietario» y «anotar por otra persona» (ADR-0741): `20261213182000_propietario_y_anotar_por_otra_persona.sql`.
 *
 * QUÉ PROMETE
 *   · Solo un Propietario actúa por otra persona, y solo en las funciones de Mis compras (la ruta de la RPC); en cualquier otra
 *     (confirmar plata, sin ruta) la base lo rechaza: nunca queda callado a nombre de quien no es.
 *   · Lo anotado queda a nombre de la persona (titular) y deja constancia de quién lo tecleó, también en la actividad.
 *   · La plata anotada por otra persona queda confirmada en el acto (con el origen), sin pasar por revisión.
 *   · Sin el encabezado, nada cambia.
 *   · La lista de Propietarios la maneja un Propietario; solo entran Líderes; nunca se queda vacía.
 *
 * CÓMO. Carga la migración (dos veces: se puede pegar de nuevo) dentro de una transacción con ROLLBACK: nada queda escrito. La
 * sesión y los encabezados se simulan con `request.jwt.claim.sub`, `request.headers` y `request.path`, como los pone PostgREST.
 *
 * USO
 *   pnpm pruebas:propietarios                                 → contra el Postgres local (supabase_db_cayla-retail)
 *   node scripts/pruebas/propietarios.mjs --contenedor <otro> → contra otro contenedor
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRENDAS_DE_COMPRA } from "./_prendas_de_compra.mjs";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261213182000_propietario_y_anotar_por_otra_persona.sql"), "utf8").replace(
  /^set lock_timeout.*$/gm,
  "",
);

// El parche de 20261213182000 busca la `apuntar_bolsas` de nueve datos: antes se quita la fecha del papel (20261215000000).
const REBOBINAR_BOLSAS = readFileSync(join(RAIZ, "scripts/pruebas/rebobinar_apuntar_bolsas.sql"), "utf8");

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin: el primer Propietario
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante
const SANDRA = "22222222-2222-4222-8222-000000000005"; // líder que todavía no es Propietaria

const PRELUDIO = `
begin;
set local search_path = retail, public, extensions;
${REBOBINAR_BOLSAS}
${MIGRACION}
${MIGRACION}
set local search_path = retail, public, extensions;

update retail.configuracion_empresa set exige_responsable = true;
-- Los Propietarios de la base de pruebas se reemplazan por lo que la migración siembra: solo Felipe.
update retail.propietarios set quitado_at = now(), quitado_por = persona_id
 where quitado_at is null and persona_id <> (select id from public.personas where auth_user_id = '${FELIPE}');

-- Micaela compra en esta prueba (la puerta solo deja anotar por quien compra).
insert into retail.rol_modulos (rol_id, modulo)
select c.rol_id, 'ordenes_compra' from retail.colaboradores c join public.personas p on p.id = c.persona_id
 where p.auth_user_id = '${MICAELA}'
on conflict do nothing;
select id as felipe from public.personas where auth_user_id = '${FELIPE}' \\gset
select id as micaela from public.personas where auth_user_id = '${MICAELA}' \\gset
select id as sandra from public.personas where auth_user_id = '${SANDRA}' \\gset
insert into retail.cuentas_dinero (nombre, tipo, cuenta_contable, saldo_inicial, saldo_desde, orden)
  values ('BCP prueba propietarios', 'banco', '104', 5000, retail.fn_hoy_lima() - 30, 60) returning id as bcp \\gset
select id as fuerte from retail.cuentas_dinero where tipo = 'caja_fuerte' and archivada_en is null order by nombre limit 1 \\gset

-- Para 8e: alguien que no compra, armado aquí. Ninguna persona sembrada sirve: otra suite puede haberle dejado un fondo o una ronda.
insert into public.personas (nombres, apellidos, sede_base_id)
select 'Sin', 'Compras', p.sede_base_id from public.personas p where p.id = :'felipe' returning id as ajena \\gset
insert into retail.roles (nombre) values ('Rol sin compras (prueba propietarios)') returning id as rol_ajeno \\gset
insert into retail.colaboradores (persona_id, rol_id, ubicacion_asignada_id)
select :'ajena', :'rol_ajeno', c.ubicacion_asignada_id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${MICAELA}';

-- «SIN_ERROR» o el hint del error.
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_hint text; v_msg text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint, v_msg = message_text;
  return coalesce(nullif(v_hint, ''), v_msg);
end;
$f$;
-- Como lo manda PostgREST: quién entró, los encabezados y la ruta de la RPC.
create function pg_temp.sesion(p_auth text, p_por uuid default null, p_rpc text default null, p_extra jsonb default '{}') returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claim.sub', p_auth, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_auth, 'role', 'authenticated')::text, true);
  perform set_config('request.headers', (p_extra || case when p_por is null then '{}'::jsonb else jsonb_build_object('x-por-cuenta-de', p_por::text) end)::text, true);
  perform set_config('request.path', coalesce('/rpc/' || p_rpc, ''), true);
end;
$f$;
create function pg_temp.ok(p_nombre text, p_cond boolean, p_visto text default '') returns void language plpgsql as $f$
begin
  if coalesce(p_cond, false) then
    raise notice 'ok   %', p_nombre;
  else
    raise exception 'FALLA %: %', p_nombre, coalesce(p_visto, '(nulo)');
  end if;
end;
$f$;
\\o /dev/null
`;

const CASOS = `
-- 1. Quién es Propietario.
select pg_temp.sesion('${FELIPE}');
select pg_temp.ok('Felipe es Propietario', retail.fn_es_propietario());
select pg_temp.sesion('${SANDRA}');
select pg_temp.ok('una líder que no está en la lista no lo es', not retail.fn_es_propietario());
select pg_temp.ok('quien no lo es no ve la lista', retail.fn_propietarios() is null);
select pg_temp.ok('ni puede agregarse', pg_temp.intento(format('select retail.agregar_propietario(%L)', :'sandra')) = 'solo_propietario');

-- 2. La lista.
select pg_temp.sesion('${FELIPE}', null, 'agregar_propietario');
select pg_temp.ok('solo entran Líderes', pg_temp.intento(format('select retail.agregar_propietario(%L)', :'micaela')) = 'propietario_no_es_lider');
select pg_temp.ok('nunca queda vacía', pg_temp.intento(format('select retail.quitar_propietario(%L)', :'felipe')) = 'ultimo_propietario');

-- 3. Fuera de Mis compras, el modo se rechaza en voz alta.
select pg_temp.sesion('${FELIPE}', :'micaela', 'confirmar_plata_compras');
select pg_temp.ok('en otra función se rechaza', pg_temp.intento('select retail.fn_persona_de_la_cuenta()') = 'por_cuenta_no_permitido');
select pg_temp.sesion('${FELIPE}', :'micaela', null);
select pg_temp.ok('sin ruta se rechaza', pg_temp.intento('select retail.fn_actor_persona_id(true)') = 'por_cuenta_no_permitido');
select pg_temp.sesion('${SANDRA}', :'micaela', 'anotar_plata_por_otra_persona');
select pg_temp.ok('quien no es Propietario se rechaza', pg_temp.intento('select retail.fn_persona_de_la_cuenta()') = 'solo_propietario');

-- 4. Quién es el titular mientras dura.
select pg_temp.sesion('${FELIPE}', :'micaela', 'fn_mi_plata_compras', '{"x-responsable-omitido":"plata_anotar"}');
select pg_temp.ok('la cuenta que se mira es la elegida', retail.fn_persona_de_la_cuenta() = :'micaela');
select pg_temp.ok('y el titular de lo que se anota', retail.fn_actor_persona_id(true) = :'micaela');
select pg_temp.ok('los permisos siguen siendo de la cuenta', retail.fn_actor_persona_id(false) = :'felipe');
select pg_temp.sesion('${FELIPE}', :'felipe', 'fn_mi_plata_compras');
select pg_temp.ok('elegirse a uno mismo no es «por otro»', retail.fn_por_cuenta_de() is null);
select pg_temp.sesion('${FELIPE}');
select pg_temp.ok('sin encabezado, uno mismo', retail.fn_persona_de_la_cuenta() = :'felipe');

-- 5. Plata por transferencia: entra confirmada al fondo de ella, y queda la constancia.
select pg_temp.sesion('${FELIPE}', :'micaela', 'anotar_plata_por_otra_persona', '{"x-responsable-omitido":"plata_anotar"}');
select retail.anotar_plata_por_otra_persona('transferencia', 123.45, :'bcp'::uuid) as transf \\gset
select pg_temp.ok('a nombre de ella y ya confirmada', (select a.persona_id = :'micaela' and a.estado = 'confirmada' from retail.fondo_plata_anotada a where a.id = :'transf'));
select pg_temp.ok('constancia de quién la tecleó', (select count(*) > 0 from retail.anotaciones_por_otra_persona x where x.fila_id = :'transf' and x.anotado_por = :'felipe' and x.titular_id = :'micaela' and x.accion = 'creo'));
select pg_temp.ok('la actividad lo dice', (select bool_and(x.descripcion like '%(anotado por Felipe Alvarez)') from retail.actividad x where x.registro_id = :'transf' and x.accion = 'plata_anotada'));

-- 6. En efectivo desde la caja fuerte: la confirma Felipe, con su nombre.
select retail.anotar_plata_por_otra_persona('efectivo', 50, :'fuerte'::uuid) as efec \\gset
select pg_temp.ok('efectivo: confirmada por el Propietario', (select a.estado = 'confirmada' and a.confirmada_por = :'felipe' and a.persona_id = :'micaela' from retail.fondo_plata_anotada a where a.id = :'efec'),
  (select a.estado || ' ' || coalesce(a.confirmada_por::text, '-') from retail.fondo_plata_anotada a where a.id = :'efec'));
select pg_temp.ok('sin origen no se anota', pg_temp.intento('select retail.anotar_plata_por_otra_persona(''efectivo'', 10)') = 'cuenta_origen_requerida');

-- 7. La ronda y un gasto por ella.
select pg_temp.sesion('${FELIPE}', :'micaela', 'abrir_ronda_compras', '{"x-responsable-omitido":"compra_ronda_abrir"}');
select pg_temp.ok('abre la ronda de ella', pg_temp.intento('select retail.abrir_ronda_compras()') = 'SIN_ERROR');
select pg_temp.ok('la ronda es de ella', exists (select 1 from retail.compra_rondas r where r.persona_id = :'micaela'));
select pg_temp.sesion('${FELIPE}', :'micaela', 'fn_anotaciones_por_otra_persona');
select pg_temp.ok('Mis compras sabe qué marcar', retail.fn_anotaciones_por_otra_persona() ->> :'transf' = 'Felipe Alvarez', retail.fn_anotaciones_por_otra_persona()::text);

-- 8. Sin el modo, lo propio no deja constancia.
select pg_temp.sesion('${FELIPE}', null, 'anotar_plata_compras', '{"x-responsable-omitido":"plata_anotar"}');
select retail.anotar_plata_compras('efectivo', 20) as mia \\gset
select pg_temp.ok('lo propio no se marca', not exists (select 1 from retail.anotaciones_por_otra_persona x where x.fila_id = :'mia'));

-- 8b. Una fila que otro solo CAMBIÓ no se marca como «anotada por» él.
select gen_random_uuid() as solo_cambiada \\gset
insert into retail.anotaciones_por_otra_persona (tabla, fila_id, titular_id, anotado_por, accion)
  values ('compra_papeles', :'solo_cambiada', :'micaela', :'felipe', 'cambio');
select pg_temp.sesion('${FELIPE}', :'micaela', 'fn_anotaciones_por_otra_persona');
select pg_temp.ok('un cambio no se marca como anotado por otro', not (retail.fn_anotaciones_por_otra_persona() ? :'solo_cambiada'), retail.fn_anotaciones_por_otra_persona()::text);

-- 8c. Las columnas de «quién lo hizo» guardan a quien tecleó; la dueña no cambia.
select pg_temp.ok('el dinero dice quién lo registró', (select d.registrado_por = :'felipe' from retail.fondo_plata_anotada a join retail.movimientos_dinero d on d.id = a.movimiento_id where a.id = :'transf'));
select pg_temp.ok('y quién confirmó', (select a.confirmada_por = :'felipe' and a.anotada_por = :'felipe' and a.persona_id = :'micaela' from retail.fondo_plata_anotada a where a.id = :'transf'));
select pg_temp.ok('lo propio sigue firmado por uno mismo', (select a.anotada_por = a.persona_id from retail.fondo_plata_anotada a where a.id = :'mia'));
select pg_temp.ok('la ronda dice quién la abrió', (select r.abierta_por = :'felipe' and r.persona_id = :'micaela' from retail.compra_rondas r where r.persona_id = :'micaela'));

-- 8c bis. La red se cayó después de guardar la plata: el mismo pedido devuelve lo ya guardado, sin error y sin repetirlo.
select gen_random_uuid() as token_plata \\gset
select pg_temp.sesion('${FELIPE}', :'micaela', 'anotar_plata_por_otra_persona', '{"x-responsable-omitido":"plata_anotar"}');
select retail.anotar_plata_por_otra_persona('transferencia', 7, :'bcp'::uuid, null, :'token_plata'::uuid) as una \\gset
select retail.anotar_plata_por_otra_persona('transferencia', 7, :'bcp'::uuid, null, :'token_plata'::uuid) as otra \\gset
select pg_temp.ok('el reintento de la plata devuelve la misma', :'una' = :'otra');
select pg_temp.ok('y queda una sola, confirmada', (select count(*) = 1 and bool_and(a.estado = 'confirmada') from retail.fondo_plata_anotada a where a.token_cliente = :'token_plata'));

-- 8d. Gasto por ella, y su reintento con el mismo identificador (la red se cayó): no se rechaza ni se repite.
select gen_random_uuid() as gasto \\gset
select pg_temp.sesion('${FELIPE}', :'micaela', 'registrar_gasto_rapido', '{"x-responsable-omitido":"gasto_rapido"}');
select pg_temp.ok('anota el gasto de ella', pg_temp.intento(format('select retail.registrar_gasto_rapido(%L, ''taxi'', null, 12, null, null, null)', :'gasto')) = 'SIN_ERROR',
  pg_temp.intento(format('select retail.registrar_gasto_rapido(%L, ''taxi'', null, 12, null, null, null)', :'gasto')));
select pg_temp.ok('el reintento no se rechaza', pg_temp.intento(format('select retail.registrar_gasto_rapido(%L, ''taxi'', null, 12, null, null, null)', :'gasto')) = 'SIN_ERROR');
select pg_temp.ok('y queda una sola vez, de ella, tecleada por él',
  (select count(*) = 1 and bool_and(g.persona_id = :'micaela' and g.registrado_por = :'felipe') from retail.compra_gastos g where g.id = :'gasto'));

-- 8d0. La compra por otra persona (lo que más se va a usar): es de ella y el papel dice quién lo registró.
select id as tienda from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
-- Un proveedor al que se le compra y sus dos prendas («_prendas_de_compra.mjs»: el del seed es el Taller, archivado desde ADR-0734).
${PRENDAS_DE_COMPRA}select id as p1 from retail.productos where proveedor_id = :'prov' and estado = 'activo' and not es_prueba order by referencia limit 1 \\gset
select gen_random_uuid() as compra \\gset
select format('select retail.registrar_compra_rapida(%L, %L, ''boleta'', 300, ''papeles/x.jpg'', %L::jsonb)', :'compra', :'prov',
  json_build_array(json_build_object('producto_id', :'p1', 'cantidad', 6, 'costo', 50, 'precio_venta', 129.90, 'destino_id', :'tienda'))) as pedido_compra \\gset
select pg_temp.sesion('${FELIPE}', :'micaela', 'registrar_compra_rapida', '{"x-responsable-omitido":"compra_rapida"}');
select pg_temp.ok('registra la compra de ella', pg_temp.intento(:'pedido_compra') = 'SIN_ERROR', pg_temp.intento(:'pedido_compra'));
select pg_temp.ok('el reintento no se rechaza', pg_temp.intento(:'pedido_compra') = 'SIN_ERROR', pg_temp.intento(:'pedido_compra'));
select pg_temp.ok('un solo papel, de ella, registrado por él',
  (select count(*) = 1 and bool_and(c.persona_id = :'micaela' and c.registrado_por = :'felipe') from retail.compra_papeles c where c.id = :'compra'),
  (select count(*) || ' ' || coalesce(string_agg(c.persona_id::text || '/' || c.registrado_por::text, ','), '') from retail.compra_papeles c where c.id = :'compra'));

-- 8d bis. Termina el día por ella: el gasto oficial sigue a su nombre (el tope de movilidad va por esa columna) y queda quién lo tecleó.
select gen_random_uuid() as con_papel \\gset
select pg_temp.sesion('${FELIPE}', :'micaela', 'registrar_gasto_rapido', '{"x-responsable-omitido":"gasto_rapido"}');
select pg_temp.ok('anota el gasto con boleta',
  pg_temp.intento(format('select retail.registrar_gasto_rapido(%L, ''comida'', null, 9, null, ''boleta'', null)', :'con_papel')) = 'SIN_ERROR');
select pg_temp.sesion('${FELIPE}', :'micaela', 'terminar_dia_compras', '{"x-responsable-omitido":"compra_terminar_dia"}');
select pg_temp.ok('termina el día de ella', pg_temp.intento('select retail.terminar_dia_compras(''se_queda'')') = 'SIN_ERROR');
select pg_temp.ok('el cierre dice quién lo cerró', exists (select 1 from retail.compra_cierres k where k.persona_id = :'micaela' and k.cerrado_por = :'felipe'));
select pg_temp.ok('el gasto oficial queda de ella, con constancia de quién lo tecleó',
  exists (select 1 from retail.gastos g join retail.anotaciones_por_otra_persona x on x.fila_id = g.id and x.tabla = 'gastos'
           where g.registrado_por = :'micaela' and x.anotado_por = :'felipe' and x.titular_id = :'micaela'),
  (select coalesce(c.pasa_sola_error, c.estado) from retail.compra_gastos c where c.id = :'con_papel'));

-- 8d ter. Reabre la ronda por ella: queda quién la reabrió.
select pg_temp.sesion('${FELIPE}', :'micaela', 'reabrir_ronda_compras', '{"x-responsable-omitido":"compra_ronda_reabrir"}');
select pg_temp.ok('reabre su ronda', pg_temp.intento('select retail.reabrir_ronda_compras()') = 'SIN_ERROR');
select pg_temp.ok('la reapertura dice quién la hizo',
  (select count(*) > 0 and bool_and(h.reabierto_por = :'felipe') from retail.compra_cierres_reabiertos h where h.persona_id = :'micaela' and h.reabierto_en >= now()));

-- 8e. Por alguien que no compra, no.
select pg_temp.sesion('${FELIPE}', :'ajena', 'fn_mi_plata_compras');
select pg_temp.ok('por quien no compra, no', pg_temp.intento('select retail.fn_persona_de_la_cuenta()') = 'por_cuenta_sin_acceso');

-- 8f. Un líder compra por su rol: se puede elegir aunque todavía no tenga ronda ni fondo.
delete from retail.rol_modulos rm using retail.colaboradores c where c.rol_id = rm.rol_id and c.persona_id = :'sandra' and rm.modulo = 'ordenes_compra';
select pg_temp.ok('una líder sin ronda ni fondo se puede elegir',
  not exists (select 1 from retail.compra_rondas r where r.persona_id = :'sandra')
  and not exists (select 1 from retail.cuentas_dinero d where d.tipo = 'fondo' and d.persona_id = :'sandra' and d.archivada_en is null)
  and retail.fn_se_puede_anotar_por(:'sandra'));

-- 8g. Definir por otra persona alcanza SOLO las compras de esa persona.
select gen_random_uuid() as compra_s \\gset
select pg_temp.sesion('${SANDRA}', null, 'abrir_ronda_compras', '{"x-responsable-omitido":"compra_ronda_abrir"}');
select pg_temp.ok('Sandra abre su ronda', pg_temp.intento('select retail.abrir_ronda_compras()') = 'SIN_ERROR');
select pg_temp.sesion('${SANDRA}', null, 'registrar_compra_rapida', '{"x-responsable-omitido":"compra_rapida"}');
select format('select retail.registrar_compra_rapida(%L, %L, ''boleta'', 300, ''papeles/s.jpg'', %L::jsonb)', :'compra_s', :'prov',
  json_build_array(json_build_object('descripcion', 'Prenda nueva de prueba', 'categoria_por_definir', true, 'cantidad', 6, 'costo', 50, 'precio_por_definir', true, 'destino_id', :'tienda'))) as pedido_s \\gset
select pg_temp.ok('Sandra anota su compra', pg_temp.intento(:'pedido_s') = 'SIN_ERROR', pg_temp.intento(:'pedido_s'));
select i.id as item_s from retail.orden_compra_items i join retail.ordenes_compra o on o.id = i.orden_compra_id where o.papel_id = :'compra_s' \\gset
select format('select retail.definir_prenda_de_compra(array[%L]::uuid[], null, 199.90, gen_random_uuid())', :'item_s') as definir_s \\gset
select pg_temp.sesion('${FELIPE}', :'micaela', 'definir_prenda_de_compra', '{"x-responsable-omitido":"compra_definir"}');
select pg_temp.ok('por Micaela no se define la compra de otra', pg_temp.intento(:'definir_s') = 'por_definir_ajena', pg_temp.intento(:'definir_s'));

-- 8h. El mismo envío de plata no «ya se guardó» para una persona distinta.
select gen_random_uuid() as token_dos \\gset
select pg_temp.sesion('${FELIPE}', :'micaela', 'anotar_plata_por_otra_persona', '{"x-responsable-omitido":"plata_anotar"}');
select retail.anotar_plata_por_otra_persona('transferencia', 8, :'bcp'::uuid, null, :'token_dos'::uuid) \\g /dev/null
select pg_temp.sesion('${FELIPE}', :'sandra', 'anotar_plata_por_otra_persona', '{"x-responsable-omitido":"plata_anotar"}');
select format('select retail.anotar_plata_por_otra_persona(''transferencia'', 8, %L, null, %L)', :'bcp', :'token_dos') as repetido \\gset
select pg_temp.ok('el mismo identificador para otra persona se rechaza', pg_temp.intento(:'repetido') = 'token_reusado', pg_temp.intento(:'repetido'));

-- 8i. Corregir por otra persona: la orden anulada dice quién la anuló; quién compró no cambia.
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select i.id as item_m from retail.orden_compra_items i join retail.ordenes_compra o on o.id = i.orden_compra_id where o.papel_id = :'compra' \\gset
select format('select retail.corregir_compra_rapida(%L, gen_random_uuid(), %L::jsonb)', :'compra',
  json_build_array(json_build_object('item_id', :'item_m', 'destino_id', :'lima'))) as corregir_m \\gset
select pg_temp.sesion('${FELIPE}', :'micaela', 'corregir_compra_rapida', '{"x-responsable-omitido":"compra_corregir"}');
select pg_temp.ok('corrige la tienda de su compra', pg_temp.intento(:'corregir_m') = 'SIN_ERROR', pg_temp.intento(:'corregir_m'));
select pg_temp.ok('la orden anulada la firma quien corrigió, y sigue siendo compra de ella',
  (select count(*) = 1 and bool_and(o.anulada_por = :'felipe' and o.actualizada_por = :'felipe' and o.creada_por = :'micaela')
     from retail.ordenes_compra o where o.papel_id = :'compra' and o.estado = 'anulada'),
  (select coalesce(string_agg(o.estado || ' ' || coalesce(o.anulada_por::text, '-'), ','), '') from retail.ordenes_compra o where o.papel_id = :'compra'));

-- 8j. «Quien compró no recibe» alcanza a quien la anotó por otra persona (una Propietaria que no es Admin).
update public.personas set rol = 'integrante' where id = :'sandra';
insert into retail.propietarios (persona_id, agregado_por) values (:'sandra', :'felipe') on conflict do nothing;
select gen_random_uuid() as compra_r \\gset
select format('select retail.registrar_compra_rapida(%L, %L, ''boleta'', 500, ''papeles/r.jpg'', %L::jsonb)', :'compra_r', :'prov',
  json_build_array(json_build_object('producto_id', :'p1', 'cantidad', 10, 'costo', 50, 'precio_venta', 129.90, 'destino_id', :'tienda'))) as pedido_r \\gset
select pg_temp.sesion('${SANDRA}', :'micaela', 'registrar_compra_rapida', '{"x-responsable-omitido":"compra_rapida"}');
select pg_temp.ok('Sandra anota la compra de Micaela', pg_temp.intento(:'pedido_r') = 'SIN_ERROR', pg_temp.intento(:'pedido_r'));
select pg_temp.ok('la base sabe que la anotó ella', retail.fn_anoto_la_compra(:'compra_r', :'sandra') and not retail.fn_anoto_la_compra(:'compra_r', :'micaela'));
select pg_temp.sesion('${SANDRA}', null, 'abrir_envio_sin_aviso', '{"x-responsable-omitido":"recibir_abrir"}');
select format('select retail.abrir_envio_sin_aviso(%L, %L, null, null, gen_random_uuid())', :'tienda', :'prov') as sin_aviso \\gset
select pg_temp.ok('abre una llegada sin aviso', pg_temp.intento(:'sin_aviso') = 'SIN_ERROR', pg_temp.intento(:'sin_aviso'));
select s.despacho_id as desp_s from retail.despachos_sin_aviso s join retail.despachos d on d.id = s.despacho_id
 where s.proveedor_id = :'prov' and d.ubicacion_destino_id = :'tienda' order by d.numero desc limit 1 \\gset
select pg_temp.sesion('${SANDRA}', null, 'unir_recepcion_con_compra', '{"x-responsable-omitido":"recibir_abrir"}');
select format('select retail.unir_recepcion_con_compra(%L, %L, gen_random_uuid())', :'desp_s', :'compra_r') as unir_r \\gset
select pg_temp.ok('no une esa llegada con la compra que anotó', pg_temp.intento(:'unir_r') = 'recibir_quien_compro', pg_temp.intento(:'unir_r'));
select gen_random_uuid() as tok_r \\gset
select pg_temp.sesion('${SANDRA}', :'micaela', 'mandar_compras_a_tienda', '{"x-responsable-omitido":"compra_mandar"}');
select format('select retail.mandar_compras_a_tienda(%L, 1, %L)', :'tienda', :'tok_r') as mandar_r \\gset
select pg_temp.ok('manda el envío de Micaela', pg_temp.intento(:'mandar_r') = 'SIN_ERROR', pg_temp.intento(:'mandar_r'));
select d.id as desp_r, d.version as ver_r from retail.despachos d join retail.ordenes_compra o on o.papel_id = :'compra_r'
  join retail.orden_compra_items i on i.orden_compra_id = o.id join retail.despacho_items di on di.orden_compra_item_id = i.id and di.despacho_id = d.id limit 1 \\gset
select pg_temp.sesion('${SANDRA}', null, 'abrir_despacho', '{"x-responsable-omitido":"recibir_abrir"}');
select format('select retail.abrir_despacho(%L, %s)', :'desp_r', :'ver_r') as abrir_r \\gset
select pg_temp.ok('ni abre el envío para contarlo', pg_temp.intento(:'abrir_r') = 'recibir_quien_compro', pg_temp.intento(:'abrir_r'));

-- 9. Quien ya no está activo no recibe anotaciones.
update public.personas set estado = 'inactivo' where id = :'micaela';
select pg_temp.sesion('${FELIPE}', :'micaela', 'fn_mi_plata_compras');
select pg_temp.ok('a una persona sin acceso, no', pg_temp.intento('select retail.fn_persona_de_la_cuenta()') = 'por_cuenta_sin_acceso');
`;

try {
  execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-f", "-"],
    { input: `${PRELUDIO}\n${CASOS}\nrollback;\n`, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
} catch (e) {
  console.error(`${e.stderr ?? ""}`.split("\n").filter((l) => /ok |FALLA|ERROR|DETAIL|HINT|CONTEXT|LINE/.test(l)).join("\n"));
  process.exit(1);
}
console.log("Propietarios y anotar por otra persona: todas las comprobaciones pasaron.");
