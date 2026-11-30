# Maqueta · Compras ▸ Mis compras, más compacta (2026-11-30)

Felipe (2026-11-30): «podría distribuirse de mejor manera, más compacto, más entendible, más amigable», pensando en web y celular.
Pantalla real: `app/(app)/compras/mi-plata` → `components/mi-plata/MesaDeLaRonda.tsx` (ADR-0559), con lo ya elegido del vidrio
(billetera A · Ahumada y «¿Qué hiciste?» A · Gota grande, `docs/maquetas/mis-compras-vidrio-2026-11/`).

Abrir `index.html`. Arriba se elige el tema y los datos: «Como tu captura» (los de la captura del 30/11, con los nombres de personas
cambiados) o «Con muchas compras» (ejemplo inventado: 56 movimientos en 5 días, 24 rondas anteriores, 9 por definir). La misma pantalla
se pinta en un marco de 1440 px y en tres celulares de 375 px; el paso de PC a celular lo hace una consulta de contenedor.
Capturas en `capturas/`: PC y celular en claro con los datos de la captura, y en oscuro con muchas compras.

## Lo que cambia (solo la distribución; ninguna acción nueva ni quitada)

1. **Un solo «Lo que sigue».** El camino de 4 pasos, «Para mandar» y «Cerrar la ronda» vivían en tres lugares; ahora es una tarjeta con
   el paso, su botón («Mandar a TRU») y «Cerrar mi ronda».
2. **El código de la ronda, una vez,** junto al título (salía en el camino, en la billetera y en la lista).
3. **Las tres acciones en una columna** a la altura de la billetera (antes ~270 px de alto, debajo del camino). En el celular, tres botones
   en fila.
4. **«Por definir» deja de abrir la pantalla.** Es opcional y empujaba todo hacia abajo: pasa a la columna derecha, con los envíos. En el
   celular, ambos se pliegan en una fila que se toca.
5. **La lista por día,** con lo que compraste y te dieron ese día, filtro Todo · Compras · Plata · Gastos, las transferencias seguidas en
   una fila («Te transfirieron 5 veces», con «Ver cada una»), y «Lo paga Compras: S/ 986.96» bajo el monto en vez de «– S/ 0.00» y un
   texto cortado. Con muchos movimientos: buscador y los días anteriores plegados con su subtotal.
6. **Rondas anteriores en lista compacta.** «Ver 15 más» mezclaba 3 rondas con 12 anotaciones sueltas (`RondasAnteriores` en
   `ListaDelDia.tsx` cuenta rondas en el título y todo en el botón): ahora son dos enlaces distintos.

## Reglas que respeta

Solo tokens del ERP, claro y oscuro. Piezas ya decididas (placa, chip, tubo, gota, `ver`). Letra en la escala 13·14·16·18·21; esquinas
6·10·14·22. Sin «·» como separador de datos. Cifras con `tabular-nums`. Sin movimiento nuevo; todo se apaga con `prefers-reduced-motion`.

## Estado

Felipe la aprobó el 2026-11-30 («Sí, constrúyela»). Construida en la misma rama: `components/mi-plata/MesaDeLaRonda.tsx` y sus piezas nuevas.
