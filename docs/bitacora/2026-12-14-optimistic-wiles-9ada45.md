# 2026-12-14 · Vender: maqueta del buscador que filtra las tarjetas

Qué hice: armé `docs/maquetas/vender-buscador-tarjetas-2026-12/` comparando la lista de hoy con las tarjetas filtradas, con la tarjeta y los estilos reales.
Por qué así: Felipe preguntó por qué el buscador abre una lista y no filtra; decide mirando antes de que se toque `PuntoDeVenta`.
Qué se rompería sin esto: se cambiaría la pantalla más usada sin ver qué pasa con el Enter, lo sin stock y lo que hay en otra sede.

# 2026-12-14 · Vender: el buscador filtra las tarjetas (ADR-0744)

Qué hice: quité la lista de 6 filas; escribir deja solo las tarjetas que coinciden (también sin stock, con dónde hay), y «blusa cereza» ya encuentra.
Por qué así: Felipe aprobó la maqueta; la regla nueva vive en `lib/vender-buscador-reglas.ts` y solo suma a la de siempre, que comparten otras pantallas.
Qué se rompería sin esto: con texto a medias el Enter metía al ticket la primera fila, una prenda que nadie eligió.
