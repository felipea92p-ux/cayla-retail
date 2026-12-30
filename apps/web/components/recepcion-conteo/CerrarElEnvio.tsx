"use client";

import { useEffect, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Ayuda } from "@/components/Ayuda";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { listaDicha } from "@/lib/lista-dicha";
import {
  borrarBorradorDelCierre,
  conLoDecidido,
  costoAnotadoDePrenda,
  decisionCambiada,
  FOTO_VACIA,
  guardarBorradorDelCierre,
  leerBorradorDelCierre,
  type LoDecididoEnLinea,
} from "@/lib/recepcion-cierre-borrador";
import {
  camposDeCerrar,
  causaDeTodas,
  causasParaTodo,
  cifrasDeLaCaja,
  conLoQueNoLlego,
  conRespuesta,
  costosQueYaTenia,
  faltantesDe,
  filasDeDiferencia,
  filasQueYaSeContaron,
  idCostoDeLaFila,
  pideCosto,
  ponerLoMismo,
  respuestaDe,
  sinContarDeLaGuia,
  textoDeCerrar,
  textoDeLaDiferencia,
  TODO_LO_QUE_FALTA_DESDE,
  type FilaDeDiferencia,
} from "@/lib/recepcion-cierre-reglas";
import { cerrarConteo, corregirGuiaEnvio, leerConteos, ponerProveedorDeMarca } from "@/lib/recepcion-conteo-acciones";
import {
  cifrasDelEnvio,
  decisionInicial,
  deQuienLlego,
  HINT_CONTEO_CAMBIADO,
  idCampoProveedor,
  lineasParaCerrar,
  lineasSinModelosEnCero,
  lineaVisible,
  mensajeAlGuardar,
  modelosEnCeroDe,
  textoModelosEnCero,
  textoPrendas,
  TOPES_CONTEO,
  type ConteoDeLinea,
  type ConteosDelEnvio,
  type DecisionCierre,
  type FilaDeQuien,
  type LineaParaContar,
} from "@/lib/recepcion-conteo-reglas";
import { VALOR_OTRO, type DetalleEnvio } from "@/lib/recepcion-envio-reglas";
import { yaEnStockDelEnvio } from "@/lib/recepcion-modelos-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { CampoDeLista } from "./mesa/CampoDeLista";
import { Tela } from "./mesa/Tela";
import { ProveedorNuevoRecepcion, type ProveedorDeLaLista } from "./ProveedorNuevoRecepcion";

/** Lo que impide cerrar todavía, aunque la hoja ya esté abierta (otra persona contó mientras tanto). */
export type AntesDeLaHoja = { texto: string; accion: string };

const CAMBIO_EN_MEDIO: ReadonlySet<string> = new Set([HINT_CONTEO_CAMBIADO, "version_cambiada"]);

/**
 * «¿La caja quedó vacía?» (ADR-0781, maqueta docs/maquetas/recibir-tres-toques-2026-12). Cerrar un envío es una hoja, no otra pantalla: cada prenda ya pidió su costo y
 * su precio al llevarse al stock, así que aquí solo se dice qué pasó con lo que no cuadró, de quién llegó lo que vino sin aviso y quién cierra. Lo que nadie contó se
 * da por no llegado y se guarda en 0 justo antes. Lo contestado queda en este aparato hasta cerrar (`lib/recepcion-cierre-borrador.ts`).
 */
export function CerrarElEnvio({
  cual,
  detalle,
  version,
  lineas,
  sinAviso,
  reabierto,
  generacion,
  responsable,
  sugeridos,
  proveedores,
  onProveedorNuevo,
  fotoDe,
  antes,
  onIr,
  esperandoGuardar,
  sinGuardar,
  onReintentar,
  ponerEnCero,
  onConteoCambiado,
  onCerrado,
  onClose,
}: {
  /** «Envío del 10 de noviembre». */
  cual: string;
  detalle: DetalleEnvio;
  version: number;
  lineas: readonly LineaParaContar[];
  sinAviso: boolean;
  reabierto: boolean;
  /** Cuántas veces se cerró o reabrió: lo contestado en otra vuelta ya no vale. */
  generacion: number;
  responsable: ControlResponsable;
  /** De quién sería cada marca sin proveedor (ADR-0752): sale ya elegido y se guarda al cerrar. */
  sugeridos?: ConteosDelEnvio["sugeridos"];
  proveedores: readonly ProveedorDeLaLista[];
  onProveedorNuevo: (p: ProveedorDeLaLista) => void;
  fotoDe: (productoId: string) => string | null;
  antes: AntesDeLaHoja | null;
  onIr: () => void;
  /** Algo de lo contado todavía viaja, y cuántas líneas no se pudieron guardar: el cierre lee lo contado de la base, no de la pantalla. */
  esperandoGuardar: boolean;
  sinGuardar: number;
  onReintentar: () => void;
  /** Guarda en 0 una línea de la guía que nadie contó. */
  ponerEnCero: (linea: LineaParaContar) => Promise<{ conteo: ConteoDeLinea | null; motivo: string | null }>;
  onConteoCambiado: () => void;
  onCerrado: () => void;
  onClose: () => void;
}) {
  const conCeros = conLoQueNoLlego(lineas);
  const vistas = lineasSinModelosEnCero(conCeros);
  const enCero = modelosEnCeroDe(conCeros);
  const inicial = (l: LineaParaContar): DecisionCierre => decisionInicial(l, sinAviso);

  const [borrador] = useState(() => leerBorradorDelCierre(detalle.id, generacion));
  const [cambios, setCambios] = useState<Readonly<Record<string, LoDecididoEnLinea>>>(borrador?.decisiones ?? {});
  const decisiones: Record<string, DecisionCierre> = Object.fromEntries(vistas.map((l) => [l.clave, conLoDecidido(inicial(l), cambios[l.clave])]));
  const [guiaEscrita, setGuiaEscrita] = useState(borrador?.guia ?? detalle.numeroGuia ?? "");
  const [guiaGuardada, setGuiaGuardada] = useState(detalle.numeroGuia ?? "");
  const [versionTrasGuia, setVersionTrasGuia] = useState(0);
  const [nota, setNota] = useState(borrador?.nota ?? "");
  const [masDatos, setMasDatos] = useState(!!borrador?.nota || borrador?.guia != null);
  useEffect(() => {
    guardarBorradorDelCierre(detalle.id, generacion, {
      ...FOTO_VACIA,
      // El costo que se escribió al crear una prenda sin internet vive en el mismo borrador (`anotarCostoParaElCierre`): no se pisa.
      costosPrenda: borrador?.costosPrenda ?? {},
      decisiones: Object.fromEntries(Object.entries(cambios).filter(([, d]) => Object.keys(d).length > 0)),
      nota,
      guia: guiaEscrita === (detalle.numeroGuia ?? "") ? null : guiaEscrita,
    });
  }, [detalle.id, detalle.numeroGuia, generacion, borrador, cambios, nota, guiaEscrita]);

  // «De quién llegó», marca por marca: se guarda al elegirlo, así un rechazo se dice junto a su marca.
  const [puestos, setPuestos] = useState<Readonly<Record<string, { id: string; nombre: string }>>>({});
  const [poniendo, setPoniendo] = useState<string | null>(null);
  const [errorDeQuien, setErrorDeQuien] = useState<{ clave: string; texto: string } | null>(null);
  const [cambiarDeQuien, setCambiarDeQuien] = useState(false);
  const [agregando, setAgregando] = useState<{ fila: FilaDeQuien; tipeado: string } | null>(null);
  const deQuien = sinAviso ? deQuienLlego(vistas.filter(lineaVisible), puestos, sugeridos) : [];

  // El mismo token en cada intento de esta hoja: si la respuesta se perdió, la base no cierra dos veces.
  const [token] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const avisoError = useRef<HTMLDivElement>(null);

  const filas = filasDeDiferencia(vistas, { sinAviso, deudas: detalle.deudas, costoInicial: (l) => inicial(l).costo });
  const paraCerrar = { lineas: vistas, filas, decisiones, sinAviso, responsable: responsable.listo, deQuien };
  const guia = useGuiaCampos(camposDeCerrar(paraCerrar));
  const enElStock = yaEnStockDelEnvio(detalle.recibidos);
  const cifras = cifrasDeLaCaja(enElStock);
  // Lo que ya entró no siempre dice su prenda en la fila de la guía: su foto sale de lo que está en el stock con ese nombre.
  const fotoDeLaFila = (f: FilaDeDiferencia) => {
    const id = f.productoId ?? enElStock.find((y) => y.prenda === f.nombre)?.productoId;
    return id ? fotoDe(id) : null;
  };
  const porDetallar = cifrasDelEnvio(vistas).porDetallar;
  const danadas = enElStock.reduce((a, y) => a + y.danadas, 0);
  const faltantes = faltantesDe(filas);
  const espera = esperandoGuardar || sinGuardar > 0 || poniendo !== null || antes !== null;

  function responder(nuevas: Record<string, DecisionCierre>) {
    setError(null);
    setCambios((c) => ({ ...c, ...Object.fromEntries(vistas.map((l) => [l.clave, decisionCambiada(inicial(l), nuevas[l.clave] ?? decisiones[l.clave])] as const)) }));
  }

  async function ponerDeQuien(fila: FilaDeQuien, prov: { id: string; nombre: string } | undefined): Promise<string | null> {
    if (!prov) return null;
    setErrorDeQuien(null);
    const { error: e } = await ponerProveedorDeMarca({ p_despacho_id: detalle.id, p_marca_id: fila.marca?.id ?? null, p_proveedor_id: prov.id }, responsable.firma());
    responsable.despues(e);
    if (e) {
      const texto = mensajeAlGuardar(e, "poner de quién llegó");
      setErrorDeQuien({ clave: fila.clave, texto });
      return texto;
    }
    setPuestos((p) => ({ ...p, [fila.clave]: prov }));
    return null;
  }
  async function elegirDeQuien(fila: FilaDeQuien, prov: { id: string; nombre: string } | undefined) {
    if (poniendo) return;
    setPoniendo(fila.clave);
    await ponerDeQuien(fila, prov);
    setPoniendo(null);
  }

  function noSeCerro(texto: string) {
    setGuardando(false);
    setError(texto);
    requestAnimationFrame(() => avisoError.current?.focus());
  }

  async function cerrarEnvio() {
    if (guardando) return;
    if (!guia.puedeConfirmar) return void guia.revisar();
    if (espera) return;
    setGuardando(true);
    setError(null);
    // 1. Lo que la caja no trajo, en 0. Si algo falla más abajo, al reintentar estas ya están contadas y no se repiten.
    const enLaBase = new Map<string, ConteoDeLinea>();
    const sinContar = sinContarDeLaGuia(lineas);
    if (sinContar.length > 0) {
      // La lista de esta pantalla puede ser de hace un rato. Si otra persona contó una de esas filas desde otro aparato, ponerla en 0 le borraba
      // lo contado (la base toma lo último que llega): antes de tocarlas se pregunta cómo están ahora (auditoría 2026-12-30).
      const { conteos: ahora } = await leerConteos(detalle.id);
      if (!ahora) return noSeCerro("No se pudo comprobar lo contado. Revisa tu conexión y vuelve a intentarlo.");
      const contadasPorOtro = filasQueYaSeContaron(sinContar, ahora.conteos);
      if (contadasPorOtro.length > 0) {
        onConteoCambiado();
        return noSeCerro(`Otra persona ya contó ${listaDicha(contadasPorOtro.map((l) => l.categoria?.nombre ?? "una fila"))}. Mira la lista y vuelve a cerrar.`);
      }
    }
    for (const l of sinContar) {
      const { conteo, motivo } = await ponerEnCero(l);
      if (!conteo) return noSeCerro(motivo ?? "No se pudo guardar lo que no llegó: vuelve a intentarlo.");
      enLaBase.set(l.clave, conteo);
    }
    // 2. Los proveedores propuestos que nadie cambió, cada uno en su llamada: dentro del cierre se trabarían con una venta (ADR-0752).
    for (const f of deQuien) {
      if (!f.sugerido || !f.proveedor) continue;
      const texto = await ponerDeQuien(f, f.proveedor);
      if (texto) return noSeCerro(`${f.marca?.nombre ?? "Lo sin marca"}: ${texto}`);
    }
    // 3. La guía, si cambió: `corregir_guia_envio` sube la versión del envío y se cierra con la nueva. Vacía no borra la que había.
    let conVersion = Math.max(versionTrasGuia, version);
    const guiaNueva = guiaEscrita.trim();
    if (guiaNueva && guiaNueva !== guiaGuardada) {
      const { version: v, error: eg } = await corregirGuiaEnvio({ p_despacho_id: detalle.id, p_numero_guia: guiaNueva.slice(0, TOPES_CONTEO.guia) }, responsable.firma());
      responsable.despues(eg);
      if (eg || v == null) return noSeCerro(mensajeAlGuardar(eg, "corregir la guía"));
      setGuiaGuardada(guiaNueva);
      setVersionTrasGuia(v);
      conVersion = v;
    }
    // 4. El cierre, con todos los conteos: la base exige uno por línea.
    const contadas = vistas.map((l) => (enLaBase.has(l.clave) ? { ...l, conteo: enLaBase.get(l.clave)! } : l));
    const costos = costosQueYaTenia(contadas, (clave, productoId) => costoAnotadoDePrenda(detalle.id, generacion, clave, productoId));
    const { error: e } = await cerrarConteo(
      {
        p_despacho_id: detalle.id,
        p_version: conVersion,
        p_lineas: lineasParaCerrar(contadas, decisiones, sinAviso, costos),
        p_nota: nota.trim() ? nota.trim().slice(0, TOPES_CONTEO.notaEnvio) : null,
        p_token: token,
      },
      responsable.firma(),
      null,
    );
    responsable.despues(e);
    if (e?.hint === "envio_ya_recibido") {
      avisar.aviso("Otra persona ya lo cerró");
      return void onConteoCambiado();
    }
    if (e) {
      // Alguien contó mientras tanto: la pantalla se pone al día por detrás y la hoja sigue abierta con lo contestado.
      if (CAMBIO_EN_MEDIO.has(e.hint ?? "")) {
        onConteoCambiado();
        return noSeCerro("Otra persona cambió este envío. Ya está al día: revísalo y vuelve a cerrarlo.");
      }
      return noSeCerro(mensajeAlGuardar(e, "cerrar el envío"));
    }
    borrarBorradorDelCierre(detalle.id);
    onCerrado();
  }

  return (
    <>
      <Modal titulo="¿La caja quedó vacía?" subtitulo={cual} tamano="mediana" conCerrar bloqueado={guardando} onClose={onClose} focoEnLaHoja>
        {(cerrar) => (
          <form
            noValidate
            className="rq-hoja rz-hoja"
            data-guia="recepcion.al-cerrar"
            onKeyDown={enterNoGuarda}
            onSubmit={(ev) => {
              ev.preventDefault();
              void cerrarEnvio();
            }}
          >
            {cifras.prendas > 0 && (
              <div className="rz-tres">
                <Cifra n={cifras.prendas - danadas} nombre="en el stock" />
                <Cifra n={cifras.modelos} nombre={cifras.modelos === 1 ? "modelo" : "modelos"} />
                <Cifra n={cifras.marcas} nombre={cifras.marcas === 1 ? "marca" : "marcas"} />
              </div>
            )}

            {reabierto && filas.length > 0 && <p className="rz-dice">Lo que faltó o sobró se vuelve a anotar.</p>}
            {porDetallar > 0 && (
              <div className="rz-ojo">
                <TriangleAlert aria-hidden className="h-7 w-7" strokeWidth={1.5} /* unificar-fijo: ícono grande, de 28 px */ />
                <p>
                  <b>{textoPrendas(porDetallar)} sin llevar al stock</b>
                  {porDetallar === 1 ? "Si cierras, queda por terminar" : "Si cierras, quedan por terminar"}
                </p>
              </div>
            )}
            {danadas > 0 && (
              <Aviso tono="atencion" chico>
                {danadas === 1 ? "1 dañada, aparte del stock" : `${danadas} dañadas, aparte del stock`}
              </Aviso>
            )}
            {enCero.length > 0 && <p className="rz-dice">{textoModelosEnCero(enCero)}</p>}

            {filas.length > 0 && (
              <div className="rz-difs">
                {faltantes.length >= TODO_LO_QUE_FALTA_DESDE && (
                  <div className="rz-dif rz-todo">
                    <span className="rz-que">Todo lo que falta</span>
                    <QuePaso
                      etiqueta="Todo lo que falta"
                      opciones={causasParaTodo(filas)}
                      valor={causaDeTodas(filas, decisiones)}
                      marcador="Poner lo mismo"
                      deshabilitado={guardando}
                      onElegir={(causa) => responder(ponerLoMismo(decisiones, filas, causa))}
                    />
                  </div>
                )}
                {filas.map((f) => (
                  <Diferencia
                    key={f.id}
                    fila={f}
                    foto={fotoDeLaFila(f)}
                    decisiones={decisiones}
                    conCosto={pideCosto(f, vistas, decisiones)}
                    guia={guia}
                    deshabilitado={guardando}
                    onResponder={(r) => responder(conRespuesta(decisiones, f, r))}
                  />
                ))}
              </div>
            )}

            {deQuien.length > 0 && (
              <DeQuien
                filas={deQuien}
                todas={cambiarDeQuien}
                proveedores={proveedores}
                poniendo={poniendo}
                error={errorDeQuien}
                guia={guia}
                deshabilitado={guardando}
                onCambiar={() => setCambiarDeQuien(true)}
                onElegir={(f, id) => void elegirDeQuien(f, proveedores.find((p) => p.id === id))}
                onCrear={(fila, tipeado) => setAgregando({ fila, tipeado })}
              />
            )}

            <CampoGuiado
              id="responsable"
              guia={guia}
              titulo={
                <>
                  ¿Quién cierra?
                  {!sinAviso && <Ayuda titulo="Quién cierra">Quien hizo la compra no puede cerrar su envío, solo un Admin: firma otra persona de la tienda.</Ayuda>}
                </>
              }
            >
              <ComboResponsable control={responsable} compacto conTitulo deshabilitado={guardando} />
            </CampoGuiado>

            {masDatos ? (
              <div className="rz-mas">
                <CampoTexto
                  etiqueta="Número de guía"
                  value={guiaEscrita}
                  maxLength={TOPES_CONTEO.guia}
                  disabled={guardando}
                  onChange={(ev) => setGuiaEscrita(ev.target.value)}
                  // sugerir-fijo: el formato de un número de guía no depende de nada elegido antes
                  placeholder="Ej. T001-000342"
                />
                <CampoTexto
                  etiqueta="Nota"
                  value={nota}
                  maxLength={TOPES_CONTEO.notaEnvio}
                  disabled={guardando}
                  onChange={(ev) => setNota(ev.target.value)}
                  // sugerir-fijo: la nota de la recepción no depende de nada elegido antes
                  placeholder="Ej. Llegó en dos bolsas"
                />
              </div>
            ) : (
              <button type="button" className="btn-cayla btn-enlace rz-agregar" onClick={() => setMasDatos(true)}>
                Agregar una nota o la guía
              </button>
            )}

            <div className="pie-hoja-fijo rz-pie">
              {antes && (
                <Aviso
                  tono="atencion"
                  chico
                  accion={
                    <button
                      type="button"
                      className="btn-cayla btn-enlace"
                      onClick={() => {
                        onIr();
                        cerrar();
                      }}
                    >
                      {antes.accion}
                    </button>
                  }
                >
                  {antes.texto}
                </Aviso>
              )}
              {sinGuardar > 0 && (
                <Aviso
                  tono="error"
                  chico
                  accion={
                    <button type="button" className="btn-cayla btn-enlace" onClick={onReintentar}>
                      Reintentar
                    </button>
                  }
                >
                  {sinGuardar === 1 ? "Una prenda no se pudo guardar" : `${sinGuardar} prendas no se pudieron guardar`}: hasta guardarlas no se puede cerrar.
                </Aviso>
              )}
              {error && (
                <Aviso ref={avisoError} enfocable tono="error" titulo="No se cerró">
                  {error}
                </Aviso>
              )}
              <div className="pie-acciones">
                <Boton type="button" peso="discreto" disabled={guardando} onClick={cerrar}>
                  Todavía no
                </Boton>
                <Boton
                  type="submit"
                  peso="primario"
                  confirma={guia}
                  cargando={guardando}
                  textoCargando="Cerrando…"
                  disabled={espera}
                  title={esperandoGuardar && sinGuardar === 0 ? "Espera: lo último que contaste se está guardando" : undefined}
                  data-guia="recepcion.cerrar-boton"
                >
                  {textoDeCerrar(paraCerrar)}
                </Boton>
              </div>
            </div>
          </form>
        )}
      </Modal>
      {/* Fuera del <form> (ADR-0128): un clic o una tecla de esa hoja no debe llegar al envío de esta. */}
      {agregando && (
        <ProveedorNuevoRecepcion
          proveedores={proveedores}
          tipeado={agregando.tipeado}
          responsable={responsable}
          onRegistrado={(p) => {
            const { fila } = agregando;
            setAgregando(null);
            onProveedorNuevo(p);
            void elegirDeQuien(fila, p);
          }}
          onCerrar={() => setAgregando(null)}
        />
      )}
    </>
  );
}

function Cifra({ n, nombre }: { n: number; nombre: string }) {
  return (
    <p>
      <b>{n.toLocaleString("es-PE")}</b>
      {nombre}
    </p>
  );
}

/** «¿Qué pasó?»: una lista corta. Lo que significa cada causa se lee al abrirla. */
function QuePaso({ etiqueta, opciones, valor, marcador, deshabilitado, onElegir }: { etiqueta: string; opciones: FilaDeDiferencia["opciones"]; valor: string | null; marcador: string; deshabilitado: boolean; onElegir: (causa: string) => void }) {
  return (
    <div className="rz-corto">
      <CampoDeLista
        etiqueta={etiqueta}
        titulo={etiqueta}
        valor={valor ?? ""}
        texto={opciones.find((o) => o.valor === valor)?.texto ?? ""}
        marcador={marcador}
        grupos={[{ titulo: "", opciones: opciones.map((o) => ({ valor: o.valor, texto: o.texto, detalle: o.ayuda })) }]}
        deshabilitado={deshabilitado}
        onElegir={onElegir}
      />
    </div>
  );
}

function Diferencia({ fila: f, foto, decisiones, conCosto, guia, deshabilitado, onResponder }: { fila: FilaDeDiferencia; foto: string | null; decisiones: Readonly<Record<string, DecisionCierre>>; conCosto: boolean; guia: ReturnType<typeof useGuiaCampos>; deshabilitado: boolean; onResponder: (r: { causa?: string; nota?: string; costo?: string }) => void }) {
  const { causa, nota } = respuestaDe(f, decisiones);
  return (
    <>
      <CampoGuiado id={f.id} guia={guia} className={conCosto ? "rz-dif rz-con-costo" : "rz-dif"}>
        <Tela foto={foto} categoria={f.categoria} ancho={36} />
        <p className="rz-que">
          {f.nombre}
          <small>
            {f.marca && f.marca !== f.nombre && <span>{f.marca}</span>}
            <span>{textoDeLaDiferencia(f)}</span>
          </small>
        </p>
        <QuePaso etiqueta={`¿Qué pasó con ${f.nombre}?`} opciones={f.opciones} valor={causa} marcador="¿Qué pasó?" deshabilitado={deshabilitado} onElegir={(c) => onResponder({ causa: c })} />
        {causa === VALOR_OTRO && (
          <input // unificar-fijo: la caja va bajo la lista de su fila, sin título propio: su nombre lo oye el lector
            className="caja-cayla caja-campo rz-otro"
            aria-label={`Cuéntalo en una línea: ${f.nombre}`}
            value={nota}
            maxLength={TOPES_CONTEO.nota}
            disabled={deshabilitado}
            placeholder={f.tipo === "faltante" ? "Ej. La caja llegó abierta" : "Ej. Vinieron de otro pedido"}
            onChange={(e) => onResponder({ nota: e.target.value })}
          />
        )}
      </CampoGuiado>
      {conCosto && (
        <CampoGuiado id={idCostoDeLaFila(f)} guia={guia} className="rz-costo">
          <label>
            <span>Costo de cada una</span>
            <span className="rm-caja">
              <span aria-hidden>S/</span>
              <input // unificar-fijo: la misma caja del dinero de la mesa de Recibir (ADR-0781)
                inputMode="decimal"
                autoComplete="off"
                disabled={deshabilitado}
                value={decisiones[f.pidenCosto[0]]?.costo ?? ""}
                onChange={(e) => onResponder({ costo: e.target.value })}
              />
            </span>
          </label>
        </CampoGuiado>
      )}
    </>
  );
}

/** Lo que vino sin aviso: de quién es cada marca. Lo que ya se sabe se dice en una línea y «Cambiar» lo abre; solo se pregunta lo que falta. */
function DeQuien({ filas, todas, proveedores, poniendo, error, guia, deshabilitado, onCambiar, onElegir, onCrear }: { filas: readonly FilaDeQuien[]; todas: boolean; proveedores: readonly ProveedorDeLaLista[]; poniendo: string | null; error: { clave: string; texto: string } | null; guia: ReturnType<typeof useGuiaCampos>; deshabilitado: boolean; onCambiar: () => void; onElegir: (f: FilaDeQuien, proveedorId: string) => void; onCrear: (f: FilaDeQuien, tipeado: string) => void }) {
  const seSabe = todas ? [] : filas.filter((f) => f.proveedor && error?.clave !== f.clave);
  const seElige = filas.filter((f) => !seSabe.includes(f));
  return (
    <>
      {seSabe.length > 0 && (
        <p className="rz-dice rz-llego">
          Llegó de {listaDicha([...new Set(seSabe.map((f) => f.proveedor!.nombre))])}
          <button type="button" className="btn-cayla btn-enlace" disabled={deshabilitado} onClick={onCambiar}>
            Cambiar
          </button>
        </p>
      )}
      {seElige.map((f) => (
        <CampoGuiado key={f.clave} id={idCampoProveedor(f.clave)} guia={guia} titulo={
            f.marca ? (
              <>
                ¿De quién llegó {f.marca.nombre}?
                <Ayuda titulo="De quién llegó">Si no lo sabes, pregúntale a Compras antes de cerrar. Lo que ya está en el stock se puede vender igual.</Ayuda>
              </>
            ) : (
              "¿De quién llegó lo sin marca?"
            )
          }
        >
          <CampoDeLista
            etiqueta={f.marca ? `De quién llegó ${f.marca.nombre}` : "De quién llegó lo sin marca"}
            titulo="De quién llegó"
            valor={f.proveedor?.id ?? ""}
            texto={poniendo === f.clave ? "Guardando…" : (f.proveedor?.nombre ?? "")} // unificar-fijo: es lo que dice el campo mientras guarda, no un botón
            marcador={f.marca ? "Elige el proveedor" : "Lo completa Compras"}
            grupos={[{ titulo: "", opciones: proveedores.map((p) => ({ valor: p.id, texto: p.nombre, claves: p.ruc ? [p.ruc] : [] })) }]}
            deshabilitado={deshabilitado || poniendo !== null}
            onElegir={(id) => onElegir(f, id)}
            onCrear={(nombre) => onCrear(f, nombre)}
          />
          {error?.clave === f.clave && (
            <p role="alert" className="rz-mal">
              {error.texto}
            </p>
          )}
        </CampoGuiado>
      ))}
    </>
  );
}
