## 2026-11-28 (Apartados ▸ Entregar: los billetes llenan el ancho de la hoja)
Qué hice: la fila de billetes de «Con cuánto paga en efectivo» pasó de `flex flex-wrap` (cada billete del ancho de su número) a una grilla de 5 columnas iguales; «Borrar» baja a su línea, y el «S/» de `BilleteRapido` pasa arriba a la derecha para no pisar la cifra.
Por qué así: con billetes tan angostos el «S/» de la esquina se montaba sobre «100» y «200», y quedaba media hoja vacía a la derecha; repartir el ancho los hace más fáciles de tocar en el mostrador.
Felipe se lleva: en `/vender/apartados`, entrega un apartado con saldo y elige Efectivo: los cinco billetes ocupan toda la fila, en escritorio y a 375 px, y ningún «S/» toca su número.
