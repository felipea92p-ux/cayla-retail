# Auditoría al milímetro — Anotar por otra persona (`/compras/mi-plata`, `/colaboradores` ▸ Roles)

Medido: 1280×900 en claro y en oscuro, 375×812 en claro y en oscuro, con la base local · medidores de estados, espacio, letra, color,
textos y movimiento · foco con la tecla Tab.
Resumen: **0 graves abiertos · 0 medias abiertas** · 1 grave y 1 media corregidos en el camino · heredados abajo.

## Graves (corregido en la rama)
1. A 375 px, el aviso «Dejaste de anotar por …» salía con una letra por renglón: sus dos botones le quitaban el ancho al texto —
   `components/mi-plata/PorOtra.tsx` — en el teléfono los botones bajan debajo (265 px de texto, sin desborde).

## Medias (corregida en la rama)
1. «Agregar» (Propietarios) salía apagado hasta elegir a alguien, contra «el botón que confirma no se apaga por lo que falta» —
   `components/colaboradores/Propietarios.tsx` — el botón aparece al elegir.

## Leves
Ninguna.

## Medido y sin hallazgos en las piezas nuevas
- 8 controles con anillo de foco, ninguno tapado. Ningún texto bajo el contraste mínimo en claro. Nada bajo 24 px de alto.
- El selector mide 42 px y «Salir», 44. Ningún bucle ni animación propia: la única es la del ícono de `<Aviso>`.

## Heredado (de antes de la rama; este PR no lo cambia)
- «S/38.00» sin espacio para quien lee el texto seguido: el «S/» y la cifra de la tarjeta «Tienes para comprar» van en piezas aparte.
- En oscuro, el medidor marca 1:1 los textos de esa misma tarjeta (no lee su degradado); en la captura se leen.
- «Me dieron plata» y las filas del historial son botones de dos renglones.
- Márgenes de 14 y 18 px en la tarjeta y la cabecera de Mis compras.

## Sin medir
- El área de toque con `pointer: coarse` (`tacto:medir`).
- Las hojas de corregir en el modo: se probaron en la base (`pnpm pruebas:propietarios`), no en pantalla.
