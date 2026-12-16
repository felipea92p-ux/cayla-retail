# Formidable · Inventario ▸ Traslados ▸ Guía de remisión (`/inventario/traslados/guia-de-remision/[id]` y su hoja «Emitir guía de remisión»)

- **Fecha / SHA:** 2026-12-15 · `0a75c575c` · **Dispositivo que manda:** escritorio (Mac mini); a 375 px se adapta.
- **Pregunta que debería resolver (1 frase):** «¿Ya tengo el papel de SUNAT para mandar con la caja, y qué dice SUNAT?» · **Protagonista:** el papel de la guía (el comprobante legal de la caja).
- **Veredicto en una línea:** «Se entiende en 5 s y se emite en 2 clics con todo prellenado; le falta que lo que sigue de verdad, *imprimir*, sea el botón principal, y que el papel no te saque del sistema.»
- **Qué no se probó:** una colaboradora real (**ciega: pasa · real: sin probar**; la cuenta del ciego fue la del admin porque el seed local no trae a nadie del Taller) y el PDF de SUNAT real (el sandbox sí lo sirvió el 2026-12-15, con T001-3, pero la prueba de uso corrió contra un Lucode falso que no servía PDF).

## Notas (0–10)

| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 8 | [Observado] ciega (Sonnet, navegador local): a los 5 s dijo «la hoja de la Guía de remisión del traslado 1285 … lo que sigue es tocar el botón oscuro "Emitir guía de remisión"», que es lo real; emitió con 2 clics sin cambiar nada porque todo venía prellenado · real: sin probar (la ley 1 no pasa de 8 sin ella) |
| 2 Una pregunta, una respuesta | 7 | [Medido] ya aceptada, la fila tiene 3 botones secundarios iguales (PDF, XML, Constancia) y la acción que toca, imprimir, no se llama así · [Observado] «no hay un botón que diga "Imprimir"» |
| 3 Simplicidad profunda | 8 | [Observado] «todo tenía un visto verde y abajo decía "Todo listo para emitir"»; el estado de SUNAT es un chip, no un código |
| 4 Lenguaje de tienda | 6 | [Observado] 8 dudas, 4 de palabras: «XML», «Constancia de SUNAT», «Ambiente: De prueba (sin valor legal)», «Eres admin. Guardas a tu nombre, sin autorización.» (esta última es de la pieza compartida del responsable) |
| 5 Contenido primero | 8 | [Medido] el protagonista (la guía, su número, quién transporta, peso, bultos, qué prendas) ocupa la pantalla; el marco no compite |
| 6 Lo difícil, a un toque | 7 | [Observado] «Enviada, SUNAT aún no contesta»: «no supe si era un fallo o algo normal»; el aviso que lo explica se va solo |
| 7 Perdonar antes que preguntar | 6 | [Medido] «Preguntar a SUNAT cómo va» (una consulta) abre una hoja de confirmación que dice «Lo que llega a SUNAT no se deshace»; es falso para una consulta. La firma de la hoja sí es del contrato del ERP (ADR-0161) |
| 8 Quitar antes de agregar | 6 | [Opinión + escéptico] XML y Constancia son del contador y están a la vista con el mismo peso que el PDF; en Comprobantes ya van bajo «Para el contador» |
| 9 De punta a punta | 8 | [Medido] vacío, Lucode caído, respuesta perdida, dos pestañas, 375 px y oscuro probados (`/chaos`, `/milimetro`); [Observado] el PDF sacó a la persona del sistema |
| **Leyes (promedio)** | **7,1** | Ninguna ley bajo 5 |
| **Oficio visual** | **8** | [Medido] `medir-oficio.js` a 1440, 1024 y 375: 3 a 4 de 8 fallan, **todas del marco común** (menú «Cambios», «Cerrar menú», «Cerrar sesión», radios y alturas del menú) salvo dos blancos de puntero: «Es otra empresa» (21 px de alto) y el botón del calendario (20×20), que son piezas del sistema (`btn-enlace`, `CampoFecha`) exentas por WCAG 2.5.8 y que con el dedo suben a 44 px. [Medido] `/milimetro`: 0 apagados, 0 sin anillo de foco, 0 textos bajo 4.5:1 en claro y oscuro |

## Los 3 cambios de mayor impacto

Todos son presentación o lenguaje: **esperan tu OK** (candado 1). El primero además toca el papel de SUNAT (candado 2), así que lo decides tú.

1. **El papel se imprime, y no te saca del sistema.** Antes: tres botones iguales «Ver el PDF» (con flecha), «XML» y «Constancia de SUNAT», los tres en la misma pestaña. Después: **«Imprimir la guía»** (`<BotonImprimir href={pdf} nuevaPestana>`) como botón principal **solo cuando la guía está aceptada y no es de sandbox**; en cualquier otro estado, secundario o ausente (ver «Lo que no pediste»); y «XML» y «Constancia de SUNAT» en una línea tenue «Para el contador:», como ya está en Comprobantes (`OpcionesComprobante.tsx:195-209`), todos con `target="_blank"`. Arregla: leyes 2, 8, 9 y 4. Se verifica: la prueba ciega vuelve a pedir «deja el papel listo e imprímelo» y no sale del ERP; `lib/guias.test.ts` (hay que actualizar la guía interactiva y su huella en el mismo PR). Esfuerzo: M. **Decide Felipe**: amplía lo que significa `href` en `<BotonImprimir>` (la pieza dice «lleva a la pantalla que imprime») y toca el papel de SUNAT.
2. **La hoja de «Preguntar» dice la verdad.** Antes: «Elige quién lo hace. Lo que llega a SUNAT no se deshace.» también al solo preguntar, y los botones de la pantalla dicen «Guardando…» mientras preguntan. Después: «Elige quién consulta. SUNAT no recibe nada nuevo.» solo para `preguntar` (el mismo patrón que ya usa Comprobantes, `ComprobantesPanel.tsx:294-296`; «Enviar» conserva el suyo) y `textoCargando="Preguntando…"` / `"Enviando…"`. La hoja **no se quita**: pide el responsable porque la consulta guarda el estado (ADR-0161). Arregla: leyes 4 y 7. Se verifica: leer la hoja en los dos casos y mirar el botón mientras corre. Esfuerzo: S.
3. **«Enviada, SUNAT aún no contesta» dice que es normal esperar.** Antes: solo el aviso de esquina (que se va solo). Después: un `title`/«?» en el chip («Lucode la recibió; SUNAT suele contestar en segundos. Pregúntale con el botón.»), sin alargar el chip («Poco texto a la vista»). Arregla: ley 6. Esfuerzo: S.

## Lo que sobra (ley 8)
- «XML» y «Constancia de SUNAT» a la vista con el mismo peso que el PDF: las usa el contador o una auditoría, no quien manda la caja. **Rebajar, no quitar.**
- La línea «El papel de SUNAT que va con la caja.» bajo el título de «sin guía» repite lo que el botón y la cabecera ya dicen; es una frase de 8 palabras y cabe, pero es lo primero que saldría si hubiera que cortar algo.

## Lo que no pediste y importa más
**El botón del PDF sale con cualquier estado y cualquier ambiente** (`GuiaDelTraslado.tsx:143` lo dibuja si existe `pdf_url`; `transmitir-guia.ts:128-129` la guarda con cualquier resultado). Hoy solo muestra un PDF. Si pasa a ser «Imprimir la guía» (cambio 1), la pantalla invitaría a imprimir y mandar con la caja una guía **rechazada, sin aceptar o de sandbox** (sin valor legal), con la única advertencia en un dato chico. Por eso el botón principal va solo con `aceptado` y fuera de sandbox. (Hallazgo del escéptico; no se pudo comprobar si Lucode entrega PDF en `enviado` o `rechazado`.)

## Lista aparte (no se ejecuta)
- «Eres admin. Guardas a tu nombre, sin autorización.» confunde a quien no es admin de sistemas: viene de `<ComboResponsable>` (pieza compartida de todo el ERP, `ComboResponsable.tsx:133-139`); si se cambia, se cambia allá y en Dynamic.
- Los blancos de «Es otra empresa» (21 px) y del botón del calendario (20×20) están bajo los 24 px de «con mouse alcanza con 24» que escribe `tacto.css`, y ningún candado lo vigila (`tacto:medir` solo mide 44 con táctil). Cualquier ajuste va en `.btn-enlace` o `CampoFecha` (`components/ui/`, que Dynamic mira), no en esta pantalla.
- Una colaboradora que no sea admin: la prueba con alguien del Taller (la cuenta del ciego fue la del admin).

## Prueba ciega
Agente Sonnet, navegador local, datos inventados, **sin leer el repo** (solo las herramientas del navegador y una pestaña ya dentro del sistema). Tarea: «Hoy el Taller manda una caja a la tienda de Trujillo con Marvisur (traslado 1285). Deja el papel de SUNAT listo desde el sistema y dime si ya se puede imprimir y qué dice SUNAT.» El informe trajo las seis medidas.

| Medida | Resultado | Pasa si |
|---|---|---|
| Lectura de 5 s | Correcta: «la hoja de la Guía de remisión del traslado 1285 … sigue tocar el botón oscuro "Emitir guía de remisión"» | coincide ✓ |
| Primer intento | **Emitió y preguntó a SUNAT sin ayuda.** «A medias» en lo de imprimir: «Ver el PDF» dio 404 dos veces (**ese 404 es del Lucode falso, que no servía `/pdf/`; ya está arreglado en `scripts/pruebas/lucode_falso.mjs`, no es defecto de la pantalla**) y no encontró «Imprimir» | sí ✗ (por la herramienta de pruebas) |
| Pasos | 6 clics, 1 deslizada y 2 «atrás» = 9 acciones; el mínimo eran 5 clics (Emitir, Emitir y enviar, Preguntar, Preguntar en la hoja, el papel) | mínimo + 1 ✗ (los 2 «atrás» y 1 clic son del PDF) |
| Dudas | 8: «Es otra empresa», «Propuesto: 0.3 kg. Pésala si puedes.», «Bultos», «Eres admin. Guardas a tu nombre, sin autorización.», «Elige quién lo hace.» (sin nada que elegir), «Guardando…» al preguntar, «Enviada, SUNAT aún no contesta», «De prueba (sin valor legal)» y «Ver el PDF» ≠ imprimir | cada una es un hallazgo de ley 3, 4 o 9 |
| Palabras no entendidas | «Ambiente: De prueba (sin valor legal)», «Admin» y «sin autorización», «XML», «Constancia de SUNAT», «Lucode falso» (solo del entorno) | cero ✗ |
| Errores evitables | 3: «Ver el PDF» ×2 (entorno), «Guardando…», «Elige quién lo hace» sin opción | cero ✗ |

## Veredictos del escéptico (ningún hallazgo entra sin él)

| Hallazgo | Veredicto |
|---|---|
| H1 «Ver el PDF» (y XML y Constancia) abren en la misma pestaña | **CONFIRMADO**: `BotonVer` → `BotonEnlace` (`<Link>` sin `target`); Comprobantes abre los mismos documentos con `target="_blank"` |
| H2 falta «Imprimir» | **MATIZADO**: la necesidad es real (la propia guía interactiva dice «imprime el PDF, pégalo en la caja»); `BotonImprimir href nuevaPestana` sirve, pero estira lo que la pieza dice de `href` → lo decide Felipe; primario solo con `aceptado` |
| H3 el subtítulo de la hoja de «Preguntar» | **CONFIRMADO** el texto; **REFUTADO** quitar la hoja (la consulta guarda el estado y firma, ADR-0161) |
| H4 «Guardando…» | **CONFIRMADO**, con la ubicación corregida: sale en los botones de la pantalla, no en la hoja |
| H5 «Enviada, SUNAT aún no contesta» | **MATIZADO** (menor): el chip ya es informativo y hay un botón a la vista; basta un «?» |
| H6 «De prueba (sin valor legal)» | **REFUTADO** como defecto: solo sale en sandbox; en producción no |
| H7 cuatro botones de peso parecido | **CONFIRMADO con matices**: son 3 secundarios iguales + 1 negro; rebajar XML y Constancia como en Comprobantes |
| H8 blancos de 21 y 20 px | **MATIZADO**: piezas del sistema, exentas por WCAG 2.5.8; no se corrigen aquí |

## Antes de decir «listo»
- **Concurrencia:** `/chaos` NAV-05 y CON-11: dos pestañas con la misma guía y pesos distintos (la segunda ahora lee «La guía T001-4 ya había salido. Salió con 0.3 kg y 1 bulto, no con lo que escribiste»); tres pedidos a la vez, números sin repetir ni saltar.
- **Caída externa:** RS-06 y RS-03: Lucode caído deja la guía pendiente con su motivo y se reenvía con el mismo número; la respuesta perdida se corrige sola al volver la base.
- **Persona sin contexto:** la ciega lo respondió (emite sola, prellenado); **real: sin probar.**

## Historial
| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-12-15 | `0a75c575c` | 7,1 | 8 | ninguno todavía: los 3 cambios esperan el OK de Felipe |
| 2026-12-16 | (este PR) | sin volver a calificar | 8 | los 3, con el OK de Felipe: «Imprimir la guía» en otra pestaña solo si está aceptada (negro si es real) y XML y constancia «para el contador»; la hoja de «Preguntar» dice que SUNAT no recibe nada nuevo y el botón dice «Preguntando…»; «?» en «Enviada». Además: el aviso de resultado ya se lee (duraba un instante). Captura antes/después: la de «antes» es la del 2026-12-15 en `docs/milimetro/auditorias/capturas/` |
