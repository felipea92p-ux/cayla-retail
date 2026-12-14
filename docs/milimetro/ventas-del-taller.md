# Ficha al milímetro: «Ventas» del Taller (Producción ▸ Ventas)

## 2026-12-08 · diseñar (ADR-0739, actividad 9)

**Qué es.** Lo que el Taller les vendió a las tiendas en un mes, para la gente del Taller: cuánto ya cobró, cuánto sigue a prueba en las tiendas, si
eso alcanza para su mes y, por tienda, lo entregado, lo devuelto, lo cobrado y lo que sigue a prueba. Sin sus gastos uno por uno ni la planilla
(Felipe, 2026-12-08). Solo mira: no guarda nada. **Para quién:** la gente del Taller, **desde el teléfono** y sin conocer el sistema: 375 px primero.
La lectura es `fn_ventas_del_taller(taller, mes)`, con el permiso de Producción.

### Árbol (reglas 1–3): todas las piezas ya existen

| Parte | Pieza del repo | Rama |
|---|---|---|
| La cabecera | `<EncabezadoPagina sede titulo="Ventas" subtitulo>`; el subtítulo va detrás del «?» | regla 1 (`titulo-pagina`) |
| El mes | `<SelectorMesEnUrl ruta mes actual>` («‹ Diciembre 2026 ›»), `?m=` en la URL | regla 1 (`mes`, 2026-10-17) |
| Las tres cifras | `<TarjetaCifra>` ×3 en `fin-cifras`: «Cobrado», «Sigue a prueba», «Para pagar tu mes» (`valor={null}` con su motivo si no se puede decir) | regla 1 (`cifra`) |
| Por tienda | `<Tabla>` + `<Encabezado>` + `fila()`/`celda()`; bajo su ancho pasa sola a su forma de celular | regla 1 (`tabla`) |
| El título de la tabla | `<TituloSeccion cuenta>` («Por tienda» con cuántas) | regla 1 (`titulo-seccion`) |
| Sin ventas en el mes | `<Vacio icono titulo>`, que dice qué hacer | regla 1 (`vacio`) |
| No se pudo leer | `<Aviso tono="error">` | regla 1 (`aviso`) |
| Fuera del Taller | `<ProduccionSoloEnTaller>`, como el resto de Producción | regla del repo |

Ningún color, letra, esquina ni movimiento propio: las piezas traen los suyos. `/espacio`, `/tipografia`, `/color` y `/movimiento` no dan valores
nuevos porque no hay pieza nueva; se miden en la auditoría al terminar (375 px, 1440 px, oscuro y quieto).

### Estados

Es una pantalla de lectura: los estados interactivos son los del selector de mes y los de la tabla, ya decididos.

| Estado | Qué se ve | Cómo se mide | Nivel |
|---|---|---|---|
| default | Las tres cifras y la tabla por tienda | `medir.js` · contraste | `[Norma]` 1.4.3 |
| hover / focus-visible / active | Los del selector de mes (sus flechas y su nombre) | `medir.js { foco: true }` | `[Norma]` 2.4.7 |
| selected | El mes elegido lo dice el selector | — | — |
| disabled | La flecha del mes siguiente, en el mes de hoy (la trae el selector) | `medir.js` · apagados | regla del repo |
| loading | El esqueleto de la ruta (`loading.tsx`), bajo el menú (ADR-0623) | — | regla del repo (ADR-0149) |
| error | `<Aviso tono="error">` en vez de cifras: «No se pudieron leer las ventas del Taller.» | — | `[Norma]` 1.4.1 |
| vacío | Sin ventas en el mes: `<Vacio>` «Este mes no les vendiste a las tiendas» con «Las cajas que mandas aparecen aquí cuando la tienda las recibe.» | `medir.js` | `[Práctica]` NN/g |
| read-only | Todo es de lectura: cifras con contraste completo, nada apagado | `medir.js` · contraste | `[Práctica]` |
| quieto | Las cifras y la tabla sin movimiento; nada parpadea | `data-movimiento="quieto"` | `[Norma]` 2.3.3 |

### Texto (pocas palabras, lenguaje de taller)

- Título: «Ventas». Subtítulo (detrás del «?»): «Lo que les vendiste a las tiendas: lo que ya cobraste, lo que sigue a prueba y lo que te devolvieron.»
- Cifras:
  - «Cobrado»: S/ X, con «sin IGV» debajo.
  - «Sigue a prueba»: S/ Y, con «se cobra cuando la tienda lo vende».
  - «Para pagar tu mes»: hace falta S/ Z cobrado, con «te faltan S/ W» o «ya lo cubres».
  - Sin dato, su motivo: «Falta la planilla del Taller», «Este mes todavía no cobraste nada», «Lo que cobras no deja margen: revisa tu precio».
- Tabla: «Tienda» · «Entregado» · «Devuelto» · «Cobrado» · «Sigue a prueba». Una celda en cero es «—».
- Vacío: «Este mes no les vendiste a las tiendas».

### Cómo se mide

- 375 px, 1440 px y oscuro en el navegador, con la base local (`preview_start`), parado en el Taller.
- `lib/ventas-del-taller-reglas.test.ts` para el veredicto (la misma cuenta que el equilibrio: gastos ÷ margen %).
- `pnpm pruebas:ventas-del-taller` para las cifras de la base.
