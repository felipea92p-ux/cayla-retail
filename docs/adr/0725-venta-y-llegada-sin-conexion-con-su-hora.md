# ADR-0725 — Una venta y una llegada hechas sin conexión quedan con la hora en que se hicieron

- **Fecha:** 2026-11-30 · **Estado:** ACEPTADO por Felipe el 2026-11-30 (eligió las dos recomendaciones). Construido en la rama
  `claude/venta-sin-conexion-hora-real`; la migración `20261130161000` está **en producción desde el 2026-11-30** (pegada con el OK de Felipe, antes de fusionar). Número
  reservado con `pnpm reservar adr` (ADR-0381).
- **REEMPLAZADO EN PARTE por ADR-0780 (2026-12-29):** una venta que llega con su turno ya CERRADO queda en ese turno, con su hora real, aunque sea de otro
  día. Lo de abajo sigue valiendo cuando la caja está abierta, y para la llegada de mercadería.
- **Nació de:** el arreglo de `regularizar_prenda`, que escribía la salida con la hora de regularizar en vez de la de la venta (ADR-0179,
  act. 2026-11-30). Buscando dónde más pasaba, apareció la cola sin conexión.
- **Sigue a:** ADR-0063 y ADR-0210 (la cola sin conexión), ADR-0162 (la firma con la hora de la operación, `x-momento`), ADR-0655 (la venta
  sin conexión se mide con las ofertas de su hora), ADR-0195 F9 (un mes cerrado no cambia).

## El problema

Sin internet, Vender y Recibir guardan la operación en el navegador y la suben cuando vuelve la red. La cola manda la hora en que se hizo
(`x-momento`), pero `registrar_venta` y `recibir_lote` estampaban `now()`, la hora de **subida**, en la venta, en sus movimientos de stock y en
la llegada. Una venta de las 11:10 subida a las 13:40 decía «13:40» en Ventas, en el kárdex y en el reporte por hora. `movimientos` no se edita
(es el libro, principio 4): la hora tiene que escribirse bien al insertar.

Medido en producción (solo lectura, 2026-11-30): no había ningún dato que dijera «esta venta subió desde la cola», así que no se puede saber
cuántas pasaron. Los indicios (`oferta_cambiada`, ráfagas de ventas seguidas) no muestran ninguna, pero una venta suelta encolada no deja huella.

## La decisión

```
DECIDÍ (Felipe):  VENTA — «hora real solo el mismo día». La hora declarada vale si es de hoy (día de Lima) y no anterior a la apertura de
                  la caja que recibe la plata. Si sube otro día, o después de abrirse otra caja, queda con la apertura de la caja actual
                  (o el inicio de hoy) y marcada: `ventas.hora_declarada` guarda la que mandó la cola y `ventas.subida_en` cuándo llegó.
                  LLEGADA — «hasta 7 días» (la ventana que ya acepta la firma). Si cae en un mes que Finanzas cerró para esa sede, queda
                  con el inicio del mes en curso. `lotes.subida_en` marca las que llegaron por la cola.
DECIDÍ (técnico): La hora viaja en el encabezado `x-momento` que ya existe, no en un parámetro nuevo: cambiar la firma de `registrar_venta`
                  deja sobrecargas vivas (ADR-0161 §2). Solo cuenta si la llamada es a una función que la web encola (`request.path`).
                  Se escribe explícita en cada insert (reemplazos anclados), no con un disparador escondido.
DESCARTÉ:         Hora real siempre, también de otro día: la plata de ayer entraría a la caja de hoy (el arqueo de ayer queda corto) y una
                  boleta con número posterior tendría fecha anterior, sin confirmar con Lucode que lo acepta. Dejarlo como estaba: seguiríamos
                  sin poder medir. Rechazar la venta que sube tarde: la plata está en el cajón y la prenda se fue.
SE ROMPE SI:      Alguien cambia las líneas ancladas de `registrar_venta` o `recibir_lote` antes de pegar: la migración se detiene sin aplicar
                  nada. O se encola sin conexión una función nueva que llame a `recibir_lote` y no se suma a la lista de
                  `fn_hora_declarada`: esa llegada queda con la hora de subida (no se rompe nada, solo se pierde la hora).
```

## SUNAT (Lucode, ADR-0005/0009)

El comprobante nace al subir, como siempre, y `lib/transmitir-comprobante.ts` manda a Lucode el **día** de `comprobantes.created_at`. Con la
regla «mismo día», la venta y su comprobante quedan siempre el mismo día de Lima: la fecha de emisión ante SUNAT no cambia en ningún caso.
`comprobantes.created_at`, `club_canjes` y el uso del cupón quedan con la hora de subida: registran cuándo se emitió o se canjeó.

## Lo construido

- `supabase/migrations/20261130161000_venta_y_llegada_sin_conexion_con_su_hora.sql`: las tres columnas; `fn_hora_declarada`,
  `fn_hora_de_la_venta`, `fn_hora_de_la_llegada`; 9 reemplazos anclados en `registrar_venta` (venta, salida de stock, prenda sin registrar,
  actividad) y 6 en `recibir_lote` (lote y entradas). Cada ancla se contó en el cuerpo vivo de producción el 2026-11-30.
- `scripts/pruebas/hora_sin_conexion.mjs` (`pnpm pruebas:hora-sin-conexion`, en el CI): 12 casos.
- `DESHACER_HORA_REAL` / `REHACER_HORA_REAL` en `scripts/pruebas/registrar-venta-antes-de-precio-sede.mjs`.

## Lo que falta

- `recibir_envio` (la llegada contra factura) sigue con la hora de subida: pasa por `recibir_compras`, los cierres de línea y las notas de
  crédito, que también usan otras pantallas. Va en su propio paso.
- Mostrar la marca en Ventas («subió de la cola a las 13:40») cuando haga falta revisarla. Hoy se lee con SQL.
