-- ADR-0734, actividad 6 de ADR-0733 (Felipe, 2026-12-08): UNA SOLA PUERTA. Las prendas del Taller llegan a una tienda por una sola puerta:
-- su orden, el almacén del Taller y el traslado que lleva su precio y su costo (actividades 1 a 3). Hasta hoy tenían otra: Recibir con el
-- proveedor «CAYLA SAC», con el precio del Taller como costo y sin orden. Por esa puerta entraron 299 prendas en noviembre y 14 chompas el
-- 2026-12-07 en Tienda AQP («Llegó con el alta del producto»), todas hechas por el Taller: su confección se cuenta dos veces (la planilla
-- del Taller y el costo de la tienda) y el Taller no registra su venta.
--
-- Felipe eligió (2026-12-08): «Para todo» (Recibir, «Llegó mercadería» y Nuevo producto dejan de aceptar «CAYLA SAC» en todas las sedes y sale
-- de sus listas; lo comprado se recibe con su proveedor real) y «No: espera el traslado» (sin excepción, ni para un líder).
--
-- DECIDÍ un solo candado en la base, en la tabla donde entra una recepción (`retail.lotes`), y no en cada función que la crea: hoy son seis
-- (`recibir_lote`, `recibir_envio`, `recibir_compras`, `fn_recepcion_entrar`, `poner_proveedor_de_marca`, `corregir_proveedor_de_marca`), más
-- las altas con llegada que pasan por ellas, y la séptima que se escriba no tiene que acordarse. El proveedor del Taller es el que dice su
-- fila de `taller_parametros` (`proveedor_alias_id`, actividad 1): una sola fuente.
-- DESCARTÉ validar en cada una de las seis: seis copias de la misma regla que se separan con el tiempo. DESCARTÉ también borrar el proveedor:
-- tiene historia (6 recepciones en noviembre, 11 en diciembre y 55 modelos), y aquí nada se borra.
-- SE ROMPE SI alguien vuelve a activar «CAYLA SAC» en Proveedores: sale otra vez en las listas, pero el candado sigue rechazando la recepción.
-- Y si un modelo de los 55 que lo llevan se descontinúa y se quiere reactivar: la base pide un proveedor activo (`fn_validar_marca_proveedor`).
--
-- Archivar el alias (`activo = false`) es lo que lo saca de las listas: Recibir y Nuevo producto ya leen solo los activos, la marca ya no lo
-- sugiere (`fn_proveedor_unico_de_marca`) y crear o reactivar un producto ya lo rechaza (`fn_validar_marca_proveedor`). Editar uno de sus 55
-- modelos sigue funcionando: Editar producto solo manda el proveedor si cambió.
--
-- Una sola parte: un disparador nuevo sobre `lotes` y una fila de `proveedores`, sin políticas. Va DESPUÉS de 20261204154000 (crea
-- `taller_parametros` y le pone el alias). Se puede pegar dos veces.
--
-- VERIFICACIÓN (después de pegar; t | t | t):
--   select (select count(*) from pg_trigger where tgname = 'trg_lotes_no_del_taller') = 1,
--          not (select p.activo from retail.proveedores p join retail.taller_parametros tp on tp.proveedor_alias_id = p.id limit 1),
--          retail.fn_proveedor_es_del_taller((select tp.proveedor_alias_id from retail.taller_parametros tp where tp.proveedor_alias_id is not null limit 1));

set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------- 1. ¿Este proveedor es el alias del Taller? ----------
-- Dueño de la función: `taller_parametros` tiene RLS sin políticas, y leída por una cuenta normal saldría vacía (y el candado, abierto).
create or replace function retail.fn_proveedor_es_del_taller(p_proveedor_id uuid)
returns boolean
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select p_proveedor_id is not null
     and exists (select 1 from retail.taller_parametros tp where tp.proveedor_alias_id = p_proveedor_id);
$$;
comment on function retail.fn_proveedor_es_del_taller(uuid) is
  'ADR-0734 (actividad 6 de ADR-0733): el proveedor es el alias con que el Taller entraba por Recibir («CAYLA SAC»). Lo pregunta el candado de lotes.';
revoke all on function retail.fn_proveedor_es_del_taller(uuid) from public, anon;
grant execute on function retail.fn_proveedor_es_del_taller(uuid) to authenticated;

-- ---------- 2. El candado: ninguna recepción nueva con el proveedor del Taller ----------
create or replace function retail.fn_lote_no_del_taller()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  if (tg_op = 'INSERT' or new.proveedor_id is distinct from old.proveedor_id) and retail.fn_proveedor_es_del_taller(new.proveedor_id) then
    raise exception 'Lo que hace el Taller ya no entra por Recibir: llega por Traslados, desde su almacén. Pídele al Taller que te lo mande desde ahí.'
      using errcode = 'P0001', hint = 'recibir_proveedor_del_taller';
  end if;
  return new;
end
$$;
create or replace trigger trg_lotes_no_del_taller before insert or update of proveedor_id on retail.lotes
  for each row execute function retail.fn_lote_no_del_taller();
-- Una función de disparador la corre su tabla: quitársela a las cuentas no la apaga (como `fn_exigir_ubicacion_taller`, 20261204154000).
revoke all on function retail.fn_lote_no_del_taller() from public, anon, authenticated;

-- ---------- 3. «CAYLA SAC» sale de las listas ----------
-- Archivado, no borrado: sus recepciones y sus modelos siguen diciendo de quién vinieron.
update retail.proveedores p
   set activo = false
 where p.activo
   and retail.fn_proveedor_es_del_taller(p.id);
