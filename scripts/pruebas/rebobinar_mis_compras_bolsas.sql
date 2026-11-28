-- Rebobina `retail.fn_mi_plata_compras()` a como estaba ANTES de 20261128171000 (ADR-0721): sin el campo `bolsas` de cada compra, para las
-- pruebas que pegan otra vez migraciones viejas de Compras simple en una base que ya trae Compras por bolsa.
--
-- POR QUÉ. 20261023181000 deja en cada compra `'pagado', c.pagado, 'medio_pago', c.medio_pago, 'estado', c.estado,` y 20261128171000 mete
-- `'bolsas', retail.fn_bolsas_del_papel(c.id),` justo antes de `'estado'`. Pegada otra vez, 20261023181000 ya no encuentra ni su ancla ni su
-- texto nuevo, y su reemplazo para todo con «cambió desde que se escribió esta migración». En producción no pasa: allá lo viejo no se vuelve a
-- pegar. Corre dentro de la transacción de la prueba (que termina en ROLLBACK).
--
-- Idempotente: sin el campo (una base anterior a 20261128171000), no hace nada.
do $mig$
declare
  v_def text := pg_get_functiondef('retail.fn_mi_plata_compras()'::regprocedure);
  v_bolsas text := $v$ 'bolsas', retail.fn_bolsas_del_papel(c.id),$v$;
begin
  if position(v_bolsas in v_def) = 0 then
    return;
  end if;
  execute replace(v_def, v_bolsas, '');
end $mig$;
