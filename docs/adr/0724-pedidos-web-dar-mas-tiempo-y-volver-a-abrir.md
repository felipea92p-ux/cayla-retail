# ADR-0724 — Pedidos web: «Dar más tiempo» y «Volver a abrir» un vencido

**Fecha:** 2026-11-30. **Estado:** aceptado, sin aplicar en producción. Rama `claude/reabrir-pedidos-web-cerrados-943b0f`. Migración
`supabase/migrations/20261130142000_pedidos_web_mas_tiempo_y_reabrir.sql`.

## Contexto

Cada pedido web corre contra tres relojes fijos (ADR-0408), que salen de Configuración ▸ Tienda web:

| Etapa | Al llegar el plazo | De fábrica |
|---|---|---|
| Por confirmar | se cierra solo y queda «vencido» (`fn_cerrar_pedidos_web_vencidos`) | 24 h desde que se separó |
| Confirmado sin ningún pago | se anula solo y sus prendas vuelven a venderse (`fn_anular_pedidos_web_sin_pagar`) | 48 h desde que se confirmó |
| Pagado y listo | solo avisa «sin recoger» | 7 días |

Nadie podía mover un reloj. Si el cliente pedía un día más, el pedido se perdía igual. Y un pedido que venció porque nadie de la tienda
lo confirmó a tiempo no tenía vuelta: la base no deja salir de «vencido» (`fn_pedido_web_reglas`), y el cliente tenía que separar todo
de nuevo. Felipe (2026-11-30), en sus palabras:

> «Solo para pedidos vencidos de manera automática y una opción adicional para poder aplazar más el tiempo de espera cuando aún está
> vigente… No solamente a los que están por confirmar, sino a los que les falta pago o a los que les falta recoger.»

## Decisión

### 1. Un tiempo extra por pedido, que vale solo en su etapa

`pedidos_web.prorroga` (intervalo, de fábrica 0) y `prorroga_estado` (la etapa en que se dio). **Todo reloj del pedido es «lo de
Configuración + el extra de su etapa»** (`retail.fn_pedido_web_extra(etapa, prorroga, prorroga_estado)`), en las 12 funciones que lo
calculan: la lectura de cada pedido (`fn_pedidos_web_estado_hoy`), la lista (`fn_pedidos_web_sede`), el detalle (`fn_pedido_web`),
el cierre y la anulación programados, confirmar, no confirmar, el número del menú, la tienda online (`tienda_separadas_por_otros`,
`fn_clienta_tienda_online`) y la baja de una cuenta (`fn_cuenta_web_lo_que_frena`).

El extra de una etapa **no pasa a la siguiente**: dar un día más para confirmar no alarga el plazo para pagar. Así no se acumula
tiempo por un lado y se pierde por otro.

**Descarté** guardar una fecha de vencimiento por etapa (tres columnas): el extra es una sola cosa que se suma a cualquier base, incluida
la del pago parcial, que se cuenta desde que llegó lo que se esperaba. **Descarté** mover `creado_en`: es la fecha de la separación, se
muestra y no se reescribe.

### 2. La base devuelve los plazos ya calculados

`fn_pedidos_web_estado_hoy` y `fn_pedidos_web_sede` suman `pagar_hasta` (hasta cuándo paga sin que avise; sin ningún pago, cuándo se anula
solo), junto a `vence_en` y `recoger_hasta` que ya existían. La pantalla deja de calcular «confirmado + 48 h» por su cuenta
(`limiteDe`, `relojDelPlazo` en `lib/pedidos-web-reglas.ts`): un plazo se calcula en un solo lugar. Si la base todavía no trae
`pagar_hasta` (una base sin esta migración), la pantalla calcula como antes.

### 3. «Dar más tiempo»: `aplazar_pedido_web(pedido, horas)`

- 1 a 168 horas (el mismo rango que Configuración deja para un plazo). La pantalla ofrece 1 día, 2, 3 o una semana.
- Se cuenta **desde que vence o, si ya pasó, desde ahora**: «un día más» a uno que no paga desde ayer es un día que de verdad tiene.
- Solo sobre un reloj que corre: por confirmar **todavía vigente** (uno vencido se reabre, punto 4), confirmado con plazo para pagar (no
  uno que espera una prenda y ya dejó su adelanto: no tiene plazo) y pagado listo para recoger.
- Quien ve «Pedidos web» y atiende esa tienda (`fn_pedido_web_exigir`), firmado con el Responsable (`fn_pedido_web_actor`).
- **No hay tope acumulado.** Cada vez queda anotada con su nombre; un tope sería una regla de negocio que Felipe no pidió.

### 4. «Volver a abrir»: `reabrir_pedido_web(pedido)`

Un pedido **vencido** (se cerró solo porque nadie lo confirmó) vuelve a «por confirmar» con el plazo entero desde ahora, sus mismas
prendas y sus mismos precios. Sus prendas nunca se habían reservado, así que el stock no cambia. También se reabre uno que ya se lee
vencido pero que el cierre programado (cada 15 min) todavía no cerró.

No se reabre:

| Caso | Por qué |
|---|---|
| Anulado (a mano, o solo por no pagar) | Sus prendas ya volvieron a venderse y puede haber plata o una boleta de por medio: lo que mueve dinero o stock lo decide Felipe, no un botón (CLAUDE.md, «autonomía»). |
| Su cupón del club volvió al cliente al vencer | Con el descuento puesto, el cliente tendría el cupón dos veces. |
| Venció hace más de 7 días | Sus precios pueden no ser los de hoy (una campaña que terminó). Que separe de nuevo. |

Los 7 días son una decisión mía, no de Felipe: es una constante en `fn_pedido_web_por_que_no_reabrir` y se cambia en una línea.

### 5. Todo queda anotado: `pedido_web_prorrogas`

Una fila por cada «Dar más tiempo» o «Volver a abrir»: etapa, horas, hasta cuándo vencía, hasta cuándo vence, cuándo se había cerrado
(la reapertura borra el cierre de la fila del pedido), quién y cuándo. No se cambia ni se borra. `pedidos_web.prorroga` es su resumen.

Los candados (principio 2, «cero estados imposibles»): el extra solo cambia con su fila en la misma transacción y nunca baja dentro de
una etapa (`fn_pedido_web_prorroga_reglas`); y «vencido → por confirmar», con su cierre borrado, solo pasa si la reapertura se anotó en esa
transacción (`fn_pedido_web_reabriendo`, dentro de `fn_pedido_web_reglas`). Escribiendo directo en las tablas no se reabre ni se toca el
extra (`pnpm pruebas:pedidos-web-mas-tiempo`, caso E).

### 6. Lo que ve cada uno

- **La tienda:** «Dar más tiempo», un enlace junto al reloj de la ruta del pedido. Abre su paso en la hoja: cuándo vence hoy, cuánto
  más, cómo queda y el Responsable. Un vencido tiene «Volver a abrir» al pie, o una línea con el porqué si no se puede. Arriba de la
  hoja va la historia del tiempo extra. Después de guardar, un aviso con «Avisarle» abre WhatsApp con el mensaje de su etapa.
- **El cliente:** ve su plazo nuevo en «Mis pedidos» sin cambios en la tienda online, porque `vence_en` y `recoger_hasta` le llegan de la
  base ya con el extra. **Reabrir no le manda un aviso al celular**: el aviso «Tu pedido venció» tiene una clave por pedido y estado,
  así que si el pedido vuelve a vencer no se repite. La tienda le escribe por WhatsApp.

## Consecuencias

- El plazo de Configuración sigue siendo el mismo para todos; el extra es por pedido y queda a la vista.
- `fn_pedidos_web_estado_hoy` y `fn_pedidos_web_sede` se sueltan y se vuelven a crear (cambian lo que devuelven). La migración conserva
  sus permisos y su comentario, y parte de su definición viva: si un ancla no aparece exactamente una vez, se detiene sin tocar nada.
- Producción: se pega **antes** de publicar el ERP. Una parte, sin políticas, idempotente.
