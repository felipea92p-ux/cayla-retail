-- ============================================================================
-- 20261205145000_danadas_estado_en_palabras.sql — CAYLA V2 · ADR-0640, actualización del 2026-12-05 (Felipe)
-- Dañadas: el desenlace de una prenda se dice en palabras en UN solo lugar de la base.
--
-- EL PROBLEMA PRIMERO. Cuando dos personas resuelven la misma prenda dañada casi a la vez, la segunda recibe «Esta prenda ya se
-- resolvió como «…»». «Se arregló» (`arreglar_prenda_danada`) y «Devolver al proveedor» (`devolver_danada_al_proveedor`) escribían
-- ese aviso cada una con su propio `case pd.estado when … else pd.estado end`, y a ninguna le llegó 'no_estaba_danada' cuando nació
-- (ADR-0640, 2026-11-10): si «Se arregló» perdía la carrera contra «No estaba dañada», la pantalla de Dañadas decía «no_estaba_danada».
-- Era el mismo estado traducido en cuatro lugares (dos `case` aquí, otro en «Devolver al Taller», que trae la rama
-- `claude/business-units-empresa-40d327`, y el mapa de la web), y cada desenlace nuevo se olvidaba de alguno.
--
-- DECISIÓN DE FELIPE (2026-12-05): una traducción compartida, no completar los dos `case`.
--   DECIDÍ: `retail.fn_estado_danada_en_palabras(p_estado)` dice cada desenlace con las palabras de la pantalla (las mismas de
--     `ESTADO_DANADA_EN_PALABRAS`, en `apps/web/lib/danadas-reglas.ts`), y los avisos de las dos funciones la llaman.
--   DESCARTÉ: sumar 'no_estaba_danada' a cada `case`. Era lo más chico hoy, pero el próximo desenlace («Devuelta al Taller») habría
--     que sumarlo otra vez en cada función, y uno ya se olvidó.
--   SE ROMPE SI: alguien agrega un desenlace a `prendas_danadas_estado_check` sin sumarlo aquí (el aviso vuelve a decir el código; lo
--     vigilan `scripts/pruebas/danadas_estado_en_palabras.mjs` E1 y `apps/web/lib/danadas-estado-en-palabras.test.ts`), o una función
--     nueva escribe el aviso con su propio `case` (E2 de la misma prueba).
--
-- QUÉ HACE.
--   1. `fn_estado_danada_en_palabras(p_estado text)`: inmutable; solo la ejecutan las funciones de la base, como `fn_prenda_corta`.
--      Ya trae 'devuelta_taller' («Devuelta al Taller», 20261205003000 en la rama business-units): así da igual cuál de las dos se
--      pegue primero.
--   2. Reemplazo anclado en `arreglar_prenda_danada` y `devolver_danada_al_proveedor`: su `case` pasa a ser la llamada. El resto de
--      cada función queda como está en la base viva (el 2026-12-05 sus huellas en producción eran las de `main`: no hay parches vivos
--      que perder).
--   3. Al final, una guarda: si un desenlace de la regla viva queda sin palabras, o una de las dos sigue con su `case`, no se aplica
--      nada y lo dice.
--
-- `resolver_prenda_danada` y `liquidar_prenda_danada` NO cambian: dicen el estado crudo («…como se_boto») y lo traduce la pantalla
-- (`textoErrorDeResolucion`), que con ese aviso además relee la lista.
--
-- ESTADO QUE DEJA DE SER POSIBLE: un aviso de «ya se resolvió» de «Se arregló» o «Devolver al proveedor» con el código del estado en
-- vez de sus palabras.
--
-- CÓMO SE PEGA EN PRODUCCIÓN: UNA sola parte, tal cual en el SQL Editor, cuando sea (la web no cambia). Sin políticas, sin
-- `drop trigger`, sin `alter table`. Idempotente: pegada dos veces deja lo mismo.
-- Cómo se verifica después:
--   select retail.fn_estado_danada_en_palabras('no_estaba_danada');                → No estaba dañada
--   select string_agg(proname, ', ' order by proname) from pg_proc where pronamespace = 'retail'::regnamespace
--      and position('fn_estado_danada_en_palabras(' in prosrc) > 0;              → arreglar_prenda_danada, devolver_danada_al_proveedor
-- Camino de vuelta: el mismo reemplazo al revés en las dos funciones (la llamada vuelve a ser el `case` de antes);
-- `fn_estado_danada_en_palabras` puede quedarse, nadie más la llama.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- PROMETE: el desenlace `p_estado` de una prenda dañada en las palabras de la pantalla. Un estado que no conoce lo devuelve tal cual
--   (la guarda de abajo y la prueba E1 no dejan que eso pase con uno que la base acepta).
-- ASUME: nada; no lee tablas.
create or replace function retail.fn_estado_danada_en_palabras(p_estado text)
returns text
language sql
immutable
set search_path = retail, public, extensions
as $fn$
  select case p_estado
    when 'se_arreglo' then 'Se arregló'
    when 'no_estaba_danada' then 'No estaba dañada'
    when 'liquidada' then 'Liquidada'
    when 'se_boto' then 'Se botó'
    when 'donada' then 'Donada'
    when 'devuelta_proveedor' then 'Devuelta al proveedor'
    when 'devuelta_taller' then 'Devuelta al Taller'
    else p_estado
  end;
$fn$;

comment on function retail.fn_estado_danada_en_palabras(text) is
  'ADR-0640 (act. 2026-12-05): el desenlace de una prenda dañada (prendas_danadas.estado) en las palabras de la pantalla. La usan los avisos «Esta prenda ya se resolvió como «…»» de arreglar_prenda_danada y devolver_danada_al_proveedor. Un desenlace nuevo se suma aquí y en ESTADO_DANADA_EN_PALABRAS (apps/web/lib/danadas-reglas.ts).';

revoke all on function retail.fn_estado_danada_en_palabras(text) from public, anon, authenticated;

-- El reemplazo anclado de la casa (como el de 20261027164000), con nombre propio: todas las migraciones corren en UNA sesión y
-- comparten `pg_temp`.
create or replace function pg_temp.reemplazar_anclado_palabras(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  -- Ya aplicado = el ancla no está y el texto nuevo sí.
  if v_n = 0 and position(p_nuevo in v_def) > 0 then
    return;
  end if;
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- «Se arregló»: el aviso de quien llega tarde (hint arreglo_ya_resuelta).
select pg_temp.reemplazar_anclado_palabras(
  'retail.arreglar_prenda_danada(uuid, text, uuid, text, numeric, text)',
  $v$      case pd.estado when 'se_arreglo' then 'Se arregló' when 'liquidada' then 'Liquidada' when 'se_boto' then 'Se botó'
                     when 'donada' then 'Donada' when 'devuelta_proveedor' then 'Devuelta al proveedor' else pd.estado end$v$,
  $n$      retail.fn_estado_danada_en_palabras(pd.estado)$n$
);

-- «Devolver al proveedor»: el mismo aviso (hint danada_devolver_ya_resuelta).
select pg_temp.reemplazar_anclado_palabras(
  'retail.devolver_danada_al_proveedor(uuid, text, uuid)',
  $v$      case pd.estado when 'se_arreglo' then 'Se arregló' when 'liquidada' then 'Liquidada' when 'se_boto' then 'Se botó'
                     when 'donada' then 'Donada' when 'devuelta_proveedor' then 'Devuelta al proveedor' else pd.estado end$v$,
  $n$      retail.fn_estado_danada_en_palabras(pd.estado)$n$
);

-- La guarda: lo que esta migración promete, comprobado contra la base viva antes de dejarla aplicada.
do $guarda$
declare
  v_regla text;
  v_sin_palabras text;
  v_con_case_propio text;
begin
  v_con_case_propio := (
    select string_agg(p.proname, ', ' order by p.proname)
      from pg_proc p
     where p.pronamespace = 'retail'::regnamespace
       and p.proname in ('arreglar_prenda_danada', 'devolver_danada_al_proveedor')
       and position('fn_estado_danada_en_palabras(' in p.prosrc) = 0
  );
  if v_con_case_propio is not null then
    raise exception 'Estas funciones siguen traduciendo el estado por su cuenta: %. No se aplicó nada.', v_con_case_propio;
  end if;

  v_regla := (
    select pg_get_constraintdef(c.oid) from pg_constraint c
     where c.conrelid = 'retail.prendas_danadas'::regclass and c.conname = 'prendas_danadas_estado_check'
  );
  v_sin_palabras := (
    select string_agg(x.estado, ', ' order by x.estado)
      from (select (regexp_matches(v_regla, '''([a-z_]+)''', 'g'))[1] as estado) x
     where x.estado <> 'en_cuarentena' and retail.fn_estado_danada_en_palabras(x.estado) = x.estado
  );
  if v_regla is null or v_sin_palabras is not null then
    raise exception 'Estos desenlaces de prendas_danadas no tienen sus palabras en fn_estado_danada_en_palabras: %. Súmalos y vuelve a pegar; no se aplicó nada.',
      coalesce(v_sin_palabras, '(no se encontró la regla prendas_danadas_estado_check)');
  end if;
end;
$guarda$;
