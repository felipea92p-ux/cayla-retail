"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { BotonEditar } from "@/components/ui/BotonEditar";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { useValidarAlSalir } from "@/components/ui/useValidarAlSalir";
import { traducirError } from "@/lib/error-escritura";
import {
  RPC_GUARDAR_PARAMETROS_TALLER,
  RPC_PARAMETROS_TALLER,
  antesDeGuardar,
  camposDelSugerido,
  huboCambio,
  leerParametrosTaller,
  paraGuardar,
  problemaDelMargen,
  textoDeMargen,
  textoDeMesNormal,
  textoSugeridoGuardado,
  type ParametrosTaller,
} from "@/lib/parametros-taller-reglas";
import { problemaDelMesNormal } from "@/lib/precio-taller-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// «Precio sugerido» (ADR-0739, actividad 8d; ficha docs/milimetro/precio-del-taller.md, 2026-12-08): las dos cifras con que se calcula el precio que el
// sistema le propone al Taller, sin abrir el precio de una orden. Antes el mes normal solo se corregía al poner un precio y el margen no se podía cambiar.
// La usa gente del Taller desde el teléfono: dos campos, quién y Guardar. La base lo vuelve a comprobar todo (`guardar_parametros_taller`).

export function BotonPrecioSugerido({ tallerId, tallerNombre }: { tallerId: string; tallerNombre: string }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <BotonEditar onClick={() => setAbierta(true)} guia="prod-ordenes.precio-sugerido">
        Precio sugerido
      </BotonEditar>
      {abierta && <PrecioSugeridoModal tallerId={tallerId} tallerNombre={tallerNombre} onClose={() => setAbierta(false)} />}
    </>
  );
}

export function PrecioSugeridoModal({ tallerId, tallerNombre, onClose }: { tallerId: string; tallerNombre: string; onClose: () => void }) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId: tallerId, etiqueta: tallerNombre });
  const [leido, setLeido] = useState<ParametrosTaller | null>(null);
  const [falla, setFalla] = useState(false);
  const [mes, setMes] = useState("");
  const [margen, setMargen] = useState("");
  const [intentado, setIntentado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [otroCambio, setOtroCambio] = useState<string | null>(null);
  const enVuelo = useRef(false);
  // Lo que esta hoja mandó la última vez: si se perdió la respuesta, al reintentar la base ya lo tiene y no es «otra persona».
  const enviado = useRef<{ prendasMesNormal: number | null; margenPct: number } | null>(null);

  // Lo de hoy se lee al abrir (el loader de la app lo cubre: la RPC empieza con `fn_`). Sin respuesta, la hoja lo dice y no muestra campos con cifras inventadas.
  useEffect(() => {
    let viva = true;
    void (async () => {
      const { data, error } = await leerDeLaBase(tallerId);
      if (!viva) return;
      const p = error ? null : leerParametrosTaller(data);
      if (!p) {
        if (error) console.error(`${RPC_PARAMETROS_TALLER}: ${error.message}`);
        setFalla(true);
        return;
      }
      setLeido(p);
      setMes(textoDeMesNormal(p.prendasMesNormal));
      setMargen(textoDeMargen(p.margenPct));
    })();
    return () => {
      viva = false;
    };
  }, [tallerId]);

  const problemaMes = problemaDelMesNormal(mes);
  const problemaMargen = problemaDelMargen(margen);
  // Lo mal escrito se dice al salir del campo, no a la primera letra (ADR-0611); al intentar guardar, todo.
  const avisoMes = useValidarAlSalir(problemaMes);
  const avisoMargen = useValidarAlSalir(problemaMargen);
  const errorMes = intentado ? problemaMes : avisoMes.motivo;
  const errorMargen = intentado ? problemaMargen : avisoMargen.motivo;
  const guia = useGuiaCampos(camposDelSugerido({ mes, margen, responsableListo: responsable.listo }));
  const cambiado = leido !== null && (mes !== textoDeMesNormal(leido.prendasMesNormal) || margen !== textoDeMargen(leido.margenPct));
  const avisoSalida = useSalidaSinGuardar(cambiado, "Cambiaste el precio sugerido y todavía no se guardó. Si cierras ahora, se pierde.");

  async function guardar() {
    if (enVuelo.current || !leido) return;
    const valores = paraGuardar({ mes, margen });
    if (!valores) {
      setIntentado(true);
      avisar.error(problemaMes ?? problemaMargen ?? "Revisa las cifras.");
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    setOtroCambio(null);
    let resultado;
    try {
      // Antes de guardar se vuelve a leer: si otra persona lo cambió con la hoja abierta, no se pisa (/chaos 2026-12-10). Si la lectura no responde,
      // se guarda igual: la base comprueba todo lo demás, y su historia guarda lo de antes.
      const releido = await leerDeLaBase(tallerId);
      const ahora = releido.error ? null : leerParametrosTaller(releido.data);
      const decision = ahora ? antesDeGuardar({ leido, ahora, escrito: { mes, margen }, enviado: enviado.current }) : ({ tipo: "guardar" } as const);
      if (decision.tipo === "otro-cambio" && ahora) {
        setLeido(ahora);
        setMes(decision.mes);
        setMargen(decision.margen);
        setOtroCambio(decision.aviso);
        return;
      }
      enviado.current = valores;
      // Guardar lo mismo dos veces no deja nada más en la base: un doble toque o un reintento tras un corte no duplica.
      resultado = await firmar(
        createClient().rpc(RPC_GUARDAR_PARAMETROS_TALLER as never, { p_ubicacion_id: tallerId, p_prendas_mes_normal: valores.prendasMesNormal, p_margen_pct: valores.margenPct } as never),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
      setCargando(false);
    }
    const { error } = resultado as { error: Parameters<typeof traducirError>[0] };
    responsable.despues(error);
    if (error) {
      avisar.error(traducirError(error, "guardar el precio sugerido"));
      return;
    }
    // El aviso compara con lo que la hoja leyó, no con lo que responde la base: tras una respuesta perdida, el reintento encuentra el cambio ya hecho.
    avisar.exito(textoSugeridoGuardado(valores, huboCambio(leido, valores)));
    const guardiaFuera = avisoSalida.retirarYa();
    onClose();
    void guardiaFuera.then(() => router.refresh());
  }

  return (
    // Mientras lee (o si no pudo) la hoja solo se mira: la × es su salida; con los campos, «Cancelar» (una salida a la vista, ADR-0358).
    // Mientras guarda, la hoja no se cierra (`bloqueado`): antes «Salir sin guardar» decía que se perdía y la base igual lo guardaba (/chaos 2026-12-10).
    <Modal titulo="Precio sugerido" subtitulo="Cómo se calcula el precio que te propone" onClose={onClose} antesDeCerrar={avisoSalida.pedirAccion} conCerrar={!leido} bloqueado={cargando}>
      {falla && (
        <Aviso tono="error" className="mt-3.5">
          No se pudo leer cómo se sugiere el precio. Vuelve a abrir la hoja en un rato.
        </Aviso>
      )}
      {leido && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
          onKeyDown={enterNoGuarda}
          className="mt-3.5 space-y-5"
        >
          <CampoGuiado id="mes" guia={guia}>
            <CampoTexto
              etiqueta={guia.etiqueta("mes", "Prendas en un mes normal (opcional)")}
              inputMode="numeric"
              enterKeyHint="next"
              value={mes}
              onChange={(e) => setMes(e.target.value)}
              onBlur={avisoMes.alSalir}
              pie={errorMes ?? "Su gasto fijo se reparte entre ellas."}
              tono={errorMes ? "error" : undefined}
              disabled={cargando}
            />
          </CampoGuiado>
          <CampoGuiado id="margen" guia={guia}>
            <CampoTexto
              etiqueta={guia.etiqueta("margen", "Margen (%)")}
              inputMode="decimal"
              enterKeyHint="done"
              value={margen}
              onChange={(e) => setMargen(e.target.value)}
              onBlur={avisoMargen.alSalir}
              pie={errorMargen ?? "Se suma a lo que cuesta cada prenda."}
              tono={errorMargen ? "error" : undefined}
              disabled={cargando}
            />
          </CampoGuiado>
          <div className="space-y-3">
            <CampoGuiado id="quien" guia={guia}>
              <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
            </CampoGuiado>
            <PieGuia guia={guia} listo="Todo listo para guardar." conFrase />
            {otroCambio && <Aviso tono="atencion" chico titulo={otroCambio} />}
          </div>
          <div className="pie-hoja-fijo">
            <div className="pie-acciones border-t border-sand pt-3">
              <Boton type="button" peso="fantasma" onClick={() => avisoSalida.pedirAccion(onClose)} disabled={cargando}>
                Cancelar
              </Boton>
              <Boton type="submit" peso="primario" cargando={cargando} textoCargando="Guardando…" confirma={guia} title={guia.frase ?? responsable.motivo ?? undefined} className={guia.claseConfirmar}>
                Guardar
              </Boton>
            </div>
          </div>
        </form>
      )}
      {avisoSalida.aviso}
    </Modal>
  );
}

function leerDeLaBase(tallerId: string) {
  return createClient().rpc(RPC_PARAMETROS_TALLER as never, { p_ubicacion_id: tallerId } as never) as unknown as PromiseLike<{ data: unknown; error: { message: string } | null }>;
}
