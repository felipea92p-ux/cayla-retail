# Ficha al milímetro: la portada de Recibir

**Pieza:** las dos placas de arriba («Sigue aquí» y los completos) y la tarjeta de los envíos. **Ruta:** `/recibir`. **Fecha:** 2026-12-29. **ADR:** 0781.
**Referencia aprobada por Felipe:** `docs/maquetas/recibir-tres-toques-2026-12/`. **Estilos:** `apps/web/app/estilos/vidrio/recibir-portada.css`.

La primera versión se armó con la tabla de siempre (`<TablaViva>`) y Felipe la devolvió: «Ojo que no está igual». La cara la manda la maqueta; las piezas del
ERP se usan donde dan esa misma cara y aquí reciben su medida.

## Qué piezas se usan

| Parte | Pieza del repo | Nota |
|---|---|---|
| Cabecera | `<EncabezadoPagina acciones>` | la de todas las pantallas; «Prendas de BHKM» y «Sin aviso» |
| Foto de una prenda | `<ImagenDePrenda>` con `<SinFoto>` | sobre la tela; contada sin decir cuál, su categoría en tinta |
| Avance | `<BarraAvance>` | 8 px, lisa; ámbar si falta, verde completa |
| Pestañas | `<SegmentoDeslizante forma="modo">` | son cuatro lugares, no un filtro: un envío está en uno solo |
| Buscador | `<Buscador>` | 44 px; mira en las cuatro pestañas |
| Filtros | `<DesplegablePildora varias anchoMinimo={290}>` | botón redondo de 44 px con cuántos hay puestos; fecha, orden y marca |
| Lo puesto | `<FiltroPuesto>` y `<BotonLimpiar>` | en su franja, bajo la barra |
| Más filas | `<BotonVerMas>` | de a 12 |

## Medidas (de la maqueta, comprobadas una sobre otra a 1108 y 343 px de contenido)

| Qué | Valor |
|---|---|
| Placas | 1,5 a 1 con 18 px entre ellas; iguales bajo 1000 px; una sobre otra bajo 760 |
| Relleno de la placa | 26 × 28 px; 20 en el teléfono |
| Titular | serif 38 px (30 en el teléfono) |
| Cifra de los completos | serif 92 px (72 en el teléfono) |
| Fotos | 4:5: 72 px en «Sigue aquí» (hasta 8), 54 en los completos (hasta 6), 36 en la fila (44 y una sola en el teléfono) |
| Fila | 116 · 1fr · 110 · 1,1fr · 104 px, 18 entre columnas, 10 arriba y abajo |
| Pestañas | 44 px en total; 52 con el dedo |
| Textos | 16 px lo que se lee, 14 lo que acompaña, 13 el rótulo y los conteos |
| Esquinas | placa 22, foto 10, foto de fila 6 |

## Color

- Lo que falta: filo de 2 px en el ámbar del avance y su foto primero. Nunca solo el color: el titular dice cuántas faltan (WCAG 1.4.1 `[Norma]`).
- Lo completo: `verde-profundo` con su visto. Nada en rojo: un envío a medias no es un error.
- La tela de las fotos queda clara también en oscuro: es el fondo de una foto, no una superficie.

## Estados

| Estado | Qué se ve |
|---|---|
| Algo a medias | «Faltan 12 prendas», sus fotos, la barra y «Seguir contando» (el único botón oscuro) |
| Abierto y vacío | «Nadie contó nada» y «Seguir contando» |
| Solo falta cerrar | la cifra, una prenda de cada envío con su visto y «Cerrar los 13» |
| Nada a medias ni por cerrar | no hay placas: la lista sube |
| La base no manda las fotos (web antes que la migración) | la misma portada, con el paquete punteado en vez de fotos |
| Sin red al leer lo por recibir | el aviso de hoy, y se ve lo demás |
| Buscando o filtrando sin nada | «Ningún envío con «…»» o «con esos filtros» |

## «Cerrar los 13»

- Hoja ancha (`<Modal tamano="ancha">`), un renglón de 66 px por envío: casilla de 24, foto de 36, marcas en 16, fecha en 14 y a la derecha sus prendas. La fila entera marca.
- Todos vienen marcados: el caso normal es un toque. El botón y el título dicen cuántos van.
- El que pide decidir algo (falta el proveedor, no calza con su guía) va al final, sin casilla, con su motivo y «Abrir».
- Mientras cierra, cada casilla se pone verde al terminar la suya y el botón dice «Cerrando 5 de 12…». Lo que salga mal se dice pegado a los botones: la lista es larga y abajo no se vería.

## Movimiento

Las placas entran una vez (420 ms, `--ease-cayla`, sin rebote); la gota de las pestañas fluye (la de la pieza). Con «reducir movimiento», nada.
