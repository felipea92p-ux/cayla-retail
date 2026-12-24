# Formidable · Catálogo ▸ Editar producto ▸ Precios, en una terminal (`/productos/[id]/editar`)

- **Fecha / SHA:** 2026-12-24 · sobre `1d1fbc970` · **Dispositivo que manda:** escritorio
- **Pregunta que debería resolver:** «¿A cuánto vendo esta prenda, este color o esta talla en mi tienda?» · **Protagonista:** el precio
- **Veredicto en una línea:** se hace a la primera y sin manual; sobra un precio en la cabecera de la sección.

## Prueba ciega
[Observado] Un agente (Sonnet) sin contexto, en el navegador local con datos inventados. Tarea: «La Blusa Emma de color negro ahora se vende a 89.90 en nuestra tienda. La beige se queda como está».

| Medida | Resultado |
|---|---|
| Lectura de 5 s | correcta: la ficha de la prenda, y que seguía ir a «Precios» |
| Primer intento | sí, sin retroceder ni pedir ayuda |
| Pasos | 6 clics y 1 campo, el mínimo |
| Dudas | 2: «Precio de la prenda S/ 79.90» a la derecha tras cambiar el negro; y «S/ 79.90 · S/ 79.90–89.90 en Lima» en la cabecera |
| Palabras | «variantes» y «terminal», bien interpretadas; «Pendiente de revisión», no |
| Errores evitables | ninguno |

Real: sin probar. Sin escéptico: cada hallazgo se contrastó con el código o con la medición.

## Notas (0–10)
| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 9 | [Observado] ciega a la primera; real sin probar |
| 2 Una pregunta, una respuesta | 8 | [Observado] eligió «Un color» sin dudar |
| 3 Simplicidad profunda | 8 | [Código] la persona no sabe que hay dos tablas de precio; ve a cuánto queda cada casilla |
| 4 Lenguaje de tienda | 8 | [Observado] «variantes» se entiende, pero no es palabra de tienda |
| 5 Contenido primero | 8 | [Medido] una línea y el selector sobre la tabla |
| 6 Lo difícil, a un toque | 8 | [Código] la hoja dice «Negro S/ 79.90 → S/ 89.90» antes de guardar |
| 7 Perdonar antes que preguntar | 9 | [Medido] nada se guarda sin la hoja; «Descartar» tiene «Deshacer» |
| 8 Quitar antes de agregar | 7 | [Observado] sobra el precio de la prenda en la cabecera de una terminal |
| 9 De punta a punta | 8 | [Medido] red cortada, respuesta perdida, sesión cerrada y 375 px |
| **Leyes** | **8,1** | |
| **Oficio visual** | **8** | [Medido] ver `docs/milimetro/auditorias/2026-12-24-precio-de-un-color.md` |

## Los 3 cambios de mayor impacto
1. **Hecho.** El mensaje de lo que cambia, pegado a la tabla (antes, bajo «¿Qué tiene esta prenda?»). Leyes 1 y 9.
2. **Espera a Felipe.** En una terminal, que la cabecera diga solo lo que cobra su tienda: «6 variantes activas, S/ 79.90–89.90 en Lima», sin el precio de la prenda delante. Ley 8. Decide Felipe: él pidió ver los dos (2026-10-10).
3. **Espera a Felipe.** Si la prenda ya tiene colores a otro precio, que el selector abra en «Un color» y no en «Todo»: escribir en «Todo» los iguala, y hoy solo lo avisa una nota. Ley 7. Decide Felipe: es dinero.

## Lo que sobra (ley 8)
El precio de la prenda en la cabecera de una terminal (cambio 2).

## Lo que no pediste y importa más
El panel de la derecha dice «Precio de la prenda» aunque la tienda venda a otro. Es de antes; confunde más ahora que un color puede valer distinto.

## Antes de decir «listo»
- Concurrencia: dos cuentas con el mismo color a la vez se atienden una después de la otra; gana la última y nunca quedan dos precios vigentes. Quien guardó primero no se entera.
- Caída externa: con la red cortada avisa y no pierde lo escrito; si la respuesta se perdió, relee y la tabla dice si ya estaba guardado.
- Persona sin contexto: la ciega lo respondió.

## Historial
| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-12-24 | `1d1fbc970` + esta rama | 8,1 | 8 | el 1 |
