# 2026-12-30 — Recibir: abre en «Por cerrar» y la fila completa trae «Seguir» y «Cerrar»

- **Qué:** la tarjeta de envíos de `/recibir` abre en «Por cerrar» cuando hay algo ahí (`vistaInicial`, `apps/web/lib/envios-de-la-sede-reglas.ts`); si no, en la primera vista con algo. Una fila completa trae dos botones: «Seguir» entra al envío para sumarle prendas y «Cerrar» abre la hoja de «Cerrar juntos» con ese solo envío (`EnviosDeLaSede.tsx`).
- **Por qué:** Felipe 2026-12-30: casi todo se recibe sin aviso; el envío completo se cierra o se le siguen sumando prendas.
- **Verificado:** vitest de reglas, guías y unificar; tipos y lint. Falta mirarlo en el navegador.
- **También:** en la lista «En el stock» de un envío, la fila de la categoría ya no lleva foto (`PartesDeLaLista.tsx`): repetía la de su primera prenda y la categoría parecía una prenda más.
- **Y abierta va marcada:** la fila de la categoría abierta lleva el relleno de «lo elegido» (`--gota-marca`, `recibir-lista.css`), para leerse como título de sus prendas.
