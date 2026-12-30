"use client";

import { useRef, useState } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, Desplegable } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { diaYHoraLima } from "@/lib/fechas-lima";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import type { ControlResponsable } from "@/lib/useResponsable";
import { registrarObservacion } from "@/lib/recepcion-conteo-acciones";
import {
  ejemploDeTipo,
  MAX_MENSAJE_OBSERVACION,
  nombreDeTipo,
  TIPOS_OBSERVACION,
  type ObservacionDeEnvio,
  type TipoObservacion,
} from "@/lib/observaciones-envio-reglas";

/** Lo ya anotado de lo que se cuenta, de la más vieja a la más nueva. */
export function ObservacionesAnotadas({ observaciones }: { observaciones: readonly ObservacionDeEnvio[] }) {
  if (observaciones.length === 0) return null;
  return (
    <ul className="rc-placa-observaciones space-y-1.5" aria-label="Observaciones anotadas">
      {observaciones.map((o) => {
        const cuando = o.creadoEn ? diaYHoraLima(o.creadoEn) : null;
        return (
          <li key={o.id} className="vd-placa flex flex-wrap items-baseline gap-x-2.5 gap-y-1 rounded-campo px-3 py-2">
            <Chip tono="ambar" versalitas={false}>
              {nombreDeTipo(o.tipo)}
            </Chip>
            <span className="min-w-0 flex-1 basis-56 text-detalle text-tinta wrap-anywhere">{o.mensaje}</span>
            <span className="text-detalle text-tenue">{[o.creadoPor, cuando ? `${cuando.dia} a las ${cuando.hora}` : null].filter(Boolean).join(", ")}</span>
          </li>
        );
      })}
    </ul>
  );
}

const OPCIONES = TIPOS_OBSERVACION.map((t) => ({ valor: t.valor, texto: t.nombre }));

/** «Anotar algo» (ADR-0781): qué pasó y su cuento, de una prenda o del envío entero (`lineaId` nulo). Abajo, lo que ya se anotó de lo mismo. */
export function HojaObservacion({
  despachoId,
  lineaId,
  de,
  anotadas,
  responsable,
  onAnotada,
  onCerrar,
}: {
  despachoId: string;
  lineaId: string | null;
  /** «Blusa Becky» o «Envío del 23 de diciembre». */
  de: string;
  anotadas: readonly ObservacionDeEnvio[];
  responsable: ControlResponsable;
  onAnotada: (o: ObservacionDeEnvio) => void;
  onCerrar: () => void;
}) {
  const [tipo, setTipo] = useState<TipoObservacion | "">("");
  const [mensaje, setMensaje] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // El mismo token en cada reintento: si la primera llegó y solo se perdió la respuesta, la base devuelve la misma sin anotar otra.
  const [token] = useState(() => crypto.randomUUID());
  const enVuelo = useRef(false);
  const guia = useGuiaCampos([
    { id: "obs-tipo", nombre: "Qué pasó", requerido: true, hecho: tipo !== "", pendiente: "Elige qué pasó." },
    { id: "obs-mensaje", nombre: "Cuéntalo", requerido: true, hecho: mensaje.trim() !== "", pendiente: "Escribe qué viste." },
  ]);

  async function guardar() {
    if (guardando || enVuelo.current || !guia.puedeConfirmar || !tipo) return;
    if (!responsable.listo) return setError(responsable.motivo ?? "Elige arriba quién recibe.");
    enVuelo.current = true;
    try {
      setGuardando(true);
      setError(null);
      const { observacion, error: falla } = await registrarObservacion(
        { p_despacho_id: despachoId, p_despacho_item_id: lineaId, p_tipo: tipo, p_mensaje: mensaje.trim(), p_token: token },
        responsable.firma(),
      );
      if (falla) responsable.despues(falla);
      if (falla || !observacion) {
        setGuardando(false);
        setError(
          falla
            ? esFalloDeRed(falla)
              ? "Se cortó la conexión y no sabemos si se guardó. Toca de nuevo «Guardar nota»: si ya se guardó, no se repite."
              : traducirError(falla, "guardar la nota")
            : "La base respondió, pero no pudimos leer la nota. Cierra esta hoja: debería estar anotada.",
        );
        return;
      }
      onAnotada(observacion);
      avisar.exito("Nota guardada", { detalle: nombreDeTipo(observacion.tipo) });
      onCerrar();
    } finally {
      enVuelo.current = false;
    }
  }

  return (
    <Modal titulo="Anotar algo" subtitulo={de} tamano="mediana" bloqueado={guardando} onClose={onCerrar}>
      {(cerrar) => (
        <form
          noValidate
          className="rq-hoja"
          onKeyDown={enterNoGuarda}
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
        >
          <CampoGuiado id="obs-tipo" guia={guia} titulo="¿Qué pasó?">
            <Desplegable valor={tipo} onValor={setTipo} opciones={OPCIONES} marcador="Elige qué pasó" etiquetaAccesible="Qué pasó" deshabilitado={guardando} />
          </CampoGuiado>
          <CampoGuiado id="obs-mensaje" guia={guia} titulo="Cuéntalo">
            <textarea
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
              rows={3}
              maxLength={MAX_MENSAJE_OBSERVACION}
              aria-label="Cuéntalo"
              disabled={guardando}
              placeholder={ejemploDeTipo(tipo || null)}
              className="caja-campo-input resize-none"
            />
          </CampoGuiado>
          <ObservacionesAnotadas observaciones={anotadas} />
          {error && (
            <Aviso tono="error" titulo="No se pudo guardar">
              {error}
            </Aviso>
          )}
          <div className="pie-acciones pie-hoja-fijo">
            <Boton type="button" peso="fantasma" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={guardando} textoCargando="Guardando…" confirma={guia}>
              Guardar nota
            </Boton>
          </div>
        </form>
      )}
    </Modal>
  );
}
