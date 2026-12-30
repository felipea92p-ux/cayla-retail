-- Rebobina `retail.fn_mis_envios()` a como estaba ANTES de 20261230022000 (ADR-0782): sin las bolsas de un envío anulado, para las pruebas que
-- pegan otra vez las migraciones de Compras por bolsa en una base que ya trae la nueva.
--
-- POR QUÉ. 20261128172000 deja en «Mis envíos» tres textos que 20261230022000 cambia. Pegada otra vez, ya no encuentra ni sus anclas ni sus textos
-- nuevos, y su reemplazo para todo con «cambió desde que se escribió esta migración». En producción no pasa: allá lo viejo no se vuelve a pegar.
-- Corre dentro de la transacción de la prueba (que termina en ROLLBACK). Idempotente: sin lo nuevo, no hace nada.
do $mig$
declare
  v_def text := pg_get_functiondef('retail.fn_mis_envios()'::regprocedure);
begin
  if position('despachos_anulados' in v_def) = 0 then
    return;
  end if;
  v_def := regexp_replace(v_def, '\n +-- ADR-0782: y las que llevaba, si se anuló\.\n +\+ \(select [^\n]+despachos_anulados[^\n]+\),', ',');
  v_def := regexp_replace(v_def, 'where \(b\.despacho_id = d\.id and b\.estado = ''vigente''\)\s+or \(d\.estado = ''anulado'' and b\.despachos_anulados @> array\[d\.id\]\)\)',
                          'where b.despacho_id = d.id and b.estado = ''vigente'')', 'g');
  if position('despachos_anulados' in v_def) > 0 then
    raise exception 'rebobinar_envios_anulados.sql: fn_mis_envios cambió; ajusta este archivo';
  end if;
  execute v_def;
end $mig$;
