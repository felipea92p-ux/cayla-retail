/**
 * La tormenta (ADR-0786): su lógica pura. No necesita base ni Docker.
 *
 * Qué cuida: que el guion pida lo que pide la web (las fechas, qué va a la vez y qué espera a qué), que el pool y la fila de reintentos
 * se porten como dice el contrato (orden de llegada, 10 s por una conexión; un reintento a la vez, la espera que crece, 20 s de plazo) y
 * que el veredicto se ponga rojo por cada una de sus razones, y solo por ellas.
 *
 * Correr:  node --test scripts/carga/tormenta.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  REINTENTOS,
  TOPES,
  UMBRALES,
  correrPeticion,
  crearFilaDeReintentos,
  crearTurnos,
  cuentasDeLecturas,
  estadoDe,
  leerArgumentos,
  nucleosDeLaLista,
  percentil,
  resumenDeLlamadas,
  resumenDeTiempos,
  tamanoDeLaEscena,
  tiemposPorPantalla,
  textoDeLaLlamada,
  veredicto,
} from "./tormenta.mjs";
import {
  GUIONES,
  PANTALLAS,
  PESADAS,
  Peticion,
  SEGUNDOS_ENTRE_PANTALLAS,
  fechasDeLaWeb,
  funcionesDelGuion,
  hastaDeLaProvision,
  mesesDelRango,
  repetirGuion,
  sqlDeFuncion,
  teToca,
} from "./tormenta-guion.mjs";

/** Deja correr todo lo que quedó pendiente de promesas ya resueltas. */
const asentar = () => new Promise((resolver) => setImmediate(resolver));

/** Un reloj que solo avanza cuando la prueba lo dice, con sus despertadores. */
function relojFalso() {
  let t = 0;
  const cola = [];
  return {
    ahora: () => t,
    programar(f, ms) {
      const despertador = { en: t + ms, f };
      cola.push(despertador);
      return () => {
        const i = cola.indexOf(despertador);
        if (i >= 0) cola.splice(i, 1);
      };
    },
    /** Cuántos despertadores quedan vivos. */
    pendientes: () => cola.length,
    async avanzar(ms) {
      const hasta = t + ms;
      await asentar();
      for (;;) {
        cola.sort((a, b) => a.en - b.en);
        if (!cola[0] || cola[0].en > hasta) break;
        const { en, f } = cola.shift();
        t = en;
        f();
        await asentar();
      }
      t = hasta;
      await asentar();
    },
  };
}

/** El estado de una promesa sin esperarla: su valor si ya se cumplió, o «pendiente». */
async function mirar(promesa) {
  const pendiente = Symbol("pendiente");
  const valor = await Promise.race([promesa, asentar().then(() => pendiente)]);
  return valor === pendiente ? "pendiente" : valor;
}

// ---------- números ----------

test("los percentiles salen por rango más cercano y no se inventan sin datos", () => {
  const cien = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentil(cien, 0.5), 50);
  assert.equal(percentil(cien, 0.95), 95);
  assert.equal(percentil([7], 0.95), 7);
  assert.equal(percentil([30, 10, 20], 0.5), 20);
  assert.equal(percentil([], 0.5), null);
  assert.deepEqual(resumenDeTiempos([10.4, 20.6, 3000.2]), { n: 3, p50: 21, p95: 3000, max: 3000 });
  assert.deepEqual(resumenDeTiempos([]), { n: 0, p50: null, p95: null, max: null });
});

test("cómo terminó una llamada se lee del SQLSTATE", () => {
  assert.equal(estadoDe("00000"), "bien");
  assert.equal(estadoDe("57014"), "cortada");
  assert.equal(estadoDe("PT429"), "rechazada");
  assert.equal(estadoDe("42501"), "otro");
  assert.equal(estadoDe("08006"), "otro");
});

test("el resumen de llamadas cuenta cada final y no mide lo que no se pidió", () => {
  const r = resumenDeLlamadas([
    { estado: "bien", esperaMs: 0, duracionMs: 100, totalMs: 100 },
    { estado: "cortada", esperaMs: 50, duracionMs: 8000, totalMs: 8050 },
    { estado: "sin_conexion", esperaMs: 10000, duracionMs: 0, totalMs: 10000 },
    { estado: "sin_lugar", esperaMs: 0, duracionMs: 40, totalMs: 20000 },
    { estado: "no_pedida", esperaMs: 0, duracionMs: 0, totalMs: 0 },
  ]);
  assert.equal(r.n, 5);
  assert.deepEqual([r.bien, r.cortada, r.sin_conexion, r.sin_lugar, r.otro, r.no_pedida], [1, 1, 1, 1, 0, 1]);
  assert.equal(r.total.n, 4);
  assert.equal(r.total.max, 20000);
  assert.equal(r.espera.p50, 0);
});

test("las tres cuentas de lecturas que no llegaron: cortadas por tiempo, sin conexión y sin lugar", () => {
  const lectura = (clase, estado, intentos = 1) => ({ clase, estado, intentos });
  const cuentas = cuentasDeLecturas([
    lectura("pesada", "bien"),
    lectura("pesada", "cortada"),
    lectura("pesada", "cortada"),
    lectura("liviana", "cortada"),
    lectura("pesada", "sin_conexion"),
    lectura("control", "sin_conexion"),
    lectura("pesada", "sin_lugar", 14),
    // Rechazada dos veces por el cupo y al tercer intento entró: no es falla.
    lectura("pesada", "bien", 3),
    lectura("pesada", "otro"),
    lectura("liviana", "no_pedida", 0),
    // La venta de control no es una lectura: si falla, lo dice el criterio de los controles.
    lectura("venta", "cortada"),
  ]);
  assert.deepEqual(cuentas, { cortadas: 3, livianasCortadas: 1, sinConexion: 2, sinLugar: 1, entraronTrasRechazo: 1 });
  assert.deepEqual(cuentasDeLecturas([]), { cortadas: 0, livianasCortadas: 0, sinConexion: 0, sinLugar: 0, entraronTrasRechazo: 0 });
});

test("cuánto tardó cada pantalla: el p95 de sus lecturas y, por apertura, de que se abre a que llega la última", () => {
  const lectura = (apertura, pantalla, pedidaMs, totalMs, estado = "bien") => ({ apertura, pantalla, pedidaMs, totalMs, estado });
  const tabla = tiemposPorPantalla([
    // Balance, dos aperturas: la primera se completa en 3 s (abre en 1 000, su última lectura llega en 4 000); la segunda, en 9 s.
    lectura(1, "Balance", 1_000, 100),
    lectura(1, "Balance", 1_100, 2_900),
    lectura(2, "Balance", 5_000, 50),
    lectura(2, "Balance", 5_050, 8_950),
    lectura(2, "Balance", 5_050, 0, "no_pedida"),
    // «Te toca» es otra petición de la misma apertura: va en su propia fila.
    lectura(1, "Te toca", 1_000, 700),
    lectura(1, "Flujo", 20_000, 1_500),
    // Los controles no son de ninguna pantalla.
    { clase: "control", pedidaMs: 0, totalMs: 30_000, estado: "bien" },
  ]);
  assert.deepEqual(tabla, [
    { pantalla: "Balance", aperturas: 2, lecturas: 4, totalP95: 8_950, completaMediana: 3_000, completaMax: 9_000 },
    { pantalla: "Flujo", aperturas: 1, lecturas: 1, totalP95: 1_500, completaMediana: 1_500, completaMax: 1_500 },
    { pantalla: "Te toca", aperturas: 1, lecturas: 1, totalP95: 700, completaMediana: 700, completaMax: 700 },
  ]);
  assert.deepEqual(tiemposPorPantalla([]), []);
});

// ---------- el pool ----------

test("el pool atiende en orden de llegada y presta primero la conexión que más lleva libre", async () => {
  const reloj = relojFalso();
  const pool = crearTurnos(["a", "b"], { esperaMs: TOPES.esperaConexionMs, ...reloj });
  const uno = await pool.tomar();
  const dos = await pool.tomar();
  assert.deepEqual([uno.recurso, dos.recurso, uno.esperaMs], ["a", "b", 0]);
  assert.equal(pool.enUso, 2);
  const tres = pool.tomar();
  const cuatro = pool.tomar();
  assert.equal(pool.enEspera, 2);
  await reloj.avanzar(300);
  pool.soltar("b");
  assert.deepEqual(await tres, { recurso: "b", esperaMs: 300 });
  assert.equal(await mirar(cuatro), "pendiente");
  assert.equal(pool.maximoEnEspera, 2);
  pool.soltar("a");
  assert.equal((await cuatro).recurso, "a");
  // Libres las dos: sale primero la que se soltó antes.
  pool.soltar("b");
  pool.soltar("a");
  assert.equal((await pool.tomar()).recurso, "b");
});

test("quien espera una conexión más de 10 s se queda sin ella, y no le quita el lugar a nadie", async () => {
  const reloj = relojFalso();
  const pool = crearTurnos(["a"], { esperaMs: TOPES.esperaConexionMs, ...reloj });
  await pool.tomar();
  const primero = pool.tomar();
  await reloj.avanzar(4_000);
  const segundo = pool.tomar();
  await reloj.avanzar(5_999);
  assert.equal(await mirar(primero), "pendiente");
  await reloj.avanzar(1);
  assert.deepEqual(await primero, { recurso: null, esperaMs: 10_000 });
  assert.equal(pool.enEspera, 1);
  pool.soltar("a");
  assert.deepEqual(await segundo, { recurso: "a", esperaMs: 6_000 });
  // Su despertador ya no dispara nada.
  await reloj.avanzar(20_000);
  assert.equal(pool.enUso, 1);
});

test("una conexión perdida no vuelve al pool; la que la reemplaza atiende al que esperaba", async () => {
  const pool = crearTurnos(["a"]);
  await pool.tomar();
  const espera = pool.tomar();
  pool.perder();
  assert.equal(pool.enUso, 0);
  assert.equal(await mirar(espera), "pendiente");
  pool.agregar("nueva");
  assert.equal((await espera).recurso, "nueva");
  assert.equal(pool.enUso, 1);
});

// ---------- la fila de reintentos (la misma regla que `apps/web/lib/lectura-ocupada.ts`) ----------

/**
 * La fila con un reloj de mentira y una base que responde cuando la prueba lo dice (o sola, con `automatica`): cada intento queda
 * anotado con su hora. `pedir(nombre)` devuelve cómo va esa lectura: `final` es «pendiente» hasta que termina.
 */
function filaDePrueba({ azar = 0, automatica = null, ...opciones } = {}) {
  const reloj = relojFalso();
  const fila = crearFilaDeReintentos({ ahora: reloj.ahora, programar: reloj.programar, azar: () => azar, ...opciones });
  const intentos = [];
  const respuesta = (estado, detalle) => ({ estado, detalle: detalle ?? (estado === "rechazada" ? "cuenta" : null), sqlstate: estado === "rechazada" ? "PT429" : "00000", esperaMs: 0, duracionMs: 1, ruido: "" });
  const pedir = (nombre) => {
    const pedida = { nombre, final: "pendiente" };
    const intentar = () =>
      new Promise((responder) => {
        const intento = { nombre, cuando: reloj.ahora(), responder: (estado, detalle) => responder(respuesta(estado, detalle)) };
        intentos.push(intento);
        const sola = automatica?.(intento, intentos.length);
        if (sola) intento.responder(...[sola].flat());
      });
    fila.llamar(intentar).then((r) => Object.assign(pedida, { final: r.estado, intentos: r.intentos, detalle: r.detalle, cuando: reloj.ahora() }));
    return pedida;
  };
  const responder = async (i, estado, detalle) => {
    intentos[i].responder(estado, detalle);
    await asentar();
  };
  const nombres = (desde = 0) => intentos.slice(desde).map((i) => i.nombre);
  return { reloj, fila, intentos, pedir, responder, nombres };
}

test("los valores de la regla: 150 a 400 ms, ×1,5, tope de 1 s, 20 s de plazo y 250 ms para dar una prueba por admitida", () => {
  assert.deepEqual(REINTENTOS, { esperaMinMs: 150, esperaMaxMs: 400, crece: 1.5, topeMs: 1_000, plazoMs: 20_000, admitidaTrasMs: 250 });
});

test("una rechazada entra al segundo intento: no insiste en el acto, espera entre 150 y 400 ms", async () => {
  for (const [azar, espera] of [[0, 150], [1, 400], [0.5, 275]]) {
    const { reloj, fila, intentos, pedir, responder } = filaDePrueba({ azar });
    const a = pedir("fn_a");
    assert.equal(intentos.length, 1);
    await responder(0, "rechazada");
    assert.equal(intentos.length, 1);
    await reloj.avanzar(espera - 1);
    assert.equal(intentos.length, 1);
    await reloj.avanzar(1);
    assert.equal(intentos.length, 2);
    assert.equal(a.final, "pendiente");
    await responder(1, "bien");
    assert.deepEqual([a.final, a.intentos], ["bien", 2]);
    assert.deepEqual(fila.foto(), { ocupadas: 1, reintentos: 1, sinLugar: 0, sinRespuesta: 0 });
    assert.equal(reloj.pendientes(), 0);
  }
});

test("tres rechazadas entran en el orden en que llegaron a la fila, y se prueba de a una", async () => {
  const { reloj, fila, pedir, responder, nombres } = filaDePrueba();
  const pedidas = ["fn_a", "fn_b", "fn_c"].map(pedir);
  // La base las rechaza en otro orden del que salieron: manda el orden de llegada A LA FILA.
  for (const i of [1, 0, 2]) await responder(i, "rechazada");
  await reloj.avanzar(150);
  assert.deepEqual(nombres(3), ["fn_b"]);
  // Mientras esa prueba no vuelve (y no lleva 250 ms afuera), nadie más sale.
  await reloj.avanzar(249);
  assert.deepEqual(nombres(3), ["fn_b"]);
  await responder(3, "bien");
  // Terminó una llamada de la petición: la siguiente de la fila sale en el acto, sin esperar.
  assert.deepEqual(nombres(3), ["fn_b", "fn_a"]);
  await responder(4, "bien");
  assert.deepEqual(nombres(3), ["fn_b", "fn_a", "fn_c"]);
  await responder(5, "bien");
  assert.deepEqual(pedidas.map((p) => p.final), ["bien", "bien", "bien"]);
  assert.deepEqual(fila.foto(), { ocupadas: 3, reintentos: 3, sinLugar: 0, sinRespuesta: 0 });
  assert.equal(reloj.pendientes(), 0);
});

test("una sola PRUEBA a la vez: la que no vuelve en 250 ms se da por admitida, deja libre el turno de prueba y se prueba la siguiente", async () => {
  // La base deja pasar 2 por cuenta: con un solo reintento en vuelo, la pantalla avanzaría de a una y desperdiciaría un lugar.
  const { reloj, fila, pedir, responder, nombres } = filaDePrueba();
  const pedidas = ["fn_a", "fn_b", "fn_c"].map(pedir);
  for (const i of [0, 1, 2]) await responder(i, "rechazada");
  await reloj.avanzar(150);
  assert.deepEqual(nombres(3), ["fn_a"]); // la base no la rechaza: la está atendiendo
  await reloj.avanzar(249);
  assert.deepEqual(nombres(3), ["fn_a"]);
  await reloj.avanzar(1); // 250 ms sin respuesta: un rechazo ya habría vuelto
  assert.deepEqual(nombres(3), ["fn_a", "fn_b"]);
  // A fn_b la base la rechaza en el acto (la cuenta ya tiene sus lugares): vuelve a esperar como siempre, y fn_c no se le adelanta.
  await responder(4, "rechazada", "cuenta");
  await reloj.avanzar(224);
  assert.deepEqual(nombres(3), ["fn_a", "fn_b"]);
  await reloj.avanzar(1);
  assert.deepEqual(nombres(3), ["fn_a", "fn_b", "fn_b"]);
  await responder(5, "rechazada", "cuenta");
  // Termina la admitida: bombeo inmediato, y ahora fn_b entra.
  await responder(3, "bien");
  assert.equal(pedidas[0].final, "bien");
  assert.deepEqual(nombres(3), ["fn_a", "fn_b", "fn_b", "fn_b"]);
  await responder(6, "bien");
  assert.deepEqual(nombres(3), ["fn_a", "fn_b", "fn_b", "fn_b", "fn_c"]);
  await responder(7, "bien");
  assert.deepEqual(pedidas.map((p) => p.final), ["bien", "bien", "bien"]);
  assert.deepEqual(fila.foto(), { ocupadas: 3, reintentos: 5, sinLugar: 0, sinRespuesta: 0 });
  assert.equal(reloj.pendientes(), 0);
});

test("la admitida que al final vuelve rechazada regresa a la cabeza de la fila, con su plazo de siempre", async () => {
  // Pasa cuando la base la tuvo esperando en SU fila y se le venció (`espera`): tardó en volver, pero no entró.
  const admitido = { intento: null };
  const { reloj, intentos, pedir, nombres } = filaDePrueba({
    // El primer reintento de fn_a (el intento n.º 3) queda en la base sin respuesta; todo lo demás se rechaza en el acto.
    automatica: (intento, numero) => (numero === 3 ? void (admitido.intento = intento) : ["rechazada", "cuenta"]),
  });
  const a = pedir("fn_a");
  const b = pedir("fn_b");
  await asentar();
  await reloj.avanzar(150); // la prueba de fn_a
  await reloj.avanzar(250); // t = 400: se da por admitida y se prueba fn_b, que la base rechaza
  assert.deepEqual(nombres().slice(2, 4), ["fn_a", "fn_b"]);
  await reloj.avanzar(3_750); // t = 4 150: mientras tanto solo se probó fn_b
  assert.deepEqual([...new Set(nombres(3))], ["fn_b"]);
  const hasta = intentos.length;
  admitido.intento.responder("rechazada", "espera"); // la base la tuvo 4 s en su fila y no le tocó
  await asentar();
  assert.equal(a.final, "pendiente");
  // Vuelve a la CABEZA: de aquí en adelante la que se prueba es fn_a, no fn_b.
  await reloj.avanzar(5_000);
  assert.ok(intentos.length > hasta);
  assert.deepEqual([...new Set(nombres(hasta))], ["fn_a"]);
  // Y su plazo es el de su PRIMER intento (t = 0), no uno nuevo desde que volvió a la fila.
  await reloj.avanzar(10_849); // t = 19 999
  assert.equal(a.final, "pendiente");
  await reloj.avanzar(1);
  assert.deepEqual([a.final, a.detalle], ["sin_lugar", "cuenta"]); // se queda con su primer rechazo, no con el «espera» del reintento
  assert.equal(b.final, "sin_lugar"); // fn_b salió en el mismo instante: su plazo vence a la vez
  assert.equal(reloj.pendientes(), 0);
});

test("la primera de la fila insiste ella sola y cada vez más despacio; la segunda no se le adelanta", async () => {
  const { reloj, intentos, pedir, responder, nombres } = filaDePrueba();
  pedir("fn_a");
  pedir("fn_b");
  await responder(0, "rechazada");
  await responder(1, "rechazada");
  await reloj.avanzar(150);
  assert.deepEqual(nombres(2), ["fn_a"]);
  await responder(2, "rechazada", "fila");
  await reloj.avanzar(224);
  assert.deepEqual(nombres(2), ["fn_a"]);
  await reloj.avanzar(1); // 225 = 150 × 1,5
  assert.deepEqual(nombres(2), ["fn_a", "fn_a"]);
  await responder(3, "rechazada", "espera");
  await reloj.avanzar(337);
  assert.deepEqual(nombres(2), ["fn_a", "fn_a"]);
  await reloj.avanzar(1); // 338 = 150 × 1,5 × 1,5
  assert.deepEqual(nombres(2), ["fn_a", "fn_a", "fn_a"]);
  await responder(4, "bien");
  // Entró: le toca a la segunda, en el acto. Si la rechazan otra vez, es su segundo rechazo seguido: espera 225 ms.
  assert.deepEqual(nombres(2), ["fn_a", "fn_a", "fn_a", "fn_b"]);
  await responder(5, "rechazada");
  await reloj.avanzar(224);
  assert.equal(intentos.length, 6);
  await reloj.avanzar(1);
  assert.deepEqual(nombres(2), ["fn_a", "fn_a", "fn_a", "fn_b", "fn_b"]);
});

test("el bombeo inmediato: cuando termina otra llamada de la misma petición, la primera de la fila sale sin esperar a su reloj", async () => {
  const { reloj, intentos, pedir, responder } = filaDePrueba({ azar: 1 }); // le tocaría esperar 400 ms
  const laQueCorre = pedir("fn_balance_general"); // la base la atiende, y tarda
  const laRechazada = pedir("fn_conciliacion_contable");
  await responder(1, "rechazada", "cuenta");
  await reloj.avanzar(100);
  assert.equal(intentos.length, 2);
  await responder(0, "bien");
  assert.equal(laQueCorre.final, "bien");
  assert.deepEqual(intentos.map((i) => i.nombre), ["fn_balance_general", "fn_conciliacion_contable", "fn_conciliacion_contable"]);
  // La espera que le quedaba se canceló: al pasar el tiempo no sale otro pedido.
  await reloj.avanzar(2_000);
  assert.equal(intentos.length, 3);
  await responder(2, "bien");
  assert.equal(laRechazada.final, "bien");
  assert.equal(reloj.pendientes(), 0);
});

test("que la otra termine mal también cuenta como terminar; y si hay una prueba pendiente, el bombeo no se pierde", async () => {
  const { reloj, pedir, responder, nombres } = filaDePrueba({ azar: 1 }); // esperas largas: 400 ms, luego 600, luego 900
  const lentas = [pedir("fn_lenta_1"), pedir("fn_lenta_2")];
  pedir("fn_a");
  pedir("fn_b");
  await responder(2, "rechazada");
  await responder(3, "rechazada");
  // Termina (mal: cortada por tiempo) una: bombeo inmediato, sale la prueba de fn_a.
  await responder(0, "cortada");
  assert.equal(lentas[0].final, "cortada");
  assert.deepEqual(nombres(4), ["fn_a"]);
  // Termina la otra con la prueba de fn_a todavía pendiente: no sale una segunda prueba (de a una)…
  await responder(1, "bien");
  assert.deepEqual(nombres(4), ["fn_a"]);
  // …pero el aviso no se pierde: si la prueba vuelve rechazada, se prueba otra vez en el acto, sin esperar los 600 ms.
  await responder(4, "rechazada");
  assert.deepEqual(nombres(4), ["fn_a", "fn_a"]);
  // Una vez y nada más: si esa también es rechazada, ahora sí espera su reloj (400 × 1,5 × 1,5 = 900 ms).
  await responder(5, "rechazada");
  assert.deepEqual(nombres(4), ["fn_a", "fn_a"]);
  await reloj.avanzar(899);
  assert.deepEqual(nombres(4), ["fn_a", "fn_a"]);
  await reloj.avanzar(1);
  assert.deepEqual(nombres(4), ["fn_a", "fn_a", "fn_a"]);
});

test("una rechazada que llega no bombea a nadie: que la base rechace no es que una llamada haya terminado", async () => {
  const { reloj, intentos, pedir, responder, nombres } = filaDePrueba();
  pedir("fn_a");
  await responder(0, "rechazada");
  await reloj.avanzar(100);
  pedir("fn_b");
  await responder(1, "rechazada");
  assert.equal(intentos.length, 2);
  await reloj.avanzar(50); // los 150 ms de fn_a
  assert.deepEqual(nombres(2), ["fn_a"]);
});

test("a los 20 s de su primer intento se queda «sin lugar»: insistió una vez por segundo, no en ráfaga", async () => {
  const { reloj, fila, intentos, pedir } = filaDePrueba({ automatica: (_intento, numero) => ["rechazada", numero === 1 ? "cuenta" : "fila"] });
  const a = pedir("fn_balance_general");
  await reloj.avanzar(19_999);
  assert.equal(a.final, "pendiente");
  await reloj.avanzar(1);
  assert.deepEqual([a.final, a.detalle, a.cuando], ["sin_lugar", "cuenta", 20_000]);
  // Cuándo insistió: a los 150 ms, y cada vez con una espera ×1,5 hasta quedarse en 1 s.
  const cuando = intentos.map((i) => i.cuando);
  assert.deepEqual(cuando.slice(0, 7), [0, 150, 375, 713, 1219, 1978, 2978]);
  for (let i = 7; i < cuando.length; i++) assert.equal(cuando[i] - cuando[i - 1], 1000);
  assert.equal(intentos.length, 24);
  assert.deepEqual(fila.foto(), { ocupadas: 1, reintentos: 23, sinLugar: 1, sinRespuesta: 0 });
  // Y ahí se acaba: no queda ningún reloj ni sale ningún pedido más.
  assert.equal(reloj.pendientes(), 0);
  await reloj.avanzar(60_000);
  assert.equal(intentos.length, 24);
});

test("la que esperaba detrás se queda sin lugar a los 20 s de SU primer intento, y al quedar primera le toca insistir a ella", async () => {
  const { reloj, fila, intentos, pedir, nombres } = filaDePrueba({ automatica: () => "rechazada" });
  const primera = pedir("fn_a");
  await reloj.avanzar(5_000);
  const segunda = pedir("fn_b"); // llega 5 s después
  await reloj.avanzar(14_999);
  // Hasta aquí solo insistió la primera de la fila: fn_b salió una vez (su primer intento) y esperó.
  assert.equal(nombres().filter((n) => n === "fn_b").length, 1);
  assert.equal(primera.final, "pendiente");
  await reloj.avanzar(1); // t = 20 s
  assert.equal(primera.final, "sin_lugar");
  assert.equal(segunda.final, "pendiente");
  const hasta = intentos.length;
  await reloj.avanzar(4_999);
  assert.equal(segunda.final, "pendiente");
  assert.ok(intentos.length > hasta);
  assert.deepEqual([...new Set(nombres(hasta))], ["fn_b"]);
  await reloj.avanzar(1); // t = 25 s: los 20 s de la segunda
  assert.equal(segunda.final, "sin_lugar");
  assert.deepEqual(fila.foto(), { ocupadas: 2, reintentos: intentos.length - 2, sinLugar: 2, sinRespuesta: 0 });
  assert.equal(reloj.pendientes(), 0);
});

test("si el plazo vence con su reintento en vuelo (ya dado por admitido), se queda sin lugar igual; la fila no lo esperó", async () => {
  // El reintento de fn_a (el intento n.º 2) queda en la base sin respuesta; todo lo demás se rechaza en el acto.
  const { reloj, fila, pedir, nombres } = filaDePrueba({ automatica: (_intento, numero) => (numero === 2 ? undefined : "rechazada") });
  const a = pedir("fn_a");
  await reloj.avanzar(150); // sale su reintento
  await reloj.avanzar(850); // a los 250 ms se dio por admitido
  const otra = pedir("fn_b"); // llega al segundo 1: su plazo vence en el 21
  await reloj.avanzar(18_999); // t = 19 999
  assert.equal(a.final, "pendiente");
  // fn_b no tuvo que esperar a fn_a: el turno de prueba estaba libre y se fue probando sola.
  assert.ok(nombres(2).filter((n) => n === "fn_b").length > 5);
  await reloj.avanzar(1); // t = 20 s: vence fn_a
  assert.equal(a.final, "sin_lugar");
  assert.equal(otra.final, "pendiente");
  await reloj.avanzar(1_000); // t = 21 s: vence fn_b
  assert.equal(otra.final, "sin_lugar");
  assert.deepEqual(fila.foto().sinLugar, 2);
  assert.equal(reloj.pendientes(), 0);
});

test("«pausa»: esperar no sirve. No hace fila, y si llega en un reintento, las que esperaban se van también", async () => {
  // A una llamada nueva: su 429 vuelve en el acto y no se insiste.
  const una = filaDePrueba();
  const sola = una.pedir("fn_balance_general");
  await una.responder(0, "rechazada", "pausa");
  assert.deepEqual([sola.final, sola.intentos, sola.detalle], ["sin_lugar", 1, "pausa"]);
  await una.reloj.avanzar(30_000);
  assert.equal(una.intentos.length, 1);
  assert.deepEqual(una.fila.foto(), { ocupadas: 1, reintentos: 0, sinLugar: 1, sinRespuesta: 0 });
  assert.equal(una.reloj.pendientes(), 0);
  // En un reintento: nadie más espera, y cada una se queda con SU primer rechazo.
  const { reloj, fila, intentos, pedir, responder, nombres } = filaDePrueba();
  const pedidas = ["fn_a", "fn_b", "fn_c"].map(pedir);
  await responder(0, "rechazada", "cuenta");
  await responder(1, "rechazada", "fila");
  await responder(2, "rechazada", "cuenta");
  await reloj.avanzar(150);
  assert.deepEqual(nombres(3), ["fn_a"]);
  await responder(3, "rechazada", "pausa");
  assert.deepEqual(pedidas.map((p) => [p.final, p.detalle]), [["sin_lugar", "cuenta"], ["sin_lugar", "fila"], ["sin_lugar", "cuenta"]]);
  await reloj.avanzar(30_000);
  assert.equal(intentos.length, 4);
  assert.deepEqual(fila.foto(), { ocupadas: 3, reintentos: 1, sinLugar: 3, sinRespuesta: 0 });
  assert.equal(reloj.pendientes(), 0);
});

// ---------- las fechas ----------

test("un 30 de diciembre se compara con los mismos días de los dos meses de antes", () => {
  const f = fechasDeLaWeb("2026-12-30", "2026-10-01");
  assert.deepEqual([f.desde, f.hasta, f.mes], ["2026-12-01", "2026-12-30", "2026-12"]);
  assert.deepEqual(f.anteriores, [{ desde: "2026-10-01", hasta: "2026-10-30" }, { desde: "2026-11-01", hasta: "2026-11-30" }]);
  assert.deepEqual(f.anterior, { desde: "2026-11-01", hasta: "2026-11-30" });
  assert.deepEqual(f.mesPasado, { desde: "2026-11-01", hasta: "2026-11-30" });
  assert.deepEqual(f.cortes, ["2026-10-31", "2026-11-30"]);
  assert.deepEqual(f.hilo, [{ desde: "2026-10-01", hasta: "2026-10-31" }, { desde: "2026-11-01", hasta: "2026-11-30" }, { desde: "2026-12-01", hasta: "2026-12-30" }]);
  assert.deepEqual(f.feed, ["2026-12-30", "2026-12-29", "2026-12-28", "2026-12-27", "2026-12-26", "2026-12-25"]);
});

test("las fechas respetan el fin de cada mes, el cambio de año y desde cuándo cuenta Finanzas", () => {
  // El 31 no existe en noviembre: se queda en el 30, y octubre se compara con ese mismo día.
  assert.deepEqual(fechasDeLaWeb("2026-12-31", "2026-10-01").anteriores, [{ desde: "2026-10-01", hasta: "2026-10-30" }, { desde: "2026-11-01", hasta: "2026-11-30" }]);
  const enero = fechasDeLaWeb("2027-01-05", "2026-10-01");
  assert.deepEqual(enero.anteriores, [{ desde: "2026-11-01", hasta: "2026-11-05" }, { desde: "2026-12-01", hasta: "2026-12-05" }]);
  assert.deepEqual(enero.cortes, ["2026-11-30", "2026-12-31"]);
  assert.deepEqual(enero.feed, ["2027-01-05", "2027-01-04", "2027-01-03", "2027-01-02", "2027-01-01"]);
  assert.equal(enero.hilo.length, 4);
  // Nada antes del inicio: en el segundo mes de Finanzas solo hay un período de antes; en el primero, ninguno.
  assert.deepEqual(fechasDeLaWeb("2026-11-10", "2026-10-01").anteriores, [{ desde: "2026-10-01", hasta: "2026-10-10" }]);
  assert.deepEqual(fechasDeLaWeb("2026-11-10", "2026-10-01").cortes, ["2026-10-31"]);
  assert.deepEqual(fechasDeLaWeb("2026-10-10", "2026-10-01").anteriores, []);
  assert.equal(fechasDeLaWeb("2026-10-10", "2026-10-01").anterior, null);
  // Sin fecha de inicio, la línea de los meses trae los 13.
  assert.equal(fechasDeLaWeb("2026-12-30", null).hilo.length, 13);
});

test("los sueldos del mes en curso se piden hasta fin de mes; lo demás, tal cual", () => {
  assert.equal(hastaDeLaProvision("2026-12-01", "2026-12-30", "2026-12-30"), "2026-12-31");
  assert.equal(hastaDeLaProvision("2026-11-01", "2026-11-30", "2026-12-30"), "2026-11-30");
  assert.equal(hastaDeLaProvision("2026-12-05", "2026-12-30", "2026-12-30"), "2026-12-30");
  assert.deepEqual(mesesDelRango("2026-11-01", "2027-01-31"), ["2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(mesesDelRango("2026-12-01", "2026-12-30"), ["2026-12"]);
});

// ---------- el guion ----------

const TIENDAS = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
const contexto = (hoy = "2026-12-30", mas = {}) => ({ fechas: fechasDeLaWeb(hoy, "2026-10-01"), tiendas: TIENDAS, sedes: [...TIENDAS, "33333333-3333-4333-8333-333333333333"], algunaTiendaPerdio: false, ...mas });
const cuantas = (peticion, nombre) => peticion.pasos.filter((p) => p.nombre === nombre).length;
const pasoDe = (peticion, nombre, trozo = "") => peticion.pasos.find((p) => p.nombre === nombre && p.sql.includes(trozo));

test("las funciones se llaman con argumentos por nombre, como PostgREST", () => {
  assert.equal(
    sqlDeFuncion("fn_resumen_finanzas_partes", { p_ubicacion_id: null, p_solo_empresa: false, p_partes: ["resultados_mes", "presupuesto"] }),
    "select length(coalesce(json_agg(t), '[]')::text) as n from retail.fn_resumen_finanzas_partes(p_ubicacion_id => null, p_solo_empresa => false, p_partes => '{resultados_mes,presupuesto}') t",
  );
  assert.equal(sqlDeFuncion("fn_mi_sesion"), "select length(coalesce(json_agg(t), '[]')::text) as n from retail.fn_mi_sesion() t");
  assert.match(sqlDeFuncion("fn_flujo_caja_proyeccion", { p_semanas: 6 }), /fn_flujo_caja_proyeccion\(p_semanas => 6\)/);
});

test("la misma lectura dos veces en una petición sale una sola vez", () => {
  const p = new Peticion("prueba");
  const a = p.funcion("fn_cuadre_ventas_finanzas", { p_desde: "2026-12-01", p_hasta: "2026-12-30" });
  const b = p.funcion("fn_cuadre_ventas_finanzas", { p_desde: "2026-12-01", p_hasta: "2026-12-30" }, { tras: [a] });
  const c = p.funcion("fn_cuadre_ventas_finanzas", { p_desde: "2026-11-01", p_hasta: "2026-11-30" });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(p.pasos.length, 2);
  assert.equal(p.pasos[0].pesada, true);
  assert.equal(p.funcion("fn_mi_sesion") >= 0 && p.pasos.at(-1).pesada, false);
});

test("cada paso depende solo de pasos anteriores, y lo que necesita bien también lo espera", () => {
  for (const hoy of ["2026-12-30", "2027-01-05"]) {
    for (const c of [contexto(hoy), contexto(hoy, { algunaTiendaPerdio: true })]) {
      for (const peticion of [...Object.values(PANTALLAS).map((pantalla) => pantalla(c)), teToca(c)]) {
        assert.ok(peticion.pasos.length > 5, peticion.pantalla);
        for (const paso of peticion.pasos) {
          assert.ok(paso.tras.every((id) => id < paso.id), `${peticion.pantalla}: ${paso.nombre} espera a un paso que viene después`);
          assert.ok(paso.siBien.every((id) => paso.tras.includes(id)), `${peticion.pantalla}: ${paso.nombre}`);
          assert.ok(!paso.sql.includes("\n") && !paso.sql.trim().endsWith(";"), `${peticion.pantalla}: ${paso.nombre} no cabe en una línea de psql`);
          assert.equal(paso.pesada, PESADAS.has(paso.nombre));
        }
        // Todo empieza por la identidad, y nada más arranca sin ella.
        assert.equal(peticion.pasos[0].nombre, "fn_mi_sesion");
        assert.deepEqual(peticion.pasos.filter((p) => p.tras.length === 0).map((p) => p.nombre), ["fn_mi_sesion"]);
      }
    }
  }
});

test("Ganancias y pérdidas un día 28 o posterior: el período y sus dos anteriores, todo a la vez", () => {
  const p = PANTALLAS["Ganancias y pérdidas"](contexto());
  const parametros = pasoDe(p, "fn_parametros_finanzas").id;
  const aLaVez = p.pasos.filter((x) => x.tras.length === 1 && x.tras[0] === parametros).map((x) => x.nombre);
  const veces = (nombre) => aLaVez.filter((n) => n === nombre).length;
  // El renglón del registro del 30 de diciembre: ×3 el estado de resultados, su ajuste y sus sueldos; el presupuesto y el IGV de los meses.
  assert.deepEqual([veces("fn_estado_resultados"), veces("fn_ajuste_costo_estimado_por_sede"), veces("fn_planilla_provision")], [3, 3, 3]);
  assert.deepEqual([veces("fn_presupuesto_vs_real"), veces("fn_impuestos_panel"), veces("fn_campanas_reporte"), veces("fn_cuadre_ventas_finanzas")], [1, 1, 1, 1]);
  // El IGV de cada período espera a su estado de resultados, y solo se pide si llegó.
  assert.equal(cuantas(p, "fn_igv_de_las_ventas"), 3);
  assert.equal(cuantas(p, "fn_cuadre_ventas_finanzas"), 3);
  const er = pasoDe(p, "fn_estado_resultados", "'2026-11-01', p_hasta => '2026-11-30'");
  const igv = pasoDe(p, "fn_igv_de_las_ventas", "'2026-11-01'");
  assert.ok(igv.tras.includes(er.id) && igv.siBien.includes(er.id));
  // La línea de los meses llega después: de sus tres meses solo octubre entero es una lectura nueva.
  assert.equal(cuantas(p, "fn_estado_resultados"), 4);
  const octubre = pasoDe(p, "fn_estado_resultados", "p_hasta => '2026-10-31'");
  assert.ok(octubre.tras.length > 10);
});

test("Ganancias y pérdidas antes del día 28: cada período de antes lee además su mes entero", () => {
  const p = PANTALLAS["Ganancias y pérdidas"](contexto("2027-01-05"));
  for (const tramo of ["p_desde => '2026-12-01', p_hasta => '2026-12-05'", "p_desde => '2026-12-01', p_hasta => '2026-12-31'", "p_desde => '2026-11-01', p_hasta => '2026-11-05'", "p_desde => '2026-11-01', p_hasta => '2026-11-30'"]) {
    assert.ok(pasoDe(p, "fn_estado_resultados", tramo), tramo);
  }
  assert.ok(!pasoDe(p, "fn_igv_de_las_ventas", "p_hasta => '2026-12-31'"));
});

test("Balance: lo de hoy a la vez, y los dos cierres de antes solo cuando lo de hoy llegó bien", () => {
  const p = PANTALLAS.Balance(contexto());
  assert.equal(p.pasos.length, 14);
  const hoy = pasoDe(p, "fn_conciliacion_contable", "2026-12-30");
  const general = pasoDe(p, "fn_balance_general", "2026-12-30");
  const cierres = p.pasos.filter((x) => (x.nombre === "fn_conciliacion_contable" || x.nombre === "fn_balance_general") && !x.sql.includes("2026-12-30"));
  assert.deepEqual(cierres.map((x) => x.sql.match(/p_corte => '([^']+)'/)[1]).sort(), ["2026-10-31", "2026-10-31", "2026-11-30", "2026-11-30"]);
  for (const cierre of cierres) {
    assert.deepEqual(cierre.siBien.sort(), [hoy.id, general.id].sort());
    assert.equal(cierre.tras.length, 10); // toda la primera tanda (y lo anterior)
  }
});

test("Resumen: la rápida y el mes al entrar; lo demás tras la rápida, y lo pesado por el turnero", () => {
  const p = PANTALLAS.Resumen(contexto());
  const partes = p.pasos.filter((x) => x.nombre === "fn_resumen_finanzas_partes");
  assert.equal(partes.length, 3);
  const [rapida, delMes, avisos] = partes;
  assert.match(rapida.sql, /\{cuentas,por_pagar,flujo,igv,campanas,egresos,fijos,raros,cierre,sin_cuenta\}/);
  assert.match(delMes.sql, /\{resultados_mes,presupuesto,balance\}/);
  assert.deepEqual([rapida.turno, delMes.turno, avisos.turno], [null, "mes", "avisos"]);
  const sesion = p.pasos[0].id;
  assert.deepEqual([rapida.tras, delMes.tras], [[sesion], [sesion]]);
  assert.deepEqual(avisos.tras, [rapida.id]);
  // Los grupos del turnero: el mes, los avisos, la comparación, la inversión y las ventas por día (una lectura por tienda en un solo turno).
  assert.deepEqual([...new Set(p.pasos.map((x) => x.turno).filter(Boolean))].sort(), ["antes", "avisos", "inversion", "mes", "ventas"]);
  assert.equal(p.pasos.filter((x) => x.turno === "ventas").length, TIENDAS.length);
  // El IGV del mes espera al grupo del mes y no se pide si se cayó (ADR-0774).
  const igv = pasoDe(p, "fn_igv_de_las_ventas", "2026-12-01");
  assert.ok(igv.siBien.includes(delMes.id));
  // El costo estimado: una lectura por tienda y la de CAYLA entera.
  assert.equal(cuantas(p, "fn_costo_estimado_resumen"), TIENDAS.length + 1);
  // Si ninguna tienda perdió el mes pasado, no se pide su IGV; si alguna perdió, sí.
  assert.equal(cuantas(p, "fn_igv_de_las_ventas"), 1);
  assert.equal(cuantas(PANTALLAS.Resumen(contexto("2026-12-30", { algunaTiendaPerdio: true })), "fn_igv_de_las_ventas"), 2);
});

test("Patrimonio y Flujo piden lo suyo con las fechas del período y de los dos anteriores", () => {
  const patrimonio = PANTALLAS.Patrimonio(contexto());
  // Diciembre a hoy y noviembre entero son «un mes»; octubre del 1 al 30, unas fechas sueltas.
  assert.ok(pasoDe(patrimonio, "fn_patrimonio_cambios", "p_mes => '2026-12-01', p_meses => 6"));
  assert.ok(pasoDe(patrimonio, "fn_patrimonio_cambios", "p_mes => '2026-11-01', p_meses => 6"));
  assert.ok(pasoDe(patrimonio, "fn_patrimonio_en_fechas", "p_desde => '2026-10-01', p_hasta => '2026-10-30'"));
  const linea = pasoDe(patrimonio, "fn_patrimonio_cambios", "p_meses => 13");
  assert.equal(linea.tras.length, patrimonio.pasos.length - 1);
  assert.equal(cuantas(patrimonio, "fn_conciliacion_contable"), 1);
  const flujo = PANTALLAS.Flujo(contexto());
  assert.equal(cuantas(flujo, "fn_flujo_caja_real"), 3);
  assert.equal(cuantas(flujo, "fn_estado_resultados"), 2);
  assert.ok(pasoDe(flujo, "fn_entregas_del_taller", "p_desde => '2026-11-01', p_hasta => '2026-11-30'"));
});

test("«Te toca» va por bloques: Gastos, después Cuentas y dinero, después Impuestos y el cierre", () => {
  const p = teToca(contexto());
  const orden = (nombre) => pasoDe(p, nombre).id;
  const esperaA = (nombre, otro) => {
    const visto = new Set();
    const subir = (id) => p.pasos[id].tras.forEach((t) => visto.has(t) || (visto.add(t), subir(t)));
    subir(orden(nombre));
    return visto.has(orden(otro));
  };
  assert.ok(esperaA("fn_cuentas_dinero_saldos", "fn_gastos_panel"));
  assert.ok(esperaA("fn_conciliacion_cuentas", "fn_gastos_fijos_mes"));
  assert.ok(esperaA("fn_impuestos_panel", "fn_movimientos_dinero"));
  assert.ok(esperaA("fn_periodos_mes", "fn_impuestos_pagos"));
  assert.ok(!esperaA("fn_gastos_panel", "fn_gastos_lista"));
  assert.match(pasoDe(p, "fn_gastos_lista").sql, /order by fecha desc, creado_en desc, id limit 1000\) t$/);
});

test("los guiones: las 14 aperturas del 30 de diciembre y las tres computadoras", () => {
  assert.deepEqual(
    GUIONES["30-dic"].map((a) => [a.segundo, a.pantalla]),
    [[0, "Resumen"], [21, "Resumen"], [22, "Resumen"], [27, "Ganancias y pérdidas"], [36, "Balance"], [39, "Balance"], [69, "Patrimonio"], [76, "Balance"], [77, "Balance"], [85, "Balance"], [88, "Flujo"], [93, "Ganancias y pérdidas"], [144, "Flujo"], [148, "Balance"]],
  );
  assert.ok(GUIONES["30-dic"].every((a) => a.computadora === 0 && PANTALLAS[a.pantalla]));
  const tres = GUIONES["tres-computadoras"];
  assert.equal(tres.length, Object.keys(PANTALLAS).length * 3);
  Object.keys(PANTALLAS).forEach((pantalla, i) => {
    const suyas = tres.filter((a) => a.pantalla === pantalla);
    assert.deepEqual(suyas.map((a) => a.computadora), [0, 1, 2]);
    assert.ok(suyas.every((a) => a.segundo === i * SEGUNDOS_ENTRE_PANTALLAS));
  });
});

test("un guion repetido corre una vuelta tras otra, con una pausa, sin tocar las aperturas de cada vuelta", () => {
  assert.deepEqual(repetirGuion(GUIONES["30-dic"], 1), GUIONES["30-dic"]);
  const dos = repetirGuion(GUIONES["30-dic"], 2);
  assert.equal(dos.length, 28);
  assert.deepEqual(dos.slice(0, 14), GUIONES["30-dic"]);
  // La segunda vuelta empieza 15 s después de la última apertura de la primera (148 s).
  assert.deepEqual(dos.slice(14).map((a) => [a.segundo, a.pantalla]), GUIONES["30-dic"].map((a) => [a.segundo + 163, a.pantalla]));
  assert.equal(repetirGuion(GUIONES["tres-computadoras"], 3).at(-1).segundo, 60 + 2 * 75);
});

test("las funciones del guion se pueden listar para preguntarle a la base por ellas", () => {
  const funciones = funcionesDelGuion();
  for (const nombre of ["fn_mi_sesion", "fn_estado_resultados", "fn_conciliacion_contable", "fn_gastos_lista", "fn_igv_de_las_ventas"]) assert.ok(funciones.includes(nombre), nombre);
  assert.ok(funciones.every((nombre) => /^fn_[a-z_]+$/.test(nombre)));
  for (const pesada of PESADAS) assert.ok(funciones.includes(pesada), `${pesada} está en PESADAS y ninguna pantalla la pide`);
});

test("cada llamada entra como la manda PostgREST", () => {
  const lectura = textoDeLaLlamada({ sql: "select 1 as n", cuenta: "22222222-2222-4222-8222-000000000001" }).split("\n");
  assert.equal(lectura[1], "begin transaction read only;");
  assert.ok(lectura.includes("set local role authenticated;"));
  assert.ok(lectura.includes("set local statement_timeout = '8000ms';"));
  assert.ok(lectura.includes("set local lock_timeout = '8000ms';"));
  assert.ok(lectura.some((l) => l.includes(`set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-000000000001","role":"authenticated"}', true)`)));
  assert.ok(lectura.includes("select 1 as n \\gset r_"));
  assert.deepEqual(lectura.slice(-4), ["\\set estado :SQLSTATE", "commit;", "\\echo @@FIN 1 :estado :r_n", ""]);
  const venta = textoDeLaLlamada({ sql: "select 2 as n", cuenta: "x", escribe: true, deshacer: true, cabeceras: { "x-ubicacion": "u" } }).split("\n");
  assert.equal(venta[1], "begin transaction read write;");
  assert.ok(venta.includes("rollback;") && !venta.includes("commit;"));
  assert.ok(venta.some((l) => l.includes(`'{"x-ubicacion":"u"}'`)));
});

// ---------- una petición, de punta a punta, con una base de mentira ----------

/** Una base de mentira: cada llamada tarda lo que diga `cuanto` y termina como diga `como`; anota qué corría a la vez. */
function baseDeMentira({ como = () => "bien", cuantoMs = () => 5 } = {}) {
  const vistas = [];
  let aLaVez = 0;
  const base = {
    vistas,
    maximoALaVez: 0,
    async llamar({ sql }) {
      const intento = vistas.filter((v) => v === sql).length + 1;
      vistas.push(sql);
      aLaVez += 1;
      base.maximoALaVez = Math.max(base.maximoALaVez, aLaVez);
      await new Promise((r) => setTimeout(r, cuantoMs(sql)));
      aLaVez -= 1;
      const estado = como(sql, intento);
      return { estado, detalle: estado === "rechazada" ? "cuenta" : null, sqlstate: estado === "rechazada" ? "PT429" : "00000", esperaMs: 1, duracionMs: cuantoMs(sql), n: 1, ruido: "" };
    },
  };
  return base;
}
/** La regla de siempre, con esperas de milisegundos: para no gastar segundos de verdad en cada prueba. */
const ESPERAS_CORTAS = { esperaMinMs: 5, esperaMaxMs: 10, topeMs: 20, admitidaTrasMs: 15 };
const correr = (peticion, base, mas = {}) => {
  const registro = [];
  return correrPeticion({ peticion, cuenta: "lider", apertura: 1, llamar: base.llamar, reintentos: true, volatiles: new Set(), registro, t0: performance.now(), ...mas }).then(() => registro);
};

test("una petición pide cada lectura una vez, y las que esperan a otra salen después de ella", async () => {
  const peticion = PANTALLAS.Balance(contexto());
  const base = baseDeMentira();
  const registro = await correr(peticion, base);
  assert.equal(registro.length, peticion.pasos.length);
  assert.ok(registro.every((l) => l.estado === "bien" && l.intentos === 1 && l.pantalla === "Balance" && l.apertura === 1));
  assert.equal(base.vistas.length, peticion.pasos.length);
  const turno = (trozo) => base.vistas.findIndex((sql) => sql.includes(trozo));
  assert.ok(turno("fn_mi_sesion") < turno("fn_parametros_finanzas"));
  assert.ok(turno("fn_parametros_finanzas") < turno("fn_balance_por_tienda"));
  assert.ok(turno("fn_saldos_iniciales") < turno("p_corte => '2026-10-31'"));
  // La primera tanda corre toda a la vez: 8 lecturas.
  assert.equal(base.maximoALaVez, 8);
  assert.deepEqual(registro.filter((l) => l.clase === "liviana").map((l) => l.nombre).sort(), ["fn_mi_sesion", "fn_parametros_finanzas", "fn_planilla_provision", "fn_planilla_provision", "fn_saldos_iniciales"]);
});

test("si la comprobación de hoy se corta, los cierres de antes no se piden; lo demás sigue", async () => {
  const peticion = PANTALLAS.Balance(contexto());
  const base = baseDeMentira({ como: (sql) => (sql.includes("fn_conciliacion_contable(p_corte => '2026-12-30')") ? "cortada" : "bien") });
  const registro = await correr(peticion, base);
  assert.equal(registro.filter((l) => l.estado === "no_pedida").length, 4);
  assert.equal(registro.filter((l) => l.estado === "cortada").length, 1);
  assert.equal(registro.filter((l) => l.estado === "bien").length, 9);
  assert.equal(base.vistas.length, 10);
});

test("sin identidad no se pide nada más", async () => {
  const peticion = PANTALLAS["Ganancias y pérdidas"](contexto());
  const base = baseDeMentira({ como: () => "sin_conexion" });
  const registro = await correr(peticion, base);
  assert.equal(base.vistas.length, 1);
  assert.equal(registro.filter((l) => l.estado === "no_pedida").length, peticion.pasos.length - 1);
});

test("el turnero del Resumen deja correr tres grupos de lecturas pesadas a la vez, y cada grupo ocupa un solo turno", async () => {
  const peticion = PANTALLAS.Resumen(contexto());
  const turnoDe = new Map(peticion.pasos.filter((p) => p.turno).map((p) => [p.sql, p.turno]));
  const enVuelo = new Map(); // grupo → cuántas de sus lecturas corren ahora
  let maximo = 0;
  let vistos = 0;
  const base = {
    async llamar({ sql }) {
      const grupo = turnoDe.get(sql);
      if (grupo) {
        enVuelo.set(grupo, (enVuelo.get(grupo) ?? 0) + 1);
        maximo = Math.max(maximo, enVuelo.size);
        vistos += 1;
      }
      await new Promise((r) => setTimeout(r, grupo ? 30 : 2));
      if (grupo) {
        if (enVuelo.get(grupo) === 1) enVuelo.delete(grupo);
        else enVuelo.set(grupo, enVuelo.get(grupo) - 1);
      }
      return { estado: "bien", sqlstate: "00000", esperaMs: 0, duracionMs: 1, n: 1, ruido: "" };
    },
  };
  const registro = await correr(peticion, base);
  assert.equal(registro.length, peticion.pasos.length);
  assert.ok(registro.every((l) => l.estado === "bien"));
  assert.equal(vistos, turnoDe.size);
  // Hay cinco grupos (el mes, los avisos, la comparación, la inversión y las ventas por día) y nunca corren más de tres.
  assert.equal(new Set(turnoDe.values()).size, 5);
  assert.equal(maximo, 3);
});

test("una lectura rechazada con PT429 que entra dentro de su plazo termina bien, y cuenta sus intentos", async () => {
  const peticion = new Peticion("prueba");
  const sesion = peticion.funcion("fn_mi_sesion");
  peticion.funcion("fn_balance_general", { p_corte: "2026-12-30" }, { siBien: [sesion] });
  peticion.funcion("fn_conciliacion_contable", { p_corte: "2026-12-30" }, { siBien: [sesion] });
  const base = baseDeMentira({ como: (sql, intento) => (sql.includes("fn_balance_general") && intento <= 2 ? "rechazada" : "bien") });
  const registro = await correr(peticion, base, { fila: crearFilaDeReintentos(ESPERAS_CORTAS) });
  const balance = registro.find((l) => l.nombre === "fn_balance_general");
  assert.deepEqual([balance.estado, balance.intentos, balance.rechazos], ["bien", 3, { cuenta: 2 }]);
  assert.equal(registro.find((l) => l.nombre === "fn_conciliacion_contable").intentos, 1);
  // No es falla: no suma a ninguna de las tres cuentas, y se dice aparte que entró tras un rechazo.
  assert.deepEqual(cuentasDeLecturas(registro), { cortadas: 0, livianasCortadas: 0, sinConexion: 0, sinLugar: 0, entraronTrasRechazo: 1 });
});

test("una lectura que el cupo rechaza hasta que vence su plazo termina «sin lugar», y lo que dependía de ella no se pide", async () => {
  const peticion = new Peticion("prueba");
  const sesion = peticion.funcion("fn_mi_sesion");
  const balance = peticion.funcion("fn_balance_general", { p_corte: "2026-12-30" }, { siBien: [sesion] });
  peticion.funcion("fn_conciliacion_contable", { p_corte: "2026-11-30" }, { siBien: [balance] });
  const base = baseDeMentira({ como: (sql) => (sql.includes("fn_balance_general") ? "rechazada" : "bien") });
  // El plazo de verdad son 20 s; aquí, 150 ms, con esperas de 5 a 10 ms entre reintentos.
  const registro = await correr(peticion, base, { fila: crearFilaDeReintentos({ ...ESPERAS_CORTAS, plazoMs: 150 }) });
  const rechazada = registro.find((l) => l.nombre === "fn_balance_general");
  assert.deepEqual([rechazada.estado, rechazada.sqlstate], ["sin_lugar", "PT429"]);
  assert.ok(rechazada.intentos >= 3, `insistió ${rechazada.intentos} veces`);
  assert.ok(rechazada.totalMs >= 140 && rechazada.totalMs < 1_000, `tardó ${rechazada.totalMs} ms`);
  assert.equal(registro.find((l) => l.nombre === "fn_conciliacion_contable").estado, "no_pedida");
  assert.deepEqual(cuentasDeLecturas(registro), { cortadas: 0, livianasCortadas: 0, sinConexion: 0, sinLugar: 1, entraronTrasRechazo: 0 });
});

test("con los reintentos apagados, el primer PT429 ya es quedarse «sin lugar»", async () => {
  const peticion = new Peticion("prueba");
  const sesion = peticion.funcion("fn_mi_sesion");
  peticion.funcion("fn_balance_general", { p_corte: "2026-12-30" }, { siBien: [sesion] });
  const registro = await correr(peticion, baseDeMentira({ como: (sql) => (sql.includes("fn_balance_general") ? "rechazada" : "bien") }), { reintentos: false });
  const balance = registro.find((l) => l.nombre === "fn_balance_general");
  assert.deepEqual([balance.estado, balance.intentos], ["sin_lugar", 1]);
});

test("una lectura cortada por tiempo o sin conexión queda con ese final en el registro", async () => {
  const peticion = PANTALLAS.Balance(contexto());
  const como = (sql) => (sql.includes("fn_balance_por_tienda") ? "cortada" : sql.includes("fn_saldos_iniciales") ? "sin_conexion" : "bien");
  const registro = await correr(peticion, baseDeMentira({ como }));
  assert.deepEqual(cuentasDeLecturas(registro), { cortadas: 1, livianasCortadas: 0, sinConexion: 1, sinLugar: 0, entraronTrasRechazo: 0 });
});

test("con tope, una petición tiene como mucho N lecturas suyas en vuelo, y las demás salen en el orden en que se pidieron", async () => {
  const peticion = PANTALLAS.Balance(contexto());
  // Sin tope (como hoy), la primera tanda corre entera a la vez: 8.
  const sinTope = baseDeMentira();
  await correr(peticion, sinTope);
  assert.equal(sinTope.maximoALaVez, 8);
  for (const n of [4, 2, 1]) {
    const base = baseDeMentira();
    const registro = await correr(peticion, base, { aLaVez: n });
    assert.equal(base.maximoALaVez, n, `con tope de ${n}`);
    assert.ok(registro.every((l) => l.estado === "bien"));
    // En orden: lo que la página pidió primero sale primero (la primera tanda son los pasos 2 a 9).
    const primeraTanda = peticion.pasos.slice(2, 10).map((p) => p.sql);
    assert.deepEqual(base.vistas.filter((sql) => primeraTanda.includes(sql)), primeraTanda, `con tope de ${n}`);
    // Y se anota cuánto esperó cada una su turno: con tope de 4, cuatro de las ocho no esperaron nada.
    assert.equal(registro.filter((l) => l.turnoMs > 0).length >= 8 - n, true, `con tope de ${n}`);
  }
  assert.equal((await correr(peticion, baseDeMentira(), { aLaVez: 4 })).filter((l) => l.turnoMs === 0).length >= 4, true);
});

test("los reintentos de un PT429 cuentan dentro del tope: la rechazada no suelta su turno mientras espera en la fila", async () => {
  const peticion = new Peticion("prueba");
  const sesion = peticion.funcion("fn_mi_sesion");
  for (const corte of ["2026-12-30", "2026-11-30", "2026-10-31"]) peticion.funcion("fn_balance_general", { p_corte: corte }, { siBien: [sesion] });
  // La primera es rechazada cuatro veces (unos 80 ms en la fila, con las esperas cortas) y después entra; las otras tardan 20 ms.
  const eventos = [];
  const base = {
    async llamar({ sql }) {
      const quien = sql.match(/p_corte => '([^']+)'/)?.[1] ?? "sesion";
      const intento = eventos.filter((e) => e === `sale ${quien}`).length + 1;
      eventos.push(`sale ${quien}`);
      const rechazada = quien === "2026-12-30" && intento <= 4;
      await new Promise((r) => setTimeout(r, rechazada ? 1 : 20));
      eventos.push(`${rechazada ? "rechazada" : "termina"} ${quien}`);
      return { estado: rechazada ? "rechazada" : "bien", detalle: rechazada ? "cuenta" : null, sqlstate: rechazada ? "PT429" : "00000", esperaMs: 0, duracionMs: 1, n: 1, ruido: "" };
    },
  };
  const registro = await correr(peticion, base, { aLaVez: 2, fila: crearFilaDeReintentos(ESPERAS_CORTAS) });
  assert.ok(registro.every((l) => l.estado === "bien"));
  assert.deepEqual(registro.map((l) => l.intentos).sort(), [1, 1, 1, 5]);
  // Con dos turnos: uno lo tiene la rechazada (aunque esté esperando en la fila) y el otro, la de noviembre. La de octubre solo sale
  // cuando la de noviembre termina: nunca mientras la rechazada espera.
  const sale = (quien) => eventos.indexOf(`sale ${quien}`);
  assert.ok(sale("2026-10-31") > eventos.indexOf("termina 2026-11-30"), eventos.join(" · "));
  // Sin tope, las tres salen juntas.
  eventos.length = 0;
  await correr(peticion, base, { fila: crearFilaDeReintentos(ESPERAS_CORTAS) });
  assert.ok(sale("2026-10-31") < eventos.indexOf("termina 2026-11-30"), eventos.join(" · "));
});

test("el tope es de cada petición: dos peticiones a la vez no se quitan turnos entre ellas", async () => {
  const base = baseDeMentira({ cuantoMs: () => 15 });
  await Promise.all([correr(PANTALLAS.Balance(contexto()), base, { aLaVez: 3 }), correr(PANTALLAS.Balance(contexto()), base, { aLaVez: 3 })]);
  assert.equal(base.maximoALaVez, 6);
});

// ---------- el veredicto ----------

const TRANQUILO = {
  control: { n: 600, fallas: 0, p95: 12, max: 180 },
  venta: { n: 75, fallas: 0, max: 240 },
  lecturas: { cortadas: 0, livianasCortadas: 0, sinConexion: 0, sinLugar: 0, entraronTrasRechazo: 0 },
  memoria: { pct: 41.5, oom: 0 },
  postgres: { cayo: false, motivo: "" },
};
const rojoPor = (cambio) => {
  const v = veredicto({ ...TRANQUILO, ...cambio });
  return [v.color, v.criterios.filter((c) => !c.pasa).map((c) => c.clave)];
};

test("los umbrales de partida son los del encargo", () => {
  assert.deepEqual(UMBRALES, { controlesFallidos: 0, controlMaxMs: 2_000, controlP95Ms: 500, lecturasCortadas: 0, livianasCortadas: 0, lecturasSinConexion: 0, lecturasSinLugar: 0, memoriaPct: 95 });
  assert.deepEqual(TOPES, { esperaConexionMs: 10_000, sentenciaMs: 8_000, candadoMs: 8_000 });
});

test("verde cuando nada pasa de su límite", () => {
  const v = veredicto(TRANQUILO);
  assert.equal(v.color, "VERDE");
  assert.ok(v.criterios.every((c) => c.pasa));
  assert.equal(v.criterios.length, 10);
  // Que el cupo rechace lecturas y después entren no quita el verde.
  assert.equal(veredicto({ ...TRANQUILO, lecturas: { ...TRANQUILO.lecturas, entraronTrasRechazo: 40 } }).color, "VERDE");
  // En el límite exacto todavía pasa.
  assert.equal(veredicto({ ...TRANQUILO, control: { n: 10, fallas: 0, p95: 500, max: 2_000 } }).color, "VERDE");
});

test("rojo por cada razón, y solo por esa", () => {
  assert.deepEqual(rojoPor({ control: { ...TRANQUILO.control, fallas: 1 } }), ["ROJO", ["controles_fallidos"]]);
  assert.deepEqual(rojoPor({ venta: { ...TRANQUILO.venta, fallas: 2 } }), ["ROJO", ["controles_fallidos"]]);
  assert.deepEqual(rojoPor({ control: { ...TRANQUILO.control, max: 2_001 } }), ["ROJO", ["control_max"]]);
  assert.deepEqual(rojoPor({ venta: { ...TRANQUILO.venta, max: 9_000 } }), ["ROJO", ["control_max"]]);
  assert.deepEqual(rojoPor({ control: { ...TRANQUILO.control, p95: 501 } }), ["ROJO", ["control_p95"]]);
  // Una lectura PESADA cortada a los 8 s, sin conexión o sin lugar también es rojo: es trabajo perdido y un panel caído.
  assert.deepEqual(rojoPor({ lecturas: { ...TRANQUILO.lecturas, cortadas: 3 } }), ["ROJO", ["lecturas_cortadas"]]);
  assert.deepEqual(rojoPor({ lecturas: { ...TRANQUILO.lecturas, sinConexion: 1 } }), ["ROJO", ["lecturas_sin_conexion"]]);
  assert.deepEqual(rojoPor({ lecturas: { ...TRANQUILO.lecturas, sinLugar: 1 } }), ["ROJO", ["lecturas_sin_lugar"]]);
  // Si la cortada es liviana, lo dicen los dos criterios: el de todas y el de las livianas.
  assert.deepEqual(rojoPor({ lecturas: { ...TRANQUILO.lecturas, cortadas: 1, livianasCortadas: 1 } }), ["ROJO", ["lecturas_cortadas", "livianas_cortadas"]]);
  assert.deepEqual(rojoPor({ memoria: { pct: 95, oom: 0 } }), ["ROJO", ["memoria"]]);
  assert.deepEqual(rojoPor({ memoria: { pct: 60, oom: 1 } }), ["ROJO", ["memoria"]]);
  assert.deepEqual(rojoPor({ postgres: { cayo: true, motivo: "Postgres se reinició" } }), ["ROJO", ["postgres"]]);
});

test("sin controles no hay verde; sin medida de memoria se dice, y no se inventa una caída", () => {
  assert.deepEqual(rojoPor({ control: { n: 0, fallas: 0, p95: null, max: null } }), ["ROJO", ["hubo_controles", "control_p95"]]);
  const sinMemoria = veredicto({ ...TRANQUILO, memoria: null });
  assert.equal(sinMemoria.color, "VERDE");
  assert.equal(sinMemoria.criterios.find((c) => c.clave === "memoria").medido, "sin medir");
  // Sin venta de control (no había prenda con stock) el resto decide.
  assert.equal(veredicto({ ...TRANQUILO, venta: { n: 0, fallas: 0, max: null } }).color, "VERDE");
});

// ---------- los argumentos y la preparación ----------

test("los argumentos: lo que viene de fábrica y lo que se puede cambiar", () => {
  assert.deepEqual(leerArgumentos([]), { modo: "correr", pool: 40, guion: "30-dic", contenedor: "supabase_db_cayla-tormenta", base: "cayla_tormenta", json: null, reintentos: true, teToca: "siempre", vueltas: 1, aLaVez: 0, actividad: 4 });
  assert.equal(leerArgumentos(["--vueltas", "2"]).vueltas, 2);
  // El tope de lecturas a la vez por petición: apagado de fábrica (0), como `CONSULTAS_A_LA_VEZ` en la web.
  assert.equal(leerArgumentos(["--a-la-vez-por-apertura", "6"]).aLaVez, 6);
  assert.equal(leerArgumentos(["--a-la-vez-por-apertura", "0"]).aLaVez, 0);
  const o = leerArgumentos(["--pool", "10", "--guion", "tres-computadoras", "--json", "/tmp/x.json", "--sin-reintentos", "--te-toca", "nunca", "--base", "otra_base", "--contenedor", "otro_db"]);
  assert.deepEqual([o.pool, o.guion, o.json, o.reintentos, o.teToca, o.base, o.contenedor], [10, "tres-computadoras", "/tmp/x.json", false, "nunca", "otra_base", "otro_db"]);
  assert.equal(leerArgumentos(["--preparar", "--actividad", "1"]).modo, "preparar");
  assert.equal(leerArgumentos(["--calibrar"]).modo, "calibrar");
});

test("se niega a lo que no debe: el contenedor compartido, la base limpia, lo que no entiende", () => {
  assert.throws(() => leerArgumentos(["--contenedor", "supabase_db_cayla-retail"]), /no corre en supabase_db_cayla-retail/);
  assert.throws(() => leerArgumentos(["--preparar", "--base", "postgres"]), /base limpia/);
  assert.throws(() => leerArgumentos(["--guion", "otro"]), /No hay guion «otro»/);
  assert.throws(() => leerArgumentos(["--pool", "0"]), /--pool/);
  assert.throws(() => leerArgumentos(["--vueltas", "1.5"]), /--vueltas/);
  assert.throws(() => leerArgumentos(["--a-la-vez-por-apertura", "-1"]), /--a-la-vez-por-apertura/);
  assert.throws(() => leerArgumentos(["--a-la-vez-por-apertura", "2.5"]), /--a-la-vez-por-apertura/);
  assert.throws(() => leerArgumentos(["--a-la-vez-por-apertura"]), /le falta su valor/);
  assert.throws(() => leerArgumentos(["--pool"]), /le falta su valor/);
  assert.throws(() => leerArgumentos(["--rapido"]), /No conozco «--rapido»/);
  assert.throws(() => leerArgumentos(["--base", "x; drop database postgres"]), /--base/);
  assert.throws(() => leerArgumentos(["--te-toca", "aveces"]), /--te-toca/);
});

test("entre cuántos núcleos se reparte el contenedor se lee de su lista", () => {
  assert.equal(nucleosDeLaLista("0,1"), 2);
  assert.equal(nucleosDeLaLista("0-9"), 10);
  assert.equal(nucleosDeLaLista("0-1,4,6-7"), 5);
  assert.equal(nucleosDeLaLista(""), null);
});

test("el tamaño de la escena: la actividad se multiplica; el catálogo y las cajas, no", () => {
  const produccion = { productos: 950, tallas: 6, cargas: 2340, recepciones: 3560, compras: 84, conteos: 2050, otros: 90, internos: 9100, traslados: 6, ventas: 5660, cambios: 45, cajasPorSede: 70, movimientosDeCaja: 710, separaciones: 12, pedidosWeb: 6, movimientosDeDinero: 490, gastos: 700, activos: 25, stock: 0.45 };
  assert.deepEqual(tamanoDeLaEscena(produccion, 1), produccion);
  const cuatro = tamanoDeLaEscena(produccion, 4);
  assert.deepEqual([cuatro.ventas, cuatro.recepciones, cuatro.internos, cuatro.gastos], [22640, 14240, 36400, 2800]);
  assert.deepEqual([cuatro.productos, cuatro.tallas, cuatro.cajasPorSede, cuatro.separaciones, cuatro.pedidosWeb, cuatro.stock], [950, 6, 70, 12, 6, 0.45]);
  // Los movimientos de caja quedan en una cantidad que la escena reparte parejo entre los ingresos y las salidas de los pedidos web.
  assert.equal(cuatro.movimientosDeCaja, 2842);
  for (const actividad of [1, 2, 3, 4, 5, 6.5]) assert.ok((tamanoDeLaEscena(produccion, actividad).movimientosDeCaja - 9) % 18 >= 7);
});
