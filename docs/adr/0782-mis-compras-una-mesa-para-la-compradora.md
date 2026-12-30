# ADR-0782 · Mis compras: la plata primero, una sola lista y una mesa para anotar

- **Fecha:** 2026-12-29 · **Estado:** maqueta aprobada por Felipe; construida. La migración de la parte 5, en producción desde el 2026-12-30.
- **Pidió:** Felipe: «Mira el estilo de recepción de mercadería… y hay que mejorar "mis compras"». Después de verla: «Aprobada, constrúyela».
- **Maqueta:** `docs/maquetas/mis-compras-mesa-2026-12/` (manda la cara, las medidas y los textos).
- **Sigue a:** ADR-0480 (Compras simple y su ronda), ADR-0559 (la mesa de la ronda), ADR-0561 (corregir), ADR-0721 (compras por bolsa), ADR-0741 (anotar por
  otra persona) y ADR-0781 (Recibir en tres toques, de donde sale el estilo).

## El problema

La compradora entra unas doce veces al día con dos preguntas: cuánto le queda y qué falta mandar. Hoy la primera se responde en una tarjeta entre tres, y lo que
anotó, lo que mandó y sus rondas de antes viven en tres pantallas. Anotar es otra pantalla, larga, en la que no se ve lo ya anotado.

## La decisión

```
DECIDÍ:     Una portada con dos placas (su plata; lo que sigue) y UNA lista con cuatro pestañas: Esta ronda, Mis envíos, Rondas anteriores y Prendas por
            completar. Anotar es una mesa de dos lados: a la izquierda lo anotado, a la derecha la compra. Mandar a todas las tiendas, en una hoja.
DESCARTÉ:   Pulir la pantalla de hoy: el problema es dónde está cada cosa, no cómo se ve. Una base nueva: la de hoy ya entrega la ronda, las bolsas con su
            sticker y los envíos; el dinero y el stock siguen por sus mismas funciones.
SE ROMPE SI: al juntar las pantallas se pierde una función. Por eso cada una de las 29 de hoy tiene su lugar escrito en la maqueta («Todo lo de hoy, y
            dónde queda»), y una parte no se cierra sin recorrer las suyas.
```

## Las partes

Un commit por parte, un solo PR. Ninguna cambia una función de la base salvo la 5.

| # | Parte | Qué queda |
|---|---|---|
| 1 | La portada | Las dos placas, con y sin ronda abierta; la primera vez; anotando por otra persona |
| 2 | La lista | Las cuatro pestañas con buscador, filtros y días. `/envios` y `/rondas` llevan a su pestaña |
| 3 | La mesa | `/compras/mi-plata/bolsa`: anotar, el sticker que sigue, el borrador y la ficha del sticker al guardar |
| 4 | Mandar y cerrar | Todas las tiendas en una hoja, el código para avisar, el cierre, «Me dieron plata» y «Otro gasto» |
| 5 | Corregir una compra por bolsa | **Lleva migración** (abajo) |
| 6 | Cierre | Guías, pruebas, `/milimetro auditar`, `/focus`, `/sugerir`, `/formidable`, `/chaos` y el PR |

## Lo que se encontró al empezar: una compra por bolsa no se puede corregir

La hoja de una compra ofrece «Corregir», pero `corregir_compra_rapida` (ADR-0561) solo entiende prendas anotadas una por una, y desde ADR-0721 se anota por bolsa.
Comprobado el 2026-12-29 en una base local con todas las migraciones del repo: `fn_compra_para_corregir` responde `se_puede: true` con cero prendas, y cualquier
cambio (el total, lo pagado) termina en «La compra se queda con al menos una prenda». La parte 5 lo arregla con una función propia (más abajo).
**Está en producción desde el 2026-12-30, con el OK de Felipe.** En una base que no la tenga, la web no ofrece corregir una compra por bolsa: lo dice y manda a
avisar a Compras.

## La parte 5: cómo se corrige una compra por bolsa

Migración `20261230022000_corregir_compra_por_bolsas.sql`, tres partes que se pegan por separado. **En producción desde el 2026-12-30**,
antes de fusionar. Se comprobó que las 9 funciones, el disparador, los candados y los índices quedaron idénticos a los probados (misma huella), y que la ronda
abierta más larga llega entera: 111 compras en 0,2 s, donde antes llegaban 30.

```
DECIDÍ:     «Corregir» abre el mismo formulario de anotar, ya lleno, y manda la compra completa como debe quedar. La base
            (`corregir_compra_por_bolsas`) la compara con lo guardado y escribe un renglón por cada dato que cambió.
DESCARTÉ:   Una hoja aparte que cambie un dato a la vez (la de prenda por prenda): con bolsas, el total, las prendas y el reparto se
            mueven juntos. Anular y anotar de nuevo: se perdería el rastro y el sticker que ya está pegado.
SE ROMPE SI: se deja cambiar lo que ya se movió. Por eso los candados viven en la base, no en la pantalla.
```

- **Hasta cuándo:** la regla de siempre (`fn_compra_corregible`): mientras Compras no la revise y la ronda siga abierta.
- **Una bolsa que ya salió** no cambia de tienda ni se quita, y la compra no cambia de marca ni de proveedor. **Si la tienda ya la abrió**, tampoco cambian sus
  prendas ni su sticker: la tienda ya contó. Su monto sí, porque es del papel.
- **Dos a la vez:** la pantalla manda la huella de lo que leyó. Si la compra cambió mientras tanto, no se pisa: se avisa y se muestra como quedó.
- **La foto** se puede cambiar; la anterior sigue guardada y su ruta queda en el rastro.
- **El rastro** se ve en la compra («Corregida una vez» → «Qué se corrigió»): cada dato, cómo estaba y cómo quedó, con quién y cuándo.
- **Dejarla a medias** no guarda nada, pero avisa con «Seguir». La compra nueva que se estaba anotando espera aparte.

### Lo que se encontró en el camino, y arregla la misma migración

1. **Anotar por bolsa con foto fallaba siempre.** `apuntar_bolsas` exigía una ruta distinta de la que sube la web (`papeles/…`). En producción no hay ninguna compra
   por bolsa (consultado el 2026-12-29), así que nadie perdió datos.
2. **Anular un envío dejaba sus bolsas pegadas a él:** no volvían a «Falta mandar» y ya nadie las podía mandar. Ahora vuelven solas, y «Mis envíos» sigue diciendo
   qué llevaba el anulado (`compra_bolsas.despachos_anulados`).
3. **La pantalla recibía solo las últimas 30 compras.** En producción ya hay una ronda de 111: la lista salía corta. Ahora llega la ronda abierta completa.

## Lo que no cambia

- Ninguna función de dinero ni de stock, ni quién puede qué (`ordenes_compra`; anotar por otra persona, solo un Propietario).
- `/compras/mi-plata/compra` (prenda por prenda, anterior a ADR-0721) sigue en pie: nada la enlaza, y borrarla es otra decisión.
- «Revisar compras» y sus piezas compartidas.
