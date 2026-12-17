# Auditoría al milímetro — La hoja «Emitir guía de remisión» cuando SUNAT contesta (aceptada, rechazada, en trámite) · 2026-12-17 · rama `claude/ecstatic-faraday-c4a6ec`

Medido: la hoja (`HojaEmitirGuia`) en su estado nuevo (`ResultadoDeGuia`), con datos inventados y SUNAT simulado en una página temporal de
esta rama (sin base: el Docker local no respondía). Aceptada a 1440×900 en claro y en oscuro; rechazada a 602 px (la forma de celular de la
hoja) en claro y en oscuro; foco con teclado a 512 px. Medidores: `/milimetro` (estados y foco), `/espacio`, `/tipografia`, `/color`, `/textos`.
Resumen: 0 graves · 0 medias · 1 leve abierta; 1 leve corregida en el camino.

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
1. **Abierta.** Al aparecer el resultado, el foco queda en la hoja y no en su botón principal: quien usa teclado necesita un Tab. `[Práctica]`.
   No rompe 2.4.3 (el foco sigue dentro de la hoja y el aviso se anuncia solo). Va a `/milimetro` si Felipe lo quiere.
2. **Corregida.** En una guía de prueba (sandbox) sin PDF, «Imprimir la guía» salía en negro; la pantalla de la guía solo lo pone negro con
   valor legal. Ahora manda «Listo» (`ResultadoDeGuia.tsx`).

## Sin medir
- 375 px exactos y el área de 44 px con el dedo: el panel cambió de ancho y soltó el tamaño emulado; se midió a 512 y 602 px con mouse.
- `/movimiento`: el estado nuevo no trae animación propia; no se grabó la entrada de la hoja.
- `tema:auditar` con cuentas reales y `/formidable`: piden la base local.
