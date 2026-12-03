# ADR-0731 — Lo que producción tenía sin migración: al repo tal cual, y `tickets_abiertos` se retira

**Estado:** aceptada. `20261203210000_produccion_sin_migracion_al_repo.sql` copia lo que producción ya tiene: pegarla allá no cambia
nada. `20261203211000_retirar_tickets_abiertos.sql` borra una tabla vacía y **espera el OK de Felipe para pegarse en producción**.
**Fecha:** 2026-12-03 · **Decidió:** Felipe («Traerlo al repo tal cual» para los pagos web; «Si esa tabla no sirve entonces para qué
tenerla, ¿no sería mejor eliminarla?» para los tickets) · **Sigue a:** ADR-0511, ADR-0701, ADR-0357, ADR-0700

## Contexto

La «Deriva diaria» compara producción con una base armada solo con las migraciones de `main`. El 2026-12-03, después de pegar las
tres migraciones de `main` que faltaban en producción, quedaban 51 diferencias que no eran «conocidas». Todas tenían la misma forma:
algo vivía en producción sin ningún archivo que lo creara.

- **Pagos de pedidos web.** `pedido_web_pagos` tenía `verificado_por` y `verificado_en`, un candado que los hace coherentes y una
  versión del candado `tienda_coherente` que deja a un pago digital de la tienda quedar `pendiente` o `rechazado`. Ninguna función ni
  pantalla los usa todavía: es el esquema de «verificar un Yape antes de darlo por pagado», sin su flujo.
- **`fn_analisis_pedido_en_camino`** (Análisis): se creó a mano. `20261111165000` ya lo sabía y la parchaba solo si existía.
- **`fn_ingresos_por_modelo`** (Movimientos ▸ Ingresos): producción suma el valor de lo que entró y `main` no.
- **`cerrar_produccion_con_motivo`**: la misma función, pegada con `v := (select …)` por la trampa del SQL Editor.
- **`tickets_abiertos`**: una tabla, cinco funciones y un disparador en `ventas` de un primer intento del paso 2 de ADR-0511.
  Vacía, sin políticas, sin nadie que la llame. El paso 2 se construyó después con `tickets_compartidos` (ADR-0701). Mientras
  tanto, su disparador corría en cada venta para leer un encabezado que la web nunca manda.

Una base nueva (la del CI, una local, la de otra marca) nacía sin estas piezas, y toda migración que las tocara se probaba contra
otra cosa.

## Decisión

1. **Lo que se usa o tiene forma de negocio va al repo tal cual está en producción** (`pg_get_functiondef` y
   `pg_get_constraintdef` del 2026-12-03), sin «mejorarlo» de paso. Así la huella coincide y la deriva lo deja de marcar. Las
   columnas de verificación entran aunque nadie las escriba todavía: Felipe prefirió conservar el esquema a borrarlo.
2. **`tickets_abiertos` se retira**, no se trae al repo. No guarda nada, ya tiene reemplazo y su disparador cuesta en cada venta.
   La migración se detiene si la tabla tuviera una sola fila, así nunca borra algo que alguien hizo.
3. **El disparador cae con `drop function … cascade`, no con `drop trigger`.** Medido en el Postgres local el 2026-12-03: el
   `drop trigger` toma en exclusiva las 21 tablas de `auth` y `storage` (el riesgo de deadlock de ADR-0195); el `drop function …
   cascade` sobre la función del disparador no toma ninguna. Sí toma `ventas` un momento, y por eso lleva `lock_timeout` de 3 s.

## Consecuencias

- La deriva diaria queda solo con lo de `CONOCIDAS` una vez que se pegue el retiro de los tickets.
- Mientras no se pegue, la deriva sigue mostrando las líneas de `tickets_abiertos`, y el aviario la sigue contando (se quita de
  `scripts/datos/aviario.mjs` al refrescar el volcado después del pegado).
- **Se rompe si** alguien vuelve a crear en producción una tabla o una función a mano: la deriva lo ve al día siguiente, pero nada lo
  impide. La regla sigue siendo que todo nace en una migración.
