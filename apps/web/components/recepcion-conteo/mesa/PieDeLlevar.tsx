"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { CircleAlert, Pencil, Printer, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { AvisoCostoAtipico } from "@/components/AvisoCostoAtipico";
import { ComboResponsable } from "@/components/ComboResponsable";
import { LineaMargen } from "@/components/ui/LineaMargen";
import { PropuestaDePrecio } from "@/components/alta-producto/PropuestaDePrecio";
import { EtiquetaAhora } from "@/components/alta-producto/guia";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useMargenObjetivo, useRasgosDePrendas } from "@/components/ReglasDePrecio";
import { Boton, Interruptor } from "@/components/ui/campos";
import { MenuAcciones } from "@/components/ui/MenuAcciones";
import { Modal } from "@/components/ui/Modal";
import { avisoDeCostoDudoso } from "@/lib/costo-atipico-reglas";
import { fraseDelCostoDeAntes, montoDeAntes } from "@/lib/costo-de-antes-reglas";
import { fraseDelPrecioDeHoy, idCampoCosto, idCampoPrecio, precioParaElMargen } from "@/lib/costo-y-precio-al-recibir";
import { hoyLima } from "@/lib/fechas-lima";
import { pideRevisarAlRecibir, textoRevisarAlRecibir } from "@/lib/precio-propuesto-reglas";
import { leerPreciosDePrenda } from "@/lib/recepcion-conteo-acciones";
import { cambioDePrecioDeVenta, costoComoTexto, hoyDelPrecio, leerCostoCierre, leerPrecioNuevo } from "@/lib/recepcion-conteo-reglas";
import { abrirDistinto, rangoDeLoEscrito, valorDeFila, type Distinto, type FilaDistinta, type ModoDistinto, type ValorDeFila } from "@/lib/recepcion-distinto-reglas";
import { atipicosPorLinea } from "@/lib/recepcion-envio-reglas";
import { faltaDeLaPrenda, textoDeLlevar } from "@/lib/recepcion-mesa-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { DuenoDeLoQueEntra } from "../DuenoDeLoQueEntra";
import type { useLlevarAlStock } from "../useLlevarAlStock";
import type { usePreciosDeVenta } from "../usePreciosDeVenta";
import { AyudaDelCosto } from "./AyudaDelCosto";
import { DistintoPor } from "./DistintoPor";

// El pie de la prenda (ADR-0781): el costo, el precio de venta y un botón que la lleva al stock, siempre a la vista. Reemplaza a la hoja «Llevar 10 al
// stock». Los dos números se escriben (Felipe 2026-12-29); al lado va lo último, con «Costó igual» y «Queda igual» para no volver a teclearlo.
//
// La regla de qué deja pasar vive en `useLlevarAlStock` (la misma de la hoja de corregir): aquí solo se dibuja. Medidas: app/estilos/vidrio/recibir-prenda.css.

const soles = (n: number) => `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Mientras se escribe «26.00», el «2» y el «26» no son un costo raro: se espera a que termine. */
const ESPERA_DUDA = 600;

export function PieDeLlevar({
  salida,
  precios,
  productoId,
  nombre,
  sede,
  sedeId,
  soloSede,
  unidades,
  danadas,
  danadasPorDecir,
  responsable,
  esperandoGuardar,
  noSeGuardo,
  aviso,
  etiquetas,
  onEtiquetas,
  onIrATallas,
  distinto,
}: {
  salida: ReturnType<typeof useLlevarAlStock>;
  precios: ReturnType<typeof usePreciosDeVenta>;
  productoId: string;
  nombre: string;
  sede: string;
  sedeId: string | null;
  /** Una terminal: su precio vale solo en su sede. */
  soloSede: boolean;
  /** Las que salen ahora (con sus dañadas adentro) y cuántas de ellas llegaron dañadas. */
  unidades: number;
  danadas: number;
  danadasPorDecir: boolean;
  responsable: ControlResponsable;
  esperandoGuardar: boolean;
  noSeGuardo: boolean;
  /** Lo contado que no se guardó. Va aquí, y no sobre las tallas: ahí las bajaba y el toque siguiente caía en otro color. */
  aviso?: ReactNode;
  /** «Etiquetas»: se imprimen al llevar. Se queda como la persona lo dejó. */
  etiquetas: boolean;
  onEtiquetas: (si: boolean) => void;
  onIrATallas: () => void;
  /** «Distinto por color o talla». `null`: llegó en un solo color y una sola talla, no hay nada distinto que decir. */
  distinto: {
    valor: Distinto | null;
    filas: Readonly<Record<ModoDistinto, readonly FilaDistinta[]>>;
    abierta: boolean;
    onAbierta: (si: boolean) => void;
    onPoner: (d: Distinto | null) => void;
  } | null;
}) {
  const { guia, costo, precio, dueno, guardando, error } = salida;
  const caja = useRef<HTMLDivElement>(null);
  const idCosto = idCampoCosto(productoId);
  const idPrecio = idCampoPrecio(productoId);

  // El precio de hoy se lee una vez por prenda; `precios` es de la pantalla y sigue ahí al pasar a otra prenda y volver.
  useEffect(() => {
    let vivo = true;
    void leerPreciosDePrenda(productoId, sedeId).then((p) => vivo && precios.ponerActual(productoId, p.general, p.enSede, precio.yaEscrito, p.porVariante));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productoId, sedeId]);

  const [asentado, setAsentado] = useState(costo.texto);
  useEffect(() => {
    const t = window.setTimeout(() => setAsentado(costo.texto), ESPERA_DUDA);
    return () => window.clearTimeout(t);
  }, [costo.texto]);
  const duda = costo.duda && costo.valor !== null && (asentado === costo.texto || distinto?.valor) ? { ...avisoDeCostoDudoso(costo.duda.motivo, costo.duda.ref), monto: costo.valor } : null;

  // «Llevar» mientras lo último contado todavía viaja: queda pedido y sale apenas la base responde, con lo que se ve.
  const [pedido, setPedido] = useState(false);
  const llevar = useRef(salida.llevar);
  useEffect(() => {
    llevar.current = salida.llevar;
  });
  if (pedido && noSeGuardo) setPedido(false);
  useEffect(() => {
    if (!pedido || esperandoGuardar) return;
    const t = window.setTimeout(() => {
      setPedido(false);
      void llevar.current(false);
    }, 0);
    return () => window.clearTimeout(t);
  }, [pedido, esperandoGuardar]);

  const falta = faltaDeLaPrenda({ sale: unidades, danadasPorDecir, costo: costo.falta, enDuda: costo.duda !== null, precio: precio.falta });
  const enfocar = (cual: string) => caja.current?.querySelector<HTMLElement>(`[data-campo="${CSS.escape(cual)}"] :is(input, button.rm-elige)`)?.focus();
  // Toda la caja lleva a escribir: con «Queda igual» adentro, en el celular el campo solo deja 13 px donde tocar.
  const tocaLaCaja = (e: MouseEvent<HTMLElement>, cual: string) => {
    if (!(e.target as Element).closest("button, input")) enfocar(cual);
  };

  /** Con el costo y el precio puestos, lo que sigue es el botón: el cursor va ahí y el próximo Enter lleva. */
  const alBoton = () => caja.current?.querySelector<HTMLButtonElement>(".rm-llevar")?.focus();

  const deAntes = costo.deAntes;
  const montoAntes = deAntes ? montoDeAntes(deAntes) : null;
  const fraseAntes = deAntes ? fraseDelCostoDeAntes(deAntes, hoyLima(), soles) : null;
  const errorCosto = guia.errorDe(idCosto) ? null : costo.lectura.problema;

  const editado = precio.editado;
  const leido = leerPrecioNuevo(editado?.valor ?? "");
  const hoy = editado ? hoyDelPrecio({ actual: editado.actual, actualSede: editado.actualSede, alcance: precio.alcance }) : null;
  const fraseHoy = editado ? fraseDelPrecioDeHoy(editado, sede, soles) : null;
  const cambio = cambioDePrecioDeVenta(nombre, hoy, editado?.valor ?? "", precio.alcance);
  // Dónde vale se pregunta cuando de verdad cambia algo: un precio distinto del de hoy, o el primero que se le pone.
  const nuevoPrecio = !editado?.igual && leido.valor !== null && (cambio !== null || (editado?.actual !== undefined && hoy === null));
  const errorPrecio = editado?.igual || guia.errorDe(idPrecio) ? null : leido.problema;

  // El precio pide que se mire (margen bajo, o el costo cambió): la misma cuenta y la misma propuesta de siempre (ADR-0641), sin duda por confirmar.
  const rasgos = useRasgosDePrendas([productoId]).get(productoId);
  const margenObjetivo = useMargenObjetivo(rasgos);
  const { precio: precioQueQueda, esElMasBajo } = precioParaElMargen(leido.valor, hoy, !!editado?.igual);
  const costoAntes = costo.inicial ? Number(costo.inicial) : montoAntes;
  // Con costos distintos se dice de cuál, en una línea: se corrige en su hoja.
  const puesto = distinto?.valor ?? null;
  const suyas = puesto && distinto ? distinto.filas[puesto.modo] : [];
  const ganaPoco =
    puesto && !costo.falta && !precio.falta
      ? (suyas.find((f) => {
          const v = valorDeFila(puesto, f.clave);
          return pideRevisarAlRecibir({ precio: leerPrecioNuevo(v.precio).valor, costo: leerCostoCierre(v.costo).valor, costoAntes: null, margenObjetivo }) !== null;
        }) ?? null)
      : null;
  const revisar = !puesto && !costo.duda && costo.valor !== null && asentado === costo.texto ? pideRevisarAlRecibir({ precio: precioQueQueda, costo: costo.valor, costoAntes, margenObjetivo }) : null;

  /** Con valores distintos la caja no se escribe: dice de cuánto a cuánto y abre la hoja. */
  const conRango = (que: keyof ValorDeFila) => {
    const r = puesto ? rangoDeLoEscrito(que, suyas, puesto) : null;
    const texto = !r ? "" : r.desde === r.hasta ? soles(r.desde) : `${soles(r.desde)} a ${soles(r.hasta).slice(3)}`;
    return (
      <>
        <button type="button" className="rm-caja rm-elige" aria-haspopup="dialog" aria-label={`${que === "costo" ? "Costo" : "Precio de venta"} de ${nombre}: ${texto || "por escribir"}. Cambiar`} onClick={() => distinto?.onAbierta(true)}>
          <b>{texto}</b>
          <Pencil aria-hidden className="h-4 w-4 shrink-0" /* unificar-fijo: va dentro de la caja del costo, que es el botón; no es un «Editar» suelto */ />
        </button>
        <span className="rm-ult">Distinto por {puesto?.modo}</span>
      </>
    );
  };

  return (
    <div ref={caja} className="rm-pie" data-guia="recepcion.llevar-al-stock">
      {aviso && <div className="rm-entero">{aviso}</div>}
      {duda && (
        <div role="status" className="rm-entero rm-raro anim-revelar" data-guia="recibir.costo-dudoso">
          <TriangleAlert aria-hidden className="h-5 w-5 shrink-0" />
          <span>
            <b>
              {duda.titulo}
              {costo.dudaEn && `: ${costo.dudaEn}`}
            </b>
            <small>{duda.linea}</small>
          </span>
          {duda.usar !== null && (
            <Boton type="button" peso="fantasma" aria-label={`Usar ${soles(duda.usar)} como costo de ${nombre}`} onClick={() => costo.usar(costoComoTexto(duda.usar))}>
              Usar {soles(duda.usar)}
            </Boton>
          )}
          <Boton type="button" peso="fantasma" aria-label={`Sí, pagué ${soles(duda.monto)} por cada ${nombre}${costo.dudaEn ? `, ${costo.dudaEn}` : ""}`} onClick={() => costo.confirmar(duda.monto)}>
            Sí, pagué {soles(duda.monto)}
          </Boton>
        </div>
      )}
      {(error ?? editado?.rechazo) && (
        <p role="alert" className="rm-entero text-detalle leading-snug text-rojo-profundo">
          <span className="pie-error trazo-dibuja anim-revelar">
            <CircleAlert aria-hidden />
            <span>{error ?? editado?.rechazo}</span>
          </span>
        </p>
      )}
      {revisar && precioQueQueda !== null && costo.valor !== null && (
        <div className="rm-entero rm-revisar" data-revisar-precio={productoId}>
          {/* Con el margen bajo o en pérdida lo dice la línea de siempre («Pierdes S/ 12.00», «Sube a S/ 61.90»): la mesa nueva solo decía
              «Revisa el precio.» y dejaba llevar una prenda bajo su costo sin decir que se pierde (auditoría 2026-12-30). */}
          {/* Tallas a precios distintos que «quedan igual»: se mide el más bajo, y se dice cuál es. */}
          {esElMasBajo && <p>Al precio más bajo, {soles(precioQueQueda)}:</p>}
          {revisar.motivo === "margen_bajo" ? <LineaMargen costo={costo.valor} precio={precioQueQueda} rasgos={rasgos} soloSoles /> : <p>{textoRevisarAlRecibir(revisar)}</p>}
          <PropuestaDePrecio
            origen="recepcion"
            productoId={productoId}
            categoriaId=""
            tejidoId=""
            referencia={nombre}
            descripcion=""
            costoBase={String(costo.valor)}
            precioBase={editado?.valor ?? ""}
            onUsar={(v) => precios.cambiarVenta(productoId, { valor: v })}
          />
        </div>
      )}
      {ganaPoco && (
        <div className="rm-entero rm-revisar">
          <p>Revisa el precio de {ganaPoco.nombre}.</p>
        </div>
      )}
      {!responsable.listo && unidades > 0 && (
        <CampoGuiado id="salida-responsable" guia={guia} className="rm-entero">
          <ComboResponsable control={responsable} compacto deshabilitado={guardando} />
        </CampoGuiado>
      )}
      {dueno.pregunta && dueno.empresas && unidades > 0 && (
        <CampoGuiado id="salida-dueno" guia={guia} className="rm-entero">
          <DuenoDeLoQueEntra empresas={dueno.empresas} duenoId={dueno.id} onElegir={dueno.elegir} deshabilitado={guardando} />
        </CampoGuiado>
      )}

      <div className="rm-dinero">
        <CampoGuiado id={idCosto} guia={guia} className="rm-campo rm-costo">
          <div className="rm-campo-titulo">
            <span>
              <label htmlFor={`rm-${idCosto}`}>Costo</label>
              <AyudaDelCosto />
            </span>
            {guia.ahora === idCosto && <EtiquetaAhora />}
          </div>
          {puesto ? (
            conRango("costo")
          ) : (
            <>
              <div className="rm-caja" data-mal={costo.lectura.problema ? "" : undefined} onClick={(e) => tocaLaCaja(e, idCosto)}>
                <span aria-hidden>S/</span>
                <input // unificar-fijo: la caja del dinero en la mesa (maqueta aprobada, ADR-0781) lleva «S/» y «Costó igual» adentro; `CampoTexto` no tiene dónde
                  id={`rm-${idCosto}`}
                  aria-label={`Costo de ${nombre}`}
                  inputMode="decimal"
                  autoComplete="off"
                  enterKeyHint="next"
                  value={costo.texto}
                  onChange={(e) => costo.poner(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    enfocar(idPrecio);
                  }}
                />
                {costo.texto === "" && montoAntes !== null && (
                  <button
                    type="button"
                    className="rm-igual"
                    aria-label={`Costó igual, ${soles(montoAntes)}`}
                    onClick={() => {
                      costo.poner(costoComoTexto(montoAntes));
                      if (precio.falta) enfocar(idPrecio);
                      else alBoton();
                    }}
                  >
                    Costó igual
                  </button>
                )}
              </div>
              <span className="rm-ult">
                {errorCosto ? (
                  <span className="text-rojo-profundo">{errorCosto}</span>
                ) : fraseAntes ? (
                  <>
                    {deAntes?.de === "compra" ? "La última vez" : "En su ficha"} {fraseAntes.monto}
                    <span className="rm-ancho">{fraseAntes.despues.replace(/\.$/, "")}</span>
                  </>
                ) : costo.inicial !== "" && costo.texto.trim() !== costo.inicial ? (
                  `Antes S/\u00a0${costo.inicial}`
                ) : costo.sinReferencia ? (
                  "No pude comparar con lo de antes"
                ) : (
                  "\u00a0"
                )}
              </span>
            </>
          )}
        </CampoGuiado>

        <CampoGuiado id={idPrecio} guia={guia} className="rm-campo">
          <label htmlFor={`rm-${idPrecio}`} className="rm-campo-titulo">
            <span data-sigue={guia.ahora === idPrecio || undefined}>
              Precio<span className="rm-de-venta"> de venta</span>
            </span>
            {guia.ahora === idPrecio && <EtiquetaAhora />}
          </label>
          {puesto ? (
            conRango("precio")
          ) : (
            <>
              <div className="rm-caja" data-mal={leido.problema && !editado?.igual ? "" : undefined} onClick={(e) => tocaLaCaja(e, idPrecio)}>
                <span aria-hidden>S/</span>
                <input // unificar-fijo: la caja del dinero en la mesa (maqueta aprobada, ADR-0781) lleva «S/» y «Queda igual» adentro; `CampoTexto` no tiene dónde
                  id={`rm-${idPrecio}`}
                  aria-label={`Precio de venta de ${nombre}`}
                  inputMode="decimal"
                  autoComplete="off"
                  enterKeyHint="done"
                  placeholder={editado?.igual ? "Queda igual" : undefined}
                  value={editado?.valor ?? ""}
                  onChange={(e) => precios.cambiarVenta(productoId, { valor: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    alBoton();
                  }}
                />
                {(editado?.valor ?? "") === "" && !editado?.igual && hoy !== null && (
                  <button
                    type="button"
                    className="rm-igual"
                    aria-label={`Queda igual, ${fraseHoy?.monto ?? ""}`}
                    onClick={() => {
                      precios.dejarIgual(productoId);
                      if (costo.falta) enfocar(idCosto);
                      else alBoton();
                    }}
                  >
                    Queda igual
                  </button>
                )}
              </div>
              <span className="rm-ult">
                {errorPrecio ? (
                  <span className="text-rojo-profundo">{errorPrecio}</span>
                ) : nuevoPrecio ? (
                  <>
                    {cambio?.antes != null && <span className="rm-ancho">Antes {soles(cambio.antes)}. </span>}
                    Vale en{" "}
                    {soloSede ? (
                      sede
                    ) : (
                      <MenuAcciones
                        etiqueta={`Dónde vale el precio de ${nombre}`}
                        cara={{
                          clase: "btn-cayla btn-enlace",
                          contenido: precio.alcance === "sede" ? `solo ${sede}` : "todas las sedes",
                        }}
                        items={[
                          { clave: "sede", etiqueta: `Solo ${sede}`, onSelect: () => precios.cambiarVenta(productoId, { alcance: "sede" }) },
                          { clave: "todas", etiqueta: "Todas las sedes", onSelect: () => precios.cambiarVenta(productoId, { alcance: "todas" }) },
                        ]}
                      />
                    )}
                  </>
                ) : fraseHoy ? (
                  `${fraseHoy.antes} ${fraseHoy.monto}`
                ) : editado?.actual === null ? (
                  "Todavía no tiene precio"
                ) : (
                  "\u00a0"
                )}
              </span>
            </>
          )}
        </CampoGuiado>
        {distinto && !puesto && (
          <Boton type="button" peso="discreto" className="rm-distinto" data-guia="recepcion.distinto" onClick={() => distinto.onAbierta(true)}>
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal aria-hidden className="h-4 w-4 shrink-0" />
              <span>
                Distinto por
                <br />
                color o talla
              </span>
            </span>
          </Boton>
        )}
      </div>

      <div className="rm-pie-d">
        <Interruptor
          activo={etiquetas}
          onActivo={onEtiquetas}
          etiqueta={
            <span className="rm-etiquetas" title="Imprimir sus etiquetas al llevar">
              <Printer aria-hidden className="h-5 w-5" /> {/* unificar-fijo: es la cara del interruptor «Etiquetas» en el celular, no el botón de imprimir */}
              <span className="rm-etiquetas-texto">Etiquetas</span>
            </span>
          }
        />
        <Boton
          type="button"
          peso="primario"
          className={`rm-llevar ${falta === null ? guia.claseConfirmar : ""}`}
          data-falta={falta ?? undefined}
          cargando={guardando || pedido}
          textoCargando="Llevando…"
          disabled={noSeGuardo}
          title={noSeGuardo ? "Lo último que contaste no se guardó: toca «Reintentar» y vuelve a intentarlo" : undefined}
          // No se apaga por lo que falta: al tocarlo, el cursor va a eso (ADR-0611).
          confirma={{
            puedeConfirmar: unidades > 0 && guia.puedeConfirmar,
            revisar: () => {
              if (unidades > 0) return guia.revisar();
              onIrATallas();
              return false;
            },
          }}
          onClick={() => (esperandoGuardar ? setPedido(true) : void salida.llevar(false))}
        >
          {textoDeLlevar(falta, unidades, danadas)}
        </Boton>
      </div>

      {distinto?.abierta && (
        <DistintoPor
          nombre={nombre}
          filas={distinto.filas}
          inicial={abrirDistinto(puesto, { costo: costo.texto, precio: editado?.valor ?? "" }, distinto.filas)}
          puesto={puesto !== null}
          ultimoCosto={deAntes && fraseAntes && montoAntes !== null ? { frase: `${deAntes.de === "compra" ? "La última vez" : "En su ficha"} ${fraseAntes.monto}`, monto: montoAntes } : null}
          hoy={editado}
          alcance={precio.alcance}
          sede={sede}
          soloSede={soloSede}
          onGuardar={(d, alcance) => {
            distinto.onPoner(d);
            precios.cambiarVenta(productoId, { alcance });
            distinto.onAbierta(false);
          }}
          onQuitar={() => {
            // Vuelve a uno solo, y ese se escribe: el de antes ya no era el de todas.
            distinto.onPoner(null);
            costo.poner("");
            precios.cambiarVenta(productoId, { valor: "" });
            distinto.onAbierta(false);
          }}
          onCerrar={() => distinto.onAbierta(false)}
        />
      )}

      {salida.atipicos && (
        <Modal titulo="Hay un costo fuera de lo normal" onClose={salida.volverDeAtipicos} bloqueado={guardando} tamano="mediana">
          <AvisoCostoAtipico
            costos={atipicosPorLinea(salida.atipicos)}
            pie="El costo no se parece al que tiene la prenda hoy. Si está bien, confírmalo: el costo de la prenda se promedia con él."
            textoCorregir="Volver"
            textoConfirmar="Está bien, llevar al stock"
            textoCargando="Guardando…"
            cargando={guardando}
            listo={responsable.listo}
            motivoNoListo={responsable.motivo}
            onCorregir={salida.volverDeAtipicos}
            onConfirmar={() => void salida.llevar(true)}
          />
        </Modal>
      )}
    </div>
  );
}
