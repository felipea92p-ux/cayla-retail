## 🧾 Resumen y Comparar períodos leen el libro del costo por orden de llegada (2026-12-05) — migración `20261205153000`, PEGADA el 2026-12-07; rama `claude/resumen-desempata-por-orden`

`retail.fn_resumen_variantes` (Resumen de Inventario) y `retail.fn_resumen_comparacion` (Comparar períodos) dicen si el costo de cada talla
es «oficial» o «alterado» (ADR-0113, ADR-0121). Para eso toman la última fila de `costo_historial` (tiene que coincidir con `variantes.costo`)
y revisan que cada fila empiece donde terminó la anterior. Ordenaban por `created_at`, que es la hora en que EMPEZÓ la transacción, y
desempataban por `id`, un uuid al azar: una compra con dos líneas de la misma talla (15 → 20 y 20 → 25) salía «alterado» la mitad de las veces.

- [x] **La migración.** Dos reemplazos anclados (`pg_temp.reemplazar_anclado`, ADR-0377, copia idéntica al de `20261205150000`): en cada
  función, el bloque `costo_hist` pasa a `order by h.orden desc` (la última fila) y `order by ch.orden` (la cadena). Un solo bloque por
  función, para que las dos lecturas cambien juntas. Sin tablas, políticas ni disparadores; una parte; `create or replace` conserva permisos
  y comentarios. DECIDÍ / DESCARTÉ / SE ROMPE SI, en su encabezado.
- [x] **Antes de tocar nada, producción** (solo lectura, 2026-12-05): `fn_resumen_variantes` es la de main (md5 `48840d9e…`);
  `fn_resumen_comparacion` (md5 `d5300100…`) difiere de main solo en un comentario de dos líneas en `permiso`, fuera del ancla (mismo md5
  sin comentarios ni espacios). Sin parches vivos pendientes; ningún PR abierto toca estas funciones. El ancla aparece una vez en cada una y
  el md5 de después se midió en producción con `md5(replace(prosrc, ancla, reemplazo))`: `17bd0ba9…` y `96a92aa8…`. El de Resumen coincide
  con el que deja la migración aplicada de verdad en una base con todas las migraciones.
- [x] **La prueba** `pnpm pruebas:resumen-desempate-por-orden` (en `PRUEBAS`, junto a `pruebas:costo-variante-al-desempate`): talla A, dos
  líneas en una compra con los uuid al revés del orden de llegada (el caso malo del azar, para que la función vieja falle siempre); talla B,
  dos compras que se cruzan; controles C (cadena rota de verdad) y D (costo distinto de la última fila). Leídas por el líder en las dos
  funciones. Con main: A y B «alterado» (5 rojos). Con la migración: A y B «oficial», C y D «alterado», pegar dos veces deja todo igual (7 de 7).
- [x] **Sin rojos nuevos** con la migración aplicada, en una base privada con todas las migraciones y el seed: `pruebas:fn-resumen-variantes`
  39/39, `pruebas:fn-resumen-comparacion` 25/25, `pruebas:costo-hasta-primera-compra` 15/15, `pruebas:costo-variante-al-desempate` 12/12,
  `pruebas:roles` 70/70, `pruebas:perdidas` 118/118 y `pruebas:frescura-lectura` 260/260 (lee el predicado de `entradas` del cuerpo vivo de
  Comparar). Y los candados: `migraciones:versiones`, `sin-drop-trigger`, `costo-solo-por-sus-puertas`, `pg-temp`, `partes-sin-deadlock`
  (1 parte) y la paridad de `PRUEBAS`.
- [x] **Cuánto mueve en producción** (solo lectura): ninguna talla cambia de estado. De las 1,045 tallas con libro, 49 «alterado», 989
  «oficial» y 7 «sin_costo», con la lectura vieja y con la nueva: hoy no hay dos filas de una misma talla con la misma hora ni una fila que
  llegó después con una hora anterior. Cambia lo que venga. Re-medido el 2026-12-07, antes de abrir el PR: los mismos md5 de antes y de
  después, el ancla una vez en cada función, 1,114 tallas con libro (49 «alterado», 1,058 «oficial», 7 «sin_costo»), ninguna cambia, 0
  empates y 0 cruces.
- [x] **La rama se rehízo el 2026-12-07.** Se perdió con su worktree el 2026-12-05, sin subirse. Se reconstruyó desde el registro de la
  sesión: la migración, la prueba y su alta en `package.json` y `PRUEBAS` son byte a byte las que se probaron sobre `f1b183627`. Desde
  esa base, main solo cambió archivos de la web y documentos (ninguna migración ni script), así que lo probado vale. El CI la vuelve a correr.
- [x] **`fn_costo_de_la_prenda` se queda como está (decidido con datos, como pedía el encargo).**
  DECIDÍ: no tocarla en este PR, ni a su familia (`fn_costo_de_las_tallas`, `fn_costo_compra_corregible`, `fn_costo_correccion_calculo`,
  `previsualizar_correccion_de_costo`). Agrupa por hora a propósito: una hora es una compra (todas las tallas de la prenda que entraron
  juntas). Dentro de la compra ordena por `stock_previo`, que crece línea a línea porque cada escritor (`cerrar_produccion`,
  `fn_recepcion_entrar`, `recibir_compras`, `recibir_envio`, `recibir_lote`) calcula el costo y después aplica el stock de esa línea. Así, dos
  líneas de la misma talla en una compra ya salen en su orden.
  DESCARTÉ: ordenar las compras por `min(orden)` de cada grupo. Solo acierta si una compra escribió todas sus filas antes que la otra. Si se
  intercalan (X escribe la talla M, espera el candado de S que tiene Y, Y escribe S, X escribe S), el `min(orden)` de X viene de M y S queda
  igual de mal ordenada. Además sería una tercera manera de ordenar el libro dentro de la misma familia. Si algún día hace falta, va `orden`
  por talla en las cinco funciones a la vez.
  SE ROMPE SI: dos compras de la misma prenda se cruzan en una talla. `fn_costo_de_la_prenda` («inicio» y «costo antes») y
  `fn_costo_de_las_tallas` («la última compra») las leerían al revés; `fn_costo_compra_corregible` se niega, que es lo seguro. Hoy
  (producción, 2026-12-05): 244 compras (prenda × hora) en 153 prendas, ninguna con dos filas de la misma talla, ninguna reordenada ni
  intercalada entre hora y `orden`. Las dos compras más cercanas de una misma prenda están a 1 min 17 s, y `costo_correcciones` tiene 0
  filas. Lo que mueve dinero (el Balance, el diario, el reparto de la carga inicial) ya lee por `orden`.
- [x] **PEGADA en producción el 2026-12-07.** La pegó Claude desde la sesión que encargó esta rama, por el conector de Supabase, con la
  orden de Felipe («Sí, pégala»), en una parte.
  - Antes: un ensayo en un solo lote que terminó en excepción y no dejó nada; producción siguió con las huellas de antes (`48840d9e…` y
    `d5300100…`).
  - Después: md5 `17bd0ba9a2e32cd28eafafdf99d0ff8b` (variantes) y `96a92aa86834c64ff4b8799e2f36415d` (comparacion), y la VERIFICACIÓN da
    `t, t`. Las dos siguen security definer, con la misma dueña, los mismos permisos (la app solo entra por `authenticated`) y su
    comentario. Esta rama lo volvió a comprobar el mismo día, solo lectura.
  - El libro tenía 1,502 filas en 1,120 tallas: ninguna fila cambió de lugar con el orden nuevo y ninguna talla cambió de estado.
  - La casilla «SQL pegado en producción» está marcada en #2108.
  - La web no cambia, y el diccionario (`docs/datos/generado/`) no se mueve porque no cambian tablas ni firmas.
- [ ] **Decisión de Felipe: ¿qué hacemos con «alterado»?** Ninguna pantalla lo muestra: la tarjeta «Capital a costo» (ADR-0121), que se
  escondía si alguna talla con stock tenía el costo alterado, se borró con el rediseño de Análisis (commit 229f38710, ADR-0138, 2026-09-19).
  Desde entonces `estado_costo` se calcula y viaja a la web (`apps/web/lib/resumen-mapeo.ts:135`), pero ningún componente lo lee. Hoy hay
  49 tallas «alterado»: 1 con un costo que no es el de su última fila y 48 con la cadena rota. Los 48 eslabones rotos son todos entre dos
  compras (41 en noviembre, 7 en diciembre). En todos, el costo de antes de la segunda compra es distinto (casi siempre menor) del que dejó
  la primera: se movió por fuera del libro. Las 7 de diciembre podrían ser tandas deshechas sin su fila (ADR-0735, arreglado en #2098 para lo
  que venga); no lo comprobé fila por fila. En 44 la talla tenía stock 0 antes de la segunda compra: su costo es el precio pagado y está bien,
  aunque la alarma suene.
  En 4 el costo se promedió con esa cifra de fuera del libro: esas sí pueden estar mal.
  Opciones: (A) dejarlo como está. Ganas: nada que hacer. Pagas: una alarma calculada que nadie oye. (B) Afinar la regla (un eslabón roto
  con stock 0 no cuenta) y mostrar el resultado donde se decide con el costo. Ganas: las 4 de verdad llegan a alguien. Pagas: un cambio de
  pantalla con su diseño. (C) Borrar el cálculo de las dos funciones y de la web. Ganas: menos código. Pagas: cambiar el tipo de retorno de
  dos funciones que usa la web, y perder la señal. Recomiendo (B), empezando por revisar a mano las 4 tallas con stock.
- [ ] **Si algún día dos compras de la misma talla se cruzan** (hoy las más cercanas de una prenda están a 1 min 17 s): la familia del costo
  de la prenda por `orden` de cada talla, las cinco funciones en un mismo cambio, con su prueba de cruce intercalado.
