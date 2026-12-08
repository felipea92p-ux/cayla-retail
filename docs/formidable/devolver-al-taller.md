# Formidable — Traslados ▸ Devolver al Taller (la lista y su hoja) · 2026-12-08

Rama `claude/business-units-empresa-40d327` (ADR-0738, 7c-2). Escritorio primero: la usa una tienda desde su terminal; 375 px se adapta.
Antes pasó por `/milimetro auditar` (`docs/milimetro/auditorias/2026-12-08-devolver-al-taller.md`: 0 graves, 0 medias, 0 leves).

**Notas:** leyes **7,9** · oficio **9**.

## Medido

- `medir-oficio.js` a 1440 × 900: lista y hoja sin blancos bajo el mínimo, sin poco contraste, sin texto chico. Lo que marca (bordes a 1–3 px,
  radios) es del menú y de la matriz compartida.
- A 375 × 812: lo que marca bajo 44 px es del menú; `/espacio`, que cuenta el área de `tacto.css`, mide 0 blancos bajo 44 con el dedo.
- `pnpm sugerir`: 0 ejemplos escritos a mano. `pnpm focus`: la guía vive en la hoja (`DevolverAlTallerModal`), igual que en «Lo que ofrece el
  Taller»; `lib/guia-de-foco.test.ts` la encuentra.
- `scripts/rendimiento/ui.mjs`: dos lecturas seguidas sin streaming (la segunda necesita la sede de la primera), como en las ofertas.

## Prueba ciega (Observado)

Un agente sin contexto, en Trujillo, con la tarea «Algunas prendas que te mandó el Taller no se venden. Mándale de vuelta 2 de ellas al Taller».
Arrancó en Traslados.
- **Lectura de 5 s:** «la pantalla para mover prendas entre tiendas»; vio «Devolver al Taller» y supo que era lo siguiente. Pasa.
- **Primer intento:** completó la tarea sin pedir ayuda (caja Nº 24, 2 prendas) y lo comprobó en el pase y en la lista. Pasa.
- **Dudas:**
  - el «3» gris de la celda: no supo si ya venía escrito o era una pista; lo tomó como el máximo;
  - «Llenar todas con»: no supo para qué sirve;
  - «Admin · queda a tu nombre»: no supo quién es Admin (pieza compartida del responsable);
  - el aviso de la guía de Traslados tapó el primer toque al botón.
- **Lo que no hizo lo que esperaba:**
  - tras «Devolver 2 prendas» la hoja se cerró y la lista siguió diciendo «3» unos 2 s antes de abrir la caja;
  - la pestaña «Envías» no mostró la caja nueva hasta recargar.

## Leyes

| Ley | Nota | Por qué |
|---|---|---|
| 1 Sin manual | 8 | la completó a la primera; dudó con el gris de la celda |
| 2 Una pregunta, una respuesta | 9 | un bloque por modelo, una acción |
| 3 Simplicidad profunda | 9 | lo a prueba primero lo decide la base; la persona solo dice cuántas |
| 4 Lenguaje de tienda | 8 | «hasta el 08/03» se entendió; «Admin» no (pieza compartida) |
| 5 Contenido primero | 7 | el bloque no muestra la prenda (sin miniatura) |
| 6 Lo difícil a un toque | 8 | el plazo de 90 días y lo que pasa con la caja, detrás del «?» de la cabecera |
| 7 Perdonar antes que preguntar | 9 | sin confirmación extra: la caja se anula si fue un error |
| 8 Quitar antes de agregar | 7 | «Llenar todas con» sobra para devolver |
| 9 De punta a punta | 6 | vacío y errores bien; la lista y «Envías» quedan viejas tras devolver, y un reintento tras una respuesta perdida falla |

## Los 3 cambios (Felipe dijo «los 3», 2026-12-08: aplicados)

1. **Tras devolver, la caja y la billetera al día** (ley 9). Antes: la hoja se cierra, la lista dice lo de antes 2 s y «Envías» no trae la
   caja. Después: la hoja queda en «Devolviendo…» hasta que abre la caja, y la billetera se refresca (`router.push` + `router.refresh`, como
   `PaseTraslado`). Se verifica repitiendo la tarea ciega: la caja aparece en «Envías» sin recargar.
2. **El gris se lee como tope** (ley 1). Antes: «Cuántas devuelves, por talla y color» con un 3 gris. Después: «Cuántas devuelves (en gris,
   cuántas puedes)». Se verifica con la prueba ciega: sin duda sobre el gris.
3. **Reintentar tras una respuesta perdida** (ley 9, hallazgo de `/chaos`). Antes: el segundo intento choca con «Lo que mandas ahora no es lo
   que se mandó la primera vez». Después: la fecha de llegada se fija con el intento, y reintentar devuelve la misma caja.

**Lo que sobra (ley 8):** «Llenar todas con» en esta hoja. Es de la matriz compartida (`MatrizCantidades`): va por `/unificar`.
**Lo que Felipe no pidió y importa más:** la miniatura de la prenda en cada bloque (`<MiniaturaPrenda>`), para reconocerla sin leer.

Antes de decir listo: **concurrencia**, diez sesiones a la vez sobre la última prenda, pasa una (`/chaos`, CON-09); **caída externa**, sin red la
hoja dice que no puede confirmar si se guardó; **persona sin contexto**, la prueba ciega la completó.

## Después de los cambios

Medido en el navegador con la base local, entrando a «Devolver al Taller» desde la billetera de Traslados (la que el navegador guarda):
- la etiqueta dice «Cuántas devuelves (en gris, cuántas puedes)»;
- con la respuesta perdida, el segundo intento abrió la caja Nº 28 sin error (una sola caja en la base);
- y «Envías» trajo la caja 28 sin recargar.
La regla del reintento quedó en `intentoDeDevolucion` (`lib/devolucion-taller-reglas.ts`, con su prueba). Falta repetir la prueba ciega con
una persona real.

