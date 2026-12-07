# ADR-0585 · Estados financieros: los cuatro estados como respuestas, y quien tiene el módulo ve todo

- **Fecha:** 2026-10-30 · **Estado:** en construcción, actividad por actividad (`/construir`). Actividades 1 (permisos), 2 (patrimonio), 3 (el nombre y las cuatro respuestas), 4 (¿Ganamos?), 5 (¿Dónde está la plata?) y 6 (¿Cuánto vale CAYLA?) hechas.
- **Decide:** Felipe, 2026-10-30, sobre la pizarra «4. Reportes» y la maqueta `docs/maquetas/finanzas-eeff-2026-10/`
  (https://claude.ai/artifact/UiZ2Pk8rnPkLYNLcDBo7kV).
- **Toca:** ADR-0195 (Finanzas), ADR-0253 y ADR-0433 G16 (una sola regla de alcance), ADR-0161 P6 (las terminales no miran la
  empresa entera), ADR-0493 (El telar).
- **Número sin etiqueta de reserva:** el entorno de la sesión no podía crear la etiqueta `reserva/…` en el remoto (GitHub respondió
  403). Se eligió por encima de toda reserva y de todo archivo existente (ADR 0585 > 0584 reservado; migración 20261030235000 >
  20261030224000 reservada).

## Lo que pidió Felipe

1. «Reportes» pasa a llamarse **Estados financieros**.
2. Lo financiero en lenguaje simple.
3. Los cuatro estados: Balance, Ganancias y pérdidas, Flujo de efectivo y Cambios en el patrimonio.
4. Muy visual, simple e interactivo.
5. Recomendaciones.
6. «Puede ver todo del módulo quien tenga dicho módulo asignado en Roles y accesos.»
7. Las cuentas contables, solo en lo que se descarga. Si son varios archivos, el botón despliega opciones.

## Actividad 1 · Quien tiene el módulo ve todo (migración 20261030235000)

### El problema primero

Con el módulo (`reportes_financieros`: la clave no se renombra, como `/clientas`) una cuenta veía solo SU tienda. El flujo, su
proyección y el Balance de CAYLA entera eran solo del líder: el encargado abría la pestaña y leía «lo ve el líder».

### Lo que se decidió

- **Una regla nueva, solo de LECTURA.** `fn_ve_finanzas_de_todo()` no se amplió, aunque era una línea, porque también abre ESCRIBIR:
  `fn_gastos_puede` la usa para registrar gastos de cualquier tienda o de la empresa. Nacen tres funciones:
  - `fn_ve_estados_financieros_de_todo()`: el líder, o quien tiene el módulo completo y no es una terminal.
  - `fn_ve_diario_de_todo()`: la de siempre o la de arriba. La preguntan las doce lecturas que reparten el alcance con
    `fn_diario_ubicaciones()`, así que las doce dicen lo mismo (G16).
  - `fn_exigir_estados_financieros_de_todo()`: la puerta del flujo, la proyección, el Balance entero, su comprobación y la lectura de
    los saldos de arranque.
- **Las lecturas que el flujo arrastra.** La plata de hoy (`fn_cuentas_dinero_saldos`), lo que se debe (`fn_por_pagar_consolidado`),
  los gastos fijos que vienen (`fn_gastos_fijos_mes`) y el IGV de los meses (`fn_impuestos_igv_meses`) tenían el candado de sus propios
  módulos. Se abren con la misma regla, porque las llaman solo lecturas (medido en la base el 2026-10-30).
- **Una terminal con el módulo sigue viendo solo su tienda** (ADR-0161 P6). CAYLA entera no se muestra en el aparato compartido del
  mostrador. Si Felipe quiere que también lo vea, es quitar `and not exists (select 1 from retail.fn_terminal_actual())` de una función.
- **En la web,** `veEstadosFinancierosDeTodo` y `veDiarioDeTodoDe` espejan la base (`lib/modulos.test.ts` las cruza). La barra de
  sedes del telar muestra todas las sedes en Estados financieros (`hilosDeLaRuta`) y, en los demás submódulos, las de siempre.

### Lo que NO cambia

- **Escribir.** Registrar los saldos de arranque sigue siendo del líder, y registrar gastos sigue en `fn_ve_finanzas_de_todo()`.
- **Quien tiene Cierre de mes, Configuración o CAYLA Global sin este módulo** ve lo mismo que antes. El Balance entero y el flujo los
  abre este módulo, no esos tres.
- **El Resumen de Finanzas.** Usa el mismo módulo, pero `fn_resumen_finanzas` sigue armándose con la tienda propia de quien no es líder.
  Lo único que cambia es que, de su tienda, ahora ve las cuentas, lo que se debe y los gastos fijos, que antes decían «sin permiso».
  Que el Resumen también muestre CAYLA entera es una decisión aparte, de Felipe.
- `fn_flujo_exigir_lider()` queda sin quien la llame y no se borra: una función plpgsql no registra quién la llama.

### Cómo se verificó

En un Postgres local armado con todas las migraciones y `seed.sql`, se corrieron 31 pruebas de Finanzas antes y después de la migración.
- **Ahora pasan:** `finanzas_alcance_coherente` (50/50, con casos nuevos para el encargado, la terminal, el flujo, el Balance entero y lo
  que sigue sin escribirse), y `balance`, `cierre_mes`, `estado_resultados`, `flujo_caja`, `planilla_provision`, `presupuesto`,
  `resumen_finanzas` y `roles_cobertura_modulos`. Las nueve tenían escrita la regla vieja y se pusieron al día.
- **Iguales que antes:** las demás.
- **Fallas que no son de este cambio:**
  - `compras_modulo_es_la_llave` ya tenía 2 fallas en la línea base.
  - `finanzas_montos_y_caja_fuerte` falla todos los días entre la medianoche de Greenwich y las 7 p. m. de Lima, porque usa
    `current_date`. Quedó como tarea aparte.

En la web, pasan los tipos, las 744 pruebas de vitest, Knip y eslint.

## Actividad 3 · El nombre y las cuatro respuestas

- **El nombre.** El menú dice «Estados financieros». En Roles y accesos el módulo pasa a llamarse «Resumen y estados financieros»,
  porque abre las dos entradas del menú, y su descripción ya no dice «de su tienda»: el `update` va en la migración 20261030235000.
  La ruta `/finanzas/reportes` y la clave `reportes_financieros` no cambian (como `/clientas`). La foto del menú
  (`lib/menu-hoy.golden.json`) se actualizó a propósito, en el mismo commit.
- **Una cabecera para los cuatro estados.** `CabeceraEstados` usa la cabecera única (`EncabezadoPagina`) con «Estados financieros» de
  título y, debajo, las cuatro respuestas. Cada respuesta es una `TarjetaCifra` del sistema (ADR-0358) en su forma de filtro: la
  elegida queda rellena de arena y tocar otra pasa a ese estado, con la sede y el mes de la barra. No se inventó una pieza nueva para
  estas pestañas. La pregunta va como nombre, el nombre formal al pie, y el punto de color da el veredicto.
- **Las cifras de las respuestas** las arma `lib/estados-financieros-reglas.ts`, que es lógica pura y tiene su prueba. Salen de
  lecturas que ya existían, envueltas en `cache()` para que la cabecera y el estado de abajo no pidan dos veces lo mismo.
  - El Balance entero muestra su cifra solo si cuadra (ADR-0198).
  - Mirando una sede, «¿Cuánto vale?» pasa a «¿Cuánto hay invertido?».
  - La plata y lo tuyo son de toda CAYLA, y la tarjeta lo dice.
- **El título de cada estado** baja a título de sección (`CabeceraReportes` ahora dibuja `TituloSeccion`) y se queda con sus
  herramientas. Las actividades 4 a 7 rehacen cada estado.
- **¿Lo tuyo creció?** tiene página propia (`/finanzas/reportes/patrimonio`). En esta actividad muestra sus cinco cifras; la escalera
  y la línea de 6 meses llegan en la actividad 7.
- **Presupuesto, Campañas y Escenarios** dejan de ser pestañas: son páginas internas con la cabecera única y la flecha de volver. Hasta
  la actividad 5 (Escenarios dentro del flujo) y la 4 (el presupuesto dentro de ¿Ganamos?), siguen como estaban.
- **Las guías** cambian «Los seis reportes» por «Las cuatro respuestas», y nace la guía de «¿Lo tuyo creció?».

## Actividad 4 · ¿Ganamos?

- **La cascada de la venta a la ganancia, siempre a la vista.** Es la misma pieza del «¿Por qué?» del Resumen (`CascadaPulso`, ADR-0358),
  con propiedades opcionales: el Resumen se ve igual. Los gastos van agrupados como los dice una tienda, no por cuenta:
  - Sueldos;
  - Local y servicios;
  - Publicidad, envíos y comisiones (desde el 2026-12-07, también la comisión estimada de la máquina: ver esa actualización, al final);
  - Administración;
  - Diferencias de caja, aparte, porque no son un gasto que se decide;
  - Otros gastos;
  - Desgaste.

  Lo que los grupos no nombran va en «Otros gastos», y lo que la cascada no explica, en «Otros ajustes»: la cascada siempre suma
  (`lib/ganamos-reglas.ts`, con su prueba).
- **El presupuesto vive aquí y su pantalla se retiró** (Felipe 2026-10-30). Cada gasto con tope lleva una raya en «lo planeado» y,
  desde un 10 % de desvío, una píldora que lo dice. En el mes en curso se compara la proyección al cierre que ya calcula
  `fn_presupuesto_vs_real`, no lo que lleva gastado: a mitad de mes todo parecería «dentro». Al tocar el gasto se ven sus partes, con
  lo real y lo planeado.
  - `/finanzas/reportes/presupuesto` redirige a ¿Ganamos? con la sede y el mes.
  - Se borraron `PresupuestoPanel` y las reglas que solo usaba esa pantalla.
  - Los topes se siguen poniendo en Configuración ▸ Presupuesto. Sus enlaces y el del Resumen ahora llevan a ¿Ganamos?.
- **Lo que dejó cada sede** (mirando todas): cada sede lleva a su vista sola.
- **Las campañas del mes**, con «Ver las campañas», que es una página interna.
- **«Qué te recomiendo»**, a la derecha. Son hasta tres acciones, cada una un `<Aviso>` con su `<BotonVer>`:
  - una sede que pierde, con lo que necesita vender para cubrirse;
  - el gasto que más se pasa de lo planeado;
  - la campaña del mes;
  - la meta de ventas.

  Si no hay nada que decir, lo dice.
- **El formato formal**, plegado al pie (`BotonVerMas`), es el cuadro de siempre, con «De dónde sale» en cada cifra y «Comparar». Se le
  quitaron la columna de cuentas (las cuentas solo van en lo que se descarga) y el selector de mes y de sede, que ya están en la barra.

## Actividad 5 · ¿Dónde está la plata?

- **El método directo, que se lee como «cobraste / pagaste».** Las categorías que ya da `fn_flujo_caja_real` van a una de tres partes,
  más las diferencias aparte (`lib/plata-reglas.ts`, con su prueba). Es una agrupación en la web: no hay plata nueva.
  - **Del día a día:** todo lo demás.
  - **Compras que duran años:** `activos`.
  - **Tú y los préstamos:** `dueno_pone`, `dueno_saca` y `pago_tarjeta`. Pagar la tarjeta es pagar una deuda, porque el gasto ya se
    contó al usarla.
  - **Aparte:** las diferencias de caja y la plata en camino (lado `ajuste`).
- **La respuesta y el puente.** La pantalla dice cuánta plata hay hoy, o con cuánta cerró el mes, y una frase de por qué no siguió a la
  ganancia. La frase nombra solo lo que se fue fuera del día a día: compras que duran, retiros y la tarjeta. Debajo va el puente del
  mes, en la misma `CascadaPulso`: lo que había al empezar, las tres partes (cada una se toca y muestra sus categorías) y lo que hay al
  cerrar.
- **Lo que viene** se queda como estaba: el gráfico de semanas con el mínimo de caja, los días de caja y qué vence cada semana.
- **«¿Y si…?» es Escenarios entero, dentro.** No se rehicieron las palancas: se mantienen todas (ventas por tienda y de todas, el
  alquiler, cerrar una tienda, pasar un pago, un gasto nuevo, la utilidad de cada unidad) y nada se guarda.
  `/finanzas/reportes/escenarios` redirige a `#y-si`, y los enlaces del Resumen ya llevan ahí. Su guía se sumó a la del flujo.
- **«Qué te recomiendo»:** si la plata alcanza las próximas semanas (o qué semana baja del mínimo), por qué bajó aunque se ganó, los días de
  caja (menos de 15) y el próximo impuesto.
- **El formato formal, plegado:** el estado de flujos de efectivo por el método directo (operación, inversión y financiamiento, sin
  cuentas), la plata al empezar y al terminar, y lo que quedó semana a semana. `FlujoCajaPanel` se fue a `estados/PlataPanel.tsx`. Se
  borraron las reglas que solo usaba la pantalla vieja (`fraseDelFlujo`, `textoPeriodo`, `listasDelFlujo`).

## Actividad 6 · ¿Cuánto vale CAYLA?

- **Si el Balance cuadra**, la pantalla muestra, de arriba abajo:
  - la respuesta: «Vale S/ X», lo tuyo, con la frase «es lo que tiene menos lo que debe» y la fecha;
  - **la balanza**: dos `BarraApilada` (la pieza de ADR-0358) del mismo largo, una con lo que tiene y otra con lo que debe más lo tuyo;
  - **dos medidores**;
  - lo que es de cada sede;
  - plegados, la comprobación, el balance formal y los saldos de arranque.

  Cada barra va en pocos grupos que una tienda reconoce (`lib/vale-reglas.ts`, con su prueba): plata, lo que te deben, mercadería,
  muebles; proveedores, impuestos, sueldos, tarjeta y préstamos; lo tuyo. Tocar un tramo o su nombre abre sus partes.
- **Los dos medidores** son `TarjetaCifra` con su `BarraAvance`:
  - «Si te cobraran todo hoy, cubres el X %»: plata y cobros contra todas las deudas;
  - «Mercadería guardada: N meses de venta»: la mercadería contra lo que costó lo vendido en el último mes completo de CAYLA.
- **Si no cuadra**, nada cambia: la comprobación y la guía de qué falta siguen a la vista y la cifra no se dibuja (ADR-0198). Los saldos
  de arranque siguen siendo del líder.
- **Las cuentas** ya no se muestran en las líneas del balance ni en lo de una sede. Siguen en el Excel que se descarga.
- **«Qué te recomiendo»:**
  - si no cuadra;
  - la mercadería quieta (desde 4 meses de venta), que lleva a Frescura del piso;
  - si la plata no cubre lo que se debe;
  - la sede que no devuelve lo invertido, comparada con la que más rinde.
- **La fecha**, por defecto, es el último día del mes de la barra (hoy, en el mes en curso). El selector de fechas del Balance sigue.

## Actividad 7 · ¿Lo tuyo creció?

- **La pantalla**, de arriba abajo:
  - la respuesta: «Sí, creció S/ X» o «No, bajó S/ X», con la frase de qué parte de lo ganado retiraste («De los S/ 10,000 que
    ganaste, retiraste S/ 6,000: el 60 %»);
  - **el puente del mes** (`CascadaPulso`): al empezar → lo que ganaste (o perdiste) → lo que pusiste → lo que retiraste → al cerrar.
    Lo que es cero no se dibuja, y lo que la base no explica (`otros`) sale como su propio tramo, «Sin explicar»: sumar los tramos da
    siempre «al cerrar»;
  - **lo tuyo, mes a mes**: la `<Linea>` (la pieza de ADR-0358) con el cierre de los últimos 6 meses; con un solo mes, un vacío chico;
  - plegado, **el formato formal**: capital, aportes y resultados acumulados en columnas, cada una del saldo al inicio al saldo al
    cierre. Lo sin explicar cae en «Otros ajustes» de su columna, así cada columna suma. Sin cuentas.
- **«Qué te recomiendo»** (`lib/patrimonio-reglas.ts`, con su prueba):
  - lo sin explicar, primero, que lleva al Balance;
  - si retiraste más de lo que ganaste;
  - si retiraste más de la mitad, cuánto habría crecido lo tuyo retirando la mitad (la única cifra «¿y si?» de la pantalla: es la
    decisión que este estado ayuda a tomar);
  - una pérdida, que lleva a ¿Ganamos?;
  - lo tuyo bajando 2 meses seguidos o más.
- Se quitaron las cinco tarjetas de la versión de la actividad 3: decían lo mismo que el puente, en otro orden.

## Actividad 8 · «Descargar para el contador» (migración 20261031120000)

### El problema primero

La pantalla ya no muestra cuentas (Felipe 2026-10-30): van solo en lo que se descarga. Pero cada estado tenía su propio «Descargar
Excel» (cuatro, en tres pantallas), cada uno con un formato distinto. Y el contador pide además dos cosas que ninguno daba: la balanza
de comprobación (cada cuenta con su saldo, el debe y el haber del mes) y el libro diario.

### Lo que se decidió

- **Un solo botón en la cabecera de los cuatro estados**, «Descargar para el contador» (`DescargarContador`). Abre la lista y cada opción
  baja UN archivo, para no bajar lo que no hace falta. La lista: estado de resultados, flujo de efectivo, balance general, cambios en el
  patrimonio, saldos por cuenta y libro diario del mes. La pieza es `MenuDescargar` (`components/ui/BotonDescargar.tsx`): el menú «Más»
  (`MenuAcciones`, que gana un `icono` opcional) con la cara de la descarga, porque el ícono de descarga solo vive en esa pieza (ADR-0358).
- Se quitaron los «Descargar Excel» de Estado de resultados, del formato formal del flujo y del Balance (los dos). El de «¿Y si…?» y el de
  Campañas se quedan: bajan otra cosa.
- **Cada archivo lo arma el servidor** (`GET /finanzas/reportes/descargar?archivo=&mes=`, `lib/contador.ts`), leyendo con la sesión de la
  persona y con **la misma función que su pantalla**: el archivo no puede decir una cifra distinta de la que se ve. Mientras se arma, el
  loader de pantalla dice cuál (ADR-0149); si falla, el aviso dice por qué y no baja un archivo a medias.
- **Qué lleva cada uno** (`lib/contador-reglas.ts`, con su prueba; CSV con «;», como los demás de Finanzas):
  - el estado de resultados y el balance, los CSV de siempre (con su columna «Cuenta»);
  - el flujo, en el formato formal por actividad, con el efectivo al inicio y al final, y semana a semana. El flujo directo no tiene una
    cuenta por línea: sus líneas son las categorías de la plata;
  - el patrimonio, por columna, con la cuenta de cada una en el encabezado (50, 52, 59);
  - los saldos por cuenta, de `fn_saldos_por_cuenta` (nueva);
  - el libro diario, de `fn_diario`, leído por páginas (un mes pasa de 5,000 líneas), con el nombre de cada cuenta y su sede, y el debe
    y el haber al pie.
- **`fn_saldos_por_cuenta(p_mes)`** lee el mismo diario que el Balance (`fn_bal_diario` desde el arranque más los saldos de arranque).
  Devuelve cada cuenta con algo: su saldo al empezar el mes, el debe y el haber del mes y su saldo al cerrar, en el signo del debe. La
  ve lo mismo que el Balance de CAYLA entera (`fn_exigir_estados_financieros_de_todo`). Las cuentas de ingreso y gasto acumulan desde el
  arranque porque todavía no hay cierre del año: cuando lo haya, ese asiento las deja en cero.
- **Una terminal** con el módulo baja solo el estado de resultados (el de su tienda: la base no le manda otra cosa). Lo demás es de CAYLA
  entera: se ve en la lista con su motivo y no se elige.
- **La sede de la barra no cambia los archivos**: el contador trabaja con CAYLA entera, y el estado de resultados ya trae una columna por
  sede.

### Cómo se verificó

`pnpm pruebas:saldos-por-cuenta` pasa 17 de 17 (en el CI, en `scripts/ci/pruebas-postgres.mjs`): el total de los saldos es 0, cada fila
cuadra, lo que tiene y lo tuyo coinciden con `fn_balance_general`, ingresos y gastos dan la ganancia de `fn_patrimonio_cambios`, abril
empieza donde cerró marzo, y los permisos. La ruta y el menú no se probaron en el navegador con sesión.

## Actividad 9 · Cierre

- **Guía de foco** (`lib/guia-de-foco-pantallas.ts`): ¿Ganamos?, ¿Dónde está la plata?, ¿Cuánto vale CAYLA? y Campañas pasan de
  `pendiente` a `no-aplica`, cada una con su motivo: solo miran. Sus controles son filtros (la fecha del Balance, cuántas semanas) o las
  palancas de «¿Y si…?», que no guardan. `PENDIENTES_HOY` baja de 51 a 47. Los saldos de arranque (`SaldosArranqueModal`) siguen
  `pendiente`: es un formulario de verdad y no se tocó aquí.
- **Formidable**: pasada por lectura de código (`docs/formidable/finanzas-estados-financieros.md`), con tres cambios propuestos que
  esperan el OK de Felipe. Sin ciega y sin oficio medido: el contenedor no tenía Supabase.
- **Modo oscuro**: las piezas nuevas usan solo tokens; `lib/tema-colores.test.ts` y `lib/tema-tokens.test.ts` pasan. **Falta**
  `tema:auditar` en local, con sesión, en las cuatro pantallas.
- `docs/ARQUITECTURA.md` describe las cuatro pantallas, sus `*-reglas.ts`, sus RPC y la ruta de descarga.

### Lo que queda abierto

- Probar las cuatro pantallas en el navegador con sesión: escritorio, 375 px, claro y oscuro. Probar también una cuenta con el módulo
  que no sea líder.
- Registrar los saldos de arranque en producción: sin ellos, el Balance, ¿Lo tuyo creció? y los saldos por cuenta lo dicen en vez de
  dar cifras.
- Dos decisiones de Felipe:
  - si una terminal con el módulo ve todo (hoy no lo ve);
  - si el Resumen de Finanzas muestra CAYLA entera a quien tiene el módulo (hoy muestra su tienda).
- El cierre del año: los saldos por cuenta acumulan ingresos y gastos desde el arranque hasta que exista el asiento de cierre.

## Actualización 2026-10-31 · Igual a la maqueta, y el formato formal arriba

### El problema primero

Felipe abrió la rama y ¿Ganamos? no se parecía a la maqueta que aprobó. En vez de la cascada de la maqueta, se había reusado la del
Resumen (`ResultadoPulso` y `CascadaPulso`): barras que nacían todas a la izquierda, la respuesta centrada («te faltan S/ 29,016.00») y
sin el margen. Lo mismo pasaba en la plata, en lo tuyo y en «Lo que dejó cada sede». La regla de Finanzas («se captura al mismo ancho que
el spike y se comparan las dos imágenes») no se cumplió: no había navegador, y no se avisó.

### Lo que se decidió

- **La cascada de la maqueta es la pieza de Estados financieros** (`components/finanzas/estados/CascadaEstados.tsx`, la geometría en
  `lib/cascada-estados-reglas.ts` con su prueba): cada paso flota desde donde terminó el anterior, los totales nacen en cero, hay subtotal
  (el margen), la raya de lo planeado con su píldora, la leyenda «Suma · Resta · Lo planeado» y las sedes con su color de hilo. La usan
  ¿Ganamos?, ¿Dónde está la plata?, ¿Lo tuyo creció? y «Lo que dejó cada sede». `CascadaPulso`, `ResultadoPulso` y lo que solo ellas
  usaban (`respuestaDeFila`, `cascadaDeFila` y su CSS) se borraron: ninguna otra pantalla las usaba. La prueba de ADR-0453 (los sueldos
  contados dos veces) pasó a `ganamos-reglas.test.ts`, sobre `cascadaGanamos`.
- **La respuesta como la maqueta** (`TitularEstado`): el nombre formal en versalitas, «Sí.» o «No.» con la cifra sin decimales, y la frase.
  Cada estado va en una tarjeta. La balanza pasa a dos platillos con bloques apilados de alto proporcional, como la maqueta (no dos barras),
  y lo tuyo gana sus dos cajas «Al empezar → Al cerrar» y la línea cerca del mes más bajo (el cambio 1 de Formidable).
- **El formato formal ya no va plegado al final** (Felipe 2026-10-31: «que no estén al final, sino opciones visibles en la parte superior»):
  en la cabecera de los cuatro estados, junto a «Descargar para el contador», el segmento **Respuesta | Formato formal**
  (`SegmentoEnlaces`, la pieza de ADR-0358 para ver lo mismo de otra forma). Va en la URL (`?forma=formal`, `formaDe` y `conForma` en
  `lib/estados-financieros-reglas.ts`): al pasar de un estado a otro, se queda la forma elegida.
- Solo Estados financieros (Felipe): el Resumen de Finanzas no cambia.

### Cómo se verificó

En local, una página de prueba (no se subió) dibujó las cuatro pantallas con los números de la maqueta. Se capturó a 1440 px, en claro y
en oscuro, junto a la maqueta, y se miraron las dos imágenes. Tipos, vitest, Knip y eslint en verde. Sin probar con sesión ni contra la base.

## Actualización 2026-10-31 (b) · El menú «Ver»

- Felipe eligió (entre dejar el selector, un menú o seis botones a la vista) **un menú «Ver»** en la cabecera, junto a «Descargar para el
  contador»: «Las respuestas» y los mismos seis cuadros de la descarga, para mirarlos sin bajar nada. Reemplaza al selector «Respuesta |
  Formato formal» de la actualización anterior: no hay dos controles para lo mismo.
- Los cuatro estados se abren en su formato formal (`?forma=formal`). Los saldos por cuenta y el libro diario viven en una pantalla interna,
  `/finanzas/reportes/cuentas?cuadro=saldos|diario` (`?ver=` ya es la sede en el telar), con la misma cabecera, sin tarjeta marcada. Leen
  con las mismas funciones que la descarga (`saldosDelMes`, `diarioDelMes`).
- **Las cuentas se ven en pantalla solo en estos dos cuadros**, donde son lo central. Las respuestas y los cuatro estados siguen sin
  números de cuenta.
- El libro diario de un mes pasa de 5,000 líneas: se lee entero una vez (por páginas de la base), se busca mientras se escribe (cuenta,
  asiento o glosa) y se ve de a 100. Al pie, el debe y el haber de lo que se está viendo.
- Una terminal ve en el menú lo que es de CAYLA entera con su motivo, sin poder elegirlo (la misma regla que la descarga), y la pantalla de
  las cuentas se lo dice si llega por URL.
- Se vio con números de ejemplo en local (capturas a 1440 px) antes de conectarlo. Sin probar con sesión.

## Actualización 2026-10-31 (c) · Una barra con las siete vistas

- Con el menú «Ver» quedaban dos menús uno al lado del otro con la misma lista de seis («Ver» y «Descargar para el contador»). Felipe
  comparó en una maqueta tocable (`docs/maquetas/finanzas-eeff-contador-2026-10/`) dos menús, un solo menú «Para el contador» y **una
  barra horizontal**, y eligió la barra.
- **La barra** va bajo el título, con la pieza de pestaña de vista del ERP (`<Pestanas>`, ADR-0358): Respuestas · Resultados · Flujo de
  efectivo · Balance · Patrimonio · Saldos por cuenta · Libro diario. Los nombres son cortos para que las siete entren en una fila (949 px,
  medido en local a 1024, 1280 y 1440 px); el nombre completo va en el título del cuadro y al pasar el mouse. La pieza no tiene
  separadores, así que los tres grupos de la maqueta quedan en el orden, sin rayas.
- **«Respuestas» muestra las cuatro tarjetas**; en un cuadro del contador, las tarjetas se van y queda su título con **«Descargar Excel»**
  (`DescargarCuadro`), que baja solo ese cuadro. Se fueron los menús «Ver» y «Descargar para el contador» (y `MenuDescargar`, y el ícono
  que se le había sumado a `MenuAcciones`).
- Una terminal ve solo las vistas de su tienda: lo de CAYLA entera no aparece en su barra (una pestaña que la cuenta no ve, no está).
- El PR #1519 se había fusionado antes de esto: la rama se reinició desde main con los commits que faltaban.

## Actividad 2 · El estado de cambios en el patrimonio (migración 20261030235100)

### El problema primero

El cuarto estado, «¿Lo tuyo creció?», no existía. El Balance decía cuánto es tuyo a una fecha, pero no por qué cambió de un mes a otro.
Es justo lo que hace falta para la única decisión que ayuda a tomar: cuánto retirar.

### Lo que se decidió

- `fn_patrimonio_cambios(p_mes, p_meses)` lee el **mismo diario que el Balance** (`fn_bal_diario` desde el arranque, más los saldos de
  arranque), en una sola pasada. No suma una regla contable nueva: lo tuyo al cerrar el mes es, por construcción, la sección
  «patrimonio» de `fn_balance_general` a esa fecha, y la prueba lo exige.
- Devuelve lo tuyo al empezar y al cerrar, partido como el estado formal (capital 50 · aportes 52 · utilidades: la 591 más los
  resultados sin cerrar). Devuelve también lo que lo movió en el mes:
  - la ganancia, que es el «Resultado del mes» del Balance;
  - los aportes, que son el haber de la 52;
  - los retiros, que son el debe de la 591 con la regla `retiro`;
  - `otros`, que es lo que esos tres no explican. Debe ser 0; si no lo es, la pantalla lo dirá, como la comprobación del Balance.
- La serie trae lo tuyo al cierre de los últimos meses (6 por defecto, 24 como máximo), sin los meses anteriores al arranque. Un mes
  anterior al arranque dice `sin_arranque`, y uno que no empezó se rechaza.
- La ve lo mismo que el Balance de CAYLA entera: `fn_exigir_estados_financieros_de_todo()`. Lo tuyo no se reparte por sede.

### Cómo se verificó

`pnpm pruebas:patrimonio-cambios` pasa 19 de 19, sobre una escena en marzo y abril de 2024 con arranque, un aporte de 1,000, un gasto de
100 y retiros de 300 y 50. La prueba entró en la lista del CI (`scripts/ci/pruebas-postgres.mjs`).

### Producción

**Pegadas en producción por Felipe el 2026-10-31**, y verificadas con solo lectura (las cinco funciones nuevas, las lecturas ancladas, el módulo renombrado y los permisos). Se pegaron en orden: primero la 20261030235000 (que además renombra el módulo en Roles y accesos), después la 20261030235100 y al final la 20261031120000. Cada una se pega entera, de una vez: no tiene `alter` de tablas en uso ni políticas (ADR-0195, «Políticas y deadlocks»). Cada reemplazo está
anclado al texto vivo: si producción no coincide, la migración aborta sin cambiar nada.

## Actualización 2026-12-07 · La comisión estimada de la máquina va con la real

### El problema primero

Desde ADR-0552 (tarea 14), la comisión de la máquina se anota el día de la venta como estimada, en la 6392. El día que el banco deposita,
lo estimado vuelve a salir y entra lo que la máquina cobró de verdad, en la 639. En «Ganancias y pérdidas» la 639 iba en «Publicidad,
envíos y comisiones», y la 6392, que ningún grupo nombraba, caía en «Otros gastos». Separadas, cada una contaba la mitad de la comisión del
mes. Además, el mes en que se devuelve más estimado del que se anota (se deposita lo vendido al final del mes anterior), la 6392 sale
negativa y, sola en «Otros gastos», restaba como si entrara plata.

### Lo que se decidió

- **DECIDÍ:** la 6392 entra al grupo «Publicidad, envíos y comisiones», con la 637, la 631 y la 639 (`GRUPOS` de `lib/ganamos-reglas.ts`;
  Felipe 2026-12-07: «Sí, llévala»). Juntas son la comisión del mes: lo estimado de lo que falta depositar, más lo cobrado de verdad.
- **DESCARTÉ:** un grupo propio, «Comisiones de la máquina», porque partía la comisión real en dos (la 639 también lleva los gastos del
  banco y el software) y sumaba una fila más dentro de «Otros gastos», que ya tiene cinco; y dejarla donde estaba, porque es lo que hacía
  que el grupo de comisiones contara la mitad.
- **SE ROMPE SI** un día se le pone tope a la 6392. Hoy ninguna categoría de gasto apunta a ella, así que no tiene línea de presupuesto. Con
  tope, lo planeado del grupo sumaría lo estimado y lo real, y la comisión quedaría planeada dos veces. **También se rompe si** la comisión
  real deja de entrar a la 639 al depositar: el grupo volvería a contar la mitad.
- El nombre de la 6392 no cambia aquí. En el informe se ve el grupo, y el nombre de su línea, que es el del plan de cuentas, solo sale al
  abrir el grupo en «Contra lo planeado». Que el cuadro por sede la llame «Comisiones de máquinas (estimadas)» y el plan de cuentas use su
  nombre largo es otra decisión, todavía abierta (backlog de la rama `pensive-gauss-e25e20`, pendiente 2).

### Cómo se verificó

Primero la prueba (`ganamos-reglas.test.ts`, «la comisión estimada de la máquina va con la real»). Sin el cambio, el grupo sumaba solo la
639 y aparecía «Otros gastos»; el mes con la 6392 negativa, «Otros gastos» salía como si entrara plata. Después, en local, una página de
prueba (no se subió) dibujó el informe de noviembre dos veces, antes y ahora. El total de «Otros gastos» y el resultado no cambian: cambia
la fila de adentro donde cae lo estimado. La suite web pasa entera. No hay migración: producción no se toca.

## Actualización 2026-12-07 (b) · Las prendas que aparecieron, junto al margen

### El problema primero

Desde el 1 de noviembre, lo que aparece en un conteo o en un ajuste de stock hacia arriba entra al diario contra la 6959, «Sobrantes de
inventario», al costo de ese día (migración 20261106002000, ADR-0617, ADR-0636). La 6959 es de la sección de gastos de operación y entra
con haber, así que en el detalle de gastos viene en negativo. Ningún grupo de «Ganancias y pérdidas» la nombraba, y caía en «Otros gastos».
Un mes con sobrantes grandes dejaba esa fila en negativo, restando como si entrara plata, y una de las cifras que más pesaban en el mes
quedaba bajo un nombre que no decía qué era.

### Lo que se decidió

- **DECIDÍ:** los sobrantes tienen su propia línea, «Prendas que aparecieron», justo después de «Te queda de las prendas», y suman. La línea
  sale en el informe (fila `sobrantes` de `informeDeGanancias`, en `lib/estados-ganancias.ts`) y en sus partes, como una tarjeta a favor,
  en verde y fuera de la barra. También sale en la cascada de «Ver más» (tramo `sobrantes` de `cascadaGanamos`, en
  `lib/ganamos-reglas.ts`). Salen de «Otros gastos». El margen sigue siendo el de la base (`margen_bruto` de `fn_estado_resultados`), el
  mismo que muestran el cuadro por sede y el Resumen (Felipe 2026-12-07: «Junto al margen»). El nombre no dice «en un conteo» porque la
  6959 también recibe los ajustes de stock hechos a mano.
- **DESCARTÉ:** sumarlos a «Lo que costaron esas prendas», junto a las mermas (6951), como proponía el backlog de esta rama. La base calcula
  el margen sin los sobrantes, así que el resumen habría dicho un margen y el cuadro y el Resumen otro. Además, lo que costaron las prendas
  vendidas no cambia porque aparezcan otras: en el primer mes, casi todo lo que apareció era mercadería sin papel de entrada, y solo una
  parte muy chica eran mermas anteriores que volvían. También descarté cambiar `fn_estado_resultados` para que el margen los cuente: tocaba
  la base y producción, y movía una cifra que el Resumen y el cuadro ya muestran. Y descarté dejarlos donde estaban, porque eso dejaba
  «Otros gastos» en negativo.
- **SE ROMPE SI** el contador pide pasar los sobrantes a la 759, «otros ingresos», como prevé la migración 20261106002000. La línea busca
  la 6959 (`CUENTA_SOBRANTES`), así que dejaría de encontrarlos: la constante cambia en el mismo PR que esa migración. **También se rompe
  si** la base empieza a contar los sobrantes dentro del margen, porque se sumarían dos veces, en el margen y en su línea.
- Un mes en que se deshacen más sobrantes de los que aparecen, la 6959 sale positiva y la misma línea resta: lleva «−» en el informe y baja
  en la cascada.
- Bajo el nombre, en la cascada, se lee solo «No entró plata: quedó en el stock.» (`NOTA_SOBRANTES`). De dónde salen y cuánto valen se lee
  al abrir la fila del informe (`QUE_SOBRANTES`). La primera nota tenía 20 palabras y a 375 px ocupaba 6 renglones. Lo encontró la
  auditoría al milímetro del mismo día (`docs/milimetro/auditorias/2026-12-07-finanzas-prendas-que-aparecieron.md`), por «Poco texto a la
  vista».

### Lo que NO cambia

No cambian el resultado del mes, el margen, el total de gastos de la base ni la nota «Para no perder hacía falta vender…», que cuenta los
sobrantes igual que cuando estaban en «Otros gastos» (esto último lo cambió el mismo día la actualización 2026-12-07 c). Lo que sí cambia es
el total de «Otros gastos» del informe: sube lo que antes le restaban los sobrantes, y la línea nueva suma lo mismo.

### Cómo se verificó

Primero las pruebas, que fallaron antes del cambio. En `ganamos-reglas.test.ts`, «las prendas que aparecieron van junto al margen», los
sobrantes caían en «Otros gastos» restando. En `estados-ganancias.test.ts`, «las prendas que aparecieron», el informe no tenía la línea.
Después, en local, una página de prueba (no se subió) dibujó el informe y la cascada de noviembre. El margen es el del cuadro y el Resumen,
la línea nueva sale justo después y «Otros gastos» ya no queda en negativo. El resultado y la nota no cambian. Con cifras inventadas, la
misma página pasó por los medidores de `/milimetro` a 1440 px en claro y oscuro y a 375 px: 0 graves, y la nota larga, que se acortó. No
hay migración, así que producción no se toca.

## Actualización 2026-12-07 (c) · «Cuánto hay que vender» no cuenta las prendas que aparecieron

### El problema primero

«Cuánto hay que vender para no perder» sale de una sola cuenta, los gastos ÷ el margen %, y se dice en tres pantallas de Finanzas:

- el Resumen, que dice cuánto hay que vender para pagar el mes;
- «¿Qué pasa si…?», que lo dice tienda por tienda;
- Ganancias y pérdidas, en su nota al pie y en sus recomendaciones.

Todas tomaban los gastos de la base, que traen restadas las prendas que aparecieron (la 6959, actualización b). Pero esas prendas pasan una
vez y no traen plata. Un mes con sobrantes grandes mostraba una venta necesaria más baja que la de un mes normal con los mismos gastos, y
quien la tomara como la meta de cada mes se quedaba corto.

### Lo que se decidió

- **DECIDÍ:** «cuánto hay que vender» cuenta los gastos sin las prendas que aparecieron, en las tres pantallas (Felipe 2026-12-07: «Sí,
  déjalas fuera» y, para el alcance, «En las tres»).
  - **Dónde vive.** La regla está en un solo lugar: `puntoDeEquilibrio`, en `lib/resultados-reglas.ts`, les devuelve a los gastos lo que
    apareció (`prendasQueAparecieron`, que lee la 6959 del detalle de gastos).
  - **Quién la usa.** El Resumen (`equilibrio`, `equilibrioMes` y `ventaParaElMesEntero`), «¿Qué pasa si…?» (`utilidadConCambios`) y las
    recomendaciones de Ganancias y pérdidas (`ventaQueCubre`). Esta última tenía su propia cuenta y ahora llama a la regla.
  - **La nota de un mes cerrado.** `notaDeGanancias` hace la misma cuenta con los montos de la cascada, sin la línea de las prendas que
    aparecieron. Una prueba vigila que diga lo mismo que `puntoDeEquilibrio`.
  - **Cuándo no hay con qué medir.** `motivoSinEquilibrio` tampoco las cuenta: si solo hubo prendas que aparecieron, no hay con qué medir; si
    hubo gastos reales, aunque sean menores que lo que apareció, sí.
- **DESCARTÉ:**
  - Cambiar solo la nota, que fue lo primero que se preguntó: para un mismo mes, la nota y el Resumen habrían dado dos cifras distintas a la
    misma pregunta.
  - Sacarlas en la base (`fn_estado_resultados`): el resultado sí debe contarlas, porque pasaron, y además tocaba producción.
- **SE ROMPE SI:**
  - Una fila armada a mano llega a `puntoDeEquilibrio` sin su `detalleGastos`, como le pasaba a «¿Qué pasa si…?» antes de este cambio:
    vuelve a contarlas sin avisar. Por eso las dos filas que se arman a mano (la de `utilidadConCambios` y la de la sede en
    `recomendacionesGanamos`) lo pasan, cada una con su prueba. Desde el candado de abajo, olvidarlo ya no compila.
  - La 6959 pasa a la 759: `CUENTA_SOBRANTES`, que ahora vive en `lib/resultados-reglas.ts`, cambia en el mismo PR.
- **Las diferencias de caja (6599) siguen como estaban:** un sobrante de caja sobre gastos reales sigue bajando lo que hay que vender
  (auditoría v3 del Resumen). No se preguntó por ellas.

### Lo que NO cambia

- **Todo lo que pasó sigue contándolas:** el resultado del mes, el margen, lo que pierde cada sede y la línea «Prendas que aparecieron».
- **Un mes sin prendas que aparecieron** dice lo mismo que antes.
- **Un mes con ellas:** vender la cifra nueva deja un poco de ganancia, no cero, porque es la cifra de un mes normal.
- **La base de cada pantalla:** cada una la sigue diciendo como antes, con IGV o sin IGV.

### Cómo se verificó

- **Primero, un commit que no cambia ninguna cifra.** Llevó la 6959 y la cuenta de lo que apareció de `ganamos-reglas.ts` a
  `resultados-reglas.ts`.
- **Después, las pruebas.** Cada una falló antes del cambio:

  | Archivo | Qué daba | Qué debe dar |
  |---|---|---|
  | `resultados-reglas.test.ts` | 8,200 | 10,000 |
  | `resumen-finanzas-reglas.test.ts` | 600, y «sin gastos» habiendo gastos reales | 800 |
  | `equilibrio-mes-reglas.test.ts` | 20,000 y 15,000 | 24,000 y 16,000 |
  | `flujo-caja-reglas.test.ts` | un equilibrio de la tienda más bajo | el de la tienda sin ellas |
  | `estados-ganancias.test.ts` | una nota de 14,100 | 19,400 |
  | `ganamos-reglas.test.ts` | una recomendación de 15,100 | 17,000 |

- **Producción.** No hay migración, así que no se toca.

### El candado: la regla pide el detalle de gastos (mismo día)

Hasta aquí, que una fila llevara su `detalleGastos` dependía de que nadie lo olvidara. Si alguien lo olvidaba, la cifra bajaba sin que nada
avisara. Felipe, el mismo día: «Sí, hazlo aquí».

- **DECIDÍ:** `puntoDeEquilibrio`, `equilibrio`, `motivoSinEquilibrio`, `ventaQueCubre` y `prendasQueAparecieron` piden el
  `detalleGastos`, y `DejaSede` lo lleva siempre.
  - Olvidarlo ya no compila.
  - Si alguien lo fuerza con un `as`, recibe un error en vez de una cifra.
  - Un mes sin prendas que aparecieron lo dice con `[]`.
- **DESCARTÉ** dejarlo opcional y avisarlo en la documentación. La próxima fila armada a mano, como la del Taller, que también tiene
  sobrantes, podía olvidarlo sin que nada avisara.
- **SE ROMPE SI** alguien arma una fila con `as FilaER`, sin el detalle, y la pasa a la regla: la pantalla se cae en vez de mostrar una cifra
  más baja.
  - Al hacer el cambio pasó en dos pruebas de `equilibrio-mes-reglas.test.ts`, y se vio al correrlas.
  - En el código de producción no hay filas armadas con `as`. Las filas reales nacen con su detalle: el lector de la base pone `[]` si no
    viene nada, y la provisión de sueldos lo copia.
- **Cómo se verificó.**
  - Antes del cambio fallaron cuatro directivas `@ts-expect-error`, que `tsc` marcó sin usar.
  - También fallaron tres pruebas de `vitest`, que esperaban un error y recibían una cifra.
  - Después, 17 filas de prueba armadas a mano pasaron a decir `detalleGastos: []`, y la prueba de `prendasQueAparecieron` sin nada pasó
    a darle `[]`. El código de producción no cambió: todas sus llamadas ya lo pasaban.

### Una sola centena, hacia arriba (mismo día)

La nota de un mes cerrado redondeaba a la centena más cercana y decía céntimos («unos S/ 19,400.00»). La tarjeta de cada sede y el mes
entero redondeaban hacia arriba, así que en la misma pantalla la nota y la tarjeta podían diferir en 100. Peor: en un mes que pierde por
poco, la nota se contradecía. Si hacían falta 19,449 y se vendieron 19,420, decía «hacía falta vender unos S/ 19,400.00 y vendiste
S/ 19,420.00»: se vendió más de lo que «hacía falta» y aun así se perdió. Felipe, el mismo día: «Sí, hazlo aquí».

- **DECIDÍ:** una sola regla, `centenaQueAlcanza`, en `lib/resultados-reglas.ts`, junto a `puntoDeEquilibrio`.
  - Redondea a la centena de arriba: vender la cifra que se dice siempre alcanza.
  - La usan la nota de Ganancias y pérdidas, la tarjeta de cada sede (`ventaQueCubre`) y el mes entero (`ventaParaElMesEntero`). Las dos
    últimas tenían la misma cuenta escrita dos veces; la nota, una distinta.
  - La nota dice «unos S/ 19,500», sin céntimos, como el resto del ERP cuando dice «unos».
  - Cuenta en céntimos enteros, para que un monto justo en la centena no suba otra por el error de los decimales: 30,000 no se dice
    «S/ 30,100».
- **DESCARTÉ** llevar las tres a la centena más cercana: es la cifra que se toma como meta, y quedarse hasta 49 soles corto es perder.
- **SE ROMPE SI** una pantalla nueva redondea esa cifra a la centena por su cuenta, en vez de llamar a `centenaQueAlcanza`. Hoy no hay otra.
  El aviso del Resumen también va a la centena (sección «El aviso del Resumen», abajo), y «¿Qué pasa si…?» también (sección «¿Qué pasa si…?», abajo).
- **Cómo se verificó.**
  - Primero, un commit que no cambia ninguna cifra llevó a la regla las dos copias, la de la tarjeta y la del mes entero. Su prueba falló
    antes, porque la regla no existía.
  - Después, siete pruebas fallaron antes del cambio: la nota del mes que pierde por poco (decía 19,400.00 y debe decir 19,500), cinco notas
    que pasan de céntimos a soles y la de los decimales, que daba 30,100.
  - La tarjeta y el mes entero dan las mismas cifras que antes, salvo un monto justo en la centena.

### Una proporción chica se dice «menos de 1» (mismo día)

Un mes que pierde menos de medio punto de lo vendido decía «Perdiste en octubre: por cada S/ 100 que vendiste, faltaron S/ 0.», y la última
fila del informe decía «−0 %». La frase negaba la pérdida que la cifra mostraba en rojo. Pasaba lo mismo con una ganancia chica («te quedó
el 0 %») y con la tarjeta de «Ver más» («0 % de lo vendido»). Felipe, el mismo día: «Sí, hazlo aquí».

- **DECIDÍ:** lo que redondea a cero sin ser cero se dice «menos de 1».
  - La frase dice «faltaron menos de S/ 1» («faltan», en el mes en curso) y «te quedó menos del 1 %».
  - La columna «De lo vendido» y la tarjeta dicen «menos de 1 %». Es la regla que ya usaban el gasto por categoría («menos de 1 % de lo
    gastado», `parteDeLoGastado`) y el riel del plan de piso (`ocupadoEs`).
  - Vive en `pesoContra` (`lib/estados-informe.ts`), que también pesa las filas del Balance: allí una fila chica tampoco dice «0 %». La
    tarjeta de «Ver más» ya no tiene su propia cuenta: le pide el peso a `pesoContra`.
  - En la fila «Perdiste», «menos de 1 %» va sin «−»: el nombre y el rojo ya dicen que es pérdida, y «−menos de 1 %» no se lee.
  - Un cero de verdad sigue diciendo «0 %».
- **DESCARTÉ** un decimal cuando el entero da cero («−0.1 %», «faltaron S/ 0.07»). Así lo escribiría un contador, pero mezcla cifras con y
  sin decimales en la misma columna, y una pérdida de 0.04 % volvería a decir «0.0 %».
- **SE ROMPE SI** algo lee la columna de pesos como número, por ejemplo una exportación a Excel que la convierta: «menos de 1 %» no es un
  número. Hoy nadie la lee así: el informe solo la dibuja (`InformeEstado.tsx`), y la descarga para el contador arma sus propios archivos.
- **Cómo se verificó.**
  - Primero, un commit que no cambia nada de lo que se ve llevó a `pesoContra` el «−» de la fila «Perdiste» y la cuenta de la tarjeta. Lo
    cubren las pruebas que ya había («−49 %», «26 % de lo vendido»).
  - Después, cinco pruebas fallaron antes del cambio, en `lib/estados-ganancias.test.ts`: la frase de una pérdida chica (mes cerrado y mes
    en curso), la de una ganancia chica, la fila y la tarjeta de una pérdida chica, y las dos de `pesoContra`, con y sin signo.
  - En pantalla, con cifras inventadas (19,420 vendidos, 14.50 de pérdida o de ganancia), a 1024, 1440 y 375 px: «menos de 1 %» cabe en su
    columna sin partirse, y en el celular esa columna se esconde como antes.

### El aviso del Resumen, con la misma centena (mismo día)

El aviso del Resumen de una tienda que perdió decía la cifra al sol. Con las cifras de las pruebas: «Necesita vender S/ 24,763 al mes»,
donde la tarjeta de esa sede en Ganancias y pérdidas dice «S/ 24,800». Eran dos cifras para la misma pregunta, en dos pantallas que un
líder de equipo mira el mismo día. Felipe, el mismo día: «Sí, hazlo aquí».

- **DECIDÍ:** el aviso llama a `centenaQueAlcanza` después de convertir a la base que dice (con IGV, si hay lectura).
  - Dice «Necesita vender S/ 24,800 al mes», sin «unos», como la tarjeta: vender esa cifra alcanza.
  - Una prueba compara el aviso con la tarjeta (`ventaQueCubre`) para la misma fila, sin IGV y con IGV.
- **DESCARTÉ** que el aviso llame a `ventaQueCubre`. Daría la misma cifra por construcción, pero el aviso ya tiene su `equilibrio`, el que
  decide si hay cifra y en qué día del mes se cubre; con dos cuentas para la misma fila, una podría dar cifra y la otra no. La prueba que
  las compara da la misma garantía sin atar el Resumen a las reglas de Ganancias y pérdidas.
- **SE ROMPE SI** la tarjeta y el aviso dejan de partir de los mismos gastos. La tarjeta toma `margen − resultado` y el aviso, `gastos`.
  En la base son lo mismo, porque `fn_estado_resultados` arma el resultado como ventas − costo − fletes − mermas − gastos. Si un día el
  resultado restara algo que no está en `gastos`, la prueba de la misma cifra se pondría en rojo.
- **Lo que queda al sol:** la frase de «¿Qué pasa si…?» («necesitaría vender S/ 24,763 sin IGV para no perder»). Responde a otra pregunta,
  la del escenario que se mueve con las palancas, y habla sin IGV. Es la pantalla adonde lleva el botón «Probar escenario» del aviso.
  Se igualó el mismo día: sección siguiente.
- **Cómo se verificó.** Cuatro pruebas fallaron antes del cambio, en `lib/resumen-finanzas-reglas.test.ts`: las tres que fijaban la cifra
  al sol (24,763, y 29,220 dos veces; ahora 24,800 y 29,300) y la nueva, que compara con la tarjeta. Pasan las 231 pruebas de las cinco
  suites de reglas que dicen «cuánto hay que vender».

### «¿Qué pasa si…?», con la misma cifra y con IGV (mismo día)

La frase del simulador decía «necesitaría vender S/ 24,763 sin IGV para no perder» (cifras de las pruebas): al sol y sin IGV. A esa
pantalla lleva «Probar escenario» desde el aviso del Resumen, que dice S/ 29,300 con IGV. Felipe: «Sí, hazlo aquí» y, cuando supo que
decirla con IGV abría ADR-0624, «Con IGV».

- **DECIDÍ:** `utilidadConCambios` da `necesita` (la cifra y su rótulo) en lugar de `equilibrio`. Es `puntoDeEquilibrio` con las
  palancas, convertido con la tasa del IGV de la fila del mes (`ventaParaDecir`) y a la centena de arriba (`centenaQueAlcanza`).
  - Sin palancas, es la cifra de la tarjeta de su sede (`ventaQueCubre`). Una prueba lo compara sin IGV, con IGV y con lo de CLAURE:
    «S/ 24,800 sin IGV», «S/ 29,300 con IGV» y «S/ 29,300 con IGV y sin lo de CLAURE».
  - La página del Flujo le pasa el último mes con el IGV de sus ventas (ADR-0624, actualización del 2026-12-07). Si esa lectura falla,
    la frase dice «sin IGV».
  - La cifra exacta sin IGV sale de `UtilidadUnidad`: solo la frase la leía.
- **DESCARTÉ** armar una `FilaER` con las palancas para llamar a `ventaQueCubre`: el escenario mueve ventas, costos y gastos a la vez, y
  habría que inventar un `margen` y un `resultado` que cuadren. La prueba que compara las dos da la misma garantía. La tasa del IGV sale
  del mes y no de las palancas porque vender más mueve el IGV en la misma proporción.
- **SE ROMPE SI** el escenario sin palancas deja de partir de los gastos de la tarjeta. El escenario arma el margen como ventas − costo −
  fletes − mermas y toma `gastos`; la tarjeta toma `margen − resultado`. En `fn_estado_resultados` son lo mismo: el margen es ventas −
  costo − fletes − mermas, y el resultado, margen − gastos. Si eso cambia en la base, la prueba no lo ve, porque arma sus filas a mano.
- **Lo que se pierde:** la cifra al sol mientras se mueve el alquiler. Con el margen de Lima en las pruebas (50 %), cada paso de S/ 50 del
  deslizador son S/ 99.90 de venta, así que la cifra cambia una centena por paso: en pantalla, un paso abajo la llevó de S/ 29,300 a
  S/ 29,200 con IGV. Con un margen más alto, algún paso la deja igual, pero «dejaría» o «perdería», justo antes, cambia en cada paso.
- **Cómo se verificó.**
  - Antes del cambio, una prueba falló en `lib/igv-ventas-uso.test.ts` (la página no leía el IGV) y tres en
    `lib/flujo-caja-reglas.test.ts`: la nueva, que pedía S/ 24,800 y recibió S/ 24,763, y las dos que leían la cifra exacta, ahora
    `necesita` (22,400 sin IGV y 26,400 con IGV con el alquiler a S/ 5,000; 25,200 con las prendas que aparecieron).
  - En pantalla, una página temporal que no se sube dibujó el `EscenariosPanel` real con las cifras de las pruebas, en los tres casos. Dice
    «Tienda LIM perdería S/ 2,484 al mes; necesitaría vender S/ 24,800 sin IGV para no perder.», con IGV «S/ 29,300 con IGV» y, con lo de
    CLAURE, «S/ 29,300 con IGV y sin lo de CLAURE». A 1440 px la frase más larga ocupa dos líneas en su caja y a 375 px, cuatro; la
    página no desborda y la consola no da errores.

### «Probar escenario» abre la tienda del aviso (mismo día)

El Resumen da un aviso por cada tienda que perdió el último mes, y todos llevaban al simulador con el mismo enlace, sin tienda. El
simulador arranca en la que más perdió. Con dos tiendas en pérdida, el aviso de la segunda abría las cifras de la primera: quien leía
«AQP perdió…» y apretaba «Probar escenario» veía a LIM. Le pasaba también a una cuenta de líder que miraba una sola sede en el
Resumen, si otra había perdido más. Felipe: «Sí, hazlo aquí».

- **DECIDÍ:** el aviso lleva su sede en la URL, con la misma clave con que Finanzas lleva la sede de una pantalla a otra (`?sede=`,
  `hrefEscenarios` en `lib/flujo-caja-reglas.ts`). La página del Flujo la lee con `sedeDeLaUrl`, y el simulador arranca en ella si es
  una de sus tiendas (`tiendaInicial`). Si no lo es («todas», «Empresa», una sede que no es tienda), arranca como antes, en la que más
  perdió. La cabecera del Flujo no cambia: sus cifras son de CAYLA entera y ya no nombraba la sede.
  - También arranca ahí quien llega al Flujo con una sede elegida en la barra de Finanzas, y quien abre un enlace guardado a la dirección
    vieja de Escenarios, que redirige con la sede.
- **DESCARTÉ:**
  - un parámetro propio (`?tienda=`), porque sería una segunda forma de decir la sede en Finanzas, y la barra no lo conocería
    (`lib/finanzas-telar-reglas.ts`: «una sola manera de decir qué sede»);
  - la tienda dentro del ancla (`#y-si-<id>`), porque el ancla es el lugar que se abre, y el servidor no la ve: la tienda se elegiría
    después de dibujar.
- **SE ROMPE SI** la sede se cambia con la barra estando ya en el Flujo: el simulador no vuelve a arrancar y conserva la tienda que tenía
  hasta «Volver a como está». La sede pesa al abrir la página; después manda «¿Qué tienda?», el selector del propio simulador.
- **Cómo se verificó.**
  - Primero, sin cambiar ningún enlace, el que estaba escrito a mano en tres lugares (los dos avisos del Resumen y la caja del Resumen)
    pasó a salir de `hrefEscenarios`.
  - Antes del cambio fallaron tres pruebas. En `lib/flujo-caja-reglas.test.ts`, el enlace con una tienda salía sin `?sede=`, y el
    simulador arrancaba en la que peor le fue aunque la URL pidiera otra. En `lib/resumen-finanzas-reglas.test.ts`, la prueba que hace
    perder también a AQP vio que su aviso abría el simulador en LIM.
  - En pantalla, una página temporal que no se sube dibujó el bloque de avisos real (`ResumenDecidir`) con dos tiendas en pérdida y el
    `EscenariosPanel` real, con las cifras de las pruebas. Los dos «Probar escenario» llevan su sede. Con la de AQP, el simulador arranca
    en «Tienda AQP» y dice «necesitaría vender S/ 34,200 sin IGV», la cifra de su aviso. Con «Empresa», con una sede que no es tienda o
    con la de LIM, arranca en LIM. A 375 px arranca igual y la página no desborda. La consola solo da el 503 de `/api/finanzas/te-toca`,
    porque esa página no tiene base.
