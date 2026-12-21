# Auditoría al milímetro — Recibir mercadería en el teléfono (`/recibir/envio/[id]` y `/recibir`) · 2026-12-21 · rama `claude/responsive-recibir-mercaderia-mobile-34be8f` (464252c42)

Medido: 375×812 claro (táctil, `pointer: coarse`) · 1440×900 claro · 1440 oscuro · quieto. Servidor `http://localhost:3010`, base local, cuenta del seed.
Motor: Playwright con los seis medidores (`milimetro`, `espacio`, `tipografia`, `color`, `textos`, `movimiento`) pegados enteros con `page.evaluate`.
Envío ENV-001252 (sin aviso). Otro agente lo editaba a la vez (Vestido Sofía pasó a «Llevar al stock», Polo Marea pasó a Polo Mar): las vistas se midieron
sobre el estado de cada momento. No se guardó nada: el destello de − y + se midió poniendo `data-destello` a mano.
Resumen: 0 graves · 3 medias · 3 leves nacidas con 464252c42; de antes, 1 grave (foco tapado por la isla) y 2 medias. La computadora no se rompió.

## Nacido con este commit

### Medias
1. «Es nueva» y «Ya la tenemos» miden 158,5 × **43 px** con el dedo. Sin su frase (`max-sm:sr-only`), cada opción quedó en una línea y sin alto mínimo.
   Está en `NuevoModelo.tsx:266` y `recibir-mesa.css:486` (`.rc-opcion`, padding de 10 px y sin `min-height`). La regla del repo pide 44 px con el dedo (`vidrio.md`, `tacto:medir`).
   WCAG 2.5.8 AA (24 px) se cumple. Va a `/espacio`.
2. En la placa de una prenda nueva a 375 px, «Contó Felipe Alvarez» sale cortado en «Contó Felipe Al…»: `.rc-guardado` muestra 113 px de los 132 que necesita.
   Comparte la fila con «Añadir foto» y el lápiz. Está en `recibir-mesa.css:423-424` (corte con elipsis a propósito). Va a `/textos`.
3. El latido del número en Tallas usa una curva escrita a mano, `cubic-bezier(0.2, 0.7, 0.3, 1)`, y crece hasta `scale(1.22)`. Está en `TallasDeLaPlaca.tsx:27` y `:355`.
   La curva del repo es `--ease-cayla`, `cubic-bezier(0.32, 0.72, 0.24, 1)` (ADR-0136 y ADR-0625, como en `useFlip.ts:49`). Los 240 ms y la pregunta a `prefiereQuieto()` están bien. Va a `/movimiento`.

### Leves
4. La galería de «Ya la tenemos», de a tres a 375 px, deja tarjetas de 102 px. En las tres se corta el código («CAYLA VES…»), y el rótulo de `<SinFoto>` baja a 8 px.
   Está en `recibir-mesa.css:508`.
5. En la hoja de la lista a 375 px, la cabeza «Vestidos» parte su resumen («12 contadas · 2 / modelos») y ocupa tres renglones en vez de dos. Está en `recibir-mesa.css:184`
   (`.rc-cat-resumen` con `white-space: normal`, al lado del tacho, el +, el visto y la flecha).
6. A 1440 px, «Dejar para después» se fue al pie del paso «Crear la prenda» y quedó a unos 400 px de «Crear o asociar». La acción se separa de la tarjeta que decide (proximidad).
   Está en `PlacaDelModelo.tsx`, en `pieDelPaso`.

## Ya estaba antes
- **Grave**, WCAG 2.4.11 AA: a 375 px, el foco de teclado queda tapado entero por la isla (`div.barra-abajo.rc-isla`). Pasa en «Vestido Antonella», el enlace de «Faltan tallas».
  No hay `scroll-padding-bottom`: es la propuesta 5 de /milimetro.
- **Media:** blancos de menos de 44 px con el dedo. «Más acciones de este envío» mide 34 px; los tachos de la lista, 28 y 32 px; la × de cada talla, 24 px
  (`.rc-talla-quitar`, `recibir-mesa.css:541`, que ahora también va en la fila de tallas de las tarjetas); «¿Llegó algo dañado?» mide 24 px de alto.
- **Media:** «Es nueva» abre con el foco en «El nombre», también con el dedo (medido con un toque), y el teclado sube solo. Esta rama lo quitó en «Ya la tenemos» y en «Editar», no aquí.
- Leve: el «·» separa datos en «12 contadas · 2 modelos» y en «Admin · queda a tu nombre» (ADR-0716). En oscuro, ese chip da 4,22:1 (no concluyente).

## Decidido a propósito
- Los avisos de envíos a medias de `/recibir` son botones sin frase (Felipe 2026-12-21): el ícono, el número y la flecha. La frase («6 de 12 ya en stock, desde hace 4 días»)
  queda en `aria-label` y `title`. Con el dedo no hay `title`: el que toca solo ve el número y el ícono ámbar.
- «Crear la prenda»: su nombre se ve en el teléfono y queda para el lector en la computadora.

## Lo que se comprobó bien
- 375 px: no se desplaza de lado (`scrollWidth` = 375). Las tallas van en tarjetas por color, y el destello verde o tinta se ve.
- 375 px: «Editar», abierta con un toque, lleva el foco a la hoja y no a un campo. Mientras se escribe en el buscador de «Ya la tenemos», el pie se aparta (`display: none`).
- 1440 px: la tabla de tallas sigue siendo tabla, las opciones conservan su frase y «Con el celular» sigue a la vista. «Editar» trae categoría y marca en dos columnas.
- 1440 px: en oscuro no hay fallas nuevas, y en quieto hay 0 animaciones.

## Sin medir
- El teclado real del iPhone, porque la emulación no lo abre. Con el pie apartado, la hoja de «Ya la tenemos» se encoge en la emulación y el buscador **baja** 68 px (y 367 → 435).
  Falta comprobar en un iPhone que de verdad sube.
- La vibración (`vibrarAlTocar`) y el latido con las animaciones encendidas: no se tocó − ni + para no escribir en el envío.
- `movimiento` grabando: solo se tomó la foto quieta.
