## 2026-12-21 (La estación de etiquetas imprime desde la pestaña que se ve)
Qué hice: en Tienda TRU, el celular mandó dos tandas y la computadora del almacén (Windows) no imprimía nada: faltaba abrir una vez el ERP con
`?ventana=etiquetas`. Al abrirlo en una pestaña nueva, la pestaña vieja de atrás también se encendió como estación. Las dos tomaron una tanda
cada una en el mismo segundo: la de adelante imprimió la suya y la de atrás se quedó con la otra «tomada», sin salir. Ahora, en Windows, solo
toma tandas la pestaña que se ve (`puedeImprimirAhora`).
Por qué así: Chrome deja en espera el `window.print()` de una pestaña que no se ve y le congela el JavaScript, así que ni su reloj de 30 s
devolvía la tanda. La de atrás no toma nada y, al volver a verse, revisa en el acto. En la Mac imprime el ayudante por HTTP y no importa la
pestaña. Sin candado entre pestañas: una pestaña congelada a mitad de imprimir lo dejaría tomado y frenaría a la que se ve.
Felipe se lleva: probado en local con dos pestañas, una que simula ser la de atrás con su impresión colgada. Con el arreglo, la que se ve
imprimió las dos tandas en 1,1 s y la de atrás no tomó ninguna. Sin el arreglo, una tanda quedó tomada sin salir, igual que en producción.
Prueba pura en `lib/estacion-de-etiquetas.test.ts`. Esta rama también trae el informe de la auditoría al milímetro del PR #2161.
