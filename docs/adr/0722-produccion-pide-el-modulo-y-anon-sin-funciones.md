# ADR-0722 — Producción pide el módulo y, sin sesión, solo cinco funciones

**Fecha:** 2026-11-28. **Estado:** aceptado; **en producción desde el 2026-11-28** (pegada con el OK de Felipe, antes de fusionar el PR #2069). Migración
`20261128233000_produccion_pide_el_modulo_y_anon_sin_funciones.sql`, prueba `pnpm pruebas:candado-produccion-y-anon`.

## Contexto

Felipe preguntó qué tan seguro está el repo siendo público. No hay claves en el código ni en el historial, pero con la seguridad en RLS
y en funciones, el repo público deja leer cada regla de permiso, y la auditoría del 2026-11-28 (en `main`) explica cómo aprovechar tres
huecos que seguían abiertos. Felipe pidió cerrarlos:

- **N.º 21:** `abrir_produccion` y `abrir_produccion_con_modelo_nuevo` tenían EXECUTE para `authenticated` y no pedían el módulo.
  Una cuenta del Taller sin Producción abría una orden sin fases y la cerraba con el doble del plan: stock que aparece de la nada.
- **N.º 22:** siete funciones que operan una orden o los insumos del Taller solo pedían la sede. Sin el módulo, `fn_fases_de_orden`
  devuelve NULL y los candados de fases (prendas afuera, tela cortada) quedaban ciegos.
- **N.º 33:** una base armada desde el repo nacía con 144 funciones de `retail` ejecutables sin sesión. **Producción ya no** (medido en
  vivo el 2026-11-28: 5 funciones, todas a propósito), porque alguien quitó a mano el EXECUTE de fábrica para PUBLIC
  (`pg_default_acl` global de `postgres` sin PUBLIC) y no quedó en ninguna migración.

## Decisión

1. **Las dos funciones viejas de abrir solo se llaman por dentro**: sin EXECUTE para PUBLIC, `anon` ni `authenticated`. La web abre por
   `abrir_orden_produccion`, que pide el módulo y las llama como dueña.
2. **Las siete funciones del N.º 22 llaman a `fn_produccion_exigir_operar`** (módulo Producción + sede) antes de su chequeo de sede, con
   reemplazos anclados sobre la definición viva. Con el módulo pedido, `fn_fases_de_orden` ve la orden: no hace falta una función de
   fases interna.
3. **Sin sesión, solo cinco funciones de `retail`**: `fn_club_pagina`, `fn_club_puntos_vigentes`, `fn_club_textos_legales`, `fn_salud` y
   `huellas_catalogo`. En lo que ya existe, la migración quita EXECUTE a PUBLIC y a `anon`. A `authenticated` se le da por nombre lo que
   hoy tenía por PUBLIC: nadie con sesión pierde nada salvo las dos funciones del punto 1. A `service_role` no: en producción no tiene
   ninguna de esas funciones, y dárselo dejaba la base del CI distinta de producción (lo vio el check «SQL pegado»).
4. **Una función nueva se cierra en su migración** (`revoke execute on function retail.<fn>(<tipos>) from public, anon;`), la convención
   que ya siguen 29 de las últimas 31 migraciones que crean funciones. Si de verdad es pública, se le da EXECUTE a `anon` por nombre y se
   suma a la lista `PUBLICAS` de `scripts/pruebas/candado_produccion_y_anon.mjs`. La prueba pone el CI en rojo si aparece una sexta.

## Consecuencias

- En producción, el punto 3 no encuentra ninguna función: es la foto de producción escrita en el repo. Los puntos 1 y 2 sí cambian
  producción: una cuenta del Taller sin el módulo Producción ya no anota tela, ni recibe insumos, ni cierra, anula, revierte o marca
  etapas. Hoy esa cuenta tampoco ve el menú de Producción, así que ninguna pantalla cambia.
- La tienda online (`tienda_web`) queda en local con las mismas 83 funciones que tiene en producción; las otras 140 que veía en local le
  llegaban solo por PUBLIC.
- Las bases de prueba (CI y bancos) quedan más parecidas a producción: una prueba que pasaba solo porque PUBLIC abría la función ahora
  falla igual que fallaría en producción. La diferencia que queda: en local una función nueva nace abierta a PUBLIC (en producción no),
  y por eso la prueba del punto 4 la ve.

## Descartado

- **Copiar al repo el permiso de fábrica de producción** (`alter default privileges for role postgres revoke execute on functions from
  public`). Es global: alcanza también a las funciones `pg_temp.*` que 179 pruebas de Postgres crean y llaman como `authenticated`, y en
  la primera corrida empezaron a fallar con «permission denied». Producción ya lo tiene y no se toca; en el repo lo reemplaza la
  convención del punto 4 y su prueba.
- **Que `cerrar_produccion` rechace las órdenes sin fases** (lo pide el N.º 21): las de antes de las fases existen y se cierran así. Con
  las dos funciones viejas cerradas, no nace ninguna orden nueva sin fases.
- **Una función interna de fases sin chequeo de lectura** (lo sugiere el N.º 22): con el módulo pedido, no hace falta.
- **Borrar la auditoría de `main`**: queda en el historial de git igual. Lo que protege es cerrar el hueco.
