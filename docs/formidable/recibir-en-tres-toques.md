# Formidable · Recibir en tres toques: la portada, la mesa y el cierre   (`/recibir`, `/recibir/envio/[id]`)

- **Fecha / rama:** 2026-12-30 · `claude/elastic-moser-8d46c6` (ADR-0781) · **Dispositivo que manda:** escritorio; se adapta a 375 px.
- **Pregunta que resuelve:** «Llegó una caja: ¿qué hay adentro, a cuánto y ya se puede vender?» · **Protagonista:** la prenda.
- **Veredicto en una línea:** «Alguien nuevo recibe una caja sola y a la primera; lo que la detenía ya no se mueve bajo el dedo.»
- **Antecedente:** [recibir-sin-aviso](recibir-sin-aviso.md) (2026-12-07): la misma tarea tomó 35 toques.
- **Cómo se midió:** prueba ciega (Sonnet, cuenta de la tienda, 1366 × 768, datos inventados); medidores de `/milimetro` a 1440 y 375 px en claro y oscuro
  ([auditoría](../milimetro/auditorias/2026-12-30-recibir-en-tres-toques.md)); `textos:cortados` en 8 anchos. Sin escéptico y sin pasada con una colaboradora real.

## La prueba ciega

«Llegó una caja sin aviso con cinco faldas de tres combinaciones, a S/ 22; mismo precio. Regístralas y termina el envío.» **Terminó a la primera, sin ayuda, sin volver atrás: 19 toques y
4 veces escribiendo.** En 5 segundos dijo qué era la pantalla, qué estaba a medias y dónde se empezaba lo que nadie avisó.

| Qué la detuvo | Qué se hizo |
|---|---|
| Tras el primer «+» apareció una franja arriba, la tabla bajó una fila y el segundo toque cayó en otro color | **Arreglado.** Nada aparece ya sobre las tallas mientras se cuenta: «Sin proveedor» y «No se guardó 1 línea» van en la cabecera, y el motivo, al pie. Medido: la casilla no se mueve al sumar, sin internet ni al volver (1366, 1024 y 375 px) |
| «Algo no dice de quién es: cuenta igual» no se entendió | **Arreglado.** Dice «Sin proveedor» |
| «¿De quién llegó…?» al cerrar: no sabía cuál elegir y eligió al azar | **Arreglado a medias.** El «?» dice que se le pregunta a Compras y que lo del stock ya se vende. Saberlo depende de quien compró |
| «Bajar al piso», «guía» | Son palabras de la tienda que ya se usan en Existencias y Traslados. No se tocan |

Al comprobar lo anterior salieron dos más, también arreglados: con una categoría puesta, el buscador decía «No está en el catálogo» de una prenda que sí estaba en otra (ahora dice dónde
buscó y ofrece buscar en todas), y «Reintentar» ocupaba el lugar de «Faltan 12»: si la red volvía en ese instante, el toque llevaba a otra prenda.

## Notas (0–10)

| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 8 | [Observado] a la primera, sin ayuda. Real: sin probar (tope 8) |
| 2 Una pregunta, una respuesta | 8 | [Observado] acertó «Seguir contando» y «La caja quedó vacía» |
| 3 Simplicidad profunda | 8 | [Observado] «Faltan 2», «Completo» y «Falta el costo» se entendieron |
| 4 Lenguaje de tienda | 7 | [Observado] dudó en tres palabras |
| 5 Contenido primero | 8 | [Medido] la foto y las tallas, a la vista sin bajar desde 1366 × 768 |
| 6 Lo difícil, a un toque | 8 | [Observado] distinto por color o talla, dañada y lo demás, en su botón o en el «⋯» |
| 7 Perdonar antes que preguntar | 9 | [Observado] corrigió su error sola; quitar y llenar se deshacen |
| 8 Quitar antes de agregar | 8 | [Medido] una franja y dos avisos menos sobre las tallas |
| 9 De punta a punta | 8 | [Medido] 375 px, sin internet, vacíos y dos personas a la vez |
| **Leyes (promedio)** | **8,0** | ninguna bajo 7 |
| **Oficio visual** | **8** | [Medido] 0 graves, 0 medias y 2 leves; 0 textos cortados |

## Lo que falta

Una pasada con una colaboradora de verdad, y con la impresora y la cámara de la tienda.
