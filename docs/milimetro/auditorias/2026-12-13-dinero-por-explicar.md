# Auditoría al milímetro — Cuentas y dinero: la diferencia «por explicar» (`/finanzas/dinero`, `/finanzas/dinero/conciliacion`)

Medido: 1440×900 en claro (estados, espacio, letra, color y textos sobre la cabecera del cuadre) · 375×812 con dedo (espacio y letra) · color en oscuro · `tema:auditar` de las dos pantallas · `guias:recorrer` de sus tres guías.
Resumen: **0 graves · 0 medias · 0 leves abiertas del cambio** · 2 medias corregidas en el camino · 2 heredados, abajo.

## Graves
Ninguno.

## Medias (las dos, corregidas en la rama)
1. Después de dejar la diferencia del día «por explicar», el cuadre seguía diciendo «No cuadra» — `fn_por_explicar_del_dia` y un segundo chip con lo pendiente.
2. «Resolver» un sobrante proponía «Ej. era una comisión del banco» — el ejemplo sigue si faltaba o sobraba (`ejemploDeResolucion`).

## Leves
Ninguna abierta. A 375 px nada desborda, los dos botones del cuadre miden 44 px de alto y ningún texto baja de 13 px. `tema:auditar`: 0 hallazgos solo en oscuro.

## Heredado (de antes de la rama; este PR no lo cambia)
- La guía `finanzas.dinero` busca `telar.respuesta`, que la vista «Dónde está» ya no dibuja (`CabeceraDinero.tsx`, `!panorama`): `guias:recorrer` la marca.
- React avisa de una lista sin `key` en `ConciliacionPanel`, por lo que recibe desde la página del cuadre.

## Sin medir
- El movimiento (no se tocó ninguna transición) y los gráficos (no hay ninguno nuevo).
- El sobrante dejado desde el cuadre, en el navegador (la base sí lo prueba).
