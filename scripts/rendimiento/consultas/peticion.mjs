/**
 * La «petición» en que corre cada pantalla al medirla (ADR-0767): lo que Next guarda de cada petición y que la web lee con
 * `cookies()`, `headers()`, `after()`, `cache()` y `unstable_cache()`.
 *
 * Como en Next, la petición viaja con el contexto (`AsyncLocalStorage`), no en una variable suelta: si una pantalla falla a medias,
 * lo que le quedó corriendo sigue siendo SUYO (sus consultas no se le cuentan a la pantalla que se mide después).
 */
import { AsyncLocalStorage } from "node:async_hooks";

const enCurso = new AsyncLocalStorage();
/** Lo que `unstable_cache` guardó: sobrevive entre peticiones, como la caché de Vercel entre visitas. */
const copiaEntreVisitas = new Map();
/** Marca lo que corre DENTRO de una copia guardada: ahí Next no deja leer `cookies()` ni `headers()`. */
export const dentroDeUnaCopia = new AsyncLocalStorage();

/** La petición dentro de la que corre quien pregunta, o `null` fuera de toda petición (ahí `cookies()` y `after()` lanzan, como en Next). */
export const peticionEnCurso = () => enCurso.getStore() ?? null;

/**
 * Una petición nueva: su almacén de cookies (el mismo objeto mientras dure), sus encabezados, su memoria de `cache()`, lo que dejó
 * para después (`after`), su base de mentira y lo que escribió en la consola.
 */
export function nuevaPeticion({ cookies = [], encabezados = {}, base }) {
  const porNombre = new Map(cookies.map((c) => [c.name, c]));
  const almacen = {
    get: (nombre) => porNombre.get(nombre),
    getAll: () => [...porNombre.values()],
    has: (nombre) => porNombre.has(nombre),
    // Mientras se arma una pantalla las cookies son de solo lectura (`createClient` ya lo espera).
    set() {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
    },
    delete() {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler.");
    },
  };
  return { cookies: Promise.resolve(almacen), encabezados: Promise.resolve(new Headers(encabezados)), recordado: new Map(), despues: [], base, lineas: [], avisos: [] };
}

/** Corre un trabajo dentro de una petición: todo lo que arranque desde ahí (también lo que quede pendiente) le pertenece. */
export const dentroDe = (peticion, trabajo) => enCurso.run(peticion, trabajo);

/** La respuesta terminó de salir: corre lo que la petición le pasó a `after()`. */
export async function cerrar(peticion) {
  for (const tarea of peticion.despues.splice(0)) await enCurso.run(peticion, tarea);
}

export const copia = {
  tiene: (llave) => copiaEntreVisitas.has(llave),
  leer: (llave) => copiaEntreVisitas.get(llave),
  guardar: (llave, valor) => void copiaEntreVisitas.set(llave, valor),
  /** Como la primera visita después de que alguien cambió el catálogo: no hay nada guardado. */
  vaciar: () => copiaEntreVisitas.clear(),
};
