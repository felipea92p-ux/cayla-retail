# Auditoría al milímetro — Finanzas ▸ Cuentas y dinero (`/finanzas/dinero`): lo de las compradoras, aparte — 2026-12-22, rama `claude/gifted-feynman-607d29`

Medido en local sobre una pantalla temporal que dibuja las piezas reales (`PanoramaDinero` y `SaldoLibre`) con montos inventados (no se
commiteó; la ruta real pide sesión), con los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento`, `/textos` y
`/graficos` (cada `medir.js` entero, cargado con `eval` en `javascript_tool`). Vistas: 1440 × 900 claro (por etapa y por sede),
375 × 812 claro, 1440 oscuro, quieto y vivo; `raiz: main`.
Resumen: 0 graves y 0 medias nuevas por este cambio; 1 leve del cambio; 4 cosas que ya estaban antes, anotadas abajo.

## Piezas (el árbol de `/milimetro`)
- Los avisos bajo la tarjeta («Aparte: … con las compradoras», «Les debes … a las compradoras») con `chip-cayla` (neutro y ámbar), la
  misma pieza del aviso de la tarjeta de crédito.
- El grupo «Compradoras (aparte)» con el título de grupo de «Mis cuentas»; la etapa «Con las compradoras» con su tono
  (`taupe-profundo`) y su ayuda en la leyenda de etapas; el anillo no la dibuja.
- Nada nuevo en `vidrio/` ni en `components/ui/`: no cambia el diseño de Dynamic.

## Medido
- **Contraste (`/color`):** 0 textos que fallan, en claro y en oscuro. En oscuro, APCA marca 12 para una segunda mirada (pasan WCAG;
  ninguno es de las piezas nuevas).
- **Letra:** nada bajo 13 px (los avisos van en 13, que es el chip del repo); cifras en `tabular-nums`; 0 montos que se parten.
- **Espacio y dedo:** a 375 no hay desplazamiento horizontal, 0 blancos bajo 24 px que fallen y 0 bajo 44 px con el dedo.
- **Estados:** no hay controles nuevos; 0 errores sin campo, 0 apagados.
- **Movimiento:** 0 animaciones nuevas, vivo o quieto.

## Leve (del cambio)
1. En «Por sede», la fila de un fondo con saldo negativo se parte en tres líneas («Con las compradoras · Saldo negativo: revisar»).

## Ya estaban antes (este cambio no las toca)
- El monto del centro del anillo se lee «S/37,552.13», sin espacio (medidor de textos).
- La frase de la tarjeta llega a unos 126 caracteres por línea a 1440, según el medidor.
- «·» en los subtítulos y títulos de grupo de «Mis cuentas» (Finanzas aún no está en la lista de «Separar sin punto»).
- A 375, las filas de «Pide tu atención» aprietan el texto al lado del botón.

## Segunda ronda (tras la revisión del cambio)
- La campana («Estado de las cuentas»): el pie dice «…suman S/ X (sin las compradoras)», a 1440 en una línea y a 375 en dos, sin
  desplazamiento horizontal. Con el filtro «Saldo negativo» y solo un fondo, suma ese fondo (con signo), sin la aclaración.
- El grupo «Compradoras (aparte)» suma solo lo positivo.
- Las frases de Flujo de efectivo, la nota de Movimientos y la guía de Resumen cambiaron de palabras (no se volvieron a medir).

## No medido
- El anillo de foco (`foco: true`): no hay controles nuevos.
- `tacto:medir` y `tema:auditar`: la ruta real pide sesión; el oscuro se midió con `/color`.
