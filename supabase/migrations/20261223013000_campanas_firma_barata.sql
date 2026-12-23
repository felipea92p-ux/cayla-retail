-- ============================================================================
-- 20261223013000_campanas_firma_barata.sql — CAYLA V2 · rendimiento de la base (2026-12-22, ADR-0758, hallazgo H3 del informe)
-- `campanas_firma(tienda)` deja de resolver todas las campañas en cada sondeo: pasa a ser una llave de dos contadores y el día.
--
-- EL PROBLEMA PRIMERO. El ERP pregunta `campanas_firma` cada 10 s desde cada pestaña abierta (12.990 veces al día, medido el 2026-12-22 en
-- los registros de la API). La función es el md5 de `campanas_vigentes`, que resuelve TODAS las variantes de la tienda contra todas las
-- campañas y ofertas cada vez: 43 ms por llamada en producción, el 5,6 % del tiempo de la base. Con un año de datos y un Aniversario (24 mil
-- variantes, 4.286 en campaña y cinco ofertas) son más de 2 s y 152.465 bloques por llamada; con la llave, menos de 1 ms y 45 bloques
-- (`node scripts/pruebas/campanas_firma_barata.mjs --medir`). Y las campañas casi no cambian: 119 escrituras al día.
--
-- ANALOGÍA CAYLA. Para saber si cambió alguna etiqueta de descuento, la tienda volvía a revisar prenda por prenda todo el piso cada diez
-- segundos. Ahora mira el cuaderno donde se anota cada cambio de etiquetas: si el número de la última hoja es el mismo, no cambió nada.
--
-- QUÉ HACE.
--   1. `retail.campanas_version`: un contador (una fila) que sube, por un disparador POR SENTENCIA, con toda escritura en las tablas de
--      campañas, ofertas y etiquetas de prenda. El mismo patrón de `retail.catalogo_version` (20260923184300).
--   2. `retail.familias` pasa a subir `catalogo_version`: «entra a los motores» decide qué prendas alcanza un monto de toda la compra y qué
--      prenda admite precio 0, y no lo cubría ningún contador.
--   3. `retail.fn_campanas_llave()` arma la llave: la versión del catálogo, la versión de campañas, el día de Lima y la firma de las
--      funciones que arman las listas. `retail.campanas_firma(tienda)` la devuelve: conserva su nombre, sus argumentos y sus permisos, y la
--      web publicada la sigue llamando igual. Pasa a ser una puerta (`security definer`, ADR-0657): la llave lee los dos contadores sin dar
--      permiso sobre sus tablas, y es PL/pgSQL para guardar su plan entre llamadas. Lo que devuelve no es de nadie: dos números, una fecha y una suma.
--
-- LO QUE PROMETE (y la prueba exige): la llave cambia SIEMPRE que cambiaría la firma de antes. Cambia además con todo lo que mueve las ofertas
-- de grupo, los montos y los precios propios de la tienda, que la firma de antes no veía. Puede cambiar más seguido (una insignia que no es
-- campaña, una campaña de otra tienda, una foto nueva): eso solo cuesta una relectura a quien la sondea. Sin escrituras ni cambio de día, no cambia.
--
-- POR QUÉ ALCANZA CON EL DÍA. ADR-0363 descartó un contador por disparador porque una campaña empieza o termina por FECHA sin que nadie
-- escriba. Las vigencias son todas por día (`etiquetas.vigente_desde/hasta`, `campana_reglas.desde/hasta` y `dias_semana` son `date` y días de
-- la semana; ninguna columna de hora), y todo el árbol toma el tiempo de un solo lugar, `fn_hoy_lima()`. Con el día de Lima en la llave, el
-- cambio de día la cambia aunque nadie escriba.
--
-- DECIDÍ:
--   · Un contador aparte, no sumar las campañas a `catalogo_version`: esa versión es la llave de la copia del catálogo que guarda la web
--     (`conCopiaPorVersion`), y cada etiqueta puesta a una prenda la botaría sin necesidad.
--   · `variantes`, `productos` y `categorias` NO reciben otro disparador: ya suben `catalogo_version`, y esa versión va dentro de la llave.
--   · La llave se lee: `v<catálogo>.c<campañas>.d<día>.f<funciones>`. Quien la sondea la trata como un texto opaco (solo compara si cambió).
--     Sin «|» ni «#»: la web publicada parte su firma por «|».
--   · La firma de las funciones (`pg_proc.xmin`, como en `tienda_catalogo_version`): una migración que cambia la regla de qué campaña rige
--     cambia la lista sin escribir en ninguna tabla. Con esto, también cambia la llave.
-- DESCARTÉ:
--   (a) Un disparador en `stock`, `ventas` o `movimientos`: ninguna alimenta las campañas, y una fila de contador ahí traba las ventas entre sí.
--   (b) Una suma de hashes de las tablas (lo que hace la huella de la tienda web): recorre `variante_etiquetas` entera en cada sondeo. Un
--       contador es una fila.
--   (c) Guardar el md5 de la lista y recalcularlo solo cuando sube el contador: la función tendría que escribir, y un sondeo no escribe.
--   (d) Que el disparador de campañas tome también la fila de `catalogo_version` para ordenar los candados: una corrección de datos sobre
--       `etiquetas` dejaría esperando a Recibir mercadería (que actualiza `variantes.costo`) hasta terminar.
--   (e) Meter en la llave «las campañas vigentes ahora en esa tienda», leídas de las tablas: con el contador y el día ya está decidido qué
--       rige; repetir la regla de vigencia aquí sería una segunda copia que se puede desviar de `fn_campanas_en_sede`.
-- SE ROMPE SI:
--   · Una función del árbol empieza a leer una tabla nueva y nadie le pone el disparador: la llave no vería sus cambios. La prueba
--     (`pnpm pruebas:campanas-firma-barata`) recorre el árbol en la base y falla con el nombre de la tabla.
--   · Una campaña u oferta gana vigencia por HORA: la llave tendría que llevar el tramo horario. La prueba falla si una tabla de campañas
--     gana una columna de hora, o si el árbol toma el tiempo de otro lado que `fn_hoy_lima()`.
--   · Una función escribe primero una tabla de campañas y después una del catálogo en la misma transacción, mientras otra lo hace al revés:
--     la base aborta una de las dos por interbloqueo. Hoy las tres que escriben en los dos lados (`crear_producto_con_variantes`,
--     `fusionar_productos`, `preparar_prenda_al_recibir_con_ficha`) lo hacen en el mismo orden, catálogo y después campañas.
--   · Alguien desactiva los disparadores para una carga masiva (`session_replication_role = replica`): al terminar, sube el contador a mano
--     con `update retail.campanas_version set version = version + 1 where id = 1;`.
--
-- QUÉ NO CAMBIA. `campanas_vigentes`, `fn_campanas_en_sede`, las ofertas y quien cobra con ellas: no se tocan. La caja y Apartados siguen
-- leyendo las listas; solo deja de calcularse una lista entera para preguntar si cambió.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, re-ejecutable: una tabla nueva (RLS encendido y sin políticas: solo la leen
-- funciones), dos funciones nuevas (el disparador y la llave), 13 `create or replace trigger` (12 de campañas y el de `familias`; nunca `drop trigger`) y `campanas_firma` reemplazada detrás de su candado
-- md5. Antes de tocar `campanas_firma` comprueba que las dieciocho tablas que leen las listas suben un contador EN ESA BASE; si falta
-- el disparador de alguna (o está apagado), aborta nombrándola y no aplica nada. Sin políticas, sin `alter` de tablas en uso, sin `select … into` entre comillas (el del candado va dentro de su bloque `$$`). Va ANTES de publicar la web y no la necesita: la web publicada solo
-- compara la firma con la anterior, así que al pegar cada pestaña abierta se rehace una vez (el texto cambia de forma) y sigue.
-- VERIFICACIÓN: `select retail.campanas_firma(null);` devuelve `v….c….d….f…`, dos veces seguidas lo mismo; después de
-- `update retail.etiquetas set notas = notas where false;` (una sentencia que no toca filas) el número tras «.c» sube en uno (y cada
-- pestaña abierta del ERP se rehace una vez: es la llave cambiando).
-- CAMINO DE VUELTA: volver a pegar `20261030223000_campanas_firma.sql` (la firma de antes). El contador, sus disparadores y la llave pueden
-- quedarse: el pulso (`fn_pulso`, 20261223014000) sigue usando la llave, no `campanas_firma`. Con las dos formas vivas a la vez, una
-- pantalla abierta se rehace una vez cada vez que el pulso falla y vuelve (compara la llave con el md5): para volver del todo, quita
-- también el permiso de `fn_pulso` (su migración dice cómo).
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- ---------------------------------------------------------------------------------------------------------------------------
-- 1. El contador de campañas. No guarda nada de negocio: solo un número. Nadie lo escribe a mano (sin permisos de tabla: solo los
--    disparadores, como su dueño) y lo lee `fn_campanas_llave()`, que es de su dueño.
create table if not exists retail.campanas_version (
  id smallint primary key default 1 check (id = 1),
  version bigint not null default 0,
  cambiado_en timestamptz not null default now()
);
insert into retail.campanas_version (id) values (1) on conflict (id) do nothing;

alter table retail.campanas_version enable row level security;
revoke all on table retail.campanas_version from public, anon, authenticated;

comment on table retail.campanas_version is
  'ADR-0758: contador de una fila que sube con cada sentencia que escribe en las tablas de campañas, ofertas y etiquetas de prenda. Va dentro de la llave de campañas (fn_campanas_llave).';

create or replace function retail.fn_campanas_cambio()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  update retail.campanas_version set version = version + 1, cambiado_en = now() where id = 1;
  return null;
end;
$$;
revoke all on function retail.fn_campanas_cambio() from public, anon, authenticated;

comment on function retail.fn_campanas_cambio() is
  'ADR-0758: disparador por sentencia que sube retail.campanas_version. Solo en tablas de campañas y etiquetas; nunca en stock, ventas ni movimientos.';

-- Por SENTENCIA, no por fila: etiquetar 300 prendas sube el contador una vez. `create or replace trigger`, nunca `drop trigger` (ADR-0195).
-- Las doce tablas son las que leen `campanas_vigentes`, `ofertas_de_grupo_vigentes` y `ofertas_de_monto_vigentes` y que `catalogo_version`
-- no cubre (la lista la recorre la prueba en la base). Ninguna la escribe una venta.
do $$
declare
  t text;
begin
  foreach t in array array[
    'etiquetas', 'variante_etiquetas', 'etiqueta_categorias', 'campana_sedes',
    'campana_reglas', 'campana_regla_sedes', 'campana_regla_categorias', 'campana_regla_productos',
    'campana_regla_insignias', 'campana_regla_variantes', 'campana_regla_cesiones',
    'empresas'
  ] loop
    execute format(
      'create or replace trigger campanas_version_cambio after insert or update or delete or truncate on retail.%I '
      'for each statement execute function retail.fn_campanas_cambio()',
      t
    );
  end loop;
end;
$$;

-- `familias` es del catálogo (como `categorias`): su «entra a los motores» decide qué prenda admite precio 0 (`fn_precios_en_sede`) y qué
-- alcanza un monto de toda la compra. Sube la versión del catálogo, que ya va dentro de la llave de campañas.
create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.familias
  for each statement execute function retail.fn_catalogo_cambio();

-- El candado de cobertura, en la base donde esto se pega. Las cuatro listas leen dieciocho tablas, y TODAS tienen que subir un contador:
-- con una sola que no lo haga, la llave no cambiaría cuando esa tabla cambia y una caja abierta se quedaría con un precio o una oferta
-- viejos. Doce acaban de recibir su disparador aquí arriba, y `familias` también; los de `variantes`, `productos`, `categorias` y los
-- dos precios por tienda vienen de migraciones anteriores (20260923184300, 20261011100000, 20261028230000). Si en esta base falta alguno,
-- o está apagado, no se sigue: mejor un pegado que aborta que una llave que no avisa.
do $$
declare
  v_faltan text;
begin
  select string_agg(x.tabla, ', ' order by x.tabla) into v_faltan
    from (values
      ('variantes', 'fn_catalogo_cambio'), ('productos', 'fn_catalogo_cambio'), ('categorias', 'fn_catalogo_cambio'),
      ('familias', 'fn_catalogo_cambio'), ('precios_sede_prenda', 'fn_catalogo_cambio'), ('precios_sede_variante', 'fn_catalogo_cambio'),
      ('etiquetas', 'fn_campanas_cambio'), ('variante_etiquetas', 'fn_campanas_cambio'), ('etiqueta_categorias', 'fn_campanas_cambio'),
      ('campana_sedes', 'fn_campanas_cambio'), ('campana_reglas', 'fn_campanas_cambio'), ('campana_regla_sedes', 'fn_campanas_cambio'),
      ('campana_regla_categorias', 'fn_campanas_cambio'), ('campana_regla_productos', 'fn_campanas_cambio'),
      ('campana_regla_insignias', 'fn_campanas_cambio'), ('campana_regla_variantes', 'fn_campanas_cambio'),
      ('campana_regla_cesiones', 'fn_campanas_cambio'), ('empresas', 'fn_campanas_cambio')
    ) as x(tabla, funcion)
   where not exists (
     select 1
       from pg_trigger t
      where t.tgrelid = to_regclass('retail.' || x.tabla)
        and t.tgfoid = to_regprocedure('retail.' || x.funcion || '()')
        and not t.tgisinternal
        and t.tgenabled in ('O', 'A')    -- encendido para una sesión normal
        and (t.tgtype & 28) = 28);       -- mira insertar, borrar y cambiar
  if v_faltan is not null then
    raise exception 'Estas tablas alimentan las campañas y en esta base no suben ningún contador: %. Sin eso la llave no vería sus cambios. No se aplicó nada: revisa sus disparadores (catalogo_version_cambio, campanas_version_cambio) antes de volver a pegar.', v_faltan;
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- 2. La llave. Vive en su propia función para que tenga UN solo lugar: la devuelve `campanas_firma` (lo que sondea la web publicada) y
--    la usa el pulso (`fn_pulso`, 20261223014000). No es una pregunta de la pantalla: nadie de afuera la ejecuta.
create or replace function retail.fn_campanas_llave()
returns text
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  -- Cambia con todo lo que puede cambiar qué campaña, oferta o precio propio rige en una tienda. No depende de la tienda (los contadores
  -- son de toda la base): cada pestaña compara la suya con la anterior. Sin «|» ni «#» (la web publicada parte su firma por «|»).
  return 'v' || (select c.version from retail.catalogo_version c where c.id = 1)  -- variantes, productos, categorías, familias y precios por sede
      || '.c' || (select c.version from retail.campanas_version c where c.id = 1)  -- campañas, ofertas y etiquetas de prenda
      || '.d' || to_char(retail.fn_hoy_lima(), 'YYYY-MM-DD')                       -- una campaña empieza o termina por día, sin que nadie escriba
      -- Las funciones que arman las listas: una migración que cambia una regla cambia la lista sin escribir en ninguna tabla.
      || '.f' || (select coalesce(sum(p.xmin::text::bigint), 0) || '-' || count(*)
                    from pg_catalog.pg_proc p
                   where p.pronamespace = 'retail'::regnamespace
                     and p.proname = any (array[
                       'campanas_vigentes', 'ofertas_de_grupo_vigentes', 'ofertas_de_monto_vigentes', 'fn_precios_en_sede',
                       'fn_campanas_en_sede', 'fn_campana_rige_en_sede', 'fn_campana_alcanza_empresa', 'fn_empresa_casa_id',
                       'fn_regla_rige_en', 'fn_regla_alcanza_variante', 'fn_regla_con_variantes', 'fn_regla_solo_variantes',
                       'fn_variantes_de_regla', 'fn_variantes_sueltas_de_regla', 'fn_variantes_de_oferta_con_insignias',
                       'fn_oferta_alcanza_variante_con_insignias', 'fn_insignia_viva',
                       'fn_categoria_entra_a_motores', 'fn_categoria_admite_precio_cero', 'fn_hoy_lima']::name[]));
end;
$$;
revoke all on function retail.fn_campanas_llave() from public, anon, authenticated;

comment on function retail.fn_campanas_llave() is
  'ADR-0758: la llave de lo que decide campañas, ofertas y precios propios: versión del catálogo, versión de campañas, día de Lima y firma de las funciones que arman las listas. La devuelve campanas_firma y la usa fn_pulso.';

-- ---------------------------------------------------------------------------------------------------------------------------
-- 3. `campanas_firma` se reemplaza entera: solo si sigue siendo la de 20261030223000 (el md5 de la lista), o ya es esta. Si alguien la
--    cambió después, no se pisa.
do $$
declare
  v_huella text;
begin
  select md5(p.prosrc) into v_huella
    from pg_proc p
   where p.oid = to_regprocedure('retail.campanas_firma(uuid)');
  if v_huella is null then
    raise exception 'Falta retail.campanas_firma(uuid) (migración 20261030223000): pégala antes que esta.';
  end if;
  if v_huella not in ('802cf1e095f88f9b0afd802c3ebd7940', 'f31e056bc0a6f6a75d3748670771fae2') then
    raise exception 'campanas_firma cambió desde 20261030223000 (huella %): no se pisa. Mira qué cambió antes de pegar esta migración.', v_huella;
  end if;
end
$$;

create or replace function retail.campanas_firma(p_ubicacion_id uuid default null)
returns text
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  -- ADR-0758: ya no es el md5 de la lista de `campanas_vigentes`, es la llave de `fn_campanas_llave()`. Cambia siempre que cambiaría
  -- esa lista y no la calcula. La tienda se recibe y no se usa: los contadores son de toda la base.
  select retail.fn_campanas_llave();
$$;

revoke all on function retail.campanas_firma(uuid) from public, anon;
grant execute on function retail.campanas_firma(uuid) to authenticated;

comment on function retail.campanas_firma(uuid) is
  'ADR-0758: llave de lo que decide campañas, ofertas y precios propios (fn_campanas_llave). Cambia siempre que cambiaría la lista de campanas_vigentes; puede cambiar más seguido. Para sondear sin calcular la lista.';

reset lock_timeout;
