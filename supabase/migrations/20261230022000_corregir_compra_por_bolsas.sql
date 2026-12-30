-- ============================================================================
-- 20261230022000 — Corregir una compra anotada por bolsa, y una bolsa que vuelve cuando se anula su envío (ADR-0782, parte 5)
--
-- EL PROBLEMA PRIMERO.
--   1. Quien anota una compra por bolsa (ADR-0721) no puede corregirla: «Corregir» llama a `corregir_compra_rapida`, que trabaja prenda por prenda,
--      y una compra por bolsa no tiene prendas. Falla siempre («La compra se queda con al menos una prenda»).
--   2. Anular un envío deja sus bolsas pegadas al envío anulado: no vuelven a «lo que falta mandar» y ya nadie las puede mandar.
--   3. «Mis compras» recibe solo las últimas 30 compras: en una ronda con más, la cuenta de la pantalla sale corta.
--
--   4. Anotar una compra por bolsa CON foto falla siempre: `apuntar_bolsas` pide una ruta de otra forma que la que sube la web («papeles/…», la misma
--      que exige la tabla). Medido el 2026-12-29: en producción no hay ninguna compra por bolsa.
--
-- LA DECISIÓN.
--   1. `corregir_compra_por_bolsas` recibe la compra completa como debe quedar (lo mismo que `apuntar_bolsas`) y la compara con lo guardado. Cada
--      diferencia deja su rastro en `compra_correcciones` (antes y después, quién y cuándo). Vale mientras Compras no complete la compra y la ronda
--      siga abierta (`fn_compra_corregible`, la misma regla de siempre).
--   2. Lo que ya se movió no se toca: una bolsa que salió no cambia de tienda ni se quita, y la compra no cambia de marca ni de proveedor; si la
--      tienda ya la abrió, tampoco cambian sus prendas ni su sticker (la tienda ya contó). El monto sí: es del papel, no de la bolsa.
--   3. `p_huella` es la foto de la compra que leyó la pantalla. Si alguien la cambió mientras tanto, no se pisa: se avisa.
--   4. Una bolsa cuyo envío se anula vuelve a estar por salir. La bolsa recuerda en qué envíos anulados estuvo (`despachos_anulados`), así «Mis
--      envíos» sigue diciendo qué llevaba el anulado. Lo hace un disparador, para que valga por cualquier camino que anule.
--   5. `fn_mi_plata_compras` devuelve toda la ronda abierta, más las 30 últimas de siempre (en producción hay una ronda de 111 compras).
--   6. `apuntar_bolsas` acepta la foto con la misma regla que la tabla y que `registrar_compra_rapida`.
--
-- NO HACE: no toca el stock, los libros ni las compras anotadas prenda por prenda. No borra nada: una bolsa quitada queda «anulada» y la foto
-- cambiada sigue guardada, con su ruta en el rastro.
--
-- CÓMO SE PEGA EN PRODUCCIÓN: tres ejecuciones, una por PARTE, en orden. Cada una se puede pegar dos veces. Sin políticas y sin `drop trigger`.
-- La web pregunta `corrige_bolsas` antes de ofrecer «Corregir»: puede publicarse antes o después de pegarla.
-- Verificado: `pnpm pruebas:compras-por-bolsa-corregir`.
--
-- SE ROMPE SI: una migración futura recrea `fn_mi_plata_compras`, `fn_mis_envios`, `fn_compra_para_corregir`, `fn_compra_correcciones` o
-- `fn_compra_papeles_inmutable` copiando un texto viejo del repo (la prueba lo vigila).
-- ============================================================================

-- ===== PARTE 1 · Las columnas y los candados de las tablas =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- En qué envíos anulados estuvo la bolsa. Vacío casi siempre.
alter table retail.compra_bolsas add column if not exists despachos_anulados uuid[] not null default '{}';
comment on column retail.compra_bolsas.despachos_anulados is
  'Los envíos anulados en los que estuvo la bolsa (ADR-0782): al anular un envío, `despacho_id` vuelve a null y su id queda aquí.';
create index if not exists compra_bolsas_despachos_anulados on retail.compra_bolsas using gin (despachos_anulados);

-- Una bolsa por tienda, contando solo las vigentes: quitar la de Lima y volver a ponerla es otra bolsa.
create unique index if not exists compra_bolsas_una_vigente_por_tienda on retail.compra_bolsas (papel_id, ubicacion_destino_id) where estado = 'vigente';
alter table retail.compra_bolsas drop constraint if exists compra_bolsas_una_por_tienda;

-- El rastro sabe de qué bolsa habla, y conoce los datos del papel que ahora se corrigen.
alter table retail.compra_correcciones add column if not exists compra_bolsa_id uuid references retail.compra_bolsas (id);
comment on column retail.compra_correcciones.compra_bolsa_id is 'La bolsa que cambió, en una compra anotada por bolsa (ADR-0782). Vacío: cambió el papel, o la compra es prenda por prenda.';
alter table retail.compra_correcciones drop constraint if exists compra_correcciones_campo_check;
alter table retail.compra_correcciones add constraint compra_correcciones_campo_check
  check (campo in ('cantidad', 'costo', 'precio_venta', 'nombre', 'categoria', 'marca', 'tienda', 'monto', 'pagado', 'medio_pago', 'quitada',
                   'proveedor', 'tipo', 'fecha', 'foto', 'prendas', 'sticker', 'bolsa_agregada', 'bolsa_quitada'));
alter table retail.compra_correcciones drop constraint if exists compra_correcciones_bolsa_con_su_dato;
alter table retail.compra_correcciones add constraint compra_correcciones_bolsa_con_su_dato
  check (case when compra_bolsa_id is null then campo not in ('prendas', 'sticker', 'bolsa_agregada', 'bolsa_quitada')
              else orden_compra_item_id is null and prenda_quitada_id is null end);
create unique index if not exists compra_correcciones_lote_cambio on retail.compra_correcciones
  (lote, papel_id, coalesce(orden_compra_item_id, prenda_quitada_id, compra_bolsa_id, '00000000-0000-0000-0000-000000000000'::uuid), campo);
drop index if exists retail.compra_correcciones_lote_dato;

-- ===== PARTE 2 · Las funciones =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- La foto de una compra por bolsa: si cambia, alguien la corrigió. No cuenta los envíos (mandar una bolsa no cambia lo que dice la compra).
create or replace function retail.fn_compra_bolsas_huella(p_papel_id uuid)
returns text
language sql
stable
security definer
set search_path = retail, public, extensions
as $f$
  select md5(jsonb_build_array(
           p.proveedor_id, p.tipo, p.monto::text, p.pagado::text, p.medio_pago, p.fecha, p.foto_ruta,
           (select jsonb_agg(jsonb_build_array(b.id, b.ubicacion_destino_id, b.marca_id, b.sticker, b.prendas, b.monto::text) order by b.id)
              from retail.compra_bolsas b where b.papel_id = p.id and b.estado = 'vigente'))::text)
    from retail.compra_papeles p
   where p.id = p_papel_id
$f$;
revoke all on function retail.fn_compra_bolsas_huella(uuid) from public, anon, authenticated;

-- Cambia un trozo de una función viva; si ya no dice lo que se esperaba, aborta entero.
create or replace function pg_temp.reemplazar(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> p_veces then
    raise exception '% cambió desde que se escribió esta migración: se esperaban % apariciones de «%» y hay %. Regenera el reemplazo desde su definición real.',
      p_firma, p_veces, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- El papel: proveedor, tipo, día y foto también cambian al corregir; quién, cuándo y su huella, nunca.
select pg_temp.reemplazar('retail.fn_compra_papeles_inmutable()',
$v$  if (new.id, new.persona_id, new.proveedor_id, new.tipo, new.fecha, new.huella, new.registrado_por, new.created_at)
     is distinct from (old.id, old.persona_id, old.proveedor_id, old.tipo, old.fecha, old.huella, old.registrado_por, old.created_at) then$v$,
$v$  if (new.id, new.persona_id, new.huella, new.registrado_por, new.created_at)
       is distinct from (old.id, old.persona_id, old.huella, old.registrado_por, old.created_at)
     -- ADR-0782: el proveedor, el tipo y el día, solo mientras la compradora corrige su compra por bolsa.
     or (not v_corrige and (new.proveedor_id, new.tipo, new.fecha) is distinct from (old.proveedor_id, old.tipo, old.fecha)) then$v$, 1);
select pg_temp.reemplazar('retail.fn_compra_papeles_inmutable()',
$v$  if old.foto_ruta is not null and new.foto_ruta is distinct from old.foto_ruta then$v$,
$v$  if old.foto_ruta is not null and new.foto_ruta is distinct from old.foto_ruta
     -- ADR-0782: al corregir se puede poner otra foto (la anterior queda en el rastro), nunca quitarla.
     and (not v_corrige or new.foto_ruta is null) then$v$, 1);

-- La foto del papel, con la regla de la tabla: hasta hoy ninguna pasaba.
select pg_temp.reemplazar('retail.apuntar_bolsas(uuid,uuid,uuid,text,numeric,text,numeric,text,jsonb,date)',
$v$  if v_foto is not null and v_foto !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' then$v$,
$v$  if v_foto is not null and (v_foto not like 'papeles/%' or char_length(v_foto) > 300) then$v$, 1);

create or replace function retail.corregir_compra_por_bolsas(
  p_papel_id uuid,
  p_lote uuid,
  p_huella text,
  p_proveedor_id uuid,
  p_marca_id uuid,
  p_tipo text,
  p_monto numeric,
  p_foto_ruta text,
  p_pagado numeric,
  p_medio text,
  p_bolsas jsonb,
  p_fecha date default null)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $f$
declare
  v_actor uuid;
  v_papel retail.compra_papeles;
  v_motivo text;
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_monto numeric := round(p_monto, 2);
  v_pagado numeric := round(p_pagado, 2);
  v_medio text := nullif(lower(btrim(coalesce(p_medio, ''))), '');
  v_foto text := nullif(btrim(coalesce(p_foto_ruta, '')), '');
  v_fecha date;
  v_marca_antes uuid;
  v_salio boolean;
  v_varias boolean;
  v_b jsonb;
  v_pos integer := 0;
  v_id uuid;
  v_destino uuid;
  v_prendas integer;
  v_monto_b numeric;
  v_sticker integer;
  v_suma_monto numeric := 0;
  v_ids uuid[] := '{}';
  v_destinos uuid[] := '{}';
  v_stickers integer[] := '{}';
  v_actual record;
  v_otra text;
  v_antes text;
  v_despues text;
  v_rastro jsonb := '[]'::jsonb;
  v_final jsonb := '[]'::jsonb;
  v_restriccion text;
begin
  if retail.fn_ve_modulo('ordenes_compra') is not true then
    raise exception 'Corregir una compra necesita el módulo «Mi plata para compras» en tu rol' using errcode = '42501', hint = 'ordenes_compra_sin_modulo';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién corrige la compra' using errcode = '42501', hint = 'responsable_requerido';
  end if;
  if p_papel_id is null or p_lote is null then
    raise exception 'Falta el identificador de la corrección: vuelve a abrir la compra' using errcode = 'P0001', hint = 'compra_corregir_sin_id';
  end if;

  -- Los mismos candados que `corregir_compra_rapida`, en el mismo orden: la ronda, mandar a la tienda, el papel.
  perform pg_advisory_xact_lock(hashtextextended('compra_ronda:' || v_actor::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('compra_mandar:' || v_actor::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('compra_papel:' || p_papel_id::text, 0));

  for v_papel in select * from retail.compra_papeles p where p.id = p_papel_id and p.persona_id = v_actor for update loop
    exit;
  end loop;
  if v_papel.id is null then
    raise exception 'No encontramos esa compra entre las tuyas' using errcode = 'P0001', hint = 'compra_corregir_ajena';
  end if;

  -- El mismo guardado otra vez (doble toque, o un reintento tras un corte): devuelve lo que ya quedó, sin corregir de nuevo.
  if exists (select 1 from retail.compra_correcciones c where c.lote = p_lote and c.papel_id = p_papel_id) then
    return jsonb_build_object('papel_id', p_papel_id, 'lote', p_lote, 'ya_estaba', true, 'cambios', 0, 'monto', v_papel.monto, 'pagado', v_papel.pagado,
                              'tiene', retail.fn_mi_plata_tiene(v_actor), 'bolsas', retail.fn_bolsas_del_papel(p_papel_id));
  end if;
  if exists (select 1 from retail.compra_correcciones c where c.lote = p_lote) then
    raise exception 'Esa corrección ya se guardó en otra compra: vuelve a abrir la compra' using errcode = 'P0001', hint = 'compra_corregir_otro_lote';
  end if;

  v_motivo := retail.fn_compra_corregible(p_papel_id);
  if v_motivo is not null then
    raise exception '%', case v_motivo
      when 'completada' then 'Compras ya completó esta compra: ya no se corrige desde aquí. Avísale a Compras.'
      when 'ronda_cerrada' then 'Esta compra es de una ronda que ya cerraste: ya no se corrige.'
      when 'facturada' then 'Compras ya registró la factura de esta compra: ya no se corrige desde aquí. Avísale a Compras.'
      when 'orden_anulada' then 'Una de las órdenes de esta compra está anulada: avísale a Compras.'
      else 'Esta compra ya no se puede corregir.' end
      using errcode = 'P0001', hint = 'compra_corregir_' || v_motivo;
  end if;

  -- Los envíos primero y las bolsas después, como al anular un envío: así nadie espera al otro para siempre.
  perform 1 from retail.despachos d
    where d.id in (select b.despacho_id from retail.compra_bolsas b where b.papel_id = p_papel_id and b.estado = 'vigente' and b.despacho_id is not null)
    order by d.id for share;
  perform 1 from retail.compra_bolsas b where b.papel_id = p_papel_id and b.estado = 'vigente' order by b.id for update;
  if not found then
    raise exception 'Esta compra se anotó prenda por prenda: corrígela por sus prendas' using errcode = 'P0001', hint = 'compra_corregir_no_es_por_bolsa';
  end if;
  if p_huella is distinct from retail.fn_compra_bolsas_huella(p_papel_id) then
    raise exception 'Esta compra cambió mientras la corregías: ábrela otra vez para ver cómo quedó' using errcode = 'PT409', hint = 'compra_corregir_cambio_antes';
  end if;

  -- El papel: lo mismo que se exige al anotarla.
  if p_proveedor_id is null or not exists (select 1 from retail.proveedores p where p.id = p_proveedor_id) then
    raise exception 'Elige de qué marca o proveedor es' using errcode = 'P0001', hint = 'orden_compra_proveedor';
  end if;
  if p_marca_id is not null and not exists (select 1 from retail.marcas m where m.id = p_marca_id) then
    raise exception 'Esa marca ya no está: elígela de nuevo' using errcode = 'P0001', hint = 'bolsa_marca';
  end if;
  if v_tipo not in ('factura', 'boleta', 'nota_venta', 'sin_comprobante') then
    raise exception 'Elige qué papel te dieron: factura, boleta, nota de venta o ninguno' using errcode = 'P0001', hint = 'compra_rapida_tipo';
  end if;
  if v_monto is null or v_monto = 'NaN'::numeric or v_monto <= 0 or v_monto > 1000000 then
    raise exception 'Escribe el total del ticket: un monto mayor que cero' using errcode = 'P0001', hint = 'monto_invalido';
  end if;
  if v_monto <> p_monto then
    raise exception 'El total admite como máximo 2 decimales' using errcode = 'P0001', hint = 'monto_invalido';
  end if;
  if v_foto is not null and (v_foto not like 'papeles/%' or char_length(v_foto) > 300) then
    raise exception 'La foto del ticket no se subió bien: vuelve a tomarla' using errcode = 'P0001', hint = 'compra_rapida_foto';
  end if;
  -- Sin foto nueva, queda la que tenía.
  v_foto := coalesce(v_foto, v_papel.foto_ruta);
  if v_pagado is null or v_pagado = 'NaN'::numeric or v_pagado < 0 or v_pagado > v_monto then
    raise exception 'Lo que pagas ahora va de S/ 0 al total del ticket' using errcode = 'P0001', hint = 'compra_rapida_pagado';
  end if;
  if v_pagado <> p_pagado then
    raise exception 'Lo que pagas ahora admite como máximo 2 decimales' using errcode = 'P0001', hint = 'compra_rapida_pagado';
  end if;
  if v_pagado = 0 then
    v_medio := null;
  elsif v_medio is null or v_medio not in ('yape', 'efectivo', 'transferencia') then
    raise exception 'Elige cómo pagaste: Yape, efectivo o transferencia' using errcode = 'P0001', hint = 'compra_rapida_medio';
  end if;

  v_marca_antes := (select b.marca_id from retail.compra_bolsas b where b.papel_id = p_papel_id and b.estado = 'vigente' order by b.creada_en, b.id limit 1);
  v_salio := exists (select 1 from retail.compra_bolsas b where b.papel_id = p_papel_id and b.estado = 'vigente' and b.despacho_id is not null);
  if v_salio and (p_proveedor_id <> v_papel.proveedor_id or p_marca_id is distinct from v_marca_antes) then
    raise exception 'Ya salió una bolsa de esta compra: su marca ya no se cambia desde aquí. Avísale a Compras.' using errcode = 'P0001', hint = 'compra_corregir_marca_salio';
  end if;

  -- Las bolsas, como deben quedar: una por tienda, con su sticker; entre todas, el total del ticket.
  if p_bolsas is null or jsonb_typeof(p_bolsas) <> 'array' or jsonb_array_length(p_bolsas) = 0 then
    raise exception 'Elige a qué tienda va' using errcode = 'P0001', hint = 'bolsa_sin_tienda';
  end if;
  if jsonb_array_length(p_bolsas) > 10 then
    raise exception 'Una compra va a 10 tiendas como máximo' using errcode = 'P0001', hint = 'bolsa_muchas';
  end if;
  v_varias := jsonb_array_length(p_bolsas) > 1
              or (select count(*) from retail.compra_bolsas b where b.papel_id = p_papel_id and b.estado = 'vigente') > 1;
  for v_b in select value from jsonb_array_elements(p_bolsas) loop
    v_pos := v_pos + 1;
    if jsonb_typeof(v_b) <> 'object' then
      raise exception 'La bolsa % no se entiende', v_pos using errcode = 'P0001', hint = 'bolsa_no_se_entiende';
    end if;
    begin
      v_id := nullif(v_b ->> 'id', '')::uuid;
      v_destino := (v_b ->> 'destino_id')::uuid;
      v_prendas := (v_b ->> 'prendas')::integer;
      v_monto_b := (v_b ->> 'monto')::numeric;
      v_sticker := (v_b ->> 'sticker')::integer;
    exception when others then
      raise exception 'La bolsa % no se entiende', v_pos using errcode = 'P0001', hint = 'bolsa_no_se_entiende';
    end;

    -- La bolsa como está hoy; de una nueva, todo en null.
    for v_actual in select b.id, b.ubicacion_destino_id, b.sticker, b.prendas, b.monto, b.despacho_id, u.nombre as tienda, d.estado as envio
                      from (select 1) uno
                      left join retail.compra_bolsas b on b.id = v_id and b.papel_id = p_papel_id and b.estado = 'vigente'
                      left join retail.ubicaciones u on u.id = b.ubicacion_destino_id
                      left join retail.despachos d on d.id = b.despacho_id loop
      exit;
    end loop;
    if v_id is not null then
      if v_actual.id is null or v_id = any (v_ids) then
        raise exception 'La bolsa % no es de esta compra: vuelve a abrirla', v_pos using errcode = 'P0001', hint = 'compra_corregir_bolsa_ajena';
      end if;
      v_ids := v_ids || v_id;
    end if;

    -- Una tienda que ya estaba puesta vale aunque después se haya desactivado; una nueva, no.
    if v_destino is null or (v_destino is distinct from v_actual.ubicacion_destino_id
         and not exists (select 1 from retail.ubicaciones u where u.id = v_destino and u.tipo in ('tienda', 'almacen') and u.activo)) then
      raise exception 'Elige a qué tienda va la bolsa %', v_pos using errcode = 'P0001', hint = 'compra_rapida_destino';
    end if;
    if v_destino = any (v_destinos) then
      raise exception 'Una tienda va una sola vez: junta sus prendas en una bolsa' using errcode = 'P0001', hint = 'bolsa_tienda_repetida';
    end if;
    if v_prendas is null or v_prendas < 1 or v_prendas > 2000 then
      raise exception 'Escribe cuántas prendas lleva la bolsa %: de 1 a 2000', v_pos using errcode = 'P0001', hint = 'bolsa_prendas';
    end if;
    if v_monto_b is null or v_monto_b = 'NaN'::numeric or v_monto_b < 0 or round(v_monto_b, 2) <> v_monto_b then
      raise exception 'El monto de la bolsa % no se entiende', v_pos using errcode = 'P0001', hint = 'bolsa_monto';
    end if;
    if v_monto_b = 0 then
      raise exception 'La bolsa % va en S/ 0: cada bolsa lleva su parte del ticket', v_pos using errcode = 'P0001', hint = 'bolsa_monto';
    end if;
    if v_sticker is null or v_sticker < 1 or v_sticker > 999999 then
      raise exception 'Escribe el número del sticker de la bolsa %', v_pos using errcode = 'P0001', hint = 'bolsa_sticker';
    end if;
    if v_sticker = any (v_stickers) then
      raise exception 'Cada bolsa lleva su propio sticker: el % está dos veces', lpad(v_sticker::text, greatest(4, length(v_sticker::text)), '0') using errcode = 'P0001', hint = 'bolsa_sticker_repetido';
    end if;
    -- De otra compra: los de esta se comparan entre sí, arriba.
    v_otra := (select coalesce(m.nombre, pr.nombre)
                 from retail.compra_bolsas b
                 join retail.compra_papeles c on c.id = b.papel_id
                 join retail.proveedores pr on pr.id = c.proveedor_id
                 left join retail.marcas m on m.id = b.marca_id
                where b.sticker = v_sticker and b.estado = 'vigente' and b.papel_id <> p_papel_id);
    if v_otra is not null then
      raise exception 'El sticker % ya está en otra bolsa (%): revisa el número', lpad(v_sticker::text, greatest(4, length(v_sticker::text)), '0'), v_otra
        using errcode = 'P0001', hint = 'bolsa_sticker_repetido';
    end if;

    -- Lo que ya se movió no se toca.
    if v_actual.despacho_id is not null and v_destino <> v_actual.ubicacion_destino_id then
      raise exception 'La bolsa de % ya salió: no cambia de tienda', v_actual.tienda using errcode = 'P0001', hint = 'compra_corregir_bolsa_salio';
    end if;
    if v_actual.envio in ('abierto', 'cerrado') and (v_prendas, v_sticker) is distinct from (v_actual.prendas, v_actual.sticker) then
      raise exception '% ya abrió su bolsa: sus prendas y su sticker ya no se cambian', v_actual.tienda using errcode = 'P0001', hint = 'compra_corregir_bolsa_abierta';
    end if;

    v_destinos := v_destinos || v_destino;
    v_stickers := v_stickers || v_sticker;
    v_suma_monto := v_suma_monto + v_monto_b;

    -- Una bolsa nueva nace con su identificador aquí, para que el rastro la nombre.
    if v_id is null then
      v_id := gen_random_uuid();
      v_final := v_final || jsonb_build_object('id', v_id, 'nueva', true, 'mueve', false, 'destino', v_destino, 'prendas', v_prendas, 'monto', v_monto_b, 'sticker', v_sticker);
      v_rastro := v_rastro || jsonb_build_object('bolsa', v_id, 'campo', 'bolsa_agregada', 'antes', null, 'despues', v_prendas::text);
    else
      v_final := v_final || jsonb_build_object('id', v_id, 'nueva', false, 'mueve', (v_destino, v_sticker) is distinct from (v_actual.ubicacion_destino_id, v_actual.sticker),
                                               'destino', v_destino, 'prendas', v_prendas, 'monto', v_monto_b, 'sticker', v_sticker);
      if v_destino <> v_actual.ubicacion_destino_id then
        v_rastro := v_rastro || jsonb_build_object('bolsa', v_id, 'campo', 'tienda', 'antes', v_actual.tienda, 'despues', (select u.nombre from retail.ubicaciones u where u.id = v_destino));
      end if;
      if v_sticker <> v_actual.sticker then
        v_rastro := v_rastro || jsonb_build_object('bolsa', v_id, 'campo', 'sticker', 'antes', lpad(v_actual.sticker::text, greatest(4, length(v_actual.sticker::text)), '0'),
                                                   'despues', lpad(v_sticker::text, greatest(4, length(v_sticker::text)), '0'));
      end if;
      if v_prendas <> v_actual.prendas then
        v_rastro := v_rastro || jsonb_build_object('bolsa', v_id, 'campo', 'prendas', 'antes', v_actual.prendas::text, 'despues', v_prendas::text);
      end if;
      -- Con una sola bolsa, su monto es el del papel: se dice una vez.
      if v_monto_b <> v_actual.monto and v_varias then
        v_rastro := v_rastro || jsonb_build_object('bolsa', v_id, 'campo', 'monto', 'antes', v_actual.monto::text, 'despues', v_monto_b::numeric(12, 2)::text);
      end if;
    end if;
  end loop;
  if v_suma_monto <> v_monto then
    raise exception 'Las bolsas suman S/ % y el ticket dice S/ %: corrige los montos', to_char(v_suma_monto, 'FM999999990.00'), to_char(v_monto, 'FM999999990.00')
      using errcode = 'P0001', hint = 'bolsa_suma_monto';
  end if;

  -- Las que ya no están: se quitan solo si no salieron.
  for v_actual in select b.id, b.prendas, b.despacho_id, u.nombre as tienda
                    from retail.compra_bolsas b join retail.ubicaciones u on u.id = b.ubicacion_destino_id
                   where b.papel_id = p_papel_id and b.estado = 'vigente' and not (b.id = any (v_ids))
                   order by b.id loop
    if v_actual.despacho_id is not null then
      raise exception 'La bolsa de % ya salió: no se quita', v_actual.tienda using errcode = 'P0001', hint = 'compra_corregir_bolsa_salio';
    end if;
    v_rastro := v_rastro || jsonb_build_object('bolsa', v_actual.id, 'campo', 'bolsa_quitada', 'antes', v_actual.prendas::text, 'despues', null);
  end loop;

  -- El día: sin decirlo, el que tenía. Se revisa si cambia, si la plata recién sale ahora o si se suma una tienda.
  v_fecha := coalesce(p_fecha, v_papel.fecha);
  if v_fecha <> v_papel.fecha or (v_pagado > 0 and v_papel.pagado = 0)
     or exists (select 1 from unnest(v_destinos) x where not exists (select 1 from retail.compra_bolsas b where b.papel_id = p_papel_id and b.estado = 'vigente' and b.ubicacion_destino_id = x)) then
    perform retail.fn_exigir_fecha_del_papel(v_fecha, v_destinos, v_pagado > 0);
  end if;

  -- El rastro del papel.
  if p_proveedor_id <> v_papel.proveedor_id then
    v_antes := (select p.nombre from retail.proveedores p where p.id = v_papel.proveedor_id);
    v_despues := (select p.nombre from retail.proveedores p where p.id = p_proveedor_id);
    -- Dos registros con el mismo nombre son dos proveedores: el rastro lo dice, en vez de no decir nada.
    v_rastro := v_rastro || jsonb_build_object('campo', 'proveedor', 'antes', v_antes, 'despues', case when v_despues = v_antes then v_despues || ' (otro registro)' else v_despues end);
  end if;
  if p_marca_id is distinct from v_marca_antes then
    v_antes := (select m.nombre from retail.marcas m where m.id = v_marca_antes);
    v_despues := (select m.nombre from retail.marcas m where m.id = p_marca_id);
    v_rastro := v_rastro || jsonb_build_object('campo', 'marca', 'antes', v_antes, 'despues', case when v_despues = v_antes then v_despues || ' (otro registro)' else v_despues end);
  end if;
  if v_tipo <> v_papel.tipo then
    v_rastro := v_rastro || jsonb_build_object('campo', 'tipo', 'antes', v_papel.tipo, 'despues', v_tipo);
  end if;
  if v_monto <> v_papel.monto then
    v_rastro := v_rastro || jsonb_build_object('campo', 'monto', 'antes', v_papel.monto::text, 'despues', v_monto::numeric(12, 2)::text);
  end if;
  if v_pagado <> v_papel.pagado then
    v_rastro := v_rastro || jsonb_build_object('campo', 'pagado', 'antes', v_papel.pagado::text, 'despues', v_pagado::numeric(12, 2)::text);
  end if;
  if v_medio is distinct from v_papel.medio_pago then
    v_rastro := v_rastro || jsonb_build_object('campo', 'medio_pago', 'antes', v_papel.medio_pago, 'despues', v_medio);
  end if;
  if v_fecha <> v_papel.fecha then
    v_rastro := v_rastro || jsonb_build_object('campo', 'fecha', 'antes', v_papel.fecha::text, 'despues', v_fecha::text);
  end if;
  if v_foto is distinct from v_papel.foto_ruta then
    v_rastro := v_rastro || jsonb_build_object('campo', 'foto', 'antes', v_papel.foto_ruta, 'despues', v_foto);
  end if;
  if jsonb_array_length(v_rastro) = 0 then
    raise exception 'No cambiaste nada' using errcode = 'P0001', hint = 'compra_corregir_sin_cambios';
  end if;

  perform set_config('retail.compra_corrigiendo', 'si', true);
  update retail.compra_papeles
     set proveedor_id = p_proveedor_id, tipo = v_tipo, monto = v_monto, pagado = v_pagado, medio_pago = v_medio, fecha = v_fecha, foto_ruta = v_foto
   where id = p_papel_id
     and (proveedor_id, tipo, monto, pagado, medio_pago, fecha, foto_ruta) is distinct from (p_proveedor_id, v_tipo, v_monto, v_pagado, v_medio, v_fecha, v_foto);
  perform set_config('retail.compra_corrigiendo', '', true);

  -- Dos compradoras con el mismo sticker en el mismo instante pasan juntas la revisión de arriba: la segunda tropieza con el índice y aquí se le
  -- responde como si hubiera llegado después (como en `apuntar_bolsas`).
  begin
    -- Primero se sueltan las que se van y las que cambian de tienda o de sticker: así dos bolsas se los pueden intercambiar.
    update retail.compra_bolsas b set estado = 'anulada'
     where b.papel_id = p_papel_id and b.estado = 'vigente'
       and (not (b.id = any (v_ids)) or b.id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_final) x where (x ->> 'mueve')::boolean));
    update retail.compra_bolsas b
       set estado = 'vigente', ubicacion_destino_id = (x ->> 'destino')::uuid, marca_id = p_marca_id, sticker = (x ->> 'sticker')::integer,
           prendas = (x ->> 'prendas')::integer, monto = (x ->> 'monto')::numeric
      from jsonb_array_elements(v_final) x
     where b.id = (x ->> 'id')::uuid and not (x ->> 'nueva')::boolean
       and (b.estado, b.ubicacion_destino_id, b.marca_id, b.sticker, b.prendas, b.monto)
           is distinct from ('vigente', (x ->> 'destino')::uuid, p_marca_id, (x ->> 'sticker')::integer, (x ->> 'prendas')::integer, (x ->> 'monto')::numeric);
    insert into retail.compra_bolsas (id, papel_id, ubicacion_destino_id, marca_id, sticker, prendas, monto, creada_por)
    select (x ->> 'id')::uuid, p_papel_id, (x ->> 'destino')::uuid, p_marca_id, (x ->> 'sticker')::integer, (x ->> 'prendas')::integer, (x ->> 'monto')::numeric, v_actor
      from jsonb_array_elements(v_final) x
     where (x ->> 'nueva')::boolean;
  exception when unique_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    if v_restriccion = 'compra_bolsas_sticker_vigente' then
      raise exception 'Uno de los stickers ya está en otra bolsa: revisa los números' using errcode = 'P0001', hint = 'bolsa_sticker_repetido';
    end if;
    raise;
  end;

  insert into retail.compra_correcciones (lote, papel_id, compra_bolsa_id, campo, antes, despues, corregida_por)
  select p_lote, p_papel_id, (x ->> 'bolsa')::uuid, x ->> 'campo', x ->> 'antes', x ->> 'despues', v_actor
    from jsonb_array_elements(v_rastro) x;

  -- Actividad (ADR-0207), sin montos. Si falla, la corrección igual queda.
  begin
    perform retail.fn_actividad_anotar('ordenes_compra', 'compra_corregida',
      'corrigió una compra a ' || (select pr.nombre from retail.proveedores pr where pr.id = p_proveedor_id) || ': '
        || retail.fn_actividad_cuantas(jsonb_array_length(v_rastro), 'dato', 'datos'),
      v_actor, retail.fn_actividad_terminal_ahora(), null, null, 'compra_papeles', p_papel_id::text, now(),
      jsonb_build_object('papel_id', p_papel_id, 'lote', p_lote, 'cambios', jsonb_array_length(v_rastro)), 'vivo');
  exception when others then
    raise warning 'actividad: no se anotó la corrección de la compra %: %', p_papel_id, sqlerrm;
  end;

  return jsonb_build_object('papel_id', p_papel_id, 'lote', p_lote, 'ya_estaba', false, 'cambios', jsonb_array_length(v_rastro), 'monto', v_monto, 'pagado', v_pagado,
                            'tiene', retail.fn_mi_plata_tiene(v_actor), 'bolsas', retail.fn_bolsas_del_papel(p_papel_id));
end $f$;
comment on function retail.corregir_compra_por_bolsas(uuid, uuid, text, uuid, uuid, text, numeric, text, numeric, text, jsonb, date) is
  'La compradora corrige una compra suya anotada por bolsa (ADR-0782): recibe la compra como debe quedar, cambia lo distinto y deja el rastro.';
revoke all on function retail.corregir_compra_por_bolsas(uuid, uuid, text, uuid, uuid, text, numeric, text, numeric, text, jsonb, date) from public, anon;
grant execute on function retail.corregir_compra_por_bolsas(uuid, uuid, text, uuid, uuid, text, numeric, text, numeric, text, jsonb, date) to authenticated;

-- Lo que lee la pantalla para corregirla.
select pg_temp.reemplazar('retail.fn_compra_para_corregir(uuid)',
$v$'medio_pago', v_papel.medio_pago, 'fecha', v_papel.fecha),$v$,
$v$'medio_pago', v_papel.medio_pago, 'fecha', v_papel.fecha,
      -- ADR-0782: una compra por bolsa se corrige entera, en el mismo formulario con el que se anotó.
      'marca_id', (select b.marca_id from retail.compra_bolsas b where b.papel_id = v_papel.id and b.estado = 'vigente' order by b.creada_en, b.id limit 1),
      'con_foto', v_papel.foto_ruta is not null),
    'bolsas', retail.fn_bolsas_del_papel(v_papel.id),
    'huella', retail.fn_compra_bolsas_huella(v_papel.id),$v$, 1);

-- El rastro dice de qué tienda es la bolsa; de una foto, que cambió (nunca su ruta).
select pg_temp.reemplazar('retail.fn_compra_correcciones(uuid)',
$v$'campo', c.campo, 'antes', c.antes, 'despues', c.despues,$v$,
$v$'campo', c.campo,
                              'antes', case when c.campo = 'foto' then case when c.antes is not null then 'si' end else c.antes end,
                              'despues', case when c.campo = 'foto' then case when c.despues is not null then 'si' end else c.despues end,
                              -- ADR-0782: la bolsa que cambió, por su tienda.
                              'bolsa', (select u.nombre from retail.compra_bolsas b join retail.ubicaciones u on u.id = b.ubicacion_destino_id where b.id = c.compra_bolsa_id),$v$, 1);

-- «Mis compras»: si hay foto, si una compra por bolsa se puede corregir desde aquí, y la ronda abierta entera (más las 30 últimas de siempre).
select pg_temp.reemplazar('retail.fn_mi_plata_compras()',
$v$    'persona', true,
$v$,
$v$    'persona', true,
    'corrige_bolsas', true /* ADR-0782 */,
$v$, 1);
select pg_temp.reemplazar('retail.fn_mi_plata_compras()',
$v$'creado_en', c.created_at,$v$,
$v$'creado_en', c.created_at, 'con_foto', c.foto_ruta is not null,$v$, 1);
select pg_temp.reemplazar('retail.fn_mi_plata_compras()',
$v$(select * from retail.fondo_plata_anotada x where x.persona_id = v_persona order by x.created_at desc limit 30)$v$,
$v$(select * from retail.fondo_plata_anotada x where x.persona_id = v_persona
                 and (x.ronda_id = (select r.id from retail.compra_rondas r where r.persona_id = v_persona and r.cerrada_en is null)
                      or x.id in (select y.id from retail.fondo_plata_anotada y where y.persona_id = v_persona order by y.created_at desc limit 30)))$v$, 1);
select pg_temp.reemplazar('retail.fn_mi_plata_compras()',
$v$(select * from retail.compra_papeles x where x.persona_id = v_persona order by x.created_at desc limit 30)$v$,
$v$(select * from retail.compra_papeles x where x.persona_id = v_persona
                 and (x.ronda_id = (select r.id from retail.compra_rondas r where r.persona_id = v_persona and r.cerrada_en is null)
                      or x.id in (select y.id from retail.compra_papeles y where y.persona_id = v_persona order by y.created_at desc limit 30)))$v$, 1);
select pg_temp.reemplazar('retail.fn_mi_plata_compras()',
$v$(select * from retail.compra_gastos x where x.persona_id = v_persona order by x.created_at desc limit 30)$v$,
$v$(select * from retail.compra_gastos x where x.persona_id = v_persona
                 and (x.ronda_id = (select r.id from retail.compra_rondas r where r.persona_id = v_persona and r.cerrada_en is null)
                      or x.id in (select y.id from retail.compra_gastos y where y.persona_id = v_persona order by y.created_at desc limit 30)))$v$, 1);

-- «Mis envíos»: un envío anulado sigue diciendo qué bolsas llevaba, aunque ya estén por salir otra vez.
select pg_temp.reemplazar('retail.fn_mis_envios()',
$v$                             + (select coalesce(sum(b.prendas), 0)::integer from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente'),$v$,
$v$                             + (select coalesce(sum(b.prendas), 0)::integer from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente')
                             -- ADR-0782: y las que llevaba, si se anuló.
                             + (select coalesce(sum(b.prendas), 0)::integer from retail.compra_bolsas b where d.estado = 'anulado' and b.despachos_anulados @> array[d.id]),$v$, 1);
select pg_temp.reemplazar('retail.fn_mis_envios()',
$v$                                  from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente'), '[]'::jsonb)$v$,
$v$                                  from retail.compra_bolsas b where (b.despacho_id = d.id and b.estado = 'vigente')
                                                                       or (d.estado = 'anulado' and b.despachos_anulados @> array[d.id])), '[]'::jsonb)$v$, 1);
select pg_temp.reemplazar('retail.fn_mis_envios()',
$v$                    select b.papel_id from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente') dp$v$,
$v$                    select b.papel_id from retail.compra_bolsas b where (b.despacho_id = d.id and b.estado = 'vigente')
                                                                       or (d.estado = 'anulado' and b.despachos_anulados @> array[d.id])) dp$v$, 1);

-- Al anularse un envío, por cualquier camino, sus bolsas vuelven a estar por salir.
create or replace function retail.fn_despacho_anulado_suelta_bolsas()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $f$
begin
  update retail.compra_bolsas b
     set despachos_anulados = b.despachos_anulados || new.id, despacho_id = null
   where b.despacho_id = new.id;
  return null;
end $f$;
revoke all on function retail.fn_despacho_anulado_suelta_bolsas() from public, anon, authenticated;
create or replace trigger trg_despacho_anulado_suelta_bolsas
  after update of estado on retail.despachos
  for each row when (new.estado = 'anulado' and old.estado is distinct from 'anulado')
  execute function retail.fn_despacho_anulado_suelta_bolsas();

-- ===== PARTE 3 · Quién puede llamarla por otra persona, y las bolsas que ya estaban en un envío anulado =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

insert into retail.funciones_por_otra_persona (funcion) values ('corregir_compra_por_bolsas') on conflict (funcion) do nothing;

update retail.compra_bolsas b
   set despachos_anulados = b.despachos_anulados || b.despacho_id, despacho_id = null
  from retail.despachos d
 where d.id = b.despacho_id and d.estado = 'anulado';
