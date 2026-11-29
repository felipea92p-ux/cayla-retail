# ADR-0695 — Cuánto acierta el plan de campaña: sesgo y error ponderado, el azar al lado y las agotadas aparte

- **Fecha:** 2026-11-29 · **Estado:** ACEPTADO. Felipe eligió dónde se ve el 2026-11-23 («Plan ▸ Resultados»: al cerrar una campaña, una
  cifra, con las agotadas aparte; **no** en Producción ▸ Nueva orden). Número reservado con `pnpm reservar adr` (ADR-0381).
- **Pidió:** Felipe, 2026-11-23, al revisar el repositorio de skills `affaan-m/ecc` (commit `3f14a10`): el motor de demanda propio es mejor que
  el de esa skill (`inventory-demand-planning`), pero **nunca mide si acierta**. En `apps/web/lib` no había ningún error de pronóstico.
- **Sigue a:** ADR-0347 (motor de demanda: gamma-Poisson con K = 14), ADR-0349 (plan de campaña: tres escenarios y el cuantil crítico),
  ADR-0372 (Resultados de una campaña, sus agotadas).

## El problema

Un plan que nadie compara con lo que pasó no mejora: el año siguiente se arma igual, con los mismos errores. Pero medir mal es peor que no
medir, y en CAYLA lo fácil sale mal:

1. **MAPE explota con poca venta.** El error de los libros (promedio de |error| ÷ lo vendido, fila por fila) da 900 % en una prenda que vendió 1
   y se esperaban 10, y esa sola fila manda. CAYLA vende 1 o 2 por variante.
2. **Por prenda, ni un pronóstico perfecto acierta.** Si una prenda vende en promedio 1, la venta real cae en 0, 1, 2 o 3: el desvío medio de
   una Poisson con media 1 es 0,74 (74 %); con media 2, 54 %. Una cifra por prenda mide el azar, no el plan.
3. **Lo agotado no dice la demanda.** Si una categoría quedó en cero, lo vendido es un piso: faltó stock, no clientes. Y no es al azar: se
   agota justo lo que se pidió corto. Sacarlo sin más hace ver al plan «pasado» de más.

Volumen medido en producción (solo lectura, 2026-11-23): en 28 días, TRU vendió 1.636 prendas de 998 variantes (1,6 por variante; mediana
por categoría, 30) y AQP 936 (mediana por categoría, 14). Ninguna campaña con plan había terminado: «Diciembre 2026», la primera con una
categoría planeada, cierra el 31 dic.

## La decisión

```
DECIDÍ:     Medir el plan por categoría, para toda CAYLA, contra el «normal» (la misma vara de «¿Cómo va?»):
              · sesgo con signo = (Σ normal − Σ vendido) ÷ Σ vendido  → «se pasó» / «se quedó corto»;
              · error = Σ |normal − vendido| ÷ Σ vendido (WMAPE)      → «Error por categoría»;
              · al lado, lo que fallaría un pronóstico perfecto: Σ E|Y − p| ÷ Σ p con Y ~ Poisson(p);
              · «se pasó» o «se quedó corto» solo si la diferencia pasa de 2·√(Σ normal); si no, «le atinó»;
              · desde 30 ventas sin agotarse; antes, un vacío que dice cuántas hay;
              · las agotadas (cero en alguna tienda al cerrar) fuera de la cuenta, contadas aparte, y si aun así
                vendieron más que el normal, «el plan quedó corto» (seguro);
              · y cuántas cayeron entre el flojo y el bueno.
            Se ve en Resultados al terminar la campaña, bajo el cierre; en curso, una nota con el día en que sale.
DESCARTÉ:   MAPE (explota con 1 o 2 por variante; Hyndman & Koehler 2006). Medir por prenda (el piso del azar es 55–74 %:
            la cifra no distinguiría un plan bueno de uno malo). Comparar contra la mediana del triangular (la que minimiza el
            error absoluto): la pantalla ya llama «el plan» al normal, y con un bueno que triplica al normal vender por encima
            es lo esperable; eso lo cuenta «Entre flojo y bueno». Comparar contra lo comprado (el cuantil crítico): es una
            decisión de cuánto arriesgar, no un pronóstico. Botar las agotadas sin más (sesgo hacia «se pasó»). Un umbral de
            sobredispersión propio: la Poisson es el piso del ruido, y basta para no gritar por una diferencia que el azar
            explica.
SE ROMPE SI: alguien cambia la vara del plan (deja de ser el «normal») sin cambiar esta medida, o cuenta como venta lo
            anotado de otra manera que Resultados (aquí lo vendido es la suma de `filas`, con lo «sin registrar»).
```

**Lo que no se hizo, y por qué:** medir el **motor de demanda** de Producción (`lib/demanda-reglas.ts`, sección 5, «comparar antes de
reemplazar»). Felipe decidió que no se muestre en Nueva orden. Además, hoy no hay con qué: el motor solo puede hablar en AQP, cuadrada el
2026-11-13. Cuando haga falta, **no pide migración**: la ventana anterior sale de restar la lectura de 28 días a la de 56 de
`fn_demanda_sede` (mismo `hasta`, conteos que se suman), y el pronóstico de prueba es el ritmo del grupo × los días-prenda colgados en la
prueba (condiciona en la exposición). La medida pura (`medirAcierto`) ya sirve para eso.

## Lo construido

- `apps/web/lib/acierto-pronostico-reglas.ts` (+ prueba): `medirAcierto(pares)` y `desvioDelAzar(λ)`, puro y genérico (no sabe qué es un
  «par»: una categoría, un grupo o una tienda).
- `apps/web/lib/plan-compra-resultados.ts` (+ prueba): `aciertoDelPlan(r)` (por terminar · sin plan · medido), `aciertoSaleEl(r)` y
  `textosDelAcierto(r, a)`, con frases de una línea de 8 palabras o menos (regla «Poco texto a la vista»).
- `apps/web/components/plan-compra/AciertoDelPlan.tsx`: cuatro `<TarjetaCifra>` con su `<Ayuda>`, o un `<Vacio tamano="chico">`. Solo lee.
- La guía de Resultados suma el paso «¿Cuánto acertó el plan?» (`lib/guias/pantallas/compras.ts`).
- Sin migración: todo sale de `fn_plan_compra_resultados`, que ya trae el plan, lo vendido y las agotadas.

## Cómo se verifica

- `pnpm --filter web exec vitest run lib/acierto-pronostico-reglas.test.ts lib/plan-compra-resultados.test.ts`.
- Al cerrar «Diciembre 2026» (desde el 1 ene), abrir `/compras/plan/resultados?plan=<id>` y ver la sección bajo el cierre.
- `/milimetro`: `docs/milimetro/auditorias/2026-11-29-acierto-del-plan.md`. `/formidable` rápido: `docs/formidable/plan-resultados-acierto.md`.
