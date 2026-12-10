# Auditoría al milímetro — el Taller, actividades 1, 2, 5, 6 y 7a (precio, pases, orden en el teléfono, Recibir, ofertas) · 2026-12-10 · `claude/business-units-empresa-40d327` (53b396434)

Medido: 1440×900 claro, 375×812 claro, 1440 oscuro y la hoja del precio en vivo. Servidor: http://localhost:3010, contra un Postgres desechable con datos inventados, en el Taller (las ofertas, en Tienda Lima).
Resumen: 0 graves · 1 media · 2 leves de esta rama · 6 heredadas (abajo, sin severidad de esta rama) · 1 decidida a propósito

Pantallas y piezas medidas:

1. **Precio del Taller.** La tarjeta en `/produccion/ordenes/17` (`components/orden-pagina/PrecioDelTaller.tsx`) y su hoja «Precio del Taller» (`PrecioDelTallerModal.tsx`), a 1440 en claro y oscuro, a 375 y en vivo.
2. **El pase con precio.** El reverso de la caja Nº 22, que salió del Taller (`components/traslados-pases/ReversoPase.tsx`, `lib/precio-taller-reglas.ts`), en claro y oscuro. También la línea «sin precio» de `/inventario/traslados/nuevo` (`MoverMercaderiaFormV2.tsx`).
3. **La orden en el teléfono, a 375.** La tarjeta «Te toca» con «Terminé las 96» en `/produccion/ordenes/23` (`TermineDeUnToque.tsx`, dentro de `RutaViva.tsx`); el aviso «Costo por completar» y la hoja «Completar el costo» de la orden 17 (`CostoPorCompletar.tsx`, `CompletarCostoModal.tsx`). La 17 se reabrió solo para mirar y se devolvió igual.
4. **Recibir.** `/recibir` y la hoja «¿Llegó algo sin aviso?» (`recepcion-conteo/LlegoSinAviso.tsx`): el proveedor del Taller ya no está en la lista y la nota del pie ya no sale.
5. **Ofertas.** «Lo que ofrece el Taller» (`/inventario/traslados/ofertas`, `ofertas-taller/OfertasDelTaller.tsx`), su vacío y la hoja «Pantalón Carla» (`ResponderOfertaModal.tsx`). También «Ofrecer a las tiendas» desde la orden (`OfrecerALasSedesModal.tsx`), a 1440 en claro y oscuro y a 375.

Todo está armado con piezas decididas: `<Modal>`, `<Aviso>`, `<Boton cargando textoCargando confirma>`, `<ComboResponsable>`, `<CampoGuiado>`/`<PieGuia>`, `MatrizCantidades`, `<Vacio>` y los pases de Traslados. No hay pieza nueva. Ningún texto nuevo de la rama separa datos con «·».

## Graves

Ninguna de esta rama.

## Medias

1. **La hoja de la oferta no tiene una salida que no escriba.** Su pie lleva «No, gracias» en el lugar de «Cancelar»; no tiene ni × ni «Cancelar». Pero «No, gracias» escribe: cierra la oferta. Quien abrió la hoja para mirar y decidir después solo sale con Escape, tocando fuera o con «atrás». Si toca el botón de la izquierda, como en cualquier otra hoja, le dice que no al Taller. Se puede deshacer: el Taller la vuelve a ofrecer.
   - Dónde: `components/ofertas-taller/ResponderOfertaModal.tsx:97` (`<Modal>` sin `conCerrar`) y `:127` («No, gracias» como único secundario).
   - Medido: 2 botones en el pie y los dos guardan.
   - Regla del repo (ADR-0358, «Las hojas» y «Cancelar y el pie de una hoja», `unificar.md`): «una salida a la vista»; la hoja que guarda lleva «Cancelar» en su pie.
   - ADR-0738 decide «Pedir N» o «No, gracias», pero no dice que la hoja se quede sin salida.
   - Va a: /unificar o /formidable. La salida más corta es «Cancelar» a la izquierda y «No, gracias» como enlace, o `conCerrar`. Lo elige Felipe.

## Leves

1. **La línea del precio en el pase es larga** (`/textos`, «Poco texto a la vista»). Dice «Al precio del Taller, la caja vale S/ 144. Al Taller le costó S/ 49.08, sin contar su gente ni su local.»: 21 palabras.
   - Dónde: `lib/precio-taller-reglas.ts:330`.
   - Lo que explica («sin contar su gente ni su local») podría ir detrás del «?».
   - El contraste pasa: 5.25–5.78:1 en oscuro y sin falla en claro, a 14 px.
2. **El aviso de Nuevo producto crece a 17 palabras.** Al aviso «Elegir proveedor» se le sumó «Lo del Taller llega por Traslados.».
   - Dónde: `components/NuevoProductoForm.tsx:1486`.
   - Lo medí leyendo el código: este caso no lo abrí en el navegador.

## Decidido a propósito

- **La hoja del precio cierra con «Ahora no», no con «Cancelar».** Está decidido en su ficha (`docs/milimetro/precio-del-taller.md:53`) y el repo ya lo usa en pasos opcionales. Igual pasa por la pregunta de salir sin guardar (`avisoSalida`).

## Heredado (no es de esta rama: se anota para quien toque la pieza)

- **El interruptor apagado no se distingue.** Es `<Interruptor>` en «Todo es de un solo proveedor» (`LlegoSinAviso.tsx`): borde 0 y relleno 1.11:1 contra la hoja. WCAG 1.4.11 pide 3:1 para un control. Es grave en la pieza, pero viene de `components/ui`, no de esta rama.
- **La celda de `MatrizCantidades` no dibuja borde ni anillo propios.** Es la oferta (8 celdas): el `<input>` tiene `outline: none` y borde 0, y el borde lo dibuja la caja de la celda. Ya estaba anotado en `2026-12-08-devolver-al-taller.md`.
- **El chip «Admin · queda a tu nombre» de `ComboResponsable`.** Va a 13 px, separa con «·» y en oscuro mide 4.35–5.36:1 (no concluyente) sobre el vidrio de la hoja.
- **La frase de `PieGuia` va a 13 px** (`text-xs` con `text-tinta/80`): «Escribe el precio por prenda.», «Elige la tela que se usó…».
- **Proximidad en `.op-paso-acciones`** (`app/estilos/orden-pagina.css:125`): adentro hay 19.8 px y afuera 14. «Terminé las 96» (de esta rama) vive en ese grupo, pero el grupo y su espaciado vienen de `main`.
- **La sección Costo de la orden separa con «·».** Son «estimado · real, en soles» y «Total · S/» (`CostoDeLaOrden.tsx:24` y `:43`, de `main`). Los nombres de los pases mini, en oscuro, miden 3.93–4.92:1: es diseño propio de Traslados.

## Lo que pasó limpio

- Foco: 2 controles en la tarjeta del precio, 6 en su hoja y 3 en la tarjeta «Te toca», todos con anillo; ninguno tapado.
- Tacto: a 375 px ningún blanco baja de 44 px en las hojas del precio, «Completar el costo» y «Ofrecer a las tiendas».
- Color: 0 textos que fallen en claro ni en oscuro, en las hojas, el pase, el aviso «sin precio» y la página de ofertas.
- Textos: 0 fallas medibles en lo nuevo. Lo que sí falla en el pase («ANULADA» en mayúsculas escritas, «Ver lo que llegó» cortado del frente oculto) es de los pases.
- Ancho: «Lo que ofrece el Taller» usa los 1108 px útiles.
- Movimiento: la hoja del precio en vivo tiene 4 animaciones, ninguna en bucle.
- El aviso «Este modelo todavía no tiene precio del Taller.» con «Poner precio» es `<Aviso>`, y la guía lo cuenta como lo que falta.

## Sin medir

- **El color a 375 px.** En la emulación de teléfono el medidor de `/color` dio todo el texto por «tapado» (0 medidos). Lo medí a 1440 en claro y oscuro.
- **La línea «Lo del Taller llega por Traslados.»** bajo el proveedor de `LlegoMercaderia.tsx:427`: ese formulario no se dibujó en el `/recibir` que abrí. Quedó leído por código: 16 px en `text-secundario`, 5 palabras.
- **Los estados que exigen guardar:** «Guardando…», el aviso con «Deshacer» de «Terminé», «Ofreciendo…» y «Pidiendo…». No guardé nada; los cubre `/chaos`, que el PR tiene pendiente para estas hojas.
- **El foco de la tarjeta «Te toca» a 375**: el medidor no entró en modo teclado con la emulación táctil. Lo medí a 1440.
