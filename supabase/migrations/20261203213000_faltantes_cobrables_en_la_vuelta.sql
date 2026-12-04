-- ============================================================================
-- 20261203213000_faltantes_cobrables_en_la_vuelta.sql — CAYLA V2 (ADR-0732, decisión 2; Felipe 2026-12-03, y su ampliación a las segundas del mismo día)
--
-- EL PROBLEMA PRIMERO.
--   Cuando una maquila devuelve menos prendas de las que se le mandaron, la Vuelta anota «faltantes» (`registrar_vuelta`). A la maquila se le paga solo
--   lo bueno (devengado = buenas × tarifa + fijo, en `fn_fases_de_orden`), pero la tela y los avíos de las prendas que no volvieron ya se consumieron:
--   los pierde CAYLA, y nadie decidió que así fuera. En Lima no hay una norma: lo fija el trato con cada taller. Felipe: en cada vuelta con faltantes,
--   quien la anota (quien tiene el módulo Producción y opera ese Taller, no solo el líder) decide si le cobra a la maquila ese material.
--   Lo mismo con las SEGUNDAS de una vuelta (Felipe, más tarde ese día): la segunda que se anota en una vuelta es la que ya no tiene arreglo (lo que
--   vuelve a la maquila para arreglarse no se anota: sigue «afuera» y se le paga una sola vez, cuando vuelva bueno). Pero es OTRA pregunta, aparte:
--   una segunda por una falla de la tela no es culpa de la maquila, una prenda que se perdió sí suele serlo.
--
-- QUÉ HACE.
--   1. `produccion_vuelta_cobros` (tabla nueva, append-only): una fila por vuelta con faltantes o segundas, con las DOS decisiones (cobrar o no los
--      faltantes; cobrar o no las segundas: cada una solo si la vuelta trae de eso), el valor del material por prenda CONGELADO al decidir, el monto total
--      (valor × faltantes si se cobran + valor × segundas si se cobran) y quién decidió. También se guarda el «no»: queda quién lo decidió.
--      Es tabla aparte y no columnas en `produccion_vueltas` porque esa tabla está en uso y alterarla junto a políticas es la trampa de los deadlocks
--      («Políticas y deadlocks», sql-produccion.md). RLS encendido SIN políticas y sin permisos para `anon` ni `authenticated`: solo la tocan funciones
--      security definer. No se edita ni se borra (el mismo disparador que lo anotado en una orden).
--   2. `fn_valor_material_por_prenda(orden)`: la tela y los avíos de UNA prenda de esa orden, en soles. Lectura; la ve quien ve los costos del Taller.
--   3. `registrar_vuelta_con_cobro(...)`: envoltura atómica de `registrar_vuelta` (que NO se reescribe y sigue funcionando sola: sin decisión, sin cobro)
--      más las decisiones. Si la vuelta trae faltantes, sin su decisión no se guarda nada (hint `decidir_faltantes`); si trae segundas, lo mismo con la
--      suya (`decidir_segundas`). Lleva token: un reintento tras un corte
--      de red no anota otra vuelta ni otro cobro. Mismos permisos que la vuelta (`fn_produccion_operar_fase`).
--   4. `fn_fases_de_orden` (reemplazos anclados sobre la definición viva): lo devengado de una fase de servicio resta los cobros de sus vueltas vivas
--      (una vuelta anulada —otra fila con `anula_id` que la apunta— suelta su cobro) y nunca baja de cero; cada fase dice además `cobrado`. Con eso bajan
--      solos el costo de servicios de la orden (`fn_costo_servicios_orden`, que usa el cierre) y lo «sin papel» de `fn_servicios_por_pagar` (ADR-0614).
--
-- EL VALOR DEL MATERIAL POR PRENDA (fn_valor_material_por_prenda).
--   tela por prenda = la tela consumida NETA de la orden (consumo − devolución del libro de insumos, al costo de cada movimiento: la misma cuenta del
--                     «Real» de `fn_orden_produccion` y de `fn_recalcular_costo_insumos_produccion`) ÷ las prendas cortadas. Cortadas = lo que salió de la
--                     primera fase que cuenta prendas (hechas + segundas + faltantes + fallas sin arreglo), o lo que se mandó a cortar afuera si es
--                     más (la tela de un corte de afuera sale con la Salida, antes de que vuelva nada). Sin nada cortado todavía, el plan.
--                     Si la orden todavía no anotó tela consumida, el estimado: consumo por prenda × lo que cuesta cada metro (como el «Estimado»).
--   avíos por prenda = por cada avío de la orden, consumo por prenda × lo que cuesta cada unidad, pesado por la parte de la orden que lo lleva (un avío
--                     de un color solo va en las prendas de ese color). Lo que cuesta cada unidad: lo que ya le costó a la orden (consumo − devolución),
--                     si no el lote más antiguo con saldo en el Taller (PEPS, como el «Estimado»), si no el último lote de ese Taller; sin ninguno, 0.
--   valor = tela + avíos, redondeado a 2 decimales.
--   Ejemplo: 32 m de tela a S/ 10 consumidos para 20 prendas cortadas = S/ 16.00 por prenda; 4 botones por prenda a S/ 0.50 = S/ 2.00. Valor: S/ 18.00.
--   ES UN PROMEDIO POR ORDEN, NO POR COLOR, y basta: el libro de insumos no sabe de colores (una misma tela en dos colores comparte su consumo), las
--   prendas de una orden son el mismo modelo con consumos casi iguales por talla, y quien decide ve el monto antes de confirmar y puede decir «No».
--   Hacerlo por color pediría anotar el color de cada consumo, que hoy nadie anota.
--
-- CONTRATO
--   PROMETE: una vuelta con faltantes o segundas guardada por `registrar_vuelta_con_cobro` tiene su fila de cobro (con la decisión de cada una) en la
--            misma transacción; sin una de las decisiones que le tocan no se escribe nada. Lo devengado de una fase de servicio = max(buenas × tarifa + fijo − cobros de sus vueltas vivas, 0). El monto queda
--            congelado: si después se consume más tela, el cobro ya decidido no cambia.
--   ASUME:   `registrar_vuelta`, `fn_produccion_operar_fase` y `fn_produccion_envio_repetido` con su firma de hoy; `fn_fases_de_orden` con el texto de
--            hoy (si cambió, el reemplazo se DETIENE sin tocar nada: el ancla tiene que aparecer exactamente una vez).
--   NO HACE: no cambia `registrar_vuelta` (la vieja guarda faltantes sin cobro, como siempre), ni Finanzas, ni Compras, ni el pago de un comprobante:
--            si la maquila factura el total sin descontar el cobro, lo sin papel de esa fase queda en negativo y `fn_servicios_por_pagar` no lo muestra
--            (solo lista lo mayor que cero). Cómo llega el cobro al pago es de Finanzas (ADR-0732, «Se rompe si»).
--
-- DECIDÍ: (a) lo devengado nunca baja de cero: `producciones.costo_maquila` tiene un CHECK >= 0 y el cierre lo llena con `fn_costo_servicios_orden`;
--   una tarifa barata con una tela cara (S/ 4 de costura contra S/ 16 de tela) dejaba la orden imposible de cerrar con perder un quinto de las prendas.
--   Lo cobrado de más no se vuelve deuda de la maquila aquí: queda en `cobrado` de la fase, a la vista. (b) Un token propio en la envoltura (la vieja no
--   tiene), con la misma ayuda que la Salida con tela (`fn_produccion_envio_repetido`). (c) Si quien anota no viera los costos (hoy son la misma
--   cuenta: módulo + Taller), la envoltura se niega (`cobro_sin_costos`) en vez de cobrar 0 en silencio.
-- DESCARTÉ: escribir el monto a mano (ADR-0732: la base hace la cuenta); columnas en `produccion_vueltas` (tabla en uso); reescribir `registrar_vuelta`
--   (la envoltura no la toca y la vieja sigue igual); un valor por color (ver arriba).
-- SE ROMPE SI: la orden consumió la tela de TODA la orden pero se cortó solo una parte (un «tendido» anotado de una vez y el corte a medias): el valor
--   por prenda sale alto hasta que se termine de cortar. Quien decide ve el monto antes de confirmar.
--
-- PRODUCCIÓN. Aplicada el 2026-12-04 (por partes, con el OK de Felipe). Tres PARTES que se pegan por separado, en orden, cada una re-ejecutable y con `lock_timeout = 3s`. Sin políticas y sin
-- `drop trigger`. La PARTE 2 son reemplazos ANCLADOS (ADR-0288): sus textos no llevan ninguna lectura con asignación a una variable. Si alguna vez se
-- vuelve a pegar una migración que recrea `fn_fases_de_orden` entera, se vuelve a pegar la PARTE 2 después.
-- Prueba: `node scripts/pruebas/produccion_faltantes_cobrables.mjs` (todo con ROLLBACK).
-- ============================================================================

-- ===== PARTE 1 · la tabla de cobros (sola) =====
set lock_timeout = '3s';

create table if not exists retail.produccion_vuelta_cobros (
  id uuid primary key default gen_random_uuid(),
  vuelta_id uuid not null references retail.produccion_vueltas (id),
  fase_id uuid not null references retail.produccion_fases (id),
  faltantes integer not null default 0,
  cobrar_faltantes boolean,
  segundas integer not null default 0,
  cobrar_segundas boolean,
  valor_por_prenda numeric(12, 2) not null,
  monto numeric(12, 2) not null,
  decidido_por uuid not null references public.personas (id),
  created_at timestamptz not null default now(),
  constraint produccion_vuelta_cobros_una_por_vuelta unique (vuelta_id),
  constraint produccion_vuelta_cobros_cantidades check (faltantes >= 0 and segundas >= 0 and faltantes + segundas > 0),
  -- Cada decisión existe si y solo si la vuelta trae de eso: ni un «sí» sobre cero prendas, ni prendas sin decidir.
  constraint produccion_vuelta_cobros_decide_faltantes check ((faltantes > 0) = (cobrar_faltantes is not null)),
  constraint produccion_vuelta_cobros_decide_segundas check ((segundas > 0) = (cobrar_segundas is not null)),
  constraint produccion_vuelta_cobros_valor check (valor_por_prenda >= 0),
  -- El monto no se escribe a mano: el valor congelado × las prendas que se cobran (faltantes y segundas, cada una con su decisión).
  constraint produccion_vuelta_cobros_monto check (monto >= 0 and monto = valor_por_prenda
    * (case when cobrar_faltantes then faltantes else 0 end + case when cobrar_segundas then segundas else 0 end))
);

create index if not exists produccion_vuelta_cobros_por_fase on retail.produccion_vuelta_cobros (fase_id);

comment on table retail.produccion_vuelta_cobros is
  'ADR-0732 (2026-12-03): las decisiones de cobrarle (o no) a una maquila la tela y los avíos de las prendas que faltaron y de las segundas (sin arreglo) de una vuelta, cada una aparte. Una fila por vuelta con faltantes o segundas; el valor por prenda queda congelado al decidir. Append-only; solo la escribe registrar_vuelta_con_cobro. Una vuelta anulada suelta su cobro (fn_fases_de_orden).';
comment on column retail.produccion_vuelta_cobros.valor_por_prenda is
  'La tela y los avíos de UNA prenda de la orden al momento de decidir (fn_valor_material_por_prenda), en soles. Se guarda también si no se cobra.';
comment on column retail.produccion_vuelta_cobros.monto is
  'Lo que se descuenta de lo devengado de la fase: valor_por_prenda × (faltantes si cobrar_faltantes + segundas si cobrar_segundas).';

-- Solo la tocan funciones security definer: RLS encendido y sin políticas (los permisos se quitan en la PARTE 3).
alter table retail.produccion_vuelta_cobros enable row level security;

-- Lo anotado en una orden no se edita ni se borra (el mismo disparador de `produccion_vueltas`). `create or replace`, nunca `drop trigger`.
create or replace trigger produccion_vuelta_cobros_inmutable
  before update or delete on retail.produccion_vuelta_cobros
  for each row execute function retail.fn_produccion_anotado_inmutable();

reset lock_timeout;

-- ===== PARTE 2 · las funciones =====
set lock_timeout = '3s';

-- 1. El valor del material de UNA prenda de la orden (la cuenta está en el encabezado). Lectura: null si la orden no existe o quien pregunta no ve los
--    costos del Taller (la misma regla que `v_ve_costos` de `fn_orden_produccion`).
create or replace function retail.fn_valor_material_por_prenda(p_produccion_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ubicacion uuid;
  v_plan numeric;
  v_primera uuid;
  v_cortadas numeric;
  v_salieron numeric;
  v_tela_neta numeric;
  v_tela_estimada numeric;
  v_avios numeric;
  v_tela numeric;
begin
  v_ubicacion := (select p.ubicacion_id from retail.producciones p where p.id = p_produccion_id);
  if v_ubicacion is null then
    return null;
  end if;
  if not (retail.fn_es_lider() or (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(v_ubicacion))) then
    return null;
  end if;
  v_plan := coalesce((select sum(l.cantidad_plan) from retail.produccion_lineas l where l.produccion_id = p_produccion_id), 0);

  -- Las prendas cortadas: lo que salió de la primera fase que cuenta prendas (un Ploteo no cuenta), buenas o no; o lo que se mandó a cortar afuera,
  -- si es más (la tela de un corte de afuera sale con la Salida). Las anulaciones y los Deshacer restan solos: son filas con signo contrario.
  v_primera := (select f.id from retail.produccion_fases f
                 where f.produccion_id = p_produccion_id and not retail.fn_fase_es_hito(f.clave)
                 order by f.secuencia limit 1);
  v_cortadas := coalesce((select sum(a.cantidad) from retail.produccion_avances a where a.fase_id = v_primera), 0)
              + coalesce((select sum(vl.segundas + vl.faltantes)
                            from retail.produccion_vueltas vu join retail.produccion_vuelta_lineas vl on vl.vuelta_id = vu.id
                           where vu.fase_id = v_primera), 0)
              + coalesce((select sum(fa.cantidad) from retail.produccion_fallas fa
                           where fa.fase_id = v_primera and fa.destino in ('segunda', 'perdida')), 0);
  v_salieron := coalesce((select sum(sl.cantidad)
                            from retail.produccion_salidas s join retail.produccion_salida_lineas sl on sl.salida_id = s.id
                           where s.fase_id = v_primera), 0);
  v_cortadas := greatest(v_cortadas, v_salieron);
  if v_cortadas <= 0 then
    v_cortadas := v_plan;
  end if;

  -- La tela que la orden consumió de verdad (consumo − devolución, al costo de cada movimiento).
  v_tela_neta := coalesce((select sum(case when mi.tipo = 'consumo' then mi.cantidad * mi.costo_unitario else -mi.cantidad * mi.costo_unitario end)
                             from retail.movimientos_insumo mi
                             join retail.insumos i on i.id = mi.insumo_id
                            where mi.produccion_id = p_produccion_id and mi.tipo in ('consumo', 'devolucion') and i.tipo = 'tela'), 0);

  -- Por cada tela o avío de la orden: consumo por prenda × lo que cuesta cada unidad × la parte de la orden que lo lleva.
  for v_tela_estimada, v_avios in
    select coalesce(sum(case when x.tipo = 'tela' then x.valor end), 0), coalesce(sum(case when x.tipo <> 'tela' then x.valor end), 0)
      from (
        select i.tipo,
               pi.consumo_por_prenda
                 * coalesce(case when cons.cantidad > 0 then cons.monto / cons.cantidad end, peps.costo, ultimo.costo, 0)
                 * case when pi.color_codigo is null or v_plan <= 0 then 1
                        else coalesce((select sum(l.cantidad_plan) from retail.produccion_lineas l join retail.variantes v on v.id = l.variante_id
                                        where l.produccion_id = p_produccion_id and v.color_codigo = pi.color_codigo), 0) / v_plan end as valor
          from retail.produccion_insumos pi
          join retail.insumos i on i.id = pi.insumo_id
          left join lateral (
            select sum(case when mi.tipo = 'consumo' then mi.cantidad else -mi.cantidad end) as cantidad,
                   sum(case when mi.tipo = 'consumo' then mi.cantidad * mi.costo_unitario else -mi.cantidad * mi.costo_unitario end) as monto
              from retail.movimientos_insumo mi
             where mi.produccion_id = p_produccion_id and mi.insumo_id = pi.insumo_id and mi.tipo in ('consumo', 'devolucion')
          ) cons on true
          left join lateral (
            select l.costo_unitario as costo
              from retail.insumo_lotes l
             where l.insumo_id = pi.insumo_id and l.ubicacion_id = v_ubicacion
               and l.cantidad_ingresada
                   - coalesce((select sum(mi.cantidad) from retail.movimientos_insumo mi where mi.insumo_lote_id = l.id and mi.tipo in ('consumo', 'merma')), 0)
                   + coalesce((select sum(mi.cantidad) from retail.movimientos_insumo mi where mi.insumo_lote_id = l.id and mi.tipo = 'devolucion'), 0) > 0
             order by l.fecha_ingreso, l.created_at limit 1
          ) peps on true
          left join lateral (
            select l.costo_unitario as costo
              from retail.insumo_lotes l
             where l.insumo_id = pi.insumo_id and l.ubicacion_id = v_ubicacion
             order by l.fecha_ingreso desc, l.created_at desc limit 1
          ) ultimo on true
         where pi.produccion_id = p_produccion_id
      ) x
  loop
    exit;
  end loop;

  v_tela := case when v_tela_neta > 0 and v_cortadas > 0 then v_tela_neta / v_cortadas else coalesce(v_tela_estimada, 0) end;
  return round(greatest(v_tela, 0) + greatest(coalesce(v_avios, 0), 0), 2);
end;
$$;

comment on function retail.fn_valor_material_por_prenda(uuid) is
  'ADR-0732: la tela (consumida neta ÷ cortadas, o el estimado si aún no hay consumo) y los avíos (consumo por prenda × su costo) de UNA prenda de la orden, en soles. Promedio por orden, no por color. Null si quien pregunta no ve los costos del Taller.';

-- 2. La Vuelta con las decisiones del cobro (faltantes y segundas, cada una aparte), en una sola transacción.
create or replace function retail.registrar_vuelta_con_cobro(
  p_fase_id uuid,
  p_lineas jsonb,
  p_guia text default null,
  p_nota text default null,
  p_cobrar_faltantes boolean default null,
  p_cobrar_segundas boolean default null,
  p_token uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_op record;
  v_previas uuid[];
  v_fases jsonb;
  v_vuelta uuid;
  v_faltantes integer := 0;
  v_segundas integer := 0;
  v_valor numeric;
  v_monto numeric := 0;
  v_ve_costos boolean;
  v_servicio text;
  v_partes text[] := '{}';
begin
  -- Los mismos candados que la vuelta: el módulo Producción, el Taller de la orden, quién lo anota y la orden en proceso.
  select * into v_op from retail.fn_produccion_operar_fase(p_fase_id);
  v_servicio := coalesce(v_op.proveedor_nombre, 'el servicio');
  -- Un reintento con el mismo token (se cortó la red) no anota otra vuelta ni otro cobro: devuelve las fases como están.
  if retail.fn_produccion_envio_repetido('registrar_vuelta_con_cobro', p_token,
       md5(row(p_fase_id, p_lineas, p_guia, p_nota, p_cobrar_faltantes, p_cobrar_segundas)::text)) then
    return jsonb_build_object('repetido', true, 'fases', retail.fn_fases_de_orden(v_op.produccion_id));
  end if;
  -- El candado de la orden (el mismo que toma `registrar_vuelta`) ANTES de mirar qué vueltas había: así la única vuelta nueva de esta fase es la nuestra.
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_op.produccion_id::text, 0));
  v_previas := array(select vu.id from retail.produccion_vueltas vu where vu.fase_id = p_fase_id);
  v_fases := retail.registrar_vuelta(p_fase_id, p_lineas, p_guia, p_nota);
  v_vuelta := (select vu.id from retail.produccion_vueltas vu
                where vu.fase_id = p_fase_id and vu.anula_id is null and vu.id <> all (v_previas)
                limit 1);
  v_faltantes := coalesce((select sum(vl.faltantes) from retail.produccion_vuelta_lineas vl where vl.vuelta_id = v_vuelta), 0)::integer;
  v_segundas := coalesce((select sum(vl.segundas) from retail.produccion_vuelta_lineas vl where vl.vuelta_id = v_vuelta), 0)::integer;

  -- Sin una de las decisiones que le tocan no se guarda nada: el error deshace también la vuelta. La que no le toca se ignora (no hay prendas de eso).
  if v_faltantes > 0 and p_cobrar_faltantes is null then
    raise exception 'Decide si le cobras a % la tela y los avíos de %.', v_servicio,
      retail.fn_actividad_cuantas(v_faltantes, 'prenda que falta', 'prendas que faltan')
      using hint = 'decidir_faltantes';
  end if;
  if v_segundas > 0 and p_cobrar_segundas is null then
    raise exception 'Decide si le cobras a % la tela y los avíos de %.', v_servicio,
      retail.fn_actividad_cuantas(v_segundas, 'segunda', 'segundas')
      using hint = 'decidir_segundas';
  end if;

  if v_faltantes + v_segundas > 0 then
    v_valor := retail.fn_valor_material_por_prenda(v_op.produccion_id);
    if v_valor is null then
      raise exception 'El cobro de lo que falta y de las segundas lo decide quien ve los costos del Taller'
        using errcode = '42501', hint = 'cobro_sin_costos';
    end if;
    v_valor := round(v_valor, 2);
    v_monto := v_valor * (case when v_faltantes > 0 and p_cobrar_faltantes then v_faltantes else 0 end
                          + case when v_segundas > 0 and p_cobrar_segundas then v_segundas else 0 end);
    insert into retail.produccion_vuelta_cobros
      (vuelta_id, fase_id, faltantes, cobrar_faltantes, segundas, cobrar_segundas, valor_por_prenda, monto, decidido_por, created_at)
    values (v_vuelta, p_fase_id, v_faltantes, case when v_faltantes > 0 then p_cobrar_faltantes end,
            v_segundas, case when v_segundas > 0 then p_cobrar_segundas end, v_valor, v_monto, v_op.actor, clock_timestamp());
    -- En Actividad queda quién decidió y qué, sin montos (Actividad la leen cuentas que no ven costos).
    if v_faltantes > 0 then
      v_partes := v_partes || (case when p_cobrar_faltantes then 'cobrarle' else 'no cobrarle' end
        || ' la tela y los avíos de ' || retail.fn_actividad_cuantas(v_faltantes, 'prenda que faltó', 'prendas que faltaron'));
    end if;
    if v_segundas > 0 then
      v_partes := v_partes || (case when p_cobrar_segundas then 'cobrarle' else 'no cobrarle' end
        || ' la tela y los avíos de ' || retail.fn_actividad_cuantas(v_segundas, 'segunda', 'segundas'));
    end if;
    begin
      perform retail.fn_actividad_anotar(
        'produccion', 'produccion_vuelta_cobro',
        'decidió ' || array_to_string(v_partes, ' y ') || ' a ' || coalesce(v_op.proveedor_nombre, 'un servicio')
          || ' en ' || retail.fn_fase_nombre(v_op.clave) || ' de la ' || retail.fn_produccion_numero_texto(v_op.numero),
        v_op.actor, retail.fn_actividad_terminal_ahora(), v_op.ubicacion_id, v_op.ubicacion_id,
        'produccion', v_op.produccion_id::text, now(),
        jsonb_build_object('produccion_id', v_op.produccion_id, 'numero', v_op.numero, 'fase_id', p_fase_id, 'fase', v_op.clave,
                           'vuelta_id', v_vuelta, 'proveedor_id', v_op.proveedor_id,
                           'faltantes', v_faltantes, 'cobrar_faltantes', case when v_faltantes > 0 then p_cobrar_faltantes end,
                           'segundas', v_segundas, 'cobrar_segundas', case when v_segundas > 0 then p_cobrar_segundas end),
        'vivo');
    exception when others then
      raise warning 'actividad: no se anotó el cobro de la vuelta de la orden % (%)', v_op.numero, sqlerrm;
    end;
    v_fases := retail.fn_fases_de_orden(v_op.produccion_id);
  end if;

  v_ve_costos := retail.fn_es_lider() or (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(v_op.ubicacion_id));
  return jsonb_build_object(
    'repetido', false,
    'fases', v_fases,
    'vuelta_id', v_vuelta,
    'cobro', case when v_faltantes + v_segundas > 0 then jsonb_build_object(
               'faltantes', v_faltantes, 'cobrar_faltantes', case when v_faltantes > 0 then p_cobrar_faltantes end,
               'segundas', v_segundas, 'cobrar_segundas', case when v_segundas > 0 then p_cobrar_segundas end,
               'monto', case when v_ve_costos then v_monto end) end);
end;
$$;

comment on function retail.registrar_vuelta_con_cobro(uuid, jsonb, text, text, boolean, boolean, uuid) is
  'ADR-0732: registrar_vuelta + las decisiones de cobrarle (o no) a la maquila la tela y los avíos de los faltantes y, aparte, de las segundas, en una transacción y con token. Sin la decisión que le toca no guarda nada (decidir_faltantes, decidir_segundas).';

-- 3. Lo devengado de una fase de servicio resta los cobros de sus vueltas vivas. Reemplazos anclados sobre la definición viva de `fn_fases_de_orden`.
-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente una vez. Si `p_nuevo` ya está, no hace nada.
create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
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
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- 3a. La variable.
select pg_temp.reemplazar_anclado(
  'retail.fn_fases_de_orden(uuid)',
  $v$  v_marca uuid; v_marca_at timestamptz;$v$,
  $v$  v_marca uuid; v_marca_at timestamptz; v_cobrado numeric;$v$
);

-- 3b. Una fase que se marca (Ploteo) no recibe vueltas: nada cobrado.
select pg_temp.reemplazar_anclado(
  'retail.fn_fases_de_orden(uuid)',
  $v$        'devengado', v_devengado,
        'hito', true,$v$,
  $v$        'devengado', v_devengado,
        'cobrado', case when v_f.quien = 'servicio' then 0 end,
        'hito', true,$v$
);

-- 3c. Lo devengado resta lo cobrado de las vueltas vivas y nunca baja de cero.
select pg_temp.reemplazar_anclado(
  'retail.fn_fases_de_orden(uuid)',
  $v$    v_devengado := case when v_f.quien = 'servicio' and v_volvieron > 0 then round(v_buenas * coalesce(v_f.tarifa_prenda, 0) + v_f.fijo_orden, 2)
                        when v_f.quien = 'servicio' then 0 else null end;$v$,
  $v$    -- ADR-0732: lo que se le cobra al servicio por la tela y los avíos de lo que faltó y de las segundas, de las vueltas vivas (una vuelta anulada suelta su cobro).
    -- Se resta de lo devengado, que nunca baja de cero (el costo de servicios de la orden no puede ser negativo): lo cobrado de más queda en `cobrado`.
    -- La resta va FUERA del round (cada cobro ya trae dos decimales: da lo mismo) para que el texto de 20261028072000 siga entero y esa migración, recargada, se reconozca aplicada.
    v_cobrado := case when v_f.quien = 'servicio' then coalesce((
                   select sum(c.monto) from retail.produccion_vuelta_cobros c
                    where c.fase_id = v_f.id and not exists (select 1 from retail.produccion_vueltas a where a.anula_id = c.vuelta_id)), 0) end;
    v_devengado := case when v_f.quien = 'servicio' and v_volvieron > 0
                          then greatest(round(v_buenas * coalesce(v_f.tarifa_prenda, 0) + v_f.fijo_orden, 2) - v_cobrado, 0)
                        when v_f.quien = 'servicio' then 0 else null end;$v$
);

-- 3d. Cada fase dice cuánto se le cobró al servicio.
select pg_temp.reemplazar_anclado(
  'retail.fn_fases_de_orden(uuid)',
  $v$      'devengado', v_devengado,
      'hito', false,$v$,
  $v$      'devengado', v_devengado, 'cobrado', v_cobrado,
      'hito', false,$v$
);

reset lock_timeout;

-- ===== PARTE 3 · los permisos =====
set lock_timeout = '3s';

-- La tabla: solo por funciones security definer.
revoke all on table retail.produccion_vuelta_cobros from public, anon, authenticated;

-- Las funciones nuevas: nunca sin sesión (en producción PUBLIC no recibe EXECUTE; en una base nueva sí, por eso se quita), y sí para la cuenta.
revoke all on function retail.fn_valor_material_por_prenda(uuid) from public, anon;
grant execute on function retail.fn_valor_material_por_prenda(uuid) to authenticated;
revoke all on function retail.registrar_vuelta_con_cobro(uuid, jsonb, text, text, boolean, boolean, uuid) from public, anon;
grant execute on function retail.registrar_vuelta_con_cobro(uuid, jsonb, text, text, boolean, boolean, uuid) to authenticated;

reset lock_timeout;
