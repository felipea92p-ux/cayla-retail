# Guía de remisión: la hoja no espera a SUNAT, el aviso llega solo (2026-12-22)

- **Qué:** al emitir, la hoja termina en unos 2 s («Enviada a SUNAT»). Cuando SUNAT contesta, sale el aviso con «Descargar PDF» o «Corregir» en la pantalla en la que esté la persona (`AvisoDeGuias`).
- **Por qué:** la espera de 45 s casi nunca alcanzaba; SUNAT tarda unos 5 minutos (medido en producción). El Lucode falso ahora acepta `--sunat-tarda <segundos>` para probarlo como es de verdad.
- **Verificado:** en local con Lucode falso a 20 s: aviso en otra pantalla y en la de la guía, PDF descargado, rechazo, cuenta sin permiso, dos ventanas; 1440 claro y 375 oscuro. Falta verlo con una guía real.
