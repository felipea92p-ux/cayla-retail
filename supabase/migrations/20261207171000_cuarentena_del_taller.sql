-- ============================================================================
-- 20261207171000_cuarentena_del_taller.sql — CAYLA V2 (ADR-0734, parte 3d; actividad 3 de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   Desde la 3c, una prenda con falla de confección vuelve de la tienda al Taller y el Taller deja de tener esa venta. Pero al llegar entraba
--   a su stock como cualquier prenda terminada: la próxima caja del Taller podía llevarla otra vez a una tienda, con precio nuevo, sin que
--   nadie la hubiera arreglado. Y si no tenía arreglo no había dónde decirlo: seguía «disponible» para siempre.
--
-- QUÉ HACE (Felipe 2026-12-05, «Cuarentena del Taller»: no sale hasta que alguien diga «Se arregló» o la dé de baja).
--   1. La falla entra a la cuarentena del Taller y no a su stock (`movimientos_falla_entra_a_la_cuarentena_del_taller`): una sububicación
--      «Cuarentena», como la de cada tienda, que nace con la primera falla que le llega (`fn_cuarentena_del_taller`).
--   2. Cada prenda queda anotada por separado (`fallas_del_taller`, una fila por prenda): de tres que vuelven, una puede arreglarse y dos no.
--   3. En Producción, quien opera el Taller resuelve cada prenda (`resolver_falla_del_taller`; la lista, `fn_fallas_del_taller`):
--        · «Se arregló»: vuelve a su stock, a donde entra lo que llega al Taller. Su costo no cambia: arreglarla es trabajo del mes del Taller.
--        · «Dar de baja»: sale como pérdida de una prenda dañada (`cuarentena_se_boto`, la misma salida que «Se botó» en Dañadas), a lo que le
--          cuesta al Taller. La falla es del Taller, y su pérdida también. Y dice a dónde va: remate, por kilo, donación o destrucción, las
--          cuatro palabras del destino de las segundas (ADR-0732); donación y destrucción, con su nota (para quién; el acta o quién la vio).
--          Así ninguna prenda sale del Taller sin que el sistema sepa dónde quedó (Felipe 2026-12-07). Y sale a la pérdida que la persona
--          vio: si el costo cambió desde que se le mostró, se frena y dice el nuevo (Felipe 2026-12-07, «Baja con el costo visto»).
--   4. Nada más toca esa cuarentena (`movimientos_cuarentena_del_taller_solo_fallas`): entra solo la falla, con sus filas, y sale solo el
--      desenlace de una de ellas. Ni una caja, ni un movimiento suelto, ni una compra con prendas dañadas. Que no se vende, no se aparta y no se
--      ajusta ya lo dicen las guardas de cualquier cuarentena (`movimientos_no_salen_de_cuarentena_a_la_clienta`,
--      `movimientos_no_se_ajusta_la_cuarentena`).
--
-- CONTRATO (Liskov)
--   PROMETE: cada prenda que vuelve al Taller por falla entra a su cuarentena con su fila, y sale de ahí una sola vez, con su desenlace: a su
--            stock, o como pérdida y con su destino. Lo que hay en la cuarentena del Taller es lo que su lista dice que falta resolver, ni una más ni una menos.
--   ASUME:   una falla vuelve en la caja propia de «Devolver al Taller» (3c), cuya línea es la de una prenda dañada
--            (`prendas_danadas.vuelta_item_id`); la recepción anota su entrada después de crearla (D-129), como hacen hoy las tres puertas
--            que reciben (`confirmar_traslado`, `cerrar_traslado_con_diferencia`, `fn_sobrante_viaja`).
--   NO HACE: no cobra ni descuenta el arreglo; no devuelve la prenda a la tienda (arreglada, sale en una caja nueva y con su precio); no le
--            pone Dañadas al Taller.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Mandar a una tienda una falla sin resolver, o venderla, apartarla o ajustarla: de la cuarentena del Taller solo sale un desenlace.
--   · Una prenda en el estante sin su fila en la lista, o al revés. La fila nace con la entrada, una por prenda y nunca más de las que entraron
--     (`fallas_del_taller_valida`); sale con el movimiento que saca ESA prenda de ESA cuarentena, de una en una y con el motivo de su
--     desenlace (`fallas_del_taller_inmutable`); un movimiento resuelve una sola fila (índice único); y ningún otro movimiento entra ni sale
--     (`movimientos_cuarentena_del_taller_solo_fallas`).
--   · Resolver dos veces la misma prenda, o cambiar o borrar lo resuelto: `fallas_del_taller_inmutable`, con el candado de la fila.
--   · Anotar como falla del Taller algo que no volvió por falla: la fila pide la entrada de la caja de una falla a la cuarentena de un Taller.
--   · Una baja sin destino, un destino en una prenda que no se dio de baja, otro destino que los cuatro, o una donación o destrucción sin su
--     nota: `fallas_del_taller_baja_con_destino`, `fallas_del_taller_destino_valido` y `fallas_del_taller_destino_con_nota`, en la tabla.
--   · Una baja anotada a otra pérdida que la confirmada: la función compara la cifra que se mostró con la de ahora, con el candado del costo
--     de la prenda tomado (en la función y no en la tabla: la cifra vista no es un dato de la prenda, es lo que se le dijo a quien confirmó).
--
-- DECIDÍ una tabla propia para las fallas del Taller y no filas en `prendas_danadas`. DESCARTÉ reusar Dañadas: sus desenlaces son de una tienda
-- (liquidar, donar, devolver al proveedor, sacar a arreglar afuera), los decide Existencias y no Producción, y en el Taller dos de sus caminos
-- ni funcionan («Se arregló» y «No estaba dañada» llevan al almacén, que el Taller no tiene). Es el mismo lugar —una cuarentena— y otro
-- proceso: la tienda decide qué hace con una pérdida; el Taller rehace o descarta su propio trabajo. SE ROMPE SI el Taller tiene que recibir
-- compras con prendas dañadas: hoy no puede (la compra se rechaza, como antes de esta migración, cuando el Taller no tenía cuarentena), y
-- abrirlo pide decidir si una dañada de proveedor es una falla del Taller o una Dañada.
-- DECIDÍ desviar la entrada a la cuarentena con un disparador y no en cada puerta que recibe. DESCARTÉ ponerlo en las tres puertas: una cuarta
-- se lo saltaría, y `confirmar_traslado` ni lee la sububicación de la caja. SE ROMPE SI una puerta nueva anota la recepción ANTES de insertar
-- su entrada: el disparador la tomaría por lo contado de más (ADR-0404) y la regla de la cuarentena rechazaría la recepción entera.
-- DECIDÍ una sola regla para todo lo que toca la cuarentena del Taller, revisada al terminar la operación (diferida: el desenlace anota su fila
-- después de crear su movimiento). DESCARTÉ una guarda por cada salida prohibida, como las de las tiendas: dejaba pasar un movimiento suelto
-- con motivo de cuarentena (`registrar_movimiento` acepta la sububicación y el motivo), y el estante y la lista se separaban sin que nadie lo
-- viera. SE ROMPE SI una función adelanta las restricciones diferidas (`set constraints … immediate`) entre el movimiento de un desenlace y
-- su fila: hoy ninguna del camino lo hace.
-- DECIDÍ «Dar de baja» como pérdida del Taller, a su costo. DESCARTÉ cargársela a la tienda: la 3c ya deshizo la venta y la prenda volvió al
-- costo del Taller. SE ROMPE SI la falla resulta ser de la tienda (se manchó en el piso): igual la paga el Taller. Para eso la tienda tiene
-- «Se botó» en Dañadas, en vez de devolverla.
-- DECIDÍ que la baja diga a dónde va, en la fila de la prenda y con las cuatro palabras de las segundas (decisión 43). DESCARTÉ un motivo de
-- movimiento por destino: cada motivo nuevo de `movimientos` lo tienen que conocer Pérdidas, el Kardex y el diario, y la pérdida es la misma
-- vaya a donde vaya (lo que la prenda le cuesta al Taller). SE ROMPE SI un remate o una venta por kilo trae plata: no entra por aquí, como en
-- las segundas (ADR-0732). La pérdida queda completa, y lo cobrado no lo anota nadie.
-- DECIDÍ que la baja mande la pérdida que la confirmación mostró y que la base la frene si ya no es la de ahora (decisión 44). DESCARTÉ
-- anotarla al costo de ahora sin mirar (si en el medio cerró una orden de esa prenda, la pérdida anotada no era la confirmada) y anotarla a la
-- cifra vista (el costo de la prenda en el Taller es uno, y el stock quedaría valorizado distinto de lo que salió). SE ROMPE SI un cambio de
-- costo empieza antes que la baja y toma el candado de la prenda después (una ventana de milisegundos): el diario valoriza cada salida por la
-- hora en que empezó (`fn_costo_en_al`) y le daría a la baja el costo nuevo. Es de cómo el diario lee la hora, igual para toda salida del Taller.
-- DECIDÍ una fila por prenda. DESCARTÉ una fila con cantidad por caja: de tres que vuelven, una se arregla y dos no, y la fila tendría que
-- partirse. SE ROMPE SI vuelve un lote entero en una caja: cien filas iguales que nadie resolvería una por una. Hoy una caja de falla lleva una
-- prenda dañada de Dañadas, que casi siempre es una.
--
-- LÍMITES. El arreglo no tiene costo propio (el hilo, la hora de la costurera): es parte del mes del Taller. «Se arregló» no se deshace aquí: si
-- fue un error, la prenda queda en el stock del Taller y la tienda que la reciba la puede devolver otra vez. Existencias no dibuja la
-- cuarentena del Taller (no separa piso y almacén: su «dañado» queda vacío y su total ya no la cuenta); la lista vive en Producción. Lo que un
-- Taller recibió por falla antes de esta migración se queda en su stock: en producción no hay nada así (ver CÓMO SE PEGA), y pasarlo a la
-- cuarentena sería justo el movimiento que la regla rechaza.
-- CONCURRENCIA. Dos personas que resuelven la misma prenda: la segunda espera el candado de la fila y ve lo que hizo la primera; con la misma
-- marca de intento recibe lo hecho, sin error. Antes de la fila se toman la prenda (el candado de su costo, ADR-0188) y su stock en el
-- Taller, en el orden de siempre (`fn_bloquear_en_orden`, ADR-0190): una baja y un cierre de la misma prenda se turnan, y la baja comprueba
-- un costo que nadie cambia hasta que termina. Dos fallas que llegan a la vez a un Taller sin cuarentena chocan en el índice único de su
-- tipo, y la segunda usa la de la primera.
-- CUÁNTO CUESTA. Decenas de filas al año. Cada entrada de traslado paga dos lecturas por llave (¿es de una falla a un Taller?), y cada
-- movimiento con sububicación (casi todos los de las tiendas) una o dos más (¿toca la cuarentena de un Taller?). Un conteo de 3,000 prendas,
-- unos 100 ms más. La revisión del final de la operación solo queda pendiente para lo que toca esa cuarentena (ver la regla, en la parte 3).
-- CÓMO VERIFICAR. pnpm pruebas:cuarentena-del-taller (y pruebas:falla-vuelve-al-taller).
-- CÓMO SE PEGA. Después de 20261205152000 (la 4) y en la misma ventana que 20261205003000 (la 3c), antes de publicar la web que devuelve
-- fallas: así ninguna falla llega al Taller sin su cuarentena. Una sola parte, sin políticas y sin `drop trigger`: una tabla nueva con dos
-- disparadores, funciones y tres disparadores nuevos en `movimientos` (candado corto con `lock_timeout`; si dice «lock timeout», se repite).
-- No reescribe ninguna función que ya exista ni mueve stock. Se puede pegar dos veces.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.` y la sesión de quien pega queda como estaba.
set lock_timeout = '3s';

-- ---------- 1. La cuarentena de un Taller ----------
-- La de ese Taller; si no tiene, la crea. Nula si la sede no es un Taller. Dos que la crean a la vez se esperan en el índice único de su tipo
-- (`sububicaciones_tipo_unico_por_ubicacion`) y la segunda usa la de la primera.
create or replace function retail.fn_cuarentena_del_taller(p_taller uuid)
returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_id uuid;
begin
  if retail.fn_taller_de_la_sede(p_taller) is null then
    return null;
  end if;
  v_id := (select s.id from retail.sububicaciones s where s.ubicacion_id = p_taller and s.tipo = 'cuarentena');
  if v_id is not null then
    return v_id;
  end if;
  insert into retail.sububicaciones (ubicacion_id, nombre, tipo) values (p_taller, 'Cuarentena', 'cuarentena')
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    v_id := (select s.id from retail.sububicaciones s where s.ubicacion_id = p_taller and s.tipo = 'cuarentena');
  end if;
  if v_id is null then
    raise exception 'El Taller ya tiene un lugar llamado «Cuarentena» que no es su cuarentena. Cámbiale el nombre y vuelve a intentarlo.'
      using hint = 'cuarentena_del_taller_nombre_ocupado';
  end if;
  return v_id;
end
$$;
comment on function retail.fn_cuarentena_del_taller(uuid) is
  'ADR-0734 (3d): la cuarentena de ese Taller (la sububicación de tipo cuarentena); si no tiene, la crea con el nombre «Cuarentena». Nula si la sede no es un Taller.';

-- Si esa sububicación es la cuarentena de un Taller. La única definición: la usan la regla de la cuarentena y la fila de cada falla.
create or replace function retail.fn_es_cuarentena_de_taller(p_sububicacion uuid)
returns boolean
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select exists (select 1
                   from retail.sububicaciones s
                   join retail.ubicaciones u on u.id = s.ubicacion_id
                  where s.id = p_sububicacion and s.tipo = 'cuarentena' and u.tipo = 'taller')
$$;
comment on function retail.fn_es_cuarentena_de_taller(uuid) is
  'ADR-0734 (3d): si esa sububicación es la cuarentena de un Taller (falso si es nula).';

-- ---------- 2. Las fallas del Taller, una fila por prenda ----------
-- Nace con la entrada de la caja de una falla al Taller (una por prenda) y sale una sola vez: se arregló (a su stock) o de baja (pérdida).
-- La prenda, el Taller, la tienda y lo que dijo la tienda salen de su entrada: no se copian.
create table if not exists retail.fallas_del_taller (
  id                    uuid primary key default gen_random_uuid(),
  movimiento_entrada_id uuid not null references retail.movimientos(id),
  unidad                integer not null check (unidad > 0),
  estado                text not null default 'en_cuarentena' check (estado in ('en_cuarentena', 'se_arreglo', 'de_baja')),
  movimiento_salida_id  uuid references retail.movimientos(id),
  resuelto_por          uuid references public.personas(id),
  resuelto_en           timestamptz,
  nota                  text check (char_length(nota) <= 200),
  destino               text,
  created_at            timestamptz not null default now(),
  unique (movimiento_entrada_id, unidad),
  constraint fallas_del_taller_resuelta_coherente check (
    (estado = 'en_cuarentena' and movimiento_salida_id is null and resuelto_por is null and resuelto_en is null and nota is null)
    or (estado <> 'en_cuarentena' and movimiento_salida_id is not null and resuelto_por is not null and resuelto_en is not null)),
  -- El destino de la baja (decisión 43): los cuatro de las segundas (ADR-0732); toda baja lleva uno y nada más lo lleva; donación y
  -- destrucción dicen para quién o el acta. En la tabla y no solo en la función: «cero estados inconsistentes», como las segundas.
  constraint fallas_del_taller_destino_valido check (destino in ('remate', 'kilo', 'donacion', 'destruccion')),
  constraint fallas_del_taller_baja_con_destino check ((estado = 'de_baja') = (destino is not null)),
  constraint fallas_del_taller_destino_con_nota check (destino is null or destino in ('remate', 'kilo') or nullif(btrim(nota), '') is not null)
);
create unique index if not exists fallas_del_taller_salida_key on retail.fallas_del_taller (movimiento_salida_id) where movimiento_salida_id is not null;
-- Solo la leen y la escriben funciones security definer: seguridad de filas encendida y sin políticas.
alter table retail.fallas_del_taller enable row level security;
comment on table retail.fallas_del_taller is
  'ADR-0734 (3d): cada prenda que volvió al Taller por falla (la entrada de la caja de «Devolver al Taller», 3c), una fila por prenda, en la cuarentena del Taller hasta que alguien de Producción dice «Se arregló» (vuelve a su stock) o la da de baja (pérdida de prenda dañada, al costo del Taller, con su destino).';
comment on column retail.fallas_del_taller.unidad is
  'ADR-0734 (3d): qué prenda de esa entrada es (1, 2, …, hasta las que entraron): una fila por prenda, para resolver cada una por su lado.';
comment on column retail.fallas_del_taller.movimiento_salida_id is
  'ADR-0734 (3d): el movimiento que la sacó de la cuarentena: el movimiento interno a su stock (se_arreglo) o la salida cuarentena_se_boto (de_baja), de una prenda.';
comment on column retail.fallas_del_taller.destino is
  'ADR-0734 (3d, decisión 43): a dónde fue la prenda dada de baja: remate, kilo, donacion o destruccion (las palabras del destino de las segundas, ADR-0732). Solo en de_baja, y siempre en ella; donación y destrucción, con su nota (para quién; el acta o quién la vio).';

-- ---------- 3. ¿Es la falla que vuelve a un Taller? ----------
-- La entrada de una recepción (el movimiento p_movimiento, que todavía puede no existir) es una falla que vuelve a un Taller si la sede es un
-- Taller, la línea de esa caja es la de una prenda dañada que volvió por falla (3c) y es la entrada de la línea: la que la recepción anota (o
-- todavía no anotó, mientras entra). Lo contado de más entra después, con la recepción ya anotada (ADR-0404): no es la falla.
create or replace function retail.fn_es_falla_al_taller(p_recepcion uuid, p_variante uuid, p_ubicacion uuid, p_movimiento uuid)
returns boolean
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select retail.fn_taller_de_la_sede(p_ubicacion) is not null
     and exists (select 1
                   from retail.transferencia_recepciones tr
                   join retail.transferencia_items ti on ti.transferencia_id = tr.transferencia_id and ti.variante_id = tr.variante_id
                   join retail.prendas_danadas pd on pd.vuelta_item_id = ti.id
                  where tr.id = p_recepcion
                    and tr.variante_id = p_variante
                    and (tr.movimiento_id is null or tr.movimiento_id = p_movimiento))
$$;
comment on function retail.fn_es_falla_al_taller(uuid, uuid, uuid, uuid) is
  'ADR-0734 (3d): si la entrada de esa recepción a esa sede es la de una falla que vuelve a un Taller (la línea de una prenda dañada de «Devolver al Taller», 3c), sin contar lo que entra de más después (ADR-0404). La única definición: la usan la entrada y sus filas.';

-- ---------- 4. La fila: nace con su entrada, se resuelve con su salida, no se toca ----------
create or replace function retail.fn_fallas_del_taller_valida()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  m retail.movimientos%rowtype;
begin
  m := (select x from retail.movimientos x where x.id = new.movimiento_entrada_id);
  if m.id is null or m.tipo <> 'entrada' or m.motivo is distinct from 'traslado_entrada'
     or not retail.fn_es_falla_al_taller(m.transferencia_recepcion_id, m.variante_id, m.ubicacion_id, m.id)
     or not retail.fn_es_cuarentena_de_taller(m.sububicacion_id) then
    raise exception 'Solo se anota como falla del Taller una prenda que volvió al Taller por falla.' using hint = 'falla_del_taller_sin_entrada';
  end if;
  if new.unidad > m.cantidad then
    raise exception 'Esa caja trajo % prendas con falla: no hay una prenda número %.', m.cantidad, new.unidad using hint = 'falla_del_taller_unidad';
  end if;
  if new.estado <> 'en_cuarentena' then
    raise exception 'Una falla del Taller nace en la cuarentena: se resuelve después.' using hint = 'falla_del_taller_nace_resuelta';
  end if;
  return new;
end
$$;
create or replace trigger fallas_del_taller_valida before insert on retail.fallas_del_taller
  for each row execute function retail.fn_fallas_del_taller_valida();

-- Lo único que cambia de una fila es su desenlace, una vez, con el movimiento que saca ESA prenda de la cuarentena donde entró, con el motivo
-- que el desenlace dice: un movimiento interno (se arregló) o la salida de una prenda dañada (de baja), de una prenda.
create or replace function retail.fn_fallas_del_taller_inmutable()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  e retail.movimientos%rowtype;
  s retail.movimientos%rowtype;
begin
  if tg_op = 'DELETE' then
    raise exception 'Una prenda con falla del Taller no se borra: se resuelve.' using hint = 'falla_del_taller_inmutable';
  end if;
  if old.estado <> 'en_cuarentena' then
    raise exception 'Esta prenda ya se resolvió: no se cambia.' using hint = 'falla_del_taller_inmutable';
  end if;
  if new.id <> old.id or new.movimiento_entrada_id <> old.movimiento_entrada_id or new.unidad <> old.unidad
     or new.created_at <> old.created_at or new.estado = 'en_cuarentena' then
    raise exception 'De una prenda con falla solo se anota su desenlace.' using hint = 'falla_del_taller_inmutable';
  end if;
  e := (select x from retail.movimientos x where x.id = old.movimiento_entrada_id);
  s := (select x from retail.movimientos x where x.id = new.movimiento_salida_id);
  if s.id is null or s.variante_id <> e.variante_id or s.ubicacion_id <> e.ubicacion_id or s.cantidad <> 1
     or s.sububicacion_id is distinct from e.sububicacion_id
     or not ((new.estado = 'se_arreglo' and s.tipo = 'traslado' and s.motivo = 'movimiento_interno')
             or (new.estado = 'de_baja' and s.tipo = 'salida' and s.motivo = 'cuarentena_se_boto')) then
    raise exception 'El desenlace de una prenda con falla va con el movimiento que la saca de la cuarentena del Taller.'
      using hint = 'falla_del_taller_salida_no_calza';
  end if;
  return new;
end
$$;
create or replace trigger fallas_del_taller_inmutable before update or delete on retail.fallas_del_taller
  for each row execute function retail.fn_fallas_del_taller_inmutable();

-- ---------- 5. La falla entra a la cuarentena del Taller, con sus filas ----------
-- Antes de los demás disparadores de la entrada (los de una misma tabla corren por nombre: `movimientos_falla_…` va antes que
-- `movimientos_no_…`), para que las guardas vean dónde entra de verdad. Las puertas que reciben no cambian: la entrada solo cambia de lugar.
create or replace function retail.fn_falla_entra_a_la_cuarentena_del_taller()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  if retail.fn_es_falla_al_taller(new.transferencia_recepcion_id, new.variante_id, new.ubicacion_id, new.id) then
    new.sububicacion_id := retail.fn_cuarentena_del_taller(new.ubicacion_id);
  end if;
  return new;
end
$$;
create or replace trigger movimientos_falla_entra_a_la_cuarentena_del_taller before insert on retail.movimientos
  for each row when (new.tipo = 'entrada' and new.motivo = 'traslado_entrada' and new.transferencia_recepcion_id is not null)
  execute function retail.fn_falla_entra_a_la_cuarentena_del_taller();

-- Una fila por prenda, apenas existe la entrada; su stock lo aplica la puerta que recibe.
create or replace function retail.fn_falla_queda_anotada_en_el_taller()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  if retail.fn_es_falla_al_taller(new.transferencia_recepcion_id, new.variante_id, new.ubicacion_id, new.id) then
    insert into retail.fallas_del_taller (movimiento_entrada_id, unidad)
    select new.id, g from generate_series(1, new.cantidad) g;
  end if;
  return null;
end
$$;
create or replace trigger movimientos_falla_queda_anotada_en_el_taller after insert on retail.movimientos
  for each row when (new.tipo = 'entrada' and new.motivo = 'traslado_entrada' and new.transferencia_recepcion_id is not null)
  execute function retail.fn_falla_queda_anotada_en_el_taller();

-- ---------- 6. Lo que toca la cuarentena del Taller es una falla anotada ----------
-- A la cuarentena de un Taller entra solo la entrada de una falla (sus filas nacieron con ella) y de ahí sale, o se toca de cualquier otra
-- forma, solo el desenlace de una de ellas. Se revisa al terminar la operación: el desenlace anota su fila después de crear su movimiento.
create or replace function retail.fn_cuarentena_del_taller_solo_fallas()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  if (retail.fn_es_cuarentena_de_taller(case new.tipo when 'entrada' then new.sububicacion_id
                                                     when 'traslado' then new.sububicacion_destino_id end)
      and not exists (select 1 from retail.fallas_del_taller f where f.movimiento_entrada_id = new.id))
     or (new.tipo <> 'entrada' and retail.fn_es_cuarentena_de_taller(new.sububicacion_id)
         and not exists (select 1 from retail.fallas_del_taller f where f.movimiento_salida_id = new.id)) then
    raise exception 'La cuarentena del Taller es solo para las prendas que vuelven de una tienda con una falla: entran en su caja y salen desde Producción, arregladas o dadas de baja.'
      using hint = 'cuarentena_del_taller_solo_fallas';
  end if;
  return null;
end
$$;
-- Un disparador diferido no admite `create or replace`: se crea solo si no está (como `caja_movimientos_efectivo_no_negativo`).
-- Su `when` NO se difiere: Postgres lo evalúa al insertar y solo deja pendiente la revisión si da verdadero. Por eso pregunta ya si el
-- movimiento toca la cuarentena de un Taller, y no solo si tiene sububicación: con ese filtro ancho, cada movimiento de una tienda dejaba
-- una revisión pendiente, y un `alter table retail.movimientos` en la misma operación fallaba («pending trigger events», 55006). Lo hacen
-- `corregir_proveedor_de_una_marca_y_unir_con_faltante` y `completar_lote_por_confirmar_por_marca` (20261111175000, 20261110141000) al
-- apagar y volver a encender `movimientos_inmutables`. La función corre con los permisos de quien inserta: en `movimientos` solo insertan
-- las funciones `security definer` (anon, authenticated y service_role no tienen INSERT), y ellas sí pueden llamarla.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'movimientos_cuarentena_del_taller_solo_fallas'
                                            and tgrelid = 'retail.movimientos'::regclass) then
    create constraint trigger movimientos_cuarentena_del_taller_solo_fallas
      after insert on retail.movimientos
      deferrable initially deferred
      for each row when ((new.sububicacion_id is not null and retail.fn_es_cuarentena_de_taller(new.sububicacion_id))
                         or (new.sububicacion_destino_id is not null and retail.fn_es_cuarentena_de_taller(new.sububicacion_destino_id)))
      execute function retail.fn_cuarentena_del_taller_solo_fallas();
  end if;
end
$$;

-- ---------- 7. «Se arregló» o «Dar de baja» ----------
-- `p_costo_visto` es la pérdida que la confirmación mostró (el `costo` de la lista; nulo si no mostró cifra). Solo cuenta en la baja.
create or replace function retail.resolver_falla_del_taller(p_id uuid, p_desenlace text, p_destino text, p_nota text, p_costo_visto numeric,
                                                            p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  f retail.fallas_del_taller%rowtype;
  e retail.movimientos%rowtype;
  v_destino text := nullif(lower(btrim(coalesce(p_destino, ''))), '');
  v_nota text := nullif(btrim(retail.fn_sin_invisibles(coalesce(p_nota, ''))), '');
  -- La cifra vista, al céntimo, como se muestra: «sin cifra» (cero, nada, o algo que no es un monto) es una sola cosa, porque la confirmación
  -- no promete S/ 0.00. En el arreglo no hay pérdida que ver, así que no cuenta (tampoco en la marca del intento).
  v_visto numeric := case when p_desenlace = 'de_baja' and p_costo_visto > 0 and p_costo_visto < 'Infinity' then round(p_costo_visto, 2) end;
  v_costo numeric;
  v_repetido boolean;
  v_actor uuid;
  v_mov uuid;
  v_prenda text;
  v_a_donde text;
begin
  if p_token is null then
    raise exception 'Falta la marca de este intento. Cierra la ventana y vuelve a abrirla.' using hint = 'falla_del_taller_sin_token';
  end if;
  if p_desenlace is null or p_desenlace not in ('se_arreglo', 'de_baja') then
    raise exception 'Elige si la prenda se arregló o se da de baja.' using hint = 'falla_del_taller_desenlace';
  end if;
  -- El destino es de la baja (decisión 43), con las palabras de las segundas. La que se arregló vuelve a su stock: no va a ningún lado.
  if p_desenlace = 'de_baja' and (v_destino is null or v_destino not in ('remate', 'kilo', 'donacion', 'destruccion')) then
    raise exception 'Elige a dónde va: remate, por kilo, donación o destrucción.' using hint = 'falla_del_taller_destino';
  end if;
  if p_desenlace = 'se_arreglo' and v_destino is not null then
    raise exception 'Una prenda que se arregló vuelve al almacén del Taller: no lleva destino.' using hint = 'falla_del_taller_destino';
  end if;
  if char_length(v_nota) > 200 then
    raise exception 'La nota va hasta 200 letras.' using hint = 'falla_del_taller_nota_larga';
  end if;
  if v_nota is null and v_destino = 'donacion' then
    raise exception 'Escribe a quién se dona.' using hint = 'falla_del_taller_destino_sin_nota';
  end if;
  if v_nota is null and v_destino = 'destruccion' then
    raise exception 'Escribe el acta o quién la vio.' using hint = 'falla_del_taller_destino_sin_nota';
  end if;

  -- La prenda y su Taller, sin candado (no cambian nunca): para saber qué bloquear y quién puede.
  f := (select x from retail.fallas_del_taller x where x.id = p_id);
  if f.id is null then
    raise exception 'Esa prenda ya no está en la lista.' using hint = 'falla_del_taller_no_existe';
  end if;
  e := (select x from retail.movimientos x where x.id = f.movimiento_entrada_id);
  -- La resuelve quien ve Producción y opera ese Taller, como el precio del Taller (ADR-0534: sin validaciones del líder).
  perform retail.fn_produccion_exigir_operar(e.ubicacion_id);

  -- Candados en orden (ADR-0190): la prenda, su stock en el Taller y después la fila. Dos que la resuelven a la vez se esperan, y la segunda
  -- ve lo que hizo la primera. El de la prenda es el candado de su costo (ADR-0188): lo toman el cierre de una orden, una compra, un traslado
  -- que cambia de costo y deshacer un cierre, así que mientras esta baja lo tiene nadie le cambia la cifra que comprueba abajo (decisión 44).
  perform retail.fn_bloquear_en_orden(e.ubicacion_id, array[e.variante_id], true);
  perform 1 from retail.fallas_del_taller x where x.id = p_id for update;

  -- El token sigue al contenido: el mismo token con otra prenda, otro desenlace, otro destino, otra nota u otra cifra vista se rechaza; el
  -- mismo pedido repetido (se perdió la respuesta, o llegó dos veces) devuelve lo hecho, sin error. Su marca se mira con la fila ya tomada
  -- (decisión 40): si el mismo pedido llega mientras el primero guarda, espera en el candado de arriba y aquí ya la ve. Mirada antes de los
  -- candados no la veía, y el segundo recibía «ya se resolvió» por algo que él mismo pidió (caos, 2026-12-07).
  v_repetido := exists (select 1 from retail.intentos_con_token i where i.operacion = 'resolver_falla_del_taller' and i.token = p_token);
  perform retail.fn_intento_con_huella('resolver_falla_del_taller', p_token,
                                       md5(jsonb_build_array(p_id, p_desenlace, v_destino, v_nota, v_visto)::text));

  f := (select x from retail.fallas_del_taller x where x.id = p_id);
  if f.estado <> 'en_cuarentena' then
    if v_repetido then
      return jsonb_build_object('ya_registrada', true, 'id', f.id, 'estado', f.estado, 'destino', f.destino, 'movimiento_id', f.movimiento_salida_id);
    end if;
    -- La resolvió otra persona: la pantalla cierra la confirmación y vuelve a leer la lista sola, así que no se pide recargar.
    raise exception 'Esta prenda ya se resolvió: %.',
      case f.estado when 'se_arreglo' then 'se arregló' else 'se dio de baja' end
      using hint = 'falla_del_taller_ya_resuelta';
  end if;
  -- Lo que pierde es lo que la persona vio (decisión 44). La confirmación dice «Sale del Taller como pérdida de S/ 18.00» con el costo que
  -- la lista leyó al abrir la hoja, y la baja se anota al costo de ahora. Si en el medio cerró en el Taller una orden de esa prenda, entró una
  -- compra o se deshizo un cierre, son dos cifras: la baja se frena y dice la nueva, en vez de anotar una pérdida que nadie confirmó. No se
  -- anota la vista: el costo de una prenda en el Taller es uno solo, y una baja a otra cifra dejaría el stock valorizado distinto de lo que
  -- salió. Va después de la marca: el mismo pedido que ya se guardó responde lo hecho aunque el costo cambie después; y una baja frenada no
  -- deja marca (todo se deshace), así que la misma marca vale para volver a confirmar con la cifra nueva.
  if p_desenlace = 'de_baja' then
    -- La cifra de ahora, dicha como la vista: al céntimo, y sin cifra si no es más de cero.
    v_costo := nullif(greatest(round(retail.fn_costo_en(e.variante_id, e.ubicacion_id), 2), 0), 0);
    if v_costo is distinct from v_visto then
      raise exception '% Revísala y vuelve a confirmar.',
        coalesce('La pérdida cambió a S/ ' || to_char(v_costo, 'FM999999990.00') || ' mientras mirabas.',
                 'La pérdida cambió mientras mirabas: ya no tiene monto.')
        using hint = 'falla_del_taller_costo_cambio';
    end if;
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién hace esta operación' using errcode = '42501', hint = 'responsable_requerido';
  end if;

  -- Sale de donde entró (`e.sububicacion_id`, la cuarentena del Taller).
  if p_desenlace = 'se_arreglo' then
    -- A su stock, a donde entra lo que llega al Taller: la prenda queda como si hubiera llegado sana. Actividad lo anota solo («movió …»).
    v_mov := retail.mover_interno(e.ubicacion_id, e.variante_id, 1, e.sububicacion_id,
                                  retail.fn_sububicacion_por_defecto(e.ubicacion_id, 'traslado_entrada'),
                                  left('Se arregló en el Taller' || coalesce(': ' || v_nota, ''), 300), null);
  else
    -- El destino, como lo dicen las segundas («2 a remate», «1 por kilo»), y la nota entre paréntesis.
    v_a_donde := case v_destino when 'remate' then 'a remate' when 'kilo' then 'por kilo' when 'donacion' then 'en donación' else 'a destrucción' end;
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, usuario_id, nota)
    values (e.variante_id, e.ubicacion_id, e.sububicacion_id, 'salida', 1, 'cuarentena_se_boto', v_actor,
            left('Falla sin arreglo: se dio de baja en el Taller, ' || v_a_donde || coalesce(' (' || v_nota || ')', ''), 300))
    returning id into v_mov;
    perform retail.fn_aplicar_movimiento(v_mov);
  end if;

  update retail.fallas_del_taller
     set estado = p_desenlace, movimiento_salida_id = v_mov, resuelto_por = v_actor, resuelto_en = now(), nota = v_nota, destino = v_destino
   where id = p_id;

  -- Actividad (ADR-0207), sin montos: la baja es una pérdida y se dice quién la decidió y a dónde fue. Si falla, igual queda.
  if p_desenlace = 'de_baja' then
    v_prenda := (select p.referencia from retail.variantes v join retail.productos p on p.id = v.producto_id where v.id = e.variante_id);
    begin
      perform retail.fn_actividad_anotar('produccion', 'falla_dada_de_baja',
                                         left('dio de baja en el Taller una prenda con falla, ' || v_a_donde || ': ' || coalesce(v_prenda, 'una prenda'), 300),
                                         v_actor, retail.fn_actividad_terminal_ahora(), e.ubicacion_id, null, 'fallas_del_taller', p_id::text,
                                         now(), jsonb_build_object('falla_id', p_id, 'movimiento_id', v_mov, 'destino', v_destino, 'nota', v_nota), 'vivo');
    exception when others then
      raise warning 'actividad: no se anotó la baja de la falla del Taller % (%)', p_id, sqlerrm;
    end;
  end if;

  return jsonb_build_object('ya_registrada', false, 'id', p_id, 'estado', p_desenlace, 'destino', v_destino, 'movimiento_id', v_mov);
end
$$;
comment on function retail.resolver_falla_del_taller(uuid, text, text, text, numeric, uuid) is
  'ADR-0734 (3d): el desenlace de una prenda con falla en la cuarentena del Taller. se_arreglo: vuelve a su stock (movimiento interno), sin destino; de_baja: sale como pérdida de prenda dañada (cuarentena_se_boto), al costo del Taller, con su destino (remate, kilo, donacion o destruccion, como las segundas; donación y destrucción, con su nota), y solo si ese costo es el que la confirmación mostró (p_costo_visto, al céntimo; si cambió, se frena y dice el nuevo: decisión 44). Necesita Producción y operar ese Taller, quién lo hace y una marca de intento.';

-- ---------- 8. La lista del Taller ----------
-- Las prendas con falla que esperan en la cuarentena de los Talleres que esta cuenta ve, de la más antigua a la más nueva (las de una misma
-- caja, por su número: 1 de 2, 2 de 2): qué prenda es, de qué tienda volvió, qué dijo la tienda y cuándo llegó. Las fotos van crudas: la web
-- elige la del color (`fotoDeVariante`, una sola regla).
-- `costo` es lo que la prenda le cuesta hoy al Taller (`fn_costo_en`): lo que pierde si la da de baja (decisión 39). La confirmación lo dice y
-- lo manda de vuelta con la baja: si cambió desde que se leyó, la baja se frena (decisión 44).
-- Lo ve quien ve los costos de la orden (Felipe 2026-12-07), y va en toda fila porque es la misma regla: las filas se filtran con
-- `fn_produccion_puede_leer`, que es el `ve_costos` de `fn_orden_produccion`. Si un día ver los costos se separa de ver Producción, aquí también.
create or replace function retail.fn_fallas_del_taller()
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  if retail.fn_ve_modulo('produccion') is not true then
    raise exception 'Ver las prendas con falla del Taller necesita el módulo «Producción» en tu rol'
      using errcode = '42501', hint = 'produccion_sin_modulo';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', f.id, 'taller_id', m.ubicacion_id, 'taller', u.nombre, 'variante_id', v.id, 'producto_id', p.id,
             'referencia', p.referencia, 'color', c.nombre, 'color_codigo', v.color_codigo, 'color_hex', c.hex, 'talla', ta.valor,
             'categoria', cat.nombre, 'prefijo', cat.prefijo, 'familia', cat.familia,
             'fotos', coalesce((select jsonb_agg(jsonb_build_object('url', pf.url, 'orden', pf.orden, 'es_principal', pf.es_principal,
                                                                    'color_codigo', pf.color_codigo) order by pf.orden, pf.id)
                                  from retail.producto_fotos pf where pf.producto_id = p.id), '[]'::jsonb),
             'que_tiene', pd.motivo_reporte, 'tipo_dano', pd.tipo_dano, 'tienda', o.nombre, 'numero', t.numero, 'llego_en', f.created_at,
             'unidad', f.unidad, 'de', m.cantidad, 'costo', retail.fn_costo_en(v.id, m.ubicacion_id))
           order by f.created_at, f.movimiento_entrada_id, f.unidad)
      from retail.fallas_del_taller f
      join retail.movimientos m on m.id = f.movimiento_entrada_id
      join retail.ubicaciones u on u.id = m.ubicacion_id
      join retail.variantes v on v.id = m.variante_id
      join retail.productos p on p.id = v.producto_id
      left join retail.colores c on c.codigo = v.color_codigo
      left join retail.tallas ta on ta.id = v.talla_id
      left join retail.categorias cat on cat.id = p.categoria_id
      join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
      join retail.transferencias t on t.id = tr.transferencia_id
      join retail.ubicaciones o on o.id = t.ubicacion_origen_id
      left join retail.transferencia_items ti on ti.transferencia_id = t.id and ti.variante_id = m.variante_id
      left join retail.prendas_danadas pd on pd.vuelta_item_id = ti.id
     where f.estado = 'en_cuarentena'
       and retail.fn_produccion_puede_leer(m.ubicacion_id)
  ), '[]'::jsonb);
end
$$;
comment on function retail.fn_fallas_del_taller() is
  'ADR-0734 (3d): las prendas con falla que esperan en la cuarentena de los Talleres que esta cuenta puede ver (Producción), de la más antigua a la más nueva, con la prenda, sus fotos, la tienda que la devolvió, lo que dijo la tienda, cuándo llegó y lo que le cuesta al Taller (lo que pierde si la da de baja).';

-- ---------- 9. Los permisos ----------
-- Las funciones de adentro solo las usan las security definer y los disparadores; las de disparador no se llaman sueltas.
revoke all on function retail.fn_cuarentena_del_taller(uuid) from public, anon, authenticated;
revoke all on function retail.fn_es_cuarentena_de_taller(uuid) from public, anon, authenticated;
revoke all on function retail.fn_es_falla_al_taller(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_fallas_del_taller_valida() from public, anon, authenticated;
revoke all on function retail.fn_fallas_del_taller_inmutable() from public, anon, authenticated;
revoke all on function retail.fn_falla_entra_a_la_cuarentena_del_taller() from public, anon, authenticated;
revoke all on function retail.fn_falla_queda_anotada_en_el_taller() from public, anon, authenticated;
revoke all on function retail.fn_cuarentena_del_taller_solo_fallas() from public, anon, authenticated;
-- Las dos de la pantalla: con sesión.
revoke all on function retail.resolver_falla_del_taller(uuid, text, text, text, numeric, uuid) from public, anon;
grant execute on function retail.resolver_falla_del_taller(uuid, text, text, text, numeric, uuid) to authenticated;
revoke all on function retail.fn_fallas_del_taller() from public, anon;
grant execute on function retail.fn_fallas_del_taller() to authenticated;

reset lock_timeout;
