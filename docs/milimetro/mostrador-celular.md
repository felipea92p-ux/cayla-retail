# Ficha al milímetro — Vender en el celular, «El mostrador»

Escrita el **2026-12-23** (ADR-0773). El diseño es la imagen de Felipe; esta ficha dice con qué medida se construyó y por qué. Solo bajo 640 px.

| Parte | Medida | Por qué |
|---|---|---|
| Lo que se toca | 44 px de alto con el dedo; «−» y «+» dibujan 36 y responden en 44 | Norma: WCAG 2.5.5. Regla del repo (ADR-0516) |
| «Escanear QR» y «Cobrar» | ancho completo; «Cobrar» en rojo lleno con letra crema (4,8 a 1), «Escanear QR» en borde y letra roja (5,2 a 1) | Norma: WCAG 1.4.3 pide 4,5. Felipe pidió que se distingan |
| Dónde van | abajo, en un panel fijo | Práctica: es donde llega el pulgar |
| Alto del panel | 201 px a 812 de alto; 181 a 667 | La lista reserva ese alto para que nada quede tapado |
| Agregar sin etiqueta | lupa de 48 × 48, sola; Catálogo y Sin registrar en una tira de 48 de alto, a 8 px; fijas bajo la cabecera | Felipe: la lupa se entiende sin texto. Fijas, no se pierden en una venta larga |
| Barra de abajo | Cliente, Descuento, Apartar y Más, 48 px de alto | Lo que se le hace a la venta, a la mano del pulgar |
| Letra | 13 px o más, de la escala del `@theme` | Regla del repo (ADR-0691) |
| Íconos | 16 y 20 px | Regla del repo («Una función, una pieza») |
| Separación | múltiplos de 4 | Regla del repo (ADR-0350) |
| Datos de la prenda | «Cereza, talla S», sin «·» | Regla del repo (ADR-0716) |
| Movimiento | ninguno nuevo: la fila entra y sale con lo que ya tenía el ticket; las hojas, con `<Modal>` | Regla del repo (ADR-0136) |

**Piezas reusadas:** `<Modal>`, `<Aviso>`, `<Chip>`, `<ComboResponsable>`, el cliente del ticket, el catálogo y la hoja del ticket.
**Sin pieza decidida:** el panel fijo con la barra de abajo. Si otra pantalla la pide, va a `/unificar`.
