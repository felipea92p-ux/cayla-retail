import { redirect } from "next/navigation";
import { getAliadasConCuenta } from "@/lib/cuenta-claure";
import { exigirModulo } from "@/lib/persona-actual";
import { hoyLima } from "@/lib/fechas-lima";
import { cuentaParaConciliar } from "@/lib/cuentas-dinero-reglas";
import { getConciliacion, getContextoDinero, getCuadreBanco, getDeudaDeMaquinas, getMaquinasPos, pendientesDeConciliar } from "@/lib/cuentas-dinero";
import { ConciliacionPanel, PantallaDinero } from "@/components/finanzas/CuentasDinero";
import { DeudaDeMaquinas } from "@/components/finanzas/dinero/DeudaDeMaquinas";
import { CuadrarConExtracto } from "@/components/finanzas/dinero/CuadrarConExtracto";
import { BancoDice } from "@/components/finanzas/dinero/BancoDice";
import { getSedesDelTelar } from "@/lib/finanzas-telar";
import { preguntaDeDinero, respuestaCuadrar } from "@/lib/dinero-telar-reglas";
import { hastaDeLaUrl } from "@/lib/cuadrar-reglas";
import { getParametrosFinanzas } from "@/lib/configuracion";
import { sinFallasRepetidas } from "@/lib/lectura-ocupada";

// Finanzas ▸ Cuentas y dinero ▸ Conciliación (ADR-0195 F3, solo el líder): se anota el saldo que dice el banco en una fecha;
// el sistema suma el suyo, dice la diferencia y muestra las líneas del período para marcarlas revisadas. Es de CAYLA entera:
// la sede de la barra no la cambia, y por eso no lleva orillo. `?cuenta=` elige el banco (por defecto, el que lleva más tiempo sin conciliar) y `?hasta=` la fecha.
// Desde «el banco manda» (ADR-0637), en el banco al que depositan las máquinas va además «El banco dice»: lo que dicen las líneas de su
// extracto ya guardadas, al lado de lo que suma el ERP. Ese bloque solo lee; el extracto se guarda desde la hoja de «Subir extracto».
export default async function ConciliacionPage({ searchParams }: { searchParams: Promise<{ cuenta?: string; hasta?: string }> }) {
  const persona = await exigirModulo("cuentas_dinero");
  if (persona.rol !== "lider") redirect("/finanzas/dinero");
  const sp = await searchParams;
  const hoy = hoyLima();
  const ctx = await getContextoDinero(persona, "todas");
  const elegida = cuentaParaConciliar(ctx.conciliacion.datos, sp.cuenta);
  // El inicio de la cuenta (o, si no lo tiene, el de Finanzas) pone el piso del corte: antes de él el período quedaba al revés
  // (/chaos 2026-10-23, hallazgo #1).
  const inicioFinanzas = (await getParametrosFinanzas())?.inicioFinanzas ?? null;
  const hasta = hastaDeLaUrl(sp.hasta, hoy, ctx.cuentas.datos.find((c) => c.id === elegida?.id)?.saldoDesde ?? inicioFinanzas);
  // «Subir extracto» va solo en el banco al que deposita alguna máquina (ADR-0629, Fase B: siempre Interbank Empresas), y solo de ese banco
  // se lee lo que dice su extracto guardado: por eso esa lectura sale encadenada a la de las máquinas, a la par de las demás.
  const maquinasYBanco = getMaquinasPos().then(async (pos) => {
    const recibeMaquinas = !!elegida && (pos ?? []).some((m) => m.bancoId === elegida.id);
    return { pos, recibeMaquinas, cuadreBanco: recibeMaquinas && elegida ? await getCuadreBanco(elegida.id) : null };
  });
  const [actual, telar, maquinas, { pos, recibeMaquinas, cuadreBanco }, aliadas] = await Promise.all([
    elegida ? getConciliacion(elegida.id, hasta) : Promise.resolve({ datos: null, falla: null }),
    getSedesDelTelar(),
    getDeudaDeMaquinas(),
    maquinasYBanco,
    getAliadasConCuenta(),
  ]);
  // Si esa lectura falla, lo dice el propio bloque «El banco dice» (una sola vez: no se repite en los avisos de arriba).
  // `cuadreBanco` nulo = la base todavía no sabe guardar extractos (falta la migración 20261109232000): el botón queda donde estaba y la hoja no guarda.
  const subirExtracto =
    recibeMaquinas && elegida ? (
      <CuadrarConExtracto
        banco={elegida.nombre}
        bancoId={elegida.id}
        maquinas={(pos ?? []).filter((m) => m.bancoId === elegida.id && !m.archivada).map((m) => ({ cuentaId: m.cuentaId, nombre: m.nombre }))}
        guardar={cuadreBanco !== null}
      />
    ) : null;
  const cuadre = respuestaCuadrar(ctx.conciliacion.datos);

  return (
    <PantallaDinero
      pestana="conciliacion"
      aliadas={aliadas}
      esLider
      conteos={{ conciliacion: pendientesDeConciliar(ctx.conciliacion.datos) }}
      sede="CAYLA entera"
      respuesta={{
        pregunta: preguntaDeDinero("cuadrar", null),
        valor: ctx.conciliacion.falla ? null : cuadre.valor,
        chips: cuadre.chips,
        motivo: ctx.conciliacion.falla ? undefined : "Todavía no hay bancos: se agregan en Configuración ▸ Dinero.",
      }}
      orillo={null}
      sedes={telar.sedes}
      ver={ctx.ver}
      cuentas={ctx.cuentas.datos}
      deuda={ctx.deuda}
      hoy={hoy}
      fallas={sinFallasRepetidas([ctx.cuentas.falla, ctx.conciliacion.falla, actual.falla, maquinas.falla])}
    >
      <ConciliacionPanel
        key={`${elegida?.id}-${hasta ?? ""}`}
        cuentas={ctx.conciliacion.datos}
        actual={actual.datos}
        hoy={hoy}
        deUnaFecha={hasta !== null}
        maquinas={<DeudaDeMaquinas maquinas={maquinas.datos} />}
        extracto={cuadreBanco ? null : subirExtracto}
        bancoDice={cuadreBanco && elegida ? <BancoDice banco={elegida.nombre} cuadre={cuadreBanco.datos} falla={cuadreBanco.falla} subir={subirExtracto} /> : null}
      />
    </PantallaDinero>
  );
}
