import type { PasoDeAvance } from "./puntos-avance";
import type { EstadoDeLaTarjeta } from "./recepcion-tallas-reglas";
import { conMiles } from "./recepcion-modelos-reglas";

// Los pasos de UN modelo en Recibir ▸ Contar (ADR-0699, Felipe 2026-11-24): lo que le queda para salir a la venta, siempre a la vista arriba de la placa.
// Cuántas → Crear (solo si es nueva y todavía no está en el catálogo) → Tallas → Llevar. Antes la placa numeraba dos (1 · cuántas, 2 · tallas) y crear y llevar
// vivían escondidos en la tarjeta de tallas: lo nuevo quedaba «para después» sin que nadie lo decidiera, y se terminaba en otra visita (Por terminar).
//
//
// «Siguiente» y la flecha de volver (act. 2026-12-07, Felipe: «hago clic una vez y me hace ir al siguiente paso, no debe ser así. Tiene que haber botones
// para pasar de etapa o regresar»). Al guardar el primer «+», el paso «Cuántas» se daba por hecho y la placa abría el siguiente: contar de una en una era
// imposible. Ahora la persona dice qué paso mira (`elegido`): «Cuántas» se queda abierto mientras se cuenta y solo avanza con «Siguiente» (o Enter, o
// «Llegaron las N»); Crear, Tallas y Llevar avanzan solos al hacerse. La flecha de volver lleva al paso de antes que se puede volver a mirar: lo contado
// (con su candado: nunca baja de lo que ya entró al stock, el `minimo` del Dial) y las tallas ya repartidas. Crear no: la prenda ya existe, y cambiarla es
// «Es otra prenda».
//
// CONTRATO
//   PROMETE: dado lo que la pantalla ya sabe del modelo (lo contado, si está en el catálogo, cómo va su tarjeta de tallas) y el paso que la persona eligió
//            mirar, la lista de pasos en orden con su estado para `<PuntosAvance>`: a lo más UNO abierto, y los anteriores a él hechos. `null` si al modelo no
//            le queda nada que hacer en pasos (no llegó). `navegacionDelPaso` dice adónde va la flecha de volver y si va «Siguiente».
//   ASUME:   que `tarjeta` sale de `estadoDeLaTarjeta` (recepcion-tallas-reglas.ts): este archivo no decide qué está repartido ni qué está en el stock, solo lo dibuja.
//   NO HACE: no guarda ni abre nada; qué hace tocar un paso lo decide la pantalla por su `clave`. Un paso elegido que no se puede mirar (uno que todavía
//            no toca, o Crear ya hecho) no cuenta: se abre lo que toca.

export type ClavePaso = "cuantas" | "crear" | "tallas" | "llevar";

export type PasoDelModelo = PasoDeAvance & {
  clave: ClavePaso;
  nombre: string;
  nombreCorto: string;
  /** Cómo va ese paso, en palabras: sale al pasar el mouse y lo lee el lector de pantalla. */
  detalle: string;
  /** Se puede volver a mirar con la flecha o con «Cambiar»: lo contado y las tallas ya repartidas, mientras no esté todo en el stock. */
  revisable: boolean;
};

export type ModeloParaPasos = {
  /** Ya se dijo cuántas llegaron (aunque sea 0). */
  hayConteo: boolean;
  contadas: number;
  enStock: number;
  /** Lo anotó Compras como prenda nueva (o se agregó al contar), no una reposición. */
  esNuevo: boolean;
  /** Ya tiene su prenda en el catálogo (recién creada o elegida). */
  enCatalogo: boolean;
  /** Lo que dice la tarjeta de tallas; `null` sin modelo. */
  tarjeta: EstadoDeLaTarjeta | null;
  /** Lo repartido que todavía no entró al stock. */
  repartidas: number;
};

const LLENO: ReadonlySet<EstadoDeLaTarjeta> = new Set(["lista", "en-stock"]);

export function pasosDelModelo(m: ModeloParaPasos, elegido: ClavePaso | null = null): PasoDelModelo[] | null {
  // No llegó: no le queda nada. Lo que no cuadró se responde al cerrar. Salvo que la persona siga en «Cuántas» (lo acaba de poner en cero y no dijo «Siguiente»).
  if (m.hayConteo && m.contadas === 0 && elegido !== "cuantas") return null;
  const todoEnStock = m.tarjeta === "en-stock";
  const creada = m.enCatalogo || m.enStock > 0;
  const porRepartir = Math.max(0, m.contadas - m.enStock);

  const tallasHechas = m.tarjeta != null && LLENO.has(m.tarjeta);
  // En orden: el primero que no está hecho es el que toca, y lo de después espera, aunque los datos digan otra cosa (un paso no se salta).
  const hechos: [ClavePaso, boolean][] = [["cuantas", m.hayConteo], ...(m.esNuevo ? [["crear", creada] as [ClavePaso, boolean]] : []), ["tallas", tallasHechas], ["llevar", todoEnStock]];
  const iToca = hechos.findIndex(([, hecho]) => !hecho);
  const revisable = (clave: ClavePaso): boolean => !todoEnStock && (clave === "cuantas" || (clave === "tallas" && tallasHechas));
  // Lo que la persona eligió mirar vale si es un paso de antes de lo que toca (o lo que toca) y se puede volver a mirar; si no, se abre lo que toca.
  const iElegido = elegido ? hechos.findIndex(([c]) => c === elegido) : -1;
  const iAbierto = elegido && iElegido >= 0 && (iToca === -1 || iElegido <= iToca) && (iElegido === iToca || revisable(elegido)) ? iElegido : iToca;
  const estadoDe = (clave: ClavePaso): PasoDeAvance["estado"] => {
    const i = hechos.findIndex(([c]) => c === clave);
    return i === iAbierto ? "abierto" : iToca === -1 || i < iToca ? "hecho" : "pendiente";
  };
  const cuantas = estadoDe("cuantas");
  const crear = m.esNuevo ? estadoDe("crear") : null;
  const tallas = estadoDe("tallas");
  const llevar = estadoDe("llevar");

  const pasos: Omit<PasoDelModelo, "numero">[] = [
    {
      clave: "cuantas",
      nombre: "Cuántas llegaron",
      nombreCorto: "Cuántas",
      detalle: m.hayConteo ? `Contaste ${conMiles(m.contadas)}` : "Sin contar",
      estado: cuantas,
      abrible: true,
      revisable: revisable("cuantas"),
    },
    ...(crear
      ? [
          {
            clave: "crear" as const,
            nombre: "Crear la prenda",
            nombreCorto: "Crear",
            detalle: creada ? "Ya está en el catálogo" : "Es nueva: créala para venderla hoy",
            estado: crear,
            abrible: crear !== "pendiente",
            revisable: false,
          },
        ]
      : []),
    {
      clave: "tallas",
      nombre: "Tallas y colores",
      nombreCorto: "Tallas",
      detalle: todoEnStock ? "Ya repartidas" : tallasHechas ? `Repartidas las ${conMiles(porRepartir)}` : `Repartidas ${conMiles(m.repartidas)} de ${conMiles(porRepartir)}`,
      estado: tallas,
      abrible: tallas !== "pendiente" && !todoEnStock,
      revisable: revisable("tallas"),
    },
    {
      clave: "llevar",
      nombre: "Llevar al stock",
      nombreCorto: "Llevar",
      detalle: todoEnStock ? "Ya está a la venta" : tallasHechas ? "Lista para llevar" : "Primero sus tallas",
      estado: llevar,
      abrible: false,
      revisable: false,
    },
  ];
  return pasos.map((p, i) => ({ ...p, numero: i + 1 }));
}

export type NavegacionDelPaso = {
  /** Adónde lleva la flecha de volver: el paso de antes más cercano que se puede volver a mirar. `null` en el primero (su lugar se guarda). */
  anterior: ClavePaso | null;
  /**
   * «Siguiente» a la vista: en «Cuántas», que espera a que la persona diga que terminó de contar, y en un paso ya hecho al que se volvió (sin él no
   * habría cómo seguir sin cambiar nada). Crear, Tallas y Llevar, cuando son lo que toca, avanzan solos al hacerse.
   */
  siguiente: boolean;
};

/** La flecha de volver y «Siguiente» del paso abierto. `null` sin paso abierto (todo en el stock). */
export function navegacionDelPaso(pasos: readonly PasoDelModelo[]): NavegacionDelPaso | null {
  const i = pasos.findIndex((p) => p.estado === "abierto");
  if (i < 0) return null;
  const abierto = pasos[i];
  const anterior = pasos.slice(0, i).findLast((p) => p.revisable)?.clave ?? null;
  return { anterior, siguiente: abierto.clave === "cuantas" || abierto.revisable };
}
