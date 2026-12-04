"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MatrizCantidades } from "@/components/alta-producto/MatrizCantidades";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { avisar } from "@/components/ui/Avisos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { Modal, campoEtiqueta } from "@/components/ui/Modal";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import {
  arregloTotal,
  buenasAlAnotarAparte,
  cobroParaLaBase,
  conCampoDeCobro,
  debidoAntesDelCobro,
  fraseDelErrorDeVuelta,
  leerVueltaConCobro,
  lineaDelDescuento,
  montoDelCobro,
  notaConArreglo,
  OPCIONES_DE_COBRO,
  materialQueSeCobra,
  preguntaDeCobro,
  preguntaDeCobroSegundas,
  prendasCobradas,
  problemasDeVueltaConArreglo,
  RPC_REGISTRAR_VUELTA_CON_COBRO,
  RPC_VALOR_MATERIAL_POR_PRENDA,
  type CantidadesConArreglo,
  type DecisionDeCobro,
} from "@/lib/cobro-de-faltantes-reglas";
import { faseTrasError, vistaDelEnvio, type EnvioEnDuda } from "@/lib/intento-reglas";
import {
  cantidadesAfuera,
  detalleDeVuelta,
  devengadoDeLaRespuesta,
  lineasDeVuelta,
  quedanAfuera,
  quienDeFase,
  textoVolvieron,
  type FasePagina,
  type OrdenPagina,
} from "@/lib/orden-pagina-reglas";
import { camposDeVuelta } from "@/lib/orden-pagina-guia";
import { tablaDeModeloExistente } from "@/lib/orden-tabla-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { fotoFormulario } from "@/lib/salida-sin-guardar";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// «Vuelta» (ADR-0400, decisión 4; vista D): lo que regresa de un servicio de afuera, por talla y color: las que volvieron buenas, las segundas y las que faltaron. Es UNA tabla (la misma de
// «Terminé» y de la Salida) con un segmento para elegir qué se anota, en vez de tres tablas apiladas. Nace PRECARGADA con todo lo que está afuera como si hubiera vuelto bueno
// (`cantidadesAfuera`): si todo volvió bien, un clic; lo que no, se baja de «Volvieron buenas» y se anota en «Segundas» o «No volvieron» (que baja las buenas de esa celda solas:
// `buenasAlAnotarAparte`). Lo que no volvió bueno pide decir qué pasó, como la base (`registrar_vuelta_con_cobro`, `vuelta_sin_motivo`).
//
// Solo las buenas pasan a la fase que sigue y solo ellas se le pagan al servicio (buenas × su tarifa; las segundas y las que faltaron no entran). La base no deja anotar más de lo que
// está afuera por talla y color. Un doble clic no anota dos vueltas: una marca síncrona corta la segunda llamada, y la hoja lleva un token (un reintento tras un corte de red no anota dos).
//
// Lo que faltó y las segundas (ADR-0732, decisión 2; Felipe 2026-12-03): quien anota la vuelta decide ahí, por separado, si a la maquila se le cobra la tela y los avíos de las
// que faltan y de las segundas (una segunda por falla de la tela no es culpa suya); sin la decisión que toca no se guarda (`registrar_vuelta_con_cobro`, hints `decidir_faltantes` y
// `decidir_segundas`). Quien ve los costos ve cuánto se descuenta de lo que se le paga (`fn_valor_material_por_prenda`); la base congela ese valor.
//
// «Vuelven a arreglo»: lo que tiene arreglo no es una segunda. Esas prendas no se anotan (siguen afuera, con la maquila, y se le pagan una vez, cuando vuelvan buenas); la hoja
// las resta de las buenas de su celda y deja la nota «N vuelven para arreglo» en la vuelta.

type Que = "buenas" | "segundas" | "faltantes" | "arreglo";
type Escritas = { buenas: Record<string, string>; segundas: Record<string, string>; faltantes: Record<string, string>; arreglo: Record<string, string> };

export function AnotarVueltaModal({ datos, fase, onClose }: { datos: OrdenPagina; fase: FasePagina; onClose: () => void }) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId: datos.orden.ubicacionId, etiqueta: datos.orden.ubicacionNombre });
  const [escritas, setEscritas] = useState<Escritas>(() => ({ buenas: Object.fromEntries(Object.entries(cantidadesAfuera(fase)).map(([id, n]) => [id, String(n)])), segundas: {}, faltantes: {}, arreglo: {} }));
  const [que, setQue] = useState<Que>("buenas");
  const [motivo, setMotivo] = useState("");
  const [guiaDeRemision, setGuiaDeRemision] = useState("");
  const [nota, setNota] = useState("");
  const [decision, setDecision] = useState<DecisionDeCobro | null>(null);
  const [decisionSegundas, setDecisionSegundas] = useState<DecisionDeCobro | null>(null);
  const [valorPorPrenda, setValorPorPrenda] = useState<number | null>(null);
  const [cargando, setCargando] = useState(false);
  const enVuelo = useRef(false);
  // Con un «no» de la base, lo que se corrija es otro envío: token nuevo. Sin respuesta, el mismo: reintentar no anota dos vueltas.
  const token = useRef<string>(crypto.randomUUID());
  // Sin respuesta, la pantalla se rehace sola con la orden nueva. Mientras lo escrito no cambie, la hoja sigue mirando la de entonces (`vistaDelEnvio`): el
  // reintento sale igual, con el mismo token, y la base contesta «ya estaba», en vez de que la hoja lo frene con «no hay nada afuera» (/chaos 2026-12-03).
  const [enDuda, setEnDuda] = useState<EnvioEnDuda<FasePagina> | null>(null);
  const frenoCantidades = useRef<() => boolean>(null);

  const fotoActual = fotoFormulario({ escritas, motivo, guiaDeRemision, nota, decision, decisionSegundas });
  const faseVista = vistaDelEnvio(fase, enDuda, fotoActual);
  const afuera = useMemo(() => cantidadesAfuera(faseVista), [faseVista]);
  const servicio = quienDeFase(fase);
  const tabla = useMemo(() => tablaDeModeloExistente(datos.lineas.map((l) => ({ varianteId: l.varianteId, talla: l.talla, color: l.colorNombre, colorHex: l.colorHex }))), [datos.lineas]);
  const lineasPorId = useMemo(() => new Map(datos.lineas.map((l) => [l.varianteId, l] as const)), [datos.lineas]);
  const nombreDe = (id: string) => {
    const l = lineasPorId.get(id);
    return [l?.colorNombre ?? "Sin color", l?.talla ?? "Única"].join(" · ");
  };
  const cantidades: CantidadesConArreglo = escritas;
  const lineas = lineasDeVuelta(faseVista, cantidades, motivo);
  const suma = (k: Exclude<Que, "arreglo">) => lineas.reduce((s, l) => s + l[k], 0);
  const buenasTotal = suma("buenas");
  const segundasTotal = suma("segundas");
  const faltantesTotal = suma("faltantes");
  const enArreglo = arregloTotal(faseVista, escritas.arreglo);
  const total = buenasTotal + segundasTotal + faltantesTotal;
  const hayExcepciones = segundasTotal + faltantesTotal > 0;
  const problemas = () => problemasDeVueltaConArreglo(faseVista, cantidades, motivo, nombreDe, servicio);
  const excesos = problemas().filter((p) => p.hint === "vuelta_excede");
  // Las que vuelven a arreglo siguen afuera: `quedanAfuera` ya las cuenta (resta solo lo que se anota).
  const quedan = quedanAfuera(faseVista, cantidades);

  const hayFaltantes = faltantesTotal > 0;
  const haySegundas = segundasTotal > 0;
  const veCostos = datos.permisos.veCostos;
  // Lo que vale la tela y los avíos de una prenda: se pide una vez, cuando hay segundas o faltantes y quien mira ve los costos (los demás deciden sin el monto).
  const pedirValor = (hayFaltantes || haySegundas) && veCostos;
  useEffect(() => {
    if (!pedirValor) return;
    let vigente = true;
    // `x-espera: no` no hace falta: `fn_` es de lectura para el loader (espera-reglas.ts).
    createClient()
      .rpc(RPC_VALOR_MATERIAL_POR_PRENDA as never, { p_produccion_id: datos.orden.id } as never)
      .then(({ data, error }) => {
        if (!vigente) return;
        // Sin el valor la pregunta se hace igual, solo sin el monto: la base calcula y congela el suyo al guardar.
        const n = error || data === null ? null : Number(data);
        setValorPorPrenda(n !== null && Number.isFinite(n) ? n : null);
      });
    return () => {
      vigente = false;
    };
  }, [pedirValor, datos.orden.id]);
  const cobradas = prendasCobradas({ faltantes: faltantesTotal, decision, segundas: segundasTotal, decisionSegundas });
  // Lo que se cobra, según lo que lleva la orden: una orden sin tela no pregunta por su tela (/formidable 2026-12-04).
  const material = materialQueSeCobra(datos.insumos);
  const lineaDescuento = veCostos && cobradas > 0 ? lineaDelDescuento(montoDelCobro(valorPorPrenda, cobradas), debidoAntesDelCobro(faseVista, buenasTotal), material) : null;

  const guia = useGuiaCampos(
    conCampoDeCobro(camposDeVuelta({ excesos: excesos.map((p) => p.texto), total, hayExcepciones, conMotivo: motivo.trim() !== "", responsableListo: responsable.listo }), {
      faltantes: faltantesTotal,
      decision,
      segundas: segundasTotal,
      decisionSegundas,
      servicio,
    })
  );

  // «¿Salir sin guardar?» (ADR-0136): la hoja nace precargada, así que solo cuenta lo que la persona cambió.
  const [fotoAlAbrir] = useState(fotoActual);
  const avisoSalida = useSalidaSinGuardar(fotoActual !== fotoAlAbrir, "Cambiaste lo que ibas a anotar y todavía no se guardó. Si cierras ahora, se pierde lo que cambiaste.");
  function cerrarTrasGuardar() {
    const guardiaFuera = avisoSalida.retirarYa();
    onClose();
    void guardiaFuera.then(() => router.refresh());
  }

  // Funcional a propósito: «Llenar todas con» llama a esto una vez por celda en el mismo ciclo, y cada llamada tiene que partir de lo que dejó la anterior.
  function alCantidad(clave: string, valor: string) {
    setEscritas((prev) => {
      if (que === "buenas") return { ...prev, buenas: { ...prev.buenas, [clave]: valor } };
      const celda = { afuera: afuera[clave] ?? 0, buenas: prev.buenas[clave] ?? "", segundas: prev.segundas[clave] ?? "", faltantes: prev.faltantes[clave] ?? "", arreglo: prev.arreglo[clave] ?? "" };
      const buenas = buenasAlAnotarAparte(celda, { [que]: valor });
      return { ...prev, buenas: { ...prev.buenas, [clave]: buenas }, [que]: { ...prev[que], [clave]: valor } };
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    // Lo escrito en la tabla no valió: antes de seguir con lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (frenoCantidades.current?.()) return;
    const faltas = problemas();
    if (faltas.length > 0) {
      avisar.error(faltas[0].texto);
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    // Hay segundas o faltó algo y no se decidió su cobro (un Enter en una caja de texto también envía): la guía lleva a la pregunta; la base tampoco lo guardaría
    // (`decidir_segundas`, `decidir_faltantes`).
    if ((hayFaltantes && decision === null) || (haySegundas && decisionSegundas === null)) {
      guia.revisar();
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    let resultado;
    try {
      resultado = await firmar(
        createClient().rpc(
          RPC_REGISTRAR_VUELTA_CON_COBRO as never,
          {
            p_fase_id: fase.id,
            p_lineas: lineas,
            p_guia: guiaDeRemision.trim() === "" ? null : guiaDeRemision.trim(),
            // Las que vuelven a arreglo no viajan como línea: siguen afuera y solo dejan su nota.
            p_nota: notaConArreglo(enArreglo, nota),
            p_cobrar_faltantes: cobroParaLaBase(faltantesTotal, decision),
            p_cobrar_segundas: cobroParaLaBase(segundasTotal, decisionSegundas),
            p_token: token.current,
          } as never
        ),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      // La base pudo guardar y la respuesta perderse: el token deja volver a apretar sin anotar dos vueltas.
      const libre = faseTrasError(error) === "libre";
      if (libre) token.current = crypto.randomUUID();
      setEnDuda(libre ? null : { foto: fotoActual, fase: faseVista });
      avisar.error(fraseDelErrorDeVuelta(error, `anotar lo que volvió de ${servicio}`));
      return;
    }
    const respuesta = leerVueltaConCobro(data);
    if (respuesta.repetido) {
      avisar.exito("Ya estaba anotado", { detalle: `${datos.orden.numeroTexto}: se había guardado antes de que se cortara la conexión; no se anotó dos veces` });
      cerrarTrasGuardar();
      return;
    }
    // Lo que se le debe al servicio solo lo ve quien ve los costos del Taller (la base ya devuelve `devengado` de cada fase, con el cobro descontado; aquí solo se lee).
    const devengado = veCostos ? devengadoDeLaRespuesta(respuesta.fases, fase.id) : null;
    avisar.exito(textoVolvieron({ buenas: buenasTotal, segundas: segundasTotal, faltantes: faltantesTotal }, servicio), {
      detalle: detalleDeVuelta({ numeroTexto: datos.orden.numeroTexto, segundas: segundasTotal, faltantes: faltantesTotal, devengado }),
      // Se le paga al recibir (P-15): quien ve el dinero va directo a la hoja de pago.
      ...(devengado !== null && devengado > 0 ? { accion: { texto: "Ir a pagar", onClick: () => router.push("/produccion/por-pagar") } } : {}),
    });
    cerrarTrasGuardar();
  }

  const opciones = [
    { clave: "buenas", etiqueta: "Volvieron buenas", conteo: buenasTotal },
    // La guía interactiva (ADR-0389) ancla UNA sola opción, la de las segundas: ahí explica que lo que no volvió bueno se anota aparte.
    { clave: "segundas", etiqueta: "Segundas", conteo: segundasTotal > 0 ? segundasTotal : undefined, guia: "prod-orden-vuelta.segundas" },
    { clave: "faltantes", etiqueta: "No volvieron", conteo: faltantesTotal > 0 ? faltantesTotal : undefined },
    { clave: "arreglo", etiqueta: "Vuelven a arreglo", conteo: enArreglo > 0 ? enArreglo : undefined },
  ];
  const preguntas: Record<Que, string> = { buenas: "Cuántas volvieron buenas de", segundas: "Cuántas segundas de", faltantes: "Cuántas no volvieron de", arreglo: "Cuántas vuelven a arreglo de" };

  return (
    <Modal
      titulo={`¿Cuántas volvieron de ${servicio}?`}
      subtitulo={`${fase.nombre}: dejamos todo lo que está afuera como si hubiera vuelto bueno. Cambia lo que no.`}
      variante="hoja"
      tamano="ancha"
      onClose={onClose}
      antesDeCerrar={avisoSalida.pedirAccion}
    >
      {/* Un Enter en «Guía» o «Nota» no anota la vuelta ni su cobro: guardar es «Anotar vuelta» (/chaos 2026-12-03). */}
      <form onSubmit={onSubmit} onKeyDown={enterNoGuarda} className="mt-3.5 space-y-5">
        <div data-guia="prod-orden-vuelta.cantidades">
          <CampoGuiado id="cantidades" guia={guia} className="space-y-2">
            <span className={campoEtiqueta}>{guia.etiqueta("cantidades", "Cuántas volvieron por talla y color")}</span>
            <SegmentoDeslizante forma="modo" etiqueta="Qué anotas" valor={que} onCambio={(clave) => setQue(clave as Que)} opciones={opciones} />
            <MatrizCantidades
              key={que}
              freno={frenoCantidades}
              soloCantidades
              teclado
              celdas={tabla.celdas}
              tallas={tabla.tallas}
              colores={tabla.colores}
              excluidas={tabla.excluidas}
              cantidades={escritas[que]}
              onCantidad={alCantidad}
              preguntaCelda={preguntas[que]}
              fantasma={(clave) => (que === "buenas" ? String(afuera[clave] ?? 0) : "0")}
              tituloDe={(clave) => {
                const l = lineasPorId.get(clave);
                const hay = afuera[clave] ?? 0;
                return [l?.codigo, hay > 0 ? `hay ${hay} afuera` : "no hay nada afuera"].filter(Boolean).join(" · ");
              }}
            />
            <p className="text-sm text-tinta/65" aria-live="polite">
              {quedan === 0 ? `Con esto no queda nada afuera con ${servicio}.` : quedan === 1 ? `Con esto queda 1 afuera con ${servicio}.` : `Con esto quedan ${quedan} afuera con ${servicio}.`} ¿Algo no volvió bien? Anótalo en «Segundas», «No volvieron» o
              «Vuelven a arreglo»: esas prendas dejan de contar como buenas. Una raya (—) es una combinación que este modelo no tiene.
            </p>
          </CampoGuiado>
        </div>

        {hayExcepciones && (
          <CampoGuiado id="motivo" guia={guia}>
            <CampoTexto id="vuelta-motivo" etiqueta="Qué pasó con lo que no volvió bueno" pie="Obligatorio: queda anotado junto a la vuelta" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
          </CampoGuiado>
        )}

        {haySegundas && (
          <CampoGuiado id="cobro_segundas" guia={guia} className="space-y-2">
            <span className={campoEtiqueta}>{guia.etiqueta("cobro_segundas", preguntaDeCobroSegundas(servicio, segundasTotal, material))}</span>
            <SegmentoDeslizante etiqueta="Si se le cobran las segundas" valor={decisionSegundas ?? ""} onCambio={(clave) => setDecisionSegundas(clave as DecisionDeCobro)} opciones={[...OPCIONES_DE_COBRO]} />
          </CampoGuiado>
        )}

        {hayFaltantes && (
          <CampoGuiado id="cobro" guia={guia} className="space-y-2">
            <span className={campoEtiqueta}>{guia.etiqueta("cobro", preguntaDeCobro(servicio, faltantesTotal, material))}</span>
            <SegmentoDeslizante etiqueta="Si se le cobra lo que no volvió" valor={decision ?? ""} onCambio={(clave) => setDecision(clave as DecisionDeCobro)} opciones={[...OPCIONES_DE_COBRO]} />
          </CampoGuiado>
        )}

        {lineaDescuento && (
          <p className="text-detalle text-secundario tabular-nums" aria-live="polite">
            {lineaDescuento}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <CampoTexto id="vuelta-guia" etiqueta="N.º de guía" pie="Opcional · el número del papel con que volvieron" value={guiaDeRemision} onChange={(e) => setGuiaDeRemision(e.target.value)} maxLength={40} />
          <CampoTexto id="vuelta-nota" etiqueta="Nota" pie="Opcional" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} />
        </div>

        <div data-guia="prod-orden-vuelta.cierre" className="space-y-3">
          <CampoGuiado id="quien" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
          </CampoGuiado>
          <PieGuia guia={guia} listo="Todo listo para anotar." conFrase />
        </div>

        <div className="pie-hoja-fijo">
          <div className="pie-acciones border-t border-sand pt-3">
            <Boton type="button" onClick={() => avisoSalida.pedirAccion(onClose)}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={cargando} textoCargando="Anotando…" confirma={guia} title={guia.frase ?? responsable.motivo ?? undefined} className={guia.claseConfirmar}>
              {total > 0 ? `Anotar vuelta de ${total}` : "Anotar vuelta"}
            </Boton>
          </div>
        </div>
      </form>
      {avisoSalida.aviso}
    </Modal>
  );
}
