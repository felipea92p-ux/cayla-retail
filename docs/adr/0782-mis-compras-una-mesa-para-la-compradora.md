# ADR-0782 · Mis compras: la plata primero, una sola lista y una mesa para anotar

- **Fecha:** 2026-12-29 · **Estado:** maqueta aprobada por Felipe; en construcción, por partes.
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
cambio (el total, lo pagado) termina en «La compra se queda con al menos una prenda». La parte 5 lo arregla con una función propia para las compras por bolsa.
**Se pega en producción solo con el OK de Felipe.** Mientras no esté, la web no ofrece corregir una compra por bolsa: lo dice y manda a avisar a Compras.

## Lo que no cambia

- Ninguna función de dinero ni de stock, ni quién puede qué (`ordenes_compra`; anotar por otra persona, solo un Propietario).
- `/compras/mi-plata/compra` (prenda por prenda, anterior a ADR-0721) sigue en pie: nada la enlaza, y borrarla es otra decisión.
- «Revisar compras» y sus piezas compartidas.
