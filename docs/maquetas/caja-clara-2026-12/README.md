# Caja más clara

Maqueta navegable de `/caja` (computadora y celular). Pedido de Felipe (2026-12-30): «Empecemos por caja, ¿qué cambios aplicarás?» y «Sí, dibújala».

- **Verla:** abre `caja-clara.html` (un solo archivo; lo arma `node docs/maquetas/caja-clara-2026-12/armar.mjs`) o `index.html`. Arriba se cambia entre Hoy y Propuesta, Computadora y Celular, Claro y Oscuro, y la situación (un día con ventas, recién abierta, ventas sin subir, hora de cerrar, pasó la hora, abierta desde ayer, otra tienda…).
- **Directo:** `pantalla.html?escena=tarde&tienda=otra&tema=oscuro`.
- **Estado:** aprobada por Felipe el 2026-12-30 («Aprobada, constrúyela») y construida (ADR-0785).

## Los 7 cambios

1. La cabecera va en una sola fila. «Todo sincronizado» se va cuando todo está bien; si falta subir una venta, el aviso sale.
2. Un solo «Cerrar caja» a la vista. El de abajo aparece si el de arriba se pierde de vista o si llega la hora (ADR-0318).
3. Cada cifra sale una sola vez.
4. El efectivo del cajón se lee como una cuenta.
5. Los movimientos suben junto al efectivo; los gráficos quedan al final.
6. «Cómo te pagaron» ya no parte el monto de ayer en dos líneas.
7. Siete tamaños de letra y un solo formato de hora.

## Lo que también se mueve

- «De quién es lo vendido» baja a la columna izquierda y no repite el total. Solo sale en Lima.
- «Comparar con el POS» pasa al pie de los movimientos.
- Un gasto sale con su nombre («Bolsas para el mostrador») en vez de «Otro». Plin deja de salir morado.
- Las tarjetas usan el vidrio del ERP (`pantalla-en-vidrio`), que Caja hoy no lleva, y se va el borde mostaza del cajón.

## Qué no cambia

Cómo se cierra la caja, los permisos, los montos y la base. Siguen: registrar gasto e ingreso, historial de cierres, comparar con el POS, los filtros «Ver» y «Pago», el reparto CAYLA y CLAURE, el detalle de cada venta y los avisos.

## Medido (Chromium, mismo día de ventas)

| | Hoy | Propuesta |
|---|---|---|
| Alto de la página a 1440 px | 2317 px | 1897 px |
| Alto de la página a 375 px | 3238 px | 2855 px |
| Tamaños de letra a 1440 px | 15 | 7 |

Sin desborde lateral ni textos encimados de 375 a 1920 px en las 8 situaciones, con y sin CLAURE. A 320 px la palabra «Vender» de la barra de abajo se corta. Mirada también con el motor de Safari de la Mac.

## Qué es inventado

Las ventas, los montos, las personas y la hora de cierre. En producción ninguna tienda tiene puesta su hora de cierre (`ubicaciones.hora_cierre`, consultado el 2026-12-30): sin ella, el aviso de «es hora de cerrar» no sale.

## Archivos

`pantalla.html`, `hoy-computadora.html`, `hoy-celular.html` y `erp.css` salen de la pantalla real corriendo en local. Lo propio de la propuesta está en `datos.js`, `piezas.js`, `caja.js` y `caja.css`.
