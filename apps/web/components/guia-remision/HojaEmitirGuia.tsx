"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Boton, CampoSelect, CampoTexto } from "@/components/ui/campos";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { Aviso } from "@/components/ui/Aviso";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { avisar } from "@/components/ui/Avisos";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { traducirError } from "@/lib/error-escritura";
import { sePuedeConfirmar } from "@/lib/guia-campos";
import { errorDeEmisionDeGuia, esRucValido, fechaMaximaDeEntrega, fraseDeLoQueSalio, leerBultosEscritos, leerPesoEscrito, pesoSugeridoKg, problemaDeBultosEscritos, problemaDePesoEscrito } from "@/lib/guias-remision-reglas";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { sugerenciasDeGuia } from "@/lib/sugerencias-guia-remision";
import type { TransportistaOpcion } from "@/lib/guias-remision-lecturas";

// «Emitir guía de remisión» de un traslado (ADR-0745): lo mínimo que la ley pide y que el sistema no sabe solo, en una hoja: quién
// transporta la caja, cuándo se la entregas, cuánto pesa y cuántos bultos son. Todo lo demás (de dónde sale, adónde llega, qué lleva, a
// nombre de quién) ya lo sabe el traslado y se copia a la guía al reservarla. Sirve igual para CORREGIR una guía que SUNAT rechazó o que
// todavía no salió: el mismo número, con los datos nuevos.
//
// Lo que guarda lo hace el servidor (`POST /api/lucode/guia`): reserva el número en la base y transmite a SUNAT por Lucode. Si Lucode no
// responde, la guía queda pendiente y se dice (principio 9): la caja ya salió y no se frena.

const ID_TRANSPORTISTA = "guia-transportista";
const ID_FECHA = "guia-fecha";
const ID_PESO = "guia-peso";
const ID_BULTOS = "guia-bultos";
const ID_RUC_NUEVO = "guia-ruc-nuevo";

type Inicial = { transportistaRuc: string; fechaEntrega: string; pesoKg: number; bultos: number; observaciones: string | null };

export function HojaEmitirGuia({
  transferenciaId,
  numeroTraslado,
  prendas,
  hoy,
  transportistas,
  inicial,
  corrige,
  alCambiar,
  onClose,
}: {
  transferenciaId: string;
  numeroTraslado: number;
  /** Cuántas prendas van: con ellas se propone el peso. */
  prendas: number;
  /** El día de hoy en Lima (`AAAA-MM-DD`). */
  hoy: string;
  transportistas: TransportistaOpcion[];
  /** Lo de la guía que se corrige; sin él, una guía nueva. */
  inicial?: Inicial;
  corrige: boolean;
  /** La guía cambió: la pantalla se vuelve a leer y recién ahí sale el aviso (la hoja ya estará cerrada). */
  alCambiar: (aviso: () => void) => void;
  onClose: () => void;
}) {
  const responsable = useResponsable();
  const sugerencias = useMemo(() => sugerenciasDeGuia({ prendas, hoy, transportistas }), [prendas, hoy, transportistas]);

  const [lista, setLista] = useState<TransportistaOpcion[]>(transportistas);
  const [ruc, setRuc] = useState(inicial?.transportistaRuc ?? sugerencias.transportistaRuc);
  const [fecha, setFecha] = useState(inicial?.fechaEntrega ?? sugerencias.fechaEntrega);
  const [peso, setPeso] = useState(String(inicial?.pesoKg ?? sugerencias.pesoKg));
  const [bultos, setBultos] = useState(String(inicial?.bultos ?? sugerencias.bultos));
  const [nota, setNota] = useState(inicial?.observaciones ?? "");
  const [enviando, setEnviando] = useState(false);
  const [errorHoja, setErrorHoja] = useState<string | null>(null);

  // Lo escrito se lee tal cual: lo que no es un número no se «arregla» en silencio (un «-5» no pasa a ser 5), se dice.
  const pesoNumero = leerPesoEscrito(peso) ?? Number.NaN;
  const bultosNumero = leerBultosEscritos(bultos) ?? Number.NaN;
  const malPeso = problemaDePesoEscrito(peso);
  const malBultos = problemaDeBultosEscritos(bultos);
  const problema = errorDeEmisionDeGuia({ fechaEntrega: fecha, hoy, pesoKg: pesoNumero, bultos: bultosNumero, rucTransportista: ruc });

  // La guía mira lo MISMO que frena la base: cada campo está hecho cuando su parte de `errorDeEmisionDeGuia` no dice nada.
  const sinRuc = !esRucValido(ruc);
  const sinFecha = errorDeEmisionDeGuia({ fechaEntrega: fecha, hoy, pesoKg: 1, bultos: 1, rucTransportista: "20000000000" }) !== null;
  const sinPeso = !Number.isFinite(pesoNumero);
  const sinBultos = !Number.isFinite(bultosNumero);
  const guia = useGuiaCampos([
    { id: "transportista", nombre: "Quién transporta", requerido: true, hecho: !sinRuc, pendiente: "Elige la empresa que lleva la caja." },
    { id: "fecha", nombre: "Cuándo se entrega", requerido: true, hecho: !sinFecha, pendiente: "Indica el día en que le entregas la caja." },
    { id: "peso", nombre: "Peso", requerido: true, hecho: !sinPeso, pendiente: "Escribe cuánto pesa la caja en kilos." },
    { id: "bultos", nombre: "Bultos", requerido: true, hecho: !sinBultos, pendiente: "Escribe cuántos bultos van." },
    { id: "responsable", nombre: "Quién la emite", requerido: true, hecho: responsable.listo, pendiente: responsable.motivo ?? "Elige quién hace esta operación." },
  ]);

  // ---- Agregar otra empresa de transporte: se escribe su RUC y el padrón de SUNAT trae su nombre. ----
  const [agregando, setAgregando] = useState(false);
  const [rucEscrito, setRucEscrito] = useState("");
  // El RUC se lee tal cual (con sus espacios de pegado recortados): lo que no son 11 números no se corrige en silencio, se dice.
  const rucNuevo = rucEscrito.trim();
  const rucMalEscrito = rucNuevo !== "" && /\D/.test(rucNuevo);
  const [nombreNuevo, setNombreNuevo] = useState<{ ruc: string; nombre: string } | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [sinNombre, setSinNombre] = useState<string | null>(null);
  const [guardandoEmpresa, setGuardandoEmpresa] = useState(false);
  const ultimoRuc = useRef("");

  useEffect(() => {
    if (!agregando || !esRucValido(rucNuevo) || ultimoRuc.current === rucNuevo) return;
    ultimoRuc.current = rucNuevo;
    const control = new AbortController();
    // Si el RUC cambia (o la hoja se cierra) mientras SUNAT todavía responde, esa consulta se cancela: no deja «buscando» pegado y el mismo RUC,
    // vuelto a escribir, se consulta otra vez (sin esto, borrar y reponer el último dígito dejaba la caja sin nombre ni consulta).
    let terminada = false;
    // `x-espera: no`: es una lectura de apoyo dentro de la hoja; el loader global no la tapa.
    fetch(`/api/padron?tipo=ruc&numero=${rucNuevo}`, { signal: control.signal, headers: { "x-espera": "no" } })
      .then((r) => r.json())
      .then((j: { nombre?: string | null; motivo?: string | null }) => {
        terminada = true;
        setBuscando(false);
        if (j.nombre) {
          setNombreNuevo({ ruc: rucNuevo, nombre: j.nombre });
          setSinNombre(null);
        } else {
          setNombreNuevo(null);
          setSinNombre(j.motivo ?? "SUNAT no devolvió el nombre de esa empresa. Revisa el RUC.");
        }
      })
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        terminada = true;
        setBuscando(false);
        setNombreNuevo(null);
        setSinNombre("No se pudo consultar a SUNAT ahora. Intenta de nuevo en un momento.");
      });
    setBuscando(true);
    return () => {
      if (terminada) return;
      control.abort();
      ultimoRuc.current = "";
      setBuscando(false);
    };
  }, [agregando, rucNuevo]);

  const nombreListo = nombreNuevo && nombreNuevo.ruc === rucNuevo ? nombreNuevo.nombre : null;

  async function guardarEmpresa() {
    if (!nombreListo) return;
    setGuardandoEmpresa(true);
    const { error } = await firmar(
      createClient().rpc("registrar_transportista" as never, { p_ruc: rucNuevo, p_razon_social: nombreListo } as never),
      responsable.firma(),
    );
    setGuardandoEmpresa(false);
    responsable.despues(error);
    if (error) {
      avisar.error(traducirError(error, "guardar la empresa de transporte"));
      return;
    }
    const nueva: TransportistaOpcion = {
      ruc: rucNuevo,
      razon_social: nombreListo,
      numero_registro_mtc: null,
      numero_autorizacion: null,
      codigo_entidad_autorizadora: null,
      predeterminado: false,
    };
    setLista((l) => (l.some((t) => t.ruc === nueva.ruc) ? l : [...l, nueva]));
    setRuc(nueva.ruc);
    setAgregando(false);
    setRucEscrito("");
    avisar.exito("Empresa de transporte guardada", { detalle: `${nombreListo} ya aparece en la lista.` });
  }

  async function emitir(e: React.FormEvent, cerrar: () => void) {
    e.preventDefault();
    setErrorHoja(null);
    // `revisar` dice, bajo cada campo, lo que falta, y lleva al primero (ADR-0611, mejora 1).
    if (!guia.revisar() || !sePuedeConfirmar(guia.campos) || problema) {
      if (problema && sePuedeConfirmar(guia.campos)) setErrorHoja(problema);
      return;
    }
    setEnviando(true);
    let r: Response;
    try {
      r = await fetch("/api/lucode/guia", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...responsable.encabezados() },
        body: JSON.stringify({
          transferencia_id: transferenciaId,
          transportista_ruc: ruc,
          fecha_entrega: fecha,
          peso_kg: pesoNumero,
          bultos: bultosNumero,
          observaciones: nota.trim() || null,
        }),
      });
    } catch {
      setEnviando(false);
      setErrorHoja("No hay conexión. La guía no se emitió: intenta de nuevo cuando vuelva.");
      return;
    }
    const cuerpo = (await r.json().catch(() => ({}))) as { estado?: string; numero?: string; error?: string; motivo?: string; pista?: string | null; salioCon?: { pesoKg: number; bultos: number } };
    setEnviando(false);
    // Un rechazo por el responsable (no está de turno…) relee la lista del combo; lo demás no lo toca.
    responsable.despues(r.status === 403 ? { message: cuerpo.error ?? null, hint: cuerpo.pista ?? null } : null);
    // La guía cambió si salió (200) o quedó guardada sin salir (502): se cierra para verla en su lugar. Un error de datos no la toca.
    if (r.ok) {
      const salioCon = cuerpo.salioCon;
      alCambiar(() => {
        // La guía ya había salido con otros datos (otra persona, otra pestaña): lo escrito aquí NO se aplicó y se dice con qué salió.
        if (salioCon) avisar.aviso(`La guía ${cuerpo.numero} ya había salido`, { detalle: `Salió con ${fraseDeLoQueSalio(salioCon)}, no con lo que escribiste.` });
        else if (cuerpo.estado === "aceptado") avisar.exito(`Guía ${cuerpo.numero} aceptada por SUNAT`);
        else if (cuerpo.estado === "rechazado") avisar.aviso(`SUNAT rechazó la guía ${cuerpo.numero}`, { detalle: "Mira el motivo en la guía y corrígela." });
        else avisar.exito(`Guía ${cuerpo.numero} enviada`, { detalle: "SUNAT todavía no contesta: pregúntale en un momento." });
      });
      cerrar();
      return;
    }
    if (r.status === 502) {
      alCambiar(() => avisar.aviso("La guía quedó guardada, pero no salió a SUNAT", { detalle: `${cuerpo.error ?? "Lucode no respondió."} Puedes volver a enviarla.` }));
      cerrar();
      return;
    }
    setErrorHoja(cuerpo.error ?? "No se pudo emitir la guía.");
  }

  const opciones = lista.map((t) => ({ valor: t.ruc, texto: t.razon_social, detalle: `RUC ${t.ruc}` }));

  return (
    <Modal
      titulo={corrige ? "Corregir la guía de remisión" : "Emitir guía de remisión"}
      subtitulo={`Traslado ${numeroTraslado}, ${prendas} ${prendas === 1 ? "prenda" : "prendas"}.`}
      onClose={onClose}
      variante="hoja"
    >
      {(cerrar) => (
        <form onSubmit={(e) => void emitir(e, cerrar)} onKeyDown={enterNoGuarda} className="space-y-6">
          <CampoGuiado id="transportista" guia={guia}>
            <div className="space-y-3" data-guia="guia-remision.transportista">
              <CampoSelect
                id={ID_TRANSPORTISTA}
                etiqueta={guia.etiqueta("transportista", "Quién transporta la caja")}
                valor={ruc}
                onValor={setRuc}
                opciones={opciones}
                marcador={opciones.length === 0 ? "Agrega la empresa de transporte" : "Elegir"}
                deshabilitado={enviando}
              />
              {!agregando ? (
                <button type="button" className="btn-cayla btn-enlace" onClick={() => setAgregando(true)} disabled={enviando}>
                  {opciones.length === 0 ? "Agregar una empresa de transporte" : "Es otra empresa"}
                </button>
              ) : (
                <div className="space-y-3 rounded-campo border border-sand p-3.5">
                  <CampoTexto
                    id={ID_RUC_NUEVO}
                    etiqueta="RUC de la empresa de transporte"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={14}
                    value={rucEscrito}
                    onChange={(e) => setRucEscrito(e.target.value)}
                    trabajando={buscando}
                    pie={rucMalEscrito ? "El RUC son 11 números, sin letras ni espacios." : (nombreListo ?? sinNombre ?? "Con los 11 números, SUNAT trae el nombre.")}
                    tono={rucMalEscrito || (sinNombre && !buscando) ? "error" : "neutro"}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Boton type="button" peso="primario" className="btn-chico" cargando={guardandoEmpresa} disabled={!nombreListo || !responsable.listo} onClick={() => void guardarEmpresa()}>
                      Guardar empresa
                    </Boton>
                    <Boton
                      type="button"
                      className="btn-chico"
                      onClick={() => {
                        setAgregando(false);
                        setRucEscrito("");
                        setNombreNuevo(null);
                        setSinNombre(null);
                        ultimoRuc.current = "";
                      }}
                    >
                      Cancelar
                    </Boton>
                  </div>
                </div>
              )}
            </div>
          </CampoGuiado>

          <CampoGuiado id="fecha" guia={guia}>
            <div data-guia="guia-remision.fecha">
              <CampoFecha
                id={ID_FECHA}
                etiqueta={guia.etiqueta("fecha", "Cuándo le entregas la caja")}
                valor={fecha}
                onValor={setFecha}
                min={hoy}
                motivoMin="No puede ser anterior a hoy."
                max={fechaMaximaDeEntrega(hoy)}
                motivoMax="Solo hoy o mañana."
                estricto
                disabled={enviando}
              />
            </div>
          </CampoGuiado>

          <div className="grid grid-cols-2 gap-3">
            <CampoGuiado id="peso" guia={guia}>
              <div data-guia="guia-remision.peso">
                <CampoTexto
                  id={ID_PESO}
                  etiqueta={guia.etiqueta("peso", "Peso en kilos")}
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={10}
                  value={peso}
                  onChange={(e) => setPeso(e.target.value)}
                  pie={malPeso ?? `Propuesto: ${pesoSugeridoKg(prendas)} kg. Pésala si puedes.`}
                  tono={malPeso ? "error" : "neutro"}
                  disabled={enviando}
                />
              </div>
            </CampoGuiado>
            <CampoGuiado id="bultos" guia={guia}>
              <div data-guia="guia-remision.bultos">
                <CampoTexto
                  id={ID_BULTOS}
                  etiqueta={guia.etiqueta("bultos", "Bultos")}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={bultos}
                  onChange={(e) => setBultos(e.target.value)}
                  pie={malBultos ?? "Cajas o bolsas que se entregan."}
                  tono={malBultos ? "error" : "neutro"}
                  disabled={enviando}
                />
              </div>
            </CampoGuiado>
          </div>

          <CampoTexto
            etiqueta="Nota para la guía (opcional)"
            autoComplete="off"
            maxLength={250}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            disabled={enviando}
          />

          <CampoGuiado id="responsable" guia={guia}>
            <div data-guia="guia-remision.responsable">
              <ComboResponsable control={responsable} deshabilitado={enviando} />
            </div>
          </CampoGuiado>

          {errorHoja && (
            <Aviso tono="error" enfocable>
              {errorHoja}
            </Aviso>
          )}

          <div className="pie-hoja-fijo flex flex-wrap items-center gap-x-3 gap-y-2 pt-2" data-guia="guia-remision.emitir">
            <PieGuia guia={guia} listo="Todo listo para emitir." />
            <div className="ml-auto pie-acciones">
              <Boton type="button" onClick={cerrar} disabled={enviando}>
                Cancelar
              </Boton>
              <Boton type="submit" peso="primario" cargando={enviando} textoCargando="Enviando a SUNAT…" confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                {corrige ? "Corregir y enviar" : "Emitir y enviar a SUNAT"}
              </Boton>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
