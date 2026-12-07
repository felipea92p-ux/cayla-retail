# Formidable · Recibir ▸ Crear la prenda, tabla de Cerrar y «Llevar al stock ahora»

- **Fecha:** 2026-11-03 · **Rama:** `claude/recibir-marca-opcional` · **ADR:** 0608
- **Prueba:** un agente ciego recorrió la salida y la corrección en el navegador local (22 pasos). Sin colaboradora real.

## Lo observado (prueba ciega)

**[Observado]** Sacó 3 polos sin cerrar el envío y los corrigió sola. Dudó en cuatro lugares:

| Dónde | Qué pasó | Ley | Qué se hizo |
|---|---|---|---|
| Hoja «Llevar 3 de…» | No decía qué talla llevaba, y no pudo revisarla antes de confirmar | 5, 9 | La hoja lista talla, color y cantidad; «Corregir» y «Ya en stock», también |
| Tallas y colores ahora | «Entra al stock al cerrar» le hizo creer que no se podía sin cerrar | 1 | «Entra al stock al cerrar, o antes si tú la llevas» |
| Bajo la tabla | «Se guarda cuando cuadre… corrige lo contado a 3» empujaba a bajar el conteo | 3, 4 | «Lleva estas al stock, o sigue repartiendo. Si en total llegaron 3…» |
| Hoja de después | «Ya están en el stock» no decía que todavía no se venden | 4 | «Están en el almacén: se venden cuando las bajes al piso» |

También: «Corregir» junto a «10 ya en stock» asustaba por las 10: ahora dice «Corregir 3». El aviso de reabrir nombraba un botón que no estaba, y se quitó. «Todo contado y con su prenda identificada» contradecía a «Faltan tallas»: ahora dice «Todo contado».

## Notas

| Eje | Nota | Evidencia |
|---|---|---|
| Leyes | 7,5 | Observado: logró la tarea sin ayuda, con dudas ya atendidas; falta repetir la prueba con los textos nuevos |
| Oficio | 7,5 | Medido a 1280 px: controles de 40 px, sin desborde; a 375 px sin desborde de página. Las tallas no se mueven al marcarlas (posiciones idénticas) |

## Lo que queda sin hacer

- El botón «Llevar al stock ahora» solo aparece al repartir: quien no reparte no sabe que existe. Se explica en la guía y en la opción de tallas.
- «¿De quién es la mercadería?» se pregunta en cada tanda de Lima. Recordarlo entre tandas toca dinero de dos empresas: lo decide Felipe.
- Repetir con una colaboradora real y en un teléfono real.

---

# Re-análisis 2026-12-07: por qué se deshacen tandas de «Llevar al stock»

- **Fecha / SHA:** 2026-12-07, `3b465ae13`. **Dispositivo que manda:** escritorio. **Protagonista:** la prenda (talla y color).
- **Veredicto:** hoy se puede corregir, pero cuesta, la tabla vuelve vacía y el motivo no dice nada. **Ley 7 (perdonar) en 4.**
- Solo análisis: no se tocó código ni se escribió en ninguna base. Producción se leyó con consultas de solo lectura.

## Lo medido en producción (7-nov a 6-dic)

**[Medido]** 224 tandas, todas en una sede; 16 deshechas, todas de prendas fuera de guía. 4 se deshicieron en menos de 1 minuto y 8 en menos de 15.

| Qué cambió entre lo que entró y lo que se volvió a meter | Tandas |
|---|---|
| El color | 5 |
| La talla | 3 |
| La tabla quedó igual: cambiaron el precio o el costo (una no tiene explicación) | 5 |
| Era otra prenda, o traía colores de otra | 2 |
| Faltaba una unidad | 1 |

- Se concentran en repartos grandes: 13 de las 16 tenían 5 casillas o más (talla por color). Con 1 o 2 casillas, ninguna.
- 10 motivos dicen solo «mal».
- Al menos 3 errores más no se deshicieron y se arreglaron después con «Ajustar stock».

**Avisos descartados con los datos:** «todo va en una sola talla, ¿seguro?» saltaría 20 veces para atrapar 1 error; «estos colores se parecen» saltaría en 94 de 177
tandas (53 %). Un aviso que casi siempre se equivoca se aprende a ignorar.

## Prueba ciega (corregir una tanda)

**[Observado]** Agente ciego, datos de ejemplo: 3 tops metidos como S que eran M. **Lo logró** con 14 toques (10 hasta el botón de imprimir) y 2 textos.

- «En stock» con candado: «quizá ya no se puede cambiar».
- «vuelven a lo contado»: temió estar borrando las prendas.
- «Se guarda solo cuando cuadra»: no supo si «solo» es «solito» o «únicamente».
- «Te quedan S/ …»: no le cuadraba la resta (el margen va sin IGV y no lo dice).
- Después de corregir, la derecha siguió en otra prenda.
- Al cerrar, no encontró cómo volver a imprimir las etiquetas.

**Verificado en el código** (sin agente escéptico):

- Con «Llevar e imprimir», la hoja «ya están en el stock» **se cierra sola**: un «Corregir» puesto solo ahí no se vería.
- Al deshacer, `corregir_salida` devuelve las unidades a lo contado **sin reparto** (`variantes: null`): por eso la tabla vuelve vacía.
- «Corregir» se rechaza si ya se bajó al piso o se vendió, si el envío se cerró o si hay factura o dañadas.

## Notas

| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 7 | [Observado] lo logró a la primera, con dudas; real sin probar |
| 2 Una pregunta, una respuesta | 6 | La confirmación pone el cursor en el costo; talla y color, lo que más falla, van chicos |
| 3 Simplicidad profunda | 6 | [Observado] el margen no le cuadró |
| 4 Lenguaje de tienda | 6 | [Observado] «vuelven a lo contado», «solo cuando cuadra», «¿Dónde vale?» |
| 5 Contenido primero | 5 | [Opinión] el dinero pesa más que la prenda en la confirmación |
| 6 Lo difícil, a un toque | 7 | Explicaciones de costo siempre a la vista |
| 7 Perdonar antes que preguntar | **4** | [Observado] 10 toques y 2 textos; la tabla vuelve vacía |
| 8 Quitar antes de agregar | 7 | «Todo listo.» y la frase de comparación sobran |
| 9 De punta a punta | 5 | [Observado] se pierde el lugar y no hay cómo reimprimir; [Medido] a 375 px se esconden tallas |
| **Leyes (promedio)** | **5,8** | Baja frente al 3-nov porque esta vez se midió corregir, con datos reales |
| **Oficio visual** | sin nota | El medidor no separa la hoja de la página de atrás |

## Los 3 cambios (esperan el OK de Felipe)

### 1. Corregir sin empezar de nuevo — recomendado, primero

**Antes:** abrir categoría, abrir prenda, «Corregir 3», escribir el motivo, repartir todo otra vez, llevar, imprimir.
**Después:**
- «Acaba de entrar al stock» queda en la pantalla (también cuando la hoja se cierra sola), con «Corregir» e «Imprimir».
- «¿Qué quedó mal?» con seis botones en vez de texto: Talla, Color, Cantidad, Precio o costo, Era otra prenda, Otra cosa (solo esta pide escribir).
- La tabla vuelve con lo que había entrado; con «Precio o costo», directo a la confirmación.
- Una línea: «Bota las etiquetas que ya salieron».

**Ganas:** solo se toca lo que está mal (con 1 casilla, 7 toques en vez de 10; en las grandes, mucho menos); los motivos se pueden contar.
**Pagas:** siguen siendo dos operaciones: si se cierra la pestaña en medio, las prendas quedan contadas y sin entrar (no se pierde nada).
**Ley:** 7 y 9. **Esfuerzo:** M, solo pantalla (el motivo se guarda como texto en `corregida_motivo`). **Verificar:** repetir la ciega; la tabla precargada igual a las líneas de la tanda.

### 2. Ver lo que entra antes de apretar

**Antes:** la celda activa solo tiene su borde; en la confirmación, talla y color van en gris y chicos.
**Después:** la tabla marca la fila y la talla donde se escribe; la confirmación muestra color y talla en grande, como la etiqueta.

**Ganas:** apunta a color y talla (8 de 16) antes de que entren, sin pasos nuevos.
**Pagas:** no hay prueba de que lo evite: la lista de tallas ya está en la confirmación desde el 3-nov y las 16 son posteriores.
**Ley:** 2 y 5. **Esfuerzo:** S, solo pantalla. **Verificar:** contar «Talla» y «Color» en los motivos del cambio 1, un mes antes y después.

### 3. Precio y etiquetas sin deshacer — toca dinero

**Antes:** si el precio quedó mal, solo queda deshacer todo.
**Después:** en la prenda que ya entró, «Cambiar precio» e «Imprimir etiquetas» junto a «Corregir».

**Ganas:** cambiar un precio no mueve stock; las etiquetas se reimprimen sin deshacer.
**Pagas:** SQL en una función de dinero (`cambiar_precios_en_recepcion` hoy solo acepta lo que sigue separado). El costo sigue sin corregirse aquí, y 3 de las 4 de dinero cambiaron el costo.
**Esfuerzo:** M, pantalla y SQL. **OK obligatorio de Felipe** (precio).

**Recomendación:** construir el 1 ahora y decidir 2 y 3 con un mes de motivos contados.

DECIDÍ: corregir barato y a la vista, con motivo de un toque que además decide dónde se cae.
DESCARTÉ: avisos «¿seguro?» (ruido, ver arriba) e imprimir las etiquetas antes de que entre (deshace el «un toque» del 14-nov y suma un paso a 224 tandas por 16).
SE ROMPE SI: la prenda ya se bajó al piso o se vendió cuando se nota el error: la base no deja deshacer y queda «Ajustar stock», como hoy.

## Lo que no pediste y importa más

En 16 tandas el precio cambió en las 24 horas siguientes **sin** deshacerlas. Si no se reimprimieron las etiquetas, hay prendas colgadas con el precio anterior y en caja se
cobra el nuevo. No está verificado: se comprueba mirando el piso.

## Lista aparte (no se ejecuta)

- Unas 22 prendas mezclan la talla «Estándar» con tallas reales: invita a elegir mal.
- Nombres de color muy parecidos.
- A 375 px la tabla esconde las tallas de la derecha y se cortan los nombres de categoría.
- El campo de precio muestra «S/ 0.00» mientras carga; la ciega casi lo escribe.
- El candado de «En stock» sugiere que no se puede corregir.

## Antes de decir «listo»

- **Concurrencia:** `llevar_al_stock_ahora` rechaza si el conteo cambió y su código evita duplicar; `corregir_salida` bloquea y no corrige dos veces.
- **Caída externa:** cada operación es una transacción; entre deshacer y volver a llevar, las prendas quedan contadas y a la vista.
- **Persona sin contexto:** la ciega corrige hoy; las propuestas no se han probado y falta una colaboradora real.

## Cambio 1 construido (2026-12-07): «Corregir sin empezar de nuevo»

Felipe eligió solo el 1. Ficha: `docs/milimetro/corregir-lo-que-salio.md`. Solo pantalla; la base no cambia.

**Prueba a ciegas** (agente sin contexto, andamio sin base; no es una colaboradora real): las dos situaciones quedaron arregladas sin ayuda
(talla en escritorio, color en el celular; la segunda ya conocía «Corregir»). Lo que tropezó y se arregló: escribió 3 en M creyendo que se
movían solas y la pantalla ofrecía «corrige lo contado a 6»; «Bota las etiquetas» sin haber impreso; y cerrar tras «Corregir» dejaba las
prendas fuera del stock sin decirlo. Al revisar se encontró además que la tabla que volvía se guardaba sola con el reparto equivocado.

**Quedó sin tocar (de antes de este cambio):** a 375 px la hoja de tallas crece con el primer «+» y el botón se mueve; las categorías se
cortan («T…»); la confirmación no dice color ni talla (es el cambio 2); «Te quedan S/ …» y «¿Dónde vale?» no se entienden.

## Historial

| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-11-03 | rama `claude/recibir-marca-opcional` | 7,5 | 7,5 | 6 tras la ciega |
| 2026-12-07 | `3b465ae13` | 5,8 | sin nota | ninguno: solo análisis |
| 2026-12-07 | rama `claude/happy-aryabhata-f91c30` | sin repetir | sin nota | cambio 1, probado a ciegas |
