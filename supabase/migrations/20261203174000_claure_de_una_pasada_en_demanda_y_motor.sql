-- ============================================================================
-- 20261203174000 — CLAURE de una pasada también en la demanda por sede y en el motor de demanda (ADR-0658, act. 2026-12-03)
--
-- EL PROBLEMA PRIMERO. Producción ▸ Resumen tardaba varios segundos (PR #2088). En producción, `pg_stat_statements` (2026-12-03) da
-- `fn_demanda_sede` 2.182 ms de media (171 llamadas, hasta 5,5 s) y `fn_motor_demanda_preparacion` 1.344–2.489 ms. Las dos preguntan
-- `fn_item_es_de_claure` UNA VEZ POR LÍNEA de venta de la ventana, en toda sede, aunque solo Lima opera con una aliada (CLAURE, desde el
-- 2026-10-23): en 45 días son 4.363 líneas. Es lo mismo que ADR-0658 arregló en el plan del piso y el plan de compra; estas dos
-- quedaron afuera.
--
-- LO QUE NO ERA. Se sospechó que el costo venía de que `fn_item_es_de_claure` es `security definer` con `set search_path` (lo que hizo
-- lento a Tráfico, ADR-0495). Medido en producción, NO: la misma función sin esos ajustes tarda lo mismo sobre las 4.363 líneas
-- (650 ms con ellos, 620 ms sin ellos, 627 ms en PL/pgSQL), y 5.000 llamadas a una función de prueba cuestan ~30 ms con o sin ellos. Lo
-- que cuesta es correr sus consultas ~150 µs por línea. Por eso aquí no se quita ningún ajuste: se deja de preguntar línea por línea.
--
-- LO QUE HACE. Cambia `and not retail.fn_item_es_de_claure(vi.id, …)` por `and vi.id not in (select … fn_lineas_de_claure(…))`, la
-- misma regla escrita para muchas líneas (ADR-0658; `pnpm pruebas:lineas-de-claure` exige que las dos marquen las mismas líneas):
--   · `fn_demanda_sede`, lo cobrado: ventana [v_desde_ts, v_hasta_ts) y SU sede (la consulta ya filtra `v.ubicacion_id = p_ubicacion_id`).
--   · `fn_demanda_sede`, lo anotado «sin registrar»: la misma ventana y TODAS las sedes (aquí la sede que se filtra es la de la prenda
--     anotada, no la de la venta; sin sede, el ayudante cubre cualquier venta de la ventana: el mismo resultado sin suponer que coinciden).
--   · `fn_motor_demanda_preparacion`: desde v_desde_ts sin tope (la consulta no tiene tope) y la sede pedida (o todas, si es NULL).
-- Nada más cambia: ni la puerta, ni lo que se devuelve, ni los ajustes de las funciones.
--
-- MEDIDO EN PRODUCCIÓN (2026-12-03, copias `pg_temp` del cuerpo vivo con este mismo cambio, como líder, dentro de un bloque que
-- termina en error a propósito para que nada quede; promedio de 2 corridas, la base atendiendo a las tiendas):
--   fn_motor_demanda_preparacion(null), toda la red     964 ms → 256 ms
--   fn_motor_demanda_preparacion, Tienda TRU            559 ms → 173 ms
--   fn_motor_demanda_preparacion, Tienda AQP            311 ms →  93 ms
--   fn_motor_demanda_preparacion, Tienda LIM (aliada)   138 ms →  17 ms
--   fn_demanda_sede(TRU, 28)                          1.002 ms → 448 ms
--   fn_demanda_sede(AQP, 28)                            388 ms → 274 ms
--   fn_demanda_sede(LIM, 28)                            166 ms → 105 ms
--
-- IDÉNTICO. En esa misma medición, el md5 de la salida antes y después coincide en las 3 tiendas para las dos funciones y en toda la red
-- para el motor. En local, `pnpm pruebas:lineas-de-claure` (casos 5) compara las dos funciones con el cambio y sin él sobre una escena con
-- todos los bordes de CLAURE, con su control (sin CLAURE ligada, la salida cambia).
--
-- CANDADO. Corre primero: el md5 del cuerpo vivo de cada función tiene que ser el de main o el de este archivo; si no, aborta todo diciendo
-- cuál. Cada reemplazo es anclado: si su texto no está exactamente una vez, aborta.
--
-- CÓMO SE PEGA EN PRODUCCIÓN — UNA SOLA EJECUCIÓN. Dos `create or replace` por los reemplazos: sin tablas, sin políticas, sin
-- disparadores; no toma ninguna tabla de la tienda. Idempotente: se puede pegar dos veces. Termina con «QUEDÓ BIEN».
-- PARA VOLVER ATRÁS: `scripts/pruebas/_deshacer_claure.mjs` (`sqlDeshacer`) arma el SQL que aplica estos reemplazos al revés.
-- SE ROMPE SI: `fn_item_es_de_claure` cambia su regla de sede o de fecha y nadie cambia `fn_lineas_de_claure` (lo ataja la prueba).
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
do $candado$
declare r record; v_md5 text;
begin
  for r in select * from (values
    ('retail.fn_demanda_sede(uuid, integer)', '012ffae3742d01d6599f86967c3d7925', 'd3b31fcda784204e2ecbf00f44706bb5'),
    ('retail.fn_motor_demanda_preparacion(uuid)', 'a876b3acc19cb053c6e0ba01fea4cdb0', '54a083c3fd90bf6409dbc73be6c54d87')
  ) as t(firma, md5_main, md5_nuevo) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is null then
      raise exception 'Falta %: esta migración no la crea, solo la parcha.', r.firma;
    end if;
    if v_md5 not in (r.md5_main, r.md5_nuevo) then
      raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Regenera los reemplazos desde su definición real antes de pegar.', r.firma, v_md5;
    end if;
  end loop;
  if to_regprocedure('retail.fn_lineas_de_claure(timestamptz, timestamptz, uuid)') is null then
    raise exception 'Falta retail.fn_lineas_de_claure: pega antes 20261113201000 (ADR-0658).';
  end if;
end
$candado$;

-- Reemplazo anclado: el texto viejo tiene que estar exactamente las veces dichas; si el nuevo ya está, no hace nada.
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

-- ---------- 1. Demanda por sede: lo que se cobró en la sede, solo de CAYLA (una pregunta por ventana, no una por línea) ----------
select pg_temp.reemplazar('retail.fn_demanda_sede(uuid, integer)',
$v$         -- ADR-0560 (6d): lo vendido de CLAURE no es demanda de CAYLA.
         and not retail.fn_item_es_de_claure(vi.id, v.ubicacion_id, v.created_at)
    ),$v$,
$n$         -- ADR-0560 (6d): lo vendido de CLAURE no es demanda de CAYLA. ADR-0658 (20261203174000): la misma regla que `fn_item_es_de_claure`,
         -- preguntada de una pasada: solo las líneas de esta sede, si opera una aliada y desde su arranque, buscan su dueño.
         and vi.id not in (select l from retail.fn_lineas_de_claure(v_desde_ts, v_hasta_ts, p_ubicacion_id) l)
    ),$n$,
1);

-- ---------- 2. Demanda por sede: lo anotado «sin registrar», solo de CAYLA ----------
select pg_temp.reemplazar('retail.fn_demanda_sede(uuid, integer)',
$v$         and retail.fn_categoria_entra_a_motores(p.categoria_id)
         and not retail.fn_item_es_de_claure(vi.id, v.ubicacion_id, v.created_at)
       group by p.categoria_id, p.talla_id, co.familia_color$v$,
$n$         and retail.fn_categoria_entra_a_motores(p.categoria_id)
         and vi.id not in (select l from retail.fn_lineas_de_claure(v_desde_ts, v_hasta_ts) l)
       group by p.categoria_id, p.talla_id, co.familia_color$n$,
1);

-- ---------- 3. Motor de demanda (¿ya puede recomendar?): ventas solo de CAYLA ----------
select pg_temp.reemplazar('retail.fn_motor_demanda_preparacion(uuid)',
$v$       -- ADR-0560 (6d): lo vendido de CLAURE no es de CAYLA.
       and not retail.fn_item_es_de_claure(vi.id, v.ubicacion_id, v.created_at)
       and retail.fn_categoria_entra_a_motores($v$,
$n$       -- ADR-0560 (6d): lo vendido de CLAURE no es de CAYLA. ADR-0658 (20261203174000): la misma regla, de una pasada.
       and vi.id not in (select l from retail.fn_lineas_de_claure(v_desde_ts, 'infinity', p_ubicacion_id) l)
       and retail.fn_categoria_entra_a_motores($n$,
1);

-- ============================== COMPROBAR ==============================
do $comprobar$
declare r record; v_md5 text; v_def text;
begin
  for r in select * from (values
    ('retail.fn_demanda_sede(uuid, integer)', 'd3b31fcda784204e2ecbf00f44706bb5', 2),
    ('retail.fn_motor_demanda_preparacion(uuid)', '54a083c3fd90bf6409dbc73be6c54d87', 1)
  ) as t(firma, md5_nuevo, veces) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is distinct from r.md5_nuevo then
      raise exception '20261203174000: % no quedó como se esperaba (md5 %).', r.firma, v_md5;
    end if;
    v_def := pg_get_functiondef(r.firma::regprocedure);
    if position('fn_item_es_de_claure(' in v_def) > 0
       or (length(v_def) - length(replace(v_def, 'retail.fn_lineas_de_claure(', ''))) / length('retail.fn_lineas_de_claure(') <> r.veces then
      raise exception '20261203174000: % no quedó preguntando CLAURE de una pasada.', r.firma;
    end if;
  end loop;
end
$comprobar$;

reset lock_timeout;

select '20261203174000 · QUEDÓ BIEN: la demanda por sede y el motor de demanda preguntan CLAURE de una pasada' as resultado;
