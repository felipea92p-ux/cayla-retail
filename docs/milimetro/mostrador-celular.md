# Ficha al milímetro — Vender en el celular, «El mostrador»

Escrita el **2026-12-23** (ADR-0773). El diseño es la imagen de Felipe; esta ficha dice con qué medida se construyó y por qué. Solo bajo 640 px.

| Parte | Medida | Por qué |
|---|---|---|
| Lo que se toca | 44 px de alto con el dedo; «−» y «+» dibujan 36 y responden en 44 | Norma: WCAG 2.5.5. Regla del repo (ADR-0516) |
| «Escanear QR» y «Cobrar» | ancho completo, rojo `#e10f1f` con letra blanca: 4,9 a 1 | Norma: WCAG 1.4.3 pide 4,5 |
| Dónde van | abajo, en un panel fijo | Práctica: es donde llega el pulgar |
| Alto del panel | 275 px a 812 de alto; 237 a 667 | La lista reserva ese alto para que nada quede tapado |
| Acciones del ticket | dos filas de cuatro, 52 px de alto, pegadas al panel | Todas a la vista: una fila que se desliza esconde las últimas |
| Letra | 13 px o más, de la escala del `@theme` | Regla del repo (ADR-0691) |
| Íconos | 16 y 20 px | Regla del repo («Una función, una pieza») |
| Separación | múltiplos de 4 | Regla del repo (ADR-0350) |
| Datos de la prenda | «Cereza, talla S», sin «·» | Regla del repo (ADR-0716) |
| Movimiento | ninguno nuevo: la fila entra y sale con lo que ya tenía el ticket; las hojas, con `<Modal>` | Regla del repo (ADR-0136) |

**Piezas reusadas:** `<Modal>`, `<Aviso>`, `<Chip>`, `<ComboResponsable>`, el cliente del ticket, el catálogo y la hoja del ticket.
**Sin pieza decidida:** el panel fijo con la barra de abajo. Si otra pantalla la pide, va a `/unificar`.
