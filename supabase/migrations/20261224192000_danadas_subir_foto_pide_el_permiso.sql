-- ============================================================================
-- 20261224192000_danadas_subir_foto_pide_el_permiso.sql — CAYLA V2 · ADR-0775
-- Dañadas: subir el archivo de la foto pregunta por el mismo permiso que registrarla. UNA política, sola.
--
-- EL PROBLEMA PRIMERO. La foto del daño se guarda en dos pasos: primero sube el archivo al bucket privado `retail-danadas` y después
-- `registrar_foto_danada` escribe su fila, que es la que hace existir a la foto. Quién puede lo decidía el segundo paso. Desde aquí lo
-- deciden los dos y con la misma regla: quien no puede registrar la foto tampoco deja un archivo suelto.
--
-- QUÉ HACE. `retail_danadas_fotos_insert` pregunta lo que exige `registrar_foto_danada` (ADR-0564, 20261029034000):
--   · la cuenta ve Existencias: `fn_ve_modulo('existencias')`;
--   · la carpeta del archivo es el id de una dañada (`rutaDeFotoDanada`, apps/web/lib/danadas-foto.ts) y la cuenta opera su sede: el líder,
--     cualquiera; los demás, la suya: `fn_puede_ver_danada`, la que ya usa la lectura.
-- Lo que depende de la foto ya subida (hasta 3 por dañada, la responsable que firma) lo sigue decidiendo `registrar_foto_danada`.
--
-- POR QUÉ ASÍ
--   · `case`, y no un `and` más: en un `and` Postgres no promete el orden. Con el `case`, una ruta que no empieza con un id nunca llega a la
--     conversión a uuid: se rechaza como falta de permiso, no con un error de base.
--   · Solo funciones, ninguna tabla de Retail en la condición: Postgres revisa en CADA subida el permiso de las tablas que nombra cualquier
--     política de `storage.objects`. Una tabla aquí ataría las subidas de los demás buckets (también los de Dynamic) a ese permiso.
--   · `alter policy`, no `drop` + `create`: la política nunca deja de existir.
--
-- QUÉ NO CAMBIA. Ni la pantalla ni quien reporta: el líder, la integrante y la terminal de la sede suben igual que hoy. La foto sigue siendo
-- opcional: si no sube, la prenda queda reportada igual. La lectura del bucket no se toca.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (ADR-0195). Sola, con las tiendas cerradas y `lock_timeout` de 3 s: si no consigue el candado, falla sin daño y se
-- vuelve a pegar. No depende de publicar la web. Se puede pegar dos veces.
--
-- VERIFICACIÓN (solo lectura). La condición nombra `fn_ve_modulo` y `fn_puede_ver_danada`:
--   select pg_get_expr(polwithcheck, polrelid) from pg_policy
--    where polrelid = 'storage.objects'::regclass and polname = 'retail_danadas_fotos_insert';
--
-- VUELTA ATRÁS, si alguien que reporta no pudiera subir: la regla de las otras subidas de Retail (todo el equipo, 20261015222000).
--   set lock_timeout = '3s';
--   alter policy retail_danadas_fotos_insert on storage.objects
--     with check (bucket_id = 'retail-danadas' and (select retail.fn_tiene_acceso_retail()));
-- ============================================================================

set lock_timeout = '3s';

do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'danadas_subir_foto: sin schema storage en este Postgres; la política se cambia donde Storage existe.';
    return;
  end if;
  if to_regprocedure('retail.fn_ve_modulo(text)') is null or to_regprocedure('retail.fn_puede_ver_danada(uuid)') is null then
    raise exception 'Falta fn_ve_modulo o fn_puede_ver_danada: pega antes 20261029034000_danadas_foto_del_dano.sql.';
  end if;

  alter policy retail_danadas_fotos_insert on storage.objects
    with check (
      bucket_id = 'retail-danadas'
      and (select retail.fn_ve_modulo('existencias'))
      and case
        when name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
          then retail.fn_puede_ver_danada(split_part(name, '/', 1)::uuid)
        else false
      end
    );
end;
$$;

reset lock_timeout;
