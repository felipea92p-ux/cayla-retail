# 2026-12-12 · Caja: los cobros al lado del papel del POS (ADR-0740)

- Cerrar caja, Caja y los cierres pasados muestran cada cobro por medio y máquina, en el orden del papel, con su ticket para la térmica y el total del POS opcional.
- Migración `20261212163000` solo en local: espera el OK de Felipe. Sin ella la web se ve como antes (la función que falta esconde el detalle).
- En la base local aislada quedaron `public.marcajes` y `public.jornadas` mínimas, con la entrada del 12-dic, y un turno de prueba cerrado en Trujillo.
- Act. mismo día (Felipe): «Movimientos del turno» filtra con dos combos (Ver y Pago) en una línea, sin chips; el QR ya tiene nombre y color en «Cómo te pagaron».
- Act. mismo día (Felipe): «Cerrar caja» usa la hoja ancha y los cobros se abren desde una fila completa con cuántos son y cuánto suman.
- Act. mismo día (Felipe): el detalle de un cierre también filtra con el combo «Ver». Pendiente de decidir: ahí «Mueve el cajón» deja fuera las ventas en efectivo y en Caja no.
