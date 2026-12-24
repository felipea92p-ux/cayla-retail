-- ============================================================================
-- 20261223220000 — Cada función que una cuenta puede llamar pregunta si es del equipo (ADR-0770)
--
-- EL PROBLEMA PRIMERO. Las cuentas de retail son las del proyecto que comparte con Dynamic: tener sesión no es ser del equipo
-- (20261015221000 y 20261015222000 ya lo dejaron dicho para las tablas y para siete funciones). Una función `security definer` no pasa
-- por las reglas de fila: la pregunta tiene que estar escrita en ella. Hasta hoy eso dependía de que cada quien se acordara, y nada
-- avisaba si faltaba. Esta migración la pone donde faltaba; la prueba `pnpm pruebas:puerta-de-cada-funcion` vigila las que vengan.
--
-- QUÉ CAMBIA
--   1. Catorce lecturas preguntan `fn_tiene_acceso_retail()`, la misma puerta de la ficha de la prenda (`productos_select`), UNA vez por
--      llamada. Sin acceso no sale ninguna fila, sin error (igual que una tabla).
--   2. Lo propio de una persona (su fondo por rendir, las fotos de sus gastos, sus ventas) pide lo mismo: es parte del ERP.
--   3. Cuatro que guardan dicen que no (`42501`).
--   4. Seis también corren sin persona: la semilla, los disparadores de `variantes` en una migración, el precio que lee la tienda web, y
--      el barrido de cada 5 minutos que emite las notas de crédito de los cambios (`api/lucode/reintentar`, con la llave del servidor).
--      Sin sesión siguen EXACTAMENTE igual; con una persona, piden la puerta.
--   5. Las dos que cuentan campañas por fecha (`fn_campanas_en_sede`, `fn_ofertas_de_grupo`): lo de hoy sigue siendo público, la tienda
--      web también lo muestra; lo de una fecha que viene pide la puerta (sin sesión, igual que antes).
--   6. Nueve piezas que solo usan otras funciones de la base dejan de poder llamarse desde fuera. Su cuerpo no cambia.
--
-- QUÉ NO CAMBIA. Para el líder, un integrante y una terminal activa, ni una fila ni una columna; tampoco las firmas, los ajustes ni los
-- permisos de las que sí llama la web. La tienda web entra sin persona: lo que lee (`tienda_*`) sale igual.
-- LO QUE CUESTA. Unas 50 millonésimas de segundo por llamada, medido sobre la base de main (menos de 20 con la identidad de 20261223002000).
--
-- DECIDÍ quitar el permiso a las piezas internas en vez de ponerles la puerta: «¿es líder?», «¿está de turno?», «¿el mes está cerrado?» son
-- respuestas con las que otra regla frena, y un «no» que quiere decir «no te contesto» la abriría. DESCARTÉ tocar `fn_intento_con_huella`
-- (la pasa cada venta): al que vuelve con el mismo identificador al azar y el mismo contenido solo se le repite su propia respuesta.
--
-- CANDADO. Corre primero: el cuerpo vivo de cada función tiene que ser el de main o el de este archivo; si no, aborta diciendo cuál. Las
-- treinta y una estaban en producción con el cuerpo de main el 2026-12-23.
--
-- CÓMO SE PEGA EN PRODUCCIÓN — UNA SOLA EJECUCIÓN, el archivo entero con sus comentarios (el candado mira el texto exacto), con las tiendas
-- cerradas. Son `create or replace` y `revoke`: sin tablas, sin políticas, sin disparadores. Idempotente: se puede pegar dos veces. Termina
-- con «QUEDÓ BIEN». La web no cambia: da igual pegarla antes o después de publicar. No depende de las migraciones del ADR-0762 ni al revés.
-- PARA VOLVER ATRÁS: `node scripts/pruebas/puerta_de_cada_funcion.mjs --volver-atras` imprime el SQL que deja las cuarenta como estaban (no
-- toca ninguna base).
-- SE ROMPE SI:
--   · una migración POSTERIOR reescribe una de estas funciones copiando un archivo anterior: pierde la puerta (la prueba sale roja);
--   · alguien le quita el «sin sesión» a una de las seis del punto 4: el barrido deja de emitir notas, la tienda web se queda sin precios y
--     una migración no puede crear tallas;
--   · una pantalla empieza a llamar directo a una pieza interna: recibe «permission denied» (dale una función propia, con la puerta).
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
do $candado$
declare r record; v_md5 text;
begin
  for r in select * from (values
    -- el cuerpo de main · el de este archivo
    ('retail.fn_productos(text, uuid, text, text, numeric, numeric, text, integer, integer, text, uuid, uuid)', array['ac1a32bd1089ffc52e4b2158aeb2266b', '133e1aff4cfb8cd6c7c6620f30c1a13e']),
    ('retail.fn_productos_resumen(text, uuid, text, text, numeric, numeric, uuid, uuid)', array['8205ce3f6ee8c9038073d117766c45ef', 'fe6b14e7e96f73198fa7f11e1e141393']),
    ('retail.fn_cuentas_para_elegir(text, uuid)', array['b6e07b5f08b37f331a78a57f33f662b2', '5ef8b6776987ab612e351ecd819bb05b']),
    ('retail.fn_producto_origen(uuid[])', array['bbb4ac9f40ae7d0ab9eb0aae7acb99eb', '32c36dc9a6451978ebf6fd15d25967e5']),
    ('retail.fn_cotizacion_maquila_vigente(uuid)', array['b70c97edd28211b6e63a600d77ea11ec', 'ef72a106b49c38f2e3a03e5c30bd9555']),
    ('retail.fn_precio_para_cambio(uuid, uuid, uuid)', array['4c06f6393171e37b4d8153afdae4297a', 'c9859d15fb466ae84b3e36b9c0970453']),
    ('retail.fn_precios_en_sede(uuid)', array['13fdb2d57d316c6f53ce4830ba30bc5c', 'd422dfffd0250f4139f7b3551229796e']),
    ('retail.fn_precios_sede_producto(uuid)', array['8c30df513d06aceca010a2c78140e0ec', '387c3d89fc0b2df8838a1d00fb0841bd']),
    ('retail.fn_precios_sede_variantes_producto(uuid)', array['159b43c6ce9972ca8d8eb73a2eb8bd6d', '84a14ddef8a2e9705e219f4d55c45776']),
    ('retail.fn_temporada_efectiva(uuid)', array['e96b3c6c51fd12ca712e76d63efd6448', 'b5c12a10d9bf33fe3ab27965c7bf09d1']),
    ('retail.campanas_sedes()', array['c0386ec75e53400b87ec63666faeca98', '3941d00ad2881ee2814505351bb73556']),
    ('retail.fn_aliadas_en_campanas()', array['13619e3825c33eb5c8c5d4c07c0864b6', '50c2cbb6d97587e65a874389748ada25']),
    ('retail.fn_carga_inicial_sedes()', array['b75987d2347fc4a51a268a109b0a704c', '3845dacc6cbd8a9ad55dc6268b1e08c8']),
    ('retail.fn_fotos_por_qr_llegadas(uuid)', array['fbcd3eb4221bcb165a721a33d3169f04', 'd707ae5e1290bba55e5629120f65053c']),
    ('retail.fn_mi_fondo_cuenta()', array['0cf7564d728454d58c79576df454a5aa', '7536026f02f23e0482877ec754d9ff23']),
    ('retail.fn_mi_fondo()', array['43b5f10259b3c881743b398f230e42b9', '4ec20997d527897cee2310982e319ea4']),
    ('retail.fn_puede_tocar_fotos_gasto_viaje(uuid)', array['2cea762974f321aad4c496f13dbce46d', '9a8464524f3b218bdb268a3eda1a5370']),
    ('retail.fn_mis_ventas_del_dia(uuid)', array['c64f798882b3c62747efcbec5e3bf40b', 'f0998faac5fbc42e0c38c726b69506a8']),
    ('retail.fn_mis_ventas_por_dia(date, date)', array['c6706bddbfe7d18fafe52c8434eda16e', 'de14f0d3e2858cc1bc63ddb1ee7a4df0']),
    ('retail.devolver_rendicion_fondo(uuid, text)', array['76a31dba17b15d7b785ffc8fc6d8c017', 'd44d10efadc53d123526d8b0ef655a73']),
    ('retail.fn_resolver_intento(text, uuid)', array['ef5c71a842770f21fe64960f49c8e7e1', 'b7c339b4af8c6a172e4e79e8fa7e1735']),
    ('retail.fn_guardar_mensaje_pedidos_web(text)', array['b8377cf4718c21d24b23022125241067', '90160bb460bc950f0489c2ab0b8a5dce']),
    ('retail.marcar_foto_por_qr_recogida(uuid)', array['11708a3dd25aab8c53ce0084bc026177', 'f3a31674dd7bce43198d27af362da224']),
    ('retail.fn_variantes_con_costo_oficial(uuid[])', array['54b0a12299ac132d41bf0a0e7b592faf', '4eeb695bab0c0a4a12e4d1cbeb4b35c1']),
    ('retail.fn_asignar_codigo_producto(uuid)', array['5f03dcf12a517eb531a21a7687038982', 'c1943bfb7405b8afc20ad32e5bfa7c61']),
    ('retail.fn_asignar_codigo_variante(uuid)', array['0bbcfb8f7b1f8b247daec08b050c3db7', '8f481f56719f148274943952b09cff48']),
    ('retail.fn_producto_tiene_precio_de_tienda(uuid)', array['0d5ed3909b8fa1f35201c44d0393c2ff', '932808fb165c6bb5157aaf13fac459a4']),
    ('retail.fn_precio_en_sede(uuid, uuid)', array['0be349336009def6660228537f0b7316', '3b8d1be10f44f7ef2f270375e7f13506']),
    ('retail.fn_emitir_notas_de_cambios_pendientes()', array['f9c34217ed40e4c84dda3afb2ac52f94', '76242305b035df3a7ac78d1a02b7e7e5']),
    ('retail.fn_campanas_en_sede(date, integer, uuid[], uuid)', array['377d3089aaf34f4f64e2e720b68286b2', '9b99163c49ba519b57dea913d0c7a6b1']),
    ('retail.fn_ofertas_de_grupo(date, uuid, jsonb, integer)', array['de2eb44b335102341c2227e0d483a0d8', 'ea8f226e4f4f84b4879023f43c2e33c0'])
  ) as t(firma, validos) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is null then
      raise exception 'Falta %: esta migración no la crea, solo le pone la puerta.', r.firma;
    end if;
    if not (v_md5 = any (r.validos)) then
      raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Compara su definición real antes de pegar.', r.firma, v_md5;
    end if;
  end loop;
end
$candado$;

create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  -- Ya aplicado: el texto nuevo está. Se mira primero porque el viejo puede seguir dentro del nuevo.
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ============================== 1. Las que leen: a quien no es del equipo no le sale ninguna fila ==============================
select pg_temp.reemplazar_anclado(
  'retail.fn_productos(text, uuid, text, text, numeric, numeric, text, integer, integer, text, uuid, uuid)',
  $v$begin
  if p_estado is not null and p_estado not in ('activo', 'descontinuado') then$v$,
  $n$begin
  -- ADR-0770: la puerta de la ficha (`productos_select`), una vez.
  if retail.fn_tiene_acceso_retail() is not true then return; end if;
  if p_estado is not null and p_estado not in ('activo', 'descontinuado') then$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_productos_resumen(text, uuid, text, text, numeric, numeric, uuid, uuid)',
  $v$begin
  if p_estado is not null and p_estado not in ('activo', 'descontinuado') then$v$,
  $n$begin
  -- ADR-0770: la puerta de la ficha (`productos_select`), una vez.
  if retail.fn_tiene_acceso_retail() is not true then return; end if;
  if p_estado is not null and p_estado not in ('activo', 'descontinuado') then$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_cuentas_para_elegir(text, uuid)',
  $v$begin
  if v_clase not in ('cobro', 'pago', 'reembolso') then$v$,
  $n$begin
  -- ADR-0770: la puerta del equipo, una vez.
  if retail.fn_tiene_acceso_retail() is not true then return; end if;
  if v_clase not in ('cobro', 'pago', 'reembolso') then$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_producto_origen(uuid[])',
  $v$  where o.producto_id = any(p_producto_ids);$v$,
  $n$  where o.producto_id = any(p_producto_ids)
    and (select retail.fn_tiene_acceso_retail());  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_cotizacion_maquila_vigente(uuid)',
  $v$    and vigente_hasta >= retail.fn_hoy_lima()$v$,
  $n$    and vigente_hasta >= retail.fn_hoy_lima()
    and (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_precio_para_cambio(uuid, uuid, uuid)',
  $v$   where vi.id = p_venta_item_id;$v$,
  $n$   where vi.id = p_venta_item_id
     and (select retail.fn_tiene_acceso_retail());  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_precios_en_sede(uuid)',
  $v$           where auth.uid() is not null
$v$,
  $n$           where (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada
$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_precios_sede_producto(uuid)',
  $v$   where ps.producto_id = p_producto_id and ps.archivado_en is null and auth.uid() is not null$v$,
  $n$   where ps.producto_id = p_producto_id and ps.archivado_en is null
     and (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_precios_sede_variantes_producto(uuid)',
  $v$   where v.producto_id = p_producto_id and pv.archivado_en is null and auth.uid() is not null$v$,
  $n$   where v.producto_id = p_producto_id and pv.archivado_en is null
     and (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_temporada_efectiva(uuid)',
  $v$  select * from retail.fn_temporada_efectiva_nucleo(p_producto_id, false);$v$,
  $n$  select * from retail.fn_temporada_efectiva_nucleo(p_producto_id, false)
   where (select retail.fn_tiene_acceso_retail());  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.campanas_sedes()',
  $v$  select cs.etiqueta_id, cs.ubicacion_id from retail.campana_sedes cs$v$,
  $n$  select cs.etiqueta_id, cs.ubicacion_id from retail.campana_sedes cs
   where (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_aliadas_en_campanas()',
  $v$   where e.id <> retail.fn_empresa_casa_id() and e.activo$v$,
  $n$   where e.id <> retail.fn_empresa_casa_id() and e.activo
     and (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_carga_inicial_sedes()',
  $v$       where u.activo), '[]'::jsonb));$v$,
  $n$       where u.activo), '[]'::jsonb))
   where (select retail.fn_tiene_acceso_retail());  -- ADR-0770: una vez por llamada$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_fotos_por_qr_llegadas(uuid)',
  $v$  where a.qr_id = p_qr_id and a.recogida_en is null and q.cuenta = auth.uid()$v$,
  $n$  where a.qr_id = p_qr_id and a.recogida_en is null and q.cuenta = auth.uid()
    and (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada$n$
);

-- ============================== 2. Lo propio de una persona (su fondo, sus gastos, sus ventas) también es del ERP ==============================
select pg_temp.reemplazar_anclado(
  'retail.fn_mi_fondo_cuenta()',
  $v$  if auth.uid() is null or retail.fn_es_terminal() then$v$,
  $n$  -- ADR-0770: la puerta del equipo. Por aquí pasan el ciclo, el resumen y la rendición del fondo propio.
  if retail.fn_tiene_acceso_retail() is not true or retail.fn_es_terminal() then$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_mi_fondo()',
  $v$  if auth.uid() is null or retail.fn_es_terminal() then$v$,
  $n$  -- ADR-0770: la puerta del equipo, una vez.
  if retail.fn_tiene_acceso_retail() is not true or retail.fn_es_terminal() then$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_puede_tocar_fotos_gasto_viaje(uuid)',
  $v$         where g.id = p_gasto_id and c.tipo = 'fondo' and c.persona_id = retail.fn_persona_de_la_cuenta());$v$,
  $n$         where g.id = p_gasto_id and c.tipo = 'fondo' and c.persona_id = retail.fn_persona_de_la_cuenta()
           -- ADR-0770: la puerta del equipo, una vez. Por aquí pasan ver, subir y quitar las fotos de los gastos propios.
           and (select retail.fn_tiene_acceso_retail()));$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_mis_ventas_del_dia(uuid)',
  $v$    select case
             when exists (select 1 from retail.fn_terminal_actual() t where t.id is not null) then null$v$,
  $n$    select case
             when retail.fn_tiene_acceso_retail() is not true then null  -- ADR-0770: la puerta del equipo, una vez
             when exists (select 1 from retail.fn_terminal_actual() t where t.id is not null) then null$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_mis_ventas_por_dia(date, date)',
  $v$  if exists (select 1 from retail.fn_terminal_actual() t where t.id is not null) then
    return;
  end if;$v$,
  $n$  -- ADR-0770: la puerta del equipo, una vez.
  if retail.fn_tiene_acceso_retail() is not true then return; end if;
  if exists (select 1 from retail.fn_terminal_actual() t where t.id is not null) then
    return;
  end if;$n$
);

-- ============================== 3. Las que guardan: a quien no es del equipo se le dice que no ==============================
select pg_temp.reemplazar_anclado(
  'retail.devolver_rendicion_fondo(uuid, text)',
  $v$begin
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then$v$,
  $n$begin
  -- ADR-0770: la puerta del equipo, antes de mirar nada.
  if retail.fn_tiene_acceso_retail() is not true then
    raise exception 'No tienes acceso a retail.' using errcode = '42501', hint = 'sin_acceso_retail';
  end if;
  if nullif(btrim(coalesce(p_motivo, '')), '') is null then$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_resolver_intento(text, uuid)',
  $v$begin
  if p_token is null then$v$,
  $n$begin
  -- ADR-0770: la puerta del equipo, antes de mirar nada.
  if retail.fn_tiene_acceso_retail() is not true then
    raise exception 'No tienes acceso a retail.' using errcode = '42501', hint = 'sin_acceso_retail';
  end if;
  if p_token is null then$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_guardar_mensaje_pedidos_web(text)',
  $v$    raise exception 'Inicia sesión con tu cuenta para guardar tu mensaje.' using hint = 'pedidos_web_mensaje_sin_persona';
  end if;$v$,
  $n$    raise exception 'Inicia sesión con tu cuenta para guardar tu mensaje.' using hint = 'pedidos_web_mensaje_sin_persona';
  end if;
  -- ADR-0770: la puerta del equipo.
  if retail.fn_tiene_acceso_retail() is not true then
    raise exception 'No tienes acceso a retail.' using errcode = '42501', hint = 'sin_acceso_retail';
  end if;$n$
);
select pg_temp.reemplazar_anclado(
  'retail.marcar_foto_por_qr_recogida(uuid)',
  $v$   where a.id = p_archivo_id and q.id = a.qr_id and a.recogida_en is null and q.cuenta = auth.uid()$v$,
  $n$   where a.id = p_archivo_id and q.id = a.qr_id and a.recogida_en is null and q.cuenta = auth.uid()
     and (select retail.fn_tiene_acceso_retail())  -- ADR-0770: una vez por llamada$n$
);

-- ============================== 4. Las que también corren sin persona: sin sesión siguen igual ==============================
select pg_temp.reemplazar_anclado(
  'retail.fn_variantes_con_costo_oficial(uuid[])',
  $v$  where ch.variante_id = any (p_ids);$v$,
  $n$  where ch.variante_id = any (p_ids)
    -- ADR-0770: la puerta del equipo, una vez. Sin sesión (el disparador de `variantes` en una migración) responde igual que antes.
    and (select auth.uid() is null or retail.fn_tiene_acceso_retail());$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_asignar_codigo_producto(uuid)',
  $v$declare v_codigo text; v_prefijo text; v_n integer;
begin
$v$,
  $n$declare v_codigo text; v_prefijo text; v_n integer;
begin
  -- ADR-0770: la puerta del equipo. Sin sesión (la semilla, una migración) sigue igual.
  if auth.uid() is not null and retail.fn_tiene_acceso_retail() is not true then
    raise exception 'No tienes acceso a retail.' using errcode = '42501', hint = 'sin_acceso_retail';
  end if;
$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_asignar_codigo_variante(uuid)',
  $v$declare v_codigo text; v_base text; v_producto_id uuid; v_color_codigo text; v_talla text; v_sku text;
begin
$v$,
  $n$declare v_codigo text; v_base text; v_producto_id uuid; v_color_codigo text; v_talla text; v_sku text;
begin
  -- ADR-0770: la puerta del equipo. Sin sesión (la semilla, una migración que crea tallas) sigue igual.
  if auth.uid() is not null and retail.fn_tiene_acceso_retail() is not true then
    raise exception 'No tienes acceso a retail.' using errcode = '42501', hint = 'sin_acceso_retail';
  end if;
$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_producto_tiene_precio_de_tienda(uuid)',
  $v$  select exists (select 1 from retail.precios_sede_prenda ps where ps.producto_id = p_producto_id and ps.archivado_en is null)
      or exists (select 1 from retail.precios_sede_variante pv join retail.variantes vv on vv.id = pv.variante_id
                  where vv.producto_id = p_producto_id and pv.archivado_en is null);$v$,
  $n$  -- ADR-0770: la puerta del equipo, una vez. Sin sesión (el disparador de `variantes` en una migración) responde igual que antes.
  select (select auth.uid() is null or retail.fn_tiene_acceso_retail())
     and (exists (select 1 from retail.precios_sede_prenda ps where ps.producto_id = p_producto_id and ps.archivado_en is null)
       or exists (select 1 from retail.precios_sede_variante pv join retail.variantes vv on vv.id = pv.variante_id
                   where vv.producto_id = p_producto_id and pv.archivado_en is null));$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_precio_en_sede(uuid, uuid)',
  $v$  select x.precio from retail.fn_precios_en_sedes(array[p_variante_id], array[p_ubicacion_id]) as x;$v$,
  $n$  select x.precio from retail.fn_precios_en_sedes(array[p_variante_id], array[p_ubicacion_id]) as x
   -- ADR-0770: la puerta del equipo, una vez. Sin sesión (la tienda web, una migración) responde igual que antes.
   where (select auth.uid() is null or retail.fn_tiene_acceso_retail());$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_emitir_notas_de_cambios_pendientes()',
  $v$begin
  -- Las notas por emitir cuya original ya está aceptada. Cada una en su propio bloque: si una falla, se anota y siguen las demás.$v$,
  $n$begin
  -- ADR-0770: la puerta del equipo. El barrido de cada 5 minutos entra con la llave del servidor, sin persona: sigue igual.
  if auth.uid() is not null and retail.fn_tiene_acceso_retail() is not true then
    raise exception 'No tienes acceso a retail.' using errcode = '42501', hint = 'sin_acceso_retail';
  end if;
  -- Las notas por emitir cuya original ya está aceptada. Cada una en su propio bloque: si una falla, se anota y siguen las demás.$n$
);

-- ============================== 5. Las campañas por fecha: hoy, como siempre; una fecha que viene, solo el equipo ==============================
select pg_temp.reemplazar_anclado(
  'retail.fn_campanas_en_sede(date, integer, uuid[], uuid)',
  $v$  order by x.variante_id, x.etiqueta_id, x.descuento_pct desc$v$,
  $n$  -- ADR-0770: lo que una oferta da HOY es público (la tienda web también lo muestra); lo que viene, del equipo. Una vez por llamada.
  where p_hoy <= retail.fn_hoy_lima() or (select auth.uid() is null or retail.fn_tiene_acceso_retail())
  order by x.variante_id, x.etiqueta_id, x.descuento_pct desc$n$
);
select pg_temp.reemplazar_anclado(
  'retail.fn_ofertas_de_grupo(date, uuid, jsonb, integer)',
  $v$  join repartido r on r.linea = l.linea
  order by l.linea$v$,
  $n$  join repartido r on r.linea = l.linea
  -- ADR-0770: lo que una oferta da HOY es público (la tienda web también lo muestra); lo que viene, del equipo. Una vez por llamada.
  where p_hoy <= retail.fn_hoy_lima() or (select auth.uid() is null or retail.fn_tiene_acceso_retail())
  order by l.linea$n$
);

-- ============================== 6. Las piezas internas: solo las llama la base ==============================
-- Ninguna pantalla las llama. Las usan funciones `security definer` (corren como el dueño) y disparadores de tablas que una sesión
-- no escribe directo: adentro todo sigue igual. No llevan la puerta en el cuerpo A PROPÓSITO: son respuestas que otras reglas usan
-- para frenar («¿es líder?», «¿está de turno?»), y una regla no puede recibir un «no» que en realidad quiere decir «no te contesto».
revoke execute on function retail.fn_persona_presente(uuid, uuid, timestamptz) from public, anon, authenticated;  -- si una persona está de turno: la usa la firma de cada operación
revoke execute on function retail.fn_modulos_de_persona(uuid) from public, anon, authenticated;  -- los módulos de otra persona: la usa «solo alcanzas a quien está por debajo de ti»
revoke execute on function retail.fn_cuentas_del_rol(uuid) from public, anon, authenticated;  -- cuántas cuentas tiene un rol: la usa archivar un rol
revoke execute on function retail.fn_es_admin_persona(uuid) from public, anon, authenticated;  -- si otra persona es admin
revoke execute on function retail.fn_es_lider_persona(uuid) from public, anon, authenticated;  -- si otra persona es líder: la usa la venta
revoke execute on function retail.fn_exigir_otro_admin(uuid, text) from public, anon, authenticated;  -- que siempre quede un admin
revoke execute on function retail.fn_exigir_rol_de_terminal(uuid, text) from public, anon, authenticated;  -- que una terminal no reciba un rol de personas: la usan dos disparadores
revoke execute on function retail.fn_proveedor_es_del_taller(uuid) from public, anon, authenticated;  -- si un proveedor es el Taller: la usa el disparador de los lotes
revoke execute on function retail.fn_mes_cerrado(uuid, date) from public, anon, authenticated;  -- si un mes está cerrado: la usa la hora de una llegada

-- ============================== COMPROBACIÓN ==============================
do $comprobar$
declare r record; v_md5 text;
begin
  for r in select * from (values
    ('retail.fn_productos(text, uuid, text, text, numeric, numeric, text, integer, integer, text, uuid, uuid)', '133e1aff4cfb8cd6c7c6620f30c1a13e'),
    ('retail.fn_productos_resumen(text, uuid, text, text, numeric, numeric, uuid, uuid)', 'fe6b14e7e96f73198fa7f11e1e141393'),
    ('retail.fn_cuentas_para_elegir(text, uuid)', '5ef8b6776987ab612e351ecd819bb05b'),
    ('retail.fn_producto_origen(uuid[])', '32c36dc9a6451978ebf6fd15d25967e5'),
    ('retail.fn_cotizacion_maquila_vigente(uuid)', 'ef72a106b49c38f2e3a03e5c30bd9555'),
    ('retail.fn_precio_para_cambio(uuid, uuid, uuid)', 'c9859d15fb466ae84b3e36b9c0970453'),
    ('retail.fn_precios_en_sede(uuid)', 'd422dfffd0250f4139f7b3551229796e'),
    ('retail.fn_precios_sede_producto(uuid)', '387c3d89fc0b2df8838a1d00fb0841bd'),
    ('retail.fn_precios_sede_variantes_producto(uuid)', '84a14ddef8a2e9705e219f4d55c45776'),
    ('retail.fn_temporada_efectiva(uuid)', 'b5c12a10d9bf33fe3ab27965c7bf09d1'),
    ('retail.campanas_sedes()', '3941d00ad2881ee2814505351bb73556'),
    ('retail.fn_aliadas_en_campanas()', '50c2cbb6d97587e65a874389748ada25'),
    ('retail.fn_carga_inicial_sedes()', '3845dacc6cbd8a9ad55dc6268b1e08c8'),
    ('retail.fn_fotos_por_qr_llegadas(uuid)', 'd707ae5e1290bba55e5629120f65053c'),
    ('retail.fn_mi_fondo_cuenta()', '7536026f02f23e0482877ec754d9ff23'),
    ('retail.fn_mi_fondo()', '4ec20997d527897cee2310982e319ea4'),
    ('retail.fn_puede_tocar_fotos_gasto_viaje(uuid)', '9a8464524f3b218bdb268a3eda1a5370'),
    ('retail.fn_mis_ventas_del_dia(uuid)', 'f0998faac5fbc42e0c38c726b69506a8'),
    ('retail.fn_mis_ventas_por_dia(date, date)', 'de14f0d3e2858cc1bc63ddb1ee7a4df0'),
    ('retail.devolver_rendicion_fondo(uuid, text)', 'd44d10efadc53d123526d8b0ef655a73'),
    ('retail.fn_resolver_intento(text, uuid)', 'b7c339b4af8c6a172e4e79e8fa7e1735'),
    ('retail.fn_guardar_mensaje_pedidos_web(text)', '90160bb460bc950f0489c2ab0b8a5dce'),
    ('retail.marcar_foto_por_qr_recogida(uuid)', 'f3a31674dd7bce43198d27af362da224'),
    ('retail.fn_variantes_con_costo_oficial(uuid[])', '4eeb695bab0c0a4a12e4d1cbeb4b35c1'),
    ('retail.fn_asignar_codigo_producto(uuid)', 'c1943bfb7405b8afc20ad32e5bfa7c61'),
    ('retail.fn_asignar_codigo_variante(uuid)', '8f481f56719f148274943952b09cff48'),
    ('retail.fn_producto_tiene_precio_de_tienda(uuid)', '932808fb165c6bb5157aaf13fac459a4'),
    ('retail.fn_precio_en_sede(uuid, uuid)', '3b8d1be10f44f7ef2f270375e7f13506'),
    ('retail.fn_emitir_notas_de_cambios_pendientes()', '76242305b035df3a7ac78d1a02b7e7e5'),
    ('retail.fn_campanas_en_sede(date, integer, uuid[], uuid)', '9b99163c49ba519b57dea913d0c7a6b1'),
    ('retail.fn_ofertas_de_grupo(date, uuid, jsonb, integer)', 'ea8f226e4f4f84b4879023f43c2e33c0')
  ) as t(firma, esperado) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is distinct from r.esperado then
      raise exception '% no quedó como dice este archivo (md5 %).', r.firma, v_md5;
    end if;
    if not (r.firma = any (array['retail.fn_mi_fondo_cuenta()', 'retail.fn_puede_tocar_fotos_gasto_viaje(uuid)'])) and not has_function_privilege('authenticated', r.firma, 'execute') then
      raise exception '% perdió el permiso con que la llama la web.', r.firma;
    end if;
  end loop;
  if not has_function_privilege('service_role', 'retail.fn_emitir_notas_de_cambios_pendientes()', 'execute') then
    raise exception 'El barrido de cada 5 minutos perdió el permiso de emitir las notas de los cambios.';
  end if;
  for r in select * from (values
    ('retail.fn_persona_presente(uuid, uuid, timestamptz)'),
    ('retail.fn_modulos_de_persona(uuid)'),
    ('retail.fn_cuentas_del_rol(uuid)'),
    ('retail.fn_es_admin_persona(uuid)'),
    ('retail.fn_es_lider_persona(uuid)'),
    ('retail.fn_exigir_otro_admin(uuid, text)'),
    ('retail.fn_exigir_rol_de_terminal(uuid, text)'),
    ('retail.fn_proveedor_es_del_taller(uuid)'),
    ('retail.fn_mes_cerrado(uuid, date)')
  ) as t(firma) loop
    if has_function_privilege('authenticated', r.firma, 'execute') or has_function_privilege('anon', r.firma, 'execute') then
      raise exception '% todavía se puede llamar desde fuera.', r.firma;
    end if;
  end loop;
end
$comprobar$;

select '20261223220000 · QUEDÓ BIEN: 31 funciones preguntan si eres del equipo y 9 piezas internas solo las llama la base' as resultado;
