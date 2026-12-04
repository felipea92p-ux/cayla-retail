"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { BotonDeshacer } from "@/components/ui/BotonDeshacer";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal, campoEtiqueta } from "@/components/ui/Modal";
import { PieAcciones } from "@/components/ui/PieAcciones";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { useValidarAlSalir } from "@/components/ui/useValidarAlSalir";
import { limpiarCantidad } from "@/lib/alta-producto";
import {
  BORRADOR_VACIO,
  DESTINOS_SEGUNDA,
  MAX_NOTA_DESTINO,
  RPC_ANOTAR_DESTINO_SEGUNDAS,
  RPC_DESHACER_DESTINO_SEGUNDAS,
  argsAnotarDestino,
  avisoDeMas,
  camposDeDestino,
  campoDelError,
  cantidadEscrita,
  etiquetaNota,
  fraseDeAnotacion,
  leerSegundasDeOrden,
  pieCantidad,
  pieNota,
  primerProblema,
  problemasDestino,
  quienYCuando,
  subtituloSegundas,
  sugerenciaDeNota,
  textoAnotado,
  type AnotacionDestino,
  type BorradorDestino,
  type SegundasDeOrden,
} from "@/lib/destino-segundas-reglas";
import { traducirError } from "@/lib/error-escritura";
import { faseTrasError } from "@/lib/intento-reglas";
import { fraseDelEnvioConToken, type OrdenPagina } from "@/lib/orden-pagina-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { fotoFormulario } from "@/lib/salida-sin-guardar";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// El destino de las segundas de una orden (ADR-0732, decisión 5; Felipe 2026-12-03). Una segunda es una prenda con falla que ya no tiene arreglo: no entra al stock
// (ADR-0400 d.4) y aquí se anota a dónde va (remate, por kilo, donación o destrucción), cuántas y, si es donación o destrucción, para quién o el acta. Sirve con la orden
// en proceso o ya en el stock; nunca en una anulada (la base lo frena: `anotar_destino_de_segundas`). Arriba, lo ya anotado con su «Deshacer»; abajo, lo que sigue. La
// hoja no se cierra al anotar: suele quedar más por decidir. Lleva token: un corte de red no anota dos veces. Recibe las segundas ya leídas (`getSegundasDeOrden`) y se
// queda con lo que devuelve la base en cada envío.

export function DestinoDeSegundasModal({ datos, segundas: leidas, onClose }: { datos: OrdenPagina; segundas: SegundasDeOrden; onClose: () => void }) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId: datos.orden.ubicacionId, etiqueta: datos.orden.ubicacionNombre });
  // Lo último que respondió la base; sin respuesta legible, lo que trae la página (que `router.refresh()` vuelve a leer).
  const [respuesta, setRespuesta] = useState<SegundasDeOrden | null>(null);
  const segundas = respuesta ?? leidas;
  const [borrador, setBorrador] = useState<BorradorDestino>(BORRADOR_VACIO);
  const [cargando, setCargando] = useState(false);
  const [deshaciendo, setDeshaciendo] = useState<string | null>(null);
  const enVuelo = useRef(false);
  // Con un «no» de la base, lo que se corrija es otro envío: token nuevo. Sin respuesta, el mismo: reintentar no anota dos veces.
  const token = useRef<string>(crypto.randomUUID());
  const idDestino = useId();

  const formulario = segundas.puedeAnotar && segundas.porDecidir > 0;
  const guia = useGuiaCampos(camposDeDestino(borrador, segundas.porDecidir, responsable.listo));
  const problemas = problemasDestino(borrador, segundas.porDecidir);
  const avisoCantidad = useValidarAlSalir(borrador.cantidad.trim() === "" ? null : problemas.cantidad);
  const deMas = avisoDeMas(segundas.deMas);

  const fotoActual = fotoFormulario(borrador);
  const [fotoAlAbrir] = useState(fotoActual);
  const avisoSalida = useSalidaSinGuardar(fotoActual !== fotoAlAbrir, "Elegiste un destino y todavía no se anotó. Si cierras ahora, se pierde.");

  const cambiar = (cambio: Partial<BorradorDestino>) => setBorrador((b) => ({ ...b, ...cambio }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (enVuelo.current || !formulario) return;
    const problema = primerProblema(borrador, segundas.porDecidir);
    if (problema || borrador.destino === null) {
      avisar.error(problema ?? "Elige a dónde van.");
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    const destino = borrador.destino;
    const cantidad = cantidadEscrita(borrador.cantidad) ?? 0;
    enVuelo.current = true;
    setCargando(true);
    let resultado;
    try {
      resultado = await firmar(createClient().rpc(RPC_ANOTAR_DESTINO_SEGUNDAS as never, argsAnotarDestino(datos.orden.id, borrador, token.current) as never), responsable.firma());
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      if (faseTrasError(error) === "libre") token.current = crypto.randomUUID();
      const frase = fraseDelEnvioConToken(error, "anotar el destino de las segundas", "Anotar destino");
      const campo = campoDelError(error.hint);
      if (campo) guia.marcarError(campo, frase);
      else avisar.error(frase);
      router.refresh();
      return;
    }
    token.current = crypto.randomUUID();
    const nueva = leerSegundasDeOrden(data);
    setRespuesta(nueva);
    setBorrador(BORRADOR_VACIO);
    avisar.exito(nueva?.repetido ? "Ya estaba anotado" : textoAnotado({ destino, cantidad }), { detalle: datos.orden.numeroTexto });
    router.refresh();
  }

  async function deshacer(a: AnotacionDestino) {
    if (enVuelo.current) return;
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    enVuelo.current = true;
    setDeshaciendo(a.id);
    let resultado;
    try {
      resultado = await firmar(createClient().rpc(RPC_DESHACER_DESTINO_SEGUNDAS as never, { p_id: a.id } as never), responsable.firma());
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado;
    responsable.despues(error);
    setDeshaciendo(null);
    if (error) {
      avisar.error(traducirError(error, "deshacer el destino", { confirmarAntesDeRepetir: true }));
      router.refresh();
      return;
    }
    setRespuesta(leerSegundasDeOrden(data));
    avisar.exito(`Deshiciste ${fraseDeAnotacion(a)}`, { detalle: datos.orden.numeroTexto });
    router.refresh();
  }

  return (
    <Modal
      titulo="Destino de las segundas"
      subtitulo={subtituloSegundas(segundas)}
      variante="hoja"
      tamano="mediana"
      onClose={onClose}
      antesDeCerrar={avisoSalida.pedirAccion}
      conCerrar={!formulario}
    >
      <form onSubmit={onSubmit} onKeyDown={enterNoGuarda} className="mt-3.5 space-y-5">
        {deMas && <Aviso tono="atencion" chico titulo={deMas} />}

        {segundas.anotaciones.length > 0 && (
          <section aria-labelledby={`${idDestino}-anotado`} className="space-y-2">
            <span id={`${idDestino}-anotado`} className={campoEtiqueta}>
              Ya anotado
            </span>
            <ul className="space-y-2">
              {segundas.anotaciones.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 rounded-campo vd-placa px-4 py-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm text-tinta">
                      <span className="font-semibold">{fraseDeAnotacion(a)}</span>
                      {a.nota && <span className="text-secundario">{` (${a.nota})`}</span>}
                    </p>
                    <p className="text-detalle text-tenue">{quienYCuando(a)}</p>
                  </div>
                  {segundas.puedeAnotar && (
                    <BotonDeshacer
                      onClick={() => void deshacer(a)}
                      disabled={cargando || deshaciendo !== null}
                      title={`Vuelven ${a.cantidad === 1 ? "una" : a.cantidad} a por decidir`}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {formulario && (
          <>
            <CampoGuiado id="destino" guia={guia} className="space-y-2">
              <span id={`${idDestino}-titulo`} className={campoEtiqueta}>
                {guia.etiqueta("destino", "A dónde van")}
              </span>
              <div role="group" aria-labelledby={`${idDestino}-titulo`} data-guia="prod-orden-segundas.destino" className="flex flex-wrap gap-2">
                {DESTINOS_SEGUNDA.map((d) => (
                  <button key={d.valor} type="button" className="pildora-cayla" aria-pressed={borrador.destino === d.valor} onClick={() => cambiar({ destino: d.valor })}>
                    {d.texto}
                  </button>
                ))}
              </div>
            </CampoGuiado>

            <CampoGuiado id="cantidad" guia={guia}>
              <CampoTexto
                id="destino-cantidad"
                etiqueta={guia.etiqueta("cantidad", "Cuántas")}
                inputMode="numeric"
                pie={avisoCantidad.motivo ?? pieCantidad(segundas.porDecidir)}
                tono={avisoCantidad.motivo ? "error" : undefined}
                value={borrador.cantidad}
                onChange={(e) => cambiar({ cantidad: limpiarCantidad(e.target.value) })}
                onBlur={avisoCantidad.alSalir}
                maxLength={7}
              />
            </CampoGuiado>

            <CampoGuiado id="nota" guia={guia}>
              <CampoTexto
                id="destino-nota"
                etiqueta={guia.etiqueta("nota", etiquetaNota(borrador.destino))}
                pie={pieNota(borrador.destino)}
                placeholder={sugerenciaDeNota(borrador.destino)}
                value={borrador.nota}
                onChange={(e) => cambiar({ nota: e.target.value })}
                maxLength={MAX_NOTA_DESTINO}
              />
            </CampoGuiado>
          </>
        )}

        {segundas.puedeAnotar && (
          <div className="space-y-3">
            {formulario ? (
              <>
                <CampoGuiado id="quien" guia={guia}>
                  <ComboResponsable control={responsable} deshabilitado={cargando || deshaciendo !== null} compacto />
                </CampoGuiado>
                <PieGuia guia={guia} listo="Todo listo para anotar el destino." conFrase />
              </>
            ) : (
              segundas.anotaciones.length > 0 && <ComboResponsable control={responsable} deshabilitado={deshaciendo !== null} compacto />
            )}
          </div>
        )}

        {/* Sin nada por decidir, la hoja solo se lee: se cierra con la ✕ de arriba (`conCerrar`) y no lleva pie. */}
        {formulario && (
          <div className="pie-hoja-fijo">
            <div className="border-t border-sand pt-3">
              <PieAcciones>
                <Boton type="button" onClick={() => avisoSalida.pedirAccion(onClose)}>
                  Cancelar
                </Boton>
                <Boton
                  type="submit"
                  peso="primario"
                  cargando={cargando}
                  textoCargando="Anotando…"
                  confirma={guia}
                  title={guia.frase ?? responsable.motivo ?? undefined}
                  className={guia.claseConfirmar}
                >
                  Anotar destino
                </Boton>
              </PieAcciones>
            </div>
          </div>
        )}
      </form>
      {avisoSalida.aviso}
    </Modal>
  );
}
