"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MatrizCantidades } from "@/components/alta-producto/MatrizCantidades";
import { AvisoCostoAtipico } from "@/components/AvisoCostoAtipico";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Casilla } from "@/components/ui/Casilla";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { Modal, campoEtiqueta } from "@/components/ui/Modal";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { soles } from "@/lib/compras-reglas";
import { leerCostoAtipico, type CostoAtipico } from "@/lib/costo-atipico-reglas";
import {
  RPC_CERRAR_CON_COSTO_ESTIMADO,
  RPC_COSTO_ESTIMADO_DE_LA_ORDEN,
  TEXTO_COSTO_POR_COMPLETAR,
  deDondeSaleElEstimado,
  estimadoQueCambio,
  leerCostoEstimado,
  textoCostoSinTela,
  usaElEstimado,
  type LecturaDelEstimado,
} from "@/lib/orden-costo-estimado-reglas";
import { traducirError } from "@/lib/error-escritura";
import { camposDeCierre } from "@/lib/orden-pagina-guia";
import {
  MAX_MOTIVO_CAMBIO,
  RPC_CERRAR_PRODUCCION,
  RPC_CERRAR_PRODUCCION_CON_MOTIVO,
  RPC_MARCAR_YA_EN_STOCK,
  RPC_PERMITIR_SIN_TELA,
  cantidadesTerminadas,
  fasesSinRegistrar,
  pendienteConCosto,
  lineasDeCierre,
  problemaDeMotivoCambio,
  problemasDeCierre,
  resumenDeCierre,
  TEXTO_YA_ESTABA,
  textoPasasteAlStock,
  textoQuePasaConElStock,
  totalDeCierre,
  type OrdenPagina, aviosQueSaldranSolos } from "@/lib/orden-pagina-reglas";
import { tablaDeModeloExistente } from "@/lib/orden-tabla-reglas";
import { abrePrecioAlGuardar } from "@/lib/precio-taller-reglas";
import { MOTIVOS_SIN_TELA, avisoSinTelaDeclarada, avisoTelaSinAnotar, frenoSinTelaDeclarada, permisoSinTela } from "@/lib/orden-tela-sin-anotar-reglas";
import { urlLlevarATiendas } from "@/lib/produccion-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { fotoFormulario } from "@/lib/salida-sin-guardar";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// «Guardar en el almacén del Taller» (antes «Pasar al stock»: ADR-0400, actividad 6, OK de Felipe 2026-10-15; renombrado por ADR-0730): cuántas salieron buenas por talla y color —nace precargado con lo terminado en la última fase, que es lo máximo que la base
// deja entrar (`cerrar_produccion`, `cierre_buenas_exceden`)— y quién lo anota. Solo las BUENAS entran al stock: las segundas y las faltantes quedan anotadas en la Vuelta y su costo lo reparten
// las buenas. El costo de los servicios sale de lo devengado, ya no se teclea; quien ve los costos del Taller ve aquí cuánto sale cada prenda. Si la base dice que el costo por prenda sale
// fuera de lo normal (`costo_atipico`), un líder lo confirma en línea, como siempre. Una muestra solo se da por terminada: no toca el stock. Un doble clic no cierra dos veces: una marca
// síncrona corta la segunda llamada (y la base ya rechaza una orden cerrada).
// La tela sin anotar (plan > 0 y nada usado) FRENA el paso al stock desde ADR-0570 (actividad 4; Felipe 2026-10-29: «sin tela anotada no pasa al stock, salvo el Líder o el Admin con
// motivo»): el costo por prenda saldría sin tela y alimentaría el promedio de la prenda en todas las sedes. «Anotar cuánto quedó» deja esta hoja y abre esa. Un líder puede, en cambio, dejarla
// pasar sin tela con su porqué: la hoja llama primero a `permitir_pasar_sin_tela` (queda en la historia) y después a `cerrar_produccion`, que lo vuelve a comprobar (`cierre_sin_tela`).
// Una orden que no declaró ninguna tela se frena igual, solo en esta hoja (ADR-0600, Felipe 2026-11-02): la salida es «Declarar la tela» o el permiso de un líder con su porqué. La base no lo exige
// (ADR-0570, actividad 4, DESCARTÉ: 23 suites de otros módulos cierran órdenes sin tela); si alguien llama `cerrar_produccion` sin pasar por aquí, ese camino sigue abierto.

export function PasarAlStockModal({
  datos,
  onClose,
  alAnotarTela,
  alDeclararTela,
  esLider = false,
  alGuardarLote,
}: {
  datos: OrdenPagina;
  onClose: () => void;
  /** Deja esta hoja y abre «¿Cuánto quedó en el estante?». Sin esto, el aviso se muestra sin el botón. */
  alAnotarTela?: () => void;
  /** Deja esta hoja y abre «Declarar tela y avíos». Sin esto (la cuenta no puede editar la tela), el aviso se muestra sin el botón. */
  alDeclararTela?: () => void;
  /** La cuenta es líder: puede dejar pasar sin tela, con su porqué. */
  esLider?: boolean;
  /** Tras guardar un lote, sigue con «Precio del Taller» (ADR-0733) en vez de cerrar: quien la abre refresca la página al cerrar esa hoja. */
  alGuardarLote?: () => void;
}) {
  const router = useRouter();
  const aviosSolos = aviosQueSaldranSolos(datos.insumos);
  const { orden, fases, lineas: lineasOrden } = datos;
  const responsable = useResponsable({ ubicacionId: orden.ubicacionId, etiqueta: orden.ubicacionNombre });
  const terminadas = useMemo(() => cantidadesTerminadas(fases), [fases]);
  const [cantidades, setCantidades] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(terminadas).map(([id, n]) => [id, String(n)])));
  const [cargando, setCargando] = useState(false);
  // Lo que contestó la base cuando el costo por prenda salió atípico; mientras haya algo aquí, la pregunta está abierta.
  const [atipico, setAtipico] = useState<CostoAtipico | null>(null);
  const enVuelo = useRef(false);
  const frenoCantidades = useRef<() => boolean>(null);
  // «Ya estaban registradas» (ADR-0551 C): la orden puede venir marcada por un líder; solo un líder la cambia aquí. Una muestra no toca el stock: no se pregunta.
  const marcadaEnLaOrden = orden.ingresoAlStock === "ya_estaba";
  const [yaEstaba, setYaEstaba] = useState(marcadaEnLaOrden);
  // Lo que la base tiene ahora: si el cierre falla después de marcar (p. ej. `ya_estaba_sin_registro`) y la persona cambia de idea, la hoja sigue abierta con datos viejos.
  const marcaEnBase = useRef(marcadaEnLaOrden);
  const yaEstabaEfectivo = !orden.esMuestra && (esLider ? yaEstaba : marcadaEnLaOrden);

  const ultima = [...fases].sort((a, b) => a.secuencia - b.secuencia).at(-1) ?? null;
  const tabla = useMemo(() => tablaDeModeloExistente(lineasOrden.map((l) => ({ varianteId: l.varianteId, talla: l.talla, color: l.colorNombre, colorHex: l.colorHex }))), [lineasOrden]);
  const lineasPorId = useMemo(() => new Map(lineasOrden.map((l) => [l.varianteId, l] as const)), [lineasOrden]);
  const nombreDe = (id: string) => {
    const l = lineasPorId.get(id);
    return [l?.colorNombre ?? "Sin color", l?.talla ?? "Única"].join(" · ");
  };
  const total = totalDeCierre(cantidades);
  const problemas = problemasDeCierre(fases, lineasOrden, cantidades, nombreDe);
  const resumen = resumenDeCierre(datos, total);
  const telaSinAnotar = avisoTelaSinAnotar(datos.insumos, orden.esMuestra);
  // Sin tela declarada (ADR-0600): frena igual que la tela sin anotar, pero la salida es «Declarar la tela» y no «Anotar cuánto quedó». Un freno u otro, nunca los dos.
  const sinTelaFrena = frenoSinTelaDeclarada(datos.insumos, orden.esMuestra, yaEstabaEfectivo);
  const bloqueoTela = telaSinAnotar ? { texto: telaSinAnotar.texto, salida: "anotar" as const } : sinTelaFrena ? { texto: sinTelaFrena.texto, salida: "declarar" as const } : null;
  const permiso = permisoSinTela(datos.cambios);
  // Costo estimado (ADR-0734, 5a): si la tela frena, la base dice cuánto saldría con lo que el Taller ya cosió, y la hoja ofrece guardar a esa cifra
  // en vez del freno. Sin cifra (sin historia, o la migración sin pegar), la hoja sigue como antes.
  const [lectura, setLectura] = useState<LecturaDelEstimado | null>(null);
  const [vueltaEstimado, setVueltaEstimado] = useState(0);
  const pideEstimado = bloqueoTela !== null && permiso === null && !orden.esMuestra;
  useEffect(() => {
    if (!pideEstimado) return;
    let vigente = true;
    void createClient()
      .rpc(RPC_COSTO_ESTIMADO_DE_LA_ORDEN as never, { p_produccion_id: orden.id } as never)
      .then(({ data, error }) => {
        // relleno-a-proposito: sin la función (migración sin pegar) o sin red, la hoja se queda con el freno de la tela de siempre.
        if (!vigente || error) return;
        setLectura(leerCostoEstimado(data));
      });
    return () => {
      vigente = false;
    };
  }, [pideEstimado, orden.id, vueltaEstimado]);
  const estimado = lectura?.estimado ?? null;
  const conEstimado = usaElEstimado({ frenaLaTela: bloqueoTela !== null, permisoSinTela: permiso !== null, esMuestra: orden.esMuestra, yaEstaba: yaEstabaEfectivo, estimado });
  const frenaTela = bloqueoTela !== null && permiso === null && !conEstimado;
  const [porqueSinTela, setPorqueSinTela] = useState("");
  const problemaPorque = problemaDeMotivoCambio(porqueSinTela);
  const sinTela = avisoSinTelaDeclarada(datos.insumos, orden.esMuestra);
  // Fases que salieron afuera sin registrar quién (ADR-0551): las que llevan costo lo devengan igual (su costo SÍ entra al de las prendas); las que no, no suman nada. Es un aviso, nunca un candado (como la tela sin anotar).
  const sinRegistrar = fasesSinRegistrar(fases);
  const sinRegistrarSinCosto = sinRegistrar.filter((f) => !pendienteConCosto(f));
  const sinRegistrarConCosto = sinRegistrar.filter((f) => pendienteConCosto(f));
  const guia = useGuiaCampos(
    camposDeCierre({
      total,
      problemas: problemas.map((p) => p.texto),
      responsableListo: responsable.listo,
      tela: frenaTela
        ? esLider
          ? { hecho: problemaPorque === null, pendiente: bloqueoTela?.salida === "declarar" ? "Declara la tela o, si de verdad pasa sin tela, cuenta por qué." : "Anota cuánto quedó de la tela o, si de verdad pasa sin tela, cuenta por qué." }
          : { hecho: false, pendiente: bloqueoTela?.salida === "declarar" ? "Declara la tela, o pide a un líder que la deje pasar sin tela." : "Anota cuánto quedó de la tela, o pide a un líder que la deje pasar sin tela." }
        : null,
    })
  );

  // «¿Salir sin guardar?» (ADR-0136): la hoja nace precargada, así que solo cuenta lo que la persona cambió.
  const fotoActual = fotoFormulario({ cantidades, porqueSinTela, yaEstaba });
  const [fotoAlAbrir] = useState(fotoActual);
  const avisoSalida = useSalidaSinGuardar(fotoActual !== fotoAlAbrir, "Cambiaste cuántas salieron buenas y todavía no se guardó nada. Si cierras ahora, se pierde lo que cambiaste.");
  function cerrarTrasGuardar() {
    const guardiaFuera = avisoSalida.retirarYa();
    onClose();
    void guardiaFuera.then(() => router.refresh());
  }

  async function confirmar(confirmaCostoAtipico = false, motivoCosto = "") {
    if (enVuelo.current) return;
    if (problemas.length > 0) {
      avisar.error(problemas[0].texto);
      return;
    }
    if (frenaTela && (!esLider || problemaPorque)) {
      avisar.error(
        esLider
          ? (problemaPorque ?? "")
          : bloqueoTela?.salida === "declarar"
            ? "Falta declarar la tela: declara cuál lleva, o pide a un líder que la deje pasar sin tela."
            : "Falta anotar la tela: anota cuánto quedó, o pide a un líder que la deje pasar sin tela."
      );
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    let resultado;
    try {
      // El permiso de pasar sin tela va antes, en su propia llamada: queda en la historia aunque el paso al stock falle después (y entonces no hace falta pedirlo otra vez).
      if (frenaTela) {
        const { error: errorPermiso } = await firmar(createClient().rpc(RPC_PERMITIR_SIN_TELA as never, { p_produccion_id: orden.id, p_motivo: porqueSinTela.trim() } as never), responsable.firma());
        if (errorPermiso) {
          responsable.despues(errorPermiso);
          setCargando(false);
          avisar.error(traducirError(errorPermiso, "dejarla pasar sin tela", { confirmarAntesDeRepetir: true }));
          router.refresh();
          return;
        }
      }
      // La marca «ya estaban registradas» se escribe ANTES del cierre, como el permiso sin tela: la base la lee al cerrar y la vuelve a comprobar (`ya_estaba_sin_registro`). Si cambió de lo que dice la orden, se firma aparte.
      if (esLider && !orden.esMuestra && yaEstaba !== marcaEnBase.current) {
        const { error: errorMarca } = await firmar(createClient().rpc(RPC_MARCAR_YA_EN_STOCK as never, { p_produccion_id: orden.id, p_ya_estaba: yaEstaba } as never), responsable.firma());
        if (errorMarca) {
          responsable.despues(errorMarca);
          setCargando(false);
          avisar.error(traducirError(errorMarca, "marcar que las prendas ya estaban registradas"));
          return;
        }
        marcaEnBase.current = yaEstaba;
      }
      // Los montos van en `null` a propósito: la base toma la tela y los avíos del libro de insumos y los servicios de lo devengado.
      resultado = await firmar(
        estimado !== null && conEstimado
          ? // Con el costo estimado, la base lo recalcula y lo compara con la cifra que se mostró (`costo_estimado_cambio`).
            createClient().rpc(
              RPC_CERRAR_CON_COSTO_ESTIMADO as never,
              { p_produccion_id: orden.id, p_buenas: lineasDeCierre(lineasOrden, cantidades), p_costo_visto: estimado.costo, ...(confirmaCostoAtipico ? { p_confirma_costo_atipico: true, p_motivo: motivoCosto } : {}) } as never
            )
          : createClient().rpc(
              // Confirmar un costo atípico va por la puerta con motivo (P19); lo demás, por la de siempre.
              (confirmaCostoAtipico ? RPC_CERRAR_PRODUCCION_CON_MOTIVO : RPC_CERRAR_PRODUCCION) as never,
              { p_produccion_id: orden.id, p_buenas: lineasDeCierre(lineasOrden, cantidades), p_costo_tela: null, p_costo_avios: null, p_costo_maquila: null, ...(confirmaCostoAtipico ? { p_confirma_costo_atipico: true, p_motivo: motivoCosto } : {}) } as never
            ),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      // El estimado cambió mientras se miraba (cerró otra orden): la hoja muestra la cifra nueva y se vuelve a leer de dónde sale; nada se guardó.
      const cambio = estimadoQueCambio(error);
      if (cambio && estimado) {
        setLectura({ haceFalta: true, estimado: { ...estimado, ...cambio } });
        setVueltaEstimado((n) => n + 1);
        setAtipico(null);
        avisar.error(error.message);
        return;
      }
      if (error.hint === "costo_estimado_sin_historia") {
        setLectura({ haceFalta: true, estimado: null });
        avisar.error(error.message);
        return;
      }
      const pregunta = leerCostoAtipico(error);
      if (pregunta) {
        setAtipico(pregunta);
        return;
      }
      // La base pudo guardar y la respuesta perderse: se dice que no se sabe y se pide mirar la orden antes de repetir.
      avisar.error(traducirError(error, "guardar la orden en el almacén del Taller", { confirmarAntesDeRepetir: true }));
      return;
    }
    setAtipico(null);
    // Guardar no es repartir (ADR-0730): el aviso dice que quedan en el Taller y, si ya sabes la sede, trae el botón directo al traslado con el origen y las líneas ya puestas (solo un lote, no una muestra).
    const llevar = orden.esMuestra || yaEstabaEfectivo ? null : urlLlevarATiendas(orden.ubicacionId, lineasDeCierre(lineasOrden, cantidades).map((l) => ({ varianteId: l.variante_id, cantidadBuenas: l.cantidad })));
    avisar.exito(textoPasasteAlStock(total, orden.producto.referencia, orden.esMuestra, yaEstabaEfectivo), {
      detalle:
        estimado !== null && conEstimado
          ? `Costo estimado ${soles(estimado.costo)} por prenda: falta anotar la tela`
          : resumen.costoPorPrenda !== null && !orden.esMuestra
            ? `Costo real ${soles(resumen.costoPorPrenda)} por prenda`
            : yaEstabaEfectivo
              ? "El stock queda como estaba"
              : "Quedan en el Taller hasta que decidas a qué sede van",
      duracion: 9000,
      ...(llevar ? { accion: { texto: "Llevarlas a las tiendas", onClick: () => router.push(llevar) } } : {}),
    });
    // Un lote que entró al almacén sigue con su precio (ADR-0733): la página se refresca al cerrar esa hoja, no ahora (refrescar quitaría este botón y, con él, la hoja que sigue).
    if (alGuardarLote && abrePrecioAlGuardar({ esMuestra: orden.esMuestra, yaEstaba: yaEstabaEfectivo })) {
      void avisoSalida.retirarYa().then(alGuardarLote);
      return;
    }
    cerrarTrasGuardar();
  }

  // La salida de siempre cuando falta la tela: declararla o anotar cuánto quedó (deja esta hoja y abre esa). La usan el freno y el costo estimado.
  const accionDeLaTela =
    bloqueoTela?.salida === "declarar" ? (
      alDeclararTela ? (
        <button type="button" className="btn-cayla btn-enlace" aria-haspopup="dialog" disabled={cargando} onClick={() => avisoSalida.pedirAccion(alDeclararTela)}>
          Declarar la tela
        </button>
      ) : undefined
    ) : alAnotarTela ? (
      <button type="button" className="btn-cayla btn-enlace" aria-haspopup="dialog" disabled={cargando} onClick={() => avisoSalida.pedirAccion(alAnotarTela)}>
        Anotar cuánto quedó
      </button>
    ) : undefined;

  return (
    <Modal
      titulo={orden.esMuestra ? "¿Terminamos la muestra?" : "¿Guardamos las prendas en el almacén del Taller?"}
      subtitulo={`${orden.producto.referencia}: dejamos lo que se terminó en ${ultima?.nombre ?? "la última fase"}. Bájalo si algo no salió bueno.`}
      variante="hoja"
      tamano="ancha"
      onClose={onClose}
      bloqueado={cargando}
      antesDeCerrar={avisoSalida.pedirAccion}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          // Lo escrito en la tabla no valió: antes de seguir con lo que quedó, se lee por qué (`useCantidadEscrita`).
          if (frenoCantidades.current?.()) return;
          void confirmar();
        }}
        className="mt-3.5 space-y-5"
      >
        <div data-guia="prod-orden-stock.cantidades">
          <CampoGuiado id="cantidades" guia={guia} className="space-y-2">
            <span className={campoEtiqueta}>{guia.etiqueta("cantidades", "Cuántas salieron buenas por talla y color")}</span>
            <MatrizCantidades
              freno={frenoCantidades}
              soloCantidades
              teclado
              celdas={tabla.celdas}
              tallas={tabla.tallas}
              colores={tabla.colores}
              excluidas={tabla.excluidas}
              cantidades={cantidades}
              // Funcional a propósito: «Llenar todas con» llama a esto una vez por celda en el mismo ciclo, y cada llamada tiene que partir de lo que dejó la anterior.
              onCantidad={(clave, valor) => {
                setCantidades((c) => ({ ...c, [clave]: valor }));
                setAtipico(null);
              }}
              preguntaCelda="Cuántas buenas de"
              fantasma={(clave) => String(terminadas[clave] ?? 0)}
              tituloDe={(clave) => {
                const l = lineasPorId.get(clave);
                const puede = terminadas[clave] ?? 0;
                return [l?.codigo, puede > 0 ? `se terminaron ${puede}` : "no se terminó ninguna"].filter(Boolean).join(" · ");
              }}
            />
            <p className="text-sm text-tinta/65">Una raya (—) es una combinación que este modelo no tiene. Solo las buenas se guardan.</p>
          </CampoGuiado>
        </div>

        <div data-guia="prod-orden-stock.resumen" className="space-y-2 rounded-xl vd-placa px-4 py-3 text-sm">
          {/* En el celular la cifra va bajo la frase; desde 640 px, al lado. Nunca se parte: a 375 px la frase la apretaba hasta «S/ 6.67», «/» y «prenda». */}
          <p className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
            <span className="text-tinta/75">
              {textoQuePasaConElStock(total, orden.esMuestra, yaEstabaEfectivo)}
            </span>
            {resumen.costoPorPrenda !== null && !orden.esMuestra && !conEstimado && <span className="shrink-0 whitespace-nowrap font-display text-lg tabular-nums text-tinta">{soles(resumen.costoPorPrenda)} / prenda</span>}
          </p>
          {(resumen.segundas > 0 || resumen.faltantes > 0) && (
            <p className="text-sm text-tinta/70">
              {[resumen.segundas > 0 ? `${resumen.segundas} ${resumen.segundas === 1 ? "segunda" : "segundas"}` : null, resumen.faltantes > 0 ? `${resumen.faltantes} ${resumen.faltantes === 1 ? "faltante" : "faltantes"}` : null]
                .filter(Boolean)
                .join(" y ")}{" "}
              quedan anotadas en la orden y no se guardan.
              {resumen.costoPorPrenda !== null && !orden.esMuestra ? " El costo del lote se reparte entre las buenas: una segunda o una faltante sube el de las demás." : ""}
            </p>
          )}
          {resumen.costoTotal !== null && !orden.esMuestra && total > 0 && !conEstimado && (
            <p className="text-sm text-tinta/65">
              Costo real hasta hoy: {soles(resumen.costoTotal)} (tela, avíos y servicios, tal como están en la orden).
            </p>
          )}
          {aviosSolos.length > 0 && (
            <p className="text-sm text-tinta/65">
              {aviosSolos.join(", ")}: lo que falte por descontar sale solo del estante y suma al costo.
            </p>
          )}
        </div>

        {!orden.esMuestra && esLider && (
          // La lámina de vidrio de toda tarjeta dentro de una hoja (vidrio/hoja.css), no un recuadro de papel con borde arena.
          <div data-guia="prod-orden-stock.ya-estaba" className="card-cayla px-4 py-3">
            <label className="flex cursor-pointer items-start gap-3">
              <Casilla marcada={yaEstaba} onCambio={() => setYaEstaba((v) => !v)} etiqueta={TEXTO_YA_ESTABA.etiqueta} disabled={cargando} className="mt-0.5" />
              <span className="space-y-0.5">
                <span className="block text-sm text-tinta">{TEXTO_YA_ESTABA.etiqueta}</span>
                <span className="block text-xs text-tinta/70">{TEXTO_YA_ESTABA.ayuda}</span>
              </span>
            </label>
          </div>
        )}
        {!orden.esMuestra && !esLider && marcadaEnLaOrden && (
          <Aviso tono="info" chico>
            {TEXTO_YA_ESTABA.avisoParaOtros}
          </Aviso>
        )}

        {sinTela && !bloqueoTela && (
          <Aviso
            tono="atencion"
            accion={
              alDeclararTela ? (
                <Boton type="button" peso="fantasma" aria-haspopup="dialog" disabled={cargando} onClick={() => avisoSalida.pedirAccion(alDeclararTela)}>
                  Declarar la tela
                </Boton>
              ) : undefined
            }
          >
            {sinTela.texto}
          </Aviso>
        )}

        {sinRegistrarSinCosto.length > 0 && (
          <Aviso tono="atencion">
            {sinRegistrarSinCosto.map((f) => f.nombre).join(", ")} {sinRegistrarSinCosto.length === 1 ? "salió afuera sin proveedor y sin costo: no entra" : "salieron afuera sin proveedor y sin costo: no entran"} al costo de las prendas. Escribe lo que cuesta
            (o regístralo) en la fase antes de guardar; después ya no se puede.
          </Aviso>
        )}

        {sinRegistrarConCosto.length > 0 && (
          <Aviso tono="info">
            {sinRegistrarConCosto.map((f) => f.nombre).join(", ")} {sinRegistrarConCosto.length === 1 ? "sigue sin proveedor registrado" : "siguen sin proveedor registrado"}: su costo sí entra al de las prendas. Cuando sepas quién fue, regístralo en la fase.
          </Aviso>
        )}

        {bloqueoTela && conEstimado && estimado && (
          // Costo estimado (ADR-0734, 5a): en el lugar del freno, cuánto sale sin tela, la cifra estimada y de dónde sale. Anotar la tela sigue a mano.
          <div data-guia="prod-orden-stock.tela" className="space-y-3">
            <Aviso tono="atencion" accion={accionDeLaTela}>
              {textoCostoSinTela(resumen.costoPorPrenda, bloqueoTela.salida)}
            </Aviso>
            <div className="space-y-1 rounded-campo vd-placa px-4 py-3">
              <p className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                <span className="text-sm text-tinta">Costo estimado</span>
                <span className="shrink-0 whitespace-nowrap font-display text-lg tabular-nums text-tinta">{soles(estimado.costo)} / prenda</span>
              </p>
              <p className="text-sm text-secundario">{deDondeSaleElEstimado(estimado)}</p>
              <p className="text-sm text-tenue">{TEXTO_COSTO_POR_COMPLETAR}</p>
            </div>
          </div>
        )}

        {bloqueoTela && frenaTela && (
          <div data-guia="prod-orden-stock.tela" className="space-y-3">
            <CampoGuiado id="tela" guia={guia} className="space-y-3">
              <Aviso tono="error" accion={accionDeLaTela}>
                {bloqueoTela.texto}
              </Aviso>
              {esLider ? (
                <div className="space-y-2 rounded-xl vd-placa px-4 py-3">
                  <span className={campoEtiqueta}>{guia.etiqueta("tela", "¿La dejas pasar sin tela?")}</span>
                  <div className="flex flex-wrap gap-2">
                    {MOTIVOS_SIN_TELA.map((m) => (
                      <button key={m} type="button" className="pildora-cayla" aria-pressed={porqueSinTela === m} onClick={() => setPorqueSinTela(m)}>
                        {m}
                      </button>
                    ))}
                  </div>
                  <CampoTexto
                    id="stock-sin-tela"
                    etiqueta="O cuéntalo con tus palabras"
                    pie="Solo un líder. Queda en la historia de la orden y el costo de la prenda sale sin tela."
                    value={porqueSinTela}
                    onChange={(e) => setPorqueSinTela(e.target.value)}
                    maxLength={MAX_MOTIVO_CAMBIO}
                  />
                </div>
              ) : (
                <p className="text-sm text-tinta/70">Si de verdad pasa sin tela, un líder puede dejarla pasar desde esta misma hoja, con su porqué.</p>
              )}
            </CampoGuiado>
          </div>
        )}

        {bloqueoTela && permiso && (
          <Aviso tono="info" chico>
            {permiso.quienNombre ?? "Un líder"} la dejó pasar sin tela: «{permiso.texto}».
          </Aviso>
        )}

        <div data-guia="prod-orden-stock.cierre" className="space-y-3">
          <CampoGuiado id="quien" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
          </CampoGuiado>
          {!atipico && <PieGuia guia={guia} listo={orden.esMuestra ? "Todo listo para terminar la muestra." : yaEstabaEfectivo ? "Todo listo para cerrar la orden." : "Todo listo para guardar."} conFrase />}
          {atipico && (
            <AvisoCostoAtipico
              costos={[atipico]}
              pie="Revisa la tela usada, lo que se le debe a cada servicio y cuántas salieron buenas. Si el costo es correcto, confírmalo: entra al costo de esta prenda en todas las sedes."
              textoCorregir="Revisar la orden"
              textoConfirmar="Sí, es correcto: guardar con este costo"
              textoCargando="Guardando…"
              cargando={cargando}
              listo={responsable.listo}
              motivoNoListo={responsable.motivo}
              onCorregir={() => avisoSalida.pedirAccion(onClose)}
              conMotivo
              onConfirmar={(motivo) => void confirmar(true, motivo)}
            />
          )}
        </div>

        {problemas.length > 0 && problemas[0].hint === "cierre_con_prendas_afuera" && (
          <Aviso tono="atencion" chico>
            {problemas[0].texto}
          </Aviso>
        )}

        {!atipico && (
          <div className="pie-hoja-fijo">
            <div className="pie-acciones border-t border-sand pt-3">
              <Boton type="button" onClick={() => avisoSalida.pedirAccion(onClose)} disabled={cargando}>
                {conEstimado ? "Revisar la orden" : "Cancelar"}
              </Boton>
              <Boton type="submit" peso="primario" cargando={cargando} textoCargando={yaEstabaEfectivo ? "Cerrando…" : "Guardando…"} confirma={guia} title={guia.frase ?? responsable.motivo ?? undefined} className={guia.claseConfirmar}>
                {orden.esMuestra ? "Terminar muestra" : yaEstabaEfectivo ? "Cerrar la orden" : conEstimado ? "Guardar con costo estimado" : total > 0 ? `Guardar ${total} en el almacén` : "Guardar en el almacén"}
              </Boton>
            </div>
          </div>
        )}
      </form>
      {avisoSalida.aviso}
    </Modal>
  );
}
