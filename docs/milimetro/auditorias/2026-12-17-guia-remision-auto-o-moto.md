# Auditoría al milímetro — Traslados ▸ una guía de remisión: rechazada, corregida y con su PDF · 2026-12-17 · rama `claude/guia-remision-auto-o-moto`

Observado: 800×600 claro y 375×812 claro, en `/inventario/traslados/guias/[id]` y en la hoja «Corregir la guía», con `next dev` de esta worktree, la base local y el Lucode falso
(que ahora rechaza lo que SUNAT rechaza). Lo que cambia a la vista es poco y todo con piezas del sistema: «Descargar PDF» (`<BotonDescargar>`), el dato «Reemplaza a» (`<ParDato>`),
el texto del aviso de una rechazada (`<Aviso>`), la etiqueta «Corregir y emitir de nuevo» (`<Boton>`, negro solo si la guía está rechazada) y la fila «Viaja en» de «Así sale la guía».
Los medidores de Playwright no se corrieron esta vez (la máquina iba con carga de 110 y se reinició a media prueba): todo es lectura de las capturas.
Resumen: 0 graves · 0 medias · 2 leves abiertas.

![La guía corregida a 375: «Reemplaza a» y los dos botones](capturas/2026-12-17-guia-reemplaza-y-pdf-375.jpg)
![La guía rechazada, 800](capturas/2026-12-17-guia-rechazada-800.jpg)
![La misma guía, corregida y aceptada con el número siguiente, 800](capturas/2026-12-17-guia-corregida-800.jpg)

## Graves
Ninguna.

## Medias
Ninguna.

## Leves
1. A 375 «Imprimir la guía» y «Descargar PDF» quedan uno bajo el otro con anchos distintos (cada uno a su medida): es como apila `flex-wrap` en todo el ERP; no se fuerza a ancho completo. `[Práctica]` /espacio.
2. El motivo de una rechazada es el texto genérico de Lucode («compruebe sus datos o comuniquese con soporte…»), sin el código de SUNAT: Lucode no lo da por ninguna vía. Se le suma «Corrígela: sale con el número siguiente.», que dice qué hacer. `[Práctica]` /textos.

## Decidido a propósito
- «Corregir y emitir de nuevo» va negro (primario) solo en una rechazada: es lo único que queda por hacer. En una pendiente sigue fantasma junto a «Enviar a SUNAT».
- «Descargar PDF» aparece solo en una guía aceptada, igual que «Imprimir la guía»: una guía que SUNAT no aceptó no tiene papel válido.
- «Preguntar a SUNAT cómo va» ya no abre la hoja de responsable: preguntar no firma nada, y la pantalla ya pregunta sola al abrirse.
