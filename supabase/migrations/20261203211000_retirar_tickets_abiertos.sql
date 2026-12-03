-- ============================================================================
-- 20261203211000 — Se retira `tickets_abiertos`, el primer intento de tickets compartidos (ADR-0731)
--
-- EL PROBLEMA PRIMERO. Producción tenía una tabla `retail.tickets_abiertos`, cinco funciones y un disparador en `ventas` que no
-- venían de ninguna migración: eran un primer intento del paso 2 de ADR-0511 (tickets de Vender compartidos por la tienda), creado
-- a mano y nunca conectado. Al 2026-12-03: 0 filas, ninguna política, ninguna pantalla que llame a sus funciones y ninguna función
-- que las llame. El paso 2 se construyó después de otra forma: `tickets_compartidos` (ADR-0701). Lo que quedaba era ruido: la
-- «Deriva diaria» lo marcaba todos los días y el disparador corría en CADA venta para leer un encabezado (`x-ticket-id`) que la
-- web nunca manda. Felipe (2026-12-03): «Si esa tabla no sirve entonces para qué tenerla, ¿no sería mejor eliminarla?».
--
-- QUÉ HACE.
--   1. Se detiene sin cambiar nada si la tabla tiene una sola fila: esta migración nunca borra algo que alguien hizo.
--   2. Quita el disparador `trg_ventas_cierra_ticket` de `ventas` borrando su función con `cascade`. NO usa `drop trigger`
--      (`.claude/rules/sql-produccion.md`): medido en local, `drop trigger` toma en exclusiva las 21 tablas de `auth` y `storage`;
--      `drop function … cascade` no toma ninguna. Sí toma un momento `ventas`: el candado corto (3 s) evita que espere a una venta.
--   3. Quita las otras cuatro funciones y la tabla.
--
-- QUÉ NO HACE. No toca `tickets_compartidos` (ADR-0701), que es el paso 2 que sí funciona, ni ninguna venta.
--
-- CÓMO SE PEGA. Una sola parte, sin políticas. Se puede pegar dos veces: la segunda no encuentra nada. En una base nueva no hay
-- nada que quitar. SOLO con el OK de Felipe en producción (borra una tabla, aunque esté vacía).
-- CÓMO VERIFICAR. select to_regclass('retail.tickets_abiertos');  → null
--   select count(*) from pg_trigger where tgname = 'trg_ventas_cierra_ticket';  → 0
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

do $guardia$
begin
  if to_regclass('retail.tickets_abiertos') is not null then
    if exists (select 1 from retail.tickets_abiertos) then
      raise exception 'tickets_abiertos tiene filas: no se retira sin mirarlas primero (ADR-0731)'
        using errcode = 'P0001', hint = 'tickets_abiertos_con_filas';
    end if;
  end if;
end
$guardia$;

-- El disparador de `ventas` cae con su función (sin `drop trigger`).
drop function if exists retail.fn_ticket_cierra_con_la_venta() cascade;

drop function if exists retail.ticket_abrir(uuid, uuid, text, uuid, text);
drop function if exists retail.ticket_guardar(uuid, integer, uuid, text, jsonb, text, jsonb, jsonb);
drop function if exists retail.fn_ticket_guardia(uuid);
drop function if exists retail.fn_tickets_de_la_sede(uuid);

drop table if exists retail.tickets_abiertos;

notify pgrst, 'reload schema';
