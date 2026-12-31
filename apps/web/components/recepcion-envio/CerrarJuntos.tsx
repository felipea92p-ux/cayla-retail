"use client";

import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, BotonEnlace } from "@/components/ui/campos";
import { Casilla } from "@/components/ui/Casilla";
import { Modal } from "@/components/ui/Modal";
import { TEXTO_SIN_RESPUESTA, TEXTO_YA_NO_CALZA, armarCierre, porLoEscritoAlCerrar, porQueAparte, seCierraJunto, type CierreListo } from "@/lib/cerrar-juntos-reglas";
import { diaLargo } from "@/lib/ingresos-reglas";
import { aLaVenta, marcasDichas, textoEnElStock, type FilaDeEnvio } from "@/lib/envios-de-la-sede-reglas";
import { esFalloDeRed, esRespuestaIncierta } from "@/lib/error-escritura";
import { diaLima } from "@/lib/fechas-lima";
import { leerBorradorDelCierre } from "@/lib/recepcion-cierre-borrador";
import { cerrarConteo, leerConteos, ponerProveedorDeMarca } from "@/lib/recepcion-conteo-acciones";
import { HINT_CONTEO_CAMBIADO, mensajeAlGuardar, textoPrendas } from "@/lib/recepcion-conteo-reglas";
import { leerDetalleDelEnvio } from "@/lib/recepcion-envio-acciones";
import { esErrorDeResponsable, type Firma } from "@/lib/responsable-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { UnaFoto } from "./FotosDeEnvio";

// «Cerrar los 13» (ADR-0781, maqueta docs/maquetas/recibir-tres-toques-2026-12): los completos, marcados, y un botón. Cada uno se vuelve a leer y se
// cierra con el cierre de siempre, uno tras otro: su casilla se pone verde. Si uno cambió o la base lo rechaza, ese queda abierto con su motivo y los
// demás siguen. Un corte de internet sí detiene la fila: lo que falta se reintenta con el mismo token, así que nada se cierra dos veces.

const n = (x: number) => x.toLocaleString("es-PE");
const envios = (x: number) => `${n(x)} ${x === 1 ? "envío" : "envíos"}`;

/** Los rechazos de la base que dicen lo mismo: otra persona lo tocó mientras tanto. */
const CAMBIO_EN_MEDIO: ReadonlySet<string> = new Set(["version_cambiada", HINT_CONTEO_CAMBIADO, "envio_ya_recibido"]);

type Falla = { texto: string; /** Corta la fila: sin red o sin responsable, los que siguen fallarían igual. */ corta: boolean };

export function CerrarJuntos({
  completos,
  hoy,
  responsable,
  onCerrados,
  onClose,
}: {
  /** Todos los que solo falta cerrar: los que piden decidir algo salen abajo, con su motivo. */
  completos: readonly FilaDeEnvio[];
  hoy: string;
  responsable: ControlResponsable;
  /** Se cerró al menos uno: la portada se vuelve a leer. */
  onCerrados: () => void;
  onClose: () => void;
}) {
  // Lo que había al abrir: la portada se relee por detrás y una fila cerrada no puede desaparecer mientras se mira.
  const [lista] = useState(() => completos.filter(seCierraJunto));
  const [aparte] = useState(() => completos.filter((f) => !seCierraJunto(f)));
  const [sin, setSin] = useState<ReadonlySet<string>>(new Set());
  const [listos, setListos] = useState<ReadonlySet<string>>(new Set());
  const [fallas, setFallas] = useState<Readonly<Record<string, string>>>({});
  const [corte, setCorte] = useState<string | null>(null);
  const [cerrando, setCerrando] = useState(false);
  /** El cierre que ya salió de aquí por cada envío, tal como se mandó: un reintento lo repite igual y la base lo reconoce. */
  const intentos = useRef(new Map<string, { token: string; version: number; lineas: CierreListo["lineas"] }>());

  const elegidos = lista.filter((f) => !sin.has(f.clave) && !listos.has(f.clave));
  const abiertos = Object.keys(fallas).length;
  const guia = useGuiaCampos([{ id: "cerrar-juntos-quien", nombre: "Quién cierra", requerido: true, hecho: responsable.listo, pendiente: "Elige quién cierra." }]);
  const total = elegidos.reduce((a, f) => a + f.enStock, 0);
  const todasALaVenta = elegidos.every((f) => aLaVenta(f) === f.enStock);

  async function cerrarUno(f: FilaDeEnvio, firma: Firma | null): Promise<Falla | null> {
    const falla = (e: Parameters<typeof mensajeAlGuardar>[0], contexto: string): Falla => ({
      texto: CAMBIO_EN_MEDIO.has(e?.hint ?? "") ? TEXTO_YA_NO_CALZA : mensajeAlGuardar(e, contexto),
      corta: !!e && (esFalloDeRed({ message: e.message ?? "", code: e.code ?? null }) || esErrorDeResponsable(e)),
    });
    const id = f.envio!.id;
    const cerrar = async (i: { token: string; version: number; lineas: CierreListo["lineas"] }) => {
      const { error } = await cerrarConteo({ p_despacho_id: id, p_version: i.version, p_lineas: i.lineas, p_nota: null, p_token: i.token }, firma, null, { sinEspera: true });
      if (!error) return null;
      // Sin respuesta (se cortó, o el camino contestó 502/504) la base pudo haberlo cerrado: el intento se guarda para repetirlo igual, y la
      // fila se detiene ahí con su casilla marcada. Un rechazo de verdad deshizo todo en la base: ese intento ya no vale.
      if (esRespuestaIncierta(error)) return { texto: TEXTO_SIN_RESPUESTA, corta: true };
      intentos.current.delete(id);
      return falla(error, "cerrar el envío");
    };
    // Un cierre que se quedó sin respuesta se repite TAL CUAL (misma marca, mismos datos): si la base ya lo había guardado, contesta lo mismo.
    // Volver a leerlo lo encontraba cerrado y decía «Alguien lo cambió recién» de un cierre que era de esta misma persona.
    const previo = intentos.current.get(id);
    if (previo) return cerrar(previo);
    const [leidos, traia] = await Promise.all([leerConteos(id), f.sinAviso ? null : leerDetalleDelEnvio(id)]);
    if (leidos.error || traia?.error) return falla(leidos.error ?? traia?.error, "leer el envío");
    const escrito = leidos.conteos ? porLoEscritoAlCerrar(leerBorradorDelCierre(id, leidos.conteos.cierres.length)) : null;
    if (escrito) return { texto: escrito, corta: false };
    const cierre = leidos.conteos && armarCierre(leidos.conteos, traia?.detalle ?? null);
    if (!cierre) return { texto: TEXTO_YA_NO_CALZA, corta: false };
    for (const p of cierre.proveedores) {
      const { error } = await ponerProveedorDeMarca({ p_despacho_id: id, p_marca_id: p.marcaId, p_proveedor_id: p.proveedorId }, firma, { sinEspera: true });
      if (error) return falla(error, "poner de quién llegó");
    }
    const intento = { token: crypto.randomUUID(), version: f.version!, lineas: cierre.lineas };
    intentos.current.set(id, intento);
    return cerrar(intento);
  }

  async function cerrarTodos(cerrarHoja: () => void) {
    if (!guia.puedeConfirmar || elegidos.length === 0 || cerrando) return;
    setCerrando(true);
    setCorte(null);
    setFallas({});
    const firma = responsable.firma();
    const hechos = new Set(listos);
    let primera: string | null = null;
    let cortada: string | null = null;
    for (const f of elegidos) {
      const falla = await cerrarUno(f, firma);
      if (falla?.corta) {
        cortada = falla.texto;
        break;
      }
      if (falla) {
        setFallas((m) => ({ ...m, [f.clave]: falla.texto }));
        setSin((s) => new Set([...s, f.clave]));
        primera ??= f.clave;
      } else {
        hechos.add(f.clave);
        setListos(new Set(hechos));
        alaVista(f.clave);
      }
    }
    setCerrando(false);
    setCorte(cortada);
    if (hechos.size > listos.size) onCerrados();
    // Terminó con alguno abierto: se le muestra ese, con su motivo.
    if (primera && !cortada) requestAnimationFrame(() => alaVista(primera!));
    if (cortada || primera) return;
    avisar.exito(hechos.size === 1 ? "1 envío cerrado" : `${envios(hechos.size)} cerrados`);
    cerrarHoja();
  }

  const titulo = cerrando ? "Cerrando" : elegidos.length > 0 ? `Cerrar ${envios(elegidos.length)}` : listos.size > 0 ? `${envios(listos.size)} ${listos.size === 1 ? "cerrado" : "cerrados"}` : "Cerrar envíos";
  return (
    <Modal tamano="ancha" conCerrar bloqueado={cerrando} onClose={onClose} titulo={titulo} subtitulo={total === 0 ? undefined : todasALaVenta ? `${textoPrendas(total)}, ${total === 1 ? "ya está" : "todas"} en el stock` : textoEnElStock(elegidos)}>
      {(cerrarHoja) => (
        <div className="rp-hoja space-y-4">
          <ul className="rp-renglones" aria-label="Envíos completos">
            {lista.map((f) => {
              const hecho = listos.has(f.clave);
              const nombre = marcasDichas(f.marcas) ?? f.numero ?? "Envío";
              const dia = diaLima(f.instante);
              return (
                <li key={f.clave} className="rp-renglon" data-cierre={f.clave} data-hecho={hecho || undefined}>
                  {/* La fila entera marca: la etiqueta envuelve a su casilla. */}
                  <label>
                    <Casilla marcada={hecho || !sin.has(f.clave)} disabled={cerrando || hecho} onCambio={() => setSin((s) => alternar(s, f.clave))} etiqueta={`${nombre}, ${f.numero ?? ""}`} />
                    <UnaFoto prenda={f.prendas[0]} />
                    <span className="min-w-0">
                      <span className="block leading-snug">{nombre}</span>
                      <span className="rp-sub block">{dia ? diaLargo(dia, hoy) : f.numero}</span>
                    </span>
                    <span className="rp-renglon-n">{n(f.enStock)}</span>
                  </label>
                  {fallas[f.clave] && <Aparte texto={fallas[f.clave]} href={f.href} cual={nombre} />}
                </li>
              );
            })}
            {aparte.map((f) => (
              <li key={f.clave} className="rp-renglon">
                <div>
                  <UnaFoto prenda={f.prendas[0]} />
                  <span className="min-w-0 leading-snug">{marcasDichas(f.marcas) ?? f.numero}</span>
                  <span className="rp-renglon-n">{n(f.enStock)}</span>
                </div>
                <Aparte texto={porQueAparte(f)} href={f.href} cual={marcasDichas(f.marcas) ?? f.numero ?? "el envío"} />
              </li>
            ))}
          </ul>
          <CampoGuiado id="cerrar-juntos-quien" guia={guia}>
            <p className="mb-1.5 text-sm font-semibold text-tinta">{guia.etiqueta("cerrar-juntos-quien", "¿Quién cierra?")}</p>
            <ComboResponsable control={responsable} compacto conTitulo deshabilitado={cerrando} />
          </CampoGuiado>
          {guia.faltan.length > 0 && <PieGuia guia={guia} />}
          {/* Lo que salió mal va con los botones: la lista es larga y abajo de ella no se vería. */}
          <div className="pie-hoja-fijo space-y-3 pt-2">
            {corte && (
              <Aviso tono="error" titulo={listos.size > 0 ? `Se cerraron ${n(listos.size)}` : corte === TEXTO_SIN_RESPUESTA ? "Se quedó sin respuesta" : "No se cerró ninguno"}>
                {corte}
              </Aviso>
            )}
            <div className="pie-acciones">
              {abiertos > 0 && !corte && !cerrando && (
                <p role="status" className="rp-sub mr-auto">
                  {abiertos === 1 ? "1 quedó abierto" : `${n(abiertos)} quedaron abiertos`}
                </p>
              )}
            <Boton type="button" peso="discreto" onClick={cerrarHoja} disabled={cerrando}>
              {listos.size > 0 && !cerrando ? "Listo" : "Ahora no"}
            </Boton>
            {(elegidos.length > 0 || cerrando) && (
              <Boton type="button" peso="primario" onClick={() => void cerrarTodos(cerrarHoja)} cargando={cerrando} textoCargando={`Cerrando ${n(Math.min(listos.size + 1, lista.length))} de ${n(listos.size + elegidos.length)}…`} confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                <span className="flex items-center gap-2">
                  <Check aria-hidden className="h-4 w-4" />
                  Cerrar {envios(elegidos.length)}
                </span>
              </Boton>
            )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

const alaVista = (clave: string) => document.querySelector(`[data-cierre="${CSS.escape(clave)}"]`)?.scrollIntoView({ block: "nearest" });

const alternar = (s: ReadonlySet<string>, k: string): ReadonlySet<string> => (s.has(k) ? new Set([...s].filter((x) => x !== k)) : new Set([...s, k]));

/** Lo que no se cierra junto: por qué, y a dónde ir. */
function Aparte({ texto, href, cual }: { texto: string; href: string | null; cual: string }) {
  return (
    <p className="rp-renglon-aparte" role="status">
      <span>{texto}</span>
      {href && (
        <BotonEnlace href={href} peso="fantasma" className="btn-chico" aria-label={`Abrir ${cual}`}>
          Abrir
        </BotonEnlace>
      )}
    </p>
  );
}
