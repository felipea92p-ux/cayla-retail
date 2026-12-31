# ADR-0785 · Caja más clara: una cabecera, un «Cerrar caja» y cada cifra una sola vez

- **Fecha:** 2026-12-30 · **Estado:** maqueta aprobada por Felipe («Aprobada, constrúyela»); construida. Solo pantalla: sin migración, sin función nueva.
- **Pidió:** Felipe: «¿puedes revisar qué otras pantallas del ERP tienen diseño feo, poco profesional?» y, sobre el informe, «Empecemos por caja».
- **Maqueta:** `docs/maquetas/caja-clara-2026-12/` (manda la cara, las medidas y los textos).
- **Sigue a:** ADR-0226 (Caja, pantalla de trabajo), ADR-0318 (el botón «Cerrar caja»), ADR-0319 (hoy contra ayer), ADR-0532 (CAYLA y CLAURE),
  ADR-0740 (comparar con el POS) y ADR-0716 (separar sin punto).

## El problema

La pantalla funcionaba, pero costaba leerla. Medido el 2026-12-30 a 1440 px, en local, con un mismo día de ventas inventadas:

- «Todo sincronizado» se veía todo el día, cuando no había nada que hacer.
- Había dos «Cerrar caja» a la vez: uno arriba y otro en una barra que tapaba el pie.
- «Vendido hoy», el efectivo y el reparto repetían las mismas cifras en dos o tres tarjetas.
- Los movimientos, que es lo que se revisa al atender, quedaban al final, debajo de los gráficos.
- Quince tamaños de letra y dos formatos de hora.

## La decisión

```
DECIDÍ:     Ordenar lo que ya hay. Arriba, cómo vas; después el cajón contado como una cuenta y, a su lado, los movimientos; al final los gráficos.
            Una cifra vive en un solo lugar y un botón se ve una sola vez.
DESCARTÉ:   Quitar bloques para que quepa en una pantalla: cada uno lo pidió alguien y hoy se usa. Cambiar cómo se cierra la caja: es otra conversación.
SE ROMPE SI: el botón de cerrar deja de verse justo cuando toca. Por eso la barra de abajo vuelve sola al perder de vista el de arriba, y con la hora de
            cierre pasada se queda siempre (los niveles 1 y 2 de ADR-0318 no cambian).
```

## Qué cambió

| # | Cambio | Dónde |
|---|---|---|
| 1 | La cabecera va en una fila: el título y, al lado, los botones. Lo normal no se escribe: «Todo sincronizado» se fue. Si falta subir una venta, sale **un** aviso que dice que las cifras de esta pantalla todavía no la cuentan | `EncabezadoPagina` (`accionesEnFila`), `avisoDeVentasSinSubir` |
| 2 | Un «Cerrar caja» a la vista: el de arriba. La barra de abajo aparece cuando ese botón sale de la pantalla, y siempre desde la hora de cierre | `BarraCierreCaja`, `caja-cierre-boton-reglas.ts` |
| 3 | Cada cifra una vez | `CajaComparativa` |
| 4 | El efectivo se lee como una cuenta: apertura, más ventas, más entradas, menos salidas | `CajaTablero` |
| 5 | Los movimientos suben al lado del cajón y los gráficos quedan al final. «Comparar con el POS» va al pie de los movimientos | `CajaAbiertaPanel`, `MovimientosCajaModal` |
| 6 | «Cómo te pagaron»: un renglón por medio, con lo de hoy y lo de ayer alineados | `CajaComparativa` |
| 7 | Siete tamaños de letra a 1440 px (13, 14, 16, 21, 28, 44 y 46) y una sola forma de decir la hora, «4:24 p. m.» | `caja-comparativa.css` |

También: un gasto sale con su nombre («Bolsas para el mostrador») en vez de «Otro»; Plin ya no sale morado, un color que no es de la paleta; las tarjetas usan el
vidrio del ERP y el cajón perdió su borde mostaza; las líneas del gráfico llevan su nombre en la punta y la leyenda se fue; «Tu mejor hora» y «La más floja»
van junto a las barras; y «De quién es lo vendido» (solo Lima) baja a la columna izquierda sin repetir el total.

## Qué no cambió

Cómo se cierra la caja, quién puede, los montos y la base. Siguen: registrar gasto e ingreso, el historial de cierres, comparar con el POS, los filtros «Ver»
y «Pago», el reparto entre CAYLA y CLAURE, el detalle de cada venta y de cada movimiento, «Ver los N», el aviso de caja abierta desde ayer, los avisos de una
lectura que falla y, en el celular, la barra con Vender, Gasto, Ingreso y Cerrar.

## Medido (Chromium, el mismo día de ventas)

| | Antes | Ahora |
|---|---|---|
| Alto de la página a 1440 px | 2317 px | 1915 px |
| Alto de la página a 375 px | 3238 px | 2901 px |
| Tamaños de letra a 1440 px | 15 | 7 |
| Desborde a lo ancho, de 375 a 1920 px | 0 | 0 |

El detalle: `docs/milimetro/auditorias/2026-12-30-caja-mas-clara.md`.

## A qué hora sale el aviso de cierre

Con el horario por días de cada tienda (ADR-0642, `fn_horas_de_cierre`), que está cargado en producción (consultado el 2026-12-30): Trujillo 8:15 p. m. y los domingos
6:15; Arequipa 10:15 p. m.; Lima 7:30 p. m. Arequipa y Lima no tienen horario el domingo: si una abre ese día, Caja no avisa. `ubicaciones.hora_cierre`, la columna de
antes, está vacía en las tres, y no importa: solo se lee en una sede sin horario por días.

## Los dos sistemas

Cambian `components/ui/EncabezadoPagina.tsx` (una prop nueva y opcional: ninguna otra pantalla se mueve), `vidrio/caja.css` y `vidrio/graficos-y-pasos.css`.
En CAYLA Dynamic **queda como tarea allá**; no viaja solo, porque ni `recetas.css` ni `contrato.json` cambiaron.
