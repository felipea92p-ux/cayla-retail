import "server-only";
import { createClient } from "@/lib/supabase/server";
import { tolerar } from "@/lib/resultado";
import {
  conQuienLaAbrio,
  diaAnterior,
  getHistorialCierres,
  getPagosDelDia,
  getTableroCaja,
  leerHistorialCierres,
  leerMovimientosCaja,
  leerVentasDeCaja,
  type CajaAbiertaSinNombre,
} from "@/lib/caja";
import { armarContextoTableroCaja, leerPosventaDeCaja, leerVecinasDelTablero } from "@/lib/caja-tablero";
import type { VentaDelTurno } from "@/lib/caja-tablero-reglas";
import { tickets, vendidoHasta } from "@/lib/caja-comparativa-reglas";
import { getCategoriasGasto, getContextoGastos, getGastosDeCaja, getProveedoresParaGasto } from "@/lib/gastos";
import { DIAS_FRECUENCIA, ordenarPorFrecuencia } from "@/lib/gasto-rapido-reglas";
import { diaYHoraLima, hoyLima } from "@/lib/fechas-lima";
import { getUbicaciones } from "@/lib/ubicaciones";
import { horaCierreDeLaCaja } from "@/lib/recordatorio-cierre";
import { getEmpresasAqui } from "@/lib/empresas-de-sede";
import { getVendidoPorEmpresaDeCajas } from "@/lib/vendido-por-empresa";
import { repartoDeEmpresas } from "@/lib/vendido-por-empresa-reglas";
import { getParametrosCaja } from "@/lib/configuracion";
import { conLosMismosNombres } from "@/lib/nombres-de-personas";

// Lo que `/caja` le pide a la base al abrirse (ADR-0764). Vive aquí y no en `page.tsx` para poder CONTARLO: la prueba
// (`caja-carga.test.ts`) corre estas dos funciones contra una base de mentira y falla si la pantalla vuelve a pedir de más.
//
// LO QUE CAMBIÓ, sin tocar una sola cifra (mismas funciones de la base, mismos argumentos). Medido con esa prueba, para un líder con
// la caja abierta: de 37 consultas en 7 rondas a 27 en 3.
//  · Los nombres de las personas se preguntan UNA vez para los movimientos, los cambios y devoluciones, los cierres y las ventas
//    (`conLosMismosNombres`): eran cuatro idas a `fn_nombres_personas`.
//  · Cada cierre trae su fondo y sus traslados en su misma consulta (`leerHistorialCierres`): eran cuatro, tres de ellas a `cajas`.
//  · Los gastos de la tienda se leen una vez (los 90 días del mosaico): los de hoy, para la tarjeta, salen de esa lista.
//  · «Devoluciones por aprobar» cuenta (`contarDevolucionesPendientes`): antes traía la lista entera, con sus prendas, para medirla.
//  · Lo que no depende de nada más que de la caja sale junto: el tablero de las pantallas vecinas ya no espera a la primera tanda,
//    y la primera tanda ya no espera el nombre de quien abrió la caja.
//
// LO QUE NO CAMBIA: qué lectura tumba la pantalla y cuál no. Las cifras, los movimientos, el historial y los nombres de quien abrió,
// registró o cerró siguen siendo `exigir` (sin ellos Caja no se dibuja); la comparación con ayer, las ventas, los gastos, las
// tarjetas vecinas y el reparto por empresa siguen llegando `null` y la pantalla lo dice.

/** Lo que la cuenta puede hacer en Caja, ya resuelto por la página (`puede`, `veModulo`): aquí no se mira la sesión. */
export type PermisosDeCaja = {
  /** Cerrar la caja (`gestionarCaja`). */
  cerrarCaja: boolean;
  /** El módulo Gastos (`registrarGastos`). */
  registrarGastos: boolean;
  apartados: boolean;
  cambios: boolean;
  devoluciones: boolean;
  traslados: boolean;
  facturar: boolean;
  ajustarInventario: boolean;
};

/**
 * Sin caja (ADR-0186): el último cierre de la sede da el contexto y el monto que debería estar en el cajón. Con los últimos 7 de la
 * sede se dibuja además la racha de «Último cierre» (2026-10-08). Con la caja cerrada también se ve lo que ayuda a abrir bien (maqueta
 * «2 · Hoja con resumen», 2026-11-03): lo vendido ayer, la meta de hoy y la hora de cierre. Cada lectura puede fallar sola
 * (principio 9): lo que no llegue, no se dibuja. Las cuatro van a la vez.
 */
export async function cargarCajaCerrada(ubicacionId: string) {
  const hoy = hoyLima();
  const [cierresRecientes, pagosAyer, parametros, ubicaciones] = await Promise.all([
    getHistorialCierres(7, false, ubicacionId),
    getPagosDelDia(ubicacionId, diaAnterior(hoy)),
    getParametrosCaja(ubicacionId, hoy),
    getUbicaciones(),
  ]);
  const sede = ubicaciones.find((u) => u.id === ubicacionId) ?? null;
  return {
    cierresRecientes,
    ultimoCierre: cierresRecientes[0] ?? null,
    ayer: pagosAyer ? { total: vendidoHasta(pagosAyer, null), ventas: tickets(pagosAyer) } : null,
    meta: parametros ? parametros.meta : (sede?.metaVentaDiaria ?? null),
    horaCierre: sede?.horaCierre ?? null,
  };
}

/** Con la caja abierta: todo lo que dibuja el tablero. `abierta` es la caja tal como salió de `getCajaAbiertaSinNombre`. */
export async function cargarCajaAbierta(abierta: CajaAbiertaSinNombre, p: PermisosDeCaja) {
  const supabase = await createClient();
  const cajaId = abierta.id;
  const ubicacionId = abierta.ubicacionId;
  // Registrar el gasto de hoy desde la caja es una función de Caja (ADR-0491, sobre ADR-0306): lo hace quien maneja la caja, con o sin
  // el módulo Gastos. El formulario completo (otra fecha, a crédito, un proveedor nuevo) sigue siendo de Gastos. El candado real es
  // `fn_puede_registrar_gasto`.
  const gastoDesdeCaja = p.registrarGastos || p.cerrarCaja;
  const hoy = hoyLima();
  const permisosDelTablero = {
    apartados: p.apartados,
    gastos: gastoDesdeCaja,
    gastosEnFinanzas: p.registrarGastos,
    cambios: p.cambios,
    devoluciones: p.devoluciones,
    traslados: p.traslados,
    facturar: p.facturar,
    ajustarInventario: p.ajustarInventario,
  };

  // Todo lo de aquí abajo sale en la MISMA ronda: nada espera a nada, salvo lo que se dice en su línea. Las promesas se crean juntas y
  // se esperan juntas en el `Promise.all` del final (ningún `await` en medio: una que falle sola no queda sin quien la reciba).
  const ubicacionesP = getUbicaciones();
  // Los gastos de la tienda de los últimos 90 días: el mosaico del gasto rápido los ordena por frecuencia y la tarjeta «Gastos del
  // turno» toma los de hoy. Una lectura para las dos (antes, `fn_gastos_de_caja` dos veces).
  const gastosRecientesP = gastoDesdeCaja ? getGastosDeCaja(ubicacionId, diasAntes(hoy, DIAS_FRECUENCIA)) : null;
  // Las cuatro lecturas que muestran «quién lo hizo» y, apenas llegan, UNA pregunta de nombres para todas.
  const conNombresP = Promise.all([
    leerMovimientosCaja(cajaId),
    // Cambios y devoluciones de esta caja: van en «Movimientos del turno» (mueven el cajón) y en su tarjeta, con una sola lectura.
    leerPosventaDeCaja(cajaId),
    leerHistorialCierres(),
    // Las de ESTA caja, también las de antes de la medianoche: las que suma el cuadre (lista, ritmo y aviso de venta nueva).
    leerVentasDeCaja(cajaId),
  ]).then((lecturas) => conLosMismosNombres(lecturas));
  // El cierre del día en que se abrió esta caja, el mismo que usa el Marcador (nunca deben discrepar). Solo va a la base si la caja se
  // abrió otro día, y entonces a la par de los nombres: lo único que espera es el horario de hoy, que es su respaldo.
  const horaCierreP = ubicacionesP.then((ubicaciones) => {
    const horaHoy = ubicaciones.find((u) => u.id === ubicacionId)?.horaCierre ?? null;
    // relleno-a-proposito: si no se puede leer, el de hoy: la pantalla no se cae por un horario.
    return horaCierreDeLaCaja(ubicacionId, horaHoy, abierta.abiertaEn).catch(() => horaHoy);
  });

  const [caja, { resumen, series, esperado }, [movimientos, posventa, historial, ventasDeLaCaja], ubicaciones, resVentasHoy, parametros, datosGasto, pagosHoy, pagosAyer, empresasAqui, vendidoPorCaja, vecinas, horaCierre] =
    await Promise.all([
      conQuienLaAbrio(abierta),
      getTableroCaja(cajaId),
      conNombresP,
      ubicacionesP,
      // Las de hoy de la sede: de aquí sale lo pendiente con SUNAT, y son el respaldo si la lectura por caja no responde.
      supabase.rpc("fn_ventas_del_dia", { p_ubicacion_id: ubicacionId }),
      // La meta de hoy y el fondo que rigen (ADR-0195 F1): lo normal de la tienda + las campañas. `null` si la base
      // todavía no tiene fn_parametros_caja: se usa la meta de antes y el cierre no pide fondo.
      getParametrosCaja(ubicacionId, hoy),
      // «Registrar gasto» abre aquí la versión rápida (mosaico ordenado por lo que más se gasta en ESTA sede, 2026-10-09) y, para un
      // proveedor nuevo o un pago a crédito, el formulario completo de Finanzas ▸ Gastos (solo a quien ve Gastos). Si la lista de
      // gastos no se puede leer, el mosaico sale en su orden de fábrica y sin ★: nunca deja de abrir (principio 9).
      gastosRecientesP
        ? Promise.all([getCategoriasGasto(), p.registrarGastos ? getContextoGastos() : Promise.resolve(null), getProveedoresParaGasto(), gastosRecientesP]).then(
            ([categorias, contexto, proveedores, recientes]) => ({
              categorias,
              completo: contexto,
              proveedores,
              frecuencia: ordenarPorFrecuencia((recientes ?? []).map((g) => ({ descripcion: g.descripcion, categoria: g.categoria, montoTotal: g.montoTotal }))),
            }),
          )
        : Promise.resolve(null),
      // Hoy contra ayer (ADR-0319): los pagos de los dos días. Si la base no tiene la lectura, `null` y Caja se ve como antes.
      getPagosDelDia(ubicacionId, hoy),
      getPagosDelDia(ubicacionId, diaAnterior(hoy)),
      // De quién es lo vendido del turno (ADR-0532): solo donde conviven CAYLA y CLAURE (Lima). Si la base no responde, Caja sale como antes.
      getEmpresasAqui(ubicacionId),
      getVendidoPorEmpresaDeCajas([cajaId]),
      // Apartados, gastos de hoy, devoluciones por aprobar y traslados por recibir: lo de las pantallas vecinas (`caja-tablero.ts`).
      leerVecinasDelTablero({ ubicacionId, hoy, permisos: permisosDelTablero, gastosRecientes: gastosRecientesP }),
      horaCierreP,
    ]);
  const repartoEmpresas = repartoDeEmpresas(vendidoPorCaja ? (vendidoPorCaja.get(cajaId) ?? []) : null, empresasAqui);

  const { datos: filasVentas, fallo } = tolerar(resVentasHoy, "las ventas de hoy");
  const filas = fallo ? [] : (filasVentas ?? []);
  // Si la lectura por caja no respondió, la lista vuelve a lo de antes (las ventas de hoy de la sede) y lo avisa: nunca se cae.
  const ventasDelTurno: VentaDelTurno[] =
    ventasDeLaCaja ??
    filas.map((v) => ({
      ventaId: v.venta_id,
      // `fn_ventas_del_dia` solo manda la hora: son de hoy, y Lima va siempre a −05:00.
      instante: `${hoy}T${v.hora}:00-05:00`,
      hora: v.hora,
      vendedor: v.vendedor ?? null,
      metodosPago: v.metodos_pago ?? null,
      total: Number(v.total),
    }));
  // Pendiente antes de cerrar: comprobantes de hoy que todavía no llegaron a SUNAT.
  const comprobantesPorEnviar = filas.filter((v) => ["pendiente", "pendiente_reintento", "rechazado"].includes(String(v.comprobante_estado ?? ""))).length;

  const contexto = armarContextoTableroCaja({
    vecinas,
    movimientos: movimientos.map((m) => ({ id: m.id, hora: diaYHoraLima(m.creadoEn).hora })),
    comprobantesPorEnviar,
    posventa,
    permisos: permisosDelTablero,
  });

  return {
    caja,
    hoy,
    resumen,
    series,
    esperado,
    movimientos,
    posventa,
    historial,
    ventasDelTurno,
    ventasSoloDeHoy: ventasDeLaCaja === null,
    parametros,
    metaVentaDiaria: parametros ? parametros.meta : (ubicaciones.find((u) => u.id === ubicacionId)?.metaVentaDiaria ?? null),
    horaCierre,
    contexto,
    comparativa: pagosHoy && pagosAyer ? { hoy: pagosHoy, ayer: pagosAyer } : null,
    repartoEmpresas,
    datosGasto,
    // «Registrar ingreso» ▸ «Préstamo de otra sede»: las otras tiendas y el taller activos (el almacén no maneja cajón).
    sedesIngreso: ubicaciones.filter((u) => u.id !== ubicacionId && u.tipo !== "almacen").map((u) => ({ id: u.id, nombre: u.nombre })),
  };
}

/** «AAAA-MM-DD» de `dias` días antes (en fecha de calendario, sin hora: no la mueve el huso). */
function diasAntes(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}
