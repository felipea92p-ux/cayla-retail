# Auditoría al milímetro — La oferta de la guía no tapa · 2026-12-22 · rama `claude/guia-oferta-no-tapa`

Medido: el ERP local (`next dev` en `localhost:3010`, base local), cuenta admin, Finanzas ▸ Dinero a 1440 × 900 y 375 × 812 en oscuro, Vender y
Rendimiento a 1440 y 375 en claro, con las animaciones apagadas. La oferta se mostró sin tocar la base: el navegador respondió que la persona no
vio ninguna guía y no dejó pasar la escritura de «ya se la ofrecí». Alcance: la tarjeta de la oferta (`aside.guia-oferta`,
`components/guias/MotorGuias.tsx`) y lo que hace con la pantalla; su cara y su texto no cambiaron.
Resumen: 0 graves · 0 medias · 0 leves (antes: 2 graves, lo último de la pantalla sin forma de sacarlo y la barra de Finanzas pisada).

## Lo que pasaba
La oferta («Primera vez aquí: ¿Te mostramos …?») flota abajo a la derecha, de 340 × 264 px, hasta que la persona responde. La auditoría del
chip en oscuro la encontró tapando los chips «Sin cuenta» de Finanzas ▸ Dinero (`2026-12-21-chip-en-oscuro-sobre-vidrio.md`, «Revisado y
descartado»). A tamaño real:

| | Al entrar, tapa | Con la página al fondo, tapa | Pisa lo que flota |
|---|---|---|---|
| 1440 × 900, antes | 7: «Cuadrar con el banco», «3 cosas», dos «Registrar el depósito» | 6: tres chips «Sin cuenta», «Ver todas con filtros», «Cuadrar con el banco» | la barra de Finanzas |
| 1440 × 900, después | 6 (lo que haya detrás en ese momento; se saca bajando) | **0** | **nada**: se apoya 110 px arriba, sobre la barra |
| 375 × 812, antes | 3 | 8: dos chips «Sin cuenta», «Ver todas con filtros», la insignia de la estación | la insignia de la estación |
| 375 × 812, después | 10 (se saca bajando) | **0** | **nada**: se apoya 62 px arriba, sobre la insignia |

Capturas con la página al fondo: `capturas/2026-12-22-guia-oferta-1440-oscuro-antes.jpg` y `-despues.jpg`, `-375-oscuro-antes.jpg` y `-despues.jpg`.

## Lo que se hizo
- **Se apoya encima de lo que ya flota abajo en su columna** (la barra de Finanzas, la isla del celular, la insignia de una estación).
  `flotaAbajo` decide qué cuenta: una pieza fija que llega hasta 48 px del borde de abajo y mide un tercio del alto o menos (el Lienzo, un
  velo o el menú lateral no). `pisoDeLaOferta` da la altura, con 16 px de aire. `lib/guias/reglas.ts`, con su prueba (las medidas de Finanzas
  ▸ Dinero, la insignia en otra columna, el Lienzo y el celular con la isla).
- **Mientras está abierta, la pantalla deja al final el alto que ella ocupa** (`reservaDeLaOferta`: piso + alto + 16 px), como ya hacía la
  barra de Finanzas en `telar.css`: un espacio al final del `<main>` y `scroll-padding-bottom` para que el control al que llega el Tab no quede
  tapado (WCAG 2.4.11). `estilos/guias.css`, solo en pantalla (al imprimir no hay oferta ni aire).
- **Lo mide `components/guias/useOfertaSinTapar.ts`** antes de pintar (la tarjeta aparece ya en su lugar, sin saltar), de nuevo si cambia la
  ventana o la tarjeta, y al cerrarse quita la reserva.
- **No se cierra sola ni cambia de lugar:** se ofrece una sola vez por persona y pantalla (ADR-0389), así que cerrarla por su cuenta la perdería.

## Medido
- **Al responder con la página al fondo** («Ahora no»), a 1440 en oscuro y a 375 en claro: el aire y la reserva se van, el alto de la página no
  cambia (lo sostiene `<PaginaEstable>`, ADR-0185) y «Ver todas con filtros» no se mueve un píxel (y = 376 y y = 387, antes y después).
- **Vender y Rendimiento**, a 1440 y 375 en claro: con la página al fondo, 0 tapados y nada fijo pisado. Vender a 375 px al entrar, con la oferta
  sobre la insignia de la estación y sin tapar nada: `capturas/2026-12-22-guia-oferta-vender-375-claro.jpg` (PL-105).
- **Pruebas:** `lib/guias/reglas.test.ts` (7 casos nuevos), `lib/guias.test.ts`, `arquitectura-cliente-servidor`, `antes-de-declarar`,
  `relleno-silencioso`, `hover-con-mouse`, `tema-colores`, `tema-tokens`, `esquina-suelta`, `letra-suelta`, `beige-plano`, `flujo-guiado-vista` y
  `movimiento-reglas`: 588 de 588. `tsc` y `eslint` sin errores.

## Revisado y descartado
- **En Vender, a 1440, al entrar la tarjeta queda sobre el pie del ticket** («Total» y «Cobrar»). El ticket es un panel alto, no algo que flota
  abajo, y no hay dónde apoyarse encima de él; se saca bajando la pantalla (con la página al fondo no tapa nada) o respondiendo a la oferta, que
  es lo que se le pide a quien entra por primera vez.
- **Al entrar sigue tapando lo que haya detrás en ese momento:** es una tarjeta que flota. Lo que se arregló es que nada quede debajo sin forma
  de sacarlo, ni encima de otra pieza que flota.

## No medido
- **Su cara:** sigue siendo papel sólido con borde de arena, y la regla del vidrio pide que lo que flota sobre contenido que se desplaza lleve
  el vidrio de lo que flota. Cambiarla es de diseño: Felipe la elige mirando.
- **Una isla que aparece después de la oferta** (el ticket de Vender en el celular, al agregar la primera prenda): la oferta se mide al aparecer
  y al cambiar la ventana, no cuando aparece otra pieza.
- Otras cuentas: solo admin.
