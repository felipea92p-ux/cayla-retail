"use client";

import { useEffect, useRef, useState } from "react";
import { Chip, type TonoChip } from "@/components/ui/Chip";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { TituloGrupo, TituloSeccion } from "@/components/ui/TituloSeccion";
import { avisar } from "@/components/ui/Avisos";
import { ConfirmarTransmision } from "@/components/ConfirmarTransmision";
import { HojaEmitirGuia, type ContextoDeHoja, type LineaConocida } from "@/components/guia-remision/HojaEmitirGuia";
import { HojaBajaGuia } from "@/components/guia-remision/HojaBajaGuia";
import { useRefrescarYAvisar } from "@/lib/useRefrescarYAvisar";
import { rutaParaImprimirGuia } from "@/lib/traslados-guia-reglas";
import { dejarDeEsperarGuia, esperarRespuestaDeGuia } from "@/lib/guias-esperando-sunat";
import {
  corrigeConOtroNumero,
  diaDicho,
  fechaDelTraslado,
  fechaMaximaDeEntrega,
  nombreDelConductor,
  numeroDeGuia,
  numerosRechazados,
  prendasDeLaGuia,
  puedeConsultarGuia,
  puedeDarseDeBaja,
  puedeReintentarGuia,
  textoEstadoGuia,
  type EstadoGuia,
  type GuiaRemision,
} from "@/lib/guias-remision-reglas";
import type { DatosParaHoja } from "@/lib/guias-remision-lecturas";

// UNA guía de remisión (ADR-0745), vista desde la sede que envía (o un líder): la de un traslado o una sin traslado (ADR-0748). Sin guía (un
// traslado que todavía no la tiene), ofrece emitirla; con guía, dice en qué va —qué respondió SUNAT, qué falta— y deja reenviarla, corregirla
// o preguntarle a SUNAT cómo va. Una aceptada se puede anotar como dada de baja en SUNAT, y una dada de baja se reemplaza por otra con el
// número siguiente (20261217224000). Nada de esto frena el traslado: la caja ya salió, la guía es el papel que viaja con ella.

const TONO: Record<EstadoGuia, TonoChip> = { pendiente: "ambar", enviado: "pizarra", aceptado: "verde", rechazado: "rojo", anulado: "apagado" };

export type TrasladoDeLaGuia = {
  id: string;
  numero: number;
  origen: string;
  destino: string;
  origenId: string;
  destinoId: string;
  prendas: number;
  /** Las prendas del traslado, para el borrador (una línea por modelo, color y talla). */
  lineas?: LineaConocida[];
};

export function GuiaDelTraslado({
  traslado,
  guia,
  paraHoja,
  hoy,
  puedeEmitir,
  errorDeLectura,
}: {
  /** El traslado del que sale la guía; null en una guía sin traslado. */
  traslado: TrasladoDeLaGuia | null;
  guia: GuiaRemision | null;
  paraHoja: DatosParaHoja;
  hoy: string;
  /** La sede que envía o un líder: quien puede pedirla. La base decide de verdad; esto solo evita ofrecer lo que va a fallar. */
  puedeEmitir: boolean;
  errorDeLectura: string | null;
}) {
  const refrescarYAvisar = useRefrescarYAvisar();
  const [hoja, setHoja] = useState<"emitir" | "corregir" | "baja" | null>(null);
  const [confirmando, setConfirmando] = useState<"enviar" | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [preguntando, setPreguntando] = useState(false);

  /** Lo que contestó el servidor, dicho en un aviso. */
  function decirResultado(ok: boolean, cuerpo: { estado?: EstadoGuia; numero?: string; error?: string }) {
    if (!ok) avisar.error("No se pudo", { detalle: cuerpo.error ?? "Intenta de nuevo en un momento." });
    else if (cuerpo.estado === "aceptado") avisar.exito(`Guía ${cuerpo.numero} aceptada por SUNAT`);
    else if (cuerpo.estado === "rechazado") avisar.aviso(`SUNAT rechazó la guía ${cuerpo.numero}`, { detalle: "Corrígela: sale con el número siguiente." });
    else avisar.aviso(`La guía ${cuerpo.numero} sigue en trámite`, { detalle: "SUNAT contesta en unos 5 minutos." });
  }

  /** Pregunta a SUNAT cómo va una guía enviada, sin enviar nada (no pide responsable). `sola`: al abrir la pantalla, sin loader y sin avisar
   *  si nada cambió ni si falló (el barrido de cada 5 minutos lo vuelve a intentar). */
  async function preguntarASunat(sola: boolean) {
    if (!guia) return;
    setPreguntando(true);
    let respuesta: Response | null = null;
    try {
      respuesta = await fetch("/api/lucode/guia/consultar", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(sola ? { "x-espera": "no" } : {}) },
        body: JSON.stringify({ guia_id: guia.id }),
      });
    } catch {
      if (!sola) avisar.error("No hay conexión", { detalle: "No se pudo preguntar a SUNAT. Intenta de nuevo cuando vuelva." });
    }
    setPreguntando(false);
    if (!respuesta) return;
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { estado?: EstadoGuia; numero?: string; error?: string };
    if (sola && (!respuesta.ok || cuerpo.estado === "enviado")) return;
    if (respuesta.ok && cuerpo.estado !== "enviado") dejarDeEsperarGuia(guia.id);
    if (respuesta.ok) refrescarYAvisar(() => decirResultado(true, cuerpo));
    else decirResultado(false, cuerpo);
  }

  // La respuesta de SUNAT ya se ve aquí: que `<AvisoDeGuias />` no la repita.
  useEffect(() => {
    if (guia && guia.estado !== "enviado") dejarDeEsperarGuia(guia.id);
  }, [guia]);

  // Una guía enviada se pregunta sola al abrirse: SUNAT suele contestar en minutos, y la pantalla no debe seguir diciendo «Enviada» de una
  // guía que ya rechazó (T003-1, 2026-12-17). Una vez por guía.
  const preguntada = useRef<string | null>(null);
  useEffect(() => {
    if (!guia || guia.estado !== "enviado" || !puedeEmitir || preguntada.current === guia.id) return;
    preguntada.current = guia.id;
    void preguntarASunat(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una sola vez por guía enviada; la función cambia en cada render
  }, [guia?.id, guia?.estado, puedeEmitir]);

  async function hablarConSunat(encabezados: Record<string, string>) {
    setConfirmando(null);
    setTrabajando(true);
    let respuesta: Response | null = null;
    try {
      respuesta = await fetch("/api/lucode/guia", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...encabezados },
        body: JSON.stringify(guia ? { guia_id: guia.id } : { transferencia_id: traslado?.id }),
      });
    } catch {
      avisar.error("No hay conexión", { detalle: "No se pudo hablar con SUNAT. Intenta de nuevo cuando vuelva." });
    }
    setTrabajando(false);
    if (!respuesta) return;
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { guiaId?: string; estado?: EstadoGuia; numero?: string; error?: string };
    const { ok, status } = respuesta;
    if (ok && cuerpo.estado === "enviado" && cuerpo.guiaId) esperarRespuestaDeGuia({ guiaId: cuerpo.guiaId, numero: cuerpo.numero ?? "" });
    const decir = () => decirResultado(ok, cuerpo);
    // La pantalla se rehace solo si la guía cambió: contestó (200) o quedó el intento anotado (502).
    if (ok || status === 502) refrescarYAvisar(decir);
    else decir();
  }

  const ubigeoDe = (id: string | undefined) => paraHoja.sedes.find((s) => s.ubicacion_id === id)?.ubigeo ?? null;
  // La hoja de un traslado sabe de dónde sale y adónde llega; la de una guía sin traslado elige sedes y categorías.
  const contexto: ContextoDeHoja | null = traslado
    ? {
        tipo: "traslado",
        transferenciaId: traslado.id,
        numeroTraslado: traslado.numero,
        prendas: guia ? prendasDeLaGuia(guia.items) : traslado.prendas,
        origen: { id: traslado.origenId, nombre: traslado.origen, ubigeo: ubigeoDe(traslado.origenId) },
        destino: { id: traslado.destinoId, nombre: traslado.destino, ubigeo: ubigeoDe(traslado.destinoId) },
        // Lo que ya salió dice lo que declaró; si todavía no tiene guía, las prendas del traslado.
        lineas: guia ? guia.items.map((i) => ({ codigo: i.codigo_interno, descripcion: i.descripcion, cantidad: i.cantidad })) : traslado.lineas,
      }
    : guia
      ? { tipo: "suelta", sedes: paraHoja.sedes, categorias: paraHoja.categorias }
      : null;
  const hojaComun = {
    hoy,
    transportistas: paraHoja.transportistas,
    vehiculos: paraHoja.vehiculos,
    conductores: paraHoja.conductores,
    papel: { empresa: paraHoja.empresa, fiscales: paraHoja.fiscales },
    alCambiar: refrescarYAvisar,
    onClose: () => setHoja(null),
  };

  if (errorDeLectura) {
    return (
      <Aviso tono="error" titulo="No se pudo leer la guía de este traslado">
        {errorDeLectura} Recarga la página; si sigue igual, avísale a un líder.
      </Aviso>
    );
  }

  if (!guia) {
    if (!traslado || !contexto) return null;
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
        {hoja && <HojaEmitirGuia contexto={contexto} {...hojaComun} />}
      </section>
    );
  }

  const prendas = prendasDeLaGuia(guia.items);
  // Solo se imprime lo que SUNAT aceptó (art. 34 de la RS 097-2012: antes de salir hace falta la constancia aceptada); en el ambiente de
  // prueba el papel no vale, así que ahí no es la acción principal.
  const aceptada = guia.estado === "aceptado";
  const fechaGuia = fechaDelTraslado(guia) ?? "";
  const fechaVigente = fechaGuia >= hoy && fechaGuia <= fechaMaximaDeEntrega(hoy);
  const privado = guia.modalidad_transporte === "02";
  // Un auto o una moto: la guía no lleva placa ni conductor (las de antes de 20261217224000 guardaban la placa igual).
  const autoOMoto = privado && guia.vehiculo_m1_l;
  const sinSalir = guia.estado === "pendiente";
  const dadaDeBaja = guia.estado === "anulado";
  const rechazadas = numerosRechazados(guia);
  return (
    <section className="space-y-5" aria-label={`Guía de remisión ${numeroDeGuia(guia)}`}>
      <div className="card-cayla space-y-5 p-5" data-guia="guia-remision.estado">
        <TituloSeccion
          dato={<Chip tono={TONO[guia.estado]}>{textoEstadoGuia(guia.estado)}</Chip>}
          ayuda={guia.estado === "enviado" ? "Lucode ya la recibió y SUNAT aún no contesta. El ERP le pregunta solo cada 5 minutos." : undefined}
        >
          {`Guía ${numeroDeGuia(guia)}`}
        </TituloSeccion>

        {guia.estado === "rechazado" && (
          <Aviso tono="error" titulo="SUNAT rechazó la guía">
            {`${(guia.motivo_rechazo ?? "SUNAT no dijo por qué.").replace(/[.\s]+$/, "")}. Corrígela: sale con el número siguiente.`}
          </Aviso>
        )}
        {dadaDeBaja && (
          <Aviso tono="info" titulo="Se dio de baja en SUNAT">
            {`${guia.baja_motivo ?? "Sin motivo anotado"}${guia.baja_en ? `, el ${diaDicho(guia.baja_en)}` : ""}. Emite otra: sale con el número siguiente.`}
          </Aviso>
        )}
        {sinSalir && (
          <Aviso tono="atencion" titulo="Todavía no salió a SUNAT">
            {guia.ultimo_error ? `${guia.ultimo_error.replace(/[.\s]+$/, "")}.` : "Falta enviarla."}
          </Aviso>
        )}

        <Pares>
          {privado ? (
            <>
              <ParDato rotulo="Viaja en">{autoOMoto ? "Auto o moto propio" : `Vehículo ${guia.vehiculo?.placa ?? ""}`.trim()}</ParDato>
              {!autoOMoto && <ParDato rotulo="Maneja">{guia.conductor ? nombreDelConductor(guia.conductor) : "—"}</ParDato>}
              <ParDato rotulo="Sale el">{diaDicho(fechaGuia)}</ParDato>
            </>
          ) : (
            <>
              <ParDato rotulo="Transporta">{guia.transportista?.denominacion ?? "—"}</ParDato>
              <ParDato rotulo="Se entrega el">{diaDicho(fechaGuia)}</ParDato>
            </>
          )}
          <ParDato rotulo="Peso">{`${Number(guia.peso_bruto_total)} kg`}</ParDato>
          <ParDato rotulo="Bultos">{guia.numero_bultos}</ParDato>
          {guia.entorno_transmision === "sandbox" && <ParDato rotulo="Ambiente" tono="ambar">De prueba (sin valor legal)</ParDato>}
          {rechazadas.length > 0 && <ParDato rotulo="Reemplaza a">{rechazadas.join(", ")}</ParDato>}
        </Pares>

        <div className="flex flex-wrap gap-2" data-guia="guia-remision.acciones">
          {aceptada && (
            <BotonImprimir
              href={rutaParaImprimirGuia(guia.id)}
              peso={guia.entorno_transmision === "produccion" ? "primario" : "fantasma"}
              title="Para imprimirla o guardarla en PDF"
              guia="guia-remision.imprimir"
            >
              Imprimir la guía
            </BotonImprimir>
          )}
          {puedeEmitir && sinSalir && (
            <Boton type="button" peso="primario" cargando={trabajando} textoCargando="Enviando…" onClick={() => setConfirmando("enviar")}>
              Enviar a SUNAT
            </Boton>
          )}
          {puedeEmitir && puedeConsultarGuia(guia.estado) && guia.estado === "enviado" && (
            <Boton type="button" peso="primario" cargando={preguntando} textoCargando="Preguntando…" onClick={() => void preguntarASunat(false)}>
              Preguntar a SUNAT cómo va
            </Boton>
          )}
          {puedeEmitir && contexto && ((puedeReintentarGuia(guia.estado) && guia.estado !== "enviado") || dadaDeBaja) && (
            <Boton type="button" peso={guia.estado === "rechazado" || dadaDeBaja ? "primario" : "fantasma"} onClick={() => setHoja("corregir")}>
              {dadaDeBaja ? "Emitir otra guía" : corrigeConOtroNumero(guia.estado) ? "Corregir y emitir de nuevo" : "Corregir y reenviar"}
            </Boton>
          )}
          {puedeEmitir && puedeDarseDeBaja(guia.estado) && (
            // Lo que abre una confirmación que no se deshace va en la gota de letra roja (ADR-0358, «Lo peligroso»).
            <Boton type="button" peso="peligro" aria-haspopup="dialog" onClick={() => setHoja("baja")} data-guia="guia-remision.dar-de-baja">
              Dar de baja
            </Boton>
          )}
        </div>
        {(guia.xml_url || guia.cdr_url || (aceptada && guia.pdf_url)) && (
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
            {aceptada && guia.pdf_url && (
              <a href={`/api/lucode/guia/pdf?id=${guia.id}`} download className="btn-enlace">
                PDF de Lucode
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
          De {guia.punto_partida.sede} hacia {guia.punto_llegada.sede}.{traslado ? "" : " Sin traslado: no movió el stock."}
        </p>
      </div>

      {confirmando && (
        <ConfirmarTransmision
          onClose={() => setConfirmando(null)}
          onTransmitir={(encabezados) => void hablarConSunat(encabezados)}
          titulo="Enviar la guía a SUNAT"
          subtitulo="Elige quién lo hace. Lo que llega a SUNAT no se deshace."
          accion="Enviar"
        />
      )}
      {hoja === "corregir" && contexto && (
        <HojaEmitirGuia
          contexto={contexto}
          {...hojaComun}
          inicial={{
            guiaId: guia.id,
            numero: numeroDeGuia(guia),
            modalidad: guia.modalidad_transporte ?? "01",
            autoOMoto,
            transportistaRuc: guia.transportista_ruc,
            placa: guia.vehiculo?.placa ?? null,
            conductorDocumento: guia.conductor?.numero_documento ?? null,
            fechaEntrega: fechaVigente ? fechaGuia : hoy,
            pesoKg: Number(guia.peso_bruto_total),
            bultos: guia.numero_bultos,
            observaciones: guia.observaciones,
            origenId: guia.ubicacion_origen_id,
            destinoId: guia.ubicacion_destino_id,
            lineas: guia.items.filter((i) => i.categoria_id).map((i) => ({ categoriaId: i.categoria_id ?? "", cantidad: i.cantidad })),
            rechazada: corrigeConOtroNumero(guia.estado),
            dadaDeBaja,
          }}
        />
      )}
      {hoja === "baja" && <HojaBajaGuia guiaId={guia.id} numero={numeroDeGuia(guia)} alCambiar={refrescarYAvisar} onClose={() => setHoja(null)} />}
    </section>
  );
}
