# Auditoría al milímetro — /inventario/traslados/guia-de-remision/[id], la guía de remisión de un traslado y su hoja «Emitir» · 2026-12-15 · rama `claude/lucode-internal-remission-guides-a85694`

Medido: 1440×900 claro vivo · 375×812 claro · 1440 oscuro · 1440 quieto, en tres vistas: un traslado con su guía (aceptada), un traslado sin guía y la hoja «Emitir guía de remisión» abierta.
Servidor: `next dev` de esta worktree contra la base local, con un Lucode falso. Los siete medidores (`milimetro`, `espacio`, `tipografia`, `color`, `movimiento`, `textos`) corridos con Playwright sobre las tres vistas; foco en las dos que no son hoja.
Resumen: 0 graves · 0 medias abiertas · 3 leves abiertas; 1 grave y 5 medias corregidas en el camino; 4 hallazgos del marco o de antes de este cambio.

![Un traslado con su guía, 1440 claro](capturas/2026-12-15-guia-de-remision-con-guia-1440.png)
![La hoja «Emitir», 375 claro](capturas/2026-12-15-guia-de-remision-hoja-375.png)

## Graves
Ninguna abierta.

Corregida (la encontró la lectura de botones de `/chaos`, no un medidor): en la hoja, si se escribía un RUC de 11 números y se borraba uno mientras SUNAT todavía contestaba, la consulta se cancelaba pero el
indicador «buscando» se quedaba pegado, y al volver a escribir el último número no se consultaba otra vez (`HojaEmitirGuia.tsx`, el efecto del padrón). Ahora la cancelación apaga el indicador y deja volver a consultar. Regla del repo: estado
imposible (ADR-0284, el campo que consulta) → /chaos.

## Medias
Ninguna abierta.

Corregidas, medidas otra vez y en cero:
1. **Relleno de 14 px en cada fila de «Lo que declara la guía»** (`px-3.5`): 64 valores fuera de la escala de 4 px a 1440 y 375. Ahora `px-4 py-3`. `[Práctica]` /espacio → regla del repo (múltiplos de 4).
2. **Relleno vertical de 10 px fuera de un control** en esas mismas filas (8 casos a 375). Ahora 12.
3. **El título de la pantalla se partía en dos líneas a 375 con interlineado 1,0** («Guía de remisión del traslado 1285»): ahora el título es «Guía de remisión» y «Traslado 1285» va en `detalle`, como pide `EncabezadoPagina`. `[Práctica]` /tipografia.
4. **La fecha de entrega salía en ISO** («2026-12-15»): `/textos` `fechaIso`. Ahora «15 dic» (`diaDicho`, con prueba).
5. **Más texto que el permitido a la vista** (regla «Poco texto a la vista»): el bloque sin guía decía 23 palabras, el aviso de «no salió» 30 y la nota de «enviada» 18. Ahora una línea de 8 palabras o menos, y el estado lo dice el chip. Regla del repo sin prueba → /textos.

## Leves
1. El pie de un campo de la hoja («Propuesto: 0.3 kg. Pésala si puedes.», «Cajas o bolsas que se entregan.») es de 13 px con interlineado 1,25: lo dibuja `<Campo>` (`components/ui/campos.tsx`) para todos los campos del ERP y Dynamic lo mira, así que no se toca aquí. `[Práctica]` /tipografia.
2. «Es otra empresa» mide 107×21 px (menos de 24): pasa la excepción de separación de WCAG 2.5.8 (nada a su alrededor lo toca) y con el dedo `tacto.css` lo lleva a 44. `[Norma]` 2.5.8 AA, cumplida.
3. Un medio paso de 6 px fuera de un control a 375 en la vista con guía (el espacio entre dos piezas del marco): no se pudo ubicar en un archivo de esta pantalla.

## Decidido a propósito o del marco (sin severidad aquí)
- El nombre legal del transportista sale en mayúsculas («AREQUIPA EXPRESO MARVISUR EIRL»): es el que SUNAT tiene registrado y el padrón lo trae así; `/textos` lo marca como `mayusculasAMano`.
- `hover` fuera de `@media (hover: hover)`: `.barra-t` y `.parecidas-punto` son del marco, no de esta pantalla (`lib/hover-con-mouse.test.ts` está en verde).
- APCA «débil» en oscuro para el texto de 13 px de `text-tenue` («Transporta», «Se entrega el», el título de grupo): informa, no reprueba; es el tono de texto del sistema (ADR-0694) y pasa 4.5:1.
- Animaciones: las del fondo (`marco-lienzo-entra`), el velo de la hoja, el trazo de los ✓ y la entrada de los pies de campo, todas del sistema, ninguna en bucle; quieto, 0 animaciones.
- `tema:auditar` marca el contraste 1:1 del texto de los botones negros («Emitir guía de remisión», «Emitir y enviar a SUNAT») como «heredado del claro»: el detector no sabe medir un fondo con imagen (`imagen: true`) y da lo mismo en «Nuevo cliente» de Clientes, que no se tocó. A ojo y en la captura en oscuro, el texto se lee.

## Lo que salió bien
Foco: 27 controles medidos, ninguno sin anillo, con anillo flojo ni tapado. Estados: ningún apagado por lo que falta, ningún error sin su campo, ninguna etiqueta que falte, ninguna espera escrita a mano. Color: 0 textos
bajo 4.5:1 en claro y en oscuro, 0 controles bajo 3:1. Celular: ningún blanco bajo 44 px (puntero grueso) y sin desborde a 375. Quieto: 0 animaciones.

## Sin medir
- `/graficos`: no hay gráficos.
- El foco con la hoja abierta: la hoja se cierra al perder el foco, así que la segunda pasada del medidor de estados no se corrió ahí. El anillo de la hoja se vio en las capturas.
- `/movimiento` grabando la apertura de la hoja y el cambio de estado al emitir (solo se midió la foto de lo que se mueve).
- Las vistas de la guía «pendiente», «enviada» y «rechazada» con los medidores (se vieron en el navegador, no se midieron).
- En Safari/WebKit.

## Actualización 2026-12-16
Se re-midió tras cambiar los botones de la guía («Imprimir la guía», «Para el contador», el «?» del título): 50 mediciones con el mismo guion. Ningún hallazgo nuevo: lo único distinto está dentro de una
pieza decidida (`<BotonImprimir>`). Modo oscuro: 0 fallas solo en oscuro en 4 visitas. A 375 px no desborda.
