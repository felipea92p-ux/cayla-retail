# Auditoría al milímetro — Traslados ▸ Devolver al Taller (la lista y su hoja) · 2026-12-08 · `claude/business-units-empresa-40d327`

Medido: `/inventario/traslados/devolver` en Trujillo, la lista y la hoja «Devolver» abierta, a 1440×900 y a 375×812, en claro y en oscuro,
quieto y vivo. Servidor local contra un Postgres desechable con la 7c (ADR-0738) pegada y datos inventados (Pantalón Carla: 3 de la talla 34
por devolver).
Resumen: **0 graves · 0 medias · 0 leves de la pantalla nueva** · 1 cosa heredada de la matriz de tallas, abajo.

Pantalla nueva armada solo con piezas decididas: `<EncabezadoPagina>` con `<Volver>`, `<Vacio>`, `<Aviso tono="error">`, bloques en `vd-placa`
con `rounded-tarjeta`, `<Boton peso="primario">`, y la hoja `<Modal variante="hoja" tamano="mediana">` con `MatrizCantidades` (la de «Lo que ofrece
el Taller»), `<ComboResponsable>`, `<CampoGuiado>`/`<PieGuia>`, `<Boton confirma={guia} cargando textoCargando>` y `pie-acciones` +
`pie-hoja-fijo`. No hay pieza nueva.

## Medido

| Medidor | 1440 claro | 375 claro | Oscuro | Quieto / vivo |
|---|---|---|---|---|
| `/milimetro` (estados) | lista: 0 hallazgos; 25 controles con anillo, ninguno tapado | hoja: 0 apagados, 0 errores sueltos, 0 etiquetas que falten | 0 hallazgos | 0 bucles |
| `/espacio` | 0 fuera de escala; ocupa el ancho útil entero (1108 de 1108 px) | 0 blancos bajo 44 px con dedo | — | — |
| `/tipografia` | 0 lectura bajo 14 px; tamaños 13 · 14 · 16 · 18 · 46 | hoja: solo el chip del responsable a 13 px (pieza compartida, permitido) | — | — |
| `/color` | 30 textos, 0 fallan | hoja: 0 textos fallan | lista y hoja: 0 textos fallan (medido con el tema ya puesto: a los 400 ms marcaba 3 a mitad del cambio) | — |
| `/movimiento` | no aplica en la lista | — | — | hoja viva: 14 animaciones de `<Modal>` (cascada), 0 bucles, todo quieto a los 1400 ms |
| `/textos` | 0 fallas medibles | hoja: 0 | — | — |

Revisado a ojo: `/color` marca la celda de la matriz «sin borde ni relleno»; el borde lo dibuja la caja de la celda (taupe, visible en la captura),
no el `<input>`. `/milimetro` marca el botón «Devolver al Taller / Devolviendo…» como espera escrita a mano: es `<Boton cargando textoCargando>`,
que guarda las dos palabras para no cambiar de ancho.

## Estados de la hoja

| Estado | Qué se ve | Nota |
|---|---|---|
| default | matriz con lo que se puede en gris (fantasma), combo de quién, «Devolver al Taller» | — |
| focus-visible | anillo de 2 px en botones y combo | la celda de la matriz: ver «Heredado» |
| disabled | nada se apaga por lo que falta: el botón confirma con la guía (`confirma={guia}`) | ADR-0611, mejora 4 |
| loading | «Devolviendo…» con su hilo, sin cambiar de ancho; la hoja queda `bloqueado` | — |
| error | más de lo que se puede: la guía lo dice en «Cuántas devuelves» y no guarda; un error de la base va en `avisar.error` | — |
| vacío | la lista sin nada: `<Vacio>` con el ícono de devolver | — |
| selected, read-only | no aplica: no hay nada que elegir ni que solo se lea | — |

## Heredado (no es de este cambio)

`MatrizCantidades` (`components/alta-producto/MatrizCantidades.tsx`): con el foco, la celda muestra el cursor pero no cambia su borde
(`outline: none`, sin halo). Pasa igual en «Lo que ofrece el Taller» y en Nuevo producto. Las matrices de tallas quedan fuera de la familia
`campo` (`unificar.md`); si se suman, es trabajo de `/unificar`.
