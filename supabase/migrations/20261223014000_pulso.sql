-- ============================================================================
-- 20261223014000_pulso.sql — CAYLA V2 · rendimiento de la base (2026-12-22, ADR-0758, hallazgo H3 del informe)
-- `retail.fn_pulso(tienda, señales, caja)`: en UNA petición, las señales que el navegador sondeaba una por una.
--
-- EL PROBLEMA PRIMERO. Cada pestaña del ERP pregunta por separado, cada 5, 10 o 20 s, si cambió algo: la versión del catálogo, la firma
-- de campañas, los tickets que mandó el piso, si hay una boleta o una tanda de etiquetas por imprimir, quién está de turno y el sello de
-- la caja. Una pestaña de Vender con la caja abierta hace unas 50 peticiones por minuto, y cada petición paga su costo fijo (una
-- conexión de PostgREST, la sesión, compilar y planificar la función) aunque la respuesta sea «nada». Medido el 2026-12-22: 112 mil
-- peticiones al día del navegador, y para impresiones y tickets unos 36 mil sondeos para recoger 26 eventos.
--
-- ANALOGÍA CAYLA. Cada vendedora iba al almacén, a la caja y a la oficina a hacer una pregunta en cada lugar. Ahora pasa una sola con la
-- lista de preguntas y vuelve con todas las respuestas; cada una revisa lo suyo solo si su respuesta cambió.
--
-- QUÉ HACE. `fn_pulso` recibe la tienda y la lista de señales que la pestaña necesita EN ESE LATIDO (la web pide cada una a su ritmo: los
-- tickets cada 5 s, los precios cada 10 s, el turno cada 20 s) y devuelve un objeto con una clave por señal pedida:
--   · `catalogo`     la versión del catálogo (lo de `fn_catalogo_version`).
--   · `campanas`     la llave de campañas, ofertas y precios propios (`fn_campanas_llave`, 20261223013000).
--   · `tickets`      los tickets que el piso mandó a la caja y esperan: la MISMA lista de `fn_tickets_compartidos` (son 0 a 5 filas).
--   · `impresiones`  `{hay, pendientes}`: si hay una boleta que `tomar_impresion` tomaría ahora, y cuántas faltan por salir.
--   · `etiquetas`    `{hay, pendientes}`: lo mismo para `tomar_etiquetas`.
--   · `turno`        una huella de lo que `fn_asesoras_de_turno` lee para armar su lista (las marcas y jornadas de hoy en la sede, las
--                    personas y quiénes tienen acceso): si no cambió, la lista tampoco. Viene en `null` mientras haya alguien por traer
--                    de Dynamic, porque a esa persona solo la trae la función.
--   · `caja`         el sello de la caja (lo de `fn_sello_caja`).
-- Una señal que la cuenta no puede leer, o que no se pudo calcular, viene en `null`: la pantalla pregunta entonces como siempre, y recibe
-- el mismo rechazo de siempre. Una señal que esta base no conoce no viene: una web más nueva sigue funcionando.
--
-- LO QUE NO HACE. No toma ni bloquea nada: es `stable` y corre en una transacción de solo lectura. `tomar_impresion` y `tomar_etiquetas`
-- siguen siendo quienes toman el trabajo (`for update … skip locked`); la estación las llama solo cuando el pulso dice que hay algo.
-- Tampoco trae a las personas nuevas de Dynamic (eso escribe): lo sigue haciendo `fn_asesoras_de_turno`. Mientras haya alguien por traer
-- (marcó asistencia, en la sede que sea, y todavía no tiene acceso), la señal de turno calla y el combo le pregunta a la función en cada
-- vuelta, como siempre, hasta que esa persona llegue.
--
-- CADA SEÑAL SE PROTEGE COMO LA FUNCIÓN QUE REEMPLAZA. «¿Opera esta sede?» (`fn_puede_operar_ubicacion`) y «¿ve Vender?» (`fn_ve_modulo`)
-- se preguntan UNA vez por latido, solo si una señal pedida lo necesita, a las mismas puertas de siempre:
--   tickets = tienda + ve Vender + opera la sede (`fn_exigir_tickets_de_sede`) · impresiones = ve Vender + opera (`tomar_impresion`)
--   etiquetas y turno = opera la sede (`tomar_etiquetas`, `fn_asesoras_de_turno`) · caja = lo que diga `fn_sello_caja`, que se llama tal cual
--   catálogo y campañas = cualquier cuenta con sesión (`fn_catalogo_version`, `campanas_firma`).
--
-- DECIDÍ:
--   · La web elige las señales de cada latido. Con una lista fija, una pestaña que late cada 5 s por los tickets calcularía la huella de
--     turno cuatro veces más seguido que hoy.
--   · Los tickets viajan enteros, no una huella: la lista es una búsqueda por índice parcial y casi siempre viene vacía; con la lista en
--     la mano la caja no necesita una segunda petición ni puede quedarse con una lista intermedia.
--   · La huella de turno junta lo que la función LEE (entradas), no lo que devuelve. Lleva también las marcas anuladas, con su hora:
--     anular una marca cambia la huella a un valor nuevo, nunca la devuelve al de antes (con el de antes la pantalla creería que nada
--     pasó).
--   · Con alguien por traer de Dynamic la señal calla, en vez de meter a esa persona en la huella: si el alta falla (la función avisa en
--     el registro y sigue), hoy se reintenta en cada vuelta de 20 s; con la persona metida en la huella, la huella quedaría quieta y el
--     reintento tardaría un minuto. La condición es la MISMA de `fn_sincronizar_personas_de_dynamic`, con su `cuenta_de_servicio`.
--   · El sello de caja se compone llamando a `fn_sello_caja` (un solo lugar para qué cuenta el sello y quién puede leerlo).
--   · Una señal trabada no atrasa a las demás. Antes, si alguien tenía tomada `public.marcajes` (una migración de Dynamic, por ejemplo),
--     esperaba solo el combo; con todas en una petición, esperarían también los tickets y las boletas. Por eso el pulso no espera un
--     candado más de medio segundo (`lock_timeout` de la función) y cada señal de la sede va en su propio bloque: la que no se pudo leer
--     viene en `null` y su pantalla le pregunta a la función, como siempre.
--   · Cada señal de la sede copia la condición de una función (o resume lo que lee), y esa copia se comparó con la función caso por
--     caso. Por eso el pulso lleva anotada la huella (md5 del cuerpo) de las seis funciones que copia y la mira en cada latido: si una
--     ya no es la que se comparó —otra migración la cambió, o en esta base nunca fue la del repo—, su señal CALLA (`null`) y la pantalla
--     le pregunta a la función, que es la que manda. Se pierde el ahorro de esa señal, nunca una boleta ni un permiso.
--   · El pulso dice «no cambió nada» mirando dos contadores, y un contador solo sube si cada tabla tiene su disparador. La migración lo
--     comprueba EN LA BASE DONDE SE PEGA, tabla por tabla y por su nombre, no por cuántas hay: hoy en producción son doce las que suben
--     la versión del catálogo; con `familias` (20261223013000) y los vocabularios (20261223035000) serán diecinueve, y esa migración se
--     puede pegar antes o después que esta. Si falta uno de los que el pulso necesita, aborta nombrando la tabla y no aplica nada.
-- DESCARTÉ:
--   (a) Que el pulso tome la impresión si la hay: tomar escribe y bloquea una fila; un sondeo que escribe ya no puede ir a una réplica ni
--       correr en solo lectura, y dos pestañas latiendo a la vez se pisarían.
--   (b) Una huella del stock de la sede dentro del pulso: `fn_stock_huella` recorre todas las filas de stock de la tienda (88 ms con un
--       año de datos) y un contador de stock ya se descartó por los bloqueos entre traslados cruzados. Se queda con su sondeo.
--   (c) Llamar a `fn_tickets_compartidos` y a `fn_asesoras_de_turno` tal cual: la primera volvería a preguntar la identidad dentro, y la
--       segunda escribe (trae personas de Dynamic).
--   (d) Contar los disparadores («tienen que ser 12», «tienen que ser 19»): el número depende de qué migración se pegó antes, y un número
--       correcto no dice que estén los que hacen falta.
-- SE ROMPE SI:
--   · `tomar_impresion` o `tomar_etiquetas` cambian cuándo toman un trabajo (su ventana de 12 o 24 h, los 5 intentos, los 2 minutos) y el
--     pulso no. Con la huella anotada, la señal calla sola y la estación vuelve a preguntarle a la cola en cada vuelta; la prueba
--     (`pnpm pruebas:pulso`) sale en rojo hasta que alguien compare de nuevo y vuelva a crear `fn_pulso` con la huella nueva. Y la
--     estación igual le pregunta a la cola una vez por minuto aunque el pulso diga que no hay.
--   · `fn_asesoras_de_turno` o `fn_sincronizar_personas_de_dynamic` empiezan a leer otra tabla, o la primera deja de mirar solo el día
--     de hoy: igual, la señal de turno calla hasta que alguien mire. Y el combo pide la lista entera una vez por minuto, y cada vez que
--     alguien lo abre.
--   · Dynamic empieza a guardar una marca de la jornada de HOY con fecha de anteayer o antes: la huella solo mira las marcas desde ayer
--     (para no recorrer toda la historia de la sede en cada latido). Hoy no puede pasar: allá `fecha_jornada` solo lleva valor cuando la
--     marca cruzó la medianoche, y entonces es el día ANTERIOR a la marca (su migración 0240), nunca uno posterior.
--   · Alguien apaga o borra uno de esos disparadores DESPUÉS de pegar esto: el contador deja de subir y las pantallas abiertas no se
--     enteran de ese cambio hasta recargar. Volver a pegar esta migración lo dice (el candado de cobertura corre cada vez).
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, re-ejecutable: dos funciones nuevas, sus comentarios y sus permisos. Sin
-- tablas, sin disparadores, sin políticas. Va DESPUÉS de 20261223013000 (usa su llave; si falta, aborta diciéndolo) y ANTES de publicar
-- la web. Respecto de 20261223035000 (los vocabularios), en cualquier orden. La web publicada no la conoce y no cambia; la web nueva, sin
-- esta función, sondea como hoy.
-- VERIFICACIÓN: como el líder (con sesión), `select retail.fn_pulso('<tienda>', array['catalogo','campanas','tickets','impresiones',
-- 'etiquetas','turno']);` devuelve `{"catalogo": …, "campanas": "v….c….d….f…", "tickets": […], "impresiones": {…}, "etiquetas": {…},
-- "turno": "…"}`, NINGUNA en `null`. Una en `null` para el líder dice que en esta base la función que esa señal copia no es la del repo:
-- no rompe nada —esa pieza sondea como antes—, pero hay que mirarla. Cuál función: `select * from retail.fn_pulso_funciones_cambiadas();`
-- (vacío es lo normal). `turno` en `null` también puede ser que haya alguien por traer de Dynamic en ese momento (se resuelve solo cuando
-- alguien abre una pantalla con el combo) o que a Dynamic le falte una tabla o una columna de las que lee.
-- CAMINO DE VUELTA: `revoke execute on function retail.fn_pulso(uuid, text[], uuid) from authenticated;` (la web vuelve sola a sondear
-- como hoy) o `drop function retail.fn_pulso(uuid, text[], uuid);`.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- El candado de cobertura. El pulso responde `catalogo` y `campanas` leyendo dos contadores, y con ellos una pantalla abierta decide que NO
-- tiene que volver a leer nada. Si en esta base a una tabla le faltara su disparador (o estuviera apagado, o solo mirara las altas), ese
-- contador no subiría con sus cambios y una caja se quedaría con un precio, una campaña o una oferta de antes sin que nada avisara.
-- Se piden por su NOMBRE, no por cuántas son: que haya más tablas con el mismo disparador (los vocabularios de 20261223035000) no importa.
do $$
declare
  v_faltan text;
begin
  if to_regprocedure('retail.fn_campanas_llave()') is null then
    raise exception 'Falta la llave de campañas (migración 20261223013000): pégala antes que esta.';
  end if;

  select string_agg(x.tabla || ' (' || x.disparador || ')', ', ' order by x.disparador desc, x.tabla) into v_faltan
    from (
      -- Las que suben la versión del catálogo: las doce de siempre (20260923184300 y las que la siguieron) y `familias` (20261223013000).
      select t.tabla, 'catalogo_version_cambio' as disparador, 'retail.fn_catalogo_cambio()' as funcion
        from unnest(array['variantes', 'productos', 'categorias', 'familias', 'precios_sede', 'precios_sede_prenda', 'precios_sede_variante',
                          'codigos_barras', 'colores', 'marcas', 'tallas', 'producto_fotos', 'producto_color_temporadas']) as t(tabla)
      union all
      -- Las que suben la versión de campañas (20261223013000).
      select t.tabla, 'campanas_version_cambio', 'retail.fn_campanas_cambio()'
        from unnest(array['etiquetas', 'variante_etiquetas', 'etiqueta_categorias', 'campana_sedes', 'campana_reglas', 'campana_regla_sedes',
                          'campana_regla_categorias', 'campana_regla_productos', 'campana_regla_insignias', 'campana_regla_variantes',
                          'campana_regla_cesiones', 'empresas']) as t(tabla)
    ) x
   where not exists (
     select 1
       from pg_catalog.pg_trigger g
      where g.tgrelid = to_regclass('retail.' || x.tabla)
        and g.tgfoid = to_regprocedure(x.funcion)
        and not g.tgisinternal
        and g.tgenabled in ('O', 'A')    -- encendido para una sesión normal
        and (g.tgtype & 28) = 28);       -- mira insertar, borrar y cambiar
  if v_faltan is not null then
    raise exception 'El pulso no se pega: en esta base estas tablas no suben su contador: %. Sin eso, una pantalla abierta no se enteraría de sus cambios. No se aplicó nada. Los de catalogo_version_cambio vienen de 20260923184300, 20261011100000 y 20261028230000 (y familias, de 20261223013000); los de campanas_version_cambio, de 20261223013000: repón el que falta y vuelve a pegar esta.', v_faltan;
  end if;

  if retail.fn_campanas_llave() is null then
    raise exception 'El pulso no se pega: la llave de campañas viene vacía. A retail.catalogo_version o a retail.campanas_version le falta su fila (id = 1). No se aplicó nada.';
  end if;
end
$$;

-- Las seis funciones cuya condición copia el pulso (o cuyas lecturas resume), con la huella que tenían cuando se compararon con él caso
-- por caso (`scripts/pruebas/pulso.mjs`). Devuelve las que YA NO son esas: vacío es lo normal. Con una lista de señales mira solo las
-- funciones de esas señales (lo que hace `fn_pulso` en cada latido); sin lista, las seis (lo que mira quien pega la migración). Es una
-- pieza interna. PL/pgSQL, para guardar su plan entre llamadas.
create or replace function retail.fn_pulso_funciones_cambiadas(p_senales text[] default null)
returns table (senal text, funcion text, huella_anotada text, huella_de_hoy text)
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  return query
  select x.senal, x.funcion, x.huella, h.hoy
    from (values
      ('tickets',     'retail.fn_exigir_tickets_de_sede(uuid)',          'ecc6f9f000d640a3d1e82a95e4fcd4b5'),
      ('tickets',     'retail.fn_tickets_compartidos(uuid)',             '34a37aa9302f2d4bd3c4d21370f7d45d'),
      ('impresiones', 'retail.tomar_impresion(uuid,text)',               '89959c62ae3b139c0d434fe886fbfebe'),
      ('etiquetas',   'retail.tomar_etiquetas(uuid,text)',               '7ab8f18f25c23cd796842a4802cfc478'),
      ('turno',       'retail.fn_asesoras_de_turno(uuid)',               '6f7a0e98c050a17a24b3ae95b286f9a2'),
      ('turno',       'retail.fn_sincronizar_personas_de_dynamic()',     '73de582f31fff34ea39d102afdeb8c65')
    ) as x(senal, funcion, huella)
    cross join lateral (select (select md5(p.prosrc) from pg_catalog.pg_proc p where p.oid = to_regprocedure(x.funcion)) as hoy) h
   where (p_senales is null or x.senal = any (p_senales))
     and h.hoy is distinct from x.huella;
end;
$$;
revoke all on function retail.fn_pulso_funciones_cambiadas(text[]) from public, anon, authenticated;

comment on function retail.fn_pulso_funciones_cambiadas(text[]) is
  'ADR-0758: las funciones que fn_pulso copia y que ya no son las que se compararon con él (md5 del cuerpo). Vacío es lo normal; si no, esa señal del pulso viene en null y la pantalla le pregunta a la función.';

create or replace function retail.fn_pulso(p_ubicacion_id uuid, p_senales text[], p_caja_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
set lock_timeout = '500ms'  -- una tabla tomada por otra sesión calla su señal, no cuelga el pulso de toda la pestaña
as $$
declare
  v jsonb := '{}'::jsonb;
  v_opera boolean := false;  -- ¿esta cuenta opera la sede? Se pregunta una vez por latido, solo si una señal pedida lo necesita.
  v_vende boolean := false;  -- ¿ve el módulo Vender? Igual.
  v_sede_dynamic uuid;
  v_hoy date;
  v_texto text;
  v_senal jsonb;
  v_calla text[];  -- las señales cuya función ya no es la que se comparó con el pulso: vienen en null
begin
  if p_senales is null then
    return v;
  end if;

  -- Cada señal de la sede copia la condición de una función. Si esa función cambió desde que se compararon caso por caso, la señal
  -- calla y la pantalla le pregunta a la función, que es la que manda.
  if p_senales && array['tickets', 'impresiones', 'etiquetas', 'turno'] then
    v_calla := array(select distinct c.senal from retail.fn_pulso_funciones_cambiadas(p_senales) c);
  end if;

  -- La versión del catálogo y la llave de campañas: de toda la base, para cualquier cuenta con sesión.
  if 'catalogo' = any (p_senales) then
    v := v || jsonb_build_object('catalogo', (select c.version from retail.catalogo_version c where c.id = 1));
  end if;
  if 'campanas' = any (p_senales) then
    v := v || jsonb_build_object('campanas', retail.fn_campanas_llave());
  end if;

  -- Quién eres, una sola vez, y solo si alguna señal de la sede lo necesita.
  if p_ubicacion_id is not null and p_senales && array['tickets', 'impresiones', 'etiquetas', 'turno'] then
    v_opera := coalesce(retail.fn_puede_operar_ubicacion(p_ubicacion_id), false);
    if v_opera and p_senales && array['tickets', 'impresiones'] then
      v_vende := coalesce(retail.fn_ve_modulo('vender'), false);
    end if;
  end if;

  -- Los tickets que el piso mandó a la caja y esperan: la lista de fn_tickets_compartidos, con su mismo candado (fn_exigir_tickets_de_sede).
  if 'tickets' = any (p_senales) then
    v_senal := null;
    if v_opera and v_vende and not ('tickets' = any (v_calla)) and exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'tienda') then
      begin
        v_senal := coalesce((
          select jsonb_agg(retail.fn_ticket_compartido_fila(t) order by t.enviado_en, t.id)
            from retail.tickets_compartidos t
           where t.ubicacion_id = p_ubicacion_id and t.estado = 'esperando'), '[]'::jsonb);
      exception when others then
        v_senal := null;  -- no se pudo leer (una tabla tomada, un cambio a medias): la pantalla le pregunta a la función, que da la cara
      end;
    end if;
    v := v || jsonb_build_object('tickets', v_senal);
  end if;

  -- ¿Hay una boleta que tomar_impresion tomaría ahora, y cuántas faltan por salir? Las MISMAS condiciones de tomar_impresion: pedida
  -- hace menos de 12 h, menos de 5 intentos, la venta sin anular, y pendiente o tomada hace más de 2 minutos. Aquí solo se mira.
  if 'impresiones' = any (p_senales) then
    v_senal := null;
    if v_opera and v_vende and not ('impresiones' = any (v_calla)) then
      begin
        v_senal := jsonb_build_object(
          'hay', exists (
            select 1
              from retail.impresiones i
              join retail.ventas ve on ve.id = i.venta_id
             where i.ubicacion_id = p_ubicacion_id
               and i.estado <> 'impresa'
               and i.pedida_en > now() - interval '12 hours'
               and i.intentos < 5
               and ve.estado <> 'anulada'
               and (i.estado = 'pendiente' or (i.estado = 'tomada' and i.tomada_en < now() - interval '2 minutes'))),
          'pendientes', (
            select count(*)::integer
              from retail.impresiones i
              join retail.ventas ve on ve.id = i.venta_id
             where i.ubicacion_id = p_ubicacion_id
               and i.estado <> 'impresa'
               and i.pedida_en > now() - interval '12 hours'
               and i.intentos < 5
               and ve.estado <> 'anulada'));
      exception when others then
        v_senal := null;
      end;
    end if;
    v := v || jsonb_build_object('impresiones', v_senal);
  end if;

  -- Lo mismo para la cola de etiquetas del almacén (tomar_etiquetas): 24 h, menos de 5 intentos, pendiente o tomada hace más de 2 minutos.
  if 'etiquetas' = any (p_senales) then
    v_senal := null;
    if v_opera and auth.uid() is not null and not ('etiquetas' = any (v_calla)) then
      begin
        v_senal := jsonb_build_object(
          'hay', exists (
            select 1
              from retail.impresiones_etiquetas i
             where i.ubicacion_id = p_ubicacion_id
               and i.estado <> 'impresa'
               and i.pedida_en > now() - interval '24 hours'
               and i.intentos < 5
               and (i.estado = 'pendiente' or (i.estado = 'tomada' and i.tomada_en < now() - interval '2 minutes'))),
          'pendientes', (
            select count(*)::integer
              from retail.impresiones_etiquetas i
             where i.ubicacion_id = p_ubicacion_id
               and i.estado <> 'impresa'
               and i.pedida_en > now() - interval '24 hours'
               and i.intentos < 5));
      exception when others then
        v_senal := null;
      end;
    end if;
    v := v || jsonb_build_object('etiquetas', v_senal);
  end if;

  -- Quién está de turno: una huella de lo que fn_asesoras_de_turno LEE para armar su lista. Si la huella no cambió, la lista tampoco.
  -- `public.personas`, `marcajes` y `jornadas` son de Dynamic: SQL dinámico y, si no tienen la forma esperada o la lectura falla por lo
  -- que sea, `null` (la pantalla le pregunta entonces a fn_asesoras_de_turno, que también se degrada sola).
  if 'turno' = any (p_senales) then
    v_texto := null;
    if v_opera and not ('turno' = any (v_calla)) then
      v_sede_dynamic := (select u.sede_dynamic_id from retail.ubicaciones u where u.id = p_ubicacion_id);
      if v_sede_dynamic is null then
        v_texto := 'sin-sede';  -- sin enlace a una sede de Dynamic no hay turno que leer: la lista sale vacía, siempre
      else
        v_hoy := (now() at time zone 'America/Lima')::date;
        begin
          execute $q$
            select case
              -- ¿Hay alguien por traer de Dynamic? La condición de fn_sincronizar_personas_de_dynamic, tal cual. Mientras lo haya, `null`:
              -- a esa persona solo la trae fn_asesoras_de_turno, así que la pantalla le pregunta en cada vuelta, como siempre.
              when exists (
                select 1
                  from public.personas p
                 where p.estado = 'activo'
                   and not p.cuenta_de_servicio
                   and not exists (select 1 from retail.colaboradores c where c.persona_id = p.id)
                   and not exists (select 1 from retail.colaboradores_suspendidos s where s.persona_id = p.id)
                   and not exists (select 1 from retail.colaboradores_historial h where h.persona_id = p.id and h.accion = 'baja')
                   and exists (select 1 from retail.ubicaciones u where u.sede_dynamic_id = p.sede_base_id and u.activo)
                   and exists (select 1 from public.marcajes m where m.persona_id = p.id and m.anulada_at is null)) then null
              else md5(concat_ws('|', $1::text, $2::text,
                -- Las marcas de la jornada de hoy en la sede. Desde ayer: una marca de la jornada de hoy no es de antes, y así no se
                -- recorre toda la historia de la sede en cada latido. También las anuladas, con su hora de anulación.
                (select coalesce(string_agg(m.persona_id::text || ':' || coalesce(m.tipo::text, '') || ':' || extract(epoch from m.timestamp_marca)::text
                                              || ':' || coalesce(extract(epoch from m.anulada_at)::text, ''), ','
                                            order by m.persona_id, m.timestamp_marca, m.tipo::text, m.anulada_at), '')
                   from public.marcajes m
                  where m.sede_id = $2
                    and m.timestamp_marca >= (($1 - 1)::timestamp at time zone 'America/Lima')
                    and coalesce(m.fecha_jornada, (m.timestamp_marca at time zone 'America/Lima')::date) = $1),
                -- Las jornadas de hoy en la sede.
                (select coalesce(string_agg(j.persona_id::text || ':' || coalesce(j.estado::text, ''), ',' order by j.persona_id, j.estado::text), '')
                   from public.jornadas j
                  where j.sede_id = $2 and j.fecha = $1),
                -- Las personas: su estado, su nombre y su sede. Todas: son pocas, y una que cambia de sede entra o sale de la lista.
                (select coalesce(string_agg(p.id::text || ':' || coalesce(p.estado::text, '') || ':' || coalesce(p.nombres, '') || ':' || coalesce(p.apellidos, '')
                                              || ':' || coalesce(p.sede_base_id::text, ''), ',' order by p.id), '')
                   from public.personas p),
                -- Quiénes tienen fila en retail (la lista solo muestra a esas personas).
                (select coalesce(string_agg(c.persona_id::text, ',' order by c.persona_id), '') from retail.colaboradores c)))
              end
          $q$ into v_texto using v_hoy, v_sede_dynamic;
        exception when others then
          v_texto := null;
        end;
      end if;
    end if;
    v := v || jsonb_build_object('turno', v_texto);
  end if;

  -- El sello de la caja: lo que diga fn_sello_caja, con su propio candado. Si rechaza (o la caja no existe), `null`.
  if 'caja' = any (p_senales) then
    v_texto := null;
    if p_caja_id is not null then
      begin
        v_texto := retail.fn_sello_caja(p_caja_id);
      exception when others then
        v_texto := null;
      end;
    end if;
    v := v || jsonb_build_object('caja', v_texto);
  end if;

  return v;
end;
$$;

revoke all on function retail.fn_pulso(uuid, text[], uuid) from public, anon;
grant execute on function retail.fn_pulso(uuid, text[], uuid) to authenticated;

comment on function retail.fn_pulso(uuid, text[], uuid) is
  'ADR-0758: en una petición, las señales que el navegador sondeaba una por una (versión del catálogo, llave de campañas, tickets del piso, si hay impresiones o etiquetas por tomar, huella de quién está de turno, sello de caja). Solo lee; cada señal se protege como la función que reemplaza y viene en null si la cuenta no puede leerla.';

reset lock_timeout;
