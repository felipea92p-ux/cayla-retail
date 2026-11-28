# Auditoría al milímetro — Apuntar una bolsa (`/compras/mi-plata/bolsa`, ADR-0721 paso 1) · 2026-11-28 · claude/simplificar-compras-6b111f @ 608ae2e83
Medido: 1440×900 claro quieto · 375×812 claro · 1440×900 oscuro vivo · foco con el teclado (Tab de verdad)     Servidor: `http://localhost:3011` (esta worktree, contra la pila propia `cayla-bolsas`, con datos inventados)
Resumen: 0 graves · 1 media corregida el mismo día (proximidad del tipo de papel a 375 px) · 3 leves de piezas que ya existían · 2 «revisar» que resultaron falsos

Cómo se midió: la pantalla vacía y con dos tiendas elegidas (el bloque «¿Cuánto va a cada tienda?» abierto), con la cuenta del seed. Los medidores
`milimetro` (estados y foco), `espacio`, `tipografia`, `color`, `movimiento` y `textos` se sirvieron desde una copia temporal en `public/__milimetro/`
(borrada al terminar) y corrieron con raíz `main form`. Lo marcado «revisar» se confirmó con `grep`.

Lo que salió bien, medido: 19 controles enfocados con Tab, todos con su anillo y ninguno tapado · 0 blancos de menos de 24 px con mouse · 0 desbordes
a 375 px (`scrollWidth` 375) · 0 letras por debajo de 13 px · 0 cifras sin tabulares y 0 montos partibles · 0 textos que fallan contraste en claro ni en
oscuro (52 y 55 medidos; 5 a 7 «APCA a mirar» de 6,4:1 o más, que pasan AA) · 0 rojos en la pantalla · 0 animaciones quieto; vivo, 3, todas del marco y de
la guía de foco, terminadas a los 1,4 s y sin bucles · `/textos`: sin fallas medibles · ancho completo: el bloque más ancho ocupa el 100 % del útil.

## Graves

Ninguno.

## Medias

1. **Corregida.** A 375 px las píldoras de «¿Qué papel te dieron?» bajan a una segunda fila con 8 px entre filas y solo 6 px entre el título y el grupo
   (proximidad rota: el grupo parecía dos). `components/mi-plata/ApuntarBolsa.tsx:440` pasa a `gap-x-2 gap-y-1`; vuelto a medir: 0 grupos rotos.

## Leves (de piezas que ya existían, no de este PR)

1. La línea «pendiente» de la guía de foco («Tómale una foto al ticket.») sale a 13 px con `text-tinta/80`: es de `CampoGuiado`, igual en toda pantalla
   con guía. Es una etiqueta, no lectura; si Felipe la quiere a 14, se cambia en la pieza.
2. A 375 px la flecha «Volver a Mis compras» mide 42×42, 2 px bajo los 44 del dedo: es de `EncabezadoPagina` en todo el ERP.
3. El medidor de color marca el `input.sr-only` de la foto como control sin borde: es el campo escondido de `TarjetaFoto` (lo que se toca es su
   etiqueta, que sí pasa).

## Revisar que resultaron falsos

- `cargando.esperaEscritaAMano` en «Guardar bolsa»: es `<Boton cargando textoCargando>` (`ApuntarBolsa.tsx:497`); el medidor vio el texto escondido.
- `hover` (2): `.barra-t:hover` y `.parecidas-punto:hover::after` son reglas globales de otras piezas, no de esta pantalla.

## No medido aquí

- La confirmación (las tarjetas de los stickers) y la hoja «Mandar a la tienda» con bolsas: la hoja ya existía y solo cambió su contenido; se recorrieron
  en el navegador al construir (ADR-0721, «Lo construido») y las ataca `/chaos` (`docs/chaos/`).
- El color a 375 px no concluye en el panel emulado (el medidor ve los textos «tapados»); los tokens son los mismos que a 1440, donde pasan.
