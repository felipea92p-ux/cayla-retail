#!/usr/bin/env node
/**
 * Invariantes de la base — el detector de `/chaos`, no el razonamiento.
 *
 * EL PROBLEMA QUE RESUELVE. Un ataque de caos (doble clic en «Cobrar», dos cajeras vendiendo la última prenda, recargar a mitad de
 * un guardado) casi nunca tira la pantalla: lo que deja es un estado que NADIE ve —un stock que ya no cuadra con `movimientos`,
 * una venta cuyos pagos no suman, un comprobante duplicado—. «No se cayó» no prueba nada; hay que MIRAR LA BASE. Este script es
 * ese mirar: una batería de consultas de solo lectura, cada una con el nombre del estado imposible que busca (principio 2 de
 * CLAUDE.md: «si el inventario puede quedar en un estado imposible, el diseño está mal»).
 *
 * QUÉ ES UNA INVARIANTE AQUÍ. Un estado que el negocio declara imposible y que la base NO impide por sí sola (`docs/datos/01-INVARIANTES.md`
 * §2: «lo que solo sostiene la costumbre»). Lo que ya impide un `check` o un índice único no se vigila: el ataque recibe el error
 * de Postgres y listo. Lo valioso es lo que cruza tablas: stock contra movimientos, venta contra pagos, venta contra salidas.
 *
 * CÓMO SE USA CON UN ATAQUE (la «foto de violaciones», no la foto de datos de `estado.mjs`):
 *   1. `--guardar <nombre>`   antes del ataque: anota las violaciones que YA había (el seed y la historia traen algunas).
 *   2. el ataque.
 *   3. `--contra <nombre>`    después: solo cuenta las violaciones NUEVAS. Eso es lo que el ataque rompió.
 *
 * `--autoprueba` — EL DETECTOR TAMBIÉN SE PRUEBA. Un detector que siempre dice «limpio» es peor que ninguno: da calma falsa.
 * Por cada invariante, dentro de una transacción que SIEMPRE termina en ROLLBACK, se corrompe a propósito el dato que vigila y
 * se exige que el detector grite. Si no grita, la invariante está ciega y se dice. Si no hay un dato con qué probarla (tabla
 * vacía), se dice «sin datos»: nunca se cuenta como aprobada.
 *
 * QUÉ NO PROMETE. No arregla nada y no escribe nunca (el modo normal corre en `read only`; la autoprueba, en una transacción
 * revertida). No ve lo que el ERP guarda fuera de `retail` ni lo que vive solo en la pantalla. Una consulta que no pudo
 * evaluarse (la tabla no existe en esta base) sale como `error`, nunca como `limpia`. Solo habla con el contenedor LOCAL
 * (`CONTENEDOR_LOCAL`): no hay forma de apuntarlo a otra base, igual que `flujo-de-negocio/estado.mjs`.
 *
 * USO
 *   node scripts/chaos/invariantes.mjs [--solo INV-01,INV-02] [--json]
 *   node scripts/chaos/invariantes.mjs --guardar <nombre> [--reemplazar]
 *   node scripts/chaos/invariantes.mjs --contra <nombre> [--json]
 *   node scripts/chaos/invariantes.mjs --autoprueba [--solo INV-01]
 *   node scripts/chaos/invariantes.mjs --listar
 * Salida: 0 todo limpio · 1 hay violaciones (con `--contra`, nuevas) o una invariante ciega · 2 no se pudo mirar.
 * La foto vive en `.chaos/` (fuera de git: tiene filas de la base local y el repo es público).
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const DIR = join(RAIZ, ".chaos");
export const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const MAX = 64 * 1024 * 1024;

/**
 * Gravedad (la misma escala que el informe de `/chaos`, de peor a menos mala):
 *   1 estado imposible        inventario, dinero o comprobante que no cuadra
 *   2 dato malo en silencio   se guardó algo dudoso y nadie avisó (una sospecha de doble cobro, un movimiento sin autor)
 * Las gravedades 3 (pantalla caída) y 4 (error feo pero seguro) se ven en el navegador, no en la base.
 *
 * `nivel`: `cruzada` = la base NO lo impide (solo este script lo ve) · `sospecha` = heurística, puede ser legítima: se confirma mirando.
 * `sql`: devuelve UNA FILA POR VIOLACIÓN (vacío = limpia). `corrompe`: SQL que rompe a propósito el dato que vigila (solo para la
 * autoprueba, siempre revertido). Elige un dato que la invariante vigila y que HOY cuadra: si agarra uno que ya estaba roto, la
 * corrupción puede «arreglarlo» y el detector sale ciego sin estarlo (INV-03, 2026-12-07). `sinAutoprueba`: por qué no se puede
 * corromper (se dice en voz alta).
 * `clave`: las columnas que dicen QUÉ está roto (la venta, la caja, la prenda en su sede), nunca los montos. Las usa el vigía diario de
 * producción (`vigia-semilla.mjs`, ADR-0632): una violación que sigue abierta cambia de cifras de un día a otro, y con la fila entera
 * volvería a contarse como «nueva» cada mañana. Aquí, en un ataque de minutos, se sigue comparando la fila entera (`huellaDe`).
 */
/** Las columnas de dinero de Ventas y Caja que vigila INV-16 (todas las `numeric` de esas tablas, 2026-10-13). */
const COLUMNAS_DE_DINERO = [
  ["cajas", ["monto_apertura", "monto_cierre_sistema", "monto_cierre_real", "diferencia", "monto_fondo", "monto_apertura_esperado", "fondo_requerido"]],
  ["caja_movimientos", ["monto"]],
  ["caja_traslados", ["monto"]],
  ["venta_pagos", ["monto", "recibido"]],
  ["venta_items", ["precio_unitario", "descuento_unitario", "costo_unitario", "descuento_club_unitario"]],
  ["ventas", ["descuento_pct"]],
  ["cambios", ["diferencia"]],
  ["devoluciones", ["reembolso_monto"]],
  ["separaciones", ["total", "adelanto"]],
  ["separacion_items", ["precio_unitario", "descuento_unitario"]],
  ["separacion_pagos", ["monto", "recibido"]],
  ["separacion_abonos", ["monto"]],
  ["separacion_ediciones", ["total_antes", "total_despues"]],
  ["comprobantes", ["subtotal", "igv", "total", "anticipo_deducido"]],
  ["proformas", ["subtotal", "igv", "total"]],
];

/** Las columnas de plata de Finanzas y de los fondos que vigila INV-17 (/chaos 2026-10-14, ADR-0362 fase 6). */
const COLUMNAS_DE_PLATA = [
  ["movimientos_dinero", ["monto", "comision"]],
  ["gastos", ["monto_total", "igv"]],
  ["compra_pagos", ["monto"]],
  ["gastos_viaje_ordenes", ["monto"]],
  ["rendiciones_fondo", ["arrastre", "entregado", "devuelto", "pagado", "gastos", "otros", "saldo", "efectivo", "faltante"]],
  ["rendicion_fondo_items", ["monto"]],
];

export const INVARIANTES = [
  {
    id: "INV-01",
    nombre: "stock_igual_a_movimientos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["variante_id", "ubicacion_id", "sububicacion_id"],
    dice: "`stock` es un snapshot derivado: debe ser exactamente lo que sale de sumar `movimientos` (la misma cuenta de `retail.recalcular_stock()`), por prenda, sede y sububicación, en cantidad y en apartado (principio 4).",
    sql: `
with rec as (
  select variante_id, ubicacion_id, sububicacion_id, sum(c) as c, sum(a) as a from (
    select variante_id, ubicacion_id, sububicacion_id, cantidad as c, 0 as a from retail.movimientos where tipo in ('entrada','ajuste')
    union all select variante_id, ubicacion_id, sububicacion_id, -cantidad, 0 from retail.movimientos where tipo in ('salida','traslado')
    union all select variante_id, ubicacion_destino_id, sububicacion_destino_id, cantidad, 0 from retail.movimientos where tipo = 'traslado'
    union all select variante_id, ubicacion_id, sububicacion_id, 0, cantidad from retail.movimientos where tipo = 'apartado'
    union all select variante_id, ubicacion_id, sububicacion_id, 0, -cantidad from retail.movimientos where tipo = 'liberacion_apartado'
  ) t group by 1, 2, 3
)
select coalesce(r.variante_id, s.variante_id) as variante_id,
       coalesce(r.ubicacion_id, s.ubicacion_id) as ubicacion_id,
       coalesce(r.sububicacion_id, s.sububicacion_id) as sububicacion_id,
       coalesce(s.cantidad, 0) as stock, coalesce(r.c, 0) as segun_movimientos,
       coalesce(s.cantidad_apartada, 0) as apartado_stock, coalesce(r.a, 0) as apartado_movimientos
  from rec r
  full join retail.stock s on s.variante_id = r.variante_id and s.ubicacion_id = r.ubicacion_id
                          and s.sububicacion_id is not distinct from r.sububicacion_id
 where coalesce(s.cantidad, 0) <> coalesce(r.c, 0) or coalesce(s.cantidad_apartada, 0) <> coalesce(r.a, 0)`,
    corrompe: `update retail.stock set cantidad = cantidad + 1 where ctid = (select ctid from retail.stock limit 1);`,
  },
  {
    id: "INV-02",
    nombre: "venta_cuadra_con_sus_pagos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["venta_id"],
    dice: "Una venta completada cobra exactamente lo que suman sus líneas: Σ `venta_items.subtotal` = Σ `venta_pagos.monto` (el redondeo es un pago más).",
    sql: `
select v.id as venta_id, v.ubicacion_id, round(coalesce(i.t, 0), 2) as lineas, round(coalesce(p.t, 0), 2) as pagos
  from retail.ventas v
  left join (select venta_id, sum(subtotal) as t from retail.venta_items group by 1) i on i.venta_id = v.id
  left join (select venta_id, sum(monto) as t from retail.venta_pagos group by 1) p on p.venta_id = v.id
 where v.estado = 'completada' and abs(coalesce(i.t, 0) - coalesce(p.t, 0)) > 0.011`,
    // `subtotal` es una columna generada (cantidad × (precio − descuento)): se rompe por el precio, no por ella.
    corrompe: `update retail.venta_items set precio_unitario = precio_unitario + 5 where ctid = (select ctid from retail.venta_items limit 1);`,
  },
  {
    id: "INV-03",
    nombre: "venta_descuenta_lo_que_vendio",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["venta_item_id"],
    dice: "Cada línea de una venta completada tiene salidas de stock por exactamente su cantidad: lo vendido y lo descontado no se separan (ni dobles ni faltantes).",
    sql: `
select i.id as venta_item_id, i.venta_id, i.variante_id, i.cantidad as vendido, coalesce(m.t, 0) as salido
  from retail.venta_items i
  join retail.ventas v on v.id = i.venta_id and v.estado = 'completada'
  left join (select venta_item_id, sum(cantidad) as t from retail.movimientos
              where tipo = 'salida' and venta_item_id is not null group by 1) m on m.venta_item_id = i.id
 where coalesce(m.t, 0) <> i.cantidad
   -- ADR-0379: una pieza de liquidación nunca estuvo en el stock, así que su línea no descuenta nada a propósito. Lo que la
   -- cuida es INV-13 (la pieza vendida cuadra con su línea), no esta.
   and not exists (select 1 from retail.piezas_liquidacion pl where pl.venta_item_id = i.id)
   -- ADR-0408 act. 10: la prenda de un pedido web se vende al quedar pagado y sale del stock recién al entregarla. Mientras su
   -- línea del pedido no se entrega, su línea de venta no tiene salida a propósito (con una, sí es violación). La cuida INV-18.
   and not (coalesce(m.t, 0) = 0
            and exists (select 1 from retail.pedido_web_lineas pwl where pwl.venta_item_id = i.id and pwl.estado <> 'entregada'))
   -- ADR-0179 y ADR-0334: la «Prenda sin registrar» se vende sin stock y espera en su cola; al regularizarla, la línea pasa a la
   -- prenda real con su salida. Mientras espera (pendiente) o si se cerró sin prenda al cerrar la cola de arranque de su sede, no tiene salida a
   -- propósito. Una línea sin salida que NO está en esa cola sí es violación. (Visto el 2026-11-09 por el vigía de producción,
   -- ADR-0632: eran 1.280 falsos positivos, 1.233 cerradas sin prenda y 47 pendientes; la base local no tiene ninguna.)
   and not (coalesce(m.t, 0) = 0
            and exists (select 1 from retail.prendas_por_regularizar pr
                         where pr.venta_item_id = i.id and pr.estado in ('pendiente', 'cerrada_sin_prenda')))`,
    // La corrupción le suma una unidad a una línea que esta invariante vigila y que HOY cuadra: de una venta completada, que no
    // es pieza de liquidación y cuyas salidas ya suman su cantidad. Como `cantidad > 0` (`venta_items_cantidad_check`), esa línea
    // tiene salidas, y las excepciones del pedido web y de la prenda por regularizar (solo valen sin salida) no la tapan.
    // Antes agarraba una línea cualquiera, y el 2026-12-07 la primera de la base local ya estaba rota (vendió 1, salieron 2):
    // con +1 quedaba 2 = 2 y el detector salía ciego sin estarlo. Sin una línea así, la corrupción no toca nada y es «sin datos».
    corrompe: `
update retail.venta_items set cantidad = cantidad + 1
 where ctid = (select i.ctid from retail.venta_items i
                 join retail.ventas v on v.id = i.venta_id and v.estado = 'completada'
                where not exists (select 1 from retail.piezas_liquidacion pl where pl.venta_item_id = i.id)
                  and i.cantidad = (select coalesce(sum(m.cantidad), 0) from retail.movimientos m
                                     where m.tipo = 'salida' and m.venta_item_id = i.id)
                limit 1);`,
  },
  {
    id: "INV-04",
    nombre: "venta_en_su_caja_y_su_hora",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["venta_id"],
    dice: "Toda venta cae en una caja de SU sede y dentro del tiempo en que esa caja estuvo abierta: nunca en la de otra sede ni en el día de ayer, ya contado y depositado.",
    sql: `
select v.id as venta_id, v.caja_id, v.ubicacion_id as sede_venta, c.ubicacion_id as sede_caja, v.created_at, c.abierta_en, c.cerrada_en
  from retail.ventas v
  left join retail.cajas c on c.id = v.caja_id
 where not coalesce(v.es_prueba, false)
   and (v.caja_id is null
        or c.ubicacion_id <> v.ubicacion_id
        or v.created_at < c.abierta_en - interval '2 seconds'
        or (c.cerrada_en is not null and v.created_at > c.cerrada_en + interval '2 seconds'))`,
    corrompe: `update retail.ventas set created_at = created_at - interval '400 days' where ctid = (select ctid from retail.ventas where caja_id is not null limit 1);`,
  },
  {
    id: "INV-05",
    nombre: "caja_cerrada_cuadra_su_diferencia",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["caja_id"],
    dice: "Una caja cerrada tiene fecha de cierre y monto contado, una abierta no tiene ninguno, y la diferencia es exactamente lo contado menos lo que el sistema esperaba.",
    sql: `
select id as caja_id, ubicacion_id, estado, cerrada_en, monto_cierre_sistema, monto_cierre_real, diferencia
  from retail.cajas
 where (estado = 'cerrada' and (cerrada_en is null or monto_cierre_real is null))
    or (estado = 'abierta' and (cerrada_en is not null or monto_cierre_real is not null))
    or (estado = 'cerrada' and monto_cierre_real is not null and monto_cierre_sistema is not null
        and abs(coalesce(diferencia, 0) - (monto_cierre_real - monto_cierre_sistema)) > 0.011)`,
    corrompe: `update retail.cajas set cerrada_en = null where ctid = (select ctid from retail.cajas where estado = 'cerrada' limit 1);`,
  },
  {
    id: "INV-06",
    nombre: "un_comprobante_por_venta",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["venta_id"],
    dice: "Una venta tiene a lo sumo un comprobante vivo (boleta o factura): dos significa que se cobró y se facturó dos veces. Los anulados y rechazados no cuentan; los anticipos de un apartado tampoco.",
    sql: `
select venta_id, count(*) as comprobantes, array_agg(serie || '-' || numero order by numero) as numeros
  from retail.comprobantes
 where venta_id is not null and tipo in ('boleta', 'factura')
   and estado not in ('anulado', 'rechazado') and not coalesce(es_anticipo, false)
 group by venta_id having count(*) > 1`,
    corrompe: `
create temp table _c on commit drop as select * from retail.comprobantes
 where venta_id is not null and tipo = 'boleta' and estado not in ('anulado', 'rechazado') and not coalesce(es_anticipo, false) limit 1;
update _c set id = gen_random_uuid(), numero = (select max(numero) + 1 from retail.comprobantes), token_cliente = gen_random_uuid();
insert into retail.comprobantes select * from _c;`,
  },
  {
    id: "INV-07",
    nombre: "comprobante_suma_lo_que_la_venta",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["comprobante_id"],
    dice: "El total de la boleta o factura es el de la venta que la originó: lo que SUNAT recibe es lo que la clienta pagó.",
    sql: `
select c.id as comprobante_id, c.venta_id, c.serie || '-' || c.numero as numero, c.total as comprobante, round(i.t, 2) as venta
  from retail.comprobantes c
  join (select venta_id, sum(subtotal) as t from retail.venta_items group by 1) i on i.venta_id = c.venta_id
 where c.tipo in ('boleta', 'factura') and c.estado not in ('anulado', 'rechazado')
   and not coalesce(c.es_anticipo, false) and coalesce(c.anticipo_deducido, 0) = 0
   and abs(c.total - i.t) > 0.011`,
    corrompe: `update retail.comprobantes set total = total + 5 where ctid = (select ctid from retail.comprobantes where tipo = 'boleta' and venta_id is not null and not coalesce(es_anticipo, false) limit 1);`,
  },
  {
    id: "INV-08",
    nombre: "lo_que_entra_por_un_traslado_salio_de_alguna_sede",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["transferencia_id", "variante_id"],
    // ADR-0404: contar de más ya no es una violación (queda como sobrante a revisar, fuera del stock). Lo imposible es que entre
    // al stock por un traslado más de lo que SALIÓ por él: lo enviado y, si un líder dijo «salió del origen», esa salida.
    dice: "Por un traslado no puede entrar a una sede más de una prenda que la que salió por él: sería stock que apareció sin salir de ninguna parte.",
    sql: `
with entro as (
  select tr.transferencia_id, m.variante_id, sum(m.cantidad) as q
    from retail.movimientos m join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
   where m.tipo = 'entrada'
   group by 1, 2
), salio as (
  select coalesce(ti.transferencia_id, trs.transferencia_id) as transferencia_id, m.variante_id, sum(m.cantidad) as q
    from retail.movimientos m
    left join retail.transferencia_items ti on ti.id = m.transferencia_item_id
    left join retail.transferencia_recepciones trs on trs.id = m.transferencia_recepcion_id
   where m.tipo = 'salida' and coalesce(ti.transferencia_id, trs.transferencia_id) is not null
   group by 1, 2
)
select e.transferencia_id, e.variante_id, coalesce(s.q, 0) as salio, e.q as entro
  from entro e left join salio s on s.transferencia_id = e.transferencia_id and s.variante_id = e.variante_id
 where e.q > coalesce(s.q, 0)`,
    corrompe: `insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, transferencia_recepcion_id)
select tr.variante_id, t.ubicacion_destino_id, coalesce(t.sububicacion_destino_id, retail.fn_sububicacion_por_defecto(t.ubicacion_destino_id, 'traslado_entrada')), 'entrada', 1000, 'traslado_entrada', tr.id
  from retail.transferencia_recepciones tr join retail.transferencias t on t.id = tr.transferencia_id limit 1;`,
  },
  {
    id: "INV-09",
    nombre: "asientos_cuadran",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["asiento"],
    dice: "El libro cuadra: ningún asiento tiene Σdebe distinto de Σhaber (usa `retail.fn_asientos_descuadrados`, la misma función que Finanzas).",
    // La función pregunta por el módulo «Reportes financieros» de la sesión: sin una cuenta, falla. Se mira como el líder del seed.
    comoLider: true,
    sql: `select asiento, regla, fecha, debe, haber, diferencia from retail.fn_asientos_descuadrados(date '2000-01-01', date '2100-01-01')`,
    sinAutoprueba: "los asientos se derivan de ventas y gastos con reglas propias: romperlos a mano sin tocar otra invariante no es posible aquí; se prueba con `pnpm pruebas:balance`",
  },
  {
    id: "INV-10",
    nombre: "movimiento_con_responsable",
    gravedad: 2,
    nivel: "cruzada",
    clave: ["movimiento_id"],
    dice: "Todo movimiento de stock se explica: lo firma una persona (`usuario_id`) o lo declara, en la misma operación, el proceso que lo hizo solo (`movimientos_automaticos`, ADR-0776). Uno sin persona y sin declarar no se puede explicar en el conteo del mes. Única excepción, por fecha: los conteos cerrados desde una terminal antes del 5 de octubre de 2026, cuando la base todavía los dejaba cerrar sin responsable.",
    sql: `
select m.id as movimiento_id, m.tipo, m.variante_id, m.ubicacion_id, m.cantidad, m.created_at
  from retail.movimientos m
 where m.usuario_id is null
   -- ADR-0776: lo que hizo el sistema solo lo declaró su propio proceso, en la operación que lo escribió. Nunca se deduce de la nota.
   and not exists (select 1 from retail.movimientos_automaticos a where a.movimiento_id = m.id)
   -- Historia cerrada: un conteo se podía cerrar desde una terminal sin elegir responsable (ADR-0280) hasta que la base empezó a poner a
   -- quien lo abrió (4 de octubre de 2026, ADR-0328 act. 15). El libro no se edita, así que esos se reconocen por su fecha.
   and not (m.tipo = 'ajuste' and m.motivo = 'conteo' and m.terminal_id is not null
            and m.created_at < timestamptz '2026-10-05 00:00:00-05')`,
    // Se agrega un movimiento sin persona, igual a uno firmado: el libro acepta filas nuevas; lo que no deja es editarlas ni borrarlas.
    corrompe: `insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
      select variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo from retail.movimientos
       where usuario_id is not null and tipo = 'salida' order by created_at desc limit 1;`,
  },
  {
    id: "INV-11",
    nombre: "sospecha_de_doble_cobro",
    gravedad: 2,
    nivel: "sospecha",
    clave: ["venta_a", "venta_b"],
    dice: "SOSPECHA (se confirma mirando): dos ventas de la misma sede y persona, con las mismas prendas, a menos de 10 segundos y con tokens distintos: el patrón de un doble clic que se coló.",
    sql: `
with firma as (
  select v.id, v.ubicacion_id, v.usuario_id, v.created_at,
         (select string_agg(i.variante_id::text || ':' || i.cantidad, ',' order by i.variante_id, i.cantidad)
            from retail.venta_items i where i.venta_id = v.id) as prendas
    from retail.ventas v where v.estado = 'completada'
)
select a.id as venta_a, b.id as venta_b, a.ubicacion_id, round(extract(epoch from b.created_at - a.created_at)::numeric, 1) as segundos
  from firma a
  join firma b on b.ubicacion_id = a.ubicacion_id and b.usuario_id is not distinct from a.usuario_id
              and b.id <> a.id and b.created_at >= a.created_at and b.created_at - a.created_at < interval '10 seconds'
              and b.prendas = a.prendas and (b.created_at > a.created_at or b.id > a.id)`,
    corrompe: `
create temp table _v on commit drop as select * from retail.ventas where estado = 'completada' order by created_at desc limit 1;
create temp table _i on commit drop as select i.* from retail.venta_items i where i.venta_id = (select id from _v);
update _v set id = gen_random_uuid(), token_cliente = gen_random_uuid(), created_at = created_at + interval '2 seconds';
update _i set venta_id = (select id from _v), id = gen_random_uuid();
insert into retail.ventas select * from _v;
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario, motivo_descuento, motivo_descuento_detalle, argumento_descuento, descuento_etiqueta_id, descuento_club_unitario)
select id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario, motivo_descuento, motivo_descuento_detalle, argumento_descuento, descuento_etiqueta_id, descuento_club_unitario from _i;`,
  },
  {
    id: "INV-12",
    nombre: "sospecha_de_movimiento_repetido",
    gravedad: 2,
    nivel: "sospecha",
    clave: ["movimiento_a", "movimiento_b"],
    dice: "SOSPECHA (se confirma mirando): dos movimientos idénticos (misma prenda, sede, tipo, cantidad y persona) a menos de 2 segundos y sin venta: el patrón de un «Guardar» pulsado dos veces en Ajustar, Recibir o Traslado.",
    sql: `
select a.id as movimiento_a, b.id as movimiento_b, a.tipo, a.variante_id, a.cantidad, a.ubicacion_id,
       round(extract(epoch from b.created_at - a.created_at)::numeric, 2) as segundos
  from retail.movimientos a
  join retail.movimientos b on b.id <> a.id and b.variante_id = a.variante_id and b.ubicacion_id = a.ubicacion_id
                           and b.sububicacion_id is not distinct from a.sububicacion_id and b.tipo = a.tipo
                           and b.cantidad = a.cantidad and b.usuario_id is not distinct from a.usuario_id
                           and b.created_at >= a.created_at and b.created_at - a.created_at < interval '2 seconds'
                           and (b.created_at > a.created_at or b.id > a.id)
 where a.venta_item_id is null and b.venta_item_id is null
   and a.transferencia_item_id is null and a.compra_item_id is null and a.produccion_id is null`,
    sinAutoprueba: "`movimientos` es un libro inmutable a propósito (dos disparadores ENABLE ALWAYS): no se inserta ni siquiera una copia sin apagarlos, y eso es justo lo que no se hace aquí; se cubre con el ataque DC-03 en el navegador",
  },
  {
    id: "INV-13",
    nombre: "pieza_de_liquidacion_cuadra",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["pieza_id"],
    dice: "Una pieza de liquidación (ADR-0379) a la venta tiene UNA etiqueta que la caja acepta, y una vendida apunta a una línea de una venta completada, de una sola unidad, cobrada al precio de su etiqueta: nunca vendida dos veces, ni vendida en una venta anulada, ni a otro precio.",
    sql: `
select p.id as pieza_id, p.estado, p.precio, vi.precio_unitario, vi.cantidad, v.estado as venta_estado,
       (select count(*) from retail.piezas_liquidacion_etiquetas e where e.pieza_id = p.id and e.vigente) as vigentes
  from retail.piezas_liquidacion p
  left join retail.venta_items vi on vi.id = p.venta_item_id
  left join retail.ventas v on v.id = vi.venta_id
 where (p.estado = 'disponible' and (select count(*) from retail.piezas_liquidacion_etiquetas e where e.pieza_id = p.id and e.vigente) <> 1)
    or (p.estado = 'vendida' and (v.estado is distinct from 'completada' or vi.cantidad <> 1 or vi.precio_unitario <> p.precio
                                  or vi.descuento_unitario <> 0))
    or (p.estado <> 'disponible' and exists (select 1 from retail.piezas_liquidacion_etiquetas e where e.pieza_id = p.id and e.vigente and p.estado = 'retirada'))`,
    corrompe: `update retail.piezas_liquidacion_etiquetas set vigente = false where ctid = (select e.ctid from retail.piezas_liquidacion_etiquetas e join retail.piezas_liquidacion p on p.id = e.pieza_id where e.vigente and p.estado = 'disponible' limit 1);`,
  },
  {
    id: "INV-14",
    nombre: "compra_anulada_sin_mercaderia",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["compra_id"],
    dice: "Una factura de proveedor anulada no tiene mercadería ingresada: `anular_compra` lo prohíbe («dejaría stock o dinero sin respaldo»). Si la tiene, hay prendas en el stock que ya no le deben nada a nadie. La mercadería entra por dos caminos: recibida contra la factura (los movimientos de sus líneas) o, en una compra de «Mis compras», recibida ANTES de que existiera el comprobante (`compra_item_recibido_antes`, sin movimiento en la línea). Nació de /chaos 2026-10-13 (recibir y anular a la vez: las dos pasaban); el segundo camino, de la auditoría del 2026-11-28 (N.º 9).",
    sql: `
select c.id as compra_id, c.serie || '-' || c.numero as factura, sum(x.cantidad) as unidades_ingresadas
  from retail.compras c
  join retail.compra_items ci on ci.compra_id = c.id
  join (select m.compra_item_id, m.cantidad from retail.movimientos m where m.compra_item_id is not null
        union all
        select a.compra_item_id, a.cantidad from retail.compra_item_recibido_antes a) x on x.compra_item_id = ci.id
 where c.estado = 'anulada'
 group by c.id, c.serie, c.numero`,
    corrompe: `update retail.compras set estado = 'anulada', motivo_anulacion = 'autoprueba chaos', anulada_at = now()
 where ctid = (select c.ctid from retail.compras c where c.estado = 'vigente'
                and exists (select 1 from retail.compra_items ci join retail.movimientos m on m.compra_item_id = ci.id where ci.compra_id = c.id) limit 1);`,
  },
  {
    id: "INV-15",
    nombre: "caja_abierta_con_efectivo",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["caja_id"],
    dice: "Una caja abierta nunca espera menos de cero en el cajón: no se puede sacar plata que no está (egresos, reembolsos, vueltos de un cambio, ventas anuladas). Se calcula con `fn_calcular_esperado_caja`, la misma cuenta que usa `cerrar_caja`. Nació de /chaos 2026-10-13.",
    sql: `
select c.id as caja_id, c.ubicacion_id, e.esperado
  from retail.cajas c
  cross join lateral retail.fn_calcular_esperado_caja(c.id) e
 where c.estado = 'abierta' and e.esperado < 0`,
    // Un ingreso de una caja abierta pasa a ser un egreso enorme: el esperado cae bajo cero. Es un UPDATE, que el candado
    // de la base (un disparador al insertar) no mira: así se prueba el detector y no el candado.
    corrompe: `update retail.caja_movimientos set tipo = 'egreso', monto = monto + 1000000
 where ctid = (select m.ctid from retail.caja_movimientos m join retail.cajas c on c.id = m.caja_id where c.estado = 'abierta' limit 1);`,
  },
  {
    id: "INV-16",
    nombre: "montos_de_ventas_finitos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["tabla", "fila_id"],
    dice: "Ningún monto de Ventas o de Caja es `NaN` ni infinito. En Postgres `'NaN'::numeric` es mayor que cualquier número y `'Infinity'` también existe: los dos pasan los CHECK `>= 0` y, una vez dentro, cualquier suma que los toque (el esperado de la caja, el total del día) se rompe. Nació de /chaos 2026-10-13.",
    sql: COLUMNAS_DE_DINERO.map(([tabla, columnas]) =>
      `select '${tabla}' as tabla, id::text as fila_id, '${columnas.join(",")}' as columnas from retail.${tabla} where ${columnas.map((c) => `abs(${c}) >= 'Infinity'`).join(" or ")}`
    ).join("\nunion all\n"),
    // El candado de la base (`venta_pagos_montos_finitos`) se quita dentro de la transacción revertida: sin eso, la
    // corrupción misma rebota y no se puede probar que el detector la ve.
    corrompe: `alter table retail.venta_pagos drop constraint if exists venta_pagos_montos_finitos;
update retail.venta_pagos set monto = 'NaN' where ctid = (select ctid from retail.venta_pagos limit 1);`,
  },
  {
    id: "INV-17",
    nombre: "montos_de_plata_finitos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["tabla", "fila_id"],
    dice: "Ningún monto de la plata de Finanzas o de un fondo (movimientos de dinero, gastos, pagos a proveedores, el reparto de un gasto del viaje, las rendiciones) es `NaN` ni infinito. Un NaN pasa el CHECK `> 0` y, una vez dentro, deja en NaN el saldo del fondo, la caja de origen y el Diario. Nació de /chaos 2026-10-14 (fase 6).",
    sql: COLUMNAS_DE_PLATA.map(([tabla, columnas]) =>
      `select '${tabla}' as tabla, ${tabla === "gastos_viaje_ordenes" ? "gasto_id" : tabla === "rendicion_fondo_items" ? "rendicion_id || ':' || clave" : "id"}::text as fila_id, '${columnas.join(",")}' as columnas from retail.${tabla} where ${columnas.map((c) => `abs(${c}) >= 'Infinity'`).join(" or ")}`
    ).join("\nunion all\n"),
    // El candado de la base (`movimientos_dinero_montos_finitos`) se quita dentro de la transacción revertida: sin eso, la corrupción
    // misma rebota y no se puede probar que el detector la ve.
    corrompe: `alter table retail.movimientos_dinero drop constraint if exists movimientos_dinero_montos_finitos;
set local session_replication_role = replica;
update retail.movimientos_dinero set monto = 'NaN' where ctid = (select ctid from retail.movimientos_dinero limit 1);`,
  },
  {
    id: "INV-18",
    nombre: "pedido_web_cuadra_con_su_venta",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["pedido_id", "problema"],
    dice: "Un pedido web pagado o entregado tiene UNA venta (ADR-0408 act. 10): una línea de venta por prenda no quitada, cobrada con un solo «anticipo» por el total, con su boleta; y cada prenda sale del stock al entregarse, nunca antes (una salida por prenda entregada, ninguna por la que todavía espera). Un pedido sin pagar no tiene venta. Uno anulado DESPUÉS de pagarse (20261015114000) conserva su venta, ANULADA entera, se le devolvió todo y su boleta no quedó viva ante SUNAT sin su nota de crédito.",
    sql: `
select w.id as pedido_id, w.codigo, w.estado, 'venta' as problema
  from retail.pedidos_web w
 where (w.estado in ('pagado', 'entregado') or (w.estado = 'anulado' and w.pagado_en is not null)) <> (w.venta_id is not null)
union all
select w.id, w.codigo, w.estado, 'lineas'
  from retail.pedidos_web w
 where w.venta_id is not null
   and (exists (select 1 from retail.pedido_web_lineas l
                 where l.pedido_id = w.id and l.estado <> 'quitada'
                   and not exists (select 1 from retail.venta_items vi
                                    where vi.id = l.venta_item_id and vi.venta_id = w.venta_id and vi.variante_id = l.variante_id
                                      and vi.cantidad = 1 and vi.precio_unitario = l.precio_lista and vi.descuento_unitario = l.descuento))
        or exists (select 1 from retail.venta_items vi where vi.venta_id = w.venta_id
                    and not exists (select 1 from retail.pedido_web_lineas l where l.pedido_id = w.id and l.venta_item_id = vi.id)))
union all
select w.id, w.codigo, w.estado, 'cobro'
  from retail.pedidos_web w
 where w.venta_id is not null
   and coalesce((select string_agg(vp.metodo || ':' || vp.monto, ',') from retail.venta_pagos vp where vp.venta_id = w.venta_id), '')
       <> 'anticipo:' || w.total
union all
select w.id, w.codigo, w.estado, 'boleta'
  from retail.pedidos_web w
 where w.venta_id is not null
   and not exists (select 1 from retail.comprobantes c where c.venta_id = w.venta_id and c.tipo in ('boleta', 'factura'))
union all
select w.id, w.codigo, w.estado, 'salida'
  from retail.pedidos_web w
  join retail.pedido_web_lineas l on l.pedido_id = w.id and l.venta_item_id is not null
 where coalesce((select sum(m.cantidad) from retail.movimientos m where m.venta_item_id = l.venta_item_id and m.tipo = 'salida'), 0)
       <> case when l.estado = 'entregada' then 1 else 0 end
union all
select w.id, w.codigo, w.estado, 'entrega'
  from retail.pedidos_web w
 where w.estado = 'entregado'
   and exists (select 1 from retail.pedido_web_lineas l where l.pedido_id = w.id and l.estado not in ('quitada', 'entregada'))
union all
-- Anulado después de pagarse: su venta anulada entera (cada línea con su anulación), nada sin devolver y la boleta sin quedar viva.
select w.id, w.codigo, w.estado, 'anulacion'
  from retail.pedidos_web w
  join retail.ventas v on v.id = w.venta_id
 where w.estado = 'anulado' and w.pagado_en is not null
   and (v.estado <> 'anulada' or w.pagado <> 0
        or exists (select 1 from retail.venta_items vi where vi.venta_id = v.id
                    and not exists (select 1 from retail.venta_anulacion_items ai where ai.venta_item_id = vi.id))
        or exists (select 1 from retail.comprobantes c where c.venta_id = v.id and c.tipo in ('boleta', 'factura')
                    and (c.estado in ('pendiente', 'pendiente_reintento', 'enviado')
                         or (c.estado = 'aceptado' and not exists (select 1 from retail.comprobantes n
                                                                   where n.comprobante_original_id = c.id and n.tipo = 'nota_credito')))))`,
    // Los disparadores del pedido rechazan este cambio: se apagan SOLO dentro de la transacción revertida (como INV-17).
    corrompe: `set local session_replication_role = replica;
update retail.pedido_web_lineas set venta_item_id = null where ctid = (select ctid from retail.pedido_web_lineas where venta_item_id is not null limit 1);`,
  },
  {
    id: "INV-19",
    nombre: "la_plata_de_nos_debe_cuadra",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["fila_id", "problema"],
    dice: "La plata de «Nos debe» (ADR-0362, fase 5b) cuadra entre tablas: el documento interno por lo que no llegó cierra sus prendas en el comprobante y el de lo devuelto por llegar dañado no cierra nada (sí llegaron), cada uno de la deuda que le corresponde; un «Depositó» devuelve exactamente lo que su documento dejó a favor (ni más ni menos: lo demás sería saldo a favor fantasma o un reembolso de más); y la nota de crédito del proveedor (07) dice lo mismo que los documentos internos que respalda, todos de su comprobante. Nació de /chaos 2026-10-15 (fase 5b).",
    sql: `
select n.id::text as fila_id, n.serie_numero, 'documento_y_cierre' as problema
  from retail.compra_notas_credito n
 where n.interna
   and ((n.motivo = 'devolucion') <> (n.cierre_id is null)
        or exists (select 1 from retail.proveedor_deuda_resoluciones r join retail.despacho_diferencias x on x.id = r.diferencia_id
                    where r.nota_credito_id = n.id and (x.causa = 'devuelta') <> (n.motivo = 'devolucion')))
union all
select r.id::text, n.serie_numero, 'deposito'
  from retail.proveedor_deuda_resoluciones r
  join retail.compra_notas_credito n on n.id = r.nota_credito_id
 where r.forma = 'deposito'
   and coalesce((select sum(k.monto) from retail.proveedor_creditos k where k.nota_credito_id = n.id and k.tipo = 'reembolso'), 0)
       <> coalesce((select sum(k.monto) from retail.proveedor_creditos k where k.nota_credito_id = n.id and k.tipo = 'nota_credito'), 0)
union all
select p.id::text, p.serie_numero, 'nota_proveedor'
  from retail.compra_notas_proveedor p
  left join lateral (select sum(n.monto) as monto, sum(n.igv) as igv
                       from retail.compra_notas_proveedor_documentos d
                       join retail.compra_notas_credito n on n.id = d.nota_credito_id
                      where d.nota_proveedor_id = p.id) s on true
 where p.monto is distinct from s.monto or p.igv is distinct from s.igv
    or exists (select 1 from retail.compra_notas_proveedor_documentos d join retail.compra_notas_credito n on n.id = d.nota_credito_id
                where d.nota_proveedor_id = p.id and (not n.interna or n.compra_id <> p.compra_id))`,
    // Las notas no se editan (`compra_notas_credito_inmutables`): el disparador se apaga SOLO dentro de la transacción revertida.
    corrompe: `set local session_replication_role = replica;
update retail.compra_notas_credito set cierre_id = null where ctid = (select ctid from retail.compra_notas_credito where interna and motivo = 'faltante' limit 1);`,
  },
  {
    id: "INV-20",
    nombre: "lo_devuelto_cuadra_con_su_prenda",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["diferencia_id", "problema"],
    dice: "Cada deuda «devuelta» (lo que se le devolvió al proveedor por llegar dañado, ADR-0362 fase 5b, actividad 6a) tiene su prenda de la cuarentena marcada «devuelta al proveedor» a ESE proveedor y por la misma cantidad, con su salida de la cuarentena sin `compra_item_id` (si lo llevara, el comprobante la contaría como recibida otra vez). Si no, la deuda cobra prendas que siguen en la cuarentena, o a otro proveedor. Nació de /chaos 2026-10-15 (fase 5b).",
    sql: `
select x.id::text as diferencia_id, coalesce(pd.estado, 'sin prenda') as estado, 'prenda' as problema
  from retail.despacho_diferencias x
  left join retail.prendas_danadas pd on pd.id = x.prenda_danada_id
 where x.causa = 'devuelta'
   and (pd.id is null or pd.estado <> 'devuelta_proveedor' or pd.proveedor_id is distinct from x.proveedor_id or pd.cantidad <> x.cantidad
        or not exists (select 1 from retail.movimientos m
                        where m.id = pd.movimiento_salida_id and m.tipo = 'salida' and m.motivo = 'cuarentena_devuelta_proveedor'
                          and m.compra_item_id is null and m.cantidad = pd.cantidad))`,
    // Lo recibido no se cambia (`despacho_diferencias_fija`): el disparador se apaga SOLO dentro de la transacción revertida.
    corrompe: `set local session_replication_role = replica;
update retail.despacho_diferencias set cantidad = cantidad + 1 where ctid = (select ctid from retail.despacho_diferencias where causa = 'devuelta' limit 1);`,
  },
  {
    id: "INV-21",
    nombre: "caja_cerrada_cuadra_su_fondo",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["caja_id"],
    dice: "Una caja cerrada real cumple contado = fondo que deja + trasladado (ADR-0186: el fondo se calcula, nunca se escribe). Si no, el cajón de esa noche sale inflado o desinflado, la apertura del día siguiente «falta» o «sobra» contra un esperado que nunca existió, y el Diario lo asienta como pérdida. Nació de la auditoría de Finanzas 2026-10-16 (G01): un traslado regularizado a mano sin tocar el fondo dejó S/ 700 de falso faltante en Trujillo. Desde `20261016211000` un candado diferido lo impide; esta invariante vigila lo que ya estaba o lo que se cuele por una puerta nueva.",
    sql: `
select c.id as caja_id, c.ubicacion_id, c.monto_cierre_real, c.monto_fondo,
       coalesce((select sum(t.monto) from retail.caja_traslados t where t.caja_id = c.id), 0) as trasladado
  from retail.cajas c
 where c.estado = 'cerrada' and not c.es_prueba and c.monto_fondo is not null and c.monto_cierre_real is not null
   and abs(c.monto_fondo + coalesce((select sum(t.monto) from retail.caja_traslados t where t.caja_id = c.id), 0) - c.monto_cierre_real) >= 0.005`,
    // El candado diferido (`trg_cajas_cuadra_su_fondo`) rebotaría la corrupción al confirmar: dentro de la transacción revertida se
    // desactivan los disparadores de usuario, y sin eso no se podría probar que el detector la ve.
    corrompe: `set local session_replication_role = replica;
update retail.cajas set monto_fondo = monto_fondo + 700 where ctid = (select ctid from retail.cajas where estado = 'cerrada' and not es_prueba and monto_fondo is not null limit 1);`,
  },
  {
    id: "INV-22",
    nombre: "cambio_por_varias_cuadra",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["cambio_id"],
    dice: "Un cambio de una prenda por VARIAS cuadra en las tres cosas que lo definen (ADR-0470): su diferencia es el valor de todo lo que se llevó menos lo que la clienta pagó por lo que devolvió; las unidades que salieron del piso son las que dice su lista de prendas; y las que volvieron son las que se devolvieron. Si no, la caja o la cuenta de Izipay cobraron una cifra y el stock movió otra. `registrar_cambio_varias` lo guarda todo junto; esto vigila lo que se cuele por otra puerta o un arreglo a mano. Nació del cambio del body por dos Top Rib (B005-000670, 2026-10-21), que se había registrado como un cambio uno por uno y una venta aparte. La diferencia solo se compara cuando nada de lo que se llevó es del MISMO modelo que lo devuelto: esas unidades conservan su descuento (ADR-0655) y la lista guarda su precio de lista, así que la cuenta no se puede rehacer desde aquí (un cambio así con diferencia lo cuadra INV-30 contra su comprobante nuevo).",
    // ADR-0655: con el mismo modelo, `registrar_cambio_varias` cobra esas unidades a lo pagado por la devuelta (`fn_precio_mismo_modelo`, con
    // los precios de ESE día) pero anota en `cambio_salidas` el precio de lista. Comparar la diferencia ahí era un falso positivo de gravedad 1
    // en cada cambio así (visto en la revisión de ADR-0671). Las unidades se siguen comparando siempre.
    sql: `
select c.id as cambio_id, c.diferencia,
       round(sum(s.precio_unitario * s.cantidad) - (vi.precio_unitario - vi.descuento_unitario) * c.cantidad, 2) as diferencia_esperada,
       bool_or(vs.producto_id = vo.producto_id) as con_mismo_modelo,
       sum(s.cantidad) as unidades_anotadas,
       (select coalesce(sum(m.cantidad), 0) from retail.movimientos m where m.cambio_id = c.id and m.tipo = 'salida') as unidades_que_salieron,
       c.cantidad as unidades_devueltas,
       (select coalesce(sum(m.cantidad), 0) from retail.movimientos m where m.cambio_id = c.id and m.tipo = 'entrada') as unidades_que_volvieron
  from retail.cambios c
  join retail.venta_items vi on vi.id = c.venta_item_id
  join retail.variantes vo on vo.id = vi.variante_id
  join retail.cambio_salidas s on s.cambio_id = c.id
  join retail.variantes vs on vs.id = s.variante_id
 group by c.id, c.diferencia, c.cantidad, vi.precio_unitario, vi.descuento_unitario
having (c.diferencia <> round(sum(s.precio_unitario * s.cantidad) - (vi.precio_unitario - vi.descuento_unitario) * c.cantidad, 2)
        and not bool_or(vs.producto_id = vo.producto_id))
    or sum(s.cantidad) <> (select coalesce(sum(m.cantidad), 0) from retail.movimientos m where m.cambio_id = c.id and m.tipo = 'salida')
    or c.cantidad <> (select coalesce(sum(m.cantidad), 0) from retail.movimientos m where m.cambio_id = c.id and m.tipo = 'entrada')`,
    // La diferencia de un cambio por varias deja de ser la que sale de sus prendas: un arreglo a mano que la "corrige" sin tocar la lista.
    // En uno sin el mismo modelo: en el otro la diferencia no se compara (ADR-0655).
    corrompe: `update retail.cambios set diferencia = diferencia + 5
 where ctid = (select c.ctid from retail.cambios c
                where exists (select 1 from retail.cambio_salidas s where s.cambio_id = c.id)
                  and not exists (select 1 from retail.cambio_salidas s
                                    join retail.variantes vs on vs.id = s.variante_id
                                    join retail.venta_items vi on vi.id = c.venta_item_id
                                    join retail.variantes vo on vo.id = vi.variante_id
                                   where s.cambio_id = c.id and vs.producto_id = vo.producto_id)
                limit 1);`,
  },
  {
    id: "INV-23",
    nombre: "stock_por_dueno_cuadra",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["variante_id", "ubicacion_id", "sububicacion_id", "motivo"],
    dice: "En una sede donde operan dos empresas (Lima), lo de CLAURE (`stock_dueno`) nunca pasa del stock de su fila, ni lo apartado de lo apartado, y no hay reparto por dueño donde operan una sola empresa (ADR-0542: CAYLA es el resto, así que este es el único descuadre posible).",
    sql: `select variante_id, ubicacion_id, sububicacion_id, motivo from retail.fn_stock_dueno_descuadres()`,
    corrompe: `insert into retail.stock_dueno (variante_id, ubicacion_id, sububicacion_id, empresa_id, cantidad)
select variante_id, ubicacion_id, sububicacion_id, 'c1a07e00-0000-4000-8000-000000000002', cantidad + 5 from retail.stock where cantidad > 0 limit 1;`,
  },
  {
    id: "INV-24",
    nombre: "copias_del_color_iguales_a_su_tela",
    gravedad: 2,
    nivel: "cruzada",
    clave: ["insumo_id"],
    dice: "Cada color de una tela (un insumo con `material_id`, ADR-0554) es el reflejo de su tela: mismo tipo y unidad (una tela siempre en metros), mismo tejido, misma merma, el código «código de la tela-código del color» y un nombre que empieza por el de la ficha MÁS SU MEDIDA si la tiene (ADR-0580: el disparador compone «Botón nácar 18 L · Negro», y sin contar la medida esta invariante gritaba en cada avío y se volvía ciega para un descuadre de verdad). Si no, la orden pide una merma que la tela ya no tiene, el plan sugiere el tejido equivocado o dos colores de una misma tela se llaman distinto. Un disparador las copia en cada guardado; esto vigila lo que se cuele por un camino que lo salte (un arreglo a mano con los disparadores apagados, o una migración). El nombre se compara solo hasta el de la tela: el color puede haberse renombrado en Catálogo y el insumo no se entera hasta que se guarda su tela (se corrige guardándola desde «Editar tela»).",
    sql: `
select i.id as insumo_id, i.codigo, i.nombre, m.codigo as tela_codigo, m.nombre as tela,
       i.tipo as tipo_del_color, m.tipo as tipo_de_la_tela, i.unidad_medida as unidad_del_color, m.unidad_medida as unidad_de_la_tela,
       i.tejido_id as tejido_del_color, m.tejido_id as tejido_de_la_tela, i.merma_pct as merma_del_color, m.merma_pct as merma_de_la_tela
  from retail.insumos i
  join retail.materiales m on m.id = i.material_id
 where i.tipo is distinct from m.tipo
    or i.unidad_medida is distinct from m.unidad_medida
    or i.tejido_id is distinct from m.tejido_id
    or i.merma_pct is distinct from m.merma_pct
    or i.codigo is distinct from m.codigo || coalesce('-' || i.color_codigo, '')
    or not (i.nombre = m.nombre
         or i.nombre = m.nombre || coalesce(' ' || retail.fn_medida_texto(m.medida_valor, m.medida_unidad), '')
         or starts_with(i.nombre, m.nombre || coalesce(' ' || retail.fn_medida_texto(m.medida_valor, m.medida_unidad), '') || ' · '))`,
    // El disparador `insumos_copias_de_la_tela` (BEFORE) las volvería a copiar: dentro de la transacción revertida se apagan los disparadores de usuario, y sin eso no se podría probar que el detector lo ve.
    corrompe: `set local session_replication_role = replica;
update retail.insumos set merma_pct = case when merma_pct < 0.4 then merma_pct + 0.05 else merma_pct - 0.05 end
 where ctid = (select ctid from retail.insumos where material_id is not null limit 1);`,
  },
  {
    id: "INV-25",
    nombre: "color_retirado_sin_tela_guardada",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["insumo_id", "ubicacion_id", "motivo"],
    dice: "Un color de tela retirado (`archivado_at`, «Retirar color», ADR-0554) no guarda tela: ni saldo distinto de cero en ninguna sede, ni un lote que haya entrado DESPUÉS de retirarlo. Si lo tuviera, serían metros que el libro de movimientos sigue contando (y suman al capital en insumos) pero que ninguna lista muestra: stock fantasma. `retirar_color_de_material` se niega con saldo y un disparador en `insumo_lotes` rechaza el ingreso a un retirado; esto vigila lo que se cuele por un camino que los salte (un arreglo a mano, una migración, una función nueva que escriba el libro sin pasar por el lote).",
    sql: `
select i.id as insumo_id, i.codigo, i.archivado_at, s.ubicacion_id, s.fisico as cantidad, 'saldo' as motivo
  from retail.insumos i
  join retail.v_insumo_saldos s on s.insumo_id = i.id
 where i.material_id is not null and i.archivado_at is not null and s.fisico <> 0
union all
select i.id, i.codigo, i.archivado_at, l.ubicacion_id, l.cantidad_ingresada, 'lote_posterior'
  from retail.insumos i
  join retail.insumo_lotes l on l.insumo_id = i.id
 where i.material_id is not null and i.archivado_at is not null and l.created_at > i.archivado_at`,
    // Retirar un color que SÍ tiene saldo: lo que la función y el disparador impiden, hecho por la puerta de atrás (un UPDATE directo, que la política de líder permite).
    corrompe: `update retail.insumos set archivado_at = now()
 where ctid = (select i.ctid from retail.insumos i join retail.v_insumo_saldos s on s.insumo_id = i.id where i.material_id is not null and i.archivado_at is null and s.fisico <> 0 limit 1);`,
  },
  {
    id: "INV-26",
    nombre: "lote_de_insumo_cuadra_con_su_libro",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["lote_id"],
    dice: "La cantidad de cada lote de insumo es lo que su `compra` y sus `ajuste` suman en el libro de movimientos (ADR-0570: corregir o eliminar un ingreso cambia el lote Y deja el par «deshago + anoto» en el libro). Si no coinciden, el saldo del color que muestra la orden (la suma del libro) y el que descuenta el PEPS (la cantidad del lote) dicen cosas distintas: tela que se ve y no se puede cortar, o tela que se corta y no se ve.",
    sql: `
select l.id as lote_id, l.insumo_id, l.ubicacion_id, l.cantidad_ingresada as cantidad_del_lote, coalesce(m.suma, 0) as suma_del_libro
  from retail.insumo_lotes l
  left join lateral (
    select sum(x.cantidad) as suma from retail.movimientos_insumo x where x.insumo_lote_id = l.id and x.tipo in ('compra', 'ajuste')
  ) m on true
 where l.cantidad_ingresada <> coalesce(m.suma, 0)`,
    // Un lote cuya cantidad se toca por la puerta de atrás (un UPDATE directo, sin el par en el libro): lo que `corregir_ingreso_insumo` nunca hace.
    corrompe: `update retail.insumo_lotes set cantidad_ingresada = cantidad_ingresada + 1
 where ctid = (select ctid from retail.insumo_lotes where anulado_at is null limit 1);`,
  },
  {
    id: "INV-27",
    nombre: "compra_anulada_sin_pagos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["compra_id"],
    dice: "Una factura de proveedor anulada no tiene pagos: `anular_compra` lo prohíbe, porque la plata saldría del banco sin una deuda que la respalde (tarea 36 de «Las 36»).",
    sql: `
select c.id as compra_id, c.serie || '-' || c.numero as factura, sum(p.monto) as pagado
  from retail.compras c
  join retail.compra_pagos p on p.compra_id = c.id
 where c.estado = 'anulada'
 group by c.id, c.serie, c.numero`,
    corrompe: `update retail.compras set estado = 'anulada', motivo_anulacion = 'autoprueba chaos', anulada_at = now()
 where ctid = (select c.ctid from retail.compras c where c.estado = 'vigente'
                and exists (select 1 from retail.compra_pagos p where p.compra_id = c.id) limit 1);`,
  },
  {
    id: "INV-28",
    nombre: "compra_pagado_igual_a_sus_pagos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["compra_id"],
    dice: "Lo que una factura vigente dice que tiene pagado es la suma de sus pagos. Si no, Por pagar y el banco cuentan dos historias de la misma deuda (tarea 36 de «Las 36»).",
    sql: `
select c.id as compra_id, c.serie || '-' || c.numero as factura, c.pagado, coalesce(sum(p.monto), 0) as suma_pagos
  from retail.compras c
  left join retail.compra_pagos p on p.compra_id = c.id
 where c.estado = 'vigente'
 group by c.id, c.serie, c.numero, c.pagado
having c.pagado <> coalesce(sum(p.monto), 0)`,
    corrompe: `update retail.compra_pagos set monto = monto + 1
 where ctid = (select p.ctid from retail.compra_pagos p join retail.compras c on c.id = p.compra_id where c.estado = 'vigente' limit 1);`,
  },
  {
    id: "INV-29",
    nombre: "foto_del_diario_igual_al_vivo",
    gravedad: 2,
    nivel: "cruzada",
    clave: ["mes"],
    dice: "La foto de un mes que el diario da por vigente es el diario de ese mes armado en vivo (ADR-0633). Si no, alguna tabla que alimenta el diario cambió sin vencer la foto (hay que sumarla a la vigilancia) o alguien tocó una línea de la foto.",
    sql: `select mes, guardada, viva from retail.fn_fotos_del_diario_distintas()`,
    // Toma la foto del mes pasado como el trabajo programado, la da por vigente y le agrega una línea que el diario no tiene.
    corrompe: `select set_config('request.jwt.claim.role', 'service_role', true);
select count(*) as foto_tomada from (select retail.tomar_foto_diario((date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date)) x;
select set_config('request.jwt.claim.role', '', true);
delete from retail.diario_vencido_marcas;
insert into retail.diario_foto_lineas (mes, fecha, asiento, regla, cuenta, debe, haber, glosa)
  values ((date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date, (date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date, 'corrompida', 'chaos', '99', 1, 0, 'línea que el diario no tiene');`,
  },
  {
    id: "INV-30",
    nombre: "cambio_con_diferencia_tiene_sus_documentos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["cambio_id", "problema"],
    dice: "Un cambio con diferencia de precio deja ante SUNAT lo que de verdad pasó (ADR-0671): su comprobante nuevo vivo (uno rechazado tiene un día para corregirse), que menos lo que el cliente pagó por lo devuelto da la diferencia que cobró o devolvió la caja, y su nota de crédito por exactamente lo pagado (emitida, o «por emitir» mientras la original no está aceptada). Y el par no queda roto: uno aceptado y el otro rechazado, anulado o liberado, o una nota que lleva más de un día esperando a una original ya aceptada, o a una que ya no se puede aceptar, o una nota ya emitida sobre una original que quedó anulada, liberada o con la baja en trámite (iría a SUNAT sobre una boleta dada de baja). Si no, el IGV del mes sale de más o de menos sin que nadie lo vea: INV-06 e INV-07 miran por venta, y estos documentos cuelgan del cambio. Solo desde el corte (`fn_cambios_con_documentos_desde`): los cambios de antes no se regularizan. Un mismo cambio puede salir con dos problemas (un comprobante nuevo anulado con su nota aceptada es los dos). Una TANDA (ADR-0747: varias prendas que trae el cliente de una misma boleta, con una sola cuenta) cuelga sus documentos del primer cambio, así que se mira como un conjunto: la suma de las diferencias de todos sus cambios y lo pagado por todas sus prendas; los demás cambios de la tanda no llevan documentos propios.",
    // La original es la de `fn_original_del_cambio`, la MISMA que eligió la emisión (nunca un anticipo). «Hace más de un día» se cuenta
    // desde lo último entre el cambio y el primer envío de la original: `comprobantes` no guarda cuándo la aceptó SUNAT, y el barrido corre
    // cada pocos minutos, así que una original aceptada justo antes del vigía (tras un rechazo corregido) es lo único que podría gritar de
    // más, y se retira sola en la corrida siguiente. Un comprobante nuevo rechazado (que INV-06 tampoco da por vivo) grita al día de
    // emitido: hasta que se corrija, lo que se llevó el cliente no tiene documento, aunque su nota siga por emitir. El corte va como
    // subconsulta: la función es security definer (no se incrusta) y así corre una sola vez, no una por cambio.
    sql: `
with cb as (
  select c.id as cambio_id, g.diferencia, g.pagado,
         o.tipo as original_tipo, o.estado as original_estado
    from retail.cambios c
    join retail.venta_items vi on vi.id = c.venta_item_id
    join retail.ventas v on v.id = vi.venta_id
    -- ADR-0747: una tanda cuelga sus documentos del primer cambio (el que no tiene tanda_id): se mira el conjunto, la suma de las
    -- diferencias y de lo pagado por todas sus prendas. Un cambio de una prenda es su propio conjunto.
    join lateral (
      select sum(x.diferencia) as diferencia,
             sum(round((vx.precio_unitario - vx.descuento_unitario) * x.cantidad, 2)) as pagado
        from retail.cambios x join retail.venta_items vx on vx.id = x.venta_item_id
       where x.id = c.id or x.tanda_id = c.id
    ) g on true
    left join lateral retail.fn_original_del_cambio(vi.venta_id) o on true
   where c.tanda_id is null
     and c.created_at >= (select retail.fn_cambios_con_documentos_desde())
     and g.diferencia <> 0 and not v.es_prueba
),
d as (
  select cb.*, n.total as nuevo_total, n.estado as nuevo_estado, n.created_at as nuevo_emitido,
         nc.total as nota_total, nc.estado as nota_estado,
         cn.total as debe_total, greatest(cn.created_at, coalesce(po.enviado_at, cn.created_at)) as espera_desde,
         po.estado as espera_original_estado,
         ncorig.estado as nota_original_estado, ncorig.anulacion_solicitada_at is not null as nota_original_en_baja
    from cb
    left join retail.comprobantes n on n.cambio_id = cb.cambio_id and n.tipo <> 'nota_credito'
    left join retail.comprobantes nc on nc.cambio_id = cb.cambio_id and nc.tipo = 'nota_credito'
    left join retail.cambio_notas cn on cn.cambio_id = cb.cambio_id
    left join retail.comprobantes po on po.id = cn.comprobante_original_id
    left join retail.comprobantes ncorig on ncorig.id = nc.comprobante_original_id
)
select cambio_id, 'sin_comprobante_nuevo' as problema, diferencia, nuevo_estado as estado from d
 where nuevo_estado is null or nuevo_estado in ('anulado', 'no_emitido')
    or (nuevo_estado = 'rechazado' and nuevo_emitido < now() - interval '1 day')
union all
select cambio_id, 'nuevo_no_da_la_diferencia', diferencia, nuevo_estado from d
 where nuevo_total is not null and round(nuevo_total - pagado, 2) <> round(diferencia, 2)
union all
select cambio_id, 'nota_no_es_lo_pagado', diferencia, nota_estado from d
 where round(coalesce(nota_total, debe_total), 2) <> pagado
union all
select cambio_id, 'falta_la_nota', diferencia, original_estado from d
 where nota_estado is null and debe_total is null and pagado > 0
   and original_tipo in ('boleta', 'factura') and original_estado not in ('anulado', 'no_emitido')
union all
select cambio_id, 'par_roto', diferencia, nuevo_estado || '/' || nota_estado from d
 where (nuevo_estado = 'aceptado' and nota_estado in ('rechazado', 'anulado', 'no_emitido'))
    or (nota_estado = 'aceptado' and nuevo_estado in ('rechazado', 'anulado', 'no_emitido'))
union all
select cambio_id, 'nota_sobre_original_muerta', diferencia, nota_estado || '/' || nota_original_estado from d
 where nota_estado is not null and nota_estado not in ('rechazado', 'anulado')
   and (nota_original_estado in ('anulado', 'no_emitido') or nota_original_en_baja)
union all
select cambio_id, 'nota_se_quedo_por_emitir', diferencia, espera_original_estado from d
 where debe_total is not null and nota_estado is null
   and (espera_original_estado in ('anulado', 'no_emitido')
        or (espera_original_estado = 'aceptado' and espera_desde < now() - interval '1 day'))`,
    // El comprobante nuevo de un cambio cobra S/ 5 más que lo que se llevó el cliente: un arreglo a mano en Facturación.
    corrompe: `update retail.comprobantes set total = total + 5
 where ctid = (select ctid from retail.comprobantes where cambio_id is not null and tipo <> 'nota_credito' limit 1);`,
  },
  {
    id: "INV-31",
    nombre: "cambio_sin_prenda_nueva_cuadra",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["cambio_id", "problema"],
    dice: "Una prenda que vuelve SIN llevarse otra por ella (ADR-0747: «traer dos y llevarse una más cara», `cambios.variante_nueva_id` nula) es un cambio de una tanda y nada más: su diferencia es exactamente lo que el cliente pagó por ella, en negativo (su valor se resta de la cuenta del conjunto); no tiene prendas que salen (ni en `cambio_salidas` ni en el stock); su entrada es la cantidad que volvió; y sigue dentro de una tanda cuyo primer cambio sí se lleva algo (si no, es una devolución disfrazada, con su plata sin aprobación). `registrar_cambio_tanda` lo guarda todo junto y un disparador diferido (`cambios_sin_prenda_en_tanda`) lo exige; esto vigila lo que se cuele por otra puerta o un arreglo a mano.",
    sql: `
select c.id as cambio_id, p.problema, c.diferencia
  from retail.cambios c
  join retail.venta_items vi on vi.id = c.venta_item_id
 cross join lateral (values
   ('diferencia_no_es_lo_pagado', c.diferencia <> -round((vi.precio_unitario - vi.descuento_unitario) * c.cantidad, 2)),
   ('tiene_prendas_que_salen', exists (select 1 from retail.cambio_salidas s where s.cambio_id = c.id)
                               or exists (select 1 from retail.movimientos m where m.cambio_id = c.id and m.tipo = 'salida')),
   ('entrada_no_es_lo_devuelto', c.cantidad <> (select coalesce(sum(m.cantidad), 0) from retail.movimientos m where m.cambio_id = c.id and m.tipo = 'entrada')),
   ('fuera_de_una_tanda_con_prenda_nueva', not exists (select 1 from retail.cambios l where l.id = c.tanda_id and l.variante_nueva_id is not null))
 ) p(problema, mal)
 where c.variante_nueva_id is null and p.mal`,
    // Un arreglo a mano que cambia la diferencia de una prenda sin reemplazo sin tocar lo que pagó. En una base sin tandas así la prueba no
    // encuentra fila que romper y lo dice (`sin-datos`), que no es un detector ciego.
    corrompe: `update retail.cambios set diferencia = diferencia + 5
 where ctid = (select ctid from retail.cambios where variante_nueva_id is null limit 1);`,
  },
  {
    id: "INV-32",
    nombre: "cambio_partido_cuadra_con_sus_pagos",
    gravedad: 1,
    nivel: "cruzada",
    clave: ["cambio_id", "problema"],
    dice: "La diferencia de un cambio que se pagó con varios medios (ADR-0753, `cambios.metodo_pago_diferencia` = 'mixto') es exactamente la suma de sus pagos (`cambio_pagos`), todos en su mismo sentido (o el cliente paga, o se le devuelve) y, si alguno fue en efectivo, con su caja; y un cambio de un solo medio no tiene pagos partidos. Si no, el cajón, el libro de las cuentas o lo que se espera de una máquina cuentan una plata que no se movió. `registrar_cambio_con_pagos` lo guarda junto y un disparador diferido (`cambio_pagos_cuadran`) lo exige; esto vigila lo que se cuele por otra puerta o un arreglo a mano.",
    sql: `
select c.id as cambio_id, q.problema, c.diferencia, p.suma as pagado
  from retail.cambios c
 cross join lateral (
   select count(*) as n, coalesce(sum(x.monto), 0) as suma,
          coalesce(bool_or(sign(x.monto) <> sign(c.diferencia)), false) as al_reves,
          coalesce(bool_or(x.metodo = 'efectivo'), false) as efectivo
     from retail.cambio_pagos x where x.cambio_id = c.id
 ) p
 cross join lateral (values
   ('pagos_no_suman_la_diferencia', c.metodo_pago_diferencia = 'mixto' and p.suma <> c.diferencia),
   ('pagos_en_sentido_contrario', c.metodo_pago_diferencia = 'mixto' and p.al_reves),
   ('efectivo_sin_caja', p.efectivo and c.caja_id is null),
   ('un_medio_con_pagos_partidos', c.metodo_pago_diferencia is distinct from 'mixto' and p.n > 0)
 ) q(problema, mal)
 where (c.metodo_pago_diferencia = 'mixto' or p.n > 0) and q.mal`,
    // Un arreglo a mano que cambia la diferencia de un cambio partido sin tocar sus pagos. En una base sin cambios partidos la prueba no encuentra
    // fila que romper y lo dice (`sin-datos`), que no es un detector ciego.
    corrompe: `update retail.cambios set diferencia = diferencia + 5
 where ctid = (select ctid from retail.cambios where metodo_pago_diferencia = 'mixto' limit 1);`,
  },
];

// ── Instrumento (Docker + psql) ─────────────────────────────────────────────────────────────────────────────────────────────

const docker = (args, input) =>
  execFileSync("docker", ["exec", "-i", CONTENEDOR_LOCAL, ...args], { input, encoding: "utf8", maxBuffer: MAX, stdio: ["pipe", "pipe", "pipe"] });
/** Como superusuario: un chequeo de integridad no puede dejar que RLS le esconda filas. Solo dentro del contenedor local. */
const psql = (sql) => docker(["psql", "-q", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-At", "-f", "-"], sql).trim();

/** Cada fila de una invariante como JSON de una línea: estable para la huella y legible en el informe. */
const comoJson = (sql) => `select row_to_json(x)::text from (${sql.trim().replace(/;\s*$/, "")}) x;`;
const PRELUDIO = "set local statement_timeout = '30s'; set local lock_timeout = '3s';";
/** El líder del seed local (`supabase/seed.sql`, el mismo id que usan las pruebas de `scripts/pruebas/`): para las funciones que miran la sesión. */
const LIDER_DEL_SEED = "22222222-2222-4222-8222-000000000001";
const preludioDe = (inv) => (inv.comoLider ? `${PRELUDIO} select set_config('request.jwt.claim.sub', '${LIDER_DEL_SEED}', true);` : PRELUDIO);

export const huellaDe = (fila) => createHash("sha1").update(JSON.stringify(fila)).digest("hex").slice(0, 12);

/** Evalúa UNA invariante en modo lectura. Devuelve `{ estado: 'limpia' | 'viola' | 'error', filas, mensaje? }`. */
export function evaluar(inv, ejecutar = psql) {
  try {
    const salida = ejecutar(`begin read only; ${preludioDe(inv)}\n${comoJson(inv.sql)}\nrollback;`);
    const filas = salida.split("\n").filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l));
    return { estado: filas.length ? "viola" : "limpia", filas };
  } catch (e) {
    return { estado: "error", filas: [], mensaje: String(e.stderr || e.message || e).split("\n").find((l) => /ERROR/.test(l)) ?? String(e.message).slice(0, 200) };
  }
}

/** La autoprueba: corrompe a propósito, exige que el detector grite, y SIEMPRE revierte. */
export function autoprobar(inv, ejecutar = psql) {
  if (inv.sinAutoprueba) return { estado: "sin-autoprueba", mensaje: inv.sinAutoprueba };
  if (!inv.corrompe) return { estado: "sin-autoprueba", mensaje: "sin SQL de corrupción declarado" };
  // `corrompe` y la consulta van en la MISMA transacción: la consulta ve el dato roto, y el rollback lo borra todo.
  const antes = evaluar(inv, ejecutar);
  if (antes.estado === "error") return { estado: "error", mensaje: antes.mensaje };
  try {
    // `:ROW_COUNT` (psql) = cuántas filas tocó la última sentencia de `corrompe` (todas terminan en un UPDATE o un INSERT … SELECT).
    // Cero = no había con qué corromper en ESTA base (p. ej. una recién sembrada sin piezas de liquidación): la prueba no se pudo
    // hacer, que no es lo mismo que un detector ciego (2026-10-13: INV-13 salía «CIEGA» en una base nueva sin piezas).
    const salida = ejecutar(`begin; ${preludioDe(inv)}\n${inv.corrompe}\nselect 'chaos:filas_corrompidas=' || :ROW_COUNT;\n${comoJson(inv.sql)}\nrollback;`);
    const filas = salida.split("\n").filter((l) => l.trim().startsWith("{")).map((l) => JSON.parse(l));
    const nuevas = filas.filter((f) => !antes.filas.some((a) => huellaDe(a) === huellaDe(f)));
    if (nuevas.length) return { estado: "detecta", mensaje: `${nuevas.length} violación(es) nueva(s) tras corromper` };
    if (/chaos:filas_corrompidas=0\b/.test(salida)) return { estado: "sin-datos", mensaje: "la corrupción no encontró ninguna fila que romper en esta base: no se pudo probar" };
    return { estado: "ciega", mensaje: "se corrompió el dato y el detector NO gritó" };
  } catch (e) {
    const msg = String(e.stderr || e.message || e);
    // Una tabla vacía no se puede corromper: no es un detector ciego, es una prueba que no se pudo hacer.
    if (/null value|violates|does not exist|no rows|violación|permission/i.test(msg)) {
      return { estado: "sin-datos", mensaje: (msg.split("\n").find((l) => /ERROR/.test(l)) ?? msg).slice(0, 220) };
    }
    return { estado: "error", mensaje: msg.slice(0, 220) };
  }
}

// ── Fotos de violaciones ────────────────────────────────────────────────────────────────────────────────────────────────────

const rutaFoto = (nombre) => join(DIR, `base-${nombre}.json`);
const validarNombre = (n) => {
  if (!n || !/^[a-z0-9-]+$/.test(n)) {
    console.error("Nombre inválido (minúsculas, números y guiones).");
    process.exit(2);
  }
};

/** Lo que cuenta como violación de una invariante, por huella. Una `error` no cuenta como limpia ni como violación. */
export function fotoDe(resultados) {
  return Object.fromEntries(
    resultados.filter((r) => r.estado !== "error").map((r) => [r.id, r.filas.map(huellaDe)]),
  );
}

/** Las violaciones de `ahora` que NO estaban en la foto. Una invariante que no estaba en la foto cuenta entera como nueva. */
export function nuevasContra(foto, resultados) {
  return resultados.map((r) => {
    const antes = new Set(foto[r.id] ?? []);
    const nuevas = r.filas.filter((f) => !antes.has(huellaDe(f)));
    return { ...r, filas: nuevas, estado: r.estado === "error" ? "error" : nuevas.length ? "viola" : "limpia" };
  });
}

// ── Salida ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const GRAVEDAD = { 1: "estado imposible", 2: "dato malo en silencio" };

function imprimir(resultados, titulo) {
  console.log(titulo);
  for (const r of resultados) {
    const marca = r.estado === "limpia" ? "✓" : r.estado === "error" ? "?" : "✗";
    const extra = r.estado === "viola" ? ` — ${r.filas.length} violación(es) · gravedad ${r.gravedad} (${GRAVEDAD[r.gravedad]})` : r.estado === "error" ? ` — NO SE PUDO EVALUAR: ${r.mensaje}` : "";
    console.log(`${marca} ${r.id} ${r.nombre}${r.nivel === "sospecha" ? " [sospecha]" : ""}${extra}`);
    if (r.estado === "viola") for (const f of r.filas.slice(0, 5)) console.log(`    ${JSON.stringify(f)}`);
    if (r.estado === "viola" && r.filas.length > 5) console.log(`    … y ${r.filas.length - 5} más`);
  }
}

function elegir(solo) {
  if (!solo) return INVARIANTES;
  const ids = solo.split(",").map((s) => s.trim().toUpperCase());
  const hay = INVARIANTES.filter((i) => ids.includes(i.id));
  if (hay.length !== ids.length) {
    console.error(`Invariante desconocida en --solo: ${ids.filter((i) => !INVARIANTES.some((x) => x.id === i)).join(", ")}. Mira --listar.`);
    process.exit(2);
  }
  return hay;
}

function verificarContenedor() {
  try {
    const vivo = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).split("\n");
    if (!vivo.includes(CONTENEDOR_LOCAL)) throw new Error("sin contenedor");
  } catch {
    console.error(`No pude mirar: el contenedor local «${CONTENEDOR_LOCAL}» no está corriendo (¿Docker apagado o Supabase sin levantar?). Esto NO significa que la base esté limpia.`);
    process.exit(2);
  }
}

function main(argv) {
  const bandera = (n) => argv.includes(n);
  const valor = (n) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
  const json = bandera("--json");

  if (bandera("--listar")) {
    for (const i of INVARIANTES) console.log(`${i.id}  g${i.gravedad}  ${i.nivel.padEnd(8)}  ${i.nombre}\n         ${i.dice}`);
    return 0;
  }

  const lista = elegir(valor("--solo"));
  verificarContenedor();

  if (bandera("--autoprueba")) {
    const salida = lista.map((i) => ({ id: i.id, nombre: i.nombre, ...autoprobar(i) }));
    if (json) console.log(JSON.stringify(salida, null, 2));
    else {
      console.log("Autoprueba de los detectores (cada corrupción se revierte; nada queda escrito):");
      for (const s of salida) {
        const m = { detecta: "✓ detecta", ciega: "✗ CIEGA", "sin-datos": "· sin datos", "sin-autoprueba": "· sin autoprueba", error: "? error" }[s.estado];
        console.log(`${m.padEnd(18)} ${s.id} ${s.nombre} — ${s.mensaje ?? ""}`);
      }
      const ciegas = salida.filter((s) => s.estado === "ciega" || s.estado === "error").length;
      const detecta = salida.filter((s) => s.estado === "detecta").length;
      console.log(`\n${detecta} de ${salida.length} comprobadas y vivas; ${salida.length - detecta - ciegas} sin poder probarse (dicho arriba, no cuentan como aprobadas); ${ciegas} ciegas o con error.`);
    }
    return salida.some((s) => s.estado === "ciega" || s.estado === "error") ? 1 : 0;
  }

  const resultados = lista.map((i) => ({ id: i.id, nombre: i.nombre, gravedad: i.gravedad, nivel: i.nivel, ...evaluar(i) }));

  if (valor("--guardar") !== undefined) {
    const nombre = valor("--guardar");
    validarNombre(nombre);
    mkdirSync(DIR, { recursive: true });
    if (existsSync(rutaFoto(nombre)) && !bandera("--reemplazar")) {
      console.error(`Ya existe la foto «${nombre}». Usa --reemplazar si quieres sustituirla.`);
      return 2;
    }
    writeFileSync(rutaFoto(nombre), JSON.stringify({ nombre, creada: new Date().toISOString(), violaciones: fotoDe(resultados) }, null, 2));
    const ya = resultados.reduce((s, r) => s + r.filas.length, 0);
    const errores = resultados.filter((r) => r.estado === "error");
    console.log(`Foto «${nombre}» guardada: ${ya} violación(es) que ya existían en ${resultados.filter((r) => r.estado === "viola").length} invariante(s); ${errores.length} sin poder evaluarse.`);
    for (const e of errores) console.log(`  ? ${e.id}: ${e.mensaje}`);
    return 0;
  }

  if (valor("--contra") !== undefined) {
    const nombre = valor("--contra");
    validarNombre(nombre);
    if (!existsSync(rutaFoto(nombre))) {
      console.error(`No hay una foto llamada «${nombre}». Guárdala ANTES del ataque con --guardar ${nombre}.`);
      return 2;
    }
    const nuevas = nuevasContra(JSON.parse(readFileSync(rutaFoto(nombre), "utf8")).violaciones, resultados);
    if (json) console.log(JSON.stringify(nuevas, null, 2));
    else imprimir(nuevas, `Violaciones NUEVAS desde la foto «${nombre}» (lo que el ataque rompió):`);
    return nuevas.some((r) => r.estado === "viola") ? 1 : 0;
  }

  if (json) console.log(JSON.stringify(resultados, null, 2));
  else imprimir(resultados, "Invariantes de la base local (todo lo que hay, incluida la historia):");
  return resultados.some((r) => r.estado === "viola") ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) process.exit(main(process.argv.slice(2)));
