# 2026-12-30 — Recibir: auditoría al milímetro de lo subido en #2223 y #2224

- **Qué:** se auditó en el navegador la portada de Recibir y la prenda «En el stock» (1440, 375, oscuro, quieto; 8 anchos para los textos) y se corrigieron cuatro cosas de estilo: un nombre largo que se partía a media palabra a 1280 px, la columna de botones (160 → 168 px), el total de la prenda 10 px fuera del borde de su tabla y «Seguir» con sangría en el celular.
- **Por qué:** los dos PR se subieron sin mirarlos en el navegador y el primero salió desalineado; Felipe pidió la auditoría.
- **Verificado:** medido antes y después en `http://auditoria.localhost:3147`; `textos:cortados` sin cortes entre 672 textos; 357 pruebas de estilo en verde. Informe: `docs/milimetro/auditorias/2026-12-30-recibir-portada-y-en-el-stock.md`.
- **También:** la categoría abierta de «En el stock» pasó a un bloque: ella y sus prendas en un mismo panel hundido. Felipe lo eligió mirando cinco opciones dibujadas sobre la pantalla real (`recibir-lista.css`, `PartesDeLaLista.tsx`: `data-abierta`).
