import "server-only";
import { cache } from "react";
import { SEGUNDOS_DEL_CATALOGO } from "./catalogo-servidor";
import { db, lecturaPorHuella } from "./compartido-servidor";
import { interpretarLook, interpretarLooks, type Look } from "./looks";

// Los looks son los mismos para todos los que miran la misma tienda y llevan el precio del catálogo: se comparten entre visitas.
// `tienda_looks` arma buena parte del catálogo por dentro (1,6 s de media en producción, 2026-10-16) y se pedía en cada Inicio, en «Arma
// tu look» y en cada ficha; después, una vez cada medio minuto por tienda (947 veces al día, medido el 2026-12-22). Desde el ADR-0760 van
// por huella, con la completa: qué looks se ven y qué tallas hay depende del stock. Se vuelven a pedir solo cuando cambia algo que muestran.
const looksCompartidos = lecturaPorHuella("tienda-looks-v2", SEGUNDOS_DEL_CATALOGO, "completa", async (conHuella, sedeId: string | null) => {
  const [fila] = conHuella
    ? await db()`select retail.tienda_looks(${sedeId}::uuid) as dato, retail.tienda_huella_estable() as estable, retail.tienda_huella_stock() as stock`
    : await db()`select retail.tienda_looks(${sedeId}::uuid) as dato`;
  return { dato: fila?.dato ?? null, estable: fila?.estable, stock: fila?.stock };
});
const lookCompartido = lecturaPorHuella("tienda-look-v2", SEGUNDOS_DEL_CATALOGO, "completa", async (conHuella, id: string, sedeId: string | null) => {
  const [fila] = conHuella
    ? await db()`select retail.tienda_look(${id}::uuid, ${sedeId}::uuid) as dato, retail.tienda_huella_estable() as estable, retail.tienda_huella_stock() as stock`
    : await db()`select retail.tienda_look(${id}::uuid, ${sedeId}::uuid) as dato`;
  return { dato: fila?.dato ?? null, estable: fila?.estable, stock: fila?.stock };
});

/** «Arma tu look»: los looks que se ven, al precio de la tienda `sedeId` (o, sin ella, al mayor entre las tiendas de la web). Si la base no
 *  responde (o responde algo raro), `null`: la página dice que no se pudieron cargar y se puede volver a intentar; nunca se cae. Una vez
 *  por petición y tienda. */
export const leerLooks = cache(async (sedeId: string | null): Promise<{ sede: string | null; looks: Look[] } | null> => {
  try {
    return interpretarLooks(await looksCompartidos(sedeId));
  } catch (error) {
    console.error(JSON.stringify({ evento: "tienda_looks_fallo", mensaje: error instanceof Error ? error.message : String(error) }));
    return null;
  }
});

/** Un look con las tallas de cada prenda (`look: null` si ya no se ve). Una sola lectura por visita aunque la pidan el título y la página
 *  (`cache` de React, por petición). */
export const leerLook = cache(async (id: string, sedeId: string | null): Promise<{ sede: string | null; look: Look | null } | null> => {
  try {
    return interpretarLook(await lookCompartido(id, sedeId));
  } catch (error) {
    console.error(JSON.stringify({ evento: "tienda_look_fallo", mensaje: error instanceof Error ? error.message : String(error) }));
    return null;
  }
});
