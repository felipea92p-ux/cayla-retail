# Auditoría al milímetro — Taller: una orden y «Agregar un paso ▸ Otro proceso» tras los arreglos del caos (`/produccion/ordenes/[numero]`) · 2026-12-03 · `claude/taller-workflow-management-ac6f99`

Medido en local (`localhost:3010`, sede Taller, cuenta de líder, OP-379 con ruta Corte, Costura y Acabado) con los medidores de
`/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, pasados con Playwright en seis escenas:
- la página de la orden;
- «Agregar un paso» recién abierta;
- «Otro proceso…» con el nombre vacío;
- «Otro proceso…» con «Ojal y botón», que trae el «Existe también»;
- «Otro proceso…» con «Vaporizado caos» después de Costura, con Acabado ya empezado (el caso del caos #5);
- la hoja «Guardar en el almacén del Taller».

Vistas: 1440 × 900 en claro (quieto, con foco y vivo), 1440 en oscuro (quieto) y 375 × 812. Ninguna escena guardó nada: las hojas se abren
y se llenan, pero no se confirman.

Lo que se miró: lo que cambió desde la auditoría de la mañana (`2026-12-03-taller-almacen-y-procesos.md`). Son los arreglos del caos #5 y #6
en `AgregarPasoModal`:
- «Nombre del proceso» y «Va después de» entran a la guía como campos propios; sin ser líder, entra «Qué paso».
- «Va después de» trae de fábrica el último paso que ya empezó.
- El nombre se limpia de invisibles antes de medirse y guardarse.
- El aviso de error nombra el proceso tal como se escribió.
- El tope sale de `NOMBRE_MAXIMO`.

Resumen: **0 graves · 0 medias · 0 leves del cambio** · 1 grave y 1 media heredadas en «Otro proceso…», arregladas en el PR con el OK
de Felipe («Sí, arréglalos») · 4 leves heredadas nuevas, más las 7 de la mañana.

## Medido

| Medidor | 1440 claro | 375 | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | 2 `:hover` (dentro de `@media (hover: hover)`); 1 «espera escrita a mano» por escena, falsa (ver abajo); 1 botón apagado con motivo en «Otro proceso…» vacío: es el grave de abajo | igual | igual |
| `/espacio` | 0 del cambio; «No, «Ojal y botón» es otro proceso» a 22,8 px (heredado); en la página, «Declarar la tela» a 23,3 y «¿Por qué?» a 21 px, los dos separados | 0 bajo 44 px con dedo del cambio | — |
| `/tipografia` | los 13 px son pies de `<Campo>`, el chip de `ComboResponsable` y la frase de `<PieGuia>` (el piso de la escala); la frase de `<PieGuia>` a ≈83 caracteres por línea con el caso del caos #5 | el pie de un campo, partido en dos líneas, con interlineado 1,25 | — |
| `/color` | 0 textos del cambio fallan; el segmento «Taller / Afuera» mide 1,2 entre la gota y el pozo, pero lo elegido lleva su filo y peso 700 (falso, abajo) | — | 1 no concluyente (el chip «Admin», heredado, 4,35:1) |
| `/movimiento` | 11 a 14 animaciones por escena, todas de una vuelta, `--ease-cayla`, ninguna en bucle | — | — |
| `/textos` | sin fallas del cambio | sin fallas | — |
| Foco | 1 control medido por hoja y 7 sin medir: sin «modo teclado», el medidor no ve `:focus-visible` | — | — |

## Del cambio

Nada. Los textos nuevos («Acabado ya empezó, y Vaporizado caos iría antes…», «No se pudo dar de alta «Vaporizado Caos»…») pasan contraste
en claro y en oscuro. La etiqueta de la guía («Sigue» y ✓) es la pieza de `<CampoGuiado>`. «Va después de» no cambió de forma, solo de valor
de fábrica.

## Heredado, arreglado en el PR (estaba en `main`; OK de Felipe el 2026-12-03)

**Lo que se hizo.** Dos pruebas, que fallaron antes del arreglo, y el arreglo:
- **El grave.** `disabled={esOtro && existe.bloquea}` en `AgregarPasoModal`. Además, un segundo candado en el envío: `if (!guia.revisar()) return;`.
  Prueba: `lib/orden-pagina-guia.test.ts`, «"Agregar el paso" no se apaga por lo que falta».
- **La media.** `problemaDelNombreALaVista` (`lib/procesos-reglas.ts`): el campo dice el problema del nombre solo con algo escrito. La usan
  «Agregar un paso» y «Nuevo proceso», que antes miraba `e.nombre.trim()`: con un nombre hecho solo de invisibles caía en lo mismo. Prueba:
  `lib/procesos-reglas.test.ts`, «el problema del nombre se dice una vez».

**Verificado en local**, en la OP-379, a 1440 y 375 px. Las llamadas que escriben se cortaron antes de salir y no salió ninguna; la base
quedó idéntica a la foto `chaos-origen`.
- **Con el nombre vacío.** El botón se toca. El campo dice «Queda en el catálogo del Taller…» y solo la guía dice «Escribe el nombre del
  proceso.». Al tocar el botón, el error sale bajo el nombre y el cursor va ahí; Enter en el campo tampoco envía.
- **Con «Va después de» en Costura y Acabado empezado.** Al tocar el botón, el error sale bajo «Va después de» y el cursor va a ese campo.
- **Con un nombre idéntico a uno del catálogo.** «Existe también» sigue apagando el botón (ADR-0576). En «Nuevo proceso», vacío o con solo
  un nulo, el campo explica.

**Lo que queda**, de la pieza compartida `<PieGuia conFrase>` y no de estas hojas. Cuando el campo ya muestra su error, la frase del pie de la
hoja lo repite:
- después de tocar el botón, el error bajo el campo y la frase del pie;
- con un nombre ya escrito que choca, «Ya hay un proceso que se llama «Costura».» bajo el campo y en el pie.

Cambiarlo toca a toda hoja con `conFrase`, que es más de un módulo: lo decide Felipe.

### Lo que se encontró (tal como se midió)

1. **Grave: «Agregar el paso» se apaga por lo que falta en «Otro proceso…»** (ADR-0611, mejora 4; regla «Guía de foco», punto 6).
   - **Cuándo pasa.** Con el nombre vacío o mal escrito, con «Va después de» antes de un paso que ya empezó, o sin ser líder, el botón queda
     gris y no responde.
   - **Lo que dice la regla.** El botón que confirma no se apaga por lo que falta: al tocarlo, cada campo pendiente dice su error y el cursor
     va al primero. La hoja ya lo tiene todo: `confirma={guia}` frena el clic y el Enter, y desde el caos #5 la guía tiene esos campos
     («Nombre del proceso», «Va después de», «Qué paso»). Solo falta quitar el `disabled`.
   - **Evidencia.** [visto] `capturas/2026-12-03-taller-una-orden/1-otro-proceso-vacio-1440.jpg`. [medido] `apagados.todos = 1`, con `title`
     «Falta: nombre del proceso». [código] `apps/web/components/orden-pagina/AgregarPasoModal.tsx:463`, `disabled={esOtro && (!esLider ||
     problemaNombre !== null || existe.bloquea || otroTarde !== undefined)}`. En `main` era igual, salvo `existe.bloquea`, que lo sumó este PR
     por «Existe también».
   - **Por qué nadie lo vio.** `lib/boton-confirma.test.ts` solo busca `disabled={…puedeConfirmar}` y sus alias, no una condición escrita
     aparte. Y el medidor de `/milimetro` cuenta el `title` como motivo: por eso no lo marcó grave solo.
   - **Arreglo propuesto, de una línea.** `disabled={esOtro && existe.bloquea}`, igual que `ProcesoModal` (`disabled={cargando !== null ||
     existe.bloquea}`). «Existe también» sí apaga el botón (ADR-0576, punto 2): esa pregunta no se contesta llenando un campo. Lo demás lo
     frena `confirma={guia}`, y la base vuelve a frenar lo que no sea de líder (`proceso_solo_lider`). Con una prueba en
     `lib/orden-pagina-guia.test.ts` que lea la línea.
2. **Media: con el nombre vacío, «Escribe el nombre del proceso.» se lee dos veces.**
   - **Lo que se ve.** El pie del campo lo dice, y lo repite la frase de `<PieGuia>`, justo encima de los botones. Además, el pie de siempre
     («Queda en el catálogo del Taller para las próximas órdenes.») no se ve hasta escribir algo.
   - **Lo que dice la regla.** «Poco texto a la vista», punto 4: no se repite. La regla no tiene prueba.
   - **Evidencia.** [visto] la misma captura. [código] `AgregarPasoModal.tsx:336`, `pie={problemaNombre ?? "Queda en el catálogo…"}`.
   - **Arreglo propuesto, alineado con «Nuevo proceso».** El pie dice el problema solo cuando ya hay algo escrito (`ProcesoModal.tsx:127`
     hace `e.nombre.trim() !== ""`); vacío, el pie explica y la guía dice qué falta.

## Heredado, leve (para cuando se toque)

1. **La frase de `<PieGuia>` va a ≈83 caracteres por línea a 1440** con el caso del caos #5: «Acabado ya empezó, y Vaporizado caos iría
   antes. Elige un paso de más adelante en «Va después de».». La frase es del arreglo #5, pero el ancho es el de `<PieGuia>` en una hoja
   `mediana`, que ya era así. Práctica: 45–75. [visto] `capturas/2026-12-03-taller-una-orden/2-otro-proceso-tarde-1440.jpg`.
2. **El pie de un campo partido en dos líneas a 375 px va con interlineado 1,25** («Queda en el catálogo del Taller…», «Hoy. Si fue otro
   día, cámbialo…»). Es el de `<Campo>` en todo el ERP. Práctica: 1,4 o más en lectura.
3. **En la página de la orden:**
   - «Declarar la tela» mide 111,5 × 23,3 px y «¿Por qué?» 65 × 21, los dos con aire alrededor. Bajo 24 px pero separados: pasa WCAG 2.5.8.
   - La línea de tiempo (`op-*`) usa blancos fuera de la escala de 4, y el medidor marca proximidad rota entre un nodo y su rótulo. Es la
     pieza de la ruta (ADR-0708), diseño propio.
4. **`button.op-nodo` se ve como interruptor** para el medidor (`interruptoresSueltosAOjo`): abre el detalle del paso y no prende nada. A ojo,
   no lo es.

Siguen abiertas las 7 de la mañana (`2026-12-03-taller-almacen-y-procesos.md`, «Heredado»):
- la celda de la matriz de tallas sin borde ni anillo propio;
- el chip «Admin» a 4,35:1 en oscuro;
- el enlace de «Existe también» a 22,8 px;
- el título de la hoja con interlineado 1,10 a 375;
- «Atrasada · …» y «Pide atención · …» con «·»;
- el aviso de la tela a ≈81 caracteres por línea;
- la frase del resumen de guardar a ≈79.

## Falsos positivos del medidor

- **«Espera escrita a mano»** en «Agregar el paso» y «Guardar 15 en el almacén»: el medidor lee la palabra escondida de `<Boton cargando
  textoCargando>` («Agregando…», «Guardando…»).
- **El segmento «Taller / Afuera» a 1,2 (claro) y 1,8 (oscuro) entre la gota y el pozo:** el medidor avisa que «hay una imagen detrás»
  (el vidrio). A ojo, la opción elegida lleva su filo de `borde-control` y peso 700 contra 600, como pide `pestanas` (2026-11-16).
- **Los dos `:hover`** (`.barra-t`, `.parecidas-punto`): están dentro de `@media (hover: hover)`; los vigila `lib/hover-con-mouse.test.ts`.
- **`apcaSegundaMirada` en oscuro:** son los mismos textos que pasan WCAG; no hay uno nuevo.

## Lo que no se midió

- **La vista sin ser líder** («Qué paso» como lo que falta y su frase): la sesión guardada de la colaboradora venció. La cubre
  `lib/orden-pagina-guia.test.ts`.
- **El foco con teclado:** el medidor midió 1 control por hoja y dejó 7 sin medir, porque Playwright no entra en «modo teclado» sin una tecla
  real. Las piezas son las de siempre (`<Campo>`, `<Desplegable>`, `<Boton>`).
- **El error de la base después de los arreglos** (el aviso con «Vaporizado Caos»): se vio en el caos (B-AVISO-NOMBRE), no en estas escenas.
- **El «1 Issue» del indicador de Next** que aparece en las capturas: no es de este cambio. Es un error del servidor («Reglas de precio: Could
  not find the function retail.fn_reglas_de_precio»), porque la base local va atrás de `main`.
- **La base local**, que quedó igual: ninguna escena confirma nada.
