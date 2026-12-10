# Formidable · Producción ▸ Órdenes: las prendas que volvieron con falla   (`/produccion/ordenes`, hoja «Prendas con falla»)

- **Fecha / SHA:** 2026-12-07 · `d00c24c4b` (rama `claude/business-units-empresa-40d327`, ADR-0734, actividad 3d) · **Dispositivo que manda:**
  375 px, porque la gente del Taller usa el celular y no conoce el sistema. A 1440 y 1024 px se midió igual.
- **Pregunta que debería resolver:** «¿qué hago con cada prenda que volvió con falla?» · **Protagonista:** la prenda.
- **Veredicto en una línea:** se entiende en 5 s y se resuelve en 3 toques, sin errores. Le falta decir que se guardó: con las animaciones
  apagadas, el aviso de éxito se borra antes de verse. Y le falta aclarar qué hacer con dos prendas iguales.
- **Entorno:**
  - base local desechable (Postgres 17 + PostgREST) y el ERP en `localhost:3010`, con la cuenta líder del seed;
  - 3 prendas inventadas en cuarentena: dos blusas iguales de la misma caja y una de otra caja;
  - lo que guardaron la ciega y mis repeticiones se deshizo con la foto `verif-3d`, y la comparación dio idéntica.
- **Escala:** 1 agente (la ciega, con Sonnet), sin escéptico. Cada hallazgo se contrastó con el código y el DOM: los que cayeron están en
  «Refutados».

## Notas (0–10)

| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 7 | [Observado] La ciega leyó bien a los 5 s, lo hizo al primer intento, con 3 toques (el mínimo) y 0 errores. Dudó entre «1 de 2» y «2 de 2», y no vio que se guardó. Real: sin probar (tope 8). |
| 2 Una pregunta, una respuesta | 8 | [Medido] El título es la pregunta y cada fila trae sus dos respuestas. [Opinión] «Se arregló» va en negro en cada fila, así que con 3 prendas hay 3 botones negros, uno por decisión. |
| 3 Simplicidad profunda | 9 | [Medido] La cuarentena no se muestra como un estado: se dice «volvió con falla». El costo se traduce a una frase solo al dar de baja: «Sale del Taller como pérdida de S/ 23.76» (`lib/fallas-del-taller-reglas.ts:194`). |
| 4 Lenguaje de tienda | 8 | [Observado] Se entendieron «Dar de baja», «1 de 2» y «Admin · queda a tu nombre». Pero «1 de 2», con su ícono de caja, hubo que interpretarlo y trajo la única duda real. La chapa del responsable lleva «·» (pieza compartida, ADR-0716). |
| 5 Contenido primero | 9 | [Medido] Cada fila empieza por la miniatura de la prenda y su nombre. La falla va debajo y la línea de datos al final. |
| 6 Lo difícil, a un toque | 9 | [Medido] La cifra de la pérdida no está en la lista: aparece en la confirmación, y solo para quien ve costos (decisión 42). [Opinión] No hay nada que pida un «¿Por qué?». |
| 7 Perdonar antes que preguntar | 9 | [Medido] Los dos desenlaces mueven stock y se confirman. Solo «Dar de baja» lleva `AvisoNoSeDeshace`. Nada es optimista: la fila se va cuando la base responde. |
| 8 Quitar antes de agregar | 8 | [Observado] «1 de 2» no ayuda a decidir cuando las dos prendas son iguales (ver «Lo que sobra»). |
| 9 De punta a punta | 6 | [Observado] La ciega no vio ningún mensaje de éxito. [Medido] Con las animaciones apagadas (lo de fábrica, ADR-0625), el aviso se borra en el mismo instante si la base responde en menos de 200 ms y le sigue `router.refresh()`. Con las animaciones encendidas se queda a la vista (unos 6 s). Sí están el vacío («Listo: no queda ninguna por decidir»), el error de lectura (`Aviso tono="info"`) y la respuesta incierta. |
| **Leyes (promedio)** | **8,1** | La más baja es la ley 9, con 6. |
| **Oficio visual** | **9** | [Medido] 0 fallas propias en las 8 comprobaciones, a 1440, 1024 y 375 px, en la hoja y en las dos confirmaciones. Lo que marcó el medidor se refutó (abajo). Queda sin cerrar el contraste en oscuro de la chapa compartida del responsable. |

**Oficio en detalle.** Se midió con `medir-oficio.js`, acotado a cada hoja (sin el marco de la página).
- Contraste: 0 fallas. Texto mínimo: 13 px.
- Tamaños de letra: 13, 14 y 16, más el título (27 px en escritorio, 25 a 375).
- Con mouse, 0 blancos bajo el mínimo. Con el dedo, los botones de cada fila miden 44 px de alto y van a lo ancho.
- Un solo botón negro por confirmación. Alturas parejas por fila.
- Radios de la escala de ADR-0698: 10, 14 y la píldora.

Teclado [Observado en `/focus`]: Tab va en orden de pantalla. Esc cierra la confirmación, y el foco vuelve al botón que la abrió.

**Refutados** (falsos positivos del medidor, contrastados con el código):
- «3 rojos» en la hoja: son los «Dar de baja» de cada fila, en `btn-peligro`. Es la pieza decidida «Lo peligroso» (`.claude/rules/unificar.md`):
  lo que abre la confirmación de algo que no se deshace va en gota con letra roja.
- «2 bordes casi alineados» (536/537 y 648/649 px, a 1440 y 1024): son los botones de una fila contra los datos de la fila de arriba, que no
  tienen por qué alinearse. A 375 px, 0.
- «4 radios distintos» en la confirmación: son 3 (10, 14 y la píldora). El medidor cuenta la píldora dos veces (`999px` y `1.67772e+07px`).
- «Blanco bajo el mínimo» a 375 px: el campo de la nota mide 42 px por dentro, pero su caja (`caja-campo`) mide 44 con el borde, y la
  etiqueta está ligada al campo.

## Los 3 cambios de mayor impacto

1. **Que se vea que se guardó, también con las animaciones apagadas.**
   - **Antes:** con las animaciones apagadas (lo de fábrica para todos, ADR-0625), el aviso se marca como visto al aparecer
     (`apps/web/components/ui/Avisos.tsx:462`). Después, el refresco enciende la espera, y la espera retira lo ya visto (`Avisos.tsx:212-213` y
     `:291`, `apps/web/lib/avisos-reglas.ts:54`). Si la base respondió en menos de 200 ms, «Prenda dada de baja» nunca se ve. Lo mismo le
     pasa al aviso de que otra persona ya la resolvió.
   - **Después:** un aviso cuenta como visto recién cuando estuvo a la vista un tiempo mínimo, como en la entrada animada. La espera no lo
     retira antes.
   - **Leyes:** 9 y 1.
   - **Cómo se verifica:** una prueba en `lib/avisos-reglas.test.ts` que hoy falla, y el navegador con `data-movimiento` en «quieto» y en
     «vivo».
   - **Esfuerzo:** S.
   - **Quién decide:** Felipe (es presentación). Es una pieza compartida de `components/ui/`, que Dynamic también mira, así que va en su
     propia sesión y no en esta rama; la tarjeta ya está propuesta. Descarté arreglarlo solo en esta hoja: las demás pantallas que avisan y
     refrescan quedarían igual.
2. **Dos prendas iguales, una sola fila.**
   - **Antes:** dos filas idénticas («Blusa Emma, negro, talla M», con «Descosido (costura abierta en la manga)» y «Tienda Lima») que solo
     se distinguen por «1 de 2» y «2 de 2». La ciega: «No supe cuál correspondía a mi blusa. Elegí la primera».
   - **Después:** las prendas con la misma talla y color, la misma falla, la misma tienda y la misma caja van en una fila que dice
     «2 iguales». Sus botones resuelven una, y la otra queda en la misma fila. «1 de 2» desaparece. Si cada una tiene una falla distinta,
     siguen en filas separadas, porque la falla ya las distingue.
   - **Leyes:** 1, 4 y 8.
   - **Cómo se verifica:**
     - una prueba en `lib/fallas-del-taller-reglas.test.ts` con tres casos: agrupa las iguales, no agrupa si la falla es distinta y la fila
       que queda pasa a 1;
     - repetir la ciega con el mismo encargo.
   - **Esfuerzo:** M.
   - **Quién decide:** Felipe (es presentación). La base sigue resolviendo una prenda por vez, con su marca de intento.
3. **No hay un tercero con evidencia.** La ciega terminó en el mínimo de toques y sin errores. Su segunda duda («Dar de baja» frente a
   «Se arregló») la resolvió leyendo la confirmación, que es justo para lo que está. Lo que propondría sin evidencia va en «Lista aparte».

## Lo que sobra (ley 8)

- «1 de 2» con su ícono de caja, cuando las prendas de la caja son iguales. No ayuda a decidir y causó la única duda real de la ciega. Se va
  con el cambio 2. Si la caja trajo una sola prenda, ya no se muestra (`cualDeLaCaja`, `lib/fallas-del-taller-reglas.ts`).

## Lo que no pediste y importa más

El cambio 1 no es de esta hoja: **193 archivos** del ERP llaman a `avisar.exito` y también a `router.refresh()` [Medido, con grep]. Entre
todos tienen 295 avisos de éxito, aunque no todos van uno tras otro. Desde que las animaciones vienen apagadas (ADR-0625), cualquier
guardado rápido seguido de un refresco puede borrar su aviso. [Opinión] Quien no ve que se guardó lo intenta de nuevo o pregunta:
- donde hay marca de intento, como aquí, el segundo intento no duplica;
- donde no la hay, puede duplicar.

Es la tarjeta «Avisos: el de éxito se pierde con animaciones apagadas».

## Lista aparte (no se ejecuta)

1. La chapa del responsable dice «Admin · queda a tu nombre». El «·» va contra ADR-0716, y la chapa es de la pieza compartida
   `ComboResponsable` (`apps/web/components/ComboResponsable.tsx:125-127`). Tarjeta propuesta: «La chapa del responsable sin «·» y con
   contraste medido».
2. [Opinión] «Se arregló» va en negro en cada fila: con muchas prendas, muchos botones negros. La alternativa es la gota
   (`peso="secundario"`) en las filas y el negro solo en la confirmación. No se probó, y la ciega no lo notó.
3. [Opinión] La confirmación podría repetir la falla bajo el nombre («Descosido…»), para saber qué se confirma sin volver a la lista. Con el
   cambio 2 pesa menos.
4. [Observado] «Revisar» abre una hoja, y la ciega esperaba una pantalla nueva. No la frenó.
5. El medidor de oficio tiene dos falsos positivos (`.claude/skills/formidable/referencia/medir-oficio.js`): cuenta la píldora dos veces y
   marca como «casi alineados» bordes de filas distintas. Se corrige en la skill.
6. `node scripts/rendimiento/ui.mjs` marca `/produccion/ordenes` con:
   - cascada (3 `await` seguidos);
   - sin streaming;
   - peso de cliente (19 archivos, 5728 líneas);
   - modales fijos.

   Todo eso es heredado de main. La 3d sumó su lectura dentro del `Promise.all` que ya existía (`page.tsx:70` y `:91`), sin otra espera.

## Prueba ciega

Sonnet, sin el repo, solo con capturas, en el navegador local a 375 px y con datos inventados. El encargo: «Tienes en la mano una blusa negra,
talla M, que la tienda de Lima devolvió porque se le abrió la costura de la manga. Ya la revisaste y no tiene arreglo: anótalo en el
sistema.»

| Medida | Resultado |
|---|---|
| Lectura de 5 s | Coincide. Creyó que era la lista de órdenes de producción del Taller, y que el aviso «3 prendas volvieron con falla» con su botón «Revisar» era el lugar para ver las prendas devueltas. |
| Primer intento | Sí: «Revisar», «Dar de baja» en la fila, «Dar de baja» en la confirmación. |
| Pasos | 3 (mínimo 3). |
| Dudas | 2. La primera: «Había dos filas idénticas de "Blusa Emma, negro, talla M", marcadas "1 de 2" y "2 de 2". No supe cuál correspondía a mi blusa. Elegí la primera». La segunda: entre «Dar de baja» y «Se arregló», que resolvió al leer «No se puede deshacer» y la pérdida. |
| Palabras no entendidas | 0. Interpretó bien tres: «Dar de baja» («sacar la prenda del inventario porque ya no sirve»), «1 de 2» con su caja («hay dos unidades iguales con falla y esta es la primera») y «Admin · queda a tu nombre». |
| Errores evitables | 0. |

Lo que no hizo lo que esperaba:
- «Al confirmar la baja no vi ningún mensaje de éxito. La hoja se quedó abierta y la fila simplemente desapareció». Es el cambio 1.
- «Revisar» abrió una hoja encima, no una pantalla nueva.

## Antes de decir «listo»

- **Concurrencia.**
  - Si dos personas resuelven la misma prenda, la base la toma con candado. La segunda recibe «ya se resolvió», y la lista se vuelve a leer.
  - El mismo intento que llega dos veces, o desde dos toques en el mismo instante, recibe lo ya hecho: diez sesiones con la misma marca
    dejan un solo movimiento (`pnpm pruebas:cuarentena-del-taller`).
  - **Queda abierto:** la pérdida que muestra «Dar de baja» se lee al abrir la hoja (`fn_costo_en`, migración `20261207171000`, línea 458).
    Si mientras tanto cierra una orden del mismo modelo que entra al Taller, la baja se anota al costo nuevo y no al que se mostró. La
    salida sería que la confirmación mande el costo que vio y que la base la rechace si cambió («El costo cambió: ahora es S/ X»). Eso toca
    una RPC y dinero, así que es de Felipe.
- **Caída externa.** Aquí no hay más dependencia que la base.
  - Si la base no responde al confirmar, la confirmación dice que no se sabe si llegó y solo deja reenviar lo mismo, con la misma marca. No
    puede duplicar.
  - Si falla la lectura de la lista, sale un `Aviso tono="info"` y el resto de la pantalla sigue al día. La cuarentena vive en la base: una
    prenda con falla no se puede enviar aunque la pantalla no la muestre.
- **Persona sin contexto.** La ciega pasó: 5 s correcta, 3 toques, 0 errores. Con una colaboradora real del Taller está sin probar.

## Historial

| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-12-07 | `d00c24c4b` | 8,1 | 9 | — (el 1 va en su propia sesión; el 2 espera el OK de Felipe) |
| 2026-12-07 | `b031835a1` | sin volver a calificar | — | El 2, con el OK de Felipe: las prendas que se verían idénticas van en una fila «2 iguales» y «1 de 2» desaparece (`filasDeFallas`, `lib/fallas-del-taller-reglas.ts`). La caja no entra en la cuenta, porque la fila no la muestra: dos iguales de cajas distintas también se verían idénticas. La confirmación dice «¿Se arregló una de las 2?». Verificado a 375 px en la base local: resolver una deja la otra en su fila, sin «iguales», con el foco en su botón; la base anotó una sola prenda. La ciega, sin repetir. |
| 2026-12-07 | `ae8b6b87d` | sin volver a calificar | — | Fuera de los tres: la baja pide «A dónde va» (remate, por kilo, donación o destrucción), con las píldoras y la nota de las segundas (ADR-0734, decisión 43, OK de Felipe). Es un paso más en la baja, el primero que marca la guía; «Se arregló» no cambia. A 375 px: sin destino, el botón no manda nada y dice «Falta: A dónde va»; los cuatro ejemplos de la nota caben (222 de 299 px). El foco no salta a la primera píldora al tocar el botón: la guía solo lo lleva a cajas, combos, radios e interruptores (`components/alta-producto/useGuiaAlta.ts:97`), igual que en las segundas. La ciega, sin repetir. |
| 2026-12-07 | (este commit) | sin volver a calificar | — | Fuera de los tres: si la pérdida cambió desde que la confirmación la mostró, la base frena la baja (ADR-0734, decisión 44, OK de Felipe). La hoja se queda abierta con el destino y la nota, dice «La pérdida cambió a S/ 26.01 mientras mirabas. Revísala y vuelve a confirmar.» en su aviso de error y su línea pasa sola a la cifra nueva: la confirmación dice la prenda como la lista la tiene ahora (`eleccionViva`). Si la página ya se puso al día sola, la cifra nueva aparece antes de confirmar y no hay freno. Verificado a 375 px en la base local; la base no movió nada al frenar y anotó la segunda baja a S/ 26.01. La ciega, sin repetir. |
