## 🔎 Quién escribe `variantes.costo`: de 8 caminos, 1 rompe el rastro, `corregir_salida` (2026-12-04) — auditoría de solo lectura, sin migración; rama `claude/quizzical-hermann-44d73a`

Responde los dos pendientes que dejó [felipea92p-ux/cayla-retail#2095](https://github.com/felipea92p-ux/cayla-retail/pull/2095) sobre ADR-0067: «quién más escribe `variantes.costo`» y «ADR-0067 quedó desactualizado en dos puntos». No se ejecutó SQL, no se tocó producción, ni código, ni `docs/datos/generado/`; lo que depende de la base de producción va como consulta al pie, sin correr. D-45 está cerrada y no se discute aquí; tampoco la pregunta del contador sobre qué entra al costo (la 3 de ADR-0547).

**La promesa y cómo se midió.** El comentario de `costo_historial` la dice en una frase: «`variantes.costo` es la caché del último `costo_resultante`, igual que `stock` es caché de `movimientos`». Un camino la cumple si deja su huella donde la leen los cálculos de costo: en `costo_historial` (la lee `fn_costo_variante_al`, que usa el Balance) o en `costo_correcciones` (la lee `fn_costo_historial_efectivo`, que usan `fn_costo_de_la_prenda` y «corregir la última compra»). Un aviso en `historial_producto_cambios` lo lee una persona, ningún cálculo: no cuenta como rastro. Se siguió cada sentencia de `supabase/migrations/` que escribe `variantes.costo` (63, con las ya reemplazadas por una versión posterior y los nacimientos con costo) hasta su versión vigente: la última migración que recrea la función más los parches que vinieron después. Ninguna pantalla ni script de `apps/web` lo escribe.

| Camino | Dónde (migración:línea) | ¿Cambia el costo? | ¿Deja rastro que un cálculo lee? | ¿Es problema? |
|---|---|---|---|---|
| 1. Las cinco entradas de mercadería: `recibir_lote`, `recibir_compras`, `recibir_envio`, `fn_recepcion_entrar`, `cerrar_produccion`, todas por `fn_recalcular_costo_variante` | `20260916090000_costo_promedio_ponderado.sql:153` (la función); llamadas en `20260930122000:133`, `20260918205000:133,147`, `20260930124000:254`, `20261013170000:314`, `20261014160000:248` | Sí, promedio ponderado | Sí: una fila en `costo_historial` por movimiento (`movimiento_id` único) | No |
| 2. Deshacer un cierre de producción (`revertir_produccion` → `fn_revertir_costo_del_cierre`) | `20261105213000_revertir_cierre_restaura_el_costo.sql:114` | Sí, vuelve al `costo_anterior` del cierre | Sí: fila `origen = 'reversion'` con `revierte_movimiento_id`; se niega si el costo ya cambió | No |
| 3. Corregir el costo de la última compra (`corregir_costo_de_compra`, ADR-0515) | `20261026160000_corregir_costo_de_compra.sql:334` | Sí | Sí, en su capa aparte `costo_correcciones`; `costo_historial` queda intacto a propósito. La lee `fn_costo_historial_efectivo`, no `fn_costo_variante_al` | Latente: hoy hay 0 filas en `costo_correcciones`; la primera corrección hará que el Balance valore con el costo sin corregir |
| 4. **Deshacer una salida anticipada (`corregir_salida`)** | `20261104005000_salida_anticipada_de_un_modelo.sql:414` | Sí, devuelve el `costo_antes` de la tanda | **No**: ni `costo_historial` ni `costo_correcciones`. Solo el aviso genérico de `historial_producto_cambios` y los dos números guardados en `despacho_salidas.lineas` | **Sí**, ver abajo |
| 5. Ficha del producto (`catalogo_actualizar_producto`, ADR-0668 A3) | `20260923193700_costo_solo_con_permiso_de_dinero.sql:570-572` | Solo en tallas sin costo oficial: el candado `variantes_costo_hasta_la_primera_compra` (`20260927190000:90-110`) lo rechaza si la talla ya tiene fila en el libro | Sin libro, por diseño; aviso `costo_declarado` en `historial_producto_cambios` | No (decisión del 2026-09-26: el costo es declarado y se edita a mano hasta la primera compra) |
| 6. Fusionar productos (`fusionar_productos`) | `20261112210000_fusionar_productos.sql:323` | Solo tallas sin costo oficial (lo pregunta con `fn_variantes_con_costo_oficial`) | Igual que 5 | No |
| 7. Escritura directa por la API de un líder (política `variantes_write_lider`) | `0004_rls.sql:40` (hoy con `fn_puede_editar_catalogo`, `20260922200000:367`) | Solo tallas sin costo oficial (el mismo candado) | Igual que 5 | No |
| 8. Script de una sola vez del 2026-11-09 | `pegar-en-produccion-costo-declarado-ultima-compra-2026-11-09.sql:104` | Solo tallas declaradas sin stock ni compras | Igual que 5, y copia en `respaldo_purgas` | No: no es un camino vivo |

Anexo. Una talla **nace** con costo declarado (INSERT, no es un cambio) en `catalogo_crear_producto` y `crear_producto_con_*`, `censo_alta_al_vuelo`, `abrir_produccion_con_modelo_nuevo` (con 0), `produccion_agregar_variantes_al_modelo` (copia el de la talla hermana) y al recibir una talla nueva (esta enseguida llama a `fn_recalcular_costo_variante`). El libro empieza en la primera compra: por diseño, no es un hueco. `benja-migracion.sql` y `datos-prueba-catalogo-produccion.sql` viven en `supabase/migrations/` pero no son migraciones; no cuentan.

### El camino que rompe el rastro: `corregir_salida`

La salida anticipada (`llevar_al_stock_ahora`) mete una tanda al stock antes de que llegue el envío; entra por `fn_recepcion_entrar`, así que su compra sí queda en el libro. Deshacerla (`corregir_salida`) saca las unidades con una salida y devuelve el costo con un `update` propio: `set costo = costo_antes` si el costo sigue siendo el que dejó la tanda. Ese `update` no escribe en el libro. Es una forma propia de devolver el costo, distinta de la que ya existe para deshacer un cierre de producción (ADR-0614, un día después): cuando esa llegó, esta no se actualizó. Solo corre mientras la tanda sigue en el almacén y el envío está abierto, y se niega si la tanda tiene factura o prendas dañadas.

Ejemplo con números inventados. Una talla tiene 10 unidades a S/ 20. Entra una tanda de 10 a S/ 30: el costo pasa a S/ 25 y el libro anota 25. Se deshace la tanda: el stock vuelve a 10 y `variantes.costo` vuelve a S/ 20, pero el último `costo_resultante` del libro sigue en S/ 25.

Lo que eso rompe, por lectura del código:

- `fn_costo_variante_al(talla, fecha)` responde S/ 25 para cualquier fecha posterior a la entrada, aunque el costo real es S/ 20. Es la función con la que el Balance valora lo que sale.
- `fn_costo_compra_corregible` devuelve `costo_desalineado` (el costo de la talla ya no es el último del libro) y «corregir la última compra» de ese producto queda bloqueado, con el aviso de pedir ayuda a quien administra el sistema.
- La próxima compra de esa talla anota `costo_anterior = 20` donde la fila previa dice `costo_resultante = 25`: la cadena queda rota y `fn_resumen_variantes` la marca `alterado`, un detector que ninguna pantalla muestra (`apps/web/lib/resumen-mapeo.ts` solo lo traduce).
- Si la tanda era la primera entrada de esa talla, la talla queda «con costo oficial» (el candado impide editarla a mano) con su costo declarado de antes y un libro que dice otra cosa.
- Efecto probable en el Balance (inferido de `fn_bal_causas_mercaderia`, no medido): el ejemplo deja unos S/ 50 en «Sin explicar todavía» de la cuenta 201 Mercaderías.

Cuántas veces pasó en producción no se sabe: el diccionario del 2026-12-04 cuenta unas 201 salidas anticipadas, y cuántas se deshicieron lo miden las consultas del final.

```
DECIDÍ (propuesta, sin construir): que deshacer una salida anticipada devuelva el costo por la
  misma puerta que ya usa deshacer un cierre de producción (`fn_revertir_costo_del_cierre`,
  ADR-0614), generalizada para recibir la fila del libro de cualquier entrada: deja una fila
  `origen = 'reversion'` en `costo_historial` con el movimiento que deshace, restaura `costo_antes`
  y, si el costo ya no es el que dejó la tanda, se niega con el aviso que ya existe para el cierre.
  Reemplaza el `update` propio de `corregir_salida`; el resto de la función no cambia.
DESCARTÉ:
  - Dejarlo como está: el Balance y «corregir la última compra» leen un costo que ya no es el
    real, y el único detector (`alterado`) no lo ve nadie.
  - No devolver el costo al deshacer: libro y `variantes.costo` quedarían de acuerdo, pero lo que
    queda en el estante se valoraría con el costo de una tanda que ya salió.
  - Recalcular al revés con cantidad negativa en `fn_recalcular_costo_variante`: resolvería
    también la compra que entra en medio, pero abre una dirección nueva en la función del núcleo
    del costo; el precedente de ADR-0614 ya está construido y deja una sola regla para las dos
    reversiones.
SE ROMPE SI:
  - Entre la tanda y su corrección entra otra compra de la misma talla: hoy el costo no se
    restaura y nadie lo ve; con la propuesta la corrección se niega. Eso cambia lo que ve el
    encargado de sede y lo decide Felipe.
  - Dos sedes deshacen la misma talla en el mismo segundo y la reversión no toma el bloqueo de
    fila que sí toma `fn_recalcular_costo_variante` (`for no key update`).
  - Hay tandas ya deshechas en producción (consulta 1): sin su fila, el pasado sigue mal. Hay que
    rellenarlas con la fecha de `corregida_en`, no la de hoy.
  - El Balance valora la salida `correccion_recepcion` con `fn_costo_variante_al`: hay que repetir
    ahí lo que ADR-0614 hizo para el cierre y comprobar con el ejemplo de arriba que el residuo de
    la cuenta 201 da 0 y que `fn_costo_variante_al` responde 25 antes de deshacer y 20 después.
```

### Para medir el daño en producción (solo lectura, no se corrieron)

```sql
-- 1. Tandas de salida anticipada ya deshechas y el costo que se restauró.
select s.id, s.corregida_en,
       l ->> 'variante_id'   as variante_id,
       l ->> 'costo_antes'   as costo_antes,
       l ->> 'costo_despues' as costo_despues
from retail.despacho_salidas s
cross join lateral jsonb_array_elements(s.lineas) as l
where s.corregida_en is not null
order by s.corregida_en;

-- 2. Tallas cuyo costo de hoy no es el último del libro (la caché que ADR-0067 promete).
select v.id, v.codigo, v.costo as costo_hoy, u.costo_resultante as ultimo_del_libro,
       u.origen, u.created_at as desde
from retail.variantes v
cross join lateral (
  select h.costo_resultante, h.origen, h.created_at
  from retail.costo_historial h
  where h.variante_id = v.id
  order by h.orden desc
  limit 1
) u
where v.costo is distinct from u.costo_resultante
order by u.created_at desc;
```

Si la consulta 2 devuelve tallas que están en la 1, es este caso. Si devuelve otras, hay un quinto camino que esta lectura no vio.

### Lo que no se verificó

- Producción no se consultó: ninguna cifra de daño es medida. El efecto en el Balance sale de leer `fn_bal_causas_mercaderia` y `fn_costo_variante_al`, no de correrlos.
- `fn_fusion_pasar_unidades` (fusionar productos) mueve las unidades de una talla «junta» a la que queda sin mezclar los dos costos. No escribe `variantes.costo`, así que no es un camino de esta tabla, y no se analizó si es un defecto: queda como pregunta.
- `anular_compra` y `reabrir_envio` no escriben costo (el barrido no los encontró). Si deberían devolverlo es otra pregunta, la que ADR-0614 contestó solo para los cierres.
- Para las tallas sin libro (caminos 5 a 8), `fn_costo_variante_al` cae al costo de hoy: cambiar a mano un costo declarado revalora hacia atrás lo que esa talla vendió antes de su primera compra. Es el diseño del 2026-09-26, se anota para que nadie lo descubra por sorpresa.

### Pendientes

- [ ] **Decide Felipe, `corregir_salida`:** aprobar la propuesta de arriba (o elegir otra) antes de escribir la migración. Sin respuesta no se construye nada. Conviene correr antes las consultas 1 y 2 para saber si ya hay tandas deshechas con el libro desalineado.
- [ ] **Nota al pie de ADR-0067**, cuando Felipe decida lo anterior, porque la lista de caminos tiene que decir cómo quedó `corregir_salida`. Los puntos 1 y 2 son ciertos hoy y no dependen de esa decisión. Texto listo:

  > **Actualización 2026-12-04.** (1) Las funciones que calculan el costo por esta vía son cinco, no tres: `recibir_lote`, `recibir_compras`, `recibir_envio`, `fn_recepcion_entrar` y `cerrar_produccion`. (2) `fn_costo_historial` se retiró el 2026-10-28 (`20261028003000_retirar_funciones_sin_llamador.sql`); hoy se lee con `fn_costo_historial_efectivo` (el libro con las correcciones de ADR-0515 aplicadas) y `fn_costo_variante_al` (el costo a una fecha). (3) El invariante, como lo dice el comentario de la tabla: `variantes.costo` es la caché del último `costo_resultante` del libro. Fuera de `fn_recalcular_costo_variante` lo cambian solo caminos con su propio rastro: deshacer un cierre (`fn_revertir_costo_del_cierre`, ADR-0614), corregir la última compra (`costo_correcciones`, ADR-0515) y, solo para tallas sin compras, el costo declarado a mano (ADR-0668 A3). (4) _Línea de `corregir_salida` según lo que decida Felipe._

- [ ] **Un candado en el CI (lo que nadie pidió):** ADR-0067 era una frase, y por eso apareció un camino nuevo sin que nada avisara. Una prueba que lea `supabase/migrations/*.sql` y falle si un `update … variantes … set costo` aparece fuera de una lista corta de funciones permitidas (las del cuadro de arriba) vuelve vigilada esa frase, como `scripts/migraciones/sin-drop-trigger.mjs` lo hace con `drop trigger`. No se construyó: esta tarea no cambia código.
- [ ] **`fn_costo_variante_al`**, dos retoques que van junto con la decisión de arriba, no antes: que lea también `costo_correcciones` (camino 3) y que desempate por `orden`, no por `created_at` (ADR-0614 lo agregó para esto): con dos recálculos de la misma talla en una misma transacción puede devolver el primero.
