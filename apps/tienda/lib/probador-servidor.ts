import "server-only";
import { cache } from "react";
import { SEGUNDOS_DEL_CATALOGO } from "./catalogo-servidor";
import { db, lecturaConNiveles } from "./compartido-servidor";
import { probadorConNiveles } from "./niveles";
import { interpretarProbador, type LecturaProbador } from "./probador";

// Lo del probador (ADR-0434, actividad 4) es igual para todos los que miran la misma tienda: el largo, los recortes y el precio y el
// stock de cada color. Se revisa el mismo medio minuto que el catálogo, con el que se junta en la página: cien clientes armando su look a
// la vez son una consulta a la base, no cien. Como el catálogo (ADR-0760), una venta no lo rearma: `retail.tienda_probador` se guarda bajo
// la huella ESTABLE y el stock de cada color lo pone `probadorConNiveles` desde `retail.tienda_niveles` (`lecturaConNiveles`).
const probadorCompartido = lecturaConNiveles(
  "tienda-probador-v3",
  SEGUNDOS_DEL_CATALOGO,
  async (conHuella, sedeId: string | null) => {
    const [fila] = conHuella
      ? await db()`select retail.tienda_probador(${sedeId}::uuid) as dato, retail.tienda_huella_estable() as estable`
      : await db()`select retail.tienda_probador(${sedeId}::uuid) as dato`;
    return { dato: fila?.dato ?? null, estable: fila?.estable };
  },
  probadorConNiveles,
);

/** La lectura ya interpretada, o `null` (y una línea en el registro) si la base no respondió o respondió algo raro. */
async function interpretada(lectura: Promise<unknown>): Promise<LecturaProbador | null> {
  try {
    return interpretarProbador(await lectura);
  } catch (error) {
    console.error(JSON.stringify({ evento: "tienda_probador_fallo", mensaje: error instanceof Error ? error.message : String(error) }));
    return null;
  }
}

/** Lo del probador para la tienda `sedeId` (o, sin ella, «Todas»). Si la base no responde (o responde algo raro), `null`: la página dice
 *  que no se pudo cargar y se puede volver a intentar; nunca se cae. Una vez por petición y tienda. */
export const leerProbador = cache((sedeId: string | null) => interpretada(probadorCompartido(sedeId)));
