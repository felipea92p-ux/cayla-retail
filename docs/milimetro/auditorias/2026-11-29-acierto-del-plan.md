# Auditoría al milímetro — «¿Cuánto acertó el plan?» en Plan de campaña ▸ Resultados · 2026-11-29 · `claude/brave-blackburn-16a008`

Medido en local (`:3010`, base local aislada con el esquema de producción, cuenta del seed) con los medidores de `/milimetro` cargados por
`fetch` desde `apps/web/public/__medir` (borrados después). La base local no tiene ninguna campaña terminada con plan, así que la sección se
dibujó en una página temporal (borrada, nunca commiteada) con cuatro casos armados con `leerResultados`: «se pasó, con una agotada», «le atinó»,
«poca venta» y «sin plan». El estado de hoy en la pantalla real («Diciembre 2026» por venir) se miró en `/compras/plan/resultados`. Raíz de los
medidores: `main` de esa página; aquí se anota solo lo del cambio.

Resumen: **0 graves · 2 medias arregladas · 0 leves** · lo heredado, anotado abajo.

## Lo que cambió

- **`AciertoDelPlan`** (`components/plan-compra/AciertoDelPlan.tsx`), bajo el cierre al terminar una campaña: `<TituloSeccion dato="Toda CAYLA">`
  y cuatro `<TarjetaCifra>` (`sm:grid-cols-2 xl:grid-cols-4`: a 1024 px, de a dos): «El plan se pasó / se quedó corto / le
  atinó» con el %, «Error por categoría», «Entre flojo y bueno» y «Se agotaron». Lo que explica va en el `<Ayuda>` de cada tarjeta. Sin plan o
  con menos de 30 ventas sin agotarse: `<Vacio tamano="chico">` de una línea.
- **Mientras dura la campaña:** una `nota-cayla` al pie, «El acierto del plan sale el 1 ene.». **Por venir:** la misma fecha en la frase del vacío.
- Ninguna pieza nueva: todas son de la tabla «Una función, una pieza».

## Mediciones

| Medidor | Resultado |
|---|---|
| Estados, 1440 claro | hover suelto 0 del cambio (2 globales de antes: `.barra-t`, `.parecidas-punto`); apagados 0; cargando 0; errores 0; etiquetas 0; bucles 0 |
| Estados, foco (modo teclado, 375) | 6 controles (los «?» de las tarjetas): 6 con anillo, 0 flojos, 0 tapados |
| Color, claro | 75 textos, 0 fallan; 1 APCA débil fuera de la sección |
| Color, oscuro | 75 textos, 2 fallan, ninguno del cambio: «Plan de campaña» y «Retail» del menú lateral |
| Espacio, 1440 y 375 | 0 blancos bajo 24 px; **media, arreglada:** el título quedaba a 12 px de las tarjetas, más cerca que ellas entre sí (16 px) en una columna: la sección pasó a `space-y-4` (16) y queda a 24 de la de arriba |
| Tipografía | 5 tamaños de la escala (13, 14, 16, 21, 28); cifras de la serif con tabulares; ninguna lectura del cambio bajo 14 px |
| Textos | sin fallas medibles; cada tarjeta, una línea de 8 palabras o menos (lo vigila `plan-compra-resultados.test.ts`) |
| Movimiento | 0 bucles; vivo, todo quieto a los ~12 s (la entrada de la pantalla); quieto, 0 sin marcar |
| 375 px | una columna, sin desborde (`scrollWidth` 375) |
| 1024 px (de `/formidable rapido`) | con la rejilla del cierre (`lg:grid-cols-4`) las tarjetas medían 161 px y los nombres se partían: pasó a `xl:grid-cols-4`, 2 × 2 de 338 px |
| Alineación, 1440 | «Se equivocó por categoría» se partía en dos renglones y bajaba su cifra: pasó a «Error por categoría»; las cuatro cifras quedan a la misma altura (206 px) |

## Estados

| Estado | Qué se ve | Cómo se midió |
|---|---|---|
| default | `TarjetaCifra` informa (sin `href` ni `onClick`): no reacciona al mouse | medir.js |
| focus-visible | solo los «?» de `<Ayuda>`, con su anillo | medir.js `{ foco: true }` |
| hover, active, selected, disabled, loading, error, read-only | no aplica: la sección solo lee y no tiene controles propios | — |
| vacío | «Sin plan no hay con qué comparar.» · «Con 12 ventas no se puede medir; hacen falta 30.» · en curso, la nota con la fecha | captura |
| quieto | sin movimiento propio; la cascada de la pantalla se apaga con `data-movimiento="quieto"` | movimiento/medir.js |

## Heredado (no es de este cambio)

El relleno de 14 px de `.vacio-chico` (fuera de la escala de 4), los dos `:hover` globales y los textos del menú lateral que no llegan a 4.5:1
en oscuro.

## Lo que no se midió

La sección con datos reales: hoy ninguna campaña con plan terminó (la primera, «Diciembre 2026», termina el 31 dic). El caso con datos se
dibujó con lecturas armadas; las cuentas están probadas en `lib/acierto-pronostico-reglas.test.ts` y `lib/plan-compra-resultados.test.ts`.
