"use client";

import { useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Boton, CampoMonto, Desplegable, Interruptor } from "@/components/ui/campos";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { avisar } from "@/components/ui/Avisos";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useSedeActiva } from "@/components/SedeActiva";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { useResponsable } from "@/lib/useResponsable";
import { useIntento } from "@/lib/useIntento";
import { huellaDe } from "@/lib/intento-reglas";
import { AvisoIntentoIncierto, avisarCongelado } from "@/components/ui/AvisoIntentoIncierto";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { leerMontoPlata } from "@/lib/monto-plata-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { soles } from "@/lib/compras-reglas";
import { anotarPlata, anotarPlataPorOtra, subirVoucher } from "@/lib/mi-plata-acciones";
import { primerNombreDe, quedaComoDe } from "@/lib/por-otra-persona-reglas";
import { usePorOtra } from "./PorOtra";
import { bancoSugerido, camposAnotar, detalleAlAnotarPlata, diaDeLlegadaAMandar, fraseAnotar, limitesDeLlegada, type MedioPlata } from "@/lib/mi-plata-reglas";
import { opcionesDeCuentas, type CuentaOpcion } from "@/lib/fondos-reglas";
import { verboDePlata } from "@/lib/mis-compras-hojas-reglas";
import { vos, vozDe } from "@/lib/mis-compras-portada-reglas";
import { TarjetaFoto } from "./TarjetaFoto";

// «Me dieron plata» (ADR-0480, actividad 2; su cara, ADR-0782). La compradora anota cómo le llegó (transferencia, Yape o Plin, efectivo), cuánto y, si lo
// tiene, la foto del voucher; la primera vez también puede anotar la plata que ya tenía. Queda «por confirmar» hasta que Compras la mire, pero ya la puede
// usar.
//
// «Ya la tenía de antes» no es una forma de pago: es un interruptor aparte que solo aparece mientras puede anotarla (la base la rechaza después).
//
// La foto se sube ANTES de anotar y su ruta queda guardada: si la conexión se corta y la persona vuelve a tocar, se manda lo mismo (la
// marca de `useIntento` sigue a lo que se manda: con otra ruta, la base diría `token_reusado`). Quién firma (decisión 39): con la cuenta
// de una persona no hay combo —firma ella—; desde una terminal, el combo «Responsable».

const FORMAS = [
  { clave: "transferencia", etiqueta: "Transferencia", guia: "mi-plata.transferencia" },
  { clave: "yape_plin", etiqueta: "Yape o Plin", guia: "mi-plata.medio" },
  { clave: "efectivo", etiqueta: "Efectivo" },
] as const satisfies readonly { clave: MedioPlata; etiqueta: string; guia?: string }[];

const DIAS = [
  { valor: "hoy", texto: "Hoy" },
  { valor: "otro", texto: "Otro día" },
] as const;

export function AnotarPlata({
  puedeYaTenia,
  bancos,
  cuentas,
}: {
  puedeYaTenia: boolean;
  bancos: CuentaOpcion[];
  /** Bancos y cajas fuertes de CAYLA: de dónde salió la plata cuando un Propietario la anota por otra persona (ADR-0741). */
  cuentas: CuentaOpcion[];
}) {
  const por = usePorOtra();
  const [abierta, setAbierta] = useState(false);
  const origen = useRef<HTMLElement | null>(null);
  return (
    <>
      <Boton
        type="button"
        aria-haspopup="dialog"
        data-guia="mi-plata.me-dieron"
        onClick={(e) => {
          origen.current = e.currentTarget;
          setAbierta(true);
        }}
      >
        <span className="inline-flex items-center gap-2">
          <Plus aria-hidden className="h-4 w-4" />
          {por ? "Le dieron plata" : "Me dieron plata"}
        </span>
      </Boton>
      {abierta && <AnotarPlataModal puedeYaTenia={puedeYaTenia} bancos={bancos} cuentas={cuentas} onClose={() => setAbierta(false)} volverA={origen} />}
    </>
  );
}

type Rechazo = { titulo: string; texto: string; tono: "error" | "atencion" };

function AnotarPlataModal({
  puedeYaTenia,
  bancos,
  cuentas,
  onClose,
  volverA,
}: {
  puedeYaTenia: boolean;
  bancos: CuentaOpcion[];
  cuentas: CuentaOpcion[];
  onClose: () => void;
  volverA: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const [medio, setMedio] = useState<MedioPlata | null>(null);
  // «¿De qué banco salió?»: solo con una transferencia; llega elegido el BCP (Felipe 2026-10-26) y se cambia de un toque.
  const [banco, setBanco] = useState<string | null>(null);
  // Anotando por otra persona (ADR-0741): de dónde salió lo que no fue por banco. Sin elegida de fábrica: es plata de la empresa.
  const por = usePorOtra();
  const voz = vozDe(por);
  const [salioDe, setSalioDe] = useState<string | null>(null);
  const [monto, setMonto] = useState("");
  // «¿Qué día te llegó?» (20261110025000): llega «hoy»; se cambia si la plata ya había salido del banco antes (una compra anterior), para que el
  // saldo de esa cuenta no la reste otra vez hoy. Solo viaja si es otro día.
  const hoy = hoyLima();
  const [otroDia, setOtroDia] = useState(false);
  const [dia, setDia] = useState(hoy);
  const [archivo, setArchivo] = useState<File | null>(null);
  // La ruta de la foto ya subida, junto al archivo del que salió: si se elige otra foto, se vuelve a subir.
  const [subida, setSubida] = useState<{ archivo: File; ruta: string } | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [rechazo, setRechazo] = useState<Rechazo | null>(null);
  const intento = useIntento("anotar_plata_compras");
  const guardando = intento.enviando || subiendo;
  const congelada = intento.incierto;
  const [revisando, setRevisando] = useState(false);
  const esPersona = Boolean(useSedeActiva()?.personaSesionId);
  const responsable = useResponsable();

  const porBanco = medio === "transferencia" && bancos.length > 0;
  const pideOrigen = por !== null && medio !== null && medio !== "ya_tenia" && !porBanco;
  const yaTenia = medio === "ya_tenia";
  const limites = limitesDeLlegada(hoy);
  const campos = camposAnotar(
    { medio, monto, conFoto: archivo !== null, banco, hayBancos: bancos.length > 0, pideOrigen, origen: salioDe, diaMal: otroDia && !yaTenia && !(dia >= limites.min && dia <= limites.max) },
    puedeYaTenia,
    { esPersona, listo: responsable.listo, motivo: responsable.motivo },
  );
  const guia = useGuiaCampos(campos);
  const montoLeido = leerMontoPlata(monto);
  // En el celular la hoja se baja con el dedo (ADR-0479): un tirón sin querer, o el gesto «atrás», borraba el monto y la foto sin avisar.
  const salida = useSalidaSinGuardar(
    medio !== null || monto.trim() !== "" || archivo !== null,
    "Llenaste parte de esta plata y todavía no se anotó. Si cierras ahora, se pierde lo que llenaste.",
  );

  const limpiar = <T,>(f: (v: T) => void) => (v: T) => {
    setRechazo(null);
    f(v);
  };

  async function confirmar() {
    if (guardando) return;
    if (!congelada && !guia.revisar()) return;
    setRechazo(null);
    let ruta: string | null = null;
    // La que ya tenía no lleva foto: si eligió una antes de cambiar de idea, no viaja.
    if (archivo && !yaTenia) {
      if (subida?.archivo === archivo) {
        ruta = subida.ruta;
      } else {
        setSubiendo(true);
        const r = await subirVoucher(archivo);
        setSubiendo(false);
        if (!r.ruta) return setRechazo({ titulo: "No se subió la foto", texto: r.motivo ?? "Vuelve a elegirla.", tono: "error" });
        setSubida({ archivo, ruta: r.ruta });
        ruta = r.ruta;
      }
    }
    const conBanco = porBanco && banco !== null;
    const diaAMandar = yaTenia ? undefined : diaDeLlegadaAMandar(dia, hoy);
    const base = { p_medio: medio!, p_monto: montoLeido ?? 0, p_foto_ruta: ruta, ...(diaAMandar ? { p_fecha: diaAMandar } : {}) };
    // Por otra persona (ADR-0741): entra ya confirmada con la cuenta de donde salió. En lo propio, como siempre.
    const r = por
      ? await (() => {
          const args = { ...base, p_cuenta_origen_id: yaTenia ? null : porBanco ? banco : salioDe };
          return intento.enviar(huellaDe({ ...args, por: por.personaId }), (token, senal) =>
            anotarPlataPorOtra(args, firmaOmitida("plata_anotar", por.personaId), token, senal),
          );
        })()
      : await (() => {
          const args = { ...base, ...(conBanco ? { p_cuenta_indicada_id: banco } : {}) };
          const firma = esPersona ? firmaOmitida("plata_anotar") : responsable.firma();
          return intento.enviar(huellaDe(args), (token, senal) => anotarPlata(args, firma, token, senal));
        })();
    if (r.tipo === "ocupado") return;
    if (r.tipo === "congelado") return avisarCongelado(avisar);
    if (!esPersona) responsable.despues(r.tipo === "error" || r.tipo === "incierto" ? r.error : null);
    if (r.tipo === "incierto") return;
    if (r.tipo === "error") {
      return setRechazo(
        esFalloDeRed(r.error)
          ? { titulo: "Se cortó la conexión", texto: "No sabemos si se anotó. Vuelve a tocar el botón: si ya se guardó, no se repite.", tono: "atencion" }
          : { titulo: "No se anotó", texto: traducirError(r.error, "anotar la plata"), tono: "error" },
      );
    }
    anotada();
  }

  // Lo que se anuncia es lo que se mandó: con la hoja congelada mientras estuvo en duda, es lo mismo que guardó la base.
  function anotada() {
    avisar.exito(`Anotaste ${soles(montoLeido ?? 0)}`, {
      detalle: por ? `Entró en la plata de ${primerNombreDe(por.nombre)}, ya confirmada.` : detalleAlAnotarPlata(medio, porBanco && banco !== null),
    });
    // La guardia del «atrás» se retira antes de refrescar: los dos a la vez pueden recargar la página entera (useSalidaSinGuardar).
    void salida.retirarYa().then(() => router.refresh());
    onClose();
  }

  async function revisar() {
    setRevisando(true);
    const res = await intento.revisar();
    setRevisando(false);
    if (res.tipo === "hecho") return anotada();
    if (res.tipo === "no_llego") return avisar.aviso("La plata no se anotó", { detalle: "No quedó nada guardado: revisa los datos y vuelve a anotarla." });
    avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
  }

  const preguntaMonto = yaTenia ? vos(voz, "¿Cuánto tenías?", "¿Cuánto tenía?") : vos(voz, "¿Cuánto te dieron?", "¿Cuánto le dieron?");
  const listo = congelada ? "Volver a intentar" : por ? `${fraseAnotar(montoLeido)} a ${primerNombreDe(por.nombre)}` : fraseAnotar(montoLeido);
  return (
    <Modal
      titulo={vos(voz, "Me dieron plata", `Le dieron plata a ${voz.nombre}`)}
      subtitulo={quedaComoDe(por) ?? undefined}
      onClose={onClose}
      variante="hoja"
      tamano="mediana"
      conCerrar
      alCerrarEnfocar={volverA}
      bloqueado={guardando || congelada}
      antesDeCerrar={salida.pedirAccion}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void confirmar();
        }}
        className="mch"
      >
        <fieldset disabled={congelada} className="campos-congelables mch-campos min-w-0">
          {/* Con «Ya la tenía de antes» no hay cómo te la dieron: el campo se va, y queda solo cuánto tenía. */}
          {!yaTenia && (
            <CampoGuiado id="medio" guia={guia} titulo={vos(voz, "¿Cómo te la dieron?", "¿Cómo se la dieron?")}>
              <SegmentoDeslizante
                forma="modo"
                className="mcm-seg"
                etiqueta={vos(voz, "Cómo te la dieron", "Cómo se la dieron")}
                valor={medio ?? ""}
                onCambio={(v) => {
                  limpiar(setMedio)(v as MedioPlata);
                  if (v === "transferencia") setBanco((b) => b ?? bancoSugerido(bancos));
                }}
                opciones={FORMAS.map((f) => ({ ...f, deshabilitada: guardando }))}
              />
            </CampoGuiado>
          )}
          <CampoGuiado id="monto" guia={guia} titulo={preguntaMonto} className="mch-monto">
            <CampoMonto
              etiqueta={preguntaMonto}
              etiquetaOculta
              sinPie
              data-guia="mi-plata.monto"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={monto}
              disabled={guardando}
              onChange={(e) => limpiar(setMonto)(e.target.value)}
            />
          </CampoGuiado>
          {!yaTenia && (
            <div className="mch-par">
              {porBanco && (
                <CampoGuiado id="banco" guia={guia} titulo="¿De qué banco salió?">
                  <div data-guia="mi-plata.banco">
                    <Desplegable valor={banco ?? ""} onValor={limpiar(setBanco)} opciones={opcionesDeCuentas(bancos)} marcador="Elige el banco" etiquetaAccesible="¿De qué banco salió?" deshabilitado={guardando} />
                  </div>
                </CampoGuiado>
              )}
              {pideOrigen && (
                <CampoGuiado id="origen" guia={guia} titulo="¿De dónde salió?">
                  <Desplegable valor={salioDe ?? ""} onValor={limpiar(setSalioDe)} opciones={opcionesDeCuentas(cuentas)} marcador="Elige la cuenta" etiquetaAccesible="¿De dónde salió?" deshabilitado={guardando} />
                </CampoGuiado>
              )}
              <CampoGuiado id="dia" guia={guia} titulo="¿Qué día llegó?">
                <div data-guia="mi-plata.dia">
                  <Desplegable
                    valor={otroDia ? "otro" : "hoy"}
                    onValor={(v) => {
                      setRechazo(null);
                      setOtroDia(v === "otro");
                      if (v === "hoy") setDia(hoy);
                    }}
                    opciones={DIAS}
                    etiquetaAccesible="¿Qué día llegó?"
                    deshabilitado={guardando}
                  />
                </div>
              </CampoGuiado>
            </div>
          )}
          {otroDia && !yaTenia && (
            <CampoFecha
              etiqueta="El día en que llegó"
              caja
              valor={dia}
              onValor={limpiar(setDia)}
              {...limites}
              motivoMax="No puede ser un día que todavía no llega."
              motivoMin="Ese día es de hace más de 120 días."
              pie="Si la plata ya había salido del banco antes, pon ese día: así el saldo del banco no la descuenta otra vez hoy."
              disabled={guardando}
            />
          )}
          {puedeYaTenia && (
            <div data-guia="mi-plata.ya-tenia">
              <Interruptor activo={yaTenia} onActivo={(v) => limpiar(setMedio)(v ? "ya_tenia" : null)} etiqueta="Ya la tenía de antes" disabled={guardando} />
            </div>
          )}
          {!yaTenia && (
            <CampoGuiado id="foto" guia={guia}>
              <TarjetaFoto
                forma="boton"
                guia="mi-plata.foto"
                titulo={medio === "efectivo" ? "Foto del recibo" : "Foto del voucher"}
                ayuda={por ? "La captura del Yape o de la transferencia queda como respaldo" : "La captura del Yape o de la transferencia ayuda a Compras a confirmarla"}
                camara={false}
                archivo={archivo}
                deshabilitada={guardando}
                onArchivo={limpiar(setArchivo)}
              />
            </CampoGuiado>
          )}
          {!esPersona && (
            <CampoGuiado id="responsable" guia={guia} titulo="Quién anota">
              <ComboResponsable control={responsable} deshabilitado={guardando} />
            </CampoGuiado>
          )}
        </fieldset>
        {congelada ? (
          <AvisoIntentoIncierto onRevisar={() => void revisar()} revisando={revisando} />
        ) : (
          rechazo && (
            <Aviso tono={rechazo.tono} titulo={rechazo.titulo}>
              {rechazo.texto}
            </Aviso>
          )
        )}
        <div className="mch-pie pie-hoja-fijo pie-acciones">
          <Boton
            textoCargando={subiendo ? "Subiendo la foto…" : "Anotando…"}
            type="submit"
            peso="primario"
            cargando={guardando}
            confirma={congelada ? undefined : guia}
            title={guia.frase ?? undefined}
            className={`mcm-guardar ${guia.claseConfirmar}`}
            data-falta={congelada || guia.puedeConfirmar ? undefined : ""}
          >
            {/* Por otra persona, el botón la nombra: es el último momento para ver que es quien se quería (la plata no se anula). */}
            {verboDePlata(campos, monto, listo)}
          </Boton>
        </div>
        {salida.aviso}
      </form>
    </Modal>
  );
}
