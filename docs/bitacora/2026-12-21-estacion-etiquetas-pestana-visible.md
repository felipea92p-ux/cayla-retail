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

## 2026-12-21 (El ayudante de etiquetas llega a Windows, ADR-0750)
Qué hice: el ayudante local de la Mac (ADR-0304) ahora también existe para Windows, con el mismo contrato y el mismo puerto
(`127.0.0.1:9631`). Está escrito en PowerShell 5.1 (`public/windows-etiquetas/servidor.ps1` e `instalar.ps1`), pasa la hoja a PDF con el
Chrome de la PC sin ventana y la manda a la Brother con el papel calibrado del driver, sin cuadro. Se instala sin administrador con una
línea en PowerShell (`lib/windows-etiquetas.ts`), que la guía de impresión muestra en su paso 3 de Windows con el botón Copiar. Con él, la
estación de etiquetas del almacén se enciende sola e imprime desde cualquier pestaña, aunque esté minimizada.
Por qué así: lo de la pestaña que se ve evitó la tanda perdida, pero dejaba una regla que nadie recuerda en un almacén: el ERP a la vista
y nunca minimizado. Un `fetch` al ayudante no depende de qué pestaña se ve. Mismo contrato que la Mac, así la web pregunta igual en los
dos. Sin programas de afuera: Electron pesaría unos 100 MB y, sin firma, Windows lo frenaría. Las boletas siguen por `--kiosk-printing`.
Felipe se lleva: `lib/windows-etiquetas.test.ts` cruza puerto, prefijo, dominio y orígenes del ayudante de Windows con el de la Mac, y
que la línea de instalar baje un archivo que existe. Pendiente de verificar en la PC del almacén: instalar con la línea, la etiqueta de
prueba (`servidor.ps1 -Prueba`) y una tanda desde el celular con el ERP minimizado.
