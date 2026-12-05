## 📐 El cuadro por sede de Estados financieros entra a 1440 px (2026-12-05), rama `claude/pensive-gauss-e25e20`, ADR-0611 (actualizaciones 2026-12-05 y 2026-12-05 b)

**Hecho.** En «Ganancias y pérdidas ▸ Ver más», el concepto y la nota bajo una cifra se parten en líneas, las cifras no, y «% de la venta» va
una vez. Las celdas se alinean por su primera línea, sin el mínimo de 860 px del spike. A 1440 px la tabla mide lo mismo que su caja, con los
datos locales y con los de producción simulados, incluso con «Comparar» y «Venta interna». La auditoría al milímetro está en
`docs/milimetro/auditorias/2026-12-05-finanzas-cuadro-por-sede.md`. Después, el mismo día (Felipe: «Sí, deja CAYLA fija en este PR»): cuando
el cuadro se desliza con la caja de 480 a 899 px (a 1024 px con el lateral abierto, por ejemplo), CAYLA se queda fija a la derecha, y el foco
con Tab ya no queda debajo de una columna fija. No se construyó nada de lo que sigue.

**Pendiente:**

1. **CAYLA en el teléfono: decide Felipe.** Felipe dijo que sí a fijarla también ahí, y no se hizo. En el teléfono la caja mide de 301 a
   356 px: con el concepto (152 px) y CAYLA (112 a 160 px) fijos, entre los dos quedaban de −11 a 69 px, y la columna de cifras más angosta
   mide 106. Con los datos de producción a 375 px, ninguna sede se veía nunca (captura 16 de la auditoría). Hoy CAYLA queda al final y se ve
   al deslizar. Si la quiere a la vista sin deslizar, hay dos salidas: fijarla igual, y las sedes pasan por debajo sin poder leerse; o ponerla
   de segunda columna solo en el teléfono, y el orden del estado financiero cambia de un aparato a otro. Recomendado: dejarla como está.
2. **Un nombre más corto para la cuenta 6392.** «Comisiones de máquinas, estimadas (se ajustan al depositar)» tiene 59 letras y es el concepto que
   más líneas ocupa: 2 a 1440 px con producción, 3 con «Comparar» y «Venta interna», 5 en el teléfono. El cuadro puede mostrar
   «Comisiones de máquinas (estimadas)» desde `NOMBRE_GASTO` (`apps/web/lib/resultados-reglas.ts:162`) sin tocar `retail.cuentas`, y «se
   ajustan al depositar» iría en «de dónde sale». Es texto de un estado financiero: decide Felipe.
3. **Una octava columna de cifras vuelve a deslizar el cuadro a 1440 px.** Pasaría con una cuarta tienda y «Venta interna» y «Comparar» a la
   vista: 11rem más 8 × ~115 px suman unos 1100 px. Como la caja mide más de 900 px, ni el concepto ni CAYLA quedarían fijos. Si llega una cuarta
   tienda, se fijan cuando la tabla se desliza, en cualquier ancho: hay que preguntarle a la tabla si se desliza, no solo cuánto mide su caja.
4. **53 textos en café (`taupe`) quedan en `apps/web/app/estilos/finanzas.css`** («El café no es texto», ADR-0694). Aquí solo se cambiaron
   los 6 de las reglas que se tocaron. Se migran pantalla por pantalla, midiendo el contraste en claro y en oscuro.
5. **El subtítulo de cada columna separa con «·»** («suma de todo · cerrado» bajo CAYLA, `EstadoResultadosPanel.tsx`, el `.join(" · ")` del
   encabezado). «Separar sin punto» (ADR-0716) lo pide con estructura: «suma de todo (cerrado)», por ejemplo. Se arregla cuando Felipe sume
   Finanzas a la lista de módulos limpios de `lib/sin-punto-medio.test.ts`.
