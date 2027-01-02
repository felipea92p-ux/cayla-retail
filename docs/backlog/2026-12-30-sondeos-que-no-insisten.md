## Los sondeos no insisten (2026-12-30) — rama `claude/sondeos-que-no-insisten`, ADR-0758 (actualización)

Lo que la web hacía mientras la base no respondía. Acompaña a ADR-0786 (ya en `main`), que ataca lo que la tumbó.

### Hecho
- [x] Todo pedido de sondeo se corta a los 10 s (`corteDeSondeo`, `lib/sondeo-suelto.ts`), sin el reintento de supabase-js. Tomar un trabajo de
  impresión no se corta.
- [x] Ninguna pregunta de fondo sale si la anterior no volvió. El stock en vivo, el barrido del piso y el Observatorio usan `sondeoSuelto`.
- [x] La que falla se espacia: el doble cada vez, hasta una por minuto, con desfase al azar. Con el pulso fallando, cada pieza por su cuenta
  con esa regla; la pieza a la que le falla su propia pregunta se lo dice al pulso (`anotar`).
- [x] «No responde» no es «responde que no» (`leerRespuestaDelPulso`): una `fn_pulso` rota ya no deja las pantallas a una pregunta por minuto.
- [x] Un tropiezo de red se recupera al compás siguiente: al pulso se lo prueba a los 5 o 10 s, y después al doble cada vez.
- [x] La pieza del marco (`PreciosEnVivo`, en todas las pantallas) corta su pregunta y le dice al pulso cómo le fue.
- [x] El recordatorio de cierre no le pide nada al servidor con la pestaña oculta.
- [x] La regla (`.claude/rules/sondeos.md`) y su candado (`lib/sondeos-que-no-insisten.test.ts`).
- [x] Probado a 375 px en `/vender`, sin desborde ni errores de página (`docs/capturas/2027-01-02-sondeos-vender-375/`).
- [x] De paso, un defecto que dejó ADR-0786 en el CI: el modo «solo web» corría la prueba del cupo sin `BASE_DESECHABLE=1` y la tanda salía roja
  en todo PR que solo tocara la web. Ahora las que guardan de verdad corren al final y con su marca (`scripts/ci/pruebas-web.mjs`).

### Falta
- [ ] **Un aviso cuando `fn_pulso` responde con un error.** Hoy la pestaña sigue sin pulso y cada pieza sondea por su cuenta, como el día que
  la función no existía: funciona, pero con unas 50 peticiones por minuto por pestaña de Vender (medido: 51) en vez de 18, y nadie se entera. Un aviso a
  Sentry, una vez por pestaña, lo dejaría a la vista.
- [ ] **Saber cuántas veces al día falla un solo latido en una tienda.** No hay registro. Es lo que diría si la primera prueba del pulso (hoy
  al compás siguiente) está bien puesta.
- [ ] **Medir con una caja abierta de verdad y con las dos estaciones de impresión encendidas.** La medición usó una caja de prueba que no deja
  escribir, y las estaciones solo se cubrieron con pruebas: activarlas toma trabajos.
- [ ] **Las esperas que arranca una persona** (el estado de una boleta o de unas etiquetas que pidió, `components/impresion/colaDeLaCaja.ts` y
  `colaDelAlmacen.ts`; la consulta de una guía, `AvisoDeGuias.tsx`) no entran en esta regla: preguntan de a una y terminan solas. No llevan
  corte propio; con ADR-0786 todo pedido del navegador a la base se corta a los 20 s. No se midieron con la base caída.
- [ ] **Al volver la base, los sondeos sueltos (stock, barrido, Observatorio) se enteran cada uno por su lado,** hasta un minuto después. Podrían
  enterarse con el pulso, que ya lo sabe.

### Visto de paso (no es de esta rama)
- [ ] En el celular (375 px), con el aviso de cierre activo, la píldora del recordatorio tapa parte del título «Nueva venta» de Vender. Está igual
  en `main`.
