# Formidable — «¿Cuánto acertó el plan?» en Plan de campaña ▸ Resultados · pasada rápida · 2026-11-29

Rama `claude/brave-blackburn-16a008` (ADR-0695). **Pasada rápida: solo el paso 1 (medir), sin agentes.** Sin calificar las leyes: la prueba
ciega y la real quedan para cuando cierre la primera campaña con plan («Diciembre 2026», el 31 dic), que es cuando la sección tiene datos
reales. Antes, `/milimetro auditar` (`docs/milimetro/auditorias/2026-11-29-acierto-del-plan.md`).

## Qué es y para quién

Al terminar una campaña, la encargada o Felipe abren Resultados y la sección responde una sola pregunta: **¿el plan le atinó?** El veredicto va
en el nombre de la primera cifra («El plan se pasó», «se quedó corto», «le atinó») y el cuánto en su número; las otras tres dicen cuánto se
equivocó por categoría (y cuánto de eso es puro azar), cuántas cayeron entre el flojo y el bueno y cuántas se agotaron y no cuentan. Lo que
explica cada cifra va en su «?» (ley 6). Escritorio primero.

## Medido

Página temporal (borrada) con el caso «se pasó, con una agotada»; los escáneres sobre la rama.

| | 1440 × 900 | 1024 × 768 | 375 × 812 |
|---|---|---|---|
| Rejilla | 4 en fila, 145 px de alto todas, cifras a la misma altura | **2 × 2** (antes 4 de 161 px con los nombres partidos: se cambió a `xl:grid-cols-4`) | una columna, 343 px |
| Blancos bajo 24 px | 0 | 3: los «?» de `<Ayuda>` (14 × 14, la pieza decidida; el cierre de al lado igual) | los mismos |
| Contraste, texto chico propio, huecos fuera de escala, rojos | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 | 0 · 0 · 0 · 0 |
| Desborde | no | no | no (`scrollWidth` 375) |

`pnpm focus`: la sección no trae campos (Resultados sigue `no-aplica`, como antes). `pnpm sugerir`: nada por revisar.

## Observado (sin prueba ciega)

- Ley 2 y 3: un veredicto en palabras arriba, el número al lado; la estadística no se ve (sin «WMAPE», «sesgo» ni «Poisson»).
- Ley 9: los cuatro estados tienen su cara: con datos, sin plan («Sin plan no hay con qué comparar.»), poca venta («Con 12 ventas no se puede
  medir; hacen falta 30.»), en curso (nota «El acierto del plan sale el 1 ene.») y por venir (la misma fecha en el vacío).

## Para cuando haya datos (esperan el OK de Felipe; no se hizo nada)

1. **Prueba ciega con la primera campaña cerrada:** ver si «El azar solo explica 6 %» se entiende sin abrir el «?» (ley 4).
2. **Ley 8:** ver si «Entre flojo y bueno» ayuda a decidir el plan siguiente o puede ir dentro del «?» del error.
3. **Una colaboradora real** que lea la sección y diga qué cambiaría en el plan del año siguiente.

Concurrencia: no aplica (solo lee). Base caída: la pantalla entera ya dice su falla (`Aviso` de Resultados); la sección no lee nada propio.
