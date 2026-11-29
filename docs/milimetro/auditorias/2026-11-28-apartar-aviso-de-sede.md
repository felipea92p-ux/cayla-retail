# Al milímetro: el aviso de sede de Apartar («¿Estás en Tienda TRU?») · 2026-11-28 · `claude/apartar-aviso-de-sede`

Ficha (`diseñar`, antes del código) y auditoría (`auditar`, al terminar) de la pregunta que Apartar le hace a quien trabaja en otra tienda que
la elegida (ADR-0720, actualización 2026-11-28; Felipe: «Sí, agrega el aviso de sede al apartar»). Medido en local con la página de prueba
de la maqueta: datos inventados, una base de mentira, sin producción, sin sesión y sin la base compartida. Anchos y temas: 1440 × 900 en claro
y en oscuro, 1024 × 768 y 375 × 812 con el dedo.

Resumen: **0 hallazgos abiertos**. No hay pieza nueva: es el aviso de toda la vida con dos botones de toda la vida.

## Árbol (reglas 1–3)

- **Pieza del repo:** `<Aviso tono="atencion" titulo>` (familia `aviso`, decidida 2026-10-08, ADR-0358) con dos `<Boton>` (familia `boton`,
  2026-10-07) dentro de su frase, igual que `AvisoIntentoIncierto`, el otro aviso con dos salidas de Apartar: `mt-2 flex flex-wrap gap-2`.
- **El primario es «Cambiar a Tienda AQP»:** si la pregunta sale, lo más probable es que la tienda esté mal elegida (APT-TRU-0007). «Sí, estoy
  en Tienda TRU» es el secundario, para quien de verdad cubre otra tienda.
- **Dónde:** arriba de la columna de trabajo, sobre el buscador, fuera de lo que se esconde en el cobro del celular: se ve en cada paso.

## Texto (/textos)

| Lugar | Texto | Regla |
|---|---|---|
| Título | «¿Estás en Tienda TRU?» | la pregunta misma, con la tienda elegida |
| Frase | «Trabajas en Tienda AQP.» | una línea, 4 palabras («Poco texto a la vista»); «Trabajas» y no «Tu tienda es Tienda…», que repetía |
| Botón secundario | «Sí, estoy en Tienda TRU» | la respuesta, con su tienda |
| Botón primario | «Cambiar a Tienda AQP» | el verbo y adónde |
| En espera | «Cambiando…» | `textoCargando` de `<Boton>` |
| El pie del cobro | «Sigue: la tienda.» | `sigueEnElPie`, como «el cliente» o «el adelanto» |
| La barra del celular | «Confirma la tienda ↑» | la flecha sube: la pregunta está arriba |
| Si no se puede cambiar | «No se pudo cambiar a Tienda AQP» + «Elígela en la tienda de arriba.» | aviso de error de esquina |

Sin «·» (ADR-0716; la prueba de Apartados lo mira). Todo sale de `lib/apartar-sede.ts`, con su prueba; ningún ejemplo fijo (`/sugerir` no aplica:
no hay campos).

## Espacio, letra y color (medidos a 1440 × 900, en claro)

- **El aviso:** 668 px de ancho (el de la columna, igual que el buscador), 118 de alto, relleno 12 · 16 · 12 · 12 px y esquina de 14 px (las
  de la pieza). A 24 px del buscador.
- **Letra:** título a 14 px seminegrita en el ámbar profundo de la pieza; la frase, a 14 px en tinta al 78 %. Botones a 14 px (la voz de una
  tarjeta, ADR-0691).
- **Botones:** 40 px de alto y relleno de 8 × 18 en el escritorio; con el dedo, 44 o más (`tacto.css`). 8 px entre los dos. A 375 px bajan a
  dos filas, sin nada que se salga del ancho (medido: 0 elementos afuera).
- **Color:** el tono `atencion` de la pieza y los dos botones de siempre. En oscuro, todo se invierte solo (captura abajo). No se escribió un
  color, una letra ni una esquina a mano.

## Movimiento (/movimiento)

El del aviso: baja 4 px y aparece, y su ícono se dibuja, como en todo el ERP (ADR-0136). Al contestar se quita sin animación. Con las animaciones
apagadas (la fábrica, ADR-0625) aparece quieto. Mientras cambia de tienda corre el hilo de «Cambiando…», que es una señal de espera.

## Estados

Pieza: `<Aviso>` + dos `<Boton>`, rama del árbol: decidida.

| Estado | Qué se ve | Qué se anuncia | Cómo se midió |
|---|---|---|---|
| default | el aviso ámbar con su pregunta y los dos botones | `role="status"`: el lector la anuncia al aparecer | recorrido `flujos-sede.mjs` |
| hover | el de `btn-cayla`, solo con mouse | — | pieza decidida |
| focus-visible | el anillo de `btn-cayla` | — | cobrar sin contestar deja el foco en «Sí» |
| active | el de `btn-cayla` (se encoge) | — | pieza decidida |
| selected | no aplica: no hay nada que quede elegido | — | — |
| disabled | «Sí» se apaga mientras se cambia de tienda | `disabled` | doble clic en «Cambiar»: 1 llamada |
| loading | «Cambiando…» con su hilo, sin cambiar de ancho | `aria-busy` | captura en el recorrido |
| error | aviso de esquina «No se pudo cambiar a …»; la pregunta sigue y se puede reintentar | `role="alert"` del aviso de error | sin sesión y sin red, las dos probadas |
| read-only | no aplica | — | — |
| vacío | no aplica: sin tienda propia (Admin, terminal) o ya en ella, no se dibuja | — | primer paso del recorrido |
| quieto | aparece sin moverse; el hilo de espera sigue (es señal) | — | animaciones apagadas, la fábrica |

**Accesibilidad:** el foco va a la pregunta cuando cobrar la necesita (2.4.3); cada botón se llama como dice (2.5.3); con el dedo, 44 px (2.5.8).

## Lo que no se midió

`tema:auditar` y `guias:recorrer`: piden la base local con una sesión. El contraste del aviso es el de su pieza, ya medido por las pruebas del
tema. La guía de Apartados no explica la pregunta, porque solo sale cuando la tienda no coincide: no lleva ancla y su huella sumó los dos botones.

## Capturas

- `capturas/2026-11-28-apartar-aviso-de-sede/pregunta-375.png`: la pregunta a 375 px.
- `capturas/2026-11-28-apartar-aviso-de-sede/cobrar-sin-contestar-375.png`: el cobro armado y la barra «Confirma la tienda ↑».
- `capturas/2026-11-28-apartar-aviso-de-sede/pregunta-1440-oscuro.png`: en oscuro, a 1440 px.
