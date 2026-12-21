# Formidable (rápido) — Inventario ▸ Traslados ▸ Guías de remisión y la hoja «Nueva guía de remisión» · 2026-12-16 · `claude/guia-remision-privado-y-sin-traslado`

Modo `rapido`: solo la medición (paso 1), sin prueba ciega ni agentes. Medido con `referencia/medir-oficio.js` a 1440 × 900, 1024 × 768 y 375 × 812
(este último con tacto) sobre `/inventario/traslados/guias`, la hoja «Nueva guía de remisión» en su fase 1 y en su fase 2 (vehículo propio), en una base
local con el seed. Más los escáneres: `pnpm focus` (la hoja, `aplicada`; las tres páginas solo se leen) y `pnpm sugerir` (0 ejemplos estáticos por revisar).

## Medido

- **Oficio, en las piezas nuevas:** 0 textos chicos, 0 con poco contraste, 0 huecos fuera de la escala, 0 bordes casi alineados que sean de esta
  pantalla. Lo que el medidor cuenta (3 a 5 bordes casi alineados de 1 a 3 px, 3 a 4 de 8 comprobaciones) es del marco (la etiqueta del menú, el
  buscador de la cabecera, un `sr-only` de «Paso 1:»).
- **Blancos bajo el mínimo:** «Es otro vehículo» y «Es otra persona» (104 × 21) son `btn-enlace`, que con el dedo `tacto.css` lleva a 44 con su área
  invisible (el medidor mide la caja, no esa área); el calendario de `CampoFecha` y los − + de `PasoCantidad` son piezas del sistema.
- **Una acción principal por vista:** en la lista, «Nueva guía de remisión»; en la fase 1, «Siguiente»; en la fase 2, «Emitir y enviar a SUNAT».

## Observado (sin agentes)

- **Ley 1, sin manual:** la fase 1 pregunta tres cosas en el orden en que se piensan (de dónde sale, a dónde llega, qué va); la fase 2, cómo viaja,
  y ese bloque trae lo que la ley pide según la respuesta (empresa: su RUC; vehículo propio: placa y quien maneja). El pie dice «Sigue: …».
- **Ley 2, una pregunta:** la lista responde «¿qué guías salieron y cómo les fue con SUNAT?»: número, ruta, si vino de un traslado y el chip de SUNAT.
- **Ley 3, simplicidad profunda:** la guía sin traslado declara la categoría y la cantidad, no el modelo (Felipe: «solo la categoría a lo mucho»).
- **Ley 7, perdonar:** la fase 2 vuelve a la 1 con la flecha y conserva lo elegido (lo probó `/chaos`, NAV-11); emitir es irreversible y no se
  confirma dos veces: el botón dice lo que hace («Emitir y enviar a SUNAT») y la vista previa «Así sale la guía» está a la vista antes.
- **Ley 9, de punta a punta:** a 375 la vista previa va plegada arriba con su resumen de una línea, la fase 2 se abre arriba y lleva la luz al
  primer bloque que falta; sin vehículos guardados, el combo dice «Agrega el vehículo» y el enlace abre el alta en el mismo lugar.

## Sin medir

- Prueba ciega con una persona sin contexto (sin agentes en este modo) y con una integrante del Taller, que es quien más la va a usar.
- La lista con cientos de guías (la base local tiene 15).
