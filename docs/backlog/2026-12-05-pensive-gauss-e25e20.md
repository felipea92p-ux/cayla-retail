## 📐 El cuadro por sede de Estados financieros entra a 1440 px (2026-12-05), rama `claude/pensive-gauss-e25e20`, ADR-0611 (actualización 2026-12-05)

**Hecho.** En «Ganancias y pérdidas ▸ Ver más», el concepto y la nota bajo una cifra se parten en líneas, las cifras no, y «% de la venta» va
una vez. Las celdas se alinean por su primera línea, sin el mínimo de 860 px del spike. A 1440 px la tabla mide lo mismo que su caja, con los
datos locales y con los de producción simulados, incluso con «Comparar» y «Venta interna». La auditoría al milímetro está en
`docs/milimetro/auditorias/2026-12-05-finanzas-cuadro-por-sede.md`. No se construyó nada de lo que sigue.

**Pendiente:**

1. **CAYLA fija a la derecha cuando el cuadro se desliza.** A 1024 px, con el lateral abierto, la caja mide 626 px y el cuadro mide 663 (datos
   locales) u 833 (producción). En el teléfono pasa lo mismo. Desde 1280 px ya entra (medido a 1280 y 1366 con producción). Hoy se queda fijo
   el concepto, y CAYLA, la última columna, queda fuera hasta deslizar. Propuesta: con la caja bajo 900 px,
   `.fin-eerr-cons` también lleva `position: sticky; right: 0` con fondo macizo, como el concepto. Se mide a 1024, 1280 y 375 px. Decide
   Felipe, porque cambia qué se ve primero en el teléfono.
2. **Un nombre más corto para la cuenta 6392.** «Comisiones de máquinas, estimadas (se ajustan al depositar)» tiene 59 letras y es el concepto que
   más líneas ocupa: 2 a 1440 px con producción, 3 con «Comparar» y «Venta interna», 5 en el teléfono. El cuadro puede mostrar
   «Comisiones de máquinas (estimadas)» desde `NOMBRE_GASTO` (`apps/web/lib/resultados-reglas.ts:162`) sin tocar `retail.cuentas`, y «se
   ajustan al depositar» iría en «de dónde sale». Es texto de un estado financiero: decide Felipe.
3. **Una octava columna de cifras vuelve a deslizar el cuadro a 1440 px.** Pasaría con una cuarta tienda y «Venta interna» y «Comparar» a la
   vista: 11rem más 8 × ~115 px suman unos 1100 px. Como la caja mide más de 900 px, el concepto no quedaría fijo. Si llega una cuarta tienda,
   se resuelve junto con el punto 1: fijar el concepto y CAYLA cuando la tabla se desliza, en cualquier ancho, y no solo bajo 900 px.
4. **53 textos en café (`taupe`) quedan en `apps/web/app/estilos/finanzas.css`** («El café no es texto», ADR-0694). Aquí solo se cambiaron
   los 6 de las reglas que se tocaron. Se migran pantalla por pantalla, midiendo el contraste en claro y en oscuro.
