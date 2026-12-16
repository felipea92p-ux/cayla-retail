"use client";

import { useState } from "react";
import { Chip, type TonoChip } from "@/components/ui/Chip";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { TituloGrupo, TituloSeccion } from "@/components/ui/TituloSeccion";
import { avisar } from "@/components/ui/Avisos";
import { ConfirmarTransmision } from "@/components/ConfirmarTransmision";
import { HojaEmitirGuia } from "@/components/guia-remision/HojaEmitirGuia";
import { useRefrescarYAvisar } from "@/lib/useRefrescarYAvisar";
import { diaDicho, fechaMaximaDeEntrega, numeroDeGuia, prendasDeLaGuia, puedeConsultarGuia, puedeReintentarGuia, textoEstadoGuia, type EstadoGuia, type GuiaRemision } from "@/lib/guias-remision-reglas";
import type { TransportistaOpcion } from "@/lib/guias-remision-lecturas";

// La guía de remisión de UN traslado (ADR-0745), vista desde la sede que envía (o un líder). Sin guía, ofrece emitirla; con guía, dice en qué
// va —qué respondió SUNAT, qué falta— y deja reenviarla, corregirla o preguntarle a SUNAT cómo va. Nada de esto frena el traslado: la caja
// ya salió, la guía es el papel que viaja con ella.

const TONO: Record<EstadoGuia, TonoChip> = { pendiente: "ambar", enviado: "pizarra", aceptado: "verde", rechazado: "rojo" };

export type TrasladoDeLaGuia = { id: string; numero: number; origen: string; destino: string; prendas: number };

export function GuiaDelTraslado({
  traslado,
  guia,
  transportistas,
  hoy,
  puedeEmitir,
  errorDeLectura,
}: {
  traslado: TrasladoDeLaGuia;
  guia: GuiaRemision | null;
  transportistas: TransportistaOpcion[];
  hoy: string;
  /** La sede que envía o un líder: quien puede pedirla. La base decide de verdad; esto solo evita ofrecer lo que va a fallar. */
  puedeEmitir: boolean;
  errorDeLectura: string | null;
}) {
  const refrescarYAvisar = useRefrescarYAvisar();
  const [hoja, setHoja] = useState<"emitir" | "corregir" | null>(null);
  const [confirmando, setConfirmando] = useState<"enviar" | "preguntar" | null>(null);
  const [trabajando, setTrabajando] = useState(false);

  async function hablarConSunat(encabezados: Record<string, string>) {
    setConfirmando(null);
    setTrabajando(true);
    let respuesta: Response | null = null;
    try {
      respuesta = await fetch("/api/lucode/guia", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezados },
        body: JSON.stringify({ transferencia_id: traslado.id }),
      });
    } catch {
      avisar.error("No hay conexión", { detalle: "No se pudo hablar con SUNAT. Intenta de nuevo cuando vuelva." });
    }
    setTrabajando(false);
    if (!respuesta) return;
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { estado?: EstadoGuia; numero?: string; error?: string };
    const { ok, status } = respuesta;
    const decir = () => {
      if (!ok) avisar.error("No se pudo", { detalle: cuerpo.error ?? "Intenta de nuevo en un momento." });
      else if (cuerpo.estado === "aceptado") avisar.exito(`Guía ${cuerpo.numero} aceptada por SUNAT`);
      else if (cuerpo.estado === "rechazado") avisar.aviso(`SUNAT rechazó la guía ${cuerpo.numero}`, { detalle: "Mira el motivo y corrígela." });
      else avisar.aviso(`La guía ${cuerpo.numero} sigue en trámite`, { detalle: "SUNAT todavía no contesta. Vuelve a preguntar en un momento." });
    };
    // La pantalla se rehace solo si la guía cambió: contestó (200) o quedó el intento anotado (502).
    if (ok || status === 502) refrescarYAvisar(decir);
    else decir();
  }

  if (errorDeLectura) {
    return (
      <Aviso tono="error" titulo="No se pudo leer la guía de este traslado">
        {errorDeLectura} Recarga la página; si sigue igual, avísale a un líder.
      </Aviso>
    );
  }

  if (!guia) {
    return (
      <section className="card-cayla space-y-4 p-5" data-guia="guia-remision.sin-guia" aria-labelledby="guia-sin">
        <div id="guia-sin">
          {/* La sede que recibe no sabe si la guía existe (la base no se lo dice, ADR-0239): no se le afirma que falta. */}
          <TituloGrupo>{puedeEmitir ? "Este traslado todavía no tiene guía de remisión" : `La guía de este traslado es de ${traslado.origen}`}</TituloGrupo>
        </div>
        {puedeEmitir ? (
          <>
            <p className="text-sm text-secundario">El papel de SUNAT que va con la caja.</p>
            <div>
              <Boton type="button" peso="primario" aria-haspopup="dialog" onClick={() => setHoja("emitir")} data-guia="guia-remision.emitir-boton">
                Emitir guía de remisión
              </Boton>
            </div>
          </>
        ) : (
          <p className="text-sm text-secundario">Viaja con la caja que envía.</p>
        )}
        {hoja && (
          <HojaEmitirGuia
            transferenciaId={traslado.id}
            numeroTraslado={traslado.numero}
            prendas={traslado.prendas}
            hoy={hoy}
            transportistas={transportistas}
            corrige={false}
            alCambiar={refrescarYAvisar}
            onClose={() => setHoja(null)}
          />
        )}
      </section>
    );
  }

  const prendas = prendasDeLaGuia(guia.items);
  // Solo se imprime lo que SUNAT aceptó (art. 34 de la RS 097-2012: antes de salir hace falta la constancia aceptada); en el ambiente de
  // prueba el papel no vale, así que ahí no es la acción principal.
  const papel = guia.estado === "aceptado" ? guia.pdf_url : null;
  const entregaVigente = guia.fecha_entrega_transportista >= hoy && guia.fecha_entrega_transportista <= fechaMaximaDeEntrega(hoy);
  const sinSalir = guia.estado === "pendiente";
  return (
    <section className="space-y-5" aria-label={`Guía de remisión ${numeroDeGuia(guia)}`}>
      <div className="card-cayla space-y-5 p-5" data-guia="guia-remision.estado">
        <TituloSeccion
          dato={<Chip tono={TONO[guia.estado]}>{textoEstadoGuia(guia.estado)}</Chip>}
          ayuda={guia.estado === "enviado" ? "Lucode ya la recibió y SUNAT aún no contesta. Pregúntale con el botón." : undefined}
        >
          {`Guía ${numeroDeGuia(guia)}`}
        </TituloSeccion>

        {guia.estado === "rechazado" && (
          <Aviso tono="error" titulo="SUNAT rechazó la guía">
            {guia.motivo_rechazo ?? "SUNAT no dijo por qué."}
          </Aviso>
        )}
        {sinSalir && (
          <Aviso tono="atencion" titulo="Todavía no salió a SUNAT">
            {guia.ultimo_error ? `${guia.ultimo_error.replace(/[.\s]+$/, "")}.` : "Falta enviarla."}
          </Aviso>
        )}

        <Pares>
          <ParDato rotulo="Transporta">{guia.transportista.denominacion}</ParDato>
          <ParDato rotulo="Se entrega el">{diaDicho(guia.fecha_entrega_transportista)}</ParDato>
          <ParDato rotulo="Peso">{`${Number(guia.peso_bruto_total)} kg`}</ParDato>
          <ParDato rotulo="Bultos">{guia.numero_bultos}</ParDato>
          {guia.entorno_transmision === "sandbox" && <ParDato rotulo="Ambiente" tono="ambar">De prueba (sin valor legal)</ParDato>}
        </Pares>

        <div className="flex flex-wrap gap-2" data-guia="guia-remision.acciones">
          {papel && (
            <BotonImprimir href={papel} nuevaPestana peso={guia.entorno_transmision === "produccion" ? "primario" : "fantasma"}>
              Imprimir la guía
            </BotonImprimir>
          )}
          {puedeEmitir && sinSalir && (
            <Boton type="button" peso="primario" cargando={trabajando} textoCargando="Enviando…" onClick={() => setConfirmando("enviar")}>
              Enviar a SUNAT
            </Boton>
          )}
          {puedeEmitir && puedeConsultarGuia(guia.estado) && guia.estado === "enviado" && (
            <Boton type="button" peso="primario" cargando={trabajando} textoCargando="Preguntando…" onClick={() => setConfirmando("preguntar")}>
              Preguntar a SUNAT cómo va
            </Boton>
          )}
          {puedeEmitir && puedeReintentarGuia(guia.estado) && guia.estado !== "enviado" && (
            <Boton type="button" onClick={() => setHoja("corregir")}>
              Corregir y reenviar
            </Boton>
          )}
        </div>
        {(guia.xml_url || guia.cdr_url) && (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-sand pt-3 text-sm text-secundario">
            <span>Para el contador:</span>
            {guia.xml_url && (
              <a href={guia.xml_url} target="_blank" rel="noreferrer" className="btn-enlace">
                XML
              </a>
            )}
            {guia.cdr_url && (
              <a href={guia.cdr_url} target="_blank" rel="noreferrer" className="btn-enlace">
                Constancia de SUNAT
              </a>
            )}
          </p>
        )}
      </div>

      <div className="card-cayla space-y-2 p-5" data-guia="guia-remision.prendas">
        <TituloGrupo cuenta={prendas}>Lo que declara la guía</TituloGrupo>
        <ul className="divide-y divide-sand rounded-campo border border-sand">
          {guia.items.map((i) => (
            <li key={i.codigo_interno} className="flex items-baseline justify-between gap-3 px-4 py-3">
              <span className="min-w-0 break-words text-sm text-tinta">{i.descripcion}</span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-tinta">× {i.cantidad}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-secundario">
          De {guia.punto_partida.sede} hacia {guia.punto_llegada.sede}.
        </p>
      </div>

      {confirmando && (
        <ConfirmarTransmision
          onClose={() => setConfirmando(null)}
          onTransmitir={(encabezados) => void hablarConSunat(encabezados)}
          titulo={confirmando === "enviar" ? "Enviar la guía a SUNAT" : "Preguntar a SUNAT cómo va la guía"}
          subtitulo={confirmando === "enviar" ? "Elige quién lo hace. Lo que llega a SUNAT no se deshace." : "Elige quién consulta. SUNAT no recibe nada nuevo."}
          accion={confirmando === "enviar" ? "Enviar" : "Preguntar"}
        />
      )}
      {hoja === "corregir" && (
        <HojaEmitirGuia
          transferenciaId={traslado.id}
          numeroTraslado={traslado.numero}
          prendas={prendas}
          hoy={hoy}
          transportistas={transportistas}
          corrige
          alCambiar={refrescarYAvisar}
          inicial={{
            transportistaRuc: guia.transportista_ruc,
            fechaEntrega: entregaVigente ? guia.fecha_entrega_transportista : hoy,
            pesoKg: Number(guia.peso_bruto_total),
            bultos: guia.numero_bultos,
            observaciones: guia.observaciones,
          }}
          onClose={() => setHoja(null)}
        />
      )}
    </section>
  );
}
