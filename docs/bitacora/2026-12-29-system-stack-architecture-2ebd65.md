## 2026-12-29 (Ninguna venta cobrada se pierde en el equipo, y los vigías dejaron de fingir)
Qué hice: una venta sin internet ya no se pierde por tener dos pestañas, por un tropiezo pasajero o por llegar con el turno cerrado: queda en SU turno,
con su hora, y explica lo que sobró sin tocar el cierre. Sube desde cualquier pantalla y, si la base la rechaza, se puede «Reintentar» (ADR-0780). Encendí el
vigía de salud (le faltaban las direcciones desde octubre) y los dos quedan en rojo si les falta configuración. Todo SQL en producción pide permiso.
Por qué así: cada venta guardada en su propia llave no deja nada que dos pestañas se pisen; un candado no alcanzaba. El cierre es un hecho: no se reescribe.
Finanzas ya anotaba ese sobrante, así que la venta tardía se descuenta de él y el mismo billete no entra dos veces.
Felipe se lleva: probar con dos pestañas DE VERDAD, muchas veces, encontró una quinta fuga que leyendo el código no se veía. La migración
`20261229224000` ya está en producción; falta fusionar el PR para que la cola nueva llegue a las tiendas.
