# Auditoría al milímetro — La hoja «Emitir guía de remisión» cuando SUNAT contesta (aceptada, rechazada, en trámite) · 2026-12-17 · rama `claude/ecstatic-faraday-c4a6ec`

Medido: la hoja (`HojaEmitirGuia`) en su estado nuevo (`ResultadoDeGuia`), con datos inventados y SUNAT simulado en una página temporal de
esta rama (sin base: el Docker local no respondía). Aceptada a 1440×900 en claro y en oscuro; rechazada a 602 px (la forma de celular de la
hoja) en claro y en oscuro; foco con teclado a 512 px. Medidores: `/milimetro` (estados y foco), `/espacio`, `/tipografia`, `/color`, `/textos`.
Resumen: 0 graves · 0 medias · 0 leves abiertas; 2 leves corregidas en el camino.

## Piezas (el árbol de `/milimetro`)
Todas decididas, ninguna dibujada a mano: `<Modal variante="hoja">` (la hoja no cambia), `<Aviso tono="exito|error|info">`, `<Chip>`,
`<PieAcciones>` con `pie-hoja-fijo`, `<Boton>`, `<BotonImprimir>` y `<BotonDescargar>`. La espera es el loader único (`esperar`, ADR-0149).

## Estados
| Estado | Qué se ve | Medido |
|---|---|---|
| default | texto 0 fallas de contraste en claro y oscuro (5 y 4 textos); el aviso lleva ícono y título, no solo color; `role="status"` | `/color`, `/milimetro` |
| focus-visible | los 3 controles toman el foco, con anillo, ninguno tapado | `/milimetro { foco: true }` |
| loading | el botón dice «Enviando a SUNAT…» y luego «Esperando a SUNAT…», apagado; el loader dice «Esperando la respuesta de SUNAT»; 6 envíos a la vez salen como 1 | navegador |
| error | rechazo: `<Aviso tono="error">` con el motivo de SUNAT; un error de datos o sin conexión se queda en la hoja del formulario, con lo escrito | navegador |
| disabled | mientras espera, Cancelar, Escape y «atrás» no cierran la hoja (`bloqueado`) | navegador |
| hover, active, quieto | los de `btn-cayla`; el estado nuevo no suma movimiento propio | hereda |
| selected, read-only, vacío | no aplica: el resultado no tiene campos ni opciones | — |

Espacio: 0 blancos bajo 24 px, 0 valores fuera de la escala, 0 radios invertidos. Tipografía: 2 tamaños (27 del título, 14), 0 bajo 14 px.
Textos: sin fallas medibles.

## Leves
1. **Corregida.** Al aparecer el resultado, el foco quedaba en la hoja y no en su botón principal. Ahora va al botón que manda («Descargar PDF»,
   «Listo» o «Entendido»), cuando el loader suelta la pantalla (`ResultadoDeGuia.tsx`). Medido en los tres casos, en claro y en oscuro.
2. **Corregida.** En una guía de prueba (sandbox) sin PDF, «Imprimir la guía» salía en negro; la pantalla de la guía solo lo pone negro con
   valor legal. Ahora manda «Listo» (`ResultadoDeGuia.tsx`).

## A 375 × 812 con el dedo (Chrome emulado, `pointer: coarse`)
Aceptada con PDF, aceptada de prueba sin PDF y rechazada, en claro y en oscuro: 0 blancos bajo 44 px (los botones miden 44 de alto), nada
desborda a lo ancho, 0 textos bajo contraste, sin fallas de texto.

![La hoja con la guía aceptada, a 375 px](capturas/2026-12-17-guia-espera-sunat-375.png)

## Con el servidor real (banco propio, Lucode falso)
La hoja emitiendo de verdad contra un banco Supabase aislado con las migraciones de la rama, a 1440 y 375 px, en claro y en oscuro: 6 textos
medidos por vista, 0 bajo contraste, 0 controles que fallan, nada desborda. El foco cae en «Descargar PDF» cuando el loader suelta la pantalla.
`guias:recorrer` de las tres guías que cambiaron (`inventario.traslados.nuevo`, `.guia-de-remision`, `.guias`): pasan a 1440 y a 375 px.

![La hoja real en oscuro](capturas/2026-12-17-guia-espera-sunat-oscuro.png)

## Sin medir
- `/movimiento`: el estado nuevo no trae animación propia; no se grabó la entrada de la hoja.
- `tema:auditar` como tal: el resultado solo existe después de emitir y no tiene escenario en `tema/escenarios/registro.mjs`; se midió con el
  medidor de `/color` sobre la hoja real.
- `/formidable` y Safari de iPhone real (el celular fue emulado).
