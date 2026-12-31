"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { Ban, Truck } from "lucide-react";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { anotarCostoParaElCierre, costoAnotadoDePrenda } from "@/lib/recepcion-cierre-borrador";
import { claveResponsableRecepcion } from "@/lib/responsable-conteo";
import { useResponsable } from "@/lib/useResponsable";
import type { BorradorTallas, ModoDeTallas } from "@/lib/recepcion-tallas-reglas";
import { TEXTO_COMPRASTE_Y_LO_RECIBES, TEXTO_LA_RECIBE_OTRA, type CatalogoParaRecibir, type DetalleEnvio, type PrendaRecepcion, type ResultadoApertura } from "@/lib/recepcion-envio-reglas";
import {
  totalSeparado,
  argsAnotarCosto,
  argsGuardarConteo,
  claveDe,
  deQuienLlego,
  conCostosAnotados,
  leerCostoCierre,
  type CostosAnotados,
  cifrasDelEnvio,
  contadasParaGuardar,
  insigniaDelEnvio,
  lineasParaContar,
  SEPARADO_VACIO,
  textoPisaste,
  type ClaveLinea,
  type ConteoDeLinea,
  type ConteosDelEnvio,
  type LineaParaContar,
  type Separado,
  HINT_YA_ENTRO,
  mensajeAlGuardar,
  mensajeDelConteo,
  TEXTO_YA_ENTRO,
  argsMoverModelo,
} from "@/lib/recepcion-conteo-reglas";
import { agregarFotoPapel, anotarCosto, guardarConteo, leerConteos, moverModeloAlContar } from "@/lib/recepcion-conteo-acciones";
import { conLoMasNuevo, conteosRecordados, conteoTrasLlevar, lineaRecienCreada, loQueLaLecturaNoTrae, recordarConteos } from "@/lib/recepcion-conteo-memoria";
import { anotarCarga } from "@/lib/copia-de-pagina";
import { navegacionSinEspera } from "@/components/ui/Espera";
import { esRespuestaIncierta } from "@/lib/error-escritura";
import { subirFotoPapel } from "@/lib/papel-de-compra-acciones";
import { EmpezarARecibir } from "@/components/recepcion-envio/EmpezarARecibir";
import { LoQueTrae, origenDelEnvio } from "@/components/recepcion-envio/PiezasEnvio";
import { diaLima } from "@/lib/fechas-lima";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { MenuAcciones } from "@/components/ui/MenuAcciones";
import { Volver } from "@/components/ui/Volver";
import { Chip } from "@/components/ui/Chip";
import { ContarEnvio } from "./ContarEnvio";
import { useFotosDelConteo } from "./useFotosDelConteo";
import { CancelarRecepcion } from "./CancelarRecepcion";
import { CorregirProveedor } from "./CorregirProveedor";
import { CerrarElEnvioBajoDemanda } from "./hojas-bajo-demanda";
import { EnvioCerrado } from "./EnvioCerrado";
import { BotonDeLosPapeles } from "./PapelesDeLaCompra";
import { Trayecto } from "@/components/recepcion-envio/Trayecto";
import { etapaDelEnvio } from "@/lib/trayecto-envio-reglas";
import type { ColorAlta } from "@/lib/alta-producto";
import { conAltas, conColor, conMarca, conOfrecido, conProveedor, SIN_ALTAS, type AltasDeLaVisita, type OfrecidoEnCategoria } from "@/lib/recepcion-altas-reglas";
import type { ProveedorDeLaLista } from "./ProveedorNuevoRecepcion";
import type { MarcaRegistrada } from "./MarcaNuevaRecepcion";

// «Recibir ENV-000061» contando primero (ADR-0393, la cara A; maqueta `docs/maquetas/recibir-fardo-2026-10/a-camino.html`). Tres pasos:
// ¿Qué llegó? (en camino: «Empezar a recibir»), Contar (por categoría: un número por línea y, si se quiere, qué prendas son) y Cerrar (lo que
// no cuadró, el costo y quién cierra). Cerrado: lo que entró al stock, lo que queda para después con «Hacer ahora», y reabrir.
//
// Lo contado se guarda en la base línea por línea, solo, al dejar de tocar (`guardar_conteo_envio`, con `x-espera: no`): un F5 no lo borra y
// varias personas cuentan a la vez (decisión 9). Si otra persona guardó la misma línea, gana el último y la pantalla avisa lo que se pisó.
// Este componente se monta con el id del envío como key: cambiar de sede no lo borra.

/** Lo que se está escribiendo en una línea y todavía no llegó a la base. */
/**
 * `enStock`: cuánto de la línea ya estaba en el stock cuando se empezó a escribir. Si después entra más, lo escrito lleva repartido lo
 * que ya entró y no se guarda (auditoría 2026-12-30).
 */
export type Borrador = { contadas: number; separado: Separado; enStock?: number };
export type EstadoGuardado = "guardando" | "guardado" | "error";

const ESPERA_GUARDAR_MS = 700;

/** Una copia del registro sin esa clave (lo guardado deja de ser borrador o error). */
function sinClave<T>(r: Readonly<Record<string, T>>, clave: string): Record<string, T> {
  const copia = { ...r };
  delete copia[clave];
  return copia;
}

export function RecibirContando({
  detalle,
  conteos: conteosDeLaBase,
  carga,
  sedeActual,
  creadoPorMi,
  catalogo,
  lotes,
  veExistencias,
  veDinero,
  soloSede = false,
  proveedoresParaElegir = [],
  papeles = [],
}: {
  detalle: DetalleEnvio;
  conteos: ConteosDelEnvio | null;
  /** Un texto distinto por cada vez que el servidor armó la página: si se repite, lo que se dibuja es una copia guardada por el router. */
  carga: string;
  sedeActual: { id: string; etiqueta: string };
  creadoPorMi: boolean;
  catalogo: CatalogoParaRecibir | null;
  lotes: string[];
  veExistencias: boolean;
  /** Ve el dinero de Compras: decide «Corregir proveedor». El costo de lo que se recibe ya no depende de esto (`poneCosto`, 20261107194000). */
  veDinero: boolean;
  /** Una terminal: el precio de venta que se cambia al cerrar vale solo en su sede («Todas las sedes» no se ofrece). */
  soloSede?: boolean;
  /** Un envío sin aviso (Felipe 2026-10-14): los proveedores para elegir al cerrar y para una marca nueva (ADR-0635). */
  proveedoresParaElegir?: readonly ProveedorDeLaLista[];
  /** Los papeles de lo comprado desde el celular, con su foto (ADR-0480): se cuenta mirándolos. */
  papeles?: ComponentProps<typeof BotonDeLosPapeles>["papeles"];
}) {
  const router = useRouter();
  // Se recuerda por envío: en una terminal se vaciaba tras cada guardado, y contar modelo por modelo volvía a pedirlo a cada toque.
  const responsable = useResponsable(undefined, { recordarEn: claveResponsableRecepcion(detalle.id) });
  const fotosDelConteo = useFotosDelConteo(detalle.id);
  const [apertura, setApertura] = useState<ResultadoApertura | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState(false);
  // Lo guardado, más nuevo que lo que leyó la página: gana la versión más alta. Arranca de lo que la pestaña recuerda del envío, no en blanco: al volver
  // con «atrás» Next dibuja la página que guardó su router, con lo contado de cuando se leyó, y el siguiente toque guardaba encima de ese número viejo
  // (medido el 2026-11-11; `lib/recepcion-conteo-memoria.ts`).
  const [locales, setLocales] = useState<Record<string, ConteoDeLinea>>(() => conteosRecordados(detalle.id));
  // Lo que se lee de nuevo de la base (después de cerrar, reabrir o «Hacer ahora»), sin esperar a que la página recargue.
  const [releidos, setReleidos] = useState<ConteosDelEnvio | null>(null);
  const [borradores, setBorradores] = useState<Record<string, Borrador>>({});
  // El costo escrito al crear una prenda, ya guardado en el envío (ADR-0737), hasta que la línea se vuelva a leer o a guardar.
  const [costosAnotados, setCostosAnotados] = useState<Readonly<Record<string, CostosAnotados>>>({});
  const [guardados, setGuardados] = useState<Record<string, EstadoGuardado>>({});
  const [errores, setErrores] = useState<Record<string, string>>({});
  // De cada modelo: «solo la cantidad» o «tallas y colores ahora», y lo escrito en su tabla.
  const [modos, setModos] = useState<Readonly<Record<string, ModoDeTallas>>>({});
  const [tablas, setTablas] = useState<Readonly<Record<string, BorradorTallas>>>({});
  // Las prendas que ya se buscaron (con sus tallas y colores): la hoja de tallas las necesita.
  const [prendas, setPrendas] = useState<ReadonlyMap<string, PrendaRecepcion>>(() => new Map());
  const recordarPrenda = useCallback((p: PrendaRecepcion) => setPrendas((m) => (m.get(p.productoId) === p ? m : new Map(m).set(p.productoId, p))), []);
  const temporizadores = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // Lo creado en esta visita (ADR-0635): proveedores y marcas nuevos entran a las listas sin esperar a que la página relea.
  const [altas, setAltas] = useState<AltasDeLaVisita>(SIN_ALTAS);
  const catalogoVivo = useMemo(() => conAltas(catalogo, altas), [catalogo, altas]);
  const proveedoresVivos = useMemo(() => [...proveedoresParaElegir, ...altas.proveedores.filter((a) => !proveedoresParaElegir.some((p) => p.id === a.id))], [proveedoresParaElegir, altas.proveedores]);
  const sumarProveedor = useCallback((p: ProveedorDeLaLista) => setAltas((a) => conProveedor(a, p)), []);
  const sumarColor = useCallback((c: ColorAlta) => setAltas((a) => conColor(a, c)), []);
  const sumarOfrecido = useCallback((o: OfrecidoEnCategoria) => setAltas((a) => conOfrecido(a, o)), []);
  const sumarMarca = useCallback((r: MarcaRegistrada) => setAltas((a) => conMarca(a, r)), []);

  // Lo recordado cubre lo que guardó ESTA pestaña. Lo que cambió otra persona mientras tanto (y el estado del envío) llega pidiendo la página de nuevo
  // cuando lo que se dibuja es la copia que guardó el router: cada carga real trae un identificador nuevo y, si este ya se dibujó aquí, se refresca sin
  // loader. La misma idea que el Conteo de inventario (`ContarConteo`). Una carga que llega con la pantalla ya abierta (un refresco) solo se anota.
  const copiaRevisada = useRef(false);
  useEffect(() => {
    const copia = anotarCarga(`recibir:${detalle.id}`, carga);
    if (copiaRevisada.current) return;
    copiaRevisada.current = true;
    if (!copia) return;
    navegacionSinEspera(window.location.href);
    router.refresh();
  }, [detalle.id, carga, router]);

  const base = releidos ?? conteosDeLaBase;
  const conteos: ConteosDelEnvio | null = useMemo(() => conLoMasNuevo(base, locales), [base, locales]);
  // Lo último que se supo de la base, sin lo que se está escribiendo: contra eso se dice qué se pisó si otra persona contó a la vez.
  const conocidos = useRef(conteos);
  useEffect(() => {
    conocidos.current = conteos;
  }, [conteos]);

  const estadoBase = base?.estado ?? detalle.estado;
  const estado = detalle.estado === "en_camino" && apertura ? "abierto" : estadoBase;
  // La versión más alta que se conoce. `apertura` se queda con la del momento de abrir y cada cierre o reapertura la sube en la base: con «apertura primero»,
  // abrir → cerrar → reabrir → cerrar en la misma visita mandaba la versión vieja y la base respondía «Alguien cambió este envío» hasta recargar (auditoría 2026-11-15).
  const version = Math.max(apertura?.version ?? 0, detalle.version);
  const porRecibir = estado === "en_camino" || estado === "abierto";
  const otraSede = porRecibir && detalle.sede !== null && detalle.sede.id !== sedeActual.id;
  const noLoRecibe = porRecibir && !otraSede && creadoPorMi;
  const sinAviso = base?.origen === "sin_aviso";

  const lineas: LineaParaContar[] = useMemo(() => {
    const ls = conCostosAnotados(lineasParaContar(detalle, conteos), costosAnotados);
    // Lo que se está escribiendo se ve al instante (el número y lo separado), antes de llegar a la base.
    return ls.map((l) => {
      const b = borradores[l.clave];
      if (!b) return l;
      const c = l.conteo;
      if (c) return { ...l, conteo: { ...c, contadas: b.contadas, separado: b.separado } };
      // Una línea de la guía que se empezó a contar y todavía no llegó a la base: se ve con versión 0 (no se manda como versión vista).
      return {
        ...l,
        conteo: {
          despachoItemId: l.linea?.id ?? null,
          extraPosicion: null,
          proveedor: null,
          categoria: null,
          marca: null,
          contadas: b.contadas,
          separado: b.separado,
          costoUnitario: null,
          costosPrendas: {},
          version: 0,
          contadoPor: null,
          contadoEn: null,
          enStock: 0,
          sinSeparar: 0,
          pendientes: [],
        },
      };
    });
  }, [detalle, conteos, borradores, costosAnotados]);
  const cifras = cifrasDelEnvio(lineas);

  // La versión que dejó en cada línea lo último que hizo ESTA pestaña (un guardado o una salida al stock). El guardado siguiente dice esa y
  // no la de la foto con que se armó: si no, el segundo toque de la misma persona le salía a la base como «otra persona contó a la vez».
  const misVersiones = useRef(new Map<string, number>());
  // Un guardado a la vez por línea: dos en vuelo podían llegar en desorden y quedaba guardado el más viejo.
  const colas = useRef(new Map<string, Promise<unknown>>());
  // `releer` se declara más abajo (usa lo que sale de aquí): lo que guarda lo llama por esta referencia, nunca por su nombre.
  const releerLoContado = useRef<() => Promise<boolean>>(async () => false);

  /** Guarda una línea en la base con lo último que se escribió. Con `alFallar`, el motivo lo dice quien llama. */
  const guardarYa = useCallback(
    async (linea: LineaParaContar, b: Borrador, nuevo?: { proveedorId: string | null; categoriaId: string; marcaId: string | null }, alFallar?: (motivo: string) => void): Promise<ConteoDeLinea | null> => {
      const conocida = conocidos.current?.conteos.find((c) => claveDe(c) === linea.clave);
      const enStock = Math.max(linea.conteo?.enStock ?? 0, conocida?.enStock ?? 0);
      // Lo escrito se armó antes de que una parte de la línea entrara al stock: lleva repartido lo que ya entró. Guardarlo lo dejaría «por
      // llevar» otra vez (y entraría dos veces). Se suelta y se dice: la línea ya muestra lo que hay.
      if (b.enStock !== undefined && enStock > b.enStock) {
        setBorradores((bs) => ((bs[linea.clave]?.enStock ?? enStock) < enStock ? sinClave(bs, linea.clave) : bs));
        setErrores((e) => sinClave(e, linea.clave));
        setGuardados((g) => sinClave(g, linea.clave));
        avisar.aviso(TEXTO_YA_ENTRO);
        return null;
      }
      const { contadas, subio } = contadasParaGuardar(b.contadas, b.separado, enStock);
      setGuardados((g) => ({ ...g, [linea.clave]: "guardando" }));
      const vistas = conocida?.separado ?? SEPARADO_VACIO;
      const mia = misVersiones.current.get(linea.clave) ?? 0;
      const alDia = linea.conteo && mia > linea.conteo.version ? { ...linea, conteo: { ...linea.conteo, version: mia } } : linea;
      // Las líneas que esta pestaña ya conocía, antes de mandar: sirve para reconocer la que se crea ahora si su respuesta se pierde.
      const clavesDeAntes = new Set((conocidos.current?.conteos ?? []).map(claveDe));
      const respuesta = await guardarConteo(
        argsGuardarConteo({ despachoId: detalle.id, linea: alDia, contadas, separado: b.separado, nuevo }),
        responsable.firma(),
      );
      let { guardado, error } = respuesta;
      responsable.despues(error);
      // Crear una línea fuera de la guía no lleva marca de intento: si la respuesta se perdió, pudo crearse, y volver a tocar crearía otra
      // igual. Antes de dejar reintentar se mira si ya está: si está, se adopta como si hubiera respondido.
      if (!guardado && nuevo && !linea.linea && !linea.conteo && esRespuestaIncierta(error)) {
        const { conteos: leidos } = await leerConteos(detalle.id);
        const creada = leidos ? lineaRecienCreada(clavesDeAntes, leidos.conteos, { contadas, separado: b.separado, ...nuevo }) : null;
        if (creada) {
          guardado = { conteo: creada, pisaste: null };
          error = null;
        }
      }
      // La base lo frenó por lo mismo que la guarda de arriba, que esta pantalla no alcanzó a ver (otra persona u otro aparato llevó al stock):
      // lo escrito se suelta, no queda un «Reintentar» que volvería a fallar, y se vuelve a leer lo que hay.
      if (error?.hint === HINT_YA_ENTRO) {
        setBorradores((bs) => (bs[linea.clave] === b ? sinClave(bs, linea.clave) : bs));
        setErrores((e) => sinClave(e, linea.clave));
        setGuardados((g) => sinClave(g, linea.clave));
        void releerLoContado.current();
        if (alFallar) alFallar(TEXTO_YA_ENTRO);
        else avisar.aviso(TEXTO_YA_ENTRO);
        return null;
      }
      if (error || !guardado) {
        const motivo = (alFallar ? mensajeAlGuardar(error, "guardar lo contado") : mensajeDelConteo(error)).replace("«Responsable»", "«Quién cuenta»");
        // Quien lo dice en su propio lugar (la hoja que cierra) no deja la línea marcada como sin guardar: no hay nada escrito que reintentar.
        if (alFallar) {
          setGuardados((g) => sinClave(g, linea.clave));
          alFallar(motivo);
          return null;
        }
        setGuardados((g) => ({ ...g, [linea.clave]: "error" }));
        setErrores((e) => ({ ...e, [linea.clave]: motivo }));
        return null;
      }
      const clave = claveDe(guardado.conteo);
      for (const k of new Set([linea.clave, clave])) misVersiones.current.set(k, Math.max(misVersiones.current.get(k) ?? 0, guardado.conteo.version));
      // También en la memoria de la pestaña: si la persona ya se fue de la pantalla, al volver arranca de este número.
      recordarConteos(detalle.id, [guardado.conteo]);
      setLocales((l) => ({ ...l, [clave]: guardado.conteo }));
      setErrores((e) => {
        return sinClave(e, linea.clave);
      });
      setGuardados((g) => ({ ...g, [linea.clave]: "guardado", [clave]: "guardado" }));
      // Si mientras tanto nadie siguió escribiendo en esta línea, lo escrito ya es lo guardado.
      setBorradores((bs) => {
        const ahora = bs[linea.clave];
        if (ahora && ahora !== b) return bs;
        return sinClave(bs, linea.clave);
      });
      if (guardado.pisaste) avisar.aviso(textoPisaste(guardado.pisaste, guardado.conteo, vistas));
      if (subio) avisar.aviso(`Separaste más de lo que contaste: el conteo pasó a ${contadas}`);
      return guardado.conteo;
    },
    [detalle.id, responsable],
  );
  const guardar = useCallback(
    (...args: Parameters<typeof guardarYa>): Promise<ConteoDeLinea | null> => {
      const clave = args[0].clave;
      const antes = colas.current.get(clave);
      const turno: Promise<ConteoDeLinea | null> = antes ? antes.then(() => guardarYa(...args)) : guardarYa(...args);
      // relleno-a-proposito: la cola solo espera su turno; el error de cada guardado ya lo dice `guardarYa` en su línea
      const espera = turno.catch(() => null);
      colas.current.set(clave, espera);
      void espera.then(() => {
        if (colas.current.get(clave) === espera) colas.current.delete(clave);
      });
      return turno;
    },
    [guardarYa],
  );

  /**
   * Una prenda de la línea entró al stock: la pantalla lo sabe en el acto, sin esperar la relectura (`conteoTrasLlevar` dice por qué). Con
   * un reintento que la base ya tenía (`repetido`) no se toca nada: manda la relectura.
   */
  const anotarSalida = useCallback((clave: string, productoId: string, unidades: number, tandas: number) => {
    const conocida = conocidos.current?.conteos.find((c) => claveDe(c) === clave);
    const despues = conocida ? conteoTrasLlevar(conocida, productoId, unidades, tandas) : null;
    if (!despues) return;
    misVersiones.current.set(clave, Math.max(misVersiones.current.get(clave) ?? 0, despues.version));
    // También en lo conocido, ya: un guardado que salga antes del próximo dibujo tiene que ver lo que entró.
    if (conocidos.current) conocidos.current = conLoMasNuevo(conocidos.current, { [clave]: despues });
    setLocales((l) => ({ ...l, [clave]: despues }));
  }, []);

  /**
   * «Editar» con otra categoría o marca (Felipe 2026-12-21): la base pasa el modelo de línea en una transacción (`mover_modelo_al_contar`). Mientras
   * algo contado espera su guardado no se mueve nada: la base movería sobre un número viejo y ese guardado, al llegar, devolvería el modelo a su
   * línea. Devuelve el error en palabras, o la línea adonde llegó.
   */
  const moverModelo = useCallback(
    async (m: { linea: LineaParaContar; nombre: string; nombreNuevo: string; nota: string | null; categoriaId: string; marcaId: string | null }): Promise<{ error: string | null; destino: ClaveLinea | null }> => {
      if (Object.keys(borradores).length > 0) {
        return { error: "Lo último que contaste todavía no se guardó: espera un segundo (o toca «Reintentar») y vuelve a guardar.", destino: null };
      }
      const { movido, error } = await moverModeloAlContar(argsMoverModelo({ despachoId: detalle.id, ...m }), responsable.firma());
      responsable.despues(error);
      if (error || !movido) return { error: mensajeAlGuardar(error, "pasar el modelo").replace("«Responsable»", "«Quién cuenta»"), destino: null };
      const origen = claveDe(movido.origen);
      const destino = claveDe(movido.destino);
      recordarConteos(detalle.id, [movido.origen, movido.destino]);
      setLocales((l) => ({ ...l, [origen]: movido.origen, [destino]: movido.destino }));
      setGuardados((g) => ({ ...g, [origen]: "guardado", [destino]: "guardado" }));
      return { error: null, destino };
    },
    [borradores, detalle.id, responsable],
  );

  // El costo escrito al crear una prenda va al envío (ADR-0737): lo leen «Llevar al stock» y el cierre, en este aparato o en otro. Si la línea todavía
  // no llegó a la base, o la base no responde, queda anotado en este aparato, como antes, y el cierre de aquí lo trae.
  const anotarCostoDePrenda = useCallback(
    async (claveLinea: string, productoId: string, costoTexto: string) => {
      const enElAparato = () => anotarCostoParaElCierre(detalle.id, base?.cierres.length ?? 0, claveLinea, productoId, costoTexto);
      const linea = lineas.find((l) => l.clave === claveLinea);
      const valor = leerCostoCierre(costoTexto).valor;
      const args = linea && valor != null ? argsAnotarCosto({ despachoId: detalle.id, linea, productoId, costo: valor }) : null;
      if (!args) {
        enElAparato();
        return;
      }
      const { anotado, error } = await anotarCosto(args, responsable.firma());
      responsable.despues(error);
      if (error || !anotado) {
        enElAparato();
        avisar.aviso("El costo no llegó al envío: quedó guardado solo en este aparato");
        return;
      }
      setCostosAnotados((a) => ({ ...a, [claveLinea]: anotado }));
    },
    [detalle.id, base?.cierres.length, lineas, responsable],
  );

  /** Cambia lo escrito en una línea y lo guarda solo, al dejar de tocar. */
  const escribir = useCallback(
    (linea: LineaParaContar, cambio: Partial<Borrador>) => {
      const actual: Borrador = borradores[linea.clave] ?? { contadas: linea.conteo?.contadas ?? 0, separado: linea.conteo?.separado ?? { prendas: [], nuevas: [] }, enStock: linea.conteo?.enStock ?? 0 };
      const b: Borrador = { ...actual, ...cambio };
      setBorradores((bs) => ({ ...bs, [linea.clave]: b }));
      setGuardados((g) => ({ ...g, [linea.clave]: "guardando" }));
      const viejo = temporizadores.current.get(linea.clave);
      if (viejo) clearTimeout(viejo);
      temporizadores.current.set(
        linea.clave,
        setTimeout(() => {
          temporizadores.current.delete(linea.clave);
          void guardar(linea, b);
        }, ESPERA_GUARDAR_MS),
      );
    },
    [borradores, guardar],
  );

  // Al irse de la pantalla, lo que esperaba su turno se guarda ya.
  useEffect(() => {
    const ts = temporizadores.current;
    return () => ts.forEach((t) => clearTimeout(t));
  }, []);

  const pendientesDeGuardar = Object.keys(borradores).length > 0;
  // «En vuelo» y «falló» son dos cosas (auditoría 2026-11-12): un borrador cuyo guardado falló sigue en `borradores` para reintentar, pero ya no viaja. Contarlo
  // como «se está guardando» dejaba «Llevar al stock» apagado para siempre con un «Guardando…» falso y la salida pidiendo «espera un segundo».
  const enVuelo = Object.keys(borradores).some((k) => !errores[k]);
  const noSeGuardo = Object.keys(borradores).some((k) => !!errores[k]);
  // Lo repartido que todavía no cuadra espera en la pantalla: la base solo guarda tallas que suman lo contado.
  const tablaSinCuadrar = Object.entries(tablas).some(([clave, t]) => t.sinGuardar && modos[clave] !== "despues");
  // Contar se guarda solo, y cada guardado pone y retira la guardia de «salir sin guardar». Que eso no mueva la página (quien tocaba «+» y bajaba a las
  // tallas antes de que guardara la veía saltar hacia arriba) lo resuelve la propia guardia desde el 2026-11-11: `lib/salida-sin-guardar.ts`.
  const avisoSalida = useSalidaSinGuardar(
    pendientesDeGuardar || tablaSinCuadrar,
    enVuelo
      ? "Lo último que contaste todavía se está guardando. Espera un segundo: si sales ahora, ese número se pierde (lo demás ya quedó guardado)."
      : noSeGuardo
        ? "Lo último que contaste no se guardó (¿se cortó la conexión?). Si sales ahora, ese número se pierde: toca «Reintentar» antes de salir (lo demás ya quedó guardado)."
        : "Tienes tallas y colores sin cuadrar con lo contado. Si sales ahora, lo que repartiste se pierde (lo contado ya quedó guardado).",
  );

  /** Vuelve a mandar lo que no se pudo guardar: al tocar «Volver a guardar» y al volver la conexión. */
  const lineasConError = lineas.filter((l) => errores[l.clave] && borradores[l.clave]);
  const reintentar = useRef<() => void>(() => {});
  useEffect(() => {
    reintentar.current = () => {
      for (const l of lineasConError) void guardar(l, borradores[l.clave]);
    };
  });
  useEffect(() => {
    const alVolver = () => reintentar.current();
    window.addEventListener("online", alVolver);
    return () => window.removeEventListener("online", alVolver);
  }, []);

  /** Vuelve a leer lo contado (después de cerrar, reabrir o «Hacer ahora») y la página. Responde `false` si lo contado no se pudo leer. */
  const releer = useCallback(async () => {
    const { conteos: c } = await leerConteos(detalle.id);
    if (c) {
      recordarConteos(detalle.id, c.conteos);
      setReleidos(c);
      setLocales((l) => loQueLaLecturaNoTrae(l, c.conteos));
    }
    router.refresh();
    return !!c;
  }, [detalle.id, router]);
  useEffect(() => {
    releerLoContado.current = releer;
  }, [releer]);

  /** Sube la foto de un papel que llegó sin ella y se la pone a la compra. Devuelve por qué no se pudo, o `null` si quedó. */
  const subirFotoDelPapel = useCallback(
    async (papelId: string, archivo: File): Promise<string | null> => {
      const subida = await subirFotoPapel(archivo);
      if (!subida.ruta) return subida.motivo ?? "No se pudo subir la foto.";
      const { error } = await agregarFotoPapel({ p_despacho_id: detalle.id, p_papel_id: papelId, p_foto_ruta: subida.ruta }, responsable.firma());
      responsable.despues(error);
      if (error) return mensajeAlGuardar(error, "subir la foto del papel");
      avisar.exito("Subiste la foto del papel");
      router.refresh();
      return null;
    },
    [detalle.id, responsable, router],
  );

  // Cerrar cambia la VISTA (de contar a «cerrado»): se suelta <PaginaEstable> (ADR-0185) y la vista va arriba.
  const [recienCerrado, setRecienCerrado] = useState(false);
  useLayoutEffect(() => {
    if (!recienCerrado) return;
    soltarPaginaEstable();
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [recienCerrado]);

  const origen = origenDelEnvio(detalle) || (sinAviso ? `Sin aviso · ${base?.proveedores[0]?.nombre ?? ""}` : "");
  const conPapel = papeles.length > 0 && (porRecibir || estado === "cerrado") && !otraSede && !noLoRecibe;
  const reabierto = estado === "abierto" && (base?.cierres.length ?? 0) > 0;
  // Cancelar la recepción (ADR-0605): un envío sin aviso, abierto y sin nada en el stock (también reabierto: lo que frena es el stock). Uno de Compras o uno cerrado no lo ofrecen.
  const sePuedeCancelar = estado === "abierto" && sinAviso && lineas.every((l) => (l.conteo?.enStock ?? 0) === 0) && !otraSede && !noLoRecibe;
  // Corregir de quién llegó: sin aviso, ya con proveedor, y solo quien ve el dinero de Compras.
  // Corregir es para un envío de UN proveedor (Felipe 2026-11-07): con varios, cada marca ya tiene el suyo y no hay un «proveedor del envío» que cambiar.
  const proveedorActual = sinAviso && base?.proveedores.length === 1 ? base.proveedores[0] : null;
  const sePuedeCorregirProveedor = !!proveedorActual && veDinero && (estado === "abierto" || estado === "cerrado") && !otraSede && !noLoRecibe;
  // El costo de lo que se recibe lo pone quien recibe, también una terminal (Felipe 2026-11-07: «el costo y el precio siempre deben salir juntos, incluso en las
  // cuentas de terminales»; 20261107194000). Las piezas de abajo lo reciben como `veDinero`, que ahí solo decide el costo; «Corregir proveedor», arriba, sigue
  // siendo de quien ve el dinero de Compras.
  const poneCosto = true;
  const accionesDelEnvio = [
    ...(sePuedeCorregirProveedor ? [{ clave: "proveedor", etiqueta: "Corregir el proveedor", icono: <Truck aria-hidden className="h-4 w-4" />, onSelect: () => setCorrigiendo(true) }] : []),
    ...(sePuedeCancelar ? [{ clave: "cancelar", etiqueta: "Anular el envío", icono: <Ban aria-hidden className="h-4 w-4" />, peligro: true, onSelect: () => setCancelando(true) }] : []),
  ];
  // En la mesa, las fotos van en el «⋯» del envío; en camino, en la cabecera.
  const contando = estado === "abierto";
  // La frase de la maqueta, la misma en los tres pasos.
  const frase =
    estado === "anulado"
      ? "Este envío se anuló: ya no llega."
      : otraSede || noLoRecibe
        ? `${origen}. Se recibe en ${detalle.sede?.nombre ?? "su sede"}.`
        : "Abre un fardo y cuenta cuántas llegaron de cada modelo. Elige la categoría en la lista y toca el modelo que tienes en la mano.";
  // La cabecera de la maqueta A: el nombre del módulo, la frase y, a la derecha, en qué está el envío. Lo que se lleva contado va en el resumen.
  const insignia = insigniaDelEnvio(estado, 0);
  // El Trayecto (rediseño «B», Felipe 2026-10-29) reemplaza al chip de estado; un envío anulado no tiene camino y sigue con su chip.
  const etapaDelCamino = etapaDelEnvio(estado, { pendientes: 0, contadas: undefined, dijeron: cifras.dijeron });
  const etapa = etapaDelCamino && contando ? { ...etapaDelCamino, detalle: null } : etapaDelCamino;

  // Mientras se recibe y ya cerrado, la cabecera es la del envío (`CabeceraDeLaMesa`, ADR-0781), en una sola fila: la del módulo, su frase y el trayecto le quitaban a
  // las tallas un tercio de la pantalla. En camino, anulado o de otra sede sigue la de siempre.
  const enLaMesa = (contando || estado === "cerrado") && !otraSede && !noLoRecibe;
  // ADR-0752: solo lo que habrá que elegir al cerrar. Lo que la base ya sabe de quién es, y lo sin marca (lo completa Compras), no se avisa. Va en la línea del número,
  // que no cambia de alto: como franja aparte, aparecía al primer «+» y bajaba la tabla bajo el dedo (prueba ciega, 2026-12-30).
  const faltaProveedor = contando && sinAviso && deQuienLlego(lineas, {}, base?.sugeridos).some((f) => f.marca && !f.proveedor);
  const cabecera = {
    fecha: detalle.abiertoEn ? diaLima(detalle.abiertoEn) : null,
    datos: [detalle.numero, ...(faltaProveedor ? ["Sin proveedor"] : origen.split(" · "))].filter(Boolean),
    acciones: accionesDelEnvio,
  };

  return (
    <div className="space-y-6">
      {!enLaMesa && <EncabezadoPagina sede={sedeActual.etiqueta} titulo="Recibir mercadería"
        subtitulo={frase}
        detalle={detalle.numero}
        volver={<Volver href="/recibir" a="Recibir mercadería" />}
      >
        {/* En la fila del título, para no gastar una fila propia (Felipe 2026-11-02): en qué va el envío, con sus cinco paradas, y las fotos si no están en el resumen. */}
        <div
          className={`anim-sube flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-3 sm:justify-end ${etapa ? (conPapel ? "grow basis-[29.5rem]" : "grow basis-[20rem] sm:max-w-[28rem]") : ""}`}
          style={{ "--i": 1 } as React.CSSProperties}
        >
          {conPapel && <BotonDeLosPapeles papeles={papeles} alSubirFoto={subirFotoDelPapel} />}
          {etapa ? (
            // Con el botón al lado, el Trayecto toma lo que quede: bajo 22 rem sus nombres se tocan en la última etapa.
            <div className={conPapel ? "min-w-[min(20rem,100%)] max-w-[28rem] flex-1" : accionesDelEnvio.length > 0 ? "min-w-[min(18rem,100%)] flex-1" : "w-full"}>
              <div className="rc-tray-cabecera">
                <Trayecto etapa={etapa} />
              </div>
            </div>
          ) : (
            <Chip tono={insignia.tono}>{insignia.texto}</Chip>
          )}
          {/* Cancelar es raro y no se deshace: va a la derecha de la cabecera, como un «⋯» (no un «Más» suelto bajo el título), y su lista se abre bajo el botón. */}
          {accionesDelEnvio.length > 0 && <MenuAcciones etiqueta="Más acciones de este envío" guia="recepcion.cancelar" redondo items={accionesDelEnvio} />}
        </div>
      </EncabezadoPagina>}

      {estado === "anulado" && (
        <Aviso tono="atencion" titulo="Este envío se anuló: ya no llega">
          {detalle.motivoAnulacion ? `Motivo: ${detalle.motivoAnulacion}.` : "Quien compró lo anuló antes de que llegara."} Si la mercadería igual está en la tienda, recíbela sin aviso desde Recibir mercadería.
        </Aviso>
      )}

      {(otraSede || noLoRecibe) && (
        <>
          {otraSede ? (
            <Aviso tono="atencion" guia="recepcion.otra-sede" titulo={`Este envío va a ${detalle.sede?.nombre ?? "otra sede"}`}>
              Se cuenta y se cierra desde esa sede: cámbiala arriba, en la cabecera.
            </Aviso>
          ) : (
            <Aviso tono="atencion" guia="recepcion.quien-compro" titulo={TEXTO_LA_RECIBE_OTRA}>
              Quien hace una orden no la cuenta ni la cierra, ni siquiera un líder (solo un Admin recibe lo que él mismo compró): contar es certificar lo que llegó.
              Pídele a otra persona de la tienda que lo haga.
            </Aviso>
          )}
          {detalle.lineas.length > 0 && (
            <section className="card-cayla space-y-3 p-4 sm:p-5" aria-label="Lo que trae">
              <TituloSeccion>Lo que trae</TituloSeccion>
              <LoQueTrae detalle={detalle} />
            </section>
          )}
        </>
      )}

      {/* ADR-0517: un Admin sí recibe lo que él mismo compró. Antes de contar se le avisa; ya cerrado, lo dice el envío (`EnvioCerrado`).
          Mientras cuenta (ADR-0699, Felipe 2026-11-24) no ocupa una franja: va detrás del «?» de la chapa «Admin · queda a tu nombre». */}
      {estado === "en_camino" && !otraSede && !noLoRecibe && detalle.comproQuienMira && (
        <Aviso tono="info" titulo={TEXTO_COMPRASTE_Y_LO_RECIBES}>
          Al cerrar el conteo queda anotado que lo recibió quien hizo la compra, y quien revise las compras lo verá.
        </Aviso>
      )}

      {estado === "en_camino" && !otraSede && !noLoRecibe && (
        <EmpezarARecibir
          detalle={detalle}
          sede={sedeActual.etiqueta}
          responsable={responsable}
          porCategoria
          onAbierto={(r) => {
            setApertura(r ?? { despachoId: detalle.id, numero: detalle.numero, estado: "abierto", version: null });
            router.refresh();
          }}
        />
      )}

      {enLaMesa && contando && (
        <ContarEnvio
          veDinero={poneCosto}
          soloSede={soloSede}
          veExistencias={veExistencias}
          esperandoGuardar={enVuelo}
          onSalida={releer}
          onLlevado={anotarSalida}
          cabecera={cabecera}
          detalle={detalle}
          lineas={lineas}
          conteos={conteos}
          sinAviso={sinAviso}
          reabierto={reabierto}
          catalogo={catalogoVivo}
          responsable={responsable}
          guardados={guardados}
          errores={errores}
          prendas={prendas}
          papeles={conPapel ? papeles : []}
          alSubirFoto={subirFotoDelPapel}
          onPrendaVista={recordarPrenda}
          proveedoresDirectorio={proveedoresVivos}
          onProveedorNuevo={sumarProveedor}
          onMarcaNueva={sumarMarca}
          onColorNuevo={sumarColor}
          onOfrecido={sumarOfrecido}
          onCostoDePrenda={(claveLinea, productoId, costoTexto) => void anotarCostoDePrenda(claveLinea, productoId, costoTexto)}
          costoAnotado={(claveLinea, productoId) => costoAnotadoDePrenda(detalle.id, base?.cierres.length ?? 0, claveLinea, productoId)}
          fotosDelConteo={fotosDelConteo}
          onEscribir={escribir}
          sinGuardar={lineasConError.length}
          onReintentar={() => reintentar.current()}
          modos={modos}
          onModos={setModos}
          tablas={tablas}
          onTablas={setTablas}
          onMover={moverModelo}
          onAgregar={async (nuevo) => {
            const linea: LineaParaContar = { clave: "extra:0", linea: null, conteo: null, categoria: null, marca: null, proveedor: null, dijeron: null };
            const { separado, ...donde } = nuevo;
            const c = await guardar(linea, { contadas: separado ? totalSeparado(separado) : 0, separado: separado ?? { prendas: [], nuevas: [] } }, donde);
            return c ? claveDe(c) : null;
          }}
          cierre={(p) => (
            <CerrarElEnvioBajoDemanda
              {...p}
              alFallar={p.onClose}
              detalle={detalle}
              version={version}
              lineas={lineas}
              sinAviso={sinAviso}
              reabierto={reabierto}
              generacion={base?.cierres.length ?? 0}
              responsable={responsable}
              sugeridos={base?.sugeridos}
              proveedores={proveedoresVivos}
              onProveedorNuevo={sumarProveedor}
              esperandoGuardar={enVuelo}
              sinGuardar={lineasConError.length}
              onReintentar={() => reintentar.current()}
              ponerEnCero={async (l) => {
                let motivo: string | null = null;
                const conteo = await guardar(l, { contadas: 0, separado: { prendas: [], nuevas: [] } }, undefined, (m) => (motivo = m));
                return { conteo, motivo };
              }}
              onConteoCambiado={() => void releer()}
              onCerrado={() => {
                setRecienCerrado(true);
                void avisoSalida.retirarYa().then(() => releer());
              }}
            />
          )}
        />
      )}

      {estado === "cerrado" && (
        <EnvioCerrado
          cabecera={cabecera}
          papeles={conPapel ? papeles : []}
          alSubirFoto={subirFotoDelPapel}
          recienCerrado={recienCerrado}
          detalle={detalle}
          lineas={lineas}
          conteos={conteos}
          catalogo={catalogoVivo}
          lotes={lotes}
          veExistencias={veExistencias}
          responsable={responsable}
          prendas={prendas}
          soloSede={soloSede}
          sinAviso={sinAviso}
          onPrendaVista={recordarPrenda}
          onCambio={() => void releer()}
          onReabierto={() => void releer()}
        />
      )}

      {avisoSalida.aviso}
      {corrigiendo && proveedorActual && (
        <CorregirProveedor
          detalle={detalle}
          actual={proveedorActual}
          proveedores={proveedoresVivos}
          responsable={responsable}
          onCorregido={() => {
            setCorrigiendo(false);
            router.refresh();
            void releer();
          }}
          onCerrar={() => setCorrigiendo(false)}
        />
      )}
      {cancelando && (
        <CancelarRecepcion
          detalle={{ ...detalle, version }}
          contadas={cifras.contadas}
          responsable={responsable}
          onCambio={() => void releer()}
          onCancelado={() => {
            setCancelando(false);
            router.push("/recibir");
          }}
          onCerrar={() => setCancelando(false)}
        />
      )}
    </div>
  );
}
