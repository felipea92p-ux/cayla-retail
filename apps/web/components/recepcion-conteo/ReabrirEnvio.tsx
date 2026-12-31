"use client";

import { useState } from "react";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { reabrirEnvio } from "@/lib/recepcion-conteo-acciones";
import { mensajeAlGuardar, TOPES_CONTEO } from "@/lib/recepcion-conteo-reglas";
import type { DetalleEnvio } from "@/lib/recepcion-envio-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";

// Reabrir (ADR-0393, decisión 5): «encontramos las 2 que faltaban». El envío vuelve a contarse; lo que faltó o sobró deja de valer hasta el
// próximo cierre (sale de «Nos debe»), lo pendiente vuelve al borrador de su línea y lo que entró al stock no se toca. Se dice por qué: queda
// en el historial del envío. Si Compras ya resolvió lo que faltó, la base lo frena y la pantalla lo dice.

export function ReabrirEnvio({ detalle, responsable, onReabierto, onCerrar }: { detalle: DetalleEnvio; responsable: ControlResponsable; onReabierto: () => void; onCerrar: () => void }) {
  const [motivo, setMotivo] = useState("");
  const [token] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guia = useGuiaCampos([
    { id: "reabrir-motivo", nombre: "Por qué", requerido: true, hecho: motivo.trim().length >= 3, pendiente: "Escribe por qué lo reabres." },
    { id: "reabrir-quien", nombre: "Quién reabre", requerido: true, hecho: responsable.listo, pendiente: "Elige quién reabre." },
  ]);

  async function reabrir() {
    if (!guia.puedeConfirmar || guardando) return;
    setGuardando(true);
    setError(null);
    const { error: e } = await reabrirEnvio({ p_despacho_id: detalle.id, p_version: detalle.version, p_motivo: motivo.trim(), p_token: token }, responsable.firma());
    responsable.despues(e);
    setGuardando(false);
    if (e) return setError(mensajeAlGuardar(e, "reabrir el envío"));
    avisar.exito(`${detalle.numero} reabierto`, { detalle: "Corrige lo que haga falta y vuelve a cerrarlo." });
    onReabierto();
  }

  return (
    <Modal titulo={`Reabrir ${detalle.numero}`} subtitulo="Lo que ya entró al stock no se toca." tamano="mediana" bloqueado={guardando} onClose={onCerrar} focoEnLaHoja>
      {(cerrar) => (
        <form
          noValidate
          className="rq-hoja"
          onKeyDown={enterNoGuarda}
          onSubmit={(e) => {
            e.preventDefault();
            void reabrir();
          }}
        >
          <CampoGuiado id="reabrir-motivo" guia={guia} titulo="¿Por qué?">
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              maxLength={TOPES_CONTEO.motivo}
              aria-label="Por qué se reabre"
              disabled={guardando}
              // sugerir-fijo: el motivo de reabrir es libre y no depende de nada elegido antes
              placeholder="Ej. Encontramos las 2 que faltaban"
              className="caja-campo-input resize-none"
            />
          </CampoGuiado>
          <CampoGuiado id="reabrir-quien" guia={guia} titulo="¿Quién reabre?">
            <ComboResponsable control={responsable} compacto conTitulo deshabilitado={guardando} />
          </CampoGuiado>
          {error && (
            <Aviso tono="error" titulo="No se pudo reabrir">
              {error}
            </Aviso>
          )}
          <div className="pie-acciones pie-hoja-fijo">
            <Boton type="button" peso="fantasma" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={guardando} textoCargando="Reabriendo…" confirma={guia}>
              Reabrir
            </Boton>
          </div>
        </form>
      )}
    </Modal>
  );
}
