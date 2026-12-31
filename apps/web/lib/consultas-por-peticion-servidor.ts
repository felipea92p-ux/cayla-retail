// Lo de Next de `consultas-por-peticion.ts` (ADR-0767): a qué petición pertenece cada consulta y cuándo se escribe su línea.
//
// EL ALCANCE DE UNA PETICIÓN. Hace falta saber qué consultas son de la MISMA petición, en un Server Component, en una acción y en una
// ruta `/api`. Leído en `node_modules/next` (16.5.2) y comprobado en `consultas-por-peticion-next.test.ts`:
//   · `cache()` de React NO sirve: solo recuerda mientras se arma una pantalla. En una ruta `/api` o en una acción no hay armado, y cada
//     llamada devuelve algo nuevo (`react-server-dom-turbopack-server`, `getCacheForType`: sin petición, un `Map` nuevo cada vez).
//   · Next guarda cada petición en su `AsyncLocalStorage` y de ahí sale `cookies()`: `await cookies()` devuelve SIEMPRE el mismo objeto
//     dentro de una petición y otro distinto en la siguiente (`next/dist/server/request/cookies.js`). Ese objeto ya lo tiene
//     `createClient()` en la mano, así que es la llave: no se agrega ninguna espera ni se importa nada interno de Next.
//   Una acción de servidor tiene dos almacenes (uno mientras corre la acción, que puede escribir cookies, y otro para la pantalla que
//   se vuelve a armar): deja dos líneas, la de la acción y la de la pantalla. Fuera de una petición (una prueba, un script) `cookies()`
//   ya lanzaba antes de llegar aquí; y si aquí falla algo, no se cuenta y el cliente de Supabase sale como siempre.
//
// LA LÍNEA. Se escribe con `after()` de Next, cuando la respuesta ya salió (como `existencias_tramos`): no le suma nada a la espera de
// nadie. Se programa recién cuando la cuenta llega al umbral, así que en producción una petición liviana no llama a `after` ni escribe
// nada. Es una línea del registro del servidor (`console.info`), no un aviso: aquí no se llama a Sentry ni a `capturarError`.
//
// EL TOPE. Con `CONSULTAS_A_LA_VEZ` (apagada de fábrica), las consultas de UNA petición viajan de a tantas y las demás esperan en fila.
// Como la medición es una por petición, la fila también: una petición nunca espera por las consultas de otra.
//
// LAS LECTURAS QUE LA BASE RECHAZA POR OCUPADA, Y EL PLAZO (ADR-0786). Debajo del contador va SIEMPRE, se cuente o no, la fila de
// `lectura-ocupada.ts`, también una por petición (la misma llave): una lectura rechazada (HTTP 429, `code: PT429`) espera ahí su turno y
// se vuelve a pedir probando de a una, y ningún pedido a la base espera más de 20 s. Va debajo para que un reintento no cuente como otra
// consulta de la pantalla; la línea dice aparte lo que pasó en esa fila. Por eso el cliente de Supabase del servidor ya no se crea
// nunca sin `fetch` propio: con la línea apagada y sin tope, queda la fila sola.

import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { crearMedicion, lineaDeDesarrollo, lineaDeRegistro, opcionesDelEntorno } from "./consultas-por-peticion";
import { crearFilaDeLecturas } from "./lectura-ocupada";

/** El `fetch` de cada petición, por su almacén de cookies. El `WeakMap` lo suelta solo cuando la petición termina. */
const fetchDeCadaPeticion = new WeakMap<object, typeof fetch>();

// Mientras se arma una pantalla, `cache()` devuelve lo mismo cada vez; fuera de eso, algo nuevo. Next junta las lecturas idénticas con
// ese mismo `cache()` (`dedupe-fetch.js`): si aquí da lo mismo dos veces, ahora mismo las está juntando.
// (Si algún React no trajera `cache`, este archivo no puede fallar al cargar: lo importa el cliente de Supabase de toda la web.)
const sonda = typeof cache === "function" ? cache(() => ({})) : () => ({});
const nextJuntaIdenticas = () => sonda() === sonda();

/**
 * El `fetch` de la petición dueña de `alcance` (el almacén de cookies que devolvió `await cookies()`): el mismo para todos los clientes
 * de Supabase de esa petición. Cuenta sus consultas y, con el tope encendido, las hace viajar de a tantas (ADR-0767); y siempre pone en
 * fila las lecturas que la base rechaza por ocupada y corta a los 20 s el pedido sin respuesta (ADR-0786). `undefined` solo si aquí
 * falla algo: ese cliente se crea como siempre.
 */
export function fetchQueCuenta(alcance: object): typeof fetch | undefined {
  try {
    const guardado = fetchDeCadaPeticion.get(alcance);
    if (guardado) return guardado;
    const nuevo = crearFetchDeLaPeticion();
    fetchDeCadaPeticion.set(alcance, nuevo);
    return nuevo;
  } catch {
    // relleno-a-proposito: si aquí falla algo, esa petición no se cuenta ni hace fila, y el cliente de Supabase sale como siempre.
    return undefined;
  }
}

function crearFetchDeLaPeticion(): typeof fetch {
  // La fila de las rechazadas y el plazo: siempre. Le pregunta a Next lo mismo que el contador (si ahora junta las lecturas idénticas)
  // para no ponerle señal a una lectura que Next respondería con otra.
  const fila = crearFilaDeLecturas({ juntaLecturas: nextJuntaIdenticas });
  const { avisoDesde, formato, aLaVez, hayAlgoQueHacer } = opcionesDelEntorno({
    entorno: process.env.NODE_ENV,
    avisoDesde: process.env.CONSULTAS_AVISO_DESDE,
    aLaVez: process.env.CONSULTAS_A_LA_VEZ,
  });
  // Con la línea apagada y sin tope no se cuenta nada: queda la fila sola.
  if (!hayAlgoQueHacer) return fila.fetch;

  // El contexto de ESTA petición, para volver a él cuando toque programar la línea: la consulta que cruza el umbral puede salir desde
  // dentro de una copia guardada (`unstable_cache`), y ahí Next no deja leer los encabezados.
  const enLaPeticion = AsyncLocalStorage.snapshot();
  let programada = false;
  const medicion = crearMedicion({
    // Debajo del contador: una lectura que se reintenta es UNA consulta de la pantalla.
    fetch: fila.fetch,
    aLaVez,
    juntaIdenticas: nextJuntaIdenticas,
    alContar(total) {
      // Con la línea apagada (`CONSULTAS_AVISO_DESDE=0`) y el tope encendido, se hace fila y no se escribe nada.
      if (programada || avisoDesde === 0 || total < avisoDesde) return;
      // Un solo intento: si `after` lanza (no hay petición, o el entorno no sabe esperar), esta medición se queda sin línea y nada más.
      programada = true;
      enLaPeticion(() => {
        // La pantalla que se pidió la anota `proxy.ts` en `x-cayla-ruta`. Se PIDE ahora (dentro de `after` Next ya no deja) y se
        // espera recién al escribir la línea: aquí no se espera nada. `headers()` va dentro de una promesa para que también lo que
        // lanza en el acto termine en «sin pantalla» («?»): esta lectura es solo la etiqueta de la línea, y la petición ya es
        // dinámica desde antes (para llegar aquí `createClient()` tuvo que leer `cookies()`), así que no hay nada de Next que relanzar.
        const ruta = new Promise<Awaited<ReturnType<typeof headers>>>((resolver) => resolver(headers())).then(
          (h) => h.get("x-cayla-ruta"),
          () => null, // relleno-a-proposito: sin encabezados la línea sale igual, sin decir qué pantalla era.
        );
        after(async () => {
          const pantalla = await ruta;
          const foto = medicion.foto();
          const deLaFila = fila.foto();
          console.info(formato === "desarrollo" ? lineaDeDesarrollo(pantalla, foto, deLaFila) : JSON.stringify(lineaDeRegistro(pantalla, foto, deLaFila)));
        });
      });
    },
  });
  return medicion.fetch;
}
