## Estación de etiquetas: la pestaña que se ve (2026-12-21)
- [ ] La estación de boletas (`components/impresion/EstacionActiva.tsx`) tiene la misma forma: con el ERP en dos pestañas de la caja (Windows),
      la de atrás podría tomar una boleta y dejarla en espera. Aplicarle la misma regla, `puedeImprimirAhora`, cuando se toque.
- [ ] Probar en papel, en la Brother de Trujillo, una tanda pedida desde el celular.

## Ayudante de etiquetas en Windows (ADR-0750, 2026-12-21)
- [ ] Probarlo en la PC del almacén de Trujillo: pegar la línea de instalar en PowerShell, imprimir la etiqueta de prueba
      (`servidor.ps1 -Prueba`), abrir Etiquetas de precio una vez (Permitir la red local) y mandar una tanda desde el celular con el ERP
      minimizado. Anotar el resultado en «Verificado» del ADR-0750.
- [ ] Boletas de Windows por el ayudante (después): hoy siguen por `--kiosk-printing`; el ayudante de la Mac ya las imprime (versión 3).
- [ ] Firmar o empaquetar el ayudante si Windows Defender o SmartScreen lo frena en alguna PC.
