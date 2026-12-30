"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { avisar } from "@/components/ui/Avisos";
import { Modal, campoEtiqueta, botonCancelar, botonPrimario } from "@/components/ui/Modal";
import { totalEfectivoEncolado, type VentaEncolada } from "@/lib/ventas-offline";
import { CampoSelect, CampoTexto, Boton } from "@/components/ui/campos";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { useCuentasParaElegir } from "@/components/finanzas/CampoCuenta";
import { cuentaEfectiva } from "@/lib/cuenta-sellada-reglas";
import {
  DESTINOS_TRASLADO,
  cuadra,
  destinoParaLaBase,
  destinosDelCierre,
  etiquetaDestino,
  fondoTrasCierre,
  leerMonto,
  motivoTrasladoInvalido,
  REGLA_BILLETES,
  leerQueda,
  trasladoParaDejar,
  type DestinoTraslado,
} from "@/lib/caja-cierre-reglas";
import { dejaMenosDelFondo, trasladoParaDejarFondo } from "@/lib/configuracion-reglas";
import { useEnLinea } from "@/lib/useEnLinea";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { CuentasConClaudia, EfectivoDeClaure, useCierresAliadas } from "@/components/CuentasConClaudia";
import { conAliada, deAliada } from "@/lib/empresas-aliadas-reglas";
import { vistaPreviaSeQueda } from "@/lib/cierre-claure-reglas";
import { ChipCuadre, DetalleDeCobros, FilaVerCobros } from "@/components/caja/DetalleDeCobros";
import { useCobrosDeCaja } from "@/components/caja/useCobrosDeCaja";
import { compararConElPapel, cuadresParaGuardar, problemaDelPapel, tituloDelGrupo, type ResultadoCuadre } from "@/lib/cobros-caja-reglas";
import { FilasDeMas } from "@/components/ui/VerMas";

function money(n: number) {
  return (n < 0 ? "-S/\u00a0" : "S/\u00a0") + Math.abs(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

type Esperado = {
  apertura: number;
  ventasEfectivo: number;
  ingresos: number;
  egresos: number;
  reembolsos: number;
  cambios: number;
  esperado: number;
};

/** Billetes y monedas en circulación (S/). El conteo por denominación es opcional: suma y llena el total. */
const DENOMINACIONES = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];

/**
 * Cierre en tres pasos (ADR-0186, spike docs/maquetas/caja-cierre-spike-2026-09/): 1) contar, con lo que espera el
 * sistema a la vista y la diferencia al instante; 2) trasladar, un solo monto y un destino, y lo que queda en el cajón
 * para el próximo turno se calcula; 3) el resultado.
 *
 * El esperado ya NO es ciego (decisión de Felipe, 2026-09-23): se lee de `fn_esperado_caja`, que usa el mismo cálculo
 * que `cerrar_caja`. Es una vista previa; el número que queda guardado es el que calcula `cerrar_caja` al cerrar (si
 * entró una venta mientras el modal estaba abierto, el resultado lo muestra).
 *
 * `cola` (ADR-0092): las ventas offline de esta sede que aún no subieron al servidor. El esperado lee solo
 * `venta_pagos` ya persistidas, así que efectivo cobrado pero encolado infla el conteo sin que el esperado lo sepa.
 * Prop obligatoria a propósito: si mañana un tercer lugar monta este modal, TypeScript exige decidir de dónde sale.
 */
export function CerrarCajaModalV2({
  cajaId,
  cola,
  fondo: fondoPedido = null,
  ubicacionId = null,
  onClose,
}: {
  cajaId: string;
  /** La sede de la caja (ADR-0195 F3b): el depósito en el banco propone el banco de las transferencias de esa tienda. */
  ubicacionId?: string | null;
  cola: VentaEncolada[];
  /** Lo que debe quedar en el cajón hoy y por qué (ADR-0195 F1: lo normal de la tienda o la campaña que lo sube). Si queda
   *  menos, se pide confirmar pero NO se bloquea; la base anota el fondo que regía (`cajas.fondo_requerido`). */
  fondo?: { monto: number; motivo: string } | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const [paso, setPaso] = useState<"contar" | "trasladar">("contar");
  // CLAURE (ADR-0560, actividad 3): en Lima, lo del efectivo de cada empresa y lo que se le debe a Claudia. Solo informa: nunca cambia ni bloquea el cierre.
  // ADR-0683: una por cada empresa aliada de la tienda (hoy, Lima con CLAURE). La del efectivo que se queda es la del destino elegido.
  const cierresAliadas = useCierresAliadas(cajaId);
  const [esperado, setEsperado] = useState<Esperado | null>(null);
  const [falloEsperado, setFalloEsperado] = useState(false);
  const [contadoTexto, setContadoTexto] = useState("");
  const [billetes, setBilletes] = useState<Record<number, string>>({});
  // Lo que se teclea en cada billete: a `billetes` solo le llega una cantidad, porque la suma lee con `parseInt` («2,5» sería 2, y «-5», -5).
  const escrita = useCantidadEscrita(REGLA_BILLETES);
  const [trasladoTexto, setTrasladoTexto] = useState("");
  // «Queda en el cajón» también se escribe (Felipe 2026-12-12, TRU): lo escrito decide el traslado. `null` = se muestra lo calculado.
  const [quedaTexto, setQuedaTexto] = useState<string | null>(null);
  // El valor elegido puede llevar a qué aliada va el efectivo (`claudia:<id>`, ADR-0683); `destinoBase` es el de `cerrar_caja`.
  const [destino, setDestino] = useState<string>("caja_fuerte");
  const destinoBase = destinoParaLaBase(destino).destino as DestinoTraslado;
  // Va DESPUÉS de `destino`: el `.find` la lee y, antes de declararla, el modal revienta en Lima (la única tienda con
  // aliada, así que la lista no viene vacía). TypeScript no lo ve porque la lectura está dentro de una función.
  const cierreDelDestino = cierresAliadas?.find((c) => destinoParaLaBase(destino).aliadaId === c.aliadaId || (c.aliadaId === null && destino === "claudia")) ?? null;
  const [referencia, setReferencia] = useState("");
  // «¿A qué banco?» (ADR-0195 F3b, situación 19): antes solo decía «banco». Se propone el de las transferencias de la tienda.
  const bancos = useCuentasParaElegir("pago", ubicacionId);
  const [bancoElegido, setBancoElegido] = useState<string | null>(null);
  const bancoId = cuentaEfectiva(bancos.cuentas, "pago", "transferencia", bancoElegido);
  const bancoNombre = bancos.cuentas.find((c) => c.id === bancoId)?.nombre ?? null;
  const [loading, setLoading] = useState(false);
  // Los cobros de esta caja por medio de pago y el total del papel del POS (ADR-0740): opcional, nunca impide cerrar.
  const cobros = useCobrosDeCaja(cajaId);
  const [verCobros, setVerCobros] = useState(false);
  const [papeles, setPapeles] = useState<Record<string, string>>({});
  const enCurso = useRef(false);
  const [reintentando, setReintentando] = useState(false);
  // «Vas a dejar menos del fondo»: la confirmación que no bloquea (ADR-0195 L).
  const [pideConfirmar, setPideConfirmar] = useState(false);
  // Quién cierra (ADR-0161): el cierre pide Responsable como cualquier acción que guarda.
  const responsable = useResponsable();
  const [resultado, setResultado] = useState<{
    sistema: number;
    contado: number;
    diferencia: number;
    trasladado: number;
    fondo: number;
    fondoPedido: number | null;
    destino: DestinoTraslado;
    referencia: string;
    banco: string | null;
    efectivoEncoladoAlCerrar: number;
    quienCerro: string | null;
    /** Lo que se comparó con el papel del POS, para leerlo junto al resultado. */
    pos: { clave: string; titulo: string; resultado: ResultadoCuadre }[];
    /** El cierre se guardó, pero el total del papel no: cómo volver a intentarlo (`true` si ya quedó). */
    posSinGuardar: (() => Promise<boolean>) | null;
  } | null>(null);

  // El esperado se pide al abrir el modal (el modal solo se monta cuando alguien pulsa «Cerrar caja»).
  useEffect(() => {
    let vigente = true;
    createClient()
      .rpc("fn_esperado_caja", { p_caja_id: cajaId })
      .single()
      .then(({ data, error }) => {
        if (!vigente) return;
        if (error || !data) {
          setFalloEsperado(true);
          return;
        }
        setEsperado({
          apertura: Number(data.apertura),
          ventasEfectivo: Number(data.ventas_efectivo),
          ingresos: Number(data.ingresos),
          egresos: Number(data.egresos),
          reembolsos: Number(data.reembolsos_efectivo),
          cambios: Number(data.cambios_efectivo),
          esperado: Number(data.esperado),
        });
      });
    return () => {
      vigente = false;
    };
  }, [cajaId]);

  const efectivoEncolado = totalEfectivoEncolado(cola);
  // `useEnLinea`: el navegador o una respuesta reciente de la base (el navegador puede decir «sin red» con internet,
  // 2026-10-10). Ni así promete que el servidor responda — por eso el bloqueo es temporal (le da tiempo al latido de
  // 30 s de `PuntoDeVenta.tsx` para subir la venta sola) y nunca definitivo.
  const enLinea = useEnLinea();
  // Con red Y plata encolada se espera, un minuto a lo más: casi siempre sube sola en segundos y el cierre sale limpio. Si no sube (el
  // servidor caído, la sesión por renovarse), se deja cerrar: al llegar, la venta queda en ESTE turno y explica lo que sobró (ADR-0780).
  // Antes el bloqueo no tenía fin. Sin red se deja cerrar desde el principio, con el aviso bien visible.
  const porSubirConRed = efectivoEncolado > 0 && enLinea;
  const [yaEspero, setYaEspero] = useState(false);
  useEffect(() => {
    if (!porSubirConRed) return;
    const id = window.setTimeout(() => setYaEspero(true), 60_000);
    return () => window.clearTimeout(id);
  }, [porSubirConRed]);
  const bloqueaCierre = porSubirConRed && !yaEspero;

  const contado = leerMonto(contadoTexto);
  const trasladado = leerMonto(trasladoTexto) ?? 0;
  const fondo = contado === null ? 0 : fondoTrasCierre(contado, trasladado);
  const diferencia = contado !== null && esperado ? Math.round((contado - esperado.esperado) * 100) / 100 : null;
  const destinoElegido = DESTINOS_TRASLADO.find((d) => d.valor === destinoBase)!;
  const invalido = contado === null ? null : motivoTrasladoInvalido({ contado, trasladado, destino: destinoBase, referencia });

  function cambiarBillete(den: number, cantidad: string) {
    const siguiente = { ...billetes, [den]: cantidad };
    setBilletes(siguiente);
    const total = DENOMINACIONES.reduce((s, d) => s + d * (parseInt(siguiente[d] ?? "", 10) || 0), 0);
    setContadoTexto(total > 0 ? total.toFixed(2) : "");
  }

  const dejaMenos = contado !== null && dejaMenosDelFondo(fondo, fondoPedido?.monto ?? null);

  async function cerrarCaja(e: React.FormEvent | null, aunqueFalte = false) {
    e?.preventDefault();
    // Menos del fondo: se pregunta una vez, dentro del mismo paso. «Cerrar igual» vuelve a entrar con `aunqueFalte`.
    if (dejaMenos && !aunqueFalte) {
      setPideConfirmar(true);
      return;
    }
    setPideConfirmar(false);
    // Refuerza el `disabled` del botón: un Enter con foco en un campo puede disparar el submit del <form>.
    if (bloqueaCierre) {
      avisar.error("Todavía están subiendo ventas guardadas en este equipo. Espera unos segundos y vuelve a intentar.");
      return;
    }
    if (contado === null || invalido || !responsable.listo) return;
    // Dos toques en el mismo instante mandaban dos cierres: la base frena el segundo, pero la persona leía «Esta caja ya está cerrada».
    if (enCurso.current) return;
    enCurso.current = true;
    setLoading(true);
    const supabase = createClient();
    const firma = responsable.firma();
    const { data, error } = await firmar(
      conAliada(supabase
        .rpc("cerrar_caja", {
          p_caja_id: cajaId,
          p_monto_real: contado,
          p_traslado_monto: trasladado,
          // Sin traslado no se mandan destino ni referencia (`undefined` no viaja en el JSON): los parámetros van escritos
          // uno por uno para que `pnpm datos:comparar` pueda cotejarlos con producción.
          p_traslado_destino: trasladado > 0 ? destinoParaLaBase(destino).destino : undefined,
          p_traslado_referencia: trasladado > 0 ? referencia.trim() : undefined,
          p_traslado_cuenta_id: trasladado > 0 && destino === "banco" && bancoId ? bancoId : undefined, // F3b: a qué banco (sin bancos, la base propone)
        } as never)
        .single(), trasladado > 0 ? destinoParaLaBase(destino).aliadaId : null),
      firma,
    );
    if (error) {
      enCurso.current = false;
      setLoading(false);
      responsable.despues(error);
      avisar.error(traducirError(error, "cerrar la caja"));
      return;
    }
    const dif = Number(data.diferencia);
    // Va DESPUÉS del cierre y aparte: si esto falla, la caja ya quedó cerrada y bien contada. Con la misma firma del cierre.
    const cuadres = cuadresParaGuardar(cobros.grupos, papeles);
    const guardarPos = async () => {
      const { error: errorPos } = await firmar(supabase.rpc("anotar_cuadre_pos" as never, { p_caja_id: cajaId, p_cuadres: cuadres } as never), firma);
      return errorPos === null;
    };
    const posSinGuardar = cuadres.length > 0 && !(await guardarPos()) ? guardarPos : null;
    setLoading(false);
    const pos = cobros.grupos.flatMap((g) => {
      const r = g.maquinaId ? compararConElPapel(papeles[g.clave] ?? "", g.total) : null;
      return r ? [{ clave: g.clave, titulo: tituloDelGrupo(g), resultado: r }] : [];
    });
    const quienCerro = responsable.lista.elegibles.find((p) => p.personaId === responsable.elegidoId)?.nombre ?? null;
    responsable.despues(null);
    avisar.exito("Caja cerrada", {
      detalle: cuadra(dif, 0) ? "Cuadró exacto." : `${dif > 0 ? "Sobran" : "Faltan"} ${money(Math.abs(dif))} contra el sistema.`,
    });
    setResultado({
      sistema: Number(data.monto_sistema),
      contado: Number(data.monto_real),
      diferencia: dif,
      trasladado: Number(data.monto_trasladado),
      fondo: Number(data.monto_fondo),
      fondoPedido: fondoPedido?.monto ?? null,
      destino: destinoBase,
      referencia: referencia.trim(),
      banco: destino === "banco" ? bancoNombre : null,
      efectivoEncoladoAlCerrar: efectivoEncolado,
      quienCerro,
      pos,
      posSinGuardar,
    });
  }

  async function reintentarPos() {
    if (!resultado?.posSinGuardar || reintentando) return;
    setReintentando(true);
    const guardo = await resultado.posSinGuardar();
    setReintentando(false);
    if (!guardo) {
      avisar.error("Todavía no se pudo guardar el total del papel");
      return;
    }
    setResultado({ ...resultado, posSinGuardar: null });
    avisar.exito("Total del papel guardado");
  }

  /**
   * El refresco va acá y no al cerrar: al refrescar, el servidor responde que la ubicación ya no tiene caja abierta,
   * el panel que monta este modal deja de renderizarse y el resultado se desmonta antes de que nadie alcance a leerlo.
   */
  function cerrarYRefrescar() {
    router.refresh();
    onClose();
  }

  const avisoOffline = efectivoEncolado > 0 && (
    <Aviso tono="atencion">
      <p>
        Hay {money(efectivoEncolado)} en ventas guardadas en este equipo que todavía no suben: no están en lo que espera el sistema.
      </p>
      <p className="mt-1.5 text-tinta/70">
        {bloqueaCierre ? "Espera unos segundos: están subiendo solas." : "Puedes cerrar. Al subir quedan en este turno y explican lo que sobre."}
      </p>
    </Aviso>
  );

  const barraPasos = (n: 1 | 2) => (
    <div className="space-y-1.5" aria-hidden>
      <p className="label-cayla text-xs text-taupe-profundo">
        Paso {n} de 3 · {n === 1 ? "Contar" : "Trasladar"}
      </p>
      <div className="flex gap-1.5">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`h-[3px] flex-1 rounded-full ${i <= n ? "bg-tinta" : "bg-tinta/10"}`} />
        ))}
      </div>
    </div>
  );

  if (resultado) {
    const cuadro = cuadra(resultado.diferencia, 0);
    return (
      <Modal titulo="Caja cerrada" onClose={cerrarYRefrescar}>
        {(cerrar) => (
          <div className="space-y-4 text-center">
            <p className={`label-cayla text-xs ${cuadro ? "text-verde-profundo" : "text-rojo"}`}>
              {cuadro ? "Cuadró" : "No cuadró"}
            </p>
            <p className={`font-display text-3xl ${cuadro ? "text-tinta" : "text-rojo"}`}>
              {resultado.diferencia >= 0 ? "+" : ""}
              {money(resultado.diferencia)}
            </p>
            <dl className="mx-auto flex max-w-[19rem] flex-col gap-1 border-t border-tinta/10 pt-3 text-left text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-tinta/60">El sistema esperaba</dt>
                <dd className="whitespace-nowrap tabular-nums">{money(resultado.sistema)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-tinta/60">Contaste</dt>
                <dd className="whitespace-nowrap tabular-nums">{money(resultado.contado)}</dd>
              </div>
              {resultado.trasladado > 0 && (
                <div className="flex justify-between gap-3">
                  <dt className="text-tinta/60">
                    → {etiquetaDestino(resultado.destino)}
                    {resultado.banco && ` · ${resultado.banco}`}
                    {resultado.referencia && <span className="block text-xs text-tinta/50">{resultado.referencia}</span>}
                  </dt>
                  <dd className="whitespace-nowrap tabular-nums">− {money(resultado.trasladado)}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3 border-t border-tinta/10 pt-1.5 font-semibold">
                <dt>Queda en el cajón para el próximo turno</dt>
                <dd className="whitespace-nowrap tabular-nums">{money(resultado.fondo)}</dd>
              </div>
              {resultado.fondoPedido !== null && dejaMenosDelFondo(resultado.fondo, resultado.fondoPedido) && (
                <div className="flex justify-between gap-3 text-ambar-profundo">
                  <dt>Dejaste menos del fondo</dt>
                  <dd className="whitespace-nowrap tabular-nums">pedía {money(resultado.fondoPedido)}</dd>
                </div>
              )}
              {resultado.quienCerro && (
                <div className="flex justify-between gap-3">
                  <dt className="text-tinta/60">Responsable del cierre</dt>
                  <dd>{resultado.quienCerro}</dd>
                </div>
              )}
              {resultado.pos.map((p) => (
                <div key={p.clave} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <dt className="text-tinta/60">{p.titulo}</dt>
                  <dd>
                    <ChipCuadre resultado={p.resultado} />
                  </dd>
                </div>
              ))}
              {resultado.efectivoEncoladoAlCerrar > 0 && (
                <div className="flex justify-between gap-3 text-ambar-profundo">
                  <dt>Ventas por subir</dt>
                  <dd className="whitespace-nowrap tabular-nums">{money(resultado.efectivoEncoladoAlCerrar)}</dd>
                </div>
              )}
            </dl>
            {/* No afirma que esto explica TODA la diferencia (podría haber, además, un faltante real): solo pone el
                dato al lado para que nadie salte a «falta plata» sin saber que había ventas offline en camino. */}
            {resultado.efectivoEncoladoAlCerrar > 0 && (
              <p className="mx-auto max-w-[18rem] text-xs text-ambar-profundo">
                De esta diferencia, {money(resultado.efectivoEncoladoAlCerrar)} son ventas que ya cobraste y todavía no suben. No es un error
                tuyo: al subir quedan en este turno y lo explican.
              </p>
            )}
            {resultado.posSinGuardar && (
              <Aviso
                tono="atencion"
                chico
                accion={
                  <Boton type="button" peso="fantasma" className="btn-chico" cargando={reintentando} onClick={reintentarPos}>
                    Reintentar
                  </Boton>
                }
              >
                La caja quedó cerrada, pero el total del papel no se guardó.
              </Aviso>
            )}
            {cierresAliadas?.map((c) => <CuentasConClaudia key={c.aliadaId ?? "claure"} cierre={c.cierre} quien={c.quien} empresaClave={c.clave} />)}
            <button type="button" autoFocus onClick={cerrar} className={`${botonPrimario} w-full`}>
              Listo
            </button>
          </div>
        )}
      </Modal>
    );
  }

  // Un solo <Modal> para los dos pasos: cambiar de paso cambia el contenido, no vuelve a montar el modal (si no, el
  // velo y la hoja volverían a entrar en cada «Continuar»).
  return (
    <Modal
      titulo={paso === "contar" ? "Cerrar caja" : "¿Qué haces con el efectivo?"}
      // El paso de trasladar no lleva frase: su campo y la caja «Queda en el cajón para el próximo turno» ya lo dicen.
      subtitulo={paso === "contar" ? "Cuenta solo el efectivo del cajón." : undefined}
      onClose={onClose}
      tamano="ancha"
    >
      {(cerrar) =>
        paso === "contar" ? (
          <form key="contar"
            onSubmit={(e) => {
              e.preventDefault();
              // Lo tecleado en un billete no valió: antes de seguir con este total, se lee por qué.
              if (escrita.frenar()) return;
              if (contado === null) return;
              // Un total del papel que no se entiende no se guardaría: se dice ahora y no después de cerrar.
              const conProblema = cobros.grupos.find((g) => problemaDelPapel(papeles[g.clave] ?? ""));
              if (conProblema) {
                setVerCobros(true);
                avisar.error(`Revisa el total del papel de ${conProblema.maquina}`, { detalle: "Corrígelo o bórralo para seguir." });
                return;
              }
              // El traslado viene propuesto para dejar justo el fondo de hoy; quien cierra lo puede cambiar.
              if (fondoPedido && trasladoTexto.trim() === "") {
                const propuesto = trasladoParaDejarFondo(contado, fondoPedido.monto);
                if (propuesto > 0) setTrasladoTexto(propuesto.toFixed(2));
              }
              escrita.olvidar();
              setPaso("trasladar");
            }}
            className="space-y-4"
          >
            {barraPasos(1)}
            {avisoOffline}
            <div className="grid gap-3 sm:grid-cols-2">
              <section className="rounded-xl border border-sand bg-crema/60 p-3.5" aria-labelledby="cierre-sistema">
                <p id="cierre-sistema" className={campoEtiqueta}>
                  Según el sistema
                </p>
                {esperado ? (
                  <>
                    <p className="font-display mt-1 text-3xl tabular-nums text-tinta">{money(esperado.esperado)}</p>
                    <dl className="mt-2 space-y-0.5 text-sm text-tinta/65">
                      <Linea etiqueta="Apertura" valor={esperado.apertura} />
                      <Linea etiqueta="+ Ventas en efectivo" valor={esperado.ventasEfectivo} />
                      {esperado.ingresos > 0 && <Linea etiqueta="+ Ingresos" valor={esperado.ingresos} />}
                      {esperado.egresos > 0 && <Linea etiqueta="− Egresos" valor={esperado.egresos} />}
                      {esperado.reembolsos > 0 && <Linea etiqueta="− Reembolsos" valor={esperado.reembolsos} />}
                      {esperado.cambios !== 0 && <Linea etiqueta="± Diferencia de cambios" valor={esperado.cambios} />}
                      <div className="flex justify-between border-t border-sand pt-1 font-semibold text-tinta">
                        <dt>Debería haber</dt>
                        <dd className="tabular-nums">{money(esperado.esperado)}</dd>
                      </div>
                    </dl>
                    {cierresAliadas?.map((c) => <EfectivoDeClaure key={c.aliadaId ?? "claure"} cierre={c.cierre} quien={c.quien} />)}
                  </>
                ) : falloEsperado ? (
                  <p className="mt-2 text-sm text-tinta/65">
                    No se pudo leer lo que espera el sistema. Puedes cerrar igual: al cerrar te decimos si cuadra.
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-tinta/50">Calculando…</p>
                )}
              </section>
              <section className="rounded-xl border border-sand bg-papel p-3.5">
                <label htmlFor="cierre-monto" className={campoEtiqueta}>
                  Contado en físico
                </label>
                <div className="mt-1 caja-cayla caja-campo caja-campo-alta">
                  <span aria-hidden className="font-display text-base leading-none text-tinta/55">S/</span>
                  <input
                    id="cierre-monto"
                    inputMode="decimal"
                    autoComplete="off"
                    autoFocus
                    placeholder="0.00"
                    value={contadoTexto}
                    onChange={(e) => setContadoTexto(e.target.value)}
                    className="font-display self-stretch py-0 text-2xl tabular-nums"
                  />
                </div>
                <details className="mt-3 rounded-lg border border-dashed border-sand px-3 py-2">
                  {/* -my-2 py-3: el área que se toca crece a ~44 px sin mover el texto (el relleno lo tiene el <details>). Sin `flex`:
                      Chrome le quitaría el triángulo de desplegar. */}
                  <summary className="-my-2 cursor-pointer py-3 text-sm font-semibold text-tinta/80">Contar por billetes y monedas</summary>
                  {/* Una fila por billete o moneda: denominación · cantidad · subtotal. En dos columnas el campo quedaba
                      de pocos píxeles dentro de la tarjeta y el número no se veía. */}
                  <div className="mt-2 space-y-1">
                    {DENOMINACIONES.map((d) => {
                      const cantidad = parseInt(billetes[d] ?? "", 10) || 0;
                      const clave = String(d);
                      const invalida = escrita.invalida(clave);
                      return (
                        <label key={d} className="grid grid-cols-[3.25rem_4rem_1fr] items-center gap-2 text-sm text-tinta/65">
                          <b className="font-semibold text-tinta">{d >= 1 ? `S/\u00a0${d}` : `${Math.round(d * 100)} cts`}</b>
                          <input
                            inputMode="numeric"
                            placeholder="0"
                            value={escrita.texto(clave) ?? billetes[d] ?? ""}
                            aria-invalid={invalida || undefined}
                            onFocus={() => escrita.empezar(clave, billetes[d] ?? "")}
                            onChange={(e) => escrita.escribir(clave, e.target.value, billetes[d] ?? "", (v) => cambiarBillete(d, v))}
                            onBlur={() => escrita.terminar(clave)}
                            aria-label={`Cantidad de ${d >= 1 ? `billetes o monedas de ${d} soles` : `monedas de ${Math.round(d * 100)} céntimos`}`}
                            className={`caja-campo-input min-h-8 px-2 text-right tabular-nums pointer-coarse:min-h-11 ${invalida ? "text-rojo-profundo" : ""}`}
                          />
                          <span className={`text-right tabular-nums ${cantidad > 0 ? "text-tinta" : "text-tinta/35"}`}>
                            {money(cantidad * d)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </details>
                {escrita.problema && (
                  <Aviso tono="atencion" chico className="mt-2">
                    {escrita.problema}
                  </Aviso>
                )}
              </section>
            </div>
            {/* A todo el ancho y con su total: como enlace dentro de «Según el sistema» pasaba desapercibido (Felipe 2026-12-12). */}
            {cobros.estado !== "sin-funcion" && (
              <div>
                <FilaVerCobros grupos={cobros.grupos} abierto={verCobros} alAbrir={() => setVerCobros(!verCobros)} controla="cierre-cobros" />
                <FilasDeMas abierto={verCobros} id="cierre-cobros" alEncontrar={() => setVerCobros(true)}>
                  <div className="pt-3">
                    <DetalleDeCobros lectura={cobros} escritos={papeles} alEscribir={(clave, texto) => setPapeles((p) => ({ ...p, [clave]: texto }))} />
                  </div>
                </FilasDeMas>
              </div>
            )}
            {diferencia !== null && (
              <p
                role="status"
                className={`rounded-lg px-3 py-2 text-sm ${cuadra(diferencia, 0) ? "bg-verde/10 text-verde-profundo" : "bg-rojo/10 text-rojo-profundo"}`}
              >
                {cuadra(diferencia, 0) ? (
                  <>
                    <b>Cuadra exacto.</b> Lo contado coincide con el sistema.
                  </>
                ) : (
                  <>
                    <b>
                      {diferencia > 0 ? "Sobran" : "Faltan"} {money(Math.abs(diferencia))}.
                    </b>{" "}
                    Vuelve a contar antes de seguir; si se confirma, queda registrado así.
                  </>
                )}
              </p>
            )}
            <div className={`pie-acciones pt-1 ${verCobros ? "pie-hoja-fijo" : ""}`}>
              <button type="button" onClick={cerrar} className="btn-cayla btn-secundario">
                Cancelar
              </button>
              <button type="submit" disabled={contado === null || contado < 0} className="btn-cayla btn-primario">
                Continuar
              </button>
            </div>
          </form>
        ) : (
        <form key="trasladar" onSubmit={cerrarCaja} className="space-y-4">
          {barraPasos(2)}
          <div className="flex items-baseline justify-between rounded-xl border border-sand bg-crema/60 px-3.5 py-2.5">
            <span className={campoEtiqueta}>Contaste</span>
            <span className="font-display text-2xl tabular-nums">{money(contado ?? 0)}</span>
          </div>
          {fondoPedido && (
            <div /* unificar-fijo: el fondo que pide la campaña, un dato del cierre junto a «Contaste» y «Queda en el cajón», no un aviso */ className="flex items-center justify-between gap-3 rounded-xl border border-pizarra/30 bg-pizarra/10 px-3.5 py-2.5">
              <span className="text-sm font-semibold text-tinta">Deja {money(fondoPedido.monto)} para el próximo turno</span>
              <span className="text-xs text-pizarra">{fondoPedido.motivo}</span>
            </div>
          )}
          <div className="space-y-1.5">
            <label className={campoEtiqueta} htmlFor="traslado-monto">
              ¿Cuánto vas a trasladar?
            </label>
            <div className="caja-cayla caja-campo caja-campo-alta">
              <span aria-hidden className="font-display text-base leading-none text-tinta/55">S/</span>
              <input
                id="traslado-monto"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                placeholder="0.00"
                value={trasladoTexto}
                onChange={(e) => {
                  setTrasladoTexto(e.target.value);
                  setQuedaTexto(null);
                  setPideConfirmar(false);
                }}
                className="font-display self-stretch py-0 text-2xl tabular-nums"
              />
            </div>
          </div>
          {trasladado > 0 && (
            <div className="space-y-1">
              <CampoSelect
                etiqueta="¿A dónde va?"
                valor={destino}
                onValor={(v) => {
                  setDestino(v);
                  setReferencia("");
                }}
                opciones={destinosDelCierre((cierresAliadas ?? []).map((c) => ({ id: c.aliadaId, duena: c.quien.duena }))).map((d) => ({ valor: d.valor, texto: d.etiqueta }))}
                pie={
                  destinoParaLaBase(destino).destino === "claudia"
                    ? (cierreDelDestino && deAliada(vistaPreviaSeQueda(cierreDelDestino.cierre, trasladado)?.frase ?? "", cierreDelDestino.quien)) ||
                      "Es efectivo de CAYLA que ella guarda: sale del cajón y baja lo que se le debe."
                    : undefined
                }
              />
              {destino === "banco" && bancos.cuentas.some((c) => c.tipo === "banco") && (
                <CampoSelect
                  etiqueta="¿A qué banco?"
                  valor={bancoId ?? ""}
                  onValor={(v) => setBancoElegido(v)}
                  opciones={bancos.cuentas.filter((c) => c.tipo === "banco").map((c) => ({ valor: c.id, texto: c.nombre }))}
                  pie="Queda a qué cuenta llegó: la conciliación lo encuentra solo."
                />
              )}
              {destinoElegido.referencia && (
                <CampoTexto
                  etiqueta={
                    destinoElegido.exigeReferencia ? destinoElegido.referencia : `${destinoElegido.referencia} (opcional)`
                  }
                  placeholder={destinoElegido.referencia}
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                />
              )}
            </div>
          )}
          <div /* unificar-fijo: la cifra de lo que queda en el cajón, no un aviso */ className="flex items-center justify-between gap-3 rounded-xl border border-ambar/35 bg-ambar/10 px-3.5 py-2.5">
            <label /* unificar-fijo: la etiqueta de la cifra ámbar del cajón, que se escribe en el mismo renglón */ htmlFor="queda-monto" className="label-cayla text-xs leading-snug text-ambar-profundo">
              Queda en el cajón
              <br />
              para el próximo turno
            </label>
            <div /* unificar-fijo: el monto del cajón, a la derecha de su etiqueta dentro de la cifra ámbar, como el de «¿Cuánto vas a trasladar?» */ className="caja-cayla caja-campo w-40 shrink-0">
              <span aria-hidden className="font-display text-base leading-none text-tinta/55">S/</span>
              <input /* unificar-fijo: el monto del cajón, igual al de «¿Cuánto vas a trasladar?», dentro de la cifra ámbar */
                id="queda-monto"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={quedaTexto ?? fondo.toFixed(2)}
                onFocus={(e) => e.target.select()}
                onChange={(e) => {
                  const texto = e.target.value;
                  setQuedaTexto(texto);
                  setPideConfirmar(false);
                  const traslado = contado === null ? null : trasladoParaDejar(contado, texto);
                  if (traslado !== null) setTrasladoTexto(traslado > 0 ? traslado.toFixed(2) : "");
                }}
                onBlur={() => {
                  // Lo que no se entiende no se queda escrito: vuelve a verse lo que de verdad queda.
                  if (quedaTexto !== null && (contado === null || trasladoParaDejar(contado, quedaTexto) === null)) setQuedaTexto(null);
                }}
                className={`font-display self-stretch py-0 text-right text-2xl tabular-nums ${fondo < 0 ? "text-rojo" : dejaMenos ? "text-ambar-profundo" : "text-tinta"}`}
              />
            </div>
          </div>
          {quedaTexto !== null && contado !== null && (leerQueda(quedaTexto) ?? 0) > contado + 0.001 && (
            <Aviso tono="atencion" chico>
              No puede quedar más de lo que contaste ({money(contado)}).
            </Aviso>
          )}
          {pideConfirmar && dejaMenos && fondoPedido && (
            <div data-sin-cascada>
              <Aviso tono="atencion" titulo={<>Vas a dejar {money(fondo)} y hoy se pide {money(fondoPedido.monto)}.</>}>
              <p>El próximo turno puede quedarse sin sencillo. Si cierras igual, queda anotado en el cierre.</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={botonCancelar}
                  onClick={() => {
                    setTrasladoTexto(trasladoParaDejarFondo(contado ?? 0, fondoPedido.monto).toFixed(2));
                    setQuedaTexto(null);
                    setPideConfirmar(false);
                  }}
                >
                  Volver y dejar {money(fondoPedido.monto)}
                </button>
                <button type="button" className={botonPrimario} disabled={loading} onClick={() => cerrarCaja(null, true)}>
                  Cerrar igual
                </button>
              </div>
              </Aviso>
            </div>
          )}
          {invalido && trasladoTexto.trim() !== "" && (
            <Aviso tono="atencion" chico>
              {invalido}
            </Aviso>
          )}
          {avisoOffline}
          <ComboResponsable control={responsable} deshabilitado={loading} />
          <div className="flex gap-2 pt-1">
            <Volver onClick={() => setPaso("contar")} a="Volver a contar" className="self-center" />
            <Boton
              type="submit"
              peso="primario"
              cargando={loading}
              textoCargando="Cerrando…"
              disabled={bloqueaCierre || !!invalido || !responsable.listo}
              title={responsable.motivo ?? invalido ?? undefined}
              className="flex-1"
            >
              {bloqueaCierre
                ? "Subiendo ventas guardadas…"
                : trasladado > 0
                  ? `Cerrar caja · trasladar ${money(trasladado)}`
                  : "Cerrar caja sin trasladar"}
            </Boton>
          </div>
        </form>
        )
      }
    </Modal>
  );
}

function Linea({ etiqueta, valor }: { etiqueta: string; valor: number }) {
  return (
    <div className="flex justify-between gap-2">
      <dt>{etiqueta}</dt>
      <dd className="tabular-nums">{money(valor)}</dd>
    </div>
  );
}
