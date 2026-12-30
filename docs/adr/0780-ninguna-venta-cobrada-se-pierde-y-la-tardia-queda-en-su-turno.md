# ADR-0780 — Ninguna venta cobrada se pierde en el equipo, y la que llega tarde queda en su turno

- **Fecha:** 2026-12-29 · **Estado:** ACEPTADO por Felipe el 2026-12-29 («la venta tardía queda en su turno»). Construido en la rama
  `claude/system-stack-architecture-2ebd65`; la migración `20261229224000` está **en producción desde el 2026-12-29** (registrada como
  `20261229233645`, con el OK de Felipe y el CI en verde; las seis funciones quedaron con la misma huella que en local). La web, al fusionar el PR #2210. Número reservado con
  `pnpm reservar adr` (ADR-0381).
- **Nació de:** la auditoría técnica del 2026-12-29 (casos OF2, OF4 y CM2), que lo reprodujo en local con el ERP compilado. No sabemos cuántas
  veces pasó en las tiendas: una venta que se perdía no dejaba huella.
- **Sigue a:** ADR-0063 y ADR-0210 (la cola sin conexión), ADR-0036 («Descartar»). **Reemplaza en parte a ADR-0725:** «hora real solo el mismo
  día» sigue para la caja abierta; con el turno ya cerrado, manda este.

## El problema

Una venta hecha sin internet se guarda en el navegador y sube cuando vuelve la red. Cinco cosas la perdían después de cobrada:

1. **Dos pestañas de Vender.** La cola era UNA lista por sede y cada escritura la reemplazaba entera. Si las dos cobraban a la vez, la última
   borraba la venta de la otra. Pasó en 3 de 3 rondas.
2. **Un tropiezo contado como un «no».** Con la sesión vencida y el servicio de acceso caído, el pedido salía sin nombre y la base contestaba
   «sin permiso». Mientras se pega una migración, la API contesta «no conozco esa función» unos segundos. Las dos traen código, así que la
   venta quedaba rechazada para siempre, y lo único que ofrecía la pantalla era «Descartar».
3. **El turno ya cerrado.** Sin otra caja abierta, la base no la aceptaba. Con la del turno siguiente abierta, la metía ahí: el turno que cobró
   quedaba con un sobrante sin explicación, y el siguiente con un faltante del mismo monto, a nombre de otras personas.
4. **Solo subía con Vender abierto.** En Caja, la pantalla pedía esperar «unos segundos» a ventas que nadie estaba subiendo, y no dejaba cerrar.
5. **Darla por «no llegada» cuando aún iba a subir.** Vender anota cada cobro que sale (`cobro-en-curso`) y, al volver la red, le pregunta a la base
   por los que quedaron en el aire. Si no están, la base los marca «no llegó» y ya no los acepta. Con dos pestañas, una podía volver a escribir en
   esa lista un cobro que ya estaba en la cola: la base lo descartaba y la venta no entraba más. Salió en 1 de 120 al probar lo de arriba.

Además, la foto de un producto nuevo se borraba del equipo ante un corte de red: el error llegaba ya traducido y no se reconocía.

## La decisión

```
DECIDÍ (Felipe):  Una venta que llega con su turno ya cerrado queda en ESE turno, con su hora real. El cierre guardado no se reescribe y nadie
                  aprueba nada: su efectivo ya estaba en el cajón cuando se contó, así que explica lo que sobró.
DECIDÍ (técnico): UNA VENTA, UNA LLAVE en el navegador (`cayla:vender:<sede>:cola:<token>`, `lib/cola-ventas.ts`). Encolar escribe solo la suya:
                  no queda nada que dos pestañas puedan pisarse. Las guardadas con el formato viejo se mudan solas.
                  Un cuarto tipo de fallo, `espera`: falta la sesión (401) o la caja está cerrada. No se cuenta ni se rechaza. Y la API que
                  recarga el esquema (PGRST202, PGRST205, 42883) pasa a `pasajero`. Solo al SUBIR: en línea ese error se muestra.
                  Antes de mandar cada venta se mira la sesión (`haySesion`); sin ella no se manda.
                  Sube desde cualquier pantalla (`useSubirColaVentas`, en `ColasSinConexion`), solo la sede activa.
                  Un cobro que está en la cola no se pregunta como «en el aire» (`loSubeOtro` de `useEnviosEnCurso`).
                  «Reintentar» al lado de «Descartar», para lo que la base sí rechazó. Nunca solo: si ya se cobró de nuevo a mano, la duplicaría.
                  El turno lo busca la base con la hora declarada (`fn_turno_de_la_venta`), con 5 min de holgura por el reloj del equipo.
DESCARTÉ:         Un candado entre pestañas sobre la lista de siempre: cada pestaña lee una copia de `localStorage` que se pone al día un
                  instante después; con el candado en la mano se puede leer lo viejo. Pasar la cola a IndexedDB: no corrige ninguna de las
                  cinco. Reescribir el cierre: lo que se contó y lo que se sabía esa noche es un hecho. Que una líder apruebe cada tardía: las
                  tiendas comparten terminal y permisos, sería un clic. Subir también las de otra sede: la base comprueba que la cuenta opere
                  ahí y las rechazaría.
SE ROMPE SI:      Alguien vuelve a escribir la cola como una lista, o lee `cayla:vender:<sede>:cola` sin pasar por `lib/cola-ventas.ts`. O cambia
                  las líneas ancladas de `registrar_venta` o de `fn_asientos_dinero_y_caja` antes de pegar: la migración se detiene sin aplicar.
```

## Finanzas: el mismo billete, una sola vez

El diario ya anotaba lo que sobró al cerrar (101 contra 6599). Al llegar la venta, sus S/ 149,90 entraban otra vez a la 101. Desde ahora el
asiento del cierre lleva solo lo que NADIE explica: `diferencia − fn_efectivo_tardio()`. `fn_cierres_con_diferencia` (Cuentas y dinero) deja de
pedir explicación por lo mismo. `cajas.diferencia` no cambia. En el detalle del cierre se ve lo que sobró, qué venta subió después y cuánto
queda por explicar.

## SUNAT

La fecha del comprobante es el día de `comprobantes.created_at`, y el comprobante sigue naciendo al subir. Una venta de ayer que sube hoy queda
ayer en Ventas y su boleta lleva fecha de hoy. Por eso no aparece una boleta con número posterior y fecha anterior, que era el temor de ADR-0725.

## Los bordes

- **Mes cerrado en Finanzas:** no se toca (ADR-0195 F9). La venta sigue el camino de ADR-0725: la caja abierta.
- **Vendida después de cerrar** (otro equipo cerró y este no se enteró): no es de ese turno, su plata no se contó ahí. Espera a la próxima caja.
- **Cerrar con ventas por subir:** con red, se espera un minuto a lo más; antes, el bloqueo no tenía fin. Después se puede cerrar.
- **Las que ya estaban rechazadas** en un equipo antes de esto: siguen ahí, ahora con «Reintentar».

## Lo que falta

- **Dejar registro al descartar.** «Descartar» sigue sin dejar huella en la base.
- **Dos cajas sin red que venden más de lo que hay** (ADR-0013): la que pierde queda rechazada por stock. Con «Reintentar» entra cuando se
  corrija el stock, pero nadie avisa fuera de ese equipo.
- **Si cambió el precio** entre la venta y la subida, la base la rechaza (`venta_precio_cambiado`) y reintentar no alcanza.

## Verificación

- `lib/cola-ventas.test.ts`, `lib/subir-cola-ventas.test.ts`, `lib/fotos-pendientes.test.ts`, `lib/error-escritura.test.ts`,
  `lib/historial-cierres-reglas.test.ts`.
- `pnpm pruebas:venta-tardia` (22 casos, con su control) y `pnpm pruebas:hora-sin-conexion`, en el CI.
- **En el navegador, con el ERP compilado y una base aislada (2026-12-29):** dos pestañas que cobran a la vez, 120 rondas: 240 cobradas, 240 en la base
  (antes, 3 de 3 rondas perdían una). Turno cerrado antes de reconectar: entró en su turno en 0,4 s y el cierre quedó idéntico. Sesión vencida con el
  servicio de acceso en 503: esperó sin rechazarse y subió al volver (la librería de sesión tarda hasta un minuto en reintentar). Un 404 de esquema:
  subió en la pasada siguiente. Cola con el formato viejo, abierta desde Caja: subió. Rechazada por stock: «Reintentar» la subió tras corregirlo.
  El cobro repetido en `cobro-en-curso`: reproducido antes del arreglo (rechazada para siempre) y limpio después.
- La venta que llega MIENTRAS se cierra la caja, con dos sesiones reales: 3 de 3 en su turno. Los 5 caminos del dinero (`pnpm --filter web e2e`): 5/5.
- `/chaos` acotado a la cola, semilla 20261229 (`docs/chaos/README.md`): resiste. **No** se volvió a atacar el cobro entero ni se probó en un equipo de tienda.

## Actualización 2026-12-30 — descartar una venta deja registro

Quedaba una puerta: «Descartar» borraba del equipo una venta ya cobrada, sin decir quién, cuánto ni por qué.

**DECIDÍ (técnico):** `descartar_venta_guardada` (`20261230194000`) la anota en `retail.actividad` con su hora, total, prendas, medios, el rechazo, quién la
vendió y quién la descartó. La web la quita **después** de que la base contesta: sin red, sigue en el equipo y lo dice. Se ve en Actividad. No guarda el
documento ni el nombre del cliente. En una caja compartida donde nadie dijo quién es, se anota igual, con la terminal: frenar dejaría la venta trabada.
**DESCARTÉ** una tabla y una pantalla propias (Actividad ya es eso), y que la base devuelva stock (la venta nunca entró).
**De paso** (auditoría H9): `venta_pagos`, `cajas` y `comprobantes` ya no dan permiso de escribir directo desde la web, y las clases de avío piden ser del equipo.
Lo vigila `pnpm pruebas:venta-descartada`.
**Orden:** la migración se pega ANTES de publicar la web (pegada el 2026-12-30). Si no, «Descartar» dice que no pudo anotar y no descarta nada: molesta, no pierde.
