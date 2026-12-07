## 📐 El cuadro por sede de Estados financieros entra a 1440 px (2026-12-05), rama `claude/pensive-gauss-e25e20`, ADR-0611 (actualizaciones 2026-12-05, 2026-12-05 b y 2026-12-07)

**Hecho.** En «Ganancias y pérdidas ▸ Ver más», el concepto y la nota bajo una cifra se parten en líneas, las cifras no, y «% de la venta» va
una vez. Las celdas se alinean por su primera línea, sin el mínimo de 860 px del spike. A 1440 px la tabla mide lo mismo que su caja, con los
datos locales y con los de producción simulados, incluso con «Comparar» y «Venta interna». La auditoría al milímetro está en
`docs/milimetro/auditorias/2026-12-05-finanzas-cuadro-por-sede.md`. Después, el mismo día (Felipe: «Sí, deja CAYLA fija en este PR»): cuando
el cuadro se desliza con la caja de 480 a 899 px (a 1024 px con el lateral abierto, por ejemplo), CAYLA se queda fija a la derecha, y el foco
con Tab ya no queda debajo de una columna fija. En el teléfono CAYLA no se fija: tapaba el concepto y ninguna sede se veía, y
Felipe, al verlo medido, dijo «Así está bien». El 2026-12-07 (Felipe: «Usa «Comisiones de máquinas (estimadas)» para la 6392»), el cuadro
nombra así la 6392 desde `NOMBRE_GASTO` y «de dónde sale» explica la estimación y su ajuste al depositar; `retail.cuentas` no cambió. A 1440
px el concepto ocupa una línea en vez de dos y en el teléfono, tres en vez de cinco. No se construyó nada de lo que sigue.

**Pendiente:**

1. **La 6392 queda lejos de la 639 en el resumen.** En el resumen de «Ganancias y pérdidas», `GRUPOS` (`apps/web/lib/ganamos-reglas.ts`) pone
   la 639 en «Publicidad, envíos y comisiones», y la 6392, que no está en ningún grupo, cae en «Otros gastos». Un lote vendido el 30 y
   depositado el 2 deja la estimación en «Otros gastos» de un mes; al mes siguiente, su reversa (en negativo) queda en «Otros gastos» y la
   comisión real, en «Publicidad, envíos y comisiones». El total cuadra, pero cada grupo cuenta otra historia y se compara contra su propio
   presupuesto. Juntarlas es sumar `"6392"` a la lista de la 639; cambia lo que dice el resumen y su presupuesto: decide Felipe.
2. **Dos nombres para la misma cuenta.** El cuadro nombra los gastos con `NOMBRE_GASTO` (`apps/web/lib/resultados-reglas.ts`); el resumen, con
   el nombre del plan de cuentas (`d.nombre` en `ganamos-reglas.ts`). La 6392 sale corta en el cuadro y larga en «Otros gastos»; la 639 es
   «Comisiones bancarias» en uno y «Otros servicios de terceros (bancarios)» en el otro. Una sola fuente de nombres para la pantalla lo
   resuelve, pero cambia textos del resumen: decide Felipe.
3. **Una octava columna de cifras vuelve a deslizar el cuadro a 1440 px.** Pasaría con una cuarta tienda y «Venta interna» y «Comparar» a la
   vista: 11rem más 8 × ~115 px suman unos 1100 px. Como la caja mide más de 900 px, ni el concepto ni CAYLA quedarían fijos. Si llega una cuarta
   tienda, se fijan cuando la tabla se desliza, en cualquier ancho: hay que preguntarle a la tabla si se desliza, no solo cuánto mide su caja.
4. **53 textos en café (`taupe`) quedan en `apps/web/app/estilos/finanzas.css`** («El café no es texto», ADR-0694). Aquí solo se cambiaron
   los 6 de las reglas que se tocaron. Se migran pantalla por pantalla, midiendo el contraste en claro y en oscuro.
5. **El subtítulo de cada columna separa con «·»** («suma de todo · cerrado» bajo CAYLA, `EstadoResultadosPanel.tsx`, el `.join(" · ")` del
   encabezado). «Separar sin punto» (ADR-0716) lo pide con estructura: «suma de todo (cerrado)», por ejemplo. Se arregla cuando Felipe sume
   Finanzas a la lista de módulos limpios de `lib/sin-punto-medio.test.ts`. El mismo «·» está en el título de «de dónde sale»
   («Comisiones de máquinas (estimadas) · CAYLA») y en cada grupo de sus líneas («… · 5 líneas»).
