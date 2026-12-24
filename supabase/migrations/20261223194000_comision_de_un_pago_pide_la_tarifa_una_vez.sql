-- La comisión de un pago pide la tarifa UNA vez (ADR-0629 Fase B, 2026-12-23).
--
-- EL PROBLEMA. La hoja «Depósito de la máquina» tardaba varios segundos en traer los cobros (en producción, `fn_pos_pagos_por_depositar`:
-- unos 3 s de promedio y 6 s en el peor caso, con un tope de 8 s por consulta). La causa: `fn_pos_comision_pago` leía la tarifa con
-- `select (retail.fn_pos_tarifa(…)).*`, y así Postgres vuelve a llamar a la función por CADA dato de la tarifa que la fórmula usa
-- (medido: 6 lecturas por comisión). Con dos comisiones por cobro, eran 12 lecturas de la tarifa por cada cobro.
--
-- LO QUE CAMBIA. La tarifa se lee en el FROM, una sola vez. La cuenta de la comisión es la misma, línea por línea: no cambia lo que se
-- devuelve. Esta función solo la usa `fn_pos_pagos_por_depositar`.
--
-- Una sola parte: no hay `alter`, políticas ni triggers. Se puede volver a pegar sin efecto.

set lock_timeout = '3s';

create or replace function retail.fn_pos_comision_pago(p_maquina_id uuid, p_medio text, p_monto numeric, p_fecha date)
returns numeric
language sql stable set search_path = retail, public, extensions as $$
  select case when t.id is null then null
              when extract(day from p_fecha) <= t.gratis_hasta_dia then 0
         else round(p_monto * t.tasa_pct / 100, 2)
              + case when t.igv_sobre_tasa then round(round(p_monto * t.tasa_pct / 100, 2) * retail.fn_tasa_igv(p_fecha), 2) else 0 end
              + t.cargo_fijo end
    from retail.fn_pos_tarifa(p_maquina_id, p_medio, p_fecha) t;
$$;

select '20261223194000 · ' || case
         when pg_get_functiondef('retail.fn_pos_comision_pago(uuid,text,numeric,date)'::regprocedure) like '%from retail.fn_pos_tarifa(%'
          and not has_function_privilege('authenticated', 'retail.fn_pos_comision_pago(uuid,text,numeric,date)', 'execute')
         then 'QUEDÓ BIEN: los cobros de una máquina se leen leyendo la tarifa una sola vez'
         else 'REVISAR' end as resultado;
