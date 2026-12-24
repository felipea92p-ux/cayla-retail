// La copia guardada de un vocabulario (ADR-0765), SIN puerta: cómo se lee, cuándo se guarda y cuándo no. Solo servidor.
// Las pantallas no importan este archivo: usan `lib/vocabularios.ts`, que pasa la puerta antes de tocar la copia.
//
// LA REGLA (la de `lib/copia-por-version.ts`). La llave es la versión del catálogo, que la base sube con cada escritura en estas tablas
// (20260923184300 y 20261223035000): si alguien crea una sede, una categoría o un color —desde donde sea—, la versión ya es otra y la
// petición siguiente lee fresco. La versión se pregunta ANTES de leer las filas, así que lo guardado nunca es más viejo que su llave.
//
// UNA LISTA VACÍA NO SE GUARDA. Estas tablas se leen enteras o no se leen (`fn_tiene_acceso_retail()`): una lista vacía puede ser la de
// una sesión sin acceso a Retail, y guardada se la llevarían todos hasta la versión siguiente. Sin filas, se entrega lo leído y nada más.

import { cache } from "react";
import { conCopiaPorVersion } from "./copia-por-version";
import { createClient } from "./supabase/server";
import { exigir, leerTodas } from "./resultado";
import { formaDe, UBICACIONES, type FilaDe, type FilaUbicacion, type Vocabulario } from "./vocabularios-reglas";

type Respuesta = { data: unknown[] | null; error: { message: string } | null };
type Consulta = PromiseLike<Respuesta> & { order: (columna: string) => Consulta; range: (desde: number, hasta: number) => Consulta };
/** Lo justo del cliente de Supabase: las columnas salen de la definición, no de un texto fijo, así que la consulta se arma sin sus tipos. */
type ClienteDeLectura = { from: (tabla: string) => { select: (columnas: string) => Consulta } };

/** Todas las filas del vocabulario, con sus columnas y en su orden. Por páginas: PostgREST corta en 1.000 sin avisar. Lanza si falla. */
async function leerFilas<V extends Vocabulario>(supabase: unknown, v: V): Promise<FilaDe<V>[]> {
  const cliente = supabase as ClienteDeLectura;
  const respuesta = await leerTodas<unknown, { message: string }>((desde, hasta) => {
    let consulta = cliente.from(v.tabla).select(v.columnas.join(", "));
    for (const columna of v.orden) consulta = consulta.order(columna);
    return consulta.range(desde, hasta);
  });
  // Las columnas pedidas son las de la definición y sus tipos salen de la base (`FilaDe`).
  return exigir(respuesta, v.que) as FilaDe<V>[];
}

/** En vivo, con la sesión de quien pide: como se leía antes de la copia. */
export async function leerEnVivo<V extends Vocabulario>(v: V): Promise<FilaDe<V>[]> {
  return leerFilas(await createClient(), v);
}

/** Lo leído que no se guarda: sale como error para que la caché no lo tome, y se entrega igual a quien lo pidió. */
class NoSeGuarda extends Error {
  constructor(readonly filas: unknown[]) {
    super("Un vocabulario vacío no se guarda.");
  }
}

/** De la copia guardada por versión o, si no está, de la base (y entonces queda guardada). Lanza si la lectura falla. */
export async function leerCopia<V extends Vocabulario>(v: V): Promise<FilaDe<V>[]> {
  return conCopiaPorVersion([`vocabulario-${v.tabla}`, formaDe(v)], async (supabase, guardar) => {
    try {
      return await guardar(["filas"], async () => {
        const filas = await leerFilas(supabase, v);
        if (filas.length === 0) throw new NoSeGuarda(filas);
        return filas;
      });
    } catch (e) {
      if (e instanceof NoSeGuarda) return e.filas as FilaDe<V>[];
      throw e;
    }
  });
}

const marcaDelRender = cache(() => ({}));
/**
 * ¿Se está dibujando una pantalla? `cache()` de React recuerda por petición solo ahí; en una ruta `/api` o en una acción cada llamada
 * devuelve un objeto nuevo. Fuera del dibujo la copia no ahorra nada (la versión se preguntaría en cada lectura), así que allí los
 * vocabularios se leen en vivo, como antes. Si un día `cache()` dejara de recordar, esto dice «no» y todo se lee en vivo: más lento,
 * nunca distinto.
 */
export function enRender(): boolean {
  return marcaDelRender() === marcaDelRender();
}

/**
 * Las sedes, sin pasar la puerta. SOLO para `requirePersonaActualV2`, que ES la puerta y la llama cuando ya sabe quién es la cuenta
 * (para la sede que un líder eligió arriba): las pantallas usan `leerSedes` de `lib/vocabularios.ts`.
 */
export function sedesSinPuerta(): Promise<FilaUbicacion[]> {
  return enRender() ? leerCopia(UBICACIONES) : leerEnVivo(UBICACIONES);
}
