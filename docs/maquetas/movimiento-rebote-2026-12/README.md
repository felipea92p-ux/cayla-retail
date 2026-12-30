# ¿Rebote y desenfoque en el ERP? Comprobantes en tres versiones (maqueta, 2026-12-29)

Se abre `index.html`. **Decidida por Felipe el 2026-12-29 y construida (ADR-0136, act. 2026-12-29).** Datos inventados.

**Lo que eligió:** nuestros tiempos en seis piezas; rebote y desenfoque en la cifra «Por pagar» y en «La factura queda pagada».

**Donde la columna «Hoy» no era exacta** (se vio al construir): la pestaña del ERP ya usaba 160 ms por tramo, no 500; la cifra de Por pagar contaba
desde cero en 800 ms, no rodaba en 700; y las barras «Recepción» y «Pago» son `<BarraAvance>` (760 ms y 180 de espera), que comparten muchas
pantallas: los 1,650 ms eran de los conectores de la línea de tiempo. El medio de pago
tardaba 200 ms en la hoja de pago; los 300 eran los de registrar un comprobante.

**La pregunta:** si las reglas «sin rebote» y «sin desenfoque» (ADR-0136, `/movimiento` reglas 12 y 14) deben cambiar.

- **Hoy:** el CSS real de `comprobantes-lista.css`, `comprobantes-detalle.css` y `cifra-rueda.css`.
- **Nuestros tiempos:** los cuatro con nombre de ADR-0611 (100, 160, 260 y 480 ms).
- **Rebote y desenfoque:** las recetas gratuitas de [transitions.dev](https://github.com/Jakubantalik/transitions.dev) (Jakub Antalik, commit `cc33d35`) con sus valores
  de fábrica. Su licencia permite usarlas en un producto propio, no republicar la colección.

**Lo que se midió** (`getAnimations()` en Chromium, del toque a todo quieto, en ms):

| Pieza | Hoy | Nuestros tiempos | Rebote y desenfoque |
|---|---|---|---|
| Abrir una factura | 1,005 | 408 | 740, con desenfoque |
| Cambiar de pestaña | 500 | 160 | 250, su receta no trae ninguno |
| Llegan las filas | 572 | 332 | 660, con desenfoque |
| Barra del pago | 1,650 | 480 | 400, su receta no trae ninguno |
| Pago nuevo | 1,800 | 480 | 1,200, su receta no trae ninguno |
| Cifra «Por pagar» | 700 | 480 | 730, con los dos |
| Medio de pago | 300 | 100 | 200, su receta no trae ninguno |
| Factura pagada | nada | 480 | 580, con los dos |

- El desenfoque de textos no perdió cuadros en una Mac M4 (7 y 40 filas, procesador frenado 6 veces). Falta medirlo en el equipo de una sede y en Safari.
- De los 58 tiempos sueltos de Comprobantes, 20 estaban en CSS que ninguna pantalla usaba (`comprobantes-registro.css` y el botón `cd-btn-*`): se borró
  el mismo día.
