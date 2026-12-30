"use client";

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Truck } from "lucide-react";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Boton, Desplegable } from "@/components/ui/campos";
import { avisar } from "@/components/ui/Avisos";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { quedaComoDe } from "@/lib/por-otra-persona-reglas";
import { usePorOtra } from "./PorOtra";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { soles } from "@/lib/compras-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { terminarDia } from "@/lib/mi-plata-acciones";
import { EVENTO_MANDAR, decisionesCierre, faltaCuentaDeLaDevolucion, puedeCerrarLaRonda, rondaYaSeCerro, textoCierre, type DecisionCierre, type MiPlata } from "@/lib/mi-plata-reglas";
import { camposCierre, cuadernoDelCierre, enviosDeLaRondaDichos, faltaPagarDeLaRonda, verboDeCierre } from "@/lib/mis-compras-hojas-reglas";
import { desdeCuandoVa, prendasDichas, vos, vozDe } from "@/lib/mis-compras-portada-reglas";
import type { EnvioMio } from "@/lib/mis-envios-reglas";
import { opcionesDeCuentas, type CuentaOpcion } from "@/lib/fondos-reglas";

// «Cerrar mi ronda» (ADR-0480; su cara, ADR-0782): la cuenta de la ronda como un cuaderno (lo que tenías al abrirla, lo que te dieron, lo que pagaste, los
// otros gastos y lo que te queda) y una sola pregunta: qué haces con lo que te queda. Te lo quedas para la próxima ronda o lo devuelves a una cuenta de
// CAYLA; si pusiste de tu bolsillo, no hay nada que elegir: CAYLA te lo devuelve. Lo que tenías lo calcula la base al tocar el botón
// (`terminar_dia_compras`, que conserva su nombre).
//
// Con prendas por mandar no se cierra (Felipe 2026-10-26): la hoja lo dice y su botón negro lleva a «Mandar a las tiendas».

type Plata = Pick<MiPlata, "tiene" | "hoy" | "ronda" | "porMandar" | "compras">;

/**
 * «Cerrar mi ronda»: el botón y su hoja. Va en la placa de lo que sigue cuando ya no falta mandar nada (ADR-0782).
 * `envios`: los de la ronda abierta, para verlos antes de cerrarla (Felipe 2026-10-26); `null` si no se pudieron leer.
 */
export function BotonCerrarRonda({
  plata,
  envios,
  hoy,
  cuentasDevolver = [],
  texto,
}: {
  plata: Plata;
  envios: EnvioMio[] | null;
  hoy?: string;
  cuentasDevolver?: CuentaOpcion[];
  /** Lo que dice el botón: lo pone la placa de lo que sigue. */
  texto: ReactNode;
}) {
  const [abierta, setAbierta] = useState(false);
  const origen = useRef<HTMLElement | null>(null);
  if (!plata.ronda.abierta) return null;
  return (
    <>
      <Boton
        type="button"
        aria-haspopup="dialog"
        data-guia="mi-plata.termine"
        onClick={(e) => {
          origen.current = e.currentTarget;
          setAbierta(true);
        }}
      >
        {texto}
      </Boton>
      {abierta && <TerminarModal plata={plata} envios={envios} hoy={hoy} cuentasDevolver={cuentasDevolver} onClose={() => setAbierta(false)} volverA={origen} />}
    </>
  );
}

type Rechazo = { titulo: string; texto: string; tono: "error" | "atencion" };

function TerminarModal({
  plata,
  envios,
  hoy,
  cuentasDevolver,
  onClose,
  volverA,
}: {
  plata: Plata;
  envios: EnvioMio[] | null;
  hoy?: string;
  cuentasDevolver: CuentaOpcion[];
  onClose: () => void;
  volverA: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const por = usePorOtra();
  const voz = vozDe(por);
  const opciones = decisionesCierre(plata.tiene);
  const sinElegir = opciones.length === 1;
  const [decision, setDecision] = useState<DecisionCierre | null>(sinElegir ? opciones[0] : null);
  // La cuenta de CAYLA a la que devolvió (Felipe 2026-10-29): solo con «Lo devuelvo»; no llega elegida, la compradora sabe dónde entregó.
  const [cuentaId, setCuentaId] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [rechazo, setRechazo] = useState<Rechazo | null>(null);
  // Si un intento se quedó sin respuesta (corte de red), el siguiente puede encontrar la ronda ya cerrada: eso es éxito, no error.
  const [huboCorte, setHuboCorte] = useState(false);
  const texto = plata.ronda.abierta?.texto ?? "";
  const sePuedeCerrar = puedeCerrarLaRonda(plata.porMandar);
  const porMandar = plata.porMandar.reduce((n, t) => n + t.unidades, 0);
  const faltaCuenta = faltaCuentaDeLaDevolucion(decision, cuentasDevolver, cuentaId);
  const campos = camposCierre({ decision, cuentaId }, plata, cuentasDevolver);
  const guia = useGuiaCampos(campos);
  const cuaderno = cuadernoDelCierre(plata, voz);
  const falta = faltaPagarDeLaRonda(plata, voz);
  const salieron = envios ? enviosDeLaRondaDichos(envios) : null;
  const cerrada = vos(voz, `Cerraste tu ronda ${texto}`, `Cerraste la ronda ${texto} de ${voz.nombre}`);

  async function confirmar() {
    if (guardando || !sePuedeCerrar || !guia.revisar()) return;
    if (!decision || faltaCuenta) return;
    setRechazo(null);
    setGuardando(true);
    const { error } = await terminarDia({ p_decision: decision, p_cuenta_indicada_id: decision === "devuelve" ? cuentaId : null }, firmaOmitida("compra_terminar_dia", por?.personaId));
    setGuardando(false);
    if (error && rondaYaSeCerro(huboCorte, error)) {
      // El intento que se cortó sí llegó: la ronda ya está cerrada. Se dice así, sin repetir la decisión (pudo cambiar entre los dos toques).
      avisar.exito(cerrada, { detalle: "Ya se había guardado antes del corte." });
      onClose();
      router.refresh();
      return;
    }
    if (error) {
      if (esFalloDeRed(error)) setHuboCorte(true);
      return setRechazo(
        esFalloDeRed(error)
          ? { titulo: "Se cortó la conexión", texto: "No sabemos si se guardó. Vuelve a tocar el botón: si ya se guardó, no se repite.", tono: "atencion" }
          : { titulo: "No se guardó", texto: traducirError(error, "cerrar tu ronda"), tono: "error" },
      );
    }
    const cuenta = decision === "devuelve" ? cuentasDevolver.find((c) => c.id === cuentaId)?.nombre : null;
    avisar.exito(cerrada, { detalle: `${textoCierre({ decision, monto: Math.abs(plata.tiene) })}${cuenta ? ` Cuenta: ${cuenta}.` : ""}` });
    onClose();
    router.refresh();
  }

  const opcion = (k: DecisionCierre, titulo: string, detalle: string) => (
    <button
      type="button"
      className="mch-opc"
      aria-pressed={decision === k}
      disabled={guardando}
      onClick={() => {
        setRechazo(null);
        setDecision(k);
      }}
    >
      <span>
        <b>{titulo}</b>
        <small>{detalle}</small>
      </span>
    </button>
  );

  const desde = plata.ronda.abierta ? desdeCuandoVa(plata.ronda.abierta.abiertaEn, hoy ?? hoyLima()) : null;
  return (
    <Modal
      titulo={vos(voz, "Cerrar mi ronda", `Cerrar la ronda de ${voz.nombre}`)}
      subtitulo={[[texto, desde].filter(Boolean).join(", "), quedaComoDe(por)].filter(Boolean).join(". ")}
      onClose={onClose}
      variante="hoja"
      tamano="mediana"
      conCerrar
      alCerrarEnfocar={volverA}
      bloqueado={guardando}
    >
      {(cerrar) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirmar();
          }}
          className="mch"
        >
          <dl className="mch-cuaderno" data-guia="mi-plata.cuaderno">
            {cuaderno.renglones.map((r) => (
              <div key={r.clave}>
                <dt>
                  {r.rotulo}
                  {r.detalle && <small>{r.detalle}</small>}
                </dt>
                <dd>{r.monto}</dd>
              </div>
            ))}
            <div>
              <dt>{cuaderno.total.rotulo}</dt>
              <dd>{cuaderno.total.monto}</dd>
            </div>
          </dl>

          {!sePuedeCerrar ? (
            <Aviso tono="atencion" titulo={`Antes, manda ${prendasDichas(porMandar)}`}>
              La ronda se cierra cuando todo salió a su tienda.
            </Aviso>
          ) : plata.tiene > 0 ? (
            <div className="mch-campos">
              <CampoGuiado id="decision" guia={guia} titulo={vos(voz, "¿Qué haces con lo que te queda?", "¿Qué hace con lo que le queda?")}>
                <div role="group" aria-label={vos(voz, "¿Qué haces con lo que te queda?", "¿Qué hace con lo que le queda?")} className="mch-ops" data-guia="mi-plata.decision">
                  {opcion("se_queda", vos(voz, "Me lo quedo", "Se lo queda"), vos(voz, "Para tu próxima ronda", "Para su próxima ronda"))}
                  {opcion("devuelve", vos(voz, "Lo devuelvo", "Lo devuelve"), "A una cuenta de CAYLA")}
                </div>
              </CampoGuiado>
              {decision === "devuelve" && cuentasDevolver.length > 0 && (
                <CampoGuiado id="cuenta" guia={guia} titulo="¿A qué cuenta?">
                  <div data-guia="mi-plata.cuenta-devolucion">
                    <Desplegable
                      valor={cuentaId ?? ""}
                      onValor={(id) => {
                        setRechazo(null);
                        setCuentaId(id);
                      }}
                      opciones={opcionesDeCuentas(cuentasDevolver)}
                      marcador="Elige la cuenta"
                      etiquetaAccesible="¿A qué cuenta de CAYLA?"
                      deshabilitado={guardando}
                    />
                  </div>
                </CampoGuiado>
              )}
            </div>
          ) : (
            <p className="mch-nota">
              {plata.tiene < 0 ? vos(voz, `CAYLA te debe ${soles(-plata.tiene)}: Compras te lo paga.`, `CAYLA le debe ${soles(-plata.tiene)}: Compras se lo paga.`) : vos(voz, "No te quedó plata.", "No le quedó plata.")}
            </p>
          )}

          {falta && <p className="mch-nota">{falta}</p>}
          {/* Uno «en camino» no frena el cierre: se sigue viendo en «Mis envíos». */}
          {salieron && (
            <p className="mch-nota" data-guia="mi-plata.cerrar-envios">
              {salieron}
            </p>
          )}

          {rechazo && (
            <Aviso tono={rechazo.tono} titulo={rechazo.titulo}>
              {rechazo.texto}
            </Aviso>
          )}
          <div className="mch-pie pie-hoja-fijo pie-acciones">
            <Boton type="button" peso="fantasma" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            {sePuedeCerrar ? (
              <Boton
                key="cerrar"
                type="submit"
                peso="primario"
                cargando={guardando}
                textoCargando="Cerrando…"
                confirma={guia}
                title={guia.frase ?? undefined}
                className={`mcm-guardar ${guia.claseConfirmar}`}
                data-falta={guia.puedeConfirmar ? undefined : ""}
                data-guia="mi-plata.terminar"
              >
                {verboDeCierre(campos)}
              </Boton>
            ) : (
              <Boton
                key="mandar"
                type="button"
                peso="primario"
                className="mcm-guardar"
                data-guia="mi-plata.terminar"
                onClick={() => {
                  onClose();
                  // Un tick después: la hoja de cierre ya se está yendo cuando «Mandar a las tiendas» se abre.
                  setTimeout(() => window.dispatchEvent(new Event(EVENTO_MANDAR)), 0);
                }}
              >
                <Truck aria-hidden />
                Mandar
              </Boton>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
