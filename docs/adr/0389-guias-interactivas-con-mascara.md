# ADR-0389 · Guías interactivas con máscara: una demo por pantalla, siempre al día

- **Fecha:** 2026-10-07 · **Estado:** construido y probado en local; piloto en Ventas (Punto de Venta, Apartados, Historial,
  Comprobantes). Migración `20261007180000_guias_vistas.sql` aplicada en local y **en producción el 2026-10-07** (por orden de Felipe).
- **Número:** nació como ADR-0362; el 2026-10-12, al fusionar, ese número ya era de Órdenes de compra en `main`, y pasó a 0389
  (reservado con `pnpm reservar adr`, ADR-0381). Los comentarios de las tablas y funciones en producción todavía dicen «ADR-0362».
- **Pedido:** Felipe, 2026-10-07: «guías interactivas para cada módulo que tengan efecto de foto o máscara de oscurecimiento, que te
  vayan haciendo una demo en el sistema y explicando cada funcionalidad y para qué sirve», hechas «de la mejor manera posible para cada
  una de las vistas», y que **cada vez que se modifique un módulo o se cambie una vista, también cambie la guía**, para que esté siempre
  al día.
- **Complementa:** ADR-0284 (guía de foco: qué falta en un formulario — esta es la otra cara: qué es cada cosa), ADR-0350 (`/formidable`:
  se entiende en 5 segundos), ADR-0136 (movimiento), ADR-0169 y ADR-0336 (solo tokens, modo oscuro), ADR-0149 (loader único), ADR-0358
  (una función, una pieza), ADR-0306 (un módulo es una entrada del menú).

## Decisiones de Felipe (2026-10-07, preguntadas antes de construir)

1. **Hasta dónde llega la demo: piloto automático sin guardar.** La guía abre modales, cambia de pestaña, escribe ejemplos y elige; nunca
   pulsa Guardar, Cobrar, Confirmar ni nada que llegue a la base. El último paso que guarda se explica con la pieza encendida, sin tocarla.
   Descartadas: «solo señalar» (no es una demo) y «demo completa en datos de prueba» (datos de juguete conviviendo con los reales).
2. **Cuándo aparece: se ofrece una vez por persona y por pantalla**, la primera vez que entra, y se puede rechazar. Para repetirla,
   **Mi perfil ▸ «Demo»**, que deja elegir el módulo o el submódulo.
3. **Candado de «siempre al día»: por controles.** El CI falla si aparece, desaparece o cambia de nombre un botón, un campo o una pestaña
   en una pantalla con guía, hasta que alguien revisa la guía. Un cambio de estilo no la molesta. Descartados: «por archivo» (molesta en
   cada ajuste de estilo) y «solo anclas» (una función nueva podía quedar sin explicar).
4. **Piloto: Ventas**, porque es lo que más usa una colaboradora nueva y se prueba también a 375 px.

## Lo que decidí yo (técnico)

- **Motor propio, sin librería de tours** (`components/guias/GuiaInteractiva.tsx`). El velo, la tarjeta y el movimiento tienen que salir
  de los tokens y moverse como el resto del ERP. Además, la regla «nunca guardar» tiene que vivir dentro del motor. Una librería resolvía
  la máscara y nada más. Son unas 350 líneas.
- **La máscara es una caja transparente con una sombra de 200vmax** en `--color-sombra` (nunca `tinta`: en oscuro aclararía), del 62 %
  en claro y del 74 % en oscuro. Se desliza con `transform` y cambia de tamaño con `width/height`, en 420 ms con `--ease-cayla`, sin
  rebote ni bucle. Con `prefers-reduced-motion` pasa de un salto. Va en la capa 55: sobre los modales (50), bajo el loader (60) y los
  avisos (100). Una pantalla con un modal abierto se explica igual.
- **Cada paso se ancla a un `data-guia`**, nunca a una clase de estilo ni a un texto: el estilo y los textos cambian sin avisar.
- **«Nunca guardar» en dos capas.**
  1. **En vivo**, `motivoParaNoTocar` (lógica pura, con su prueba) se niega a tocar:
     - un `submit`, o un botón sin `type` dentro de un form;
     - un archivo;
     - un enlace a otra ruta o fuera del ERP;
     - cualquier control cuyo texto lleve un verbo que escribe (cobrar, guardar, apartar, agregar, quitar, abrir/cerrar caja… lista
       ancha a propósito).

     Una pestaña sí se puede tocar aunque se llame «Apartar»: se reconoce por `role="tab"` o por `aria-current`/`aria-selected`.
  2. **En la red**, el recorredor falla si durante la demo sale una escritura, salvo `marcar_guia_vista`.
- **El ejemplo que escribe el piloto sale de la pantalla** (`{ palabraDe: ancla }`: la primera palabra de la primera prenda visible),
  no inventado: siempre encuentra algo que existe en esa tienda (ADR-0290).
- **La tarjeta no se queda con el foco.** Lo toma solo al empezar. Si se lo quitara al buscador, su lista de resultados se cerraría
  justo cuando se la explica. El teclado (← → Enter Esc) se escucha en la captura de `window`, antes que Radix, para que Esc salga de la
  guía y no cierre el modal de la demo. Los clics sobre la capa se cortan en la propia capa, para que el modal de abajo no los tome por
  un «clic afuera».
- **«Ya se la ofrecí» en la base, no en el navegador.** En la tienda varias personas usan el mismo Mac: recordado por aparato, la
  segunda nunca vería la oferta. Va en `retail.guias_vistas (quien, guia, ofrecida_en, completada_en)`, con RLS encendido sin políticas
  y dos funciones `security definer`.
  - **Quién es la persona:** `fn_actor_persona_id(false)` (la persona de la sesión, o la responsable de turno que mande una terminal).
    Si no se sabe (una terminal sin responsable), la cuenta.
  - **Por qué no exige responsable:** no es una operación del negocio, no mueve dinero ni stock ni firma nada. Es la única excepción a
    «toda función que guarda firma con `fn_actor_persona_id(true)`», y lo es a propósito.
  - **Si la base no responde** o la migración no está, se recuerda en el navegador y la demo no se cae (principio 9).
  - Las dos peticiones llevan `x-espera: no`: anotar una oferta no abre el loader.
- **La huella de controles** (`guias/escaner.mjs`, definición única) lista los controles que dibujan los archivos de la pantalla: botón,
  enlace, campo, combo, pestaña, `Boton`, `CampoTexto`…
  - **Qué archivos cuentan:** la `page.tsx`, sus `layout.tsx` y los componentes que se importan **y se dibujan** como `<Componente>`.
  - **Qué no cuenta:** un `import { money }` no arrastra el punto de venta entero, las piezas del sistema (`components/ui`, el combo
    Responsable…) no cuentan, y los comentarios se ignoran.
  - **Cómo se nombra cada control,** del dato más estable al menos: su ancla, su `aria-label`, su etiqueta, su texto.
  - **Dónde se guarda:** `lib/guias/huellas/<id>.json`, que no se edita a mano. Si no coincide con el código, `lib/guias.test.ts` dice
    qué nació (+) y qué se fue (−), en qué archivo, y cómo seguir.

## Lo que se construyó

| Pieza | Archivo |
|---|---|
| Vocabulario y reglas puras (con prueba) | `apps/web/lib/guias/tipos.ts`, `reglas.ts`, `reglas.test.ts` |
| Motor y piloto | `apps/web/components/guias/GuiaInteractiva.tsx`, `piloto.ts`, `app/estilos/guias.css` |
| Arranque (oferta, `?demo=1`, evento) | `apps/web/components/guias/MotorGuias.tsx`, montado en `AppShell` |
| «Demo» en Mi perfil | `components/PerfilModal.tsx` → `components/guias/ElegirDemoModal.tsx` (las filas del lateral de esa cuenta; lo sin guía, «Pronto») |
| «Ya se la ofrecí» | `supabase/migrations/20261007180000_guias_vistas.sql`, `components/guias/vistas.ts` |
| Guías de Ventas | `apps/web/lib/guias/pantallas/vender.ts` (Punto de Venta 21 pasos, Apartados 12, Historial 13, Comprobantes 7) |
| Tablero | `apps/web/lib/guias/registro.ts`: 4 aplicadas, 9 no aplican, **78 pendientes** (`PENDIENTES_HOY`, solo baja) |
| Candado del CI | `apps/web/lib/guias.test.ts` + `apps/web/guias/escaner.mjs` + `lib/guias/huellas/` |
| Aceptar huella / recorrer | `pnpm --filter web guias:huella <id>` · `pnpm --filter web guias:recorrer` |
| Skill | `.claude/skills/guia/SKILL.md` (`/guia`) |

`Pestanas` (`components/ui/`) acepta un ancla por fila (`guia`) y por pestaña (`items[].guia`): la usará cualquier módulo.

## Verificación (2026-10-07, ERP local, `next dev` de esta rama)

- Navegador integrado, cuenta Admin, oscuro: oferta de la primera vez → «Ver la demo» → recorrido completo de Punto de Venta, con Atrás.
  Al terminar, el buscador quedó vacío, no quedó ningún modal abierto y `retail.guias_vistas` guardó la fila a nombre de Felipe con
  `completada_en`. Mi perfil ▸ Demo ▸ Punto de Venta la repite. La consola quedó sin errores.
- `guias:recorrer` con las cuatro guías:
  - Admin, 1440 × 900, claro: ✓, sin una sola escritura.
  - A 375 × 812 en oscuro: ✓ Punto de Venta (cuenta integrante), ✓ Apartados y ✓ Historial (cuenta admin).
  - Capturas miradas una por una.
- El candado: un `<button>Imprimir lista</button>` agregado a propósito en Apartados hizo fallar la prueba, con su archivo y el comando
  para seguir. Se quitó.

## Lo que queda abierto

- ~~Producción~~ **Hecho el 2026-10-07** (Felipe: «pega la migración en producción»). Se pegó el archivo tal cual, por el MCP, en una
  sola transacción. Quedó registrada con la versión del archivo (`20261007180000`) en `supabase_migrations.schema_migrations`.
  Comprobado después:
  - la tabla existe, con RLS encendido y sin políticas;
  - las tres funciones son `security definer`;
  - `anon` no las puede llamar y `authenticated` no lee la tabla directo.
- ~~Las terminales no tienen Mi perfil~~ **Hecho el 2026-10-07** (Felipe: «aplica lo de las terminales en la cabecera»). Una terminal ve
  **«Demo»** en la cabecera, en el lugar de «Actividad» (que una terminal nunca ve) y con su misma forma
  (`components/guias/BotonDemo.tsx`). Abre el mismo selector que el perfil. Una cuenta de persona no lo ve: lo tiene en Mi perfil.
  Verificado con la terminal de ventas de Lima, en escritorio y a 375 px.
- **Las 78 pantallas pendientes,** módulo por módulo con `/guia <módulo>`, cada una con el OK de Felipe.
- El «3 de N» se estima al empezar; si la pantalla tiene menos piezas de las previstas (un rol que no ve algo), termina en «14 de 14»
  aunque haya dicho «de 16».

## Actualización 2026-10-07 (d) — el movimiento rico (Felipe: «lo más sofisticado e interactivo posible, con muchas animaciones»)

Al pedir el resto de los módulos, Felipe pidió que el diseño fuera «lo más sofisticado posible y lo más interactivo, amigable, con
muchas animaciones». Es una excepción a ADR-0136 decidida por él, como la vista rápida o los sellos de Movimientos. Se mantiene **sin
rebote** y todo se apaga con `prefers-reduced-motion`.

- **El cursor fantasma.** Antes de que el piloto toque o escriba, una flecha sale del botón «Siguiente» y viaja (700 ms) hasta la
  pieza. Hace «clic» con una onda roja, o se vuelve un cursor de texto que parpadea mientras escribe. Se dibuja en tinta y crema
  *fijas*, así que se lee sobre cualquier fondo en los dos temas. Así se ve DÓNDE pasa cada cosa antes de que pase.
- **La llegada.** El recorte viaja de pieza en pieza; al llegar sale una onda una sola vez, y un halo respira alrededor mientras la
  guía espera (señal, como el punto que late en «Vencida»).
- **La tarjeta.** El número del paso gira y crece al llegar. Título, texto y nota entran en cascada (60 ms), desde el lado de la pieza
  que explican. El tramo nuevo de la línea de avance se llena de izquierda a derecha. En el primer paso se muestran los atajos ← → Esc.
- **El cierre.** Un visto verde que se dibuja y ocho chispas que salen una vez.
- **La oferta.** Una luz cruza «Ver la demo» una vez al aparecer.

Se corrigió de paso un defecto: en los pasos sin pieza (bienvenida y cierre), el recorte de 0 × 0 px no dibujaba la sombra en Chrome y
la pantalla quedaba sin velo. Ahora es un punto de 2 px.

## Actualización 2026-10-07 (e) — todo el ERP (Felipe: «sigue con los demás módulos hasta que termines con todos»)

Con el OK expreso de Felipe para correr toda la noche, se recorrió el ERP módulo por módulo. Cada tramo lo hizo un agente siguiendo la
skill `/guia`, UNO A LA VEZ en esta misma rama: todos tocan el registro y el mismo servidor de desarrollo. Antes de lanzar el siguiente
tramo revisé cada informe y miré sus capturas.

| Tramo | Guías | Archivo |
|---|---:|---|
| Ventas: Punto de Venta, Apartados, Historial, Comprobantes (piloto) | 4 | `pantallas/vender.ts` |
| Ventas: Emitidos, Por enviar, Proformas, Series, Caja, Historial de caja, Cambios, Devoluciones | 8 | `pantallas/ventas-posventa.ts` |
| Inventario: Existencias, Bajar, Cuadrar, Frescura, Movimientos, Por regularizar, Análisis, Pedidos, Conteo (4), Traslados (3), Recibir | 16 | `pantallas/inventario.ts` |
| Catálogo: Productos (con la vista rápida y su Historial), Editar, Historial, Atributos, Categorías, Familias, Marcas, Nuevo | 8 | `pantallas/catalogo.ts` |
| Compras: Facturas, factura, Notas de crédito, Registrar, Mi parte, Plan, Por pagar, Proveedores y su ficha | 9 | `pantallas/compras.ts` |
| Finanzas: Resumen, Gastos, Cuentas y dinero (4), Reportes (6), Impuestos, Cierre | 14 | `pantallas/finanzas.ts` |
| Producción (el Taller) | 9 | `pantallas/produccion.ts` |
| Inicio (Observatorio, tienda, almacén), Actividad, Buscar, Colaboradores, Comercial (2), Configuración, Global, Rendimiento | 9 | `pantallas/general.ts` |
| Clientes: Fichas y Avisos del club | 2 | `pantallas/clientes.ts` |

**Total: 79 guías, 12 `no-aplica`, `PENDIENTES_HOY = 0`.** Las piezas comunes ganaron una prop opcional `guia` que solo pone el
`data-guia`: `Pestanas`, `SegmentoDeslizante`, `SegmentoEnlaces`, el kit de Finanzas, `SeccionFicha`, el kit de atributos, `ChipEstado`
y el `Segmento` del Observatorio. Fuera de eso, solo se agregaron atributos `data-guia` y algún envoltorio neutro: no cambió cómo se ve
ni cómo funciona ninguna pantalla.

**Defectos del motor encontrados en el camino, ya corregidos:**
1. **`?demo=1` en una ruta interceptada** (el Historial de un producto). El `router.replace` hacía que Next respondiera 500 y
   recargara la página. Ahora la URL se limpia con `history.replaceState`, y el recorredor falla si una guía recorre menos de 2 pasos.
2. **El velo no se pintaba en Finanzas** (y a veces en otras pantallas). Chrome no repintaba la sombra gigante del recorte mientras
   estaba animada. Ahora la sombra es de 100vmax y quieta, el recorte se mueve con `left/top` y el velo entra con el fundido de la capa.
3. **El recorredor:**
   - espera a que el piloto termine antes de avanzar (cortaba las acciones a los 2,3 s);
   - acepta URLs de ejemplo con parámetros (`/buscar?q=…`);
   - informa con ⚠ las pantallas que la base local no puede mostrar (`sinDatos` en `ejemplos.mjs`) en vez de darlas por rotas.

**Sin verificar en el navegador, por falta de datos locales** (escritas y con sus anclas comprobadas por la prueba; no se crearon datos):
- Revisar y Confirmar conteo, y la cara «contar» de un conteo: no hay ningún conteo abierto.
- Compras ▸ Mi parte de la factura: ninguna compra repartida entre tiendas, ni una cuenta que no sea líder con su parte.
- Las piezas de Producción que dependen de órdenes, insumos o facturas: el Taller local está vacío.
- Inicio de Almacén: no hay una cuenta de prueba parada en un almacén.
- Pedidos no atendidos con pedidos, y Análisis con prendas (la base local no las lee).

**Un incidente durante la obra.** Un agente cortó un comando colgado con `pkill -f cat`, y eso cerró Docker Desktop unos 3 minutos: la
base local compartida quedó caída en esa ventana. Se levantó de nuevo y se comprobó que la base estaba sana. No hubo escrituras. Desde
entonces las instrucciones de cada agente prohíben `pkill`, `killall` y `kill` por patrón.

## Actualización 2026-10-08 — una corrección honesta sobre el «velo que no se pintaba»

El arreglo 2 de la actualización (e) partió de un diagnóstico equivocado. En Finanzas el velo **sí estaba**: medido después píxel a
píxel, fuera del recorte la pantalla da ~100 (en claro), contra ~240 sin velo. Las capturas vistas en miniatura parecían claras y se
leyeron mal; un agente repitió la misma lectura con el cajón de Existencias, y también estaba oscurecido. El cambio que se hizo entonces
no hace daño, y el velo quedó además en un **SVG con un agujero de relleno par-impar**, que el motor lleva de pieza en pieza cuadro a
cuadro: es más simple que la sombra gigante de una caja y no depende de cómo Chrome pinte las capas. Desde ahora, un «sin velo» se
comprueba midiendo un píxel, no a ojo.

En la segunda vuelta («sigue con todos los módulos del sistema entero», Felipe 2026-10-08) cada tramo mide la cobertura en vivo
(`guias:recorrer --cobertura`: qué controles de la pantalla quedaron dentro de algún recorte) y profundiza hasta que lo que queda sin
encender sea solo repetición. También recorre las vistas por parámetro de la misma ruta y abre los modales que no guardan. Además:
- **La regla se endureció:** «Anotar que no había» guardaba y no estaba prohibido; se sumaron 15 verbos (anotar, pedir, unir,
  reintentar…).
- **`aria-haspopup`:** un botón que solo abre una ventana lo declara y se puede tocar.
- **`prepararSoloAlAvanzar`:** un `preparar` que no corre al volver con ←.
- **El recorredor:** espera el `demostrar` y falla si la guía pide un toque que el motor niega.

### Resultado de la segunda vuelta (2026-10-08/09)

Siete tramos, uno a la vez, con la cobertura medida en vivo antes y después. Lo que queda sin encender es repetición (la talla 2 de
una tarjeta, la fila 2 de una lista) o un botón que guarda y que solo se explica.

| Tramo | Lo más importante que sumó |
|---|---|
| Ventas | Personalizado, Atajos y Filtros del Historial; el paso 3 de un cambio; los filtros del historial de cierres; botones de cada comprobante |
| Inventario | Filtros y vistas de Existencias (tabla, por talla), toda la pestaña Pérdidas, «Ver todo lo recibido», el detalle de Frescura |
| Catálogo | Las seis pestañas de Atributos (con la ficha de un color y de un tejido, Temporadas y sus vistas), los modales de Editar producto |
| Compras | Las ventanas de la factura (faltante, reasignar, pago), el alta de proveedor, Registrar nota, la ventana de pago de Por pagar |
| Finanzas | Registrar gasto y movimiento completos, los deslizadores de Escenarios, el mes en curso de Impuestos, el Balance por tienda |
| Producción | Nueva orden con ejemplo y costo por prenda en vivo, medios de pago al contado, estados vacíos que dicen qué hacer primero |
| General | Las cuatro caras de Inicio (Observatorio, tienda, almacén, rol corto), terminales en Colaboradores, ventanas de Configuración |

**Corrida completa al cierre:** 76 ✓, 0 rotas, 3 ⚠ sin datos locales (Revisar y Confirmar conteo, Mi parte de la factura).

**El motor ganó en el camino:**
- **Un `?demo=1` que vuelve por un enlace no reinicia la guía.**
- **Toque «si está»:** `{ tipo: "clic", ancla, siEsta: true }` no espera ni avisa si la pieza no está.
- **El escáner lee anclas dentro de `guia={…}`.**
- **El recorredor mide la cobertura** (`--cobertura`).

## Actualización 2026-10-09 — se ofrece sola solo en las entradas del menú (Felipe)

Con 79 guías, «una vez por persona y por pantalla» eran hasta 79 ofertas por persona. Felipe tomó la recomendación: la demo se
**ofrece sola solo en las pantallas que son una entrada del menú de esa persona** (`esEntradaDelMenu`, con su prueba; las rutas
salen del mismo `menuPara` del lateral). Una pantalla interna (una factura, editar un producto, un conteo, Series) no se ofrece sola.
Su demo queda a un toque: el selector «Demo» muestra arriba **«Esta pantalla»** cuando la pantalla abierta tiene guía. Verificado con
la terminal de ventas en Comprobantes ▸ Series: sin oferta, y «Esta pantalla» arranca su guía.

Pendiente de la tienda (Felipe tomó la recomendación del punto 2): las pantallas sin datos locales (Revisar y Confirmar conteo, Mi
parte de la factura, Producción con datos, Inicio de Almacén) se verifican después de fusionar, con datos reales, repitiendo su demo
desde «Demo ▸ Esta pantalla».

## Actualización 2026-10-12 — el foco viaja sin cortes

Felipe notó que el foco, al pasar de un campo a otro, «va entrecortado». Medido cuadro a cuadro en Existencias:

- **Tres motores para lo mismo.** El agujero del velo viajaba en JS, el anillo con transiciones CSS de `left/top` y la tarjeta
  con otra transición de `transform`. En cada cuadro de un desplazamiento la medida cambiaba, las dos transiciones se
  reiniciaban y quedaban atrás del agujero, a saltos. Además cada cuadro redibujaba la guía entera en React.
- **El desplazamiento se cortaba.** Tras `scrollIntoView` suave se esperaban 320 ms fijos; si el navegador seguía desplazando,
  un respaldo saltaba de golpe al destino.
- **Arranque brusco.** El suavizado exponencial salía a toda velocidad: el anillo saltaba hasta 98 px en el primer cuadro.

Ahora hay un solo `requestAnimationFrame` (`GuiaInteractiva`) que escribe directo en el DOM el camino del velo, el anillo, la
onda de llegada y la tarjeta. Cada medida viaja con un resorte de amortiguación crítica (`resorte`, ω = 13: el 95 % en ~0,36 s,
sin pasarse ni rebotar, ADR-0136), con el tiempo real de cada cuadro. Si la pieza es la misma y se mueve (la página o la hoja
se desplazan, un modal termina de entrar), el agujero y la tarjeta van pegados a ella; el resorte queda solo para el viaje de
una pieza a otra. La tarjeta cambia de texto cuando la pieza llegó y quedó quieta (`hastaQueQuieta`: 4 cuadros iguales, tope
1,2 s), no a los 320 ms. El anillo y la tarjeta ya no tienen transición CSS de posición.

## Actualización 2026-11-18 — un pliegue se abre o se cierra solo si hace falta

Campañas y ofertas e Insignias abren el globo del «?» de la cabecera en «¿Insignia, campaña u oferta?»: el mapa vive adentro. El
globo es un pliegue (`AyudaCabecera`, `aria-expanded`, `role="note"`): el mismo toque lo abre y lo cierra, y el Escape del piloto
no lo ve porque solo sale si hay un diálogo abierto. Un toque a ciegas alternaba: al volver con ← el globo quedaba abierto sobre el
paso anterior, y al avanzar de nuevo el paso que lo abría lo cerraba (y se saltaba, porque su pieza vive en el globo).

- **El toque mira el estado:** `{ tipo: "clic", ancla, para: "abrir" | "cerrar" }`. La regla pura es `toqueDelPliegue`
  (`lib/guias/reglas.ts`, con su prueba): «abrir» no toca un pliegue abierto y «cerrar» no toca uno cerrado, así que correrlo dos
  veces deja lo mismo que una. Un control sin `aria-expanded` no se toca a ciegas: el paso lo avisa y el recorredor lo marca.
- **«Cerrar» no espera:** si la pieza no está a la vista no hay nada que cerrar. Tampoco cuenta como algo que abre: no alarga la
  espera del paso siguiente ni el total estimado.
- **Descarté que el Escape del piloto cierre el globo:** el Escape llega a todo el documento, y fuera de un diálogo puede querer
  decir otra cosa (borrar una búsqueda). Además no resolvía abrir sin cerrar.
- **En las dos guías:** «Vale en todas partes» y el paso que sigue al mapa lo cierran, el mapa lo abre y `alSalir` lo cierra. Reemplaza
  al segundo toque con `prepararSoloAlAvanzar` que el PR #1942 le había puesto a «Cómo se ven en la tienda web».

## Actualización 2026-11-18 (b) — los demás pliegues dejan `prepararSoloAlAvanzar`

De los 43 pasos con `prepararSoloAlAvanzar`, los que tocaban un pliegue (algo que abre y cierra con el mismo toque) pasaron a `para`:
las secciones «Producto» y «Fotos» de Editar producto, «¿Cómo se lee esto?» de Frescura, «Cambios de meta» de Rendimiento, «Cómo se
calcula todo esto» del Panel comercial y de Calidad, la fila de un gasto y el día del ritmo en Gastos, los avisos y el Resumen del Plan
de campaña y el panel de filtros de Existencias. Los demás se quedan como estaban, porque no son pliegues: abren una hoja (que el motor
ya cierra al volver), eligen una pestaña o marcan una casilla.

- **El control del pliegue es el que lo dice:** dentro del ancla, el que lleva `aria-expanded`, o el `<summary>` de un `<details>`, que
  se lee por su `open` (el navegador no le pone `aria-expanded`, y ponérselo a mano se desfasaría). Antes era el primer botón del ancla:
  en los avisos del Plan, con algo urgente, era la línea que asoma y no el ícono.
- **Cada paso pide lo que necesita:** el de antes de abrir cierra, el que abre abre, el siguiente cierra y `alSalir` cierra. Como el
  toque es idempotente, un paso que vive dentro del pliegue puede pedir «abrir» también (las cifras del Resumen, el plazo de los
  avisos, «Por talla» en Existencias): al volver con ←, el motor cierra los diálogos y ese paso los reabre en vez de saltarse.
- **Al volver, también corren los cierres de los pasos saltados:** «atrás» salta directo al último paso que se mostró, y los de entre
  medio (los opcionales que se saltaron al avanzar) no corren su `preparar`. En Rendimiento sin meta, «¿Cuadran las metas?», que cierra
  «Cambios de meta», se salta, y el `<details>` quedaba abierto sobre todos los pasos de atrás. Ahora el motor corre, antes del paso de
  destino, los `para: "cerrar"` de esos pasos (`cierresAlVolver`, con su prueba). Un cierre solo esconde y es idempotente: correrlo de
  más no desarma nada.
- **La nota de `<Linea>` que abre algo lo dice:** `NotaLinea.abierta` sale como `aria-expanded` (el día del ritmo de Gastos). Sirve al
  lector de pantalla y a la guía.
- **Un ancla en algo que se esconde montado existe solo mientras se ve:** la barra de cambios de Editar producto (`BarraFija`) baja fuera
  de la pantalla con `inert`, y el motor la daba por visible: «Revisar y guardar» encendía un hueco al pie. Su botón lleva el ancla solo
  con la barra a la vista. (El motor no mira `inert`: también lo usa el ticket de Vender en pausa, que sí se ve.)
- **Existencias y Recibir ya no cambian de ancla según el estado:** su botón «Filtros» llevaba un ancla para abierto y otra para cerrado
  (`existencias.filtros-abrir` / `-cerrar`, `recepcion.filtros` / `-cerrar`) para que cerrar no reabriera. En Recibir eso hacía saltar
  «Los filtros, en un botón» al volver: su ancla no existía con el panel abierto. Ahora cada guía toca un ancla única con `para`. En el celular el botón de la cabecera dice siempre
  «cerrado»: la hoja lo tapa mientras está abierta, y al volver la guía la cierra primero. Por eso los pasos que viven en esa hoja no
  piden «abrir».

## Actualización 2026-11-18 (c) — al volver con ←, la guía reabre lo que el paso necesita

Al volver, el motor cierra las hojas que la guía abrió después del paso de destino, y salta directo al último paso que se mostró. Un paso
que vive dentro de una hoja (o en otra pestaña, o en una vista que eligió un paso de más adelante) y no la abre él mismo se saltaba, y la
guía caía varios pasos más atrás: en Existencias, desde «Colgar varias de una vez» hasta antes de abrir la ficha; en Gastos, desde «Fijos
del mes» hasta «Cuatro listas». Visto con una ida y vuelta (avanzar, volver al principio, avanzar otra vez) en 15 guías.

- **El motor reabre en cadena:** al volver, si a un paso le falta su pieza (y no prepara nada), o si prepara pero lo primero que toca ya no
  está, repite el `preparar` del último paso de antes que tenía uno (`fuenteAlVolver`, con su prueba). Si lo que ese `preparar` toca
  tampoco está (la ficha de Existencias se abre desde el menú «Más»; «Clasificar un egreso», desde su pestaña), sigue hacia atrás desde
  ahí, hasta 4 niveles. Un toque cuya pieza no está y que nada acaba de abrir se salta sin esperar. Si aun así el paso se salta, lo que se
  abrió para él se cierra.
- **Solo al volver y solo si falta algo:** al avanzar no cambia nada, y un paso con su pieza a la vista no toca nada.
- **Lo que vive en una pestaña o una vista la elige:** «Buscar y filtrar» y «El detalle de un gasto» de Gastos eligen la pestaña «Gastos»,
  «En mi plan» del Calendario elige «Lista», «Cambiar varias de una vez» de Editar producto elige «Precios», y «Busca una prenda» de
  Existencias vuelve a las tarjetas con la × de «Vista: …» si está. Elegir lo que ya está elegido no cambia nada, así que al avanzar es igual que antes.
- **Se va `prepararSoloAlAvanzar`:** los 26 pasos que lo usaban dejaron de necesitarlo, y la bandera salió del motor y de los tipos.
  Casi todos abrían una hoja o un cajón (Mi plata, Calendario, Looks, Probador, Tráfico, el modelo de Vitrina), elegían una pestaña o
  cerraban con Escape: repetirlo al volver es justo lo que hace falta. La casilla de elegir un modelo en Vitrina, que sí alterna, se toca
  con `para: "marcar"` (y `"desmarcar"`), que lee si está marcada como `para` lee `aria-expanded`. La × de «Vista: Tabla» de Existencias,
  que solo existe con la tabla puesta, pasa a `siEsta`. Desde ahora **todo `preparar` tiene que poder repetirse**.
- **Lo que depende de un `demostrar` lo pide el paso:** al volver, la hoja se reabre vacía. «¿Qué papel te dieron?» de Mi plata elige en
  qué se gastó, y «Qué le pasa a cada uno» de Vitrina marca la casilla antes de abrir su hoja.
- **Descarté** que el motor guarde una foto de la pantalla en cada paso y la restaure al volver: no hay forma de saber qué tocó la
  persona entre medio, y restaurar a ciegas podría desarmar algo suyo. Repetir el `preparar` es lo mismo que ya hace al avanzar.

## Actualización 2026-11-18 (d) — al volver, el motor rehace lo que cada paso dejó: su `demostrar` incluido

La ida y vuelta en las 122 guías (`guias:recorrer -- --ida-y-vuelta`, PR #1955) dejó 32 que fallan, y dos causas eran del motor: la
cadena de (c) tomaba como fuente el paso más cercano con `preparar` aunque ese `preparar` solo cerrara (Escape) o vaciara un buscador, y
ahí se cortaba (Productos, Configuración, Devoluciones, Producción ▸ Proveedores, Colaboradores, Análisis, Recibir); y lo que abrió un
`demostrar` no se repetía al volver (Compras, Inicio, Configuración, Flujo de caja, Vender).

- **La fuente es el último paso que dejó algo que sigue abierto** (`fuenteAlVolver`, con su prueba): lo que deja un paso es su `preparar`
  y su `demostrar`; un paso que solo cierra o vacía no deja nada y se salta; lo que un paso de después deshizo (vaciar ese buscador,
  `para: "cerrar"` ese pliegue) tampoco cuenta.
- **Lo que un Escape cerró lo sabe el motor, no el texto de la guía.** Al avanzar, el motor anota cuántas hojas había abiertas al empezar
  cada paso y si su toque salió bien (`MemoriaDeIda`). Si entre la fuente y el paso hubo menos hojas que las que la fuente dejó, lo que
  abrió ya se cerró y no es la fuente. Contar los Escape del texto se equivocaba: un Escape sin hoja abierta no cierra nada (Devoluciones
  pide dos seguidos con una sola hoja) y una pestaña no se cierra con Escape. No es la «foto de la pantalla» que (c) descartó: son dos
  datos por paso, y rehacer sigue siendo repetir lo que la guía hizo, nunca restaurar algo de la persona.
- **El `demostrar` se repite al volver** (decisión de esta actualización, que reemplaza el «lo que depende de un `demostrar` lo pide el
  paso» de (c)). La guía cuenta una historia —«mira, la abrimos» y el paso siguiente explica lo de adentro—, y 78 pasos tienen su
  `demostrar` (42 tocan algo, 37 escriben un ejemplo). Pedirle a cada uno que repita en el `preparar` del paso siguiente lo que abrió
  su `demostrar` duplicaba el toque al avanzar (un pliegue que alterna se cerraba, una hoja se tocaba dos veces) y partía un gesto en dos
  pasos; y cada guía nueva tendría que acordarse. El motor sabe qué deja un paso, así que lo rehace él. También al volver al paso mismo:
  «Una tasa nueva» queda con su hoja abierta, como la dejó la persona. Desde ahora **todo `demostrar` tiene que poder repetirse**, como
  todo `preparar`: un toque que alterna (un pliegue, una casilla) lleva `para` (Flujo de caja: «¿Y si…?», «Pasar un pago», «Un gasto nuevo»).
- **Al repetir, un toque no cierra ni desmarca** (`sinAlternar`): un pliegue abierto, una casilla marcada o un botón apretado se dejan
  como están. Una pestaña elegida sí se toca: no alterna y vuelve a su vista principal.
- **Todas las piezas de la fuente:** si falta cualquiera de las que toca (no solo la primera), se rehace antes lo de atrás. «Ritmo,
  productos, equipo, stock» de Inicio toca el período, que siempre está, y la pestaña de la tienda que se acercó antes.
- **Entre la fuente y el paso:** después de repetir la fuente, corren los «vaciar» y los cierres de los pasos de entre medio
  (`limpiezasEntre`): Colaboradores repetía la búsqueda que «El equipo, por sede» había vaciado, y la ficha no encontraba su fila.
- **Tres detalles del piloto.** Una pestaña con `href` navega: el piloto espera la URL nueva y que se vaya la silueta de carga
  (`[data-esqueleto-pantalla]`) antes del toque siguiente (`destinoDeNavegacion`; Atributos ▸ «Su foto o su dibujo» ya elige «Tejidos»
  antes de tocar la tarjeta), y la pieza de ese paso se espera más. Al rehacer, un toque «si está»
  espera un momento a su pieza, que todavía entra (la píldora «Costo» de la página «Historial»). Y al volver, si la pieza del paso ya está
  a la vista, no se rehace nada y un toque de su `preparar` cuya pieza no está se salta sin esperar ni avisar: «Ver todo lo recibido» no
  existe dentro de «Todo lo recibido», y rehacer la cadena sacaba a la guía de ahí.
- **Lo que era de la guía**, una línea cada uno: Productos vuelve a la Grilla en «Grilla o Tabla» y abre las variantes con `para`;
  Vender abre el catálogo del celular con `para` y cierra la hoja de la prenda en «¿De quién sale?» (en el celular nadie la cerraba y
  tapaba «Apartados»);
  Atributos vuelve a las nueve temporadas con su «Volver» (`siEsta`); Análisis elige «Hoy»; Recibir vuelve de «Todo lo recibido» y elige «Terminados», donde vive ese botón;
  Compras abre y cierra los filtros con `para`; Devoluciones elige «Compras»; Colaboradores, «Equipo»; Producción ▸ Proveedores,
  «Proveedores».
- **Descarté** que cada guía pida en su `preparar` lo que abrió un `demostrar` (arriba), y contar los Escape del texto de la guía (arriba).

## Actualización 2026-12-22 — la oferta de la primera vez no tapa

**El problema.** La oferta («Primera vez aquí: ¿Te mostramos …?») flota abajo a la derecha hasta que la persona responde. En Finanzas ▸ Dinero,
a 1440 × 900, tapaba la punta de la barra de abajo («Cuadrar con el banco») y, con la página al fondo, los chips «Sin cuenta» y «Ver todas con
filtros» quedaban debajo sin forma de sacarlos: la página no dejaba aire al final. A 375 px pasaba lo mismo y además pisaba la insignia de la
estación de impresión. Lo encontró la auditoría del chip en oscuro (`docs/milimetro/auditorias/2026-12-21-chip-en-oscuro-sobre-vidrio.md`).

**Lo decidido.** La oferta no cambia de cara ni de lugar, y no se cierra sola (se ofrece una sola vez: cerrarla por su cuenta la perdería).
Hace dos cosas: se apoya encima de lo que ya flota abajo en su columna (la barra de Finanzas, la isla del celular, la insignia de una
estación), y mientras está abierta la pantalla deja al final el alto que ella ocupa, con la reserva del foco para el teclado (WCAG 2.4.11),
como ya hacía la barra de Finanzas. Las cuentas son puras (`flotaAbajo`, `pisoDeLaOferta`, `reservaDeLaOferta`, `lib/guias/reglas.ts`, con su
prueba); las mide `components/guias/useOfertaSinTapar.ts` y las lee `estilos/guias.css`. Al responder, el aire se va sin que la página salte
(`<PaginaEstable>`). Medido en Finanzas ▸ Dinero: con la página al fondo, de 6 cosas tapadas a ninguna en 1440 y de 8 a ninguna en 375.
Detalle: `docs/milimetro/auditorias/2026-12-22-guia-oferta-no-tapa.md`.

