# Formidable · Compras ▸ Mis compras en escritorio (Inicio, Mis envíos, Compré ropa con «Tu compra», hojas de plata y gasto)

## Pasada rápida · 2026-10-26 (solo el paso 1: medir; sin agentes, sin prueba ciega)

- **Alcance:** lo que se construyó el 2026-10-26 en los PR #1344 a #1368 (Mis envíos, el código del envío, las propuestas A de PC, la ronda
  vacía, «Tu compra»). **No hay notas de leyes:** «sin evidencia no hay nota», y la prueba ciega y la colaboradora real **están sin hacer**.
- **Entorno:** banco propio (`cayla-miscompras`), cuenta Admin (Felipe) y una integrante (Micaela, ronda recién abierta), `medir-oficio.js` a
  1440, 1024 y 375 px; capturas a 1024, 1280, 1440 y 1920 px, claro y oscuro.

### Medido (Inicio, 1440 y 1024 px)
- 0 textos con poco contraste y 0 rojos de más. Los blancos bajo 24 px son tres piezas del sistema, no de esta pantalla: «Ver todos»
  (`EnlaceVer`, 92×14 px), «Ver 4» (`BotonVerMas`, 55×20 px) y «Salir» del marco. Se dejan para quien decida la pieza (cambiarlas mueve todo el ERP).
- Los textos de 10 a 11 px son el marco (lateral, cabecera) y las versalitas del sistema.

### Defectos encontrados y cerrados en la rama (con captura antes/después a 1024 px)
| Dónde | Antes (1024 px) | Después |
|---|---|---|
| Inicio con la ronda abierta | Tres columnas que no caben: «Manda» a 150 px de ancho, el registro de la ronda cortado y la página con scroll horizontal | Tres columnas desde 1280 px; de 1024 a 1279, dos: «Manda» y el registro apilados en la segunda. Sin desborde a 1024, 1280 y 1920 |
| Mis envíos (tabla) | La columna «Tienda» colapsaba a 0 (las filas no decían a qué tienda), «Tienda» y «Salió» encimadas en el encabezado y las pestañas cortadas por el buscador | De 1024 a 1279: sin «Fardos» ni «Ronda» (el detalle los trae), columnas más chicas y la barra de pestañas, buscador y filtros apilada hasta 1280 |
| Compré ropa, paso 3 («El papel y el pago») | Dos columnas dentro de una columna de 370 px: «Paga Compras» cortado y «Transferencia» ilegible | Una columna hasta 1279 px (el papel y el pago uno bajo otro) y dos desde 1280 |

### Lo que sobra (ley 8) y lo que no se pidió
- Sobra, y no se hace: nada que se pueda quitar sin perder información.
- Lo que Felipe no pidió y importa: «Seguir» de «Compré ropa» sigue en cada paso, no dentro de «Tu compra» (la maqueta lo ponía en el panel); y
  los tres blancos pequeños de arriba, que son del sistema.

### Pendiente de esta pasada
- Prueba ciega (agente sin contexto) y, si Felipe puede, una colaboradora real, sobre «Mandar → código», «Mis envíos» y «Tu compra».
- Concurrencia (dos personas mandando a la misma tienda a la vez: lo cubre `mandar_compras_a_tienda`, que ya serializa por compradora, no por tienda), caída
  de la base (Mis envíos dice «No se pudieron leer tus envíos» y Mis compras sigue sin ellos) y persona sin contexto: **sin probar**.

## El rediseño (ADR-0782) · 2026-12-29

- **Alcance:** la portada, la mesa y las hojas de mandar, cerrar y corregir, con las capturas de `docs/capturas/2026-12-29-mis-compras-mesa/`.
- **Prueba ciega:** un agente sin contexto, solo mirando seis capturas. Entendió las seis y supo qué tocar en cada una; sacó bien cuánto queda, qué falta
  mandar y a dónde, y quién paga lo «Sin pagar». **No es una colaboradora de verdad:** eso sigue sin hacer. No se pone nota porque faltó el revisor escéptico.

| Qué dudó | Qué se hizo |
|---|---|
| La portada decía «44 de 94 ya salieron» y la mesa mostraba 24 | **Arreglado:** una compra que salió a medias dice «20 de 40» |
| «Falta Lima, 0413»: ¿falta mandar a Lima, o algo de Lima? | **Arreglado:** «Lima, 0413», como las demás filas |
| «Total del papel» sin su visto al corregir | No es defecto: en la captura se estaba escribiendo ahí |
| La hoja de cerrar decía otra ronda que la portada | No es defecto: las capturas se sacaron con dos rondas de prueba |

**Los tres cambios propuestos, hechos con el OK de Felipe (2026-12-30):**
1. Sin los círculos punteados de «Por mandar»: parecían casillas para marcar y el título ya lo dice. De paso, las cantidades calzan en columna con la
   del título. La que ya salió conserva su visto.
2. «Es el 0416» → «Usar el 0416»: no se supo si el número ya estaba puesto o había que tocarlo.
3. La nota de la plata sin confirmar dice cuánto es de cada lado: «S/ 4,800.00: S/ 2,300.00 de esta ronda y S/ 2,500.00 de rondas anteriores». Así calza con
   «Te dieron». Si todo es de esta ronda, o la cuenta no cuadra con la de la base, dice solo el total. Se probó «de antes» y se descartó: al lado de «Ya
   tenías 875.00» sonaba a lo mismo con otro monto.

**No se repitió la prueba ciega** después de estos tres cambios.
