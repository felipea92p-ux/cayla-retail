# Auditoría al milímetro — Traslados ▸ Guías de remisión (la lista, la guía sin traslado y la hoja con transporte privado) · 2026-12-16 · rama `claude/guia-remision-privado-y-sin-traslado`

Medido: 1440×900 claro vivo · 375×812 claro · 1440 oscuro · 1440 quieto, en tres vistas: la lista `/inventario/traslados/guias`, la hoja «Nueva guía de remisión» (sin traslado, en sus dos fases) y la hoja de un traslado que acaba de salir.
Servidor: `next dev` de esta worktree contra la base local y el sandbox de Lucode. Los siete medidores (`milimetro`, `espacio`, `tipografia`, `color`, `movimiento`, `textos`) corridos con Playwright, 46 mediciones; el foco, en la lista.
Resumen: 0 graves · 0 medias abiertas · 3 leves abiertas; 2 medias corregidas en el camino; 5 hallazgos del marco, de piezas del sistema o decididos a propósito.

![La lista de guías, 1440 claro](capturas/2026-12-16-guias-de-remision-lista-1440.png)
![La hoja sin traslado en su fase 2, 375 claro](capturas/2026-12-16-guia-sin-traslado-fase2-375.png)

## Graves
Ninguna.

## Medias
Ninguna abierta.

Corregidas, medidas otra vez y en cero:
1. **El «cómo viaja» se desbordaba a 375** (un `SegmentoDeslizante` de dos opciones largas): ahora son dos tarjetas de opción (`TarjetasOpcion`, la forma de «Abrir conteo»), con ícono, nombre y una línea, que se apilan solas bajo 6 rem cada una. `[Práctica]` /espacio, /textos.
2. **Doble marca de guía en los bloques de vehículo y conductor** (el título del `CampoGuiado` y la etiqueta del campo decían lo mismo con su ✓): la etiqueta quedó solo como nombre del dato. Regla del repo (guía de foco: una marca por campo).

## Leves
1. El pie de un campo («Propuesto: 0.3 kg. Pésala si puedes.», «Cajas o bolsas que van.») es de 13 px: lo dibuja `<Campo>` para todo el ERP y Dynamic lo mira, así que no se toca aquí (ya anotado el 2026-12-15). `[Práctica]` /tipografia.
2. «Es otro vehículo», «Es otra persona» y «Es otra empresa» miden 21 px de alto: son `btn-enlace`, que con el dedo `tacto.css` lleva a 44 con su área invisible, y con mouse nada los toca alrededor (WCAG 2.5.8, excepción de separación). `[Norma]` 2.5.8 AA, cumplida.
3. Tres bordes casi alineados en la lista (1 a 3 px), todos entre piezas del marco (la etiqueta del menú, el buscador de la cabecera) y el título de la pantalla; ninguno dentro de lo que dibuja esta pantalla.

## Decidido a propósito o del marco (sin severidad aquí)
- La tarjeta «Empresa de transporte» parte su nombre en dos líneas a 375: es la opción con ícono de 20 px y una línea debajo («Marvisur u otra»), como pide «Poco texto a la vista»; `/textos` la marca como `botonEnDos`.
- La razón social del transportista sale en mayúsculas («AREQUIPA EXPRESO MARVISUR EIRL»): es la que SUNAT tiene registrada (`mayusculasAMano`).
- `PasoCantidad` mide 36 px en el celular de Playwright y el calendario de `CampoFecha` 20: piezas del sistema, que `tacto.css` agranda con el dedo.
- En oscuro, un APCA «débil» en «Líder · Tienda Lima», del marco (la placa de quien entró).
- Animaciones: las del sistema (el velo de la hoja, el trazo de los ✓, la entrada de los pies de campo), ninguna en bucle; quieto, 0.

## Lo que salió bien
Foco: ningún control sin anillo, con anillo flojo ni tapado en la lista. Estados: el botón «Siguiente» y «Emitir y enviar a SUNAT» no se apagan por lo que falta (`confirma={guia}`), cada error va bajo su campo y la fase 2 lleva la vista arriba y la luz al primer bloque que falta (a 375, «Sigue: En qué vehículo» en el pie). Color: 0 textos bajo 4.5:1 en claro ni en oscuro (`tema:auditar`: 0 solo en oscuro en la lista y en la guía). Medidas: 0 radios a mano, 0 letras a mano. Ancho: la lista llena 1440 con sus cinco columnas y pasa sola a su forma de celular (tres líneas por guía) a 375.
