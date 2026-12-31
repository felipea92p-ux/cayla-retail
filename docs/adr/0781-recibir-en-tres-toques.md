# ADR-0781 — Recibir en tres toques: la mesa de una prenda

- **Fecha:** 2026-12-30 · **Estado:** construido y probado en local · rama `claude/elastic-moser-8d46c6`.
- **Migraciones:** `20261229233000` (la portada en una lectura), `20261230045000` (el precio al llevar solo una parte) y `20261230193000` (la foto de una prenda creada antes de contarla). **En producción desde el 2026-12-30,** con el OK de Felipe y antes de fusionar la web.
- **Pedido de Felipe:** mejorar Recibir «de una manera extraordinaria», sin perder funciones, sin sobrecargar y pensando en envíos grandes. Aprobó la maqueta navegable
  `docs/maquetas/recibir-tres-toques-2026-12/` y pidió construirla «todo en un solo PR».
- **Revisa:** ADR-0393, 0604, 0608, 0635, 0641, 0643, 0645, 0649, 0660, 0663, 0668, 0676, 0699, 0737, 0749. No cambia ninguna regla de stock ni de dinero.

## El problema

Recibir una prenda pasaba por varias hojas: contar, repartir tallas, decir el costo, llevarla al stock y volver a costos y precios al cerrar. La portada decía en qué estado
estaba cada envío, no qué hacer. Y con muchos envíos a medias, cerrarlos era abrir uno por uno.

## Decisión

**Una prenda se recibe en un solo lugar y en tres toques: cuánto llegó de cada talla, cuánto costó y a cuánto se vende, y «Llevar al stock».** La lista del envío queda siempre al costado.

1. **La portada dice qué sigue.** «Sigue aquí» con las prendas que faltan y su foto, los envíos que solo falta cerrar y, debajo, todos los envíos en cuatro pestañas.
2. **Cerrar juntos.** Los envíos completos se cierran de una vez. Cierra varios quien ya puede cerrar uno; el que pide decidir algo queda fuera con su motivo.
3. **La prenda en la mano.** Un tablero con una fila por color y una columna por talla. Se toca para sumar (+1, +6 o +12) o se escribe.
4. **Costo y precio, vacíos.** El último que se pagó y al que se vende hoy van al lado, y «Queda igual» cuenta como dicho (ADR-0699 act. b).
5. **Distinto por color o talla.** Costo y precio por color o por talla al llevar al stock. Cada costo entra en su propia tanda, y cada tanda se corrige por separado.
6. **«¿Cuál es?» y «Prenda nueva»** viven en el mismo panel. Crear una prenda es una página sin pasos; «Igual que…» copia categoría, marca, tela y tallas.
7. **Cerrar es una hoja, no otra pantalla.** Solo pregunta por lo que no cuadró. El envío cerrado se ve en la misma mesa, de solo lectura.

**La cara la manda la maqueta aprobada** («Ojo que no está igual», Felipe 2026-12-29). Donde una pieza única del ERP daba otra cara, se usó la pieza con las medidas de la
maqueta. Quedan aparte de la tabla de «Una función, una pieza»: la lista del envío y la de la portada (filas con foto, no `<TablaViva>`), el filtro redondo de esas listas, el
tablero de tallas y la lista que abre un campo (`CampoDeLista`).

**Ningún texto se corta** (Felipe 2026-12-29, por un botón que decía «+ Color, 2 má»). `pnpm --filter web textos:cortados` mide cada texto, y el ejemplo de cada campo, de 360 a 1920 px.
Un nombre largo baja de línea; ya no termina en «…».

## Lo que conviene saber

**Contar**
- La mesa se abre en lo que falta contar, después en lo que ya se puede llevar y después en lo que falta terminar.
- Una cantidad mal escrita («2,5») se dice; antes se volvía 25.
- Nada aparece sobre las tallas mientras se cuenta. En la prueba ciega una franja bajó la tabla y el toque cayó en otro color: «Sin proveedor» y «No se guardó 1 línea» van en la
  cabecera, que no cambia de alto, y el motivo al pie.
- «Llenar todas con…» entra en «Deshacer».
- Con una categoría puesta, «¿Cuál es?» dice que no está en ESA categoría y ofrece buscar en todas: antes decía que no estaba en el catálogo, y crearla la repetía.
- Lo dañado va a la cuarentena: no se dice como stock, no lleva etiqueta y no baja al piso.
- Lo contado sin decir cuál se ordena después con «¿Cuál es?», y también se puede quitar.
- «Es otra prenda» pasa lo contado a la que sí es, con las tallas y los colores que coinciden. Si esa ya estaba contada, pregunta antes de juntar. Con un corte de red a la mitad,
  la prenda puede quedar en las dos filas hasta «Reintentar»; nunca en ninguna.
- Una prenda del catálogo no se edita desde Recibir: su foto se agranda, no se cambia.
- Una talla, un tejido o un patrón que la categoría no usa se le suma al recibir, si quien recibe puede editar el catálogo.

**Prenda nueva** (Felipe 2026-12-30, al probarla en local: «ya no sugiere el nombre?, tampoco veo el tejido, patrón», «el QR de celular tampoco está?»)
- Nada de eso se había quitado: el nombre esperaba la categoría sin decirlo, la tela estaba plegada en «Más datos» y «Tomar foto» abría el QR sin nombrarlo. Un dato que nadie encuentra
  es un dato que no está.
- Tejido y patrón van a la vista, después del nombre, cada uno con su muestra dibujada. «Todos» abre la carta con todos los que existen. Solo se piden si la categoría los usa.
- Con mouse la foto se toma con «Foto con el celular» (el QR); con el dedo, con la cámara de ese equipo.
- «Costo» lleva un «?» que lo explica al pasar el mouse o al tocarlo, aquí y en la mesa.
- La prenda se crea antes de contarla, y la base solo aceptaba su foto si el envío ya tenía contada alguna de su categoría: la primera de cada categoría perdía la foto.

**Colores**
- Lista de los que más llegan en la categoría y «Todos» al costado. Se eligen varios y se guardan juntos al cerrar.
- Se puede combinar dos colores. La casilla «—» del tablero crea esa talla en ese color.
- El panel es casi opaco (papel al 96 %): sobre el tablero, las casillas oscuras se veían entre los colores.

**Cerrar**
- «Cerrar envío» nunca se apaga: lleva a lo que falta y lo dice.
- Lo que nadie contó de la guía se da por no llegado y se guarda en 0 justo antes de cerrar.
- Lo contestado queda en el equipo hasta cerrar. Si otra persona cambió el envío, la hoja se pone al día y conserva lo contestado.
- En un envío cerrado no se anota nada porque la base lo rechaza: se reabre.
- «Hacer ahora» conserva su hoja de antes. En la maqueta ese botón abría la mesa.

**Dos personas a la vez**
- Si alguien contó mientras se llevaba al stock, no se lleva: «Micaela contó a la vez: revisa las cantidades y vuelve a llevarla».
- Si otra persona llevó la prenda que se tiene en la mano, la mesa se queda en ella y lo dice.
- Si dos cuentan la misma línea, gana la última (decisión 9 de ADR-0393) y el aviso dice qué talla cambió. **Abierto:** juntar por talla, para que solo se pise la casilla que
  las dos tocaron. Cabe en la pantalla, sin migración; lo decide Felipe.
- Una pantalla atrasada no vuelve a repartir lo que ya entró: si otra persona llevó al stock una parte de la línea y la pantalla guarda con la versión de antes más prendas de las que
  quedan, la base lo rechaza (`recepcion_ya_entro`) y la mesa relee. En lo que no entró al stock sigue ganando la última.
- «Anular» dice cuántas prendas contadas mostró su hoja (encabezado `x-contadas-vistas`). Si ya son otras, la base no anula y la hoja relee. Sin el encabezado anula como siempre.
- Una línea nueva cuya respuesta se pierde no se crea dos veces: la pantalla relee y adopta la que la base creó (`lineaRecienCreada`, `lib/recepcion-conteo-memoria.ts`).

**La base**
- `fn_portada_de_recibir` y `fn_catalogo_para_recibir`: solo lectura, preguntan una vez si la cuenta es del equipo. Sin ellas la portada y la galería funcionan con menos fotos.
- `cambiar_precios_en_recepcion` rechazaba el precio nuevo de una prenda si lo contado no estaba repartido entero. Con esto se podía llevar una parte, pero no con precio nuevo.
- **Lo que cuidaba solo la pantalla (`20261230221000`, auditoría del 2026-12-30).** `llevar_al_stock_con_precio` guarda el precio nuevo y el stock en una transacción: si el stock no
  entra, el precio no queda. No trae regla nueva: el precio se mide como siempre contra el costo de catálogo, no contra el que entra, y la pantalla avisa «Pierdes S/ X» sin frenar. La
  portada dice las dañadas aparte y no pide proveedor de una línea «Sin marca» (el cierre tampoco, ADR-0752). Tres de sus cuatro partes son reemplazos anclados sobre la función viva:
  si se repega `20261229233000`, `20261013171000` o `20261103173000`, hay que repegar `20261230221000` después. Vigila `pnpm pruebas:recibir-defensas`.

## Lo que se retiró

La placa vieja con el dial, la pantalla de cerrar, los costos y precios al cerrar, el aviso «Envío recibido», las siete tarjetas de «Anotar algo» (hoy un campo) y la foto grande
de lo contado (hoy en «Prenda nueva»). La lista completa, función por función, está en `docs/milimetro/la-prenda-al-recibir.md`.

`FormularioRecepcion.tsx` sigue: es el respaldo cuando la base no sabe contar.

## Alternativas descartadas

- **Mejorar las hojas de antes una por una.** Seguían siendo cinco lugares para una prenda.
- **Traer lleno el último costo.** Felipe lo quitó el 2026-12-29: se guardaba sin que nadie lo mirara.
- **Buscar la prenda por su foto con IA.** Fuera por ahora: ese botón es «Leer etiqueta».
- **Botones a la vista para cada acción de una prenda.** Felipe: «si hay mucho, sobrecargan la pantalla». Van en el «⋯».
