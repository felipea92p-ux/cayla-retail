# ADR-0750 · Etiquetas desde Windows: el ayudante local de la Mac, también en la computadora del almacén

- **Fecha:** 2026-12-21 · **Estado:** construido en la rama `claude/estacion-etiquetas-pestana-visible`. Web y dos scripts por
  computadora. **Sin migración.**
- **Pedido:** Felipe, 2026-12-21, después de que una tanda pedida desde el celular quedara trabada en la pestaña de atrás del almacén de
  Tienda TRU: «hagamos lo del ayudante para que sea mucho más práctico».
- **Complementa:** ADR-0304 (el ayudante de la Mac: este es el mismo, con el mismo contrato), ADR-0670 (la estación de impresión y la cola
  de etiquetas del almacén) y ADR-0180 (la etiqueta de 62 × 40,1 mm y la guía de impresión).

## Qué pasaba

La computadora del almacén de Trujillo es Windows e imprime en una Brother QL-1110NWB. Las etiquetas y los rótulos salían por
`window.print()` del Chrome de siempre abierto con `--kiosk-printing`, y la estación de etiquetas (ADR-0670) solo se encendía si alguien
abría el ERP una vez con `?ventana=etiquetas`.

El 2026-12-21 el celular mandó dos tandas y no salió nada. Primero faltaba abrir el ERP con `?ventana=etiquetas`. Después, con el ERP en
dos pestañas, la de atrás se quedó con una tanda «tomada» sin imprimirla: **Chrome deja en espera el `window.print()` de una pestaña
que no se ve** y le congela el JavaScript hasta que alguien la mira (ADR-0670, «Se rompe si» 6). El arreglo de esa misma rama
(`puedeImprimirAhora`: en Windows solo imprime la pestaña que se ve) evitó la tanda perdida, pero dejó una regla que nadie recuerda en
un almacén: el ERP a la vista, nunca minimizado y en una sola pestaña. En la Mac eso nunca pasó: allá imprime el ayudante por HTTP, y a
un `fetch` no le importa qué pestaña se ve.

## Decidí

DECIDÍ: en Windows, las etiquetas y los rótulos también van por un **ayudante local**, el mismo de la Mac con **el mismo contrato**.

1. **Mismo contrato y puerto que el de la Mac (ADR-0304).** Escucha solo en `127.0.0.1:9631`. `GET /estado` contesta
   `{"ok":true,"version":1,"sistema":"windows","chrome":…,"impresora":…,"ticketera":false}`, y `POST /imprimir` recibe la hoja de
   etiquetas en HTML, armada por `documentoParaAyudante` (`lib/mac-etiquetas.ts`). Las reglas de seguridad son las mismas: el `Origin`
   del ERP, el `Host` local, el prefijo exacto con la CSP que apaga JavaScript, 2 MB como máximo y un perfil de Chrome desechable. La web
   no distingue un ayudante del otro, salvo por `sistema`.
2. **PowerShell 5.1, que viene con Windows**, sin administrador y sin instalar programas de afuera:
   - `public/windows-etiquetas/servidor.ps1` pasa la hoja a PDF con **el Chrome de la PC (o Edge) sin ventana**: el mismo motor y el
     mismo `@page etiqueta-precio` que la pantalla, como en la Mac.
   - Manda el PDF a la Brother **sin diálogo**: el lector de PDF de Windows (`Windows.Data.Pdf`) dibuja cada página y `System.Drawing`
     la imprime con **el papel calibrado del driver** (62 × 40,1 mm, la Longitud 40.1 del paso 2 de la guía). Sale una etiqueta por
     corte.
   - `servidor.ps1 -Prueba` imprime una etiqueta de muestra por el mismo camino, para probar la Brother sin pasar por el ERP:
     `powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\CAYLA\ayudante\servidor.ps1" -Prueba`.
   - Los dos `.ps1` van solo en ASCII: Windows PowerShell 5.1 lee un archivo sin BOM como ANSI, y ahí una tilde o una raya en UTF-8
     puede volverse una comilla que corta el texto.
3. **Se instala con una línea, sin administrador.** En PowerShell (Inicio, escribir «PowerShell», abrir):
   `irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1 | iex`. El instalador:
   - copia el ayudante a `%LOCALAPPDATA%\CAYLA\ayudante\`, con `impresora.txt` (opcional, para nombrar otra impresora) y
     `ayudante.log`;
   - deja el acceso directo **«CAYLA ayudante de etiquetas»** en la carpeta Inicio de Windows, para que arranque al iniciar sesión;
   - lo arranca al terminar y le pregunta `/estado`: dice si falta Chrome o la Brother. Pegar la línea otra vez lo actualiza.

   Para que la línea funcione, `proxy.ts` deja bajar `windows-etiquetas/` sin sesión (como `mac-etiquetas/`) y `next.config.ts` lo
   sirve como `text/plain; charset=utf-8`: un `.ps1` salía como `application/octet-stream`.

   Se quita con `& ([scriptblock]::Create((irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1))) quitar`
   (`irm … | iex` no deja pasarle un argumento al script). Las dos líneas viven en `lib/windows-etiquetas.ts`; la de instalar está en la
   guía de impresión, pestaña Windows, paso 3, con su botón Copiar.
4. **La web pregunta igual que en la Mac.** En una Windows de escritorio pregunta `GET /estado`. Con el ayudante listo:
   - Etiquetas de precio, Rótulos y Recibir imprimen sin diálogo;
   - la estación de etiquetas se enciende sola, sin `?ventana=etiquetas` ni `--kiosk-printing`;
   - imprime desde cualquier pestaña, aunque no se vea o esté minimizada. Chrome revisa más lento en una pestaña de atrás: hasta 1 min.

   En Windows, el marco del ERP le pregunta al ayudante solo después de que una pantalla que imprime etiquetas lo vio listo (la marca
   `cayla-ayudante-windows`, `recordarAyudanteListo` en `lib/ayudante-de-boletas.ts`): así Chrome no le pide «acceso a la red local» a
   cada caja y oficina con Windows. Sin ayudante, todo sigue igual que hoy.
5. **Las boletas no cambian:** en Windows siguen por `--kiosk-printing` (ADR-0670). El ayudante de Windows no imprime boletas
   (`"ticketera":false`).

DESCARTÉ:
- **(a) Una app de Electron.** Pesa unos 100 MB y, sin firma, Windows la frena con «Windows protegió tu PC». Firmarla es un certificado
  que se paga y se renueva.
- **(b) SumatraPDF u otro programa de terceros en la PC.** Es otro programa que bajar, actualizar y cuidar en cada sede. Windows ya
  trae con qué leer el PDF y con qué imprimirlo.
- **(c) Una ventana de Chrome solo para la estación, con banderas contra la oclusión.** Igual falla minimizada: Chrome sigue dejando en
  espera el `print()` de una ventana que no se ve.
- **(d) Dejar todo en `--kiosk-printing`.** Falla con la pestaña de atrás, que fue lo que pasó el 2026-12-21.

SE ROMPE SI:
- **El driver de la Brother no toma el papel calibrado.** La etiqueta sale larga o chica. Lo dicen `servidor.ps1 -Prueba` y
  `ayudante.log`; se arregla en las preferencias de la Brother (guía de impresión, pasos 1 y 2).
- **Chrome pide «acceso a la red local» la primera vez.** Una página pública que le habla a `127.0.0.1` lo pide: se elige Permitir una
  vez por computadora. Si se elige Bloquear, se cambia en el candado de la barra de direcciones.
- **Nadie abrió Etiquetas de precio en esa computadora después de instalarlo.** El marco no le pregunta al ayudante y la estación no
  se enciende. Por eso el paso 3 de la guía termina en «recarga esta página» y la operación pide abrir Etiquetas de precio una vez.
- **La computadora está apagada o sin sesión.** El acceso directo arranca el ayudante al iniciar sesión. Mientras tanto, la tanda espera
  en la cola hasta 24 h y sale al volver (ADR-0670).
- **Se cambia el puerto, el prefijo, el dominio o los orígenes en un solo lado.** Están repetidos en la web, en `servidor.sh` y en los
  `.ps1`. Lo vigila `lib/windows-etiquetas.test.ts`, que además exige que la línea de instalar apunte a un archivo que existe y que
  `proxy.ts` deje bajar `windows-etiquetas/` sin sesión: redirigido al login, PowerShell recibiría la pantalla de entrar.
- **El ERP queda en una pestaña de atrás.** Ya no se traba, pero Chrome frena el reloj de una pestaña que no se ve: la estación revisa
  cada 1 min en vez de cada 5 s.

## Verificado

- **El ayudante (`node scripts/windows-etiquetas/servidor.prueba.mjs`, con PowerShell 7 en una Mac y una impresora falsa):** 19
  comprobaciones en verde.
  - Los dos `.ps1` pasan el analizador de PowerShell, no usan nada que Windows PowerShell 5.1 no entienda y son solo ASCII. Un archivo
    armado para fallar prueba que el revisor lo marca.
  - `/estado` con la forma del contrato; CORS y `Access-Control-Allow-Private-Network` solo para el ERP (también `retail.cayla.pe` y
    `origenes.txt` guardado por el Bloc de notas); 403 a otro origen, a un POST sin `Origin` y a otro `Host`; 400 sin el prefijo y a
    `?tipo=ticket`; 413 vacío o de más de 2 MB; 404 a lo que no existe.
  - 3 etiquetas dan un PDF de 3 páginas de 62,1 × 40,2 mm, y el `<script>` del documento no corre. Controles: sin la CSP sale 1 página;
    sin la revisión del `Host`, otro nombre recibe 200.
  - Una segunda instancia con el puerto tomado sale en silencio; el log rota y nunca guarda el documento; `-Prueba` arma su etiqueta.
  - `irm … | iex` y la forma con `quitar` corren contra `next dev`, que sirve los `.ps1` como texto y sin pedir sesión.
- **La web (vitest, 92 pruebas en 6 archivos):** la regla de qué equipo pregunta (Mac, Windows de escritorio; nunca un celular, una tablet
  ni un iPad en modo escritorio), la marca de Windows (se pone con «listo», no la borra un tope de espera, la borran 5 min sin conexión o una
  respuesta ajena), que el ayudante de Windows nunca imprime boletas y que la estación se enciende con él sin la ventana marcada.
- **En el navegador, con el ayudante de Windows simulado en la página** (user agent de Windows, `fetch` a `127.0.0.1:9631` respondido por
  la página):
  - Etiquetas de precio manda la hoja al ayudante y no llama a `window.print`.
  - Con la pestaña forzada a «oculta», la estación toma una tanda de la cola local y la imprime por el ayudante: queda `impresa`.
  - Windows sin la marca: el marco no pregunta en 35 s; al abrir Etiquetas se pone la marca y la estación aparece sin recargar.
  - Android no pregunta nunca. Windows sin ayudante sigue como antes (diálogo, la forma A/B, sin textos de Mac).
- **La Guía de impresión ▸ Windows**, paso 3, vista en el navegador: la línea de PowerShell con su botón Copiar.
- **Todo junto:** las 1038 suites de `vitest` de la web en verde (170 508 pruebas), `tsc` y `eslint` de lo tocado.
- **Falta, en la PC del almacén de Trujillo:** que Windows PowerShell 5.1 lo corra de verdad, el lector de PDF de Windows, el papel que
  toma el driver de la Brother y el corte por etiqueta (`servidor.ps1 -Prueba` y la línea `papel …` de `ayudante.log`), que arranque solo
  al iniciar sesión, y una tanda desde el celular con el ERP minimizado. Y después de publicar, que Vercel sirva los `.ps1` como
  `text/plain` (`curl -sI https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1`).

## Actualización 2026-12-21 (b): la primera prueba en Trujillo, la cola, el papel y la hoja escondida

Felipe instaló el ayudante en la PC del almacén y la Brother rechazó lo que le llegó. Su `ayudante.log` y la lista de papeles del driver
dijeron por qué, y eran dos cosas:

1. **La cola equivocada.** Windows tenía dos colas de la misma Brother: «Brother QL-1110NWB», la calibrada, con papel por defecto «62mm»
   de 62 × 40,1, y «Brother QL-1110NWB (Copiar 1)», con papel por defecto de 103 × 164 mm. El ayudante tomaba la primera cuyo nombre
   decía «Brother QL», que era la copia, y le mandaba una hoja de 103 × 164 a un rollo de 62 mm.
   **Ahora** elige, entre las Brother, la que ya tiene por defecto un papel de la medida de la etiqueta (62 × 40,1, en cualquier sentido,
   con 2 mm de holgura). Si ninguna lo tiene, la que al menos conoce ese papel; y si empatan, la de nombre más corto, que es la original.
   Además el papel ya no se hereda: se usa el de por defecto si calza y, si no, el papel de la cola que mide lo de la etiqueta. Si la cola
   no conoce ninguno, no imprime y lo dice. `impresora.txt` sigue mandando sobre todo esto.
2. **La hoja escondida.** La hoja de la estación lleva `data-estacion`, y `globals.css` la esconde cuando el `<body>` no trae
   `data-imprime-la-estacion`. Al copiarla para el ayudante, la marca viajaba y el atributo del `<body>` no, así que Chrome sacaba una página
   carta en blanco (215,9 × 279,4 mm, 1 KB). Pasaba igual con el ayudante de la Mac. **Ahora** `imprimirEtiquetasSinCuadro` le quita la
   marca a la copia: en el documento del ayudante es la única hoja.

**Freno nuevo:** el ayudante mide cada página del PDF (su `MediaBox`) antes de imprimir. Si una no mide 62 × 40,1, en cualquier sentido,
no manda nada y responde 500 diciendo la medida que llegó. Una hoja carta ya no gasta rollo ni trabaja a la Brother.

**Verificado:**
- `servidor.prueba.mjs`: 20 comprobaciones. La nueva manda una hoja sin `@page`, recibe 500 con «la hoja llego de 215.9 x 279.4 mm y no de
  62 x 40,1» y nada llega a la impresora.
- Con la hoja real del ERP (Etiquetas de precio con rótulo y los dos CSS del ERP), pasada por este ayudante con la impresora falsa: con
  la marca de la estación, 500 por la carta en blanco; sin la marca, un PDF de 2 páginas de 62,1 × 40,2 mm.
- La elección de cola y de papel usa `System.Drawing` y solo se prueba en Windows. La lista de papeles del driver de Trujillo, la de
  Felipe, tiene «62mm» de 62 × 40,1 y «Tamaño definido por el usuario» de 62 × 40,1: los dos calzan.
- **Falta:** volver a instalar en la PC del almacén (la misma línea) y repetir la etiqueta de prueba y una tanda desde el celular. La
  línea `papel …` del log tiene que decir «Brother QL-1110NWB» (sin «Copiar») y «62mm».
