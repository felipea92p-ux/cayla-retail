import { AvatarPersona } from "@/components/ui/AvatarPersona";
import { Modal } from "@/components/ui/Modal";
import { diaYHoraLima } from "@/lib/fechas-lima";
import type { HechoDelEnvio } from "@/lib/recepcion-cerrado-reglas";
import { Filas } from "./PartesDeLaLista";

/** Qué pasó con el envío, quién y cuándo: de lo último a lo primero (ADR-0781). Solo se lee. */
export function HistorialDelEnvio({ de, hechos, onCerrar }: { /** «Envío del 23 de diciembre». */ de: string; hechos: readonly HechoDelEnvio[]; onCerrar: () => void }) {
  return (
    <Modal titulo="Historial" subtitulo={de} tamano="mediana" conCerrar onClose={onCerrar}>
      <div className="rz-tiempo">
        <Filas
          filas={hechos}
          fila={(h) => {
            const { dia, hora } = diaYHoraLima(h.cuando);
            return (
              <li key={h.clave}>
                <AvatarPersona personaId={null} nombre={h.quien ?? "CAYLA"} tamano={32} />
                <span className="rz-que">
                  <b>{h.que}</b>
                  {h.nota && <span>«{h.nota}»</span>}
                  <small>
                    {h.quien ? `${h.quien}, ` : ""}
                    {dia} a las {hora}
                  </small>
                </span>
              </li>
            );
          }}
        />
      </div>
    </Modal>
  );
}
