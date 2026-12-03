# El Taller hoy: el flujo que existe y lo que pasa de verdad

**2026-12-02. Pidió Felipe:** «dime el flujo actual que se tiene» del módulo Taller, antes de mirar cómo lo hacen los grandes.
**Fuentes:** el código de `main` (`c35bb94d6`), las decisiones ya tomadas (ADR-0400, 0547, 0551, 0566, 0587, 0614, 0702, 0708) y
consultas de **solo lectura** a producción (`cayla-dynamic`, schema `retail`) hechas hoy. Las cifras envejecen: se vuelven a medir antes de actuar.

## 1. El flujo, tal como lo dibuja el sistema

| # | Paso | Dónde se hace | Qué escribe en la base |
|---|---|---|---|
| 1 | **Decidir qué fabricar.** El Resumen dice «Qué fabricar primero» por modelo: lo que se agota en 7 días y no alcanza para 30, descontando tiendas, camino, órdenes abiertas y lo que ya está en el Taller | `/produccion` (`lib/produccion-decisiones.ts`, `repartirFalta`) | nada (lectura) |
| 2 | **Abrir la orden.** Modelo primero (existente o nuevo), tabla talla × color, tipo «Para vender» o muestra, tela y avíos declarados, la ruta de pasos y quién hace cada uno (Taller o servicio con su tarifa). Opcionales: motivo (reposición o novedad), tienda destino, urgente | Nueva orden (`NuevaOrdenProduccionForm.tsx`) | `producciones`, `produccion_lineas`, `produccion_fases`, `produccion_insumos` |
| 3 | **Comprar tela y avíos.** «Llegó una compra» factura y recibe en un paso; la tela va en metros con sus colores, por lote | `/produccion/insumos` | `insumo_lotes`, `movimientos_insumo`, `comprobantes_produccion` |
| 4 | **Avanzar por pasos.** Ruta fija de 5: Ploteo, Corte, Habilitado, Costura, Planchado (más opcionales: ojales y botones, bordado, estampado, lavandería). «Terminé N» en lo interno; «Salida» y «Vuelta» en lo que va a un servicio. Al cortar, la tela se descuenta todo o nada. Solo pasa al siguiente paso lo que salió bueno del anterior; el corte tiene tope de plan + 3 por talla y color | página de la orden (`/produccion/ordenes/<id>`) | `produccion_avances`, envíos y vueltas, `movimientos_insumo` (consumo) |
| 5 | **Pagar a los servicios.** Lo que se le debe sale de la orden (tarifa × prendas que volvieron); «Ir a pagar» lo paga aparte, de BCP Operativa | `/produccion/por-pagar` | pagos y su comprobante |
| 6 | **Pasar al stock.** Se cierra la orden con las buenas por variante; los avíos bajan solos; el costo real entra al costo promedio de la prenda | página de la orden (`cerrar_produccion`) | `movimientos` tipo `entrada`, motivo `produccion`, **en la ubicación Taller**; `variantes.costo` |
| 7 | **La prenda queda en el almacén del Taller.** Su etapa se deriva: `terminada` = stock solo en el Taller y nunca estuvo en una tienda. Se ve en Existencias y Análisis; **no** en Vender, Catálogo ni tienda web | `fn_producto_etapa` (`20261106004000_tres_etapas_de_una_prenda.sql`) | nada (lectura) |
| 8 | **Llevar a tienda.** Un traslado normal del Taller a una sede. El Resumen ofrece «Llevar a tienda» **solo si el modelo ya tiene ritmo de venta** | Inventario ▸ Traslados; botón en la hoja del modelo (`HojaModelo.tsx`) | `transferencias`, `movimientos` |
| 9 | **Llega a la tienda.** La etapa pasa a `en_tienda` y no tiene vuelta: ya se vende en todas partes | — | — |

Además existe la **orden «de antes»** (ADR-0551): registra algo ya fabricado con sus fechas reales; si las prendas ya estaban en tienda,
se cierra con `ingreso_al_stock = 'ya_estaba'` y no mete stock (solo guarda el costo).

## 2. Lo que pasa de verdad (producción, 2026-12-02)

**Las órdenes**

| Orden | Prendas | Abierta | Dónde está | Días sin moverse |
|---|---|---|---|---|
| OP-1 | 57 | 27-oct | terminada, «ya estaba» en tienda | — |
| OP-2, OP-3, OP-4 | 16, 54 y 69 | 27-oct | terminadas el 4–5 nov, **139 prendas en el Taller** | 27 |
| OP-5 | 68 | 30-oct | cortada por el servicio el 30-oct; habilitado, costura y planchado en 0 | 33 |
| OP-6 | 156 | 4-nov | **los cinco pasos hechos al 17-nov, sin «Pasar al stock»** | 15 |
| OP-7 | 156 | 4-nov | ningún avance registrado | 28 |

- **No se abre una orden nueva desde el 4-nov.** Todo lo registrado cayó en tres rachas (27–30 oct, 4–5 nov, 17 nov) y después se detuvo.
- **Ninguna orden tiene fecha de entrega, tienda destino ni motivo** (reposición o novedad), aunque las tres casillas existen desde el 5-nov.
- **«Ploteo» nunca se marca** en las órdenes abiertas, aunque el corte sí: es un paso que se salta.
- **OP-7 tiene un paso «ojal_y_boton» agregado a mano**, gemelo del «ojales_botones» del catálogo de pasos: dos nombres para lo mismo.

**El almacén del Taller**

- **139 prendas, 3 modelos, todos nuevos:** 0 prendas en tiendas y 0 ventas. Entraron el 5-nov y **no ha salido ninguna en 27 días.**
- **El motor no las ve.** Sin ventas, el modelo cae en «Sin ventas todavía» y `repartirFalta` devuelve 0 para trasladar y 0 para producir
  (`lib/produccion-decision-reglas.ts:129-134`). El botón «Llevar a tienda» solo aparece con una cantidad sugerida, y sin ritmo no la hay.
- **Y en la tienda tampoco se ven:** la etapa `terminada` las esconde de Vender y del Catálogo hasta que lleguen. Nadie las pide porque nadie las ve.
- **Si sale la OP-6 al stock, el Taller pasa a tener 295 prendas** (139 + 156) en la misma situación.
- Un traslado del Taller a AQP figura **en tránsito desde el 17-sep** (76 días): o llegó y nadie lo cerró, o se perdió.
- El Taller vende 0: no hay ventas en esa ubicación. La venta «a otra tienda» (mayorista) no existe en el sistema; ADR-0547 (el Taller medido
  como mayorista con precio de referencia) está **propuesto, sin construir**.

## 3. Lo que esto dice

1. **El hueco más caro no es de producción, es de distribución.** El sistema sabe fabricar y sabe reponer lo que ya se vende; no tiene
   **la primera distribución de un modelo nuevo** («¿a qué tienda va lo que acaba de salir?»). Esa es la pregunta que Felipe hizo, y hoy
   no la responde nadie: ni una pantalla ni una regla.
2. **El registro se cae a mitad de camino, aunque el sistema avisa.** La lista de Órdenes ya marca «N días sin moverse» (desde 4 días,
   `DIAS_SIN_MOVERSE`, ADR-0400) y pone la OP-6 en el tramo «Listas para el stock». Nadie actuó: el nombre «Pasar al stock» se leía como «mandar a
   una sede», y lo terminado se quiere guardar en el Taller hasta decidir la sede (Felipe, 2026-12-02; corrección de este mismo día).
3. **Ninguna orden dice para cuándo ni para dónde.** Sin fecha no hay «atrasada»; sin destino, lo terminado se queda en el Taller por defecto.
4. **Hay más pasos de los que el Taller registra.** El Ploteo no se marca nunca: cada paso que nadie marca es un paso que solo estorba.

La parte de afuera (cómo lo resuelven los programas líderes y las marcas con taller propio) está en `reports/` y `research_notes/` de esta carpeta.
