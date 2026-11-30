# Auditoría al milímetro — Tienda web ▸ Pedidos: «Dar más tiempo» y «Volver a abrir» · 2026-11-30 · `claude/reabrir-pedidos-web-cerrados-943b0f`

Medido: 1440×900 claro (vivo y quieto) · 1440×900 oscuro · 375×812 claro con dedo. Servidor: `http://mastiempo.localhost:3071`, el
`next dev` de esta rama sin base (`NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9`), con una página temporal que dibuja `PedidoWebHoja` con
pedidos inventados pasados por `leerDetalle` (la lectura de la pantalla); borrada después. Los medidores de `/milimetro`, `/espacio`,
`/tipografia`, `/color`, `/movimiento` y `/textos`, cargados enteros por `fetch` desde `apps/web/public/__mm` (borrados después), con
`window.__milimetro.raiz` en la hoja (`[role="dialog"]`) o en la ruta (`[data-guia="pedido-web.ruta"]`).

Resumen: **0 graves · 0 medias abiertas · 1 leve** · 1 media corregida en el camino · lo heredado de la hoja, abajo.

## Lo que se midió

| Pieza nueva | Vista | Medido |
|---|---|---|
| «Dar más tiempo» (`RutaDelPedido.tsx`, `btn-enlace`) | ruta, 1440 y 375 | 118 × 28 px con mouse (pasa 24 AA); con dedo, `tacto.css` lo lleva a 44 (`blancosBajo44ConDedo: 0`) |
| Paso «Dar más tiempo» (`PedidoWebHoja.tsx`, modo `mas_tiempo`) | hoja, 1440 claro y oscuro, 375 | color: 17 textos, 0 fallas en claro y en oscuro · foco: 8 controles, 0 sin anillo, 0 tapados · espacio: 0 blancos chicos · letra: 0 fallas · textos: sin fallas · estados: 0 errores, 0 sin etiqueta, 0 bucles en quieto |
| Paso «Volver a abrir» (modo `reabrir`) | hoja, 375 | color: 11 textos, 0 fallas · textos: sin fallas · botón «Volver a abrir» 313 × 44 px |
| Vista de un vencido (pie con «Volver a abrir») | hoja, 375 | color: 14 textos, 0 fallas · espacio: 0 blancos bajo 44 |
| Movimiento | hoja, 1440 vivo | 5 animaciones, 0 bucles, todo quieto a los 1128 ms; nada nuevo: velo, entrada del aviso y la ✓ de la guía |

## Graves

Ninguno.

## Medias

1. **Corregida.** El error de toda la hoja salía en un aviso de esquina que se va solo (`avisar.error`) — `guardarTiempo` en
   `PedidoWebHoja.tsx` — regla del repo «Avisos y notas» (`aviso`, ADR-0358): el error de UN dato va bajo su campo; el de toda la hoja,
   en `<Aviso tono="error">` sobre los botones. Ahora: las horas fuera de rango van bajo «¿Cuánto tiempo más?» (`guia.marcarError`); lo
   demás (ya vencido, sin plazo, el cupón, 7 días) en un `<Aviso tono="error">` sobre los botones, que se va al cambiar la opción o cancelar.
   Confirmar, no confirmar y anular, en la misma hoja, siguen con el aviso de esquina: es de antes de este PR y no se tocó.

## Leves

1. «Dar más tiempo» queda bajo los 32 px de alto recomendados con mouse (28 px) — `[Práctica]` (objetivo de `/espacio`); pasa el 24 de
   WCAG 2.5.8 (AA) y con dedo tiene 44. Es el alto de todo `btn-enlace` del ERP: no se cambia aquí.

## Decidido a propósito

- El chip del reloj («Se cierra en 28 h», 13 px) sale como «lectura bajo 14» a 375: es `<Chip>` (pieza decidida, `text-xs`) y ya estaba.
- El segmento elegido («2 días») contra su pozo: 1,27:1 en claro y 1,02:1 en oscuro, con otra marca (peso 700 contra 600) y su `aria-checked`: es
  `<SegmentoDeslizante>`, pieza decidida (`pestanas`); su foco es el halo de la pieza, no un `outline`.
- `.mt-px`, `mb-[18px]`, los rellenos de 5 y 14 px: de `aviso-linea`, `segmento-campo` y la cabecera de `<Modal>`, todas piezas decididas.
- La ✓ que se dibuja dura 520 ms: es la de la guía de foco (`cayla-trazo-dibuja`), en la lista de excepciones de ADR-0136.
- «Espera escrita a mano» en «Dar más tiempo» y en «Volver a abrir»: falso positivo del medidor. `<Boton cargando textoCargando>` guarda la
  palabra de espera escondida para no cambiar de ancho, y la regla lee `textContent`.
- La ruta marca «Confirmar» como elegida solo por ARIA (`aria-current`): el paso de ahora va en negrita con su círculo en tinta; la regla
  compara el `<li>`, que no cambia. Ya estaba.

## Sin medir

- **El aviso «Le diste más tiempo» / «Abierto otra vez» con «Avisarle»** y **el error sobre los botones**: los dos aparecen solo después de
  que la base responde, y esta prueba no tiene base (el Responsable no se carga, así que la guía no deja guardar). Usan `<Aviso>` y
  `<BotonAncla>`, las mismas piezas que ya se ven en la hoja.
- `/graficos`: no hay gráficos.
- `tema:auditar` y `guias:recorrer` sobre la pantalla real: la base local no tiene ningún pedido web.
