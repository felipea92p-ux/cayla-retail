"use client";

import { AccionDelDia } from "./AccionDelDia";
import { TarjetaFoto } from "./TarjetaFoto";
import { useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { HandCoins } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Boton, CampoMonto } from "@/components/ui/campos";
import { Casilla } from "@/components/ui/Casilla";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { FichasMedio } from "@/components/ui/FichasMedio";
import { avisar } from "@/components/ui/Avisos";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useSedeActiva } from "@/components/SedeActiva";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { useResponsable } from "@/lib/useResponsable";
import { useIntento } from "@/lib/useIntento";
import { huellaDe } from "@/lib/intento-reglas";
import { AvisoIntentoIncierto, avisarCongelado } from "@/components/ui/AvisoIntentoIncierto";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { leerMontoPlata } from "@/lib/monto-plata-reglas";
import { diaMes, hoyLima } from "@/lib/fechas-lima";
import { soles } from "@/lib/compras-reglas";
import { anotarPlata, anotarPlataPorOtra, subirVoucher } from "@/lib/mi-plata-acciones";
import { primerNombreDe, quedaComoDe } from "@/lib/por-otra-persona-reglas";
import { usePorOtra } from "./PorOtra";
import { MEDIOS_PLATA, bancoSugerido, camposAnotar, detalleAlAnotarPlata, diaDeLlegadaAMandar, fraseAnotar, limitesDeLlegada, type MedioPlata } from "@/lib/mi-plata-reglas";
import type { CuentaOpcion } from "@/lib/fondos-reglas";
import { FichasCuenta } from "@/components/fondos/FichasCuenta";

// Compras simple (ADR-0480, actividad 2): «Me dieron plata». La compradora anota cómo le llegó (transferencia, Yape o Plin, efectivo),
// cuánto y, si lo tiene, la foto del voucher; la primera vez también puede anotar la plata que ya tenía. Queda «por confirmar» hasta que
// Compras la mire en «Revisar compras», pero ya la puede usar. Hecha para el celular.
//
// Las tres formas de recibir son las fichas de la hoja de cobro (`FichasMedio`, la pieza de «¿cómo se pagó?»). «Ya tenía» no es una forma
// de pago: es una casilla aparte que solo aparece mientras puede anotarla (la base la rechaza después).
//
// La foto se sube ANTES de anotar y su ruta queda guardada: si la conexión se corta y la persona vuelve a tocar, se manda lo mismo (la
// marca de `useIntento` sigue a lo que se manda: con otra ruta, la base diría `token_reusado`). Quién firma (decisión 39): con la cuenta
// de una persona no hay combo —firma ella—; desde una terminal, el combo «Responsable».

const FICHAS = [
  { clave: "transferencia", etiqueta: "Transferencia", corta: "Transf." },
  { clave: "yape", etiqueta: "Yape o Plin", corta: "Yape" },
  { clave: "efectivo", etiqueta: "Efectivo" },
] as const;
type Ficha = (typeof FICHAS)[number]["clave"];
const DE_FICHA: Record<Ficha, MedioPlata> = { transferencia: "transferencia", yape: "yape_plin", efectivo: "efectivo" };
const A_FICHA: Partial<Record<MedioPlata, Ficha>> = { transferencia: "transferencia", yape_plin: "yape", efectivo: "efectivo" };

export function AnotarPlata({
  puedeYaTenia,
  bancos,
  cuentas,
  ancha = false,
  compacta = false,
}: {
  puedeYaTenia: boolean;
  bancos: CuentaOpcion[];
  /** Bancos y cajas fuertes de CAYLA: de dónde salió la plata cuando un Propietario la anota por otra persona (ADR-0741). */
  cuentas: CuentaOpcion[];
  ancha?: boolean;
  /** La fila de la columna de acciones de «Mis compras» compacta (`AccionDelDia compacta`). */
  compacta?: boolean;
}) {
  const [abierta, setAbierta] = useState(false);
  const origen = useRef<HTMLElement | null>(null);
  return (
    <>
      <AccionDelDia
        guia="mi-plata.me-dieron"
        ancha={ancha}
        compacta={compacta}
        titulo="Me dieron plata"
        detalle={ancha ? "Se puede anotar antes de abrir la ronda" : "Yape, transferencia o efectivo"}
        icono={<HandCoins className="h-5 w-5" aria-hidden />}
        onClick={(e) => {
          origen.current = e.currentTarget;
          setAbierta(true);
        }}
      />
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
  const guia = useGuiaCampos(
    camposAnotar({ medio, monto, conFoto: archivo !== null, banco, hayBancos: bancos.length > 0, pideOrigen, origen: salioDe }, puedeYaTenia, {
      esPersona,
      listo: responsable.listo,
      motivo: responsable.motivo,
    }),
  );
  const montoLeido = leerMontoPlata(monto);
  const yaTenia = medio === "ya_tenia";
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
    if (!congelada && !guia.puedeConfirmar) {
      const ahora = guia.ahora ?? guia.faltan[0]?.id;
      if (ahora) guia.ir(ahora);
      return;
    }
    setRechazo(null);
    if (otroDia && !yaTenia && !dia) return setRechazo({ titulo: "Falta el día", texto: "Elige el día en que te llegó la plata, o vuelve a «hoy».", tono: "atencion" });
    let ruta: string | null = null;
    if (archivo) {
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

  return (
    <Modal
      titulo="Me dieron plata"
      subtitulo={quedaComoDe(por) ?? "La puedes usar de una vez. Compras la confirma después."}
      onClose={onClose}
      variante="hoja"
      // En PC la hoja se ensancha para llevar dos columnas (Felipe 2026-10-26, «A», docs/maquetas/mis-compras-envios-pc-2026-10/): el celular y la tablet siguen igual.
      ancho="max-w-md lg:max-w-3xl" // unificar-fijo: hoja de dos columnas solo desde 1024 px; bajo eso es la hoja angosta de siempre
      alCerrarEnfocar={volverA}
      bloqueado={guardando || congelada}
      antesDeCerrar={salida.pedirAccion}
    >
      {(cerrar) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirmar();
          }}
          className="space-y-5"
        >
          <fieldset disabled={congelada} className="campos-congelables min-w-0">
            {/* En PC: cómo te llegó y de qué banco, a la izquierda; cuánto y la foto, a la derecha. En el celular las cajas «desaparecen» (`contents`). */}
            <div className="flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-8">
            <div className="contents lg:flex lg:flex-col lg:gap-5">
            {/* Con «Ya tenía de antes» no hay cómo te llegó (no hay fichas): el título lo dice en vez de preguntar algo que ya no se contesta. */}
            <CampoGuiado id="medio" guia={guia} titulo={yaTenia ? "Plata de antes" : "¿Cómo te llegó?"}>
              {!yaTenia && (
                <FichasMedio<Ficha>
                  etiqueta="¿Cómo te llegó?"
                  // En PC la columna de la izquierda mide ~340 px: tres fichas lado a lado quedaban de 108 px, paradas y con el nombre a 9 px
                  // (y recortado si la hoja se angostaba). Una debajo de otra van acostadas, con el nombre entero y legible.
                  className="grid grid-cols-3 gap-2 lg:grid-cols-1"
                  opciones={FICHAS}
                  valor={medio ? (A_FICHA[medio] ?? null) : null}
                  onValor={(f) => {
                    limpiar(setMedio)(DE_FICHA[f]);
                    if (f === "transferencia") setBanco((b) => b ?? bancoSugerido(bancos));
                  }}
                  guia={(f) => (f === "yape" ? "mi-plata.medio" : f === "transferencia" ? "mi-plata.transferencia" : undefined)}
                  deshabilitado={guardando}
                />
              )}
              {puedeYaTenia && (
                // La casilla solo dibuja el cuadrito: el texto va al lado, y tocarlo también la marca.
                <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm text-tinta" data-guia="mi-plata.ya-tenia">
                  <Casilla
                    marcada={yaTenia}
                    onCambio={() => limpiar(setMedio)(yaTenia ? null : "ya_tenia")}
                    etiqueta={`${MEDIOS_PLATA.ya_tenia.nombre} de antes`}
                    disabled={guardando}
                  />
                  <span>
                    {MEDIOS_PLATA.ya_tenia.nombre} de antes
                    <span className="block text-sm text-taupe">{MEDIOS_PLATA.ya_tenia.ejemplo}. Solo esta primera vez.</span>
                  </span>
                </label>
              )}
            </CampoGuiado>
            {medio === "transferencia" && bancos.length > 0 && (
              <CampoGuiado id="banco" guia={guia} titulo="¿De qué banco salió?">
                <FichasCuenta etiqueta="¿De qué banco salió?" cuentas={bancos} valor={banco ?? ""} onValor={limpiar(setBanco)} deshabilitado={guardando} guia="mi-plata.banco" />
                <p className="mt-1.5 text-sm text-taupe">La cuenta de la empresa de donde salió la plata: así queda en Finanzas.{por ? "" : " Compras la confirma."}</p>
              </CampoGuiado>
            )}
            {pideOrigen && (
              <CampoGuiado id="origen" guia={guia} titulo="¿De dónde salió?">
                <FichasCuenta etiqueta="¿De dónde salió?" cuentas={cuentas} valor={salioDe ?? ""} onValor={limpiar(setSalioDe)} deshabilitado={guardando} />
              </CampoGuiado>
            )}
            </div>
            <div className="contents lg:flex lg:flex-col lg:gap-5">
            <CampoGuiado id="monto" guia={guia} titulo={yaTenia ? "¿Cuánto tenías?" : "¿Cuánto te dieron?"}>
              <CampoMonto
                etiqueta={yaTenia ? "¿Cuánto tenías?" : "¿Cuánto te dieron?"}
                etiquetaOculta
                data-guia="mi-plata.monto"
                inputMode="decimal"
                autoComplete="off"
                value={monto}
                disabled={guardando}
                onChange={(e) => limpiar(setMonto)(e.target.value)}
              />
            </CampoGuiado>
            {!yaTenia && medio && (
              <div data-guia="mi-plata.dia">
                {otroDia ? (
                  <div className="flex flex-col gap-1">
                    <CampoFecha
                      etiqueta="¿Qué día te llegó?"
                      valor={dia}
                      onValor={limpiar(setDia)}
                      {...limitesDeLlegada(hoy)}
                      motivoMax="No puede ser un día que todavía no llega."
                      motivoMin="Ese día es de hace más de 120 días."
                      pie="Si la plata ya había salido del banco antes, pon ese día: así el saldo del banco no la descuenta otra vez hoy."
                      disabled={guardando}
                    />
                    {/* La vuelta a «hoy» que promete el aviso de «Falta el día»: antes, una vez tocado «Cambiar el día», no había forma de volver
                        (auditoría 2026-11-12). */}
                    <button
                      type="button"
                      className="btn-cayla btn-enlace self-start"
                      onClick={() => {
                        setRechazo(null);
                        setOtroDia(false);
                        setDia(hoy);
                      }}
                      disabled={guardando}
                    >
                      Llegó hoy
                    </button>
                  </div>
                ) : (
                  <p className="flex flex-wrap items-center gap-x-2 text-sm text-taupe">
                    Llegó hoy, {diaMes(hoy)}
                    <button type="button" className="btn-cayla btn-enlace" onClick={() => setOtroDia(true)} disabled={guardando}>
                      Cambiar el día
                    </button>
                  </p>
                )}
              </div>
            )}
            {!yaTenia && (
              <CampoGuiado id="foto" guia={guia} titulo="Foto del voucher" ayuda="· opcional">
                <TarjetaFoto
                  guia="mi-plata.foto"
                  titulo="Foto del voucher"
                  ayuda={por ? "La captura del Yape o de la transferencia queda como respaldo." : "La captura del Yape o de la transferencia ayuda a Compras a confirmarla."}
                  camara={false}
                  archivo={archivo}
                  deshabilitada={guardando}
                  onArchivo={(f) => {
                    setRechazo(null);
                    setArchivo(f);
                  }}
                />
              </CampoGuiado>
            )}
            {!esPersona && (
              <CampoGuiado id="responsable" guia={guia} titulo="Quién anota">
                <ComboResponsable control={responsable} deshabilitado={guardando} />
              </CampoGuiado>
            )}
            </div>
            </div>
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
          <PieGuia guia={guia} listo="Todo listo para anotar." conFrase />
          <div className="pie-hoja-fijo pie-acciones pt-1">
            <Boton type="button" peso="fantasma" onClick={() => salida.pedirAccion(cerrar)} disabled={guardando || congelada}>
              Cancelar
            </Boton>
            <Boton
              textoCargando={subiendo ? "Subiendo la foto…" : "Anotando…"}
              type="submit"
              peso="primario"
              cargando={guardando}
              confirma={congelada ? undefined : guia}
              title={guia.frase ?? undefined}
              className={guia.claseConfirmar}
            >
              {/* Por otra persona, el botón la nombra: es el último momento para ver que es quien se quería (la plata no se anula). */}
              {congelada ? "Volver a intentar" : por ? `${fraseAnotar(montoLeido)} a ${primerNombreDe(por.nombre)}` : fraseAnotar(montoLeido)}
            </Boton>
          </div>
          {salida.aviso}
        </form>
      )}
    </Modal>
  );
}
