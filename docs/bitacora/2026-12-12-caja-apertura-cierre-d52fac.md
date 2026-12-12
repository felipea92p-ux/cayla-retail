# 2026-12-12 · Caja: los cobros al lado del papel del POS (ADR-0740)

- Cerrar caja, Caja y los cierres pasados muestran cada cobro por medio y máquina, en el orden del papel, con su ticket para la térmica y el total del POS opcional.
- Migración `20261212163000` en producción con el OK de Felipe (ensayada sobre 40 cajas reales y deshecha antes de pegarla); la web, sin publicar.
- En la base local aislada quedaron `public.marcajes` y `public.jornadas` mínimas, con la entrada del 12-dic, y un turno de prueba cerrado en Trujillo.
- Act. mismo día (Felipe): «Movimientos del turno» filtra con dos combos (Ver y Pago) en una línea, sin chips; el QR ya tiene nombre y color en «Cómo te pagaron».
- Act. mismo día (Felipe): «Cerrar caja» usa la hoja ancha y los cobros se abren desde una fila completa con cuántos son y cuánto suman.
- Act. mismo día (Felipe): el detalle de un cierre también filtra con el combo «Ver». «Mueve el cajón» ahí también trae las ventas en efectivo, como en Caja.
