# Auditoría al milímetro — la hoja del Libro de Reclamaciones (`/tienda-web/libro-de-reclamaciones`, el cajón) · 2026-12-01 · `claude/libro-reclamaciones-legal-f98b90`

Medido en local con los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, servidos desde una carpeta
temporal de `public/` (borrada después) y pasados por `javascript_tool`, solo dentro del cajón (`window.__milimetro = { raiz: '[role="dialog"]' }`).
La hoja se dibujó con datos inventados en una página temporal (`app/auth/prueba-libro`, borrada), una queja sin teléfono ni domicilio y por
responder, que es el caso que cambia este PR. Vistas: 1440 × 900 en claro, 1440 en oscuro (color) y 375 × 812, quieto (de fábrica).

Lo que cambia el PR: la frase bajo «La respuesta de CAYLA» («Le llega a … Di qué hace CAYLA y, si no le das lo que pide, por qué.») y
que las filas «Teléfono» y «Domicilio» no se dibujan cuando el cliente no los dio.

Resumen: **0 graves · 0 medias · 0 leves del cambio** · 3 cosas heredadas, abajo.

## Medido

| Medidor | 1440 claro | 375 | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | sin hallazgos | sin hallazgos | sin hallazgos |
| `/espacio` | 0 blancos bajo 24 px; 7 valores fuera de escala, 6 dentro de piezas decididas | igual; 0 bajo 44 px con dedo | — |
| `/tipografia` | 1 lectura bajo 14 px, 2 interlineados cortos, 1 cifra proporcional | igual | — |
| `/color` | 31 textos, 0 fallan; 1 control, 0 falla; 0 rojos | — | 31 textos, 0 fallan |
| `/movimiento` | 0 animaciones (quieto) | — | — |
| `/textos` | sin fallas | sin fallas | — |

La frase nueva cabe en dos líneas a 375 px, sin cortarse (313 px de ancho, sin desborde).

## Heredado (no lo cambia este PR)

1. **El pie de `<Campo>` va a 13 px con interlineado de 1,25** («lectura bajo 14» y «interlineado corto» del medidor). Es la letra que la pieza
   decidida `<Campo pie>` da a todo pie de campo en el ERP; la frase de este PR la hereda. Leve; va a `/tipografia` si se quiere subir el pie.
2. **La línea bajo el título separa con «·»** («Llegó el 1 dic. · Tienda online · Libro LR-WEB-01»). Lo pide «Separar sin punto» (ADR-0716);
   el módulo no está en la lista `MODULOS` de su prueba todavía. Media; cuando se limpie el módulo.
3. **«Hoja N.° 000002-2026» se parte entre «N.» y «°»** a 375 px. Pide un espacio que no se parte entre «N.°» y el número. Leve.
