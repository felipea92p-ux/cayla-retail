# 2026-12-16 · Los avisos de «guardado» ya se leen (ADR-0146, act.)

Qué hice: medí en local que el aviso duraba 1 ms en Vitrina, Proveedores y Procesos del Taller, y ahora un aviso cuenta como visto a los 1,5 s a la vista o cuando la persona toca otra cosa (antes, al montarse).
Por qué así: con las animaciones apagadas, que es lo de fábrica, el refresco que sigue a un guardado lo retiraba apenas pintado; se arregla en la pieza de avisos, no en cada pantalla.
Qué se rompería sin esto: la colaboradora guarda, no ve confirmación ni «Deshacer» y vuelve a tocar el botón.
