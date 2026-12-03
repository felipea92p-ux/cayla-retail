import { getUbicaciones } from "@/lib/ubicaciones";
import { getFilasRecientesDeSede } from "@/lib/resumen-inventario";
import { loteMasAntiguoConSaldo } from "@/lib/insumos-reglas";
import { demandaPorSede, type DemandaDeSede, type SedeConFilas } from "@/lib/produccion-por-tienda";
import { demandaDeLaRed, enProduccionPorVariante, productosParaRendimiento, rendimientoMedido, type DemandaVariante, type Rendimiento } from "@/lib/produccion-decision-reglas";
import type { InsumoVista, ConsumoDeOrden } from "@/lib/insumos";
import type { LineaPorRecibir } from "@/lib/recibir-produccion-reglas";
import type { ModeloProducible, OrdenProduccion } from "@/lib/produccion";
import type { Tolerado } from "@/lib/resultado";
import { getMotorDeLaRed, type MotorDeLaRed } from "@/lib/motor-demanda";
import { unstable_rethrow } from "next/navigation";

// Nueva orden con decisión (ADR-0133, F5): lo que se calcula en el servidor para que el formulario aconseje ANTES de abrir la orden. Solo para el
// líder (ventas y stock de toda la red, costos de insumos). Es información SECUNDARIA: si falla, «Nueva orden» sigue funcionando como siempre y avisa.
// Sin esquema nuevo: lee lo que ya existe —el ritmo y el stock de cada sede (`fn_resumen_variantes`, las mismas reglas de Inventario), el consumo real
// de las órdenes cerradas, el saldo de Insumos y lo facturado que aún no llegó.

export type SaldoInsumoDecision = { insumoId: string; nombre: string; unidad: InsumoVista["unidad"]; saldo: number; porLlegar: number; costoUnitario: number | null };

export type DecisionProduccion = {
  /** Una fila por variante de los modelos producibles con datos en la red. */
  demanda: DemandaVariante[];
  /** Lo que ya se está fabricando por variante (órdenes de producción abiertas). */
  enProduccion: Record<string, number>;
  /** Rendimiento medido por modelo (solo modelos con órdenes cerradas y consumo registrado). */
  rendimientoPorModelo: Record<string, Rendimiento[]>;
  /** Saldo, lo que viene y el costo del lote que se usaría, por insumo. */
  insumos: SaldoInsumoDecision[];
  /** Lo que dice el motor de demanda (ADR-0347), AL LADO de la curva de arriba, sin reemplazarla (Felipe, 2026-10-05). Solo hablan las
   *  tiendas que cumplen ADR-0346. Si no se pudo leer, `null`: la curva de siempre sigue igual. */
  motor: MotorDeLaRed | null;
  /** Lo de CADA sede por variante (la hoja «Ver el modelo» del Resumen: «¿qué tienda lo vende?»). Solo viene si se pide con `conSedes`: «Nueva orden» manda esta decisión entera al
   *  navegador y no lo necesita. */
  sedes?: DemandaDeSede[];
};

/**
 * Lo que la decisión lee de la RED: el ritmo y el stock de cada sede (`fn_resumen_variantes_json`, una por sede) y, si se pide, el motor de demanda.
 * Nada de eso depende de las órdenes, los modelos ni los insumos que lee la página, así que la página lo lanza AL EMPEZAR (`leerLaRed`), en paralelo
 * con sus otras lecturas, y se lo pasa a `getDecisionProduccion`. Antes esperaba a que esas lecturas terminaran: medido en producción el 2026-12-03, el
 * Resumen de Producción tardaba ~6,7 s, y ~4,3 s eran estas lecturas puestas en fila detrás de las demás.
 *
 * Nunca rechaza: un error viaja dentro (`error`) y lo atiende `getDecisionProduccion`, que avisa y deja la pantalla en pie. Así, si la página se cae
 * antes de esperarla, no queda un rechazo suelto en el servidor.
 */
export type LecturaDeLaRed = { conFilas: SedeConFilas[]; motor: MotorDeLaRed | null } | { error: unknown };

export function leerLaRed(opciones: {
  /** El motor de demanda (ADR-0347) son DOS lecturas pesadas por tienda (~2 s cada una en producción, 2026-12-03) y solo lo muestra «Nueva orden».
   *  El Resumen no lo pide: antes lo leía y lo tiraba, y sus 6 lecturas competían por la base con las 4 que sí usa. */
  conMotor: boolean;
}): Promise<LecturaDeLaRed> {
  // El motor va aparte y tolera su propia falla: si se cae, la curva de siempre no se pierde.
  const motor = opciones.conMotor
    ? getMotorDeLaRed().catch((e: unknown) => {
        console.error("motor de demanda:", e);
        return null;
      })
    : Promise.resolve(null);
  const leer = async () => {
    const sedes = await getUbicaciones();
    const conFilas = await Promise.all(sedes.map(async (u) => ({ id: u.id, nombre: u.nombre, tipo: u.tipo, filas: await getFilasRecientesDeSede(u.id) })));
    return { conFilas, motor: await motor };
  };
  // No es relleno: el error viaja entero y `getDecisionProduccion` lo atiende (lo vuelve a lanzar si es de Next; si no, avisa en pantalla).
  return leer().catch((error: unknown) => ({ error }));
}

export async function getDecisionProduccion(args: {
  modelos: ModeloProducible[];
  ordenes: OrdenProduccion[];
  insumos: InsumoVista[];
  consumosPorOrden: Record<string, ConsumoDeOrden[]>;
  lineasPorRecibir: LineaPorRecibir[];
  /** La lectura de la red, lanzada por la página al empezar (`leerLaRed`). */
  red: Promise<LecturaDeLaRed>;
  /** Suma `sedes` (lo de cada sede, por variante) al resultado. */
  conSedes?: boolean;
}): Promise<Tolerado<DecisionProduccion>> {
  try {
    const red = await args.red;
    if ("error" in red) throw red.error;
    const { conFilas, motor } = red;
    const variantesDeModelos = new Set(args.modelos.flatMap((m) => m.variantes.map((v) => v.varianteId)));
    const demanda = [...demandaDeLaRed(conFilas).values()].filter((d) => variantesDeModelos.has(d.varianteId));

    const rendimientoPorModelo: Record<string, Rendimiento[]> = {};
    // Los modelos que se ofrecen más todo producto con una orden: el Resumen ofrece solo lo producible, pero una orden abierta de un modelo que dejó de
    // ofrecerse igual necesita su tela (ver `productosParaRendimiento`).
    for (const productoId of productosParaRendimiento(args.modelos, args.ordenes)) {
      const r = rendimientoMedido(productoId, args.ordenes, args.consumosPorOrden);
      if (r.length > 0) rendimientoPorModelo[productoId] = r;
    }

    const porLlegar = new Map<string, number>();
    for (const l of args.lineasPorRecibir) porLlegar.set(l.insumoId, (porLlegar.get(l.insumoId) ?? 0) + Math.max(0, l.pendiente));

    return {
      datos: {
        demanda,
        enProduccion: Object.fromEntries(enProduccionPorVariante(args.ordenes)),
        rendimientoPorModelo,
        insumos: args.insumos.map((i) => {
          const lote = loteMasAntiguoConSaldo(i.lotes) ?? i.lotes[i.lotes.length - 1] ?? null;
          return { insumoId: i.id, nombre: i.nombre, unidad: i.unidad, saldo: i.saldo, porLlegar: porLlegar.get(i.id) ?? 0, costoUnitario: lote?.costoUnitario ?? null };
        }),
        motor,
        ...(args.conSedes ? { sedes: demandaPorSede(conFilas, variantesDeModelos) } : {}),
      },
      fallo: null,
    };
  } catch (e) {
    unstable_rethrow(e);
    return { datos: null, fallo: "No se pudo calcular la sugerencia de la red. Puedes abrir la orden igual, con tus cantidades." };
  }
}
