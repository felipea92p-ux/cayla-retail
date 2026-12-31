"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownToLine, FileText, History, RotateCcw, Tag } from "lucide-react";
import { Ayuda } from "@/components/Ayuda";
import { usePrendasCreadas } from "@/components/recepcion-envio/usePrendasCreadas";
import { avisar } from "@/components/ui/Avisos";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { Boton, BotonEnlace } from "@/components/ui/campos";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { esperaOcupada, suscribirEspera } from "@/lib/espera-estado";
import { hoyLima } from "@/lib/fechas-lima";
import { diaLargo } from "@/lib/ingresos-reglas";
import { deLasLineas, type ObservacionDeEnvio } from "@/lib/observaciones-envio-reglas";
import {
  categoriasDelCerrado,
  conSigno,
  conSuAyuda,
  historialDelEnvio,
  lineasDeLoQueEntro,
  loQueNoCuadro,
  porHacer,
  prendasParaEtiquetar,
  textoDelCerrado,
  urlDeLasEtiquetas,
  type FilaDelCerrado,
} from "@/lib/recepcion-cerrado-reglas";
import { cifrasDeLaCaja } from "@/lib/recepcion-cierre-reglas";
import { leerObservacionesDelEnvio, leerSalidasDelEnvio } from "@/lib/recepcion-conteo-acciones";
import { paraDespues, proveedoresDeLasLineas, textoNoSeReabre, type ConteosDelEnvio, type LineaParaContar, type ParaDespues } from "@/lib/recepcion-conteo-reglas";
import { buenasDeRecibidos, despuesDeRecibirEnvio, TEXTO_LO_RECIBIO_QUIEN_COMPRO, type CatalogoParaRecibir, type DetalleEnvio, type PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import { productosDelEnvio } from "@/lib/recepcion-igual-que-anterior";
import { claveEnElStock } from "@/lib/recepcion-lista-reglas";
import { tituloDicho } from "@/lib/recepcion-mesa-reglas";
import { yaEnStockDelEnvio } from "@/lib/recepcion-modelos-reglas";
import { ultimaSalidaDe, urlBajarDeLaTanda, urlEtiquetasDeLaTanda, type SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { HacerAhora } from "./HacerAhora";
import { LoQueAnotoCompras } from "./LoQueAnotoCompras";
import { CabeceraDeLaMesa, type CaraDeLaMesa } from "./mesa/CabeceraDeLaMesa";
import { ElegirEtiquetas, type PrendaParaEtiquetar } from "./mesa/ElegirEtiquetas";
import { EnElStock } from "./mesa/EnElStock";
import { HistorialDelEnvio } from "./mesa/HistorialDelEnvio";
import { ListaDelCerrado, type EnElStockDelCerrado } from "./mesa/ListaDelCerrado";
import { Filas } from "./mesa/PartesDeLaLista";
import { QuienRecibe } from "./mesa/QuienRecibe";
import { Tela } from "./mesa/Tela";
import { Terminado } from "./mesa/TodoEnElStock";
import { useAltoDeLaMesa } from "./mesa/useAltoDeLaMesa";
import { ObservacionesAnotadas } from "./ObservacionesDeLinea";
import { PapelesDeLaCompra } from "./PapelesDeLaCompra";
import { ReabrirEnvio } from "./ReabrirEnvio";
import { usePedirFotos, type FotosPorPrenda } from "./usePedirFotos";

// El envío cerrado, en la misma mesa donde se contó (ADR-0781, `vCerrado` de la maqueta): a la izquierda, lo que quedó por terminar, lo que entró y lo que no
// llegó; a la derecha, el sello, lo que sigue (imprimir y bajar al piso) y lo que no cuadró. Lo que quedó pendiente lo termina cualquiera que tenga Recibir
// (ADR-0393, decisión 3). Aquí no se anota nada nuevo: la base lo rechaza en un envío cerrado, y para eso se reabre.

type Hoja = { que: "reabrir" | "historial" | "papeles" } | { que: "etiquetas"; de: string; prendas: readonly PrendaParaEtiquetar[] } | { que: "compras"; fila: FilaDelCerrado; lineas: readonly LineaParaContar[] };

export function EnvioCerrado({
  cabecera,
  papeles,
  alSubirFoto,
  detalle,
  lineas,
  conteos,
  catalogo,
  lotes,
  veExistencias,
  responsable,
  prendas,
  soloSede = false,
  sinAviso = false,
  onPrendaVista,
  onCambio,
  onReabierto,
  recienCerrado = false,
}: {
  cabecera: { fecha: string | null; datos: readonly string[]; acciones: ItemMenu[] };
  papeles: ComponentProps<typeof PapelesDeLaCompra>["papeles"];
  alSubirFoto?: ComponentProps<typeof PapelesDeLaCompra>["alSubirFoto"];
  detalle: DetalleEnvio;
  lineas: readonly LineaParaContar[];
  conteos: ConteosDelEnvio | null;
  catalogo: CatalogoParaRecibir | null;
  lotes: string[];
  veExistencias: boolean;
  responsable: ControlResponsable;
  prendas: ReadonlyMap<string, PrendaRecepcion>;
  /** Una terminal (ADR-0531): el precio de venta vale solo en su sede; no se ofrece «Todas las sedes». */
  soloSede?: boolean;
  /** Llegó sin aviso: lo de fuera de la guía no trae costo de ninguna orden (`HacerAhora`). */
  sinAviso?: boolean;
  /** Recuerda una prenda ya leída (con sus tallas y colores), para no volver a buscarla. */
  onPrendaVista: (p: PrendaRecepcion) => void;
  onCambio: () => void;
  onReabierto: () => void;
  /** Se acaba de cerrar en esta pantalla: quien usa lector o teclado sigue desde «Envío cerrado». */
  recienCerrado?: boolean;
}) {
  const router = useRouter();
  const mesa = useAltoDeLaMesa();
  const [cara, setCara] = useState<CaraDeLaMesa>("contar");
  const [viendo, setViendo] = useState<string | null>(null);
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const [fotos, setFotos] = useState<FotosPorPrenda>(new Map());
  const [salidas, setSalidas] = useState<readonly SalidaDelEnvio[]>([]);
  const [observaciones, setObservaciones] = useState<readonly ObservacionDeEnvio[]>([]);
  useEffect(() => {
    let vivo = true;
    void leerSalidasDelEnvio(detalle.id).then((s) => vivo && setSalidas(s));
    void leerObservacionesDelEnvio(detalle.id).then((o) => vivo && setObservaciones(o.observaciones));
    return () => {
      vivo = false;
    };
  }, [detalle.id]);
  const titulo = useRef<HTMLHeadingElement>(null);
  // Mientras el loader está a la vista nada toma el foco: se espera a que se vaya.
  useEffect(() => {
    if (!recienCerrado) return;
    const enfocar = () => {
      if (esperaOcupada()) return false;
      if (document.activeElement === document.body) titulo.current?.focus({ preventScroll: true });
      return true;
    };
    if (enfocar()) return;
    const dejar = suscribirEspera(() => {
      if (enfocar()) dejar();
    });
    return dejar;
  }, [recienCerrado]);

  const [haciendo, setHaciendo] = useState<ParaDespues | null>(null);
  // «Igual que la anterior» también en «Crear ahora» (innovar `recibir-crear-prenda#1`): las prendas del envío creadas al recibirlo.
  const creadas = usePrendasCreadas(productosDelEnvio(lineas), detalle.abiertoEn);
  // Al pasar un modelo a su categoría cambia de línea: se relee el envío y, cuando la lista ya lo trae en la línea nueva, se sigue con él. `crear`: la persona pidió crearla.
  // En una línea del aviso el modelo no cambia de línea: cambia la línea misma, así que también se sigue cuando su categoría o su marca ya no son las de antes (`huellaAntes`).
  const [seguir, setSeguir] = useState<{ pendienteId: string; lineaAntes: string; huellaAntes: string; crear: boolean } | null>(null);
  const [creando, setCreando] = useState(false);
  const huellaDe = (clave: string) => {
    const l = lineas.find((x) => x.clave === clave);
    return `${l?.categoria?.id ?? ""}|${l?.marca?.id ?? ""}`;
  };
  const movido = seguir
    ? paraDespues(lineas).find((p) => p.tipo !== "separar" && p.pendiente.id === seguir.pendienteId && (p.linea !== seguir.lineaAntes || huellaDe(p.linea) !== seguir.huellaAntes))
    : undefined;
  if (seguir && movido) {
    setSeguir(null);
    setCreando(seguir.crear);
    setHaciendo(movido);
  }

  // Lo que entró, lo que falta terminar y lo que no cuadró.
  const categorias = categoriasDelCerrado(lineas);
  const categoriaDe = (nombre: string | null) => categorias.find((c) => c.categoria.nombre === nombre)?.categoria ?? catalogo?.categorias.find((c) => c.nombre === nombre) ?? null;
  const buenas = buenasDeRecibidos(detalle.recibidos);
  const yaEntro: EnElStockDelCerrado[] = yaEnStockDelEnvio(detalle.recibidos).map((y) => {
    const salida = ultimaSalidaDe(salidas, y.prenda);
    const suyas = new Set(y.lineas.map((l) => l.varianteId));
    const alPiso = buenas.filter((b) => suyas.has(b.varianteId) && b.cantidad > 0);
    return {
      ...y,
      salida,
      entro: salida?.creadoEn || null,
      etiquetas: y.lineas.length > 0 ? urlEtiquetasDeLaTanda(y.lineas, detalle.id) : null,
      bajar: veExistencias && alPiso.length > 0 ? urlBajarDeLaTanda(alPiso, detalle.id) : null,
      deLineas: lineasDeLoQueEntro(detalle.recibidos, lineas, y),
    };
  });
  const cifras = cifrasDeLaCaja(yaEntro);
  const porTerminar = porHacer(lineas);
  const faltan = porTerminar.reduce((a, p) => a + p.cantidad, 0);
  const noCuadro = loQueNoCuadro(detalle.diferencias, lineas, (nombre) => yaEntro.find((y) => y.prenda === nombre)?.productoId ?? null);
  const conAyuda = conSuAyuda(noCuadro);
  const danadas = yaEntro.filter((y) => y.danadas > 0);
  const mirada = viendo ? (yaEntro.find((y) => claveEnElStock(y) === viendo) ?? null) : null;
  const conFoto = [...new Set([...yaEntro, ...porTerminar, ...noCuadro].flatMap((f) => (f.productoId ? [f.productoId] : [])))].sort().join(",");
  usePedirFotos(conFoto, setFotos);
  const fotoDe = (id: string | null) => (id ? (fotos.get(id) ?? null) : null);

  // Lo que sigue: las etiquetas y el piso.
  const paraEtiquetar: PrendaParaEtiquetar[] = prendasParaEtiquetar(detalle.recibidos, yaEntro, categoriaDe);
  const imprimir = urlDeLasEtiquetas(detalle.id, paraEtiquetar);
  const bajar = despuesDeRecibirEnvio({ lotes, envioId: detalle.id, buenas, unidades: cifras.prendas, unidadesBuenas: buenas.reduce((a, b) => a + b.cantidad, 0), veExistencias }).find((a) => a.clave === "bajar");
  const cual = tituloDicho(cabecera.fecha, hoyLima(), (f) => diaLargo(f, hoyLima()));
  const elegirEtiquetas = () => setHoja({ que: "etiquetas", de: cual, prendas: paraEtiquetar });
  const elegirLasDe = (y: EnElStockDelCerrado) => setHoja({ que: "etiquetas", de: y.prenda, prendas: paraEtiquetar.filter((p) => p.nombre === y.prenda) });
  const noSeReabre = conteos?.reabrir?.sePuede === false ? textoNoSeReabre(conteos.reabrir.porQueNo) : null;
  const reabrir = () => (noSeReabre ? avisar.aviso("Este envío ya no se reabre", { detalle: noSeReabre }) : setHoja({ que: "reabrir" }));

  const irA = (c: CaraDeLaMesa) => {
    setCara(c);
    if (mesa.current && mesa.current.getBoundingClientRect().top < 0) mesa.current.scrollIntoView({ block: "start" });
  };
  const ver = (clave: string) => {
    setViendo((v) => (v === clave ? null : clave));
    irA("contar");
  };
  const icono = (Icono: typeof Tag) => <Icono aria-hidden className="h-4 w-4" />;
  const acciones: ItemMenu[] = [
    ...(papeles.length > 0 ? [{ clave: "papeles", etiqueta: "Papeles de la compra", guia: "recepcion.papeles", icono: icono(FileText), onSelect: () => setHoja({ que: "papeles" }) }] : []),
    ...(imprimir ? [{ clave: "etiquetas", etiqueta: "Elegir etiquetas", icono: icono(Tag), onSelect: elegirEtiquetas }] : []),
    ...(bajar ? [{ clave: "bajar", etiqueta: "Bajar al piso", icono: icono(ArrowDownToLine), onSelect: () => router.push(bajar.href) }] : []),
    { clave: "historial", etiqueta: "Historial", icono: icono(History), onSelect: () => setHoja({ que: "historial" }) },
    ...cabecera.acciones,
    { clave: "reabrir", etiqueta: "Reabrir", icono: icono(RotateCcw), onSelect: reabrir, motivo: noSeReabre ?? undefined },
  ];

  return (
    <div className="rc-conteo">
      <CabeceraDeLaMesa
        fecha={cabecera.fecha}
        datos={cabecera.datos}
        enStock={cifras.prendas - cifras.danadas}
        total={cifras.prendas - cifras.danadas + faltan}
        falta={faltan}
        onFalta={porTerminar[0] ? () => setHaciendo(porTerminar[0].pendiente) : undefined}
        cara={cara}
        onCara={(c) => {
          if (c === "contar") setViendo(null);
          irA(c);
        }}
        primera="Resumen"
        quien={<QuienRecibe control={responsable} />}
        acciones={<MenuAcciones etiqueta="Más acciones de este envío" guia="recepcion.cancelar" redondo items={acciones} />}
      />
      {detalle.recibioQuienCompro && (
        <p className="nota-cayla text-sm">
          <b className="text-tinta">{TEXTO_LO_RECIBIO_QUIEN_COMPRO}</b>
          <Ayuda titulo="Lo recibió quien lo compró">La misma persona hizo la compra y cerró el envío, así que nadie más contó esta mercadería. Solo un Admin puede hacerlo.</Ayuda>
        </p>
      )}

      <div ref={mesa} className="rc-mesa rm-mesa" data-cara={cara}>
        <ListaDelCerrado
          porTerminar={porTerminar}
          enStock={yaEntro}
          noLlegaron={noCuadro.filter((f) => f.nadaLlego)}
          categorias={categorias}
          fotos={fotos}
          viendo={mirada ? viendo : null}
          veExistencias={veExistencias}
          onHacer={(p) => setHaciendo(p.pendiente)}
          onVer={ver}
          onEtiquetas={elegirLasDe}
          onCompras={(fila, suyas) => setHoja({ que: "compras", fila, lineas: suyas })}
        />

        <section className="rc-panel rc-placa" data-guia="recepcion.cerrado" aria-label={mirada ? "Lo que entró de esta prenda" : "Envío cerrado"}>
          {mirada ? (
            <EnElStock
              key={claveEnElStock(mirada)}
              y={mirada}
              foto={fotoDe(mirada.productoId)}
              categoria={categoriaDe(mirada.categoria)}
              coloresCatalogo={catalogo?.colores ?? []}
              notas={<ObservacionesAnotadas observaciones={deLasLineas(observaciones, mirada.deLineas.flatMap((l) => (l.linea ? [l.linea.id] : [])))} />}
              veExistencias={veExistencias}
              onEtiquetas={mirada.etiquetas ? () => elegirLasDe(mirada) : undefined}
              onVolver={() => setViendo(null)}
            />
          ) : (
            <>
              <div className="rm-cuerpo scroll-cayla">
                <Terminado arriba titulo="Envío cerrado" refTitulo={titulo} dice={textoDelCerrado(cifras, faltan)} guia="recepcion.despues">
                  {imprimir ? (
                    <BotonImprimir href={imprimir.href} peso="primario" className="rz-grande">
                      {`Imprimir ${imprimir.etiquetas.toLocaleString("es-PE")} ${imprimir.etiquetas === 1 ? "etiqueta" : "etiquetas"}`}
                    </BotonImprimir>
                  ) : porTerminar[0] ? (
                    <Boton type="button" peso="primario" className="rz-grande" onClick={() => setHaciendo(porTerminar[0].pendiente)}>
                      Terminar lo que falta
                    </Boton>
                  ) : null}
                  {bajar && (
                    <BotonEnlace href={bajar.href} peso="fantasma" className="rz-grande">
                      <span className="inline-flex items-center gap-2">
                        <ArrowDownToLine aria-hidden className="h-4 w-4 shrink-0" />
                        Bajar al piso
                      </span>
                    </BotonEnlace>
                  )}
                </Terminado>
                {noCuadro.length + danadas.length + porTerminar.length > 0 && (
                  <div className="rz-pendientes">
                    <Filas
                      filas={[
                        ...noCuadro.map((f) => ({ clave: f.clave, foto: fotoDe(f.productoId), categoria: f.categoria, hueca: !f.productoId, nombre: f.nombre, dice: f.causa, ayuda: conAyuda.has(f.clave) ? f.despues : null, cifra: conSigno(f), hacer: null })),
                        ...danadas.map((y) => ({ clave: `danada:${claveEnElStock(y)}`, foto: fotoDe(y.productoId), categoria: categoriaDe(y.categoria), hueca: false, nombre: y.prenda, dice: "Aparte del stock", ayuda: null, cifra: y.danadas === 1 ? "1 dañada" : `${y.danadas.toLocaleString("es-PE")} dañadas`, hacer: null })),
                        ...porTerminar.map((p) => ({ clave: p.clave, foto: fotoDe(p.productoId), categoria: p.categoria, hueca: !p.productoId, nombre: p.nombre, dice: p.falta, ayuda: null, cifra: null, hacer: p.pendiente })),
                      ]}
                      fila={(f) => (
                        <li key={f.clave} className="rz-reng">
                          <Tela foto={f.foto} categoria={f.categoria} ancho={36} hueca={f.hueca} />
                          <span className="rz-que">
                            {f.nombre}
                            <small>
                              <span>
                                {f.dice}
                                {f.ayuda && <Ayuda titulo={f.dice}>{f.ayuda}</Ayuda>}
                              </span>
                            </small>
                          </span>
                          {f.cifra && (
                            <b className="rz-n" data-difiere={f.clave.startsWith("danada:") ? undefined : ""}>
                              {f.cifra}
                            </b>
                          )}
                          {f.hacer && (
                            <Boton type="button" peso="fantasma" data-guia="recepcion.para-despues" aria-label={`Hacer ahora: ${f.nombre}. ${f.dice}`} onClick={() => setHaciendo(f.hacer)}>
                              Hacer ahora
                            </Boton>
                          )}
                        </li>
                      )}
                    />
                  </div>
                )}
              </div>
              <footer className="rl-ver-pie">
                {imprimir && (
                  <Boton type="button" peso="discreto" data-guia="recepcion.abrir-etiquetas" onClick={elegirEtiquetas}>
                    Elegir etiquetas
                  </Boton>
                )}
                <Boton type="button" peso="discreto" className="rl-corregir" data-guia="recepcion.reabrir" onClick={reabrir}>
                  <span className="inline-flex items-center gap-2">
                    <RotateCcw aria-hidden className="h-4 w-4 shrink-0" />
                    Reabrir
                  </span>
                </Boton>
              </footer>
            </>
          )}
        </section>
      </div>

      {haciendo && (
        <HacerAhora
          detalle={detalle}
          item={haciendo}
          linea={lineas.find((l) => l.clave === haciendo.linea) ?? null}
          empezarCreando={creando}
          catalogo={catalogo}
          responsable={responsable}
          prendas={prendas}
          anteriorDe={creadas.anteriorDe}
          onRecordar={creadas.recordar}
          soloSede={soloSede}
          sinAviso={sinAviso}
          nProveedores={proveedoresDeLasLineas(lineas)}
          onPrendaVista={onPrendaVista}
          onCategoriaCambiada={(crear) => {
            if (haciendo.tipo === "separar") return;
            setSeguir({ pendienteId: haciendo.pendiente.id, lineaAntes: haciendo.linea, huellaAntes: huellaDe(haciendo.linea), crear });
            setCreando(false);
            setHaciendo(null);
            onCambio();
          }}
          onListo={() => {
            setCreando(false);
            setHaciendo(null);
            onCambio();
          }}
          // La prenda de un «crear» ya existe aunque no se hayan metido sus tallas: se relee para decirlo.
          onCerrar={(huboCambio) => {
            setCreando(false);
            setHaciendo(null);
            if (huboCambio) onCambio();
          }}
        />
      )}
      {hoja?.que === "etiquetas" && <ElegirEtiquetas envioId={detalle.id} de={hoja.de} prendas={hoja.prendas} fotos={fotos} onCerrar={() => setHoja(null)} />}
      {hoja?.que === "historial" && <HistorialDelEnvio de={cual} hechos={historialDelEnvio({ detalle, salidas, cierres: conteos?.cierres ?? [], observaciones })} onCerrar={() => setHoja(null)} />}
      {hoja?.que === "papeles" && <PapelesDeLaCompra papeles={papeles} alSubirFoto={alSubirFoto} onCerrar={() => setHoja(null)} />}
      {hoja?.que === "compras" && (
        <LoQueAnotoCompras nombre={hoja.fila.nombre} foto={fotoDe(hoja.fila.productoId)} categoria={hoja.fila.categoria} lineas={hoja.lineas.flatMap((l) => (l.linea ? [l.linea] : []))} onCerrar={() => setHoja(null)} />
      )}
      {hoja?.que === "reabrir" && (
        <ReabrirEnvio
          detalle={detalle}
          responsable={responsable}
          onReabierto={() => {
            setHoja(null);
            onReabierto();
          }}
          onCerrar={() => setHoja(null)}
        />
      )}
    </div>
  );
}
