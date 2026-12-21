## 2026-12-19 («Volvió arreglada» ya no se cierra sola al cambiar de color)
Qué hice: en el modal de la prenda de Existencias, «Volvió arreglada» y las cifras «dañada» y «apartada» ahora abren lo del color que se está
mirando; en «Todas», la cifra «dañadas» abre las del modelo entero. Antes usaban el color con el que se abrió el modal: si adentro se elegía
otro, la lista salía vacía y la ventana se cerraba sin decir nada (Trujillo, Crop Cuello Camisero: abierto en un color, dañada la Celeste).
Por qué así: el color sale de la talla tocada (`arregloDeLaTalla`, en `lib/existencias-prendas.ts`) y lo que se filtra lo dice el modal, que es
quien sabe qué se mira. Una prueba impide volver a filtrar con `prendaAbierta`. No cambia la base, el stock ni los permisos.
Felipe se lleva: una dañada se devuelve a la venta desde cualquier color del modelo, sin tener que cerrar y abrir la tarjeta correcta.
