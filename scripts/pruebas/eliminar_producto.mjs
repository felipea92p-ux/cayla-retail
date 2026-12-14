#!/usr/bin/env node
/**
 * Prueba de Productos ▸ Eliminar (`20260926220000_eliminar_producto.sql`).
 *
 * QUÉ CUBRE
 *   · un producto que nunca se movió se elimina completo —variantes, códigos de barras, fotos— sin tocar al resto del
 *     catálogo, deja UNA fila de rastro (quién y cómo se llamaba) y libera su nombre; uno descontinuado también;
 *   · un producto con historia NO se elimina —movimientos de stock, líneas de venta, un pedido que no se pudo atender…—,
 *     lo dice con palabras del negocio, sugiere desactivar, y no se lleva nada consigo (todo o nada);
 *   · la pieza «Monto manual» del punto de venta NO se elimina aunque no tenga historia (así está en producción);
 *   · quien edita el catálogo (ADR-0252, act. 2026-10-03; antes solo un líder): una integrante con Productos elimina y el
 *     rastro queda a su nombre; sin persona, un rol sin Productos ni Categorías/atributos y `anon` no eliminan; un Admin sí;
 *   · un producto que ya no existe (doble clic, otra persona lo eliminó) lo dice;
 *   · la red de seguridad: si otra tabla cita al producto y la función no la conoce, la llave lo frena y no queda nada a medias;
 *   · DERIVA: si mañana nace una tabla que cita `productos`/`variantes`, esta prueba falla hasta que alguien decida si es «suya»
 *     (se borra con la ficha) o «historia» (frena el borrado y hay que enseñársela a `fn_producto_se_puede_eliminar`).
 *
 * CÓMO. Igual que `eliminar_marca.mjs`: cada escenario en su transacción con ROLLBACK y sesión simulada con
 * `request.jwt.claim.sub`. La base local la usan otras sesiones: nada queda escrito.
 *
 * USO
 *   pnpm pruebas:eliminar-producto    → con las migraciones ya aplicadas en el local
 */

import { execFileSync } from "node:child_process";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante
const NADIE = "99999999-9999-4999-8999-000000000009"; // sesión sin persona en retail
const CENTINELA = "11111111-1111-4111-8111-111111111111"; // el producto de «Monto manual»
const SIN_PERMISO = "42501|-|No puedes eliminar productos: tu rol no edita el catálogo (módulo «Productos»). Pídele al líder que lo active.";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
}
function correr(sql) {
  try {
    return { ok: true, salida: psql(`${sql}\nrollback;\n`).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const sesion = (id) => `reset role;
set local request.jwt.claim.sub = '${id}';
set local request.jwt.claims = '{"sub":"${id}","role":"authenticated"}';
`;
const INTENTO = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_msg text; v_hint text; v_estado text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint, v_estado = returned_sqlstate;
  return v_estado || '|' || coalesce(nullif(v_hint, ''), '-') || '|' || v_msg;
end;
$f$;
`;
const AYUDAS = `
-- Lo que hay hoy de un producto, en una línea: producto|variantes|códigos de barras|fotos|filas de stock.
create function pg_temp.huella(p_producto uuid) returns text language sql as $f$
  select (select count(*) from retail.productos where id = p_producto) || '|'
      || (select count(*) from retail.variantes where producto_id = p_producto) || '|'
      || (select count(*) from retail.codigos_barras cb join retail.variantes v on v.id = cb.variante_id where v.producto_id = p_producto) || '|'
      || (select count(*) from retail.producto_fotos where producto_id = p_producto) || '|'
      || (select count(*) from retail.stock s join retail.variantes v on v.id = s.variante_id where v.producto_id = p_producto);
$f$;
create function pg_temp.puede(p_producto uuid) returns text language sql as $f$
  select puede::text || '|' || coalesce(razon, '') from retail.fn_producto_se_puede_eliminar(p_producto);
$f$;
`;

/**
 * «Virgen A»: un producto sin ninguna historia, con 2 variantes (a las que un disparador les asigna código de barras) y 1 foto,
 * copiando categoría, marca, proveedor, talla y color de «Blusa Emma» del seed. «Virgen B» es otro igual, para comprobar que
 * eliminar uno no toca al otro.
 */
const ESCENA = `
begin;
${INTENTO}
${AYUDAS}
${sesion(FELIPE)}
select id as base, categoria_id as cat, marca_id as marca, proveedor_id as prov from retail.productos where referencia = 'Blusa Emma' \\gset
select talla_id as t1, color_codigo as c1 from retail.variantes where producto_id = :'base' order by sku limit 1 \\gset
select talla_id as t2, color_codigo as c2 from retail.variantes where producto_id = :'base' order by sku offset 1 limit 1 \\gset
insert into retail.productos (referencia, categoria_id, marca_id, proveedor_id) values ('Virgen A', :'cat', :'marca', :'prov') returning id as va \\gset
insert into retail.productos (referencia, categoria_id, marca_id, proveedor_id) values ('Virgen B', :'cat', :'marca', :'prov') returning id as vb \\gset
insert into retail.variantes (producto_id, sku, precio, talla_id, color_codigo)
  values (:'va', 'VIRGEN-A-1', 50, :'t1', :'c1'), (:'va', 'VIRGEN-A-2', 50, :'t2', :'c2'),
         (:'vb', 'VIRGEN-B-1', 50, :'t1', :'c1');
insert into retail.producto_fotos (producto_id, url, orden, es_principal) values (:'va', 'https://ejemplo.pe/virgen-a.jpg', 1, true);
`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 1400)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n") : []);

// 1. Un producto que nunca se movió se elimina completo; el resto del catálogo no se toca.
{
  const r = correr(`${ESCENA}
select count(*) as antes from retail.productos \\gset
select pg_temp.puede(:'va');
select pg_temp.huella(:'va');
select retail.eliminar_producto(:'va');
select pg_temp.huella(:'va');
select pg_temp.huella(:'vb');
select (select count(*) from retail.productos) = :antes - 1;`);
  const [puede, antes, devuelto, despues, otro, resto] = lineas(r);
  esperar("antes de eliminar: la función dice que se puede, sin razón", r.ok && puede === "true|", r);
  // Los códigos de barras los asigna un disparador al crear la variante: aquí importa que existan, no cuántos.
  esperar("antes de eliminar: existen el producto, sus 2 variantes, sus códigos de barras y 1 foto", r.ok && /^1\|2\|[1-9]\d*\|1\|0$/.test(antes), r);
  esperar("eliminar devuelve la referencia del producto eliminado", r.ok && devuelto === "Virgen A", r);
  esperar("después no queda nada suyo: ni producto, ni variantes, ni códigos de barras, ni fotos", r.ok && despues === "0|0|0|0|0", r);
  esperar("el otro producto sin historia sigue completo (1 variante y sus códigos)", r.ok && /^1\|1\|[1-9]\d*\|0\|0$/.test(otro), r);
  esperar("el catálogo perdió exactamente un producto", r.ok && resto === "t", r);
}

// 2. Deja rastro: una fila con quién lo eliminó y cómo se llamaba; y libera el nombre.
{
  const r = correr(`${ESCENA}
select persona_id as yo from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${FELIPE}' \\gset
select retail.eliminar_producto(:'va') as _e \\gset
select count(*) || '|' || coalesce(max(valor_anterior), '?') || '|' || coalesce(max(valor_nuevo), 'NULO') || '|' || (max(usuario_id::text) = :'yo')::text
  from retail.historial_producto_cambios where entidad = 'producto' and entidad_id = :'va' and campo = 'eliminado';
select pg_temp.intento(format('insert into retail.productos (referencia, categoria_id, marca_id, proveedor_id) values (%L, %L, %L, %L)', 'Virgen A', :'cat', :'marca', :'prov'));`);
  const [rastro, nombreLibre] = lineas(r);
  // El rastro guarda la referencia y, si el sistema ya le había asignado uno, su código (p. ej. «Virgen A · CMS-0003»).
  esperar("queda UNA fila de rastro: cómo se llamaba (y su código), sin valor nuevo, y quién lo eliminó", r.ok && /^1\|Virgen A( · \S+)?\|NULO\|true$/.test(rastro), r);
  esperar("el nombre queda libre: se puede crear otro producto «Virgen A»", r.ok && nombreLibre === "SIN_ERROR", r);
}

// 3. Uno descontinuado también se elimina (lo desactivaron por error o se rechazó su alta: nunca se movió).
{
  const r = correr(`${ESCENA}
update retail.productos set estado = 'descontinuado' where id = :'va';
select retail.eliminar_producto(:'va');
select pg_temp.huella(:'va');`);
  const [devuelto, despues] = lineas(r);
  esperar("un producto descontinuado sin historia se elimina igual", r.ok && devuelto === "Virgen A" && despues === "0|0|0|0|0", r);
}

// 3b. Uno que nació al recibir un envío y nunca se movió también (ADR-0393, act. 2026-11-07 b): la nota de en qué envío nació cada
// combinación (`variantes_nacidas_al_recibir`) no es historia y se va con la ficha por su `on delete cascade` (20261107201000).
{
  const r = correr(`${ESCENA}
select id as tienda from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select c.persona_id as yo from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${FELIPE}' \\gset
insert into retail.despachos (ubicacion_destino_id, despachado_por) values (:'tienda', :'yo') returning id as desp \\gset
insert into retail.variantes_nacidas_al_recibir (variante_id, despacho_id)
  select id, :'desp' from retail.variantes where producto_id = :'va';
select pg_temp.puede(:'va');
select retail.eliminar_producto(:'va');
select pg_temp.huella(:'va') || '|' || (select count(*) from retail.variantes_nacidas_al_recibir where despacho_id = :'desp');`);
  const [puede, devuelto, despues] = lineas(r);
  esperar("una prenda nacida al recibir y sin movimientos se puede eliminar", r.ok && puede === "true|", r);
  esperar("y se elimina con su nota de en qué envío nació", r.ok && devuelto === "Virgen A" && despues === "0|0|0|0|0|0", r);
}

// 4. Con un movimiento de stock ya no: lo dice con palabras del negocio, sugiere desactivar y no se lleva nada (todo o nada).
{
  const r = correr(`${ESCENA}
select id as tienda from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as vv from retail.variantes where sku = 'VIRGEN-A-1' \\gset
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (:'vv', :'tienda', 'entrada', 5, 'carga_inicial') returning id as mov \\gset
select retail.fn_aplicar_movimiento(:'mov') as _m \\gset
select pg_temp.huella(:'va');
select pg_temp.puede(:'va');
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'va'));
select pg_temp.huella(:'va');`);
  const [antes, puede, mensaje, despues] = lineas(r);
  esperar("con un movimiento la función dice que no, con la razón", r.ok && /^false\|tiene movimientos de stock \(1\), unidades en stock \(5\)$/.test(puede), r);
  esperar("eliminar se rechaza con el nombre, la razón y la salida (desactivar), con su hint", r.ok && /^P0001\|producto_con_historia\|No se puede eliminar «Virgen A»: tiene movimientos de stock \(1\)/.test(mensaje) && /Desactívalo/.test(mensaje), r);
  esperar("todo o nada: el producto, sus variantes, sus códigos, su foto y su stock siguen ahí", r.ok && antes === despues && /^1\|2\|[1-9]\d*\|1\|1$/.test(despues), r);
}

// 5. Con historia real (el seed): líneas de venta, compras, traslados…
{
  const r = correr(`${ESCENA}
select id as emma from retail.productos where referencia = 'Blusa Emma' \\gset
select pg_temp.huella(:'emma');
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'emma'));
select pg_temp.huella(:'emma');`);
  const [antes, mensaje, despues] = lineas(r);
  esperar("un producto con ventas, compras y traslados se rechaza y menciona las líneas de venta", r.ok && /^P0001\|producto_con_historia\|No se puede eliminar «Blusa Emma»: tiene líneas de venta \(1\)/.test(mensaje), r);
  esperar("y no se lleva nada consigo", r.ok && antes === despues && antes.startsWith("1|"), r);
}

// 6. Un pedido que la clienta hizo y no se pudo atender también cuenta como historia (un renglón que el seed no cubre).
{
  const r = correr(`${ESCENA}
select id as tienda from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.pedidos_no_atendidos (ubicacion_id, producto_id) values (:'tienda', :'va');
select pg_temp.huella(:'va');
select pg_temp.puede(:'va');
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'va'));
select pg_temp.huella(:'va');`);
  const [antes, puede, mensaje, despues] = lineas(r);
  esperar("un pedido no atendido frena el borrado y se nombra", r.ok && puede === "false|tiene pedidos que no se pudieron atender (1)" && /producto_con_historia/.test(mensaje), r);
  esperar("y el producto sigue completo", r.ok && antes === despues && antes.startsWith("1|2|"), r);
}

// 7. La pieza «Monto manual» no se elimina, ni aunque no tenga historia (como está HOY en producción: 0 movimientos).
{
  const r = correr(`${ESCENA}
-- Producción no tiene los movimientos de siembra del seed local: se los quito (solo en esta transacción) para reproducirlo.
set constraints retail.trg_actividad_movimientos, retail.trg_actividad_conteo_nuevo, retail.trg_actividad_traslado_nuevo immediate; -- Actividad (ADR-0207): sin eventos pendientes, el alter no choca
alter table retail.movimientos disable trigger movimientos_inmutables;
delete from retail.movimientos where variante_id = '22222222-2222-4222-8222-222222222222';
delete from retail.stock where variante_id = '22222222-2222-4222-8222-222222222222';
alter table retail.movimientos enable trigger movimientos_inmutables;
select count(*) from retail.movimientos where variante_id = '22222222-2222-4222-8222-222222222222';
select pg_temp.puede('${CENTINELA}');
select pg_temp.intento(format('select retail.eliminar_producto(%L)', '${CENTINELA}'));
select pg_temp.huella('${CENTINELA}');`);
  const [movs, puede, mensaje, despues] = lineas(r);
  esperar("(preparación) la pieza no tiene ningún movimiento, como en producción", r.ok && movs === "0", r);
  esperar("sin historia igual dice que no: es una pieza del sistema", r.ok && puede === "false|es una pieza del sistema: el cobro de «Monto manual» del punto de venta la necesita", r);
  esperar("eliminar la rechaza con su hint", r.ok && /^P0001\|producto_con_historia\|No se puede eliminar «.+»: es una pieza del sistema/.test(mensaje), r);
  esperar("y sigue existiendo con su variante", r.ok && despues.startsWith("1|1|"), r);
}

// 8. Permisos: quien edita el catálogo (`fn_puede_editar_catalogo`). Un rol que no ve Productos ni Categorías/atributos no
//    elimina, ni siquiera pregunta; una sesión sin persona y `anon`, tampoco.
{
  const r = correr(`${ESCENA}
update retail.roles set limitado_como_hoy = false where clave = 'integrante';
delete from retail.rol_modulos where rol_id = retail.fn_rol_por_clave('integrante');
insert into retail.rol_modulos (rol_id, modulo) values (retail.fn_rol_por_clave('integrante'), 'existencias');
select pg_temp.huella(:'va');
${sesion(NADIE)}
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'va'));
select pg_temp.intento(format('select * from retail.fn_producto_se_puede_eliminar(%L)', :'va'));
${sesion(MICAELA)}
select retail.fn_puede_editar_catalogo()::text;
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'va'));
select pg_temp.intento(format('select * from retail.fn_producto_se_puede_eliminar(%L)', :'va'));
reset role;
set local role anon;
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'va'));
reset role;
${sesion(FELIPE)}
select pg_temp.huella(:'va');`);
  const [antes, nadie, nadieLee, puedeEditar, micaela, micaelaLee, anon, sigue] = lineas(r);
  esperar("una sesión sin persona no elimina (42501)", r.ok && nadie === SIN_PERMISO, r);
  esperar("ni siquiera consulta si se puede", r.ok && nadieLee === SIN_PERMISO, r);
  esperar("(contraste) una integrante que solo ve Existencias NO edita el catálogo", r.ok && puedeEditar === "false", r);
  esperar("…y por eso no elimina (42501)", r.ok && micaela === SIN_PERMISO, r);
  esperar("…ni consulta si se puede", r.ok && micaelaLee === SIN_PERMISO, r);
  esperar("anon ni siquiera puede llamar la función", r.ok && anon.includes("permission denied for function eliminar_producto"), r);
  esperar("y el producto sigue completo", r.ok && sigue === antes && antes.startsWith("1|2|"), r);
}

// 8b. Una integrante que ve Productos edita el catálogo y, desde el 2026-10-03, también elimina (la cuenta de almacén registró
//     productos que no eran y no podía deshacerlos). El rastro queda a SU nombre, no al del líder.
{
  const r = correr(`${ESCENA}
update retail.roles set limitado_como_hoy = false where clave = 'integrante';
delete from retail.rol_modulos where rol_id = retail.fn_rol_por_clave('integrante');
insert into retail.rol_modulos (rol_id, modulo) values (retail.fn_rol_por_clave('integrante'), 'productos');
select p.id as ella from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
${sesion(MICAELA)}
select retail.fn_puede_editar_catalogo()::text || '|' || retail.fn_es_lider()::text;
select pg_temp.puede(:'va');
select retail.eliminar_producto(:'va');
select pg_temp.huella(:'va');
select pg_temp.huella(:'vb');
select count(*) || '|' || (max(usuario_id::text) = :'ella')::text
  from retail.historial_producto_cambios where entidad = 'producto' and entidad_id = :'va' and campo = 'eliminado';`);
  const [perfil, puede, devuelto, despues, otro, rastro] = lineas(r);
  esperar("(preparación) la integrante edita el catálogo y no es líder", r.ok && perfil === "true|false", r);
  esperar("la función le dice que se puede", r.ok && puede === "true|", r);
  esperar("lo elimina completo", r.ok && devuelto === "Virgen A" && despues === "0|0|0|0|0", r);
  esperar("el otro producto no se toca", r.ok && /^1\|1\|[1-9]\d*\|0\|0$/.test(otro), r);
  esperar("el rastro queda a nombre de ella", r.ok && rastro === "1|true", r);
}

// 9. Un Admin (Líder activo con rol admin en Dynamic) elimina: un Admin es un Líder y un Líder edita el catálogo.
{
  const r = correr(`${ESCENA}
update public.personas set rol = 'admin' where auth_user_id = '${FELIPE}';
select retail.fn_es_admin()::text || '|' || retail.fn_es_lider()::text;
select retail.eliminar_producto(:'va');
select pg_temp.huella(:'va');`);
  const [admin, devuelto, despues] = lineas(r);
  esperar("la cuenta es Admin y Líder a la vez (un Admin es un Líder activo)", r.ok && admin === "true|true", r);
  esperar("un Admin elimina el producto", r.ok && devuelto === "Virgen A" && despues === "0|0|0|0|0", r);
}

// 10. Un producto que ya no existe (doble clic; otra persona lo eliminó con la pantalla abierta).
{
  const r = correr(`${ESCENA}
select retail.eliminar_producto(:'va') as _e \\gset
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'va'));
select pg_temp.intento(format('select retail.eliminar_producto(%L)', gen_random_uuid()));`);
  const [otraVez, fantasma] = lineas(r);
  esperar("eliminar dos veces el mismo producto: la segunda lo dice", r.ok && otraVez === "P0001|producto_invalido|Ese producto ya no existe. Recarga la pantalla.", r);
  esperar("eliminar un producto que nunca existió, igual", r.ok && fantasma === "P0001|producto_invalido|Ese producto ya no existe. Recarga la pantalla.", r);
}

// 11. Red de seguridad: una tabla nueva cita a la variante y la función no la conoce → la llave frena y no queda nada a medias.
{
  const r = correr(`${ESCENA}
create table retail.zz_cita_variante (variante_id uuid references retail.variantes (id));
insert into retail.zz_cita_variante select id from retail.variantes where sku = 'VIRGEN-A-1';
select pg_temp.huella(:'va');
select pg_temp.puede(:'va');
select pg_temp.intento(format('select retail.eliminar_producto(%L)', :'va'));
select pg_temp.huella(:'va');`);
  const [antes, puede, mensaje, despues] = lineas(r);
  esperar("la función todavía no conoce esa tabla: dice que se puede", r.ok && puede === "true|", r);
  esperar("pero eliminar lo frena la llave y lo dice en castellano, con su hint", r.ok && /^P0001\|producto_con_historia\|No se puede eliminar «Virgen A»: otra parte del sistema todavía lo usa/.test(mensaje), r);
  esperar("todo o nada: no se borró ni la foto ni el código de la variante que sí se podía", r.ok && antes === despues && antes.startsWith("1|2|"), r);
}

// 12. DERIVA. Toda tabla que cite `productos` o `variantes` tiene que estar clasificada. Si esta prueba falla es que
// nació una tabla nueva: decide si es SUYA (se borra con la ficha: agrégala a `eliminar_producto`) o HISTORIA (frena el
// borrado: agrégala a `fn_producto_se_puede_eliminar` y a la lista de abajo).
{
  // `producto_origen` (ADR-0292) es SUYA: es un dato que nace con la ficha (en qué sede se registró) y se va con ella por su
  // `on delete cascade`; no es historia y no frena el borrado.
  // `vitrina_productos` (ADR-0408, actividad 3) es SUYA: si se ve en la tienda online y cómo entra a Lo nuevo son configuración de
  // la ficha, como sus fotos, y se van con ella por su `on delete cascade` (quién lo cambió y cuándo queda en `actividad`).
  // `favoritos_web` y `esperas_web` (ADR-0408, actividad 12) también: el corazón y el «Avísame» de un cliente de la tienda online
  // sobre un modelo que nunca se vendió ni se movió no son historia de la prenda; se van con ella por su `on delete cascade`. Y
  // `vitrina_look_piezas` (actividad 11): que una prenda salga en un look de la tienda online es configuración de la vitrina y se va
  // con su ficha (`on delete cascade`); el look guarda cuántas prendas lleva, así que le falta una, no se muestra y el ERP lo dice
  // (20261015031000).
  // `look_web_piezas` (ADR-0434, actividad 8, 20261017044000) es SUYA como los favoritos: el look que un cliente guardó con un modelo
  // que nunca se vendió ni se movió no es historia de la prenda; su fila se va con ella (`on delete cascade`) y el look sigue con las
  // demás (la tienda dice «Una prenda que guardaste ya no está»).
  const SUYAS = ["variantes", "stock", "codigos_barras", "producto_fotos", "variante_etiquetas", "producto_color_temporadas", "producto_origen", "vitrina_productos",
    "favoritos_web", "esperas_web", "vitrina_look_piezas", "look_web_piezas",
    // ADR-0513: la ficha de consumo (la tela declarada y los avíos del modelo) es configuración suya, como sus fotos, y la escribe Producción SIN orden:
    // se va con la ficha por su `on delete cascade` (la prueba de forma de `produccion_ficha_consumo.mjs` lo exige).
    // ADR-0551: si el modelo lleva ojales y botones (`producto_taller`) es configuración suya, como su ficha de consumo: la escribe Producción SIN orden y se va con él por su `on delete cascade`.
    // ADR-0570 (actividad 5): `producto_procesos` (qué procesos lleva el modelo) reemplaza a `producto_taller.lleva_ojales_botones`: la misma configuración, con `on delete cascade`.
    "producto_consumos", "producto_avios", "producto_taller", "producto_procesos",
    // ADR-0393 (act. 2026-11-07 b): en qué envío nació una combinación (`variantes_nacidas_al_recibir`) es un dato de la ficha, como
    // `producto_origen`: se va con ella por su `on delete cascade` (20261107201000). Lo que sí se recibió deja movimientos y frena el borrado.
    "variantes_nacidas_al_recibir",
    // ADR-0655: que una oferta haya elegido el modelo prenda por prenda es configuración de la oferta, como sus categorías: se va con él
    // por su `on delete cascade` (20261113210000). Lo que ya se vendió con esa oferta es venta y frena el borrado.
    "campana_regla_productos",
    // ADR-0682: lo mismo con las tallas y colores sueltos que eligió una oferta (`on delete cascade`, 20261118232000).
    "campana_regla_variantes",
    // ADR-0700: las casillas de precio de la prenda (`producto_rasgos`, una fila por prenda) son configuración suya, como si lleva ojales:
    // se van con la ficha por su `on delete cascade` (20261126211000). Quién las marcó no se pierde: una prenda con historia no se elimina.
    "producto_rasgos"];
  const HISTORIA = [
    "venta_items", "movimientos", "compra_items", "producciones", "transferencia_items", "apartados", "separacion_items",
    "conteo_items", "cambios", "prendas_danadas", "prendas_por_regularizar", "bajada_piso_items", "costo_historial",
    "pedidos_no_atendidos", "separacion_pedidos", "frescura_decisiones", "cuadre_piso_items",
    // ADR-0328 act. 17: una prenda subida para mandarla a otra sede frena el borrado, como un pedido a otra sede.
    "prendas_para_enviar",
    // ADR-0370: el precio propio de una tienda nunca se borra; una prenda que lo tuvo se desactiva, no se elimina. Desde el
    // 2026-10-10 es de la prenda (`precios_sede_prenda`); la tabla por variante quedó como historia.
    "precios_sede",
    "precios_sede_prenda",
    // ADR-0370 (precio por combinación): la excepción de precio de UNA talla en una tienda tampoco se borra (solo se archiva: un disparador lo
    // impide) y su llave a `variantes` es sin cascada, así que frena el borrado de una prenda que la tuvo. Pendiente aparte, como `trafico_web`:
    // que `fn_producto_se_puede_eliminar` lo diga con su mensaje en vez del error de la llave.
    "precios_sede_variante",
    // ADR-0362 fase 4: lo que una sede contó al recibir un envío de orden de compra (talla por talla) es historia de la prenda.
    "despacho_recibidos",
    // ADR-0393: lo contado al recibir que todavía no entró al stock (un pendiente «detalle») también: renglón 23 de
    // `fn_producto_historia` (20261014234000). Lo recibido frena por su movimiento con lote; un pendiente no deja movimiento.
    "despacho_pendientes",
    // ADR-0480 (actividad 3): una prenda en una línea de orden de compra (la compra anotada desde el celular) tiene un proveedor del otro
    // lado: renglón 26 de `fn_producto_historia` (20261023005000).
    "orden_compra_items",
    // ADR-0408: una prenda que un cliente pidió por la web (con su precio, y quizá su pago) es historia: frena el borrado aunque
    // nunca haya movido stock (se puede separar algo que está por conseguir). Las líneas no se borran (pedido_web_lineas_sin_borrar);
    // renglón 25 de `fn_producto_historia` (20261015011000, act. 8): Catálogo dice «tiene pedidos web» y no ofrece «Eliminar».
    "pedido_web_lineas",
    // ADR-0470: las prendas que se lleva la clienta en un cambio por VARIAS prendas. Es historia de la prenda, como `cambios`; el cambio deja además
    // un movimiento de salida con su `cambio_id`, que ya frena el borrado, y la llave a `variantes` (sin cascada) lo impediría igual.
    "cambio_salidas",
    // ADR-0515: la corrección del costo de una compra. Cuelga de una fila de `costo_historial` de la misma prenda, que ya frena el
    // borrado, y la llave a `productos` y `variantes` (sin cascada) lo impediría igual.
    "costo_correcciones",
    // ADR-0530: lo que el Plan de campaña mandó a Compras («pendiente de campaña», y lo ya pedido o rectificado). Es historia de lo que se decidió comprar de la
    // prenda y nunca se borra (el pedido es inmutable tras pedido o rectificado); la llave a `productos` (sin cascada) impide borrar una prenda que está en uno.
    // Pendiente aparte: que Catálogo lo diga con su mensaje («está en un pedido de campaña») en vez del error crudo de la llave: renglón nuevo de `fn_producto_historia`.
    "pedidos_campana_lineas",
    // ADR-0495: los pasos de la tienda online (vio la prenda, eligió talla, la puso en la bolsa). Solo se agregan: un disparador impide
    // borrarlos, así que no pueden irse con la ficha; y sus llaves a `productos` y `variantes` (sin cascada) frenan el borrado de una
    // prenda que alguien miró en la tienda online. Pendiente aparte, como el de arriba: que Catálogo lo diga con su mensaje («la miraron en
    // la tienda online») en vez del error de la llave, con su renglón en `fn_producto_historia`.
    "trafico_web",
    // ADR-0641: cada precio que la IA propuso para una prenda ya creada («Revisar precios»), con lo que costó en dólares. Es historia: la suma de
    // lo que costaron alimenta el tope de US$ 20 al mes, así que borrarla junto con la ficha lo dejaría gastar de nuevo lo ya gastado; y su llave
    // a `productos` (sin cascada) frena el borrado de una prenda que tuvo una propuesta. Pendiente aparte, como `trafico_web`: que Catálogo lo
    // diga con su mensaje («tuvo una propuesta de precio») en vez del error de la llave, con su renglón en `fn_producto_historia`.
    "precio_propuestas",
    // ADR-0650: el rastro de una fusión de productos duplicados (`producto_fusiones`) y la marca del duplicado que apunta al que quedó
    // (`productos.fusionado_en_id`). Es historia: una ficha que absorbió a otra lleva sus ventas y su stock, y la fusionada es la evidencia
    // para reconstruirla a mano; sus llaves (sin cascada) frenan el borrado. Pendiente aparte, como `trafico_web`: que Catálogo lo diga con
    // su mensaje («se fusionó con otra ficha») en vez del error de la llave, con su renglón en `fn_producto_historia`.
    "producto_fusiones",
    // ADR-0690: lo escaneado en un barrido del piso (quién y a qué hora) y lo que se resolvió de él son historia que no se borra (un
    // disparador lo impide): renglones 27 y 28 de `fn_producto_historia` (20261122194500), y Catálogo ofrece «Desactivar».
    "barrido_piso_lecturas",
    "barrido_piso_resueltos",
    // ADR-0733 (actividad 1): cada precio al que el Taller entrega un modelo. Solo se agregan filas (un disparador impide borrarlas) y toda
    // fila nace de una orden terminada del modelo (`fijar_precio_taller` la exige): la orden (`producciones`) ya frena el borrado, y la llave
    // a `productos` (sin cascada) lo impediría igual.
    "precios_taller",
    // ADR-0734: el costo de la prenda en el Taller. Solo se agregan filas (un disparador impide borrarlas) y toda fila nace con una de
    // `costo_historial` de la misma prenda (el recálculo y la reversión la escriben juntas; la apertura que separa el costo solo se abre si la
    // prenda ya tiene libro), que ya frena el borrado; su llave a `variantes` (sin cascada) lo impediría igual.
    "costo_taller_historial",
    "productos",
  ];
  // Las cuenta su tabla madre: una línea de producción cuelga de una orden del MISMO producto; una recepción de traslado, de
  // una línea de traslado de la misma prenda.
  // Y una prenda quitada de un apartado (`separacion_items_retirados`), del apartado de la misma prenda (renglón 7).
  // Y lo contado de más al recibir un traslado (`traslado_sobrantes`, ADR-0404), de la recepción de la misma prenda.
  // Y el reparto por dueño del stock de Lima (`stock_dueno`, ADR-0542): solo tiene filas donde hay stock, y el stock (que cuenta como unidades en stock)
  // ya frena el borrado; su llave a `variantes` es en cascada.
  // Y lo del rediseño de Producción (ADR-0400): el avance, las líneas de una Salida y de una Vuelta cuelgan de una fase de una orden y
  // solo se anotan contra una línea de ESA orden (`registrar_avance`, `registrar_salida` y `registrar_vuelta` lo piden), así que son de
  // la misma prenda que la orden; y lo medido de una orden cerrada (`producto_consumo_medido`, ADR-0513) cuelga de ESA orden. La orden
  // (`producciones`) es historia y frena el borrado, y ninguna se borra nunca.
  const POR_SU_MADRE = ["stock_dueno", "produccion_lineas", "transferencia_recepciones", "separacion_items_retirados", "traslado_sobrantes",
    "produccion_avances", "produccion_salida_lineas", "produccion_vuelta_lineas", "producto_consumo_medido",
    // ADR-0570 (actividad 2): una falla de «Terminé» es de una fase de una orden; la orden ya frena el borrado (`producciones`).
    "produccion_fallas",
    // ADR-0608: una tanda que salió antes de cerrar el envío deja movimientos con lote, que ya frenan el borrado; se corrija o no.
    "despacho_salidas",
    // ADR-0738 (7a): una oferta del Taller y sus líneas solo se arman con lo libre en el almacén del Taller (`fn_taller_libre_para_ofrecer`):
    // ese stock ya frena el borrado. Sus llaves (sin cascada) lo impedirían igual.
    "ofertas_taller", "oferta_taller_lineas"];
  const conocidas = [...SUYAS, ...HISTORIA, ...POR_SU_MADRE].map((t) => `'retail.${t}'`).join(", ");
  const r = correr(`select coalesce(string_agg(distinct c.conrelid::regclass::text, ', '), 'NINGUNA')
    from pg_constraint c
   where c.contype = 'f' and c.confrelid in ('retail.productos'::regclass, 'retail.variantes'::regclass)
     and c.conrelid::regclass::text not in (${conocidas});`);
  esperar(
    `toda tabla que cita a productos o variantes está clasificada (suya, historia, o contada por su madre)${r.ok && r.salida !== "NINGUNA" ? ` — SIN CLASIFICAR: ${r.salida}` : ""}`,
    r.ok && r.salida === "NINGUNA",
    r
  );
}

console.log(`\n${casos - fallos}/${casos} casos pasaron.`);
if (fallos > 0) process.exit(1);
