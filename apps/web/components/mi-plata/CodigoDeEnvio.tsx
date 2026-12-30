"use client";

import { MessageCircle } from "lucide-react";
import { BotonAncla } from "@/components/ui/campos";
import { BotonCopiar } from "@/components/ui/BotonCopiar";
import { enlaceDeWhatsapp, mensajeParaLaTienda, type EnvioSalido } from "@/lib/mis-envios-reglas";

// El código de un envío en su caja (ADR-0782): lo que la compradora escribe en cada fardo y con lo que la tienda lo busca en Recibir. A su lado, copiarlo
// y mandarlo por WhatsApp con el mensaje ya armado. Es la misma caja apenas sale («Salieron 3 envíos») y al abrir cualquier envío.

export function CodigoDeEnvio({
  envio,
  dice,
  nota,
  anulado = false,
}: {
  envio: EnvioSalido;
  /** Encima del código: qué lleva o para qué sirve. */
  dice: string;
  /** Debajo: «El mismo en los 2 fardos». */
  nota?: string;
  /** Un envío anulado no se manda por WhatsApp: ese código ya no lleva a nada. */
  anulado?: boolean;
}) {
  return (
    <div className="mch-codigo">
      <div>
        <span>{dice}</span>
        <b>{envio.numero}</b>
        {nota && <span>{nota}</span>}
      </div>
      <BotonCopiar texto={envio.numero} que={`el código ${envio.numero}`} forma="icono" />
      {!anulado && (
        <BotonAncla
          href={enlaceDeWhatsapp(mensajeParaLaTienda(envio))}
          target="_blank"
          rel="noopener noreferrer"
          peso="fantasma"
          aria-label={`Mandar el código ${envio.numero} por WhatsApp`}
          title="Mandar el código por WhatsApp"
        >
          <MessageCircle aria-hidden className="h-4 w-4 shrink-0" />
          WhatsApp
        </BotonAncla>
      )}
    </div>
  );
}
