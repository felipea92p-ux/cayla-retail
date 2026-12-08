# Auditoría al milímetro — Recibir ▸ «Crear la prenda que llegó»: la foto contada en «Cómo es» (`/recibir/envio/[id]`) · 2026-12-07 · `claude/modulo-recibir-mercaderia-c0e6df` sobre `3b465ae13`, sin commit

Pieza: `components/recepcion-envio/FotoContada.tsx` (ficha: `docs/milimetro/foto-de-la-prenda-al-crear.md`), medida con `window.__milimetro = { raiz: "[data-foto-contada]" }`.
Medido con Playwright (el panel del navegador no estaba a la vista): 1440×900 claro quieto, con foco de teclado · 1440 oscuro · 1440 quieto. A 375×812 se midió a mano la caja: la foto de 126×169 px y «Quitar fondo» en una línea, que termina a 16 px del borde (con 11 rem y con 9 rem se partía en dos líneas; corregido a 8 rem en la ficha). Los medidores de `/milimetro` a 375 no corrieron: con cinco modelos en el envío de prueba, el script no llegó a abrir la hoja. Servidor `http://localhost:3010`, base local con el seed, cuenta de líder. La IA, simulada en la red (la respuesta de `POST /api/fotos/catalogo` interceptada): no se pagó ningún pedido.
Resumen: **0 graves · 0 medias · 0 leves de la pieza nueva** · 1 decidido a propósito (el interruptor apagado) · 3 heredados de la hoja, abajo.

## Graves
Ninguno.

## Medias
Ninguna.

## Leves
Ninguna. Los medidores de estados (`milimetro`), espacio, letra, color, movimiento y textos no marcan nada dentro de la pieza:
- **Foco:** «Cambiar foto» y «Quitar fondo» toman el foco con su anillo, sin nada que los tape (2 medidos, 0 sin anillo, 0 tapados).
- **Letra:** 0 textos de lectura bajo 14 px. La franja «Quitando el fondo…» va a 13 px (`--text-xs`), como en Contar.
- **Movimiento:** 0 animaciones propias. La franja usa el hilo de espera (`data-senal`), que sigue con las animaciones apagadas.
- **Color:** 0 textos que fallen, en claro y en oscuro.

## Decidido a propósito
1. **El interruptor apagado no llega a 3:1 contra la hoja** (relleno 1,11:1 en claro y 1,17:1 en oscuro, sin borde). Es la pieza decidida `<Interruptor>` («Casillas e interruptores», ADR-0358), la misma de Contar y de «Catálogo con IA»: no se cambia aquí. El estado se lee también por la perilla y por `aria-checked`. Si se quiere un borde de control (`borde-control`), es una decisión de `/unificar` para todo el ERP.

## Heredado de la hoja (fuera de la pieza)
1. Chips de tejido y patrón cortados a media palabra («Algodón pima», «Animal print», «Estampado») — `ElegirMuestra`.
2. «Llegaron … prendas»: un `gap` de 4,8 px fuera de la escala de 4 — la cabecera de la lista de Contar.
3. La cabecera de la placa del modelo: 17 px adentro contra 13 px afuera (proximidad) — `.rc-placa-cabeza`.

## Probado además en el navegador
- Abre con la foto que se tomó al contar y el foco en «Cambiar foto» (sin foto, en el primer tejido).
- «Quitar fondo» pide la IA una vez; la franja dice «Quitando el fondo…» y al llegar se ve la versión sin fondo.
- «Cambiar foto» abre la foto nueva y, con la preferencia encendida, pide su IA. Si se pasa al paso 2 mientras la IA trabaja, «Fotos y colores» espera ese mismo pedido y no paga otro. En la prueba hubo 2 pedidos en total, uno por foto.
- Al volver al paso 1, la foto principal aparece con «Cambiarla en Fotos y colores». Si se cancela y se vuelve a abrir, la foto cambiada vuelve de Contar con su versión sin fondo, sin pedir otra.
- Con la IA caída, el interruptor se apaga, queda la foto y aparece el aviso «La IA no respondió: quedó tu foto tal cual».
- Un doble clic en el interruptor no pide dos veces.
- Un archivo que no es una foto avisa «No se pudo abrir la foto» y deja la anterior.
- Al crear, la foto se sube y queda en la prenda como principal. La anota `anotar_fotos_al_recibir` y queda en la actividad del envío.
