# ADR-0732 — El Taller sin huecos: avíos al habilitar, cobro de lo que pierde la maquila, segundas con arreglo y destino, y costo con el Taller al lado

- Estado: construido en la rama `claude/taller-huecos-del-recorrido` (2026-12-03). Decisiones de Felipe, 2026-12-03. Las tres migraciones esperan su OK
  para producción.
- Relacionados: ADR-0400 (la orden, sus fases y su tela; d.2 y d.4), ADR-0570 (fallas y arreglo dentro del Taller), ADR-0614 (lo que se le debe a un
  servicio sin papel), ADR-0298 (costo fuera de lo normal), ADR-0547 (preguntas abiertas al contador), ADR-0730 (almacén del Taller, PR #2090).
- Investigación: `docs/investigacion/2026-12-03-taller-costo-y-complejidad/informe.md` (Odoo, Katana, MRPeasy, Business Central, AIMS360 y la práctica peruana).
- Migraciones: `20261203212000_avios_salen_al_habilitar.sql`, `20261203213000_faltantes_cobrables_en_la_vuelta.sql`,
  `20261203214000_destino_de_las_segundas.sql`.

## El problema primero

El 2026-12-03 se recorrió el Taller de punta a punta en el ERP local, con una orden inventada: abrir, cortar, habilitar, mandar a la maquila, recibir la
vuelta, cerrar y llevar a tiendas. Hacer la prenda funciona. Lo que no cuadraba estaba en la plata y en lo que el sistema deja de ver:

- **Los avíos salen del estante recién al cerrar.** Mientras la orden está abierta, el estante dice que hay botones que ya van cosidos en las prendas.
  Si un kit se pierde, nadie lo ve.
- **Lo que la maquila pierde lo paga CAYLA sin decidirlo.** A la maquila se le paga solo lo bueno, pero la tela y los avíos de las prendas que no
  volvieron se pierden sin que nadie diga si se le cobran.
- **La segunda desaparece del sistema al anotarla.** No entra al stock (d.4, bien), pero la prenda sigue en el Taller y nadie sabe si se remató, se
  regaló o se perdió. Una falla de costura que tenía arreglo se anota como segunda.
- **La ficha de «Nueva orden» dice una ganancia inflada en 18 %:** resta el costo del precio con IGV.
- **El costo de la prenda no dice cuánto cuesta el Taller.** La planilla y los gastos del Taller van al resultado del mes (P-31) y Eficiencia los lee
  por período, pero al abrir una orden no se ve cuánto suman por prenda.

Lo que se marcó como hueco y no lo era (corregido en la hoja de ruta): que la prenda no lleve la mano de obra (P-31, decisión de Felipe de que la
planilla vaya al resultado), que la segunda no entre al stock (ADR-0400 d.4) y que pasar al stock no pida un líder (ADR-0730 d.2).

## DECIDÍ

**1. El costo con el Taller va al lado; el costo de la prenda no cambia** (Felipe eligió esto después de ver que meter la planilla en la prenda la
contaba dos veces, una en el costo de lo vendido y otra en la cuenta 62 de Finanzas).

- Costo de la prenda: tela + avíos + servicios ÷ buenas, como hoy. Finanzas no cambia.
- Al lado: «costo con el Taller» = ese costo + la tasa del Taller por prenda. La tasa es (planilla + gastos del Taller) ÷ prendas buenas, promediada por
  buenas en los últimos 3 períodos completos, con la misma cuenta que ya hace Eficiencia (`lib/eficiencia-reglas.ts`). Sin planilla, no hay tasa:
  se dice que falta, nunca un 0.
- Solo lo ve quien ve Eficiencia: dividir la planilla entre las prendas deja ver cuánto se paga.
- Lo contable (si la NIC 2 pide la mano de obra dentro del inventario) espera al contador (ADR-0547).

**2. La tela y los avíos de lo que pierde la maquila: decide, en cada vuelta, quien la anota** (Felipe: «quien tiene el módulo decide», no solo el
líder). En Lima no hay norma: lo fija el trato con cada taller.

- Una vuelta con faltantes no se guarda sin la decisión: «¿Le cobras a <maquila> la tela y los avíos de las N prendas que faltan?» Sí o No.
- El monto no se escribe a mano: lo calcula la base al guardar (valor del material por prenda × prendas) y queda congelado. Se anota también el No, con
  quién lo decidió.
- Un cobro baja lo que se le debe a la maquila en esa fase (el devengado) y, con él, el costo de servicios de la orden y lo que espera papel
  (ADR-0614). Una vuelta anulada suelta su cobro.

**3. Los avíos salen del estante al anotar «Terminé» de Habilitado** (Felipe eligió Habilitado: es armar el kit que acompaña al corte).

- La meta es el consumo por prenda × las prendas habilitadas hasta ahora (por color, si el avío es de un color); sale solo lo que falta para llegar.
- Si el estante no alcanza, sale lo que hay y se avisa, sin frenar el Taller (igual que el cierre de hoy).
- «Deshacer» devuelve los avíos al lote del que salieron. El cierre sigue completando hasta buenas × consumo: una orden sin Habilitado del Taller, o
  con Habilitado hecho por un servicio, se comporta como hoy.

**4. Una falla de costura de la maquila vuelve a arreglo sin pagarse otra vez; si no tiene arreglo, se decide el cobro como un faltante** (Felipe).

- La vuelta ya admite volver por partes. La prenda que va a arreglo no se anota en esa vuelta: sigue «afuera», con la maquila. Cuando vuelve buena, se le
  paga una sola vez, como a cualquier buena.
- La segunda que se anota en la vuelta es la que ya no tiene arreglo. Para ella hay la misma pregunta del punto 2, aparte de la de los faltantes,
  porque una segunda por falla de tela no es culpa de la maquila.

**5. La segunda sin arreglo lleva su destino anotado y sigue fuera del stock** (Felipe). Remate, por kilo, donación o destrucción. Así ninguna prenda
queda en el Taller sin que el sistema sepa dónde está. Venderla con boleta (entrar al stock aparte a costo cero) es otra obra: toca catálogo, stock y
Vender.

**6. La ganancia por prenda de la ficha se mide sin IGV**, con la misma base que el semáforo y que «Cuenta del precio».

## DESCARTÉ

- **Meter la planilla en el costo de la prenda** (la primera elección, «tasa del último mes»): la contaba dos veces en Finanzas.
- **Avíos al cerrar** (lo de hoy): el estante miente mientras la orden está abierta. **En la fase que los usa:** cada fase tendría que registrar su
  consumo; más pasos sin ganar nada que Habilitado no dé.
- **Escribir el monto del cobro a mano:** abre la puerta a montos que no salen del material y obliga a validarlos; la persona decide sí o no y la base
  hace la cuenta.
- **Cobrar solo, sin preguntar:** depende del trato con cada maquila.
- **Que la segunda entre al stock ahora:** toca el núcleo (catálogo, stock, Vender). Si Felipe lo pide, va en su propio ADR.
- **Muestreo estadístico y lotes de calidad:** sirven a quien despacha miles de prendas a un comprador. Aquí la persona que recibe ve prenda por prenda.

## SE ROMPE SI

- **La maquila factura el total sin descontar el cobro.** Lo sin papel de esa fase queda en negativo y `fn_servicios_por_pagar` solo muestra lo que es
  mayor que cero: el descuento hay que hacerlo al pagar. Cómo llega el cobro al pago del comprobante es de Finanzas y queda pendiente.
- **El valor del material es un promedio por orden, no por color.** En una orden con telas de precios muy distintos por color, el cobro de un color caro
  sale corto (y el de uno barato, largo).
- **Habilitado lo hace un servicio:** los avíos siguen saliendo al cerrar (hasta que la Salida de esa fase sepa llevar el kit).
- **Un mes flojo** sube la tasa del Taller por prenda: por eso son 3 períodos ponderados por buenas, no el último.

## Cómo quedó hecho

- **Avíos (`20261203212000`).** `fn_produccion_avios_meta` dice cuánto de cada avío debería haber salido para las prendas habilitadas (consumo del
  modelo × prendas, por color si el avío es de un color) y `fn_produccion_avios_al_dia` saca solo la diferencia contra lo que ya salió, del lote más
  viejo. La llama `anotar_termine_con_tela` al anotar «Terminé» de Habilitado. `fn_produccion_deshacer_avance` devuelve cada unidad al lote del que
  salió, y la usan `deshacer_avance`, `deshacer_termine`, `corregir_anotacion_orden`, `eliminar_anotacion_orden` y `restaurar_anotacion_orden`.
  La pantalla lo dice en el «Terminé» de Habilitado (`lib/avios-al-habilitar-reglas.ts`).
- **Cobro (`20261203213000`).** `registrar_vuelta_con_cobro` es `registrar_vuelta` con dos decisiones más, `p_cobrar_faltantes` y `p_cobrar_segundas`.
  Sin la decisión no se guarda nada (`decidir_faltantes`, `decidir_segundas`). Cada sí o no queda en `produccion_vuelta_cobros`, una tabla con RLS
  sin políticas, a la que nadie escribe directo y que no se edita. Esa fila guarda quién decidió, cuántas prendas y el monto congelado
  (`fn_valor_material_por_prenda` × prendas). El devengado de la fase descuenta lo cobrado y nunca baja de 0. `registrar_vuelta` sigue como antes, para
  quien la llame. La pantalla es `AnotarVueltaModal` con `lib/cobro-de-faltantes-reglas.ts`.
- **Arreglo.** No es una tabla nueva. «Vuelven a arreglo» es un segmento de la vuelta: esas prendas no se anotan, siguen afuera y su cuenta queda en la
  nota de la vuelta (`buenasAlAnotarAparte`).
- **Segundas (`20261203214000`).** `produccion_segundas_destinos` guarda cuántas segundas de cada orden van a remate, por kilo, donación o destrucción,
  con quién lo decidió y una nota. `anotar_destino_de_segundas` no deja anotar más de las que hay sin destino. La tabla es de solo agregar:
  `deshacer_destino_de_segundas` anota la fila contraria, una sola vez, y nunca borra. Las lecturas son `fn_segundas_de_orden` y `fn_segundas_cuenta`. En la orden hay un botón «Segundas por
  decidir (N)» que abre `DestinoDeSegundasModal`.
- **Ganancia.** La ficha de «Nueva orden» la saca de `cuentaDelPrecio`, la misma cuenta que el semáforo, así que ya no hay dos fórmulas.
- **Con el Taller.** `lib/costo-con-taller.ts` lee la tasa con la misma carga que Eficiencia, solo para quien la ve. `filaConElTaller` arma la fila
  que muestran `CostoDeLaOrden` y la ficha de «Nueva orden».

## Cómo se verifica

- `node scripts/pruebas/produccion_avios_al_habilitar.mjs` (21 casos), `produccion_faltantes_cobrables.mjs` (22) y `produccion_destino_de_segundas.mjs`
  (14), todo con ROLLBACK, más las pruebas de Producción que ya existían. Las reglas puras tienen su `.test.ts` al lado.
- En el ERP local: habilitar 10 prendas y ver que el estante baja el kit de 10; deshacer y ver que vuelve; una vuelta con 2 faltantes pide la
  decisión y, con Sí, lo que se le debe a la maquila baja en el monto del material. Una segunda sin arreglo aparece en «Segundas por decidir» y,
  anotada como remate, deja de contar como pendiente.

## Actualización 2026-12-04: anular una vuelta cuyas segundas ya tienen destino

Felipe decidió que **«Anular» no se frena** cuando una segunda de esa vuelta ya tiene destino (remate, por kilo, donación o destrucción): la vuelta se
anula como cualquier otra y el destino queda «de más». La hoja «Segundas por decidir» lo muestra («Hay 1 anotada de más») y pide deshacerlo
(`lib/destino-segundas-reglas.ts`, `hayQueLeerSegundas` en la página de la orden). Se le preguntó con un ejemplo de 10 polos, 9 buenos y 1 fallado,
y eligió «Dejar tachar y avisar».

- **Ganas:** quien se equivocó al anotar la vuelta la corrige en un paso, sin tener que deshacer antes el destino.
- **Pagas:** durante un rato hay un destino anotado para una prenda que ya no figura, hasta que alguien lo deshace. No mueve stock ni dinero: las
  segundas no están en el stock y el destino no cobra nada.
- **Sin cambios en la base:** `anular_vuelta` sigue como estaba. Si algún día se quiere frenar, se agrega la comprobación ahí y se vuelve a preguntar.
