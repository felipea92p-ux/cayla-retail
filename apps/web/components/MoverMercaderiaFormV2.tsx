"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { avisar, enfocar } from "@/components/ui/Avisos";
import { campoEtiqueta, campoTexto } from "@/components/ui/Modal";
import { Boton, Campo, CampoSelect, Desplegable } from "@/components/ui/campos";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { camposDelTraslado, idCampoLinea } from "@/lib/traslado-nuevo-guia";
import { avisoVisible, salioAlDejarlo, salioTrasCambiar } from "@/lib/validar-al-salir";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { TrasladoEnviado } from "@/components/TrasladoEnviado";
import type { DatosParaHoja } from "@/lib/guias-remision-lecturas";
import { etiquetaDePrenda, type PrendaEnviada } from "@/lib/traslados-reglas";
import { limpiarCantidad } from "@/lib/alta-producto";
import { enteroEscrito } from "@/lib/cantidad-escrita-reglas";
import { cantidadAlSalirDeLaLinea, juntarPorPrenda, prendasNoDisponibles, problemaDeCantidadDeLinea } from "@/lib/traslado-lineas-reglas";
import { CLASE_MONTO_ILEGIBLE } from "@/components/ui/CampoMonto";
import { Package } from "lucide-react";
import { Vacio } from "@/components/ui/Vacio";
import { AvisoIntentoIncierto, avisarCongelado } from "@/components/ui/AvisoIntentoIncierto";
import { useIntento } from "@/lib/useIntento";
import { avisoDeTraslado, conEnvio, huellaDe, sinEnvio, trasladosGuardados } from "@/lib/intento-reglas";
import { useEnviosEnCurso } from "@/lib/useEnviosEnCurso";
import { claveLocal, guardar, leer } from "@/lib/almacen-local";
import { hoyLima } from "@/lib/fechas-lima";
import { Aviso } from "@/components/ui/Aviso";
import { PrecioDelTallerModal } from "@/components/orden-pagina/PrecioDelTallerModal";
import {
  PISTA_SIN_PRECIO_TALLER,
  faltaPrecioDelTaller,
  modeloDelTaller,
  textoPrecioDeLinea,
  textoSinPrecioDelTaller,
  type PreciosParaEnviar,
} from "@/lib/precio-taller-reglas";

// Fase UI 1.1 (2026-09-12): sobre la RPC `transferir` de V2
// (`supabase/migrations/0003_funciones.sql:286`), pedida por Felipe tras ver
// que "+Nuevo" solo ofrecía Recepción. Mismo patrón que la puerta «Llegó mercadería» (`LlegoMercaderia.tsx`).
//
// Traslado en dos fases (2026-09-16, `iniciar_traslado`,
// `20260916150000_traslados_dos_fases.sql`): este formulario ya NO deja el
// stock listo en destino — solo lo saca del origen. El destino confirma
// después en `/inventario/traslados/[id]`, con lo que realmente llegó.
//
// El origen NO es un campo del formulario: es siempre la ubicación de quien
// está parado ahí (`fn_puede_operar_ubicacion` en el RPC lo exige igual — un
// integrante no puede mover DESDE una sede que no es la suya). El destino
// viene exclusivamente de `retail.ubicaciones` vía props — nunca texto libre
// — así que un traslado nunca puede apuntar a un lugar que no existe en la
// tabla. La cantidad de cada línea se limita al stock real que ya trajo el
// servidor: no se puede mover lo que no hay, la UI lo impide antes de que el
// RPC tenga que rechazarlo.
type VarianteConStock = {
  varianteId: string;
  sku: string;
  referencia: string;
  talla: string | null;
  color: string | null;
  cantidad: number;
};
/** `whatsapp`: el celular de WhatsApp de la sede (solo las tiendas lo tienen) para avisarle que salió una caja; null = sin chat directo. */
type Ubicacion = { id: string; nombre: string; whatsapp?: string | null };
// `cantidad` es texto, no número — mismo patrón que ya usa `ConteoPanel.tsx`
// para su campo de cantidad. Un input controlado con `value={numero}` y
// `onChange={(e) => setNumero(Number(e.target.value) || 1)}` nunca puede
// quedar vacío: `Number("") || 1` vuelve a "1" en la MISMA tecla que borra
// el campo, así que borrar para escribir un número nuevo no se podía hacer
// (bug real, reportado por Felipe 2026-09-17). Con texto libre se puede
// vaciar el campo mientras se escribe; el tope de stock se aplica recién al
// salir del campo (`normalizarCantidad`) y otra vez al enviar — nunca a
// mitad de tecla.
// `clave` no cambia al quitar las líneas de arriba: la guía de foco sigue a SU línea (su error, su luz). `salio`: ya salió de la caja de
// cantidad con algo que no es un número (ADR-0611, mejora 2: lo mal escrito se dice al salir, no a la primera letra).
type Linea = { clave: number; varianteId: string; cantidad: string; salio?: boolean };

// El formulario no decide por ti (ADR-0239, hallazgo 6): el destino y cada prenda empiezan VACÍOS, con su marcador,
// y «+ Agregar otra prenda» suma una línea vacía. Antes el destino venía puesto en el primero de la lista (el Taller)
// y cada línea nueva traía la primera prenda del catálogo: si se te olvidaba cambiarla, esa prenda viajaba.
// Enviar exige destino y prenda en cada línea; el error sale JUNTO al campo (no en una esquina) y el cursor va ahí.
const LINEA_VACIA: Omit<Linea, "clave"> = { varianteId: "", cantidad: "1" };
/** El tope de la nota: el mismo que pone la base (`traslado_nota_larga`, ADR-0401). */
const MAX_NOTA_TRASLADO = 200;
/** El «*» de lo obligatorio, como el de «Responsable» (`ComboResponsable`). */
const OBLIGATORIO = (
  <span className="text-rojo" aria-hidden>
    {" *"}
  </span>
);
const idLinea = (i: number) => `mover-linea-${i}`;

/** Cuánto se espera el número antes de mostrar la pantalla sin él. El formulario sigue bloqueado mientras tanto (un clic
 *  de más crearía un traslado duplicado): sin tope, una red que se cuelga lo dejaría en «Enviando…» con el traslado ya
 *  guardado, y la persona, creyendo que falló, lo enviaría otra vez. */
const ESPERA_MAXIMA_DEL_NUMERO_MS = 2000;

/** El número corrido del traslado recién creado («Traslado 12»). La RPC devuelve solo el id. Es una lectura que no abre el
 *  loader global (GET a Supabase, ADR-0149). Si falla o tarda más del tope, `null`: el traslado YA está guardado, solo se
 *  pierde el número en pantalla. */
async function leerNumeroDelTraslado(supabase: ReturnType<typeof createClient>, id: string): Promise<number | null> {
  const lectura = (async () => {
    try {
      const { data } = await supabase.from("transferencias").select("numero").eq("id", id).maybeSingle();
      return typeof data?.numero === "number" ? data.numero : null;
    } catch {
      // relleno-a-proposito: el traslado ya está guardado: sin esta lectura solo se pierde el número en pantalla.
      return null;
    }
  })();
  const tope = new Promise<null>((resolver) => setTimeout(() => resolver(null), ESPERA_MAXIMA_DEL_NUMERO_MS));
  return Promise.race([lectura, tope]);
}

export function MoverMercaderiaFormV2({
  origenId,
  origenEtiqueta,
  destinos,
  variantes,
  destinoInicialId,
  lineaInicial,
  lineasIniciales,
  preciosTaller = null,
  paraGuia = null,
}: {
  origenId: string;
  origenEtiqueta: string;
  destinos: Ubicacion[];
  variantes: VarianteConStock[];
  /** Prellenado desde una sugerencia de Resumen (ADR-0101). La página ya
   *  validó que el destino existe y que la variante tiene stock movible en
   *  el origen; acá solo se usa como valor inicial — el usuario sigue
   *  decidiendo todo antes de enviar. */
  destinoInicialId?: string;
  lineaInicial?: { varianteId: string; cantidad: number };
  /** Varias líneas prellenadas (Producción, ADR-0133 F8): la página ya descartó lo que no tiene stock movible y topó cada cantidad. Si viene con datos, manda sobre `lineaInicial`. */
  lineasIniciales?: { varianteId: string; cantidad: number }[];
  /** Desde el Taller (ADR-0733, actividad 2): qué modelos del almacén tienen precio del Taller. La línea de uno que no lo tiene lo avisa con
   *  «Poner precio» y la caja no sale hasta ponerlo. `null` (otra sede, o no se pudo leer): no se avisa nada y la base frena igual. */
  preciosTaller?: PreciosParaEnviar | null;
  /** Lo que la hoja de la guía de remisión necesita: con él, al enviar se abre sola (ADR-0748). */
  paraGuia?: (DatosParaHoja & { hoy: string }) | null;
}) {
  const router = useRouter();
  const [destinoId, setDestinoId] = useState(destinoInicialId ?? "");
  const [nota, setNota] = useState("");
  const [etaLocal, setEtaLocal] = useState("");
  const [lineas, setLineas] = useState<Linea[]>(() =>
    (lineasIniciales && lineasIniciales.length > 0
      ? lineasIniciales.map((l) => ({ varianteId: l.varianteId, cantidad: String(Math.max(1, l.cantidad)) }))
      : [
          lineaInicial
            ? { varianteId: lineaInicial.varianteId, cantidad: String(Math.max(1, Math.min(lineaInicial.cantidad, variantes.find((v) => v.varianteId === lineaInicial.varianteId)?.cantidad ?? 1))) }
            : LINEA_VACIA,
        ]
    ).map((l, clave) => ({ ...l, clave })),
  );
  const siguienteClave = useRef(lineas.length);
  // La hoja «Precio del Taller» abierta desde una línea (la orden desde la que se fija). Al guardar, la página se vuelve a leer y la línea
  // deja de avisar sola: el aviso sale de los datos, no de un error guardado.
  const [precioDe, setPrecioDe] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [revisando, setRevisando] = useState(false);
  // Lo que se ve tras enviar: el traslado ya está guardado, con su número y su lista (`TrasladoEnviado`).
  const [ok, setOk] = useState<{ id: string | null; numero: number | null; destino: string; whatsapp: string | null; prendas: PrendaEnviada[] } | null>(null);
  // La marca del envío sigue a lo que se manda (ADR-0398/0401): dos clics o un reintento con LO MISMO no envían dos veces; si la
  // respuesta se pierde, el formulario se congela hasta reenviar lo mismo o preguntar si se guardó. Antes el token se renovaba solo
  // al guardar bien: tras una respuesta perdida, corregir a 3 y reintentar anunciaba «3 enviadas» y la base tenía las 2 del primero.
  const intento = useIntento("iniciar_traslado");
  // El traslado en curso (NAV-03): se anota antes de mandarlo y se borra al saber qué pasó. Si la página se recarga mientras se
  // envía, al volver esta pantalla le pregunta a la base por ese envío y dice si salió (antes volvía vacía y se enviaba de nuevo).
  const claveTraslado = claveLocal(origenId, "traslado-en-curso");
  // Enviar un traslado saca stock del origen: pide Responsable (ADR-0161). La lista es la de turno en el ORIGEN,
  // que es donde está parada quien envía.
  const responsable = useResponsable({ ubicacionId: origenId, etiqueta: origenEtiqueta });
  // La guía de foco (ADR-0284): qué está hecho, qué sigue y qué falta. Sale de lo MISMO que el envío ya rechazaba (`lib/traslado-nuevo-guia.ts`,
  // probado contra esas reglas): no cambia qué se puede enviar. El botón no se apaga por lo que falta: al tocarlo, cada cosa lo dice bajo ella.
  const guia = useGuiaCampos(
    camposDelTraslado({ destinoId, eta: etaLocal, hoy: hoyLima(), lineas, responsableListo: responsable.listo, responsableMotivo: responsable.motivo, preciosTaller }),
    { enModal: false },
  );

  useEnviosEnCurso({
    clave: claveTraslado,
    operacion: "iniciar_traslado",
    guardados: trasladosGuardados,
    tokenPropio: () => intento.instantanea()?.marca.token,
    avisoDe: avisoDeTraslado,
    alHecho: () => router.refresh(),
  });
  // Mientras se envía o el envío está en duda, cerrar o recargar la pestaña pregunta antes (el envío anotado igual se resuelve al
  // volver, pero quien despacha no se entera en el momento).
  useEffect(() => {
    if (!loading && !intento.incierto) return;
    const antesDeSalir = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = "";
    };
    window.addEventListener("beforeunload", antesDeSalir);
    return () => window.removeEventListener("beforeunload", antesDeSalir);
  }, [loading, intento.incierto]);

  function stockDe(varianteId: string): number {
    return variantes.find((v) => v.varianteId === varianteId)?.cantidad ?? 0;
  }

  function agregarLinea() {
    const clave = siguienteClave.current++;
    setLineas((actual) => [...actual, { ...LINEA_VACIA, clave }]);
    // La línea nueva recibe el cursor: se agregó para elegir una prenda.
    enfocar(idLinea(lineas.length));
  }

  function quitarLinea(i: number) {
    // El error de cada línea va con su `clave`: al quitar una, los de abajo suben con la suya.
    setLineas((actual) => actual.filter((_, n) => n !== i));
  }

  // El tope de una línea no es el stock total de la variante: hay que restar
  // lo que OTRAS líneas del mismo formulario ya le piden a esa misma
  // variante. Sin esto, la misma prenda con 10 unidades podía pedirse
  // 10+10 en dos líneas — `iniciar_traslado` rechaza la segunda con "Stock
  // insuficiente", pero el formulario nunca avisó por qué.
  // Desde que el combo no deja repetir una prenda entre líneas
  // (`prendasNoDisponibles`), esto solo actúa si dos líneas llegaran con la
  // misma: queda como red, para que sus cantidades sumadas no pasen del stock.
  function topeDeLinea(actual: Linea[], i: number, varianteId: string): number {
    const usadoEnOtras = actual.reduce(
      (acc, otra, m) => (m !== i && otra.varianteId === varianteId ? acc + (enteroEscrito(otra.cantidad) ?? 0) : acc),
      0
    );
    return Math.max(0, stockDe(varianteId) - usadoEnOtras);
  }

  function actualizarLinea(i: number, cambio: Partial<Omit<Linea, "clave" | "salio">>) {
    setLineas((actual) =>
      actual.map((l, n) => {
        if (n !== i) return l;
        const siguiente = { ...l, ...cambio };
        // Cambiar la CANTIDAD se deja pasar tal cual, sin tocarla — es
        // exactamente lo que el usuario está escribiendo, vacío incluido.
        // Cambiar la PRENDA sí revalida al toque: el tope cambia con ella,
        // y una cantidad que ya no cabe se recorta antes de mostrarla.
        // Lo mal escrito que ya se dijo al salir se va apenas queda bien (`salioTrasCambiar`).
        if (!("varianteId" in cambio)) return { ...siguiente, salio: salioTrasCambiar(l.salio ?? false, problemaDeCantidadDeLinea(siguiente.cantidad)) };
        const cantidad = cantidadAlSalirDeLaLinea(siguiente.cantidad, topeDeLinea(actual, i, siguiente.varianteId));
        return { ...siguiente, cantidad, salio: salioTrasCambiar(l.salio ?? false, problemaDeCantidadDeLinea(cantidad)) };
      })
    );
  }

  // Al salir del campo (no en cada tecla): recorta a un entero entre 1 y el
  // tope real. Antes vivía a mitad de tecla y por eso nunca se podía borrar
  // el campo para escribir un número nuevo — ver el comentario en `Linea`.
  function normalizarCantidad(i: number) {
    setLineas((actual) =>
      actual.map((l, n) => {
        if (n !== i) return l;
        const cantidad = cantidadAlSalirDeLaLinea(l.cantidad, topeDeLinea(actual, i, l.varianteId));
        // Si sale con algo que no es un número, recién ahora se le dice (`salioAlDejarlo`).
        return { ...l, cantidad, salio: salioAlDejarlo(problemaDeCantidadDeLinea(cantidad)) };
      })
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!responsable.listo) return;
    // Todo lo que falta se dice de una vez, cada cosa junto a su campo; el cursor va a la primera. Es la red por si se llega aquí sin pasar por
    // el botón: `<Boton confirma={guia}>` ya lo hace al tocarlo (y con Enter en un campo).
    if (!guia.revisar()) return;
    const conCantidad = lineas.map((l) => ({ ...l, cantidadNum: enteroEscrito(l.cantidad) ?? 0 }));
    // Una fila por prenda: `transferencia_items` no admite la misma `variante_id` dos veces en un traslado. El combo ya
    // no deja repetirla; esto es la red por si dos líneas llegaran con la misma (se suman, no se rechazan).
    const items = juntarPorPrenda(conCantidad);
    const sedeDestino = destinos.find((d) => d.id === destinoId);
    const destino = sedeDestino?.nombre ?? "";
    const unidades = items.reduce((acc, it) => acc + it.cantidad, 0);
    const notaLimpia = nota.trim();
    setLoading(true);

    const supabase = createClient();
    const r = await intento.enviar<string>(huellaDe({ origenId, destinoId, items, eta: etaLocal, nota: notaLimpia }), (token, senal) => {
      guardar(claveTraslado, conEnvio(trasladosGuardados(leer(claveTraslado, [])), { token, destino, prendas: unidades, enviadoEn: new Date().toISOString() }));
      return firmar(
        supabase.rpc("iniciar_traslado", {
          p_ubicacion_origen_id: origenId,
          p_ubicacion_destino_id: destinoId,
          p_items: items,
          p_fecha_estimada_llegada: new Date(etaLocal).toISOString(),
          p_nota: notaLimpia || undefined,
          p_token: token,
        }),
        responsable.firma(),
      ).abortSignal(senal);
    });
    // Otro envío ya está en camino (una ráfaga de clics): este no manda nada.
    if (r.tipo === "ocupado") return;
    if (r.tipo === "congelado") {
      setLoading(false);
      avisarCongelado(avisar);
      return;
    }
    responsable.despues(r.tipo === "error" || r.tipo === "incierto" ? r.error : null);
    // En duda: el formulario lo dice sobre el botón y se congela hasta saber qué pasó. El traslado anotado queda por resolver.
    if (r.tipo === "incierto") {
      setLoading(false);
      return;
    }
    guardar(claveTraslado, sinEnvio(trasladosGuardados(leer(claveTraslado, [])), r.token));
    if (r.tipo === "error") {
      setLoading(false);
      avisar.error(traducirError(r.error, "iniciar el traslado"));
      // La base frenó un modelo del Taller sin precio que esta pantalla no sabía (lo leyó antes, o no lo pudo leer): se vuelve a leer y la
      // línea muestra «Poner precio».
      if (r.error?.hint === PISTA_SIN_PRECIO_TALLER) router.refresh();
      return;
    }
    const id = r.tipo === "ok" ? (typeof r.data === "string" ? r.data : null) : typeof r.datos.transferencia_id === "string" ? r.datos.transferencia_id : null;
    await mostrarEnviado(id, items, destino, sedeDestino?.whatsapp ?? null, unidades);
  }

  /** Lo que se ve al saber que salió: su número, su lista y el aviso. El formulario sigue bloqueado mientras se lee el número. */
  async function mostrarEnviado(id: string | null, items: { variante_id: string; cantidad: number }[], destino: string, whatsapp: string | null, unidades: number) {
    setLoading(true);
    setOk({
      id,
      numero: id ? await leerNumeroDelTraslado(createClient(), id) : null,
      destino,
      whatsapp,
      // Lo que de verdad se guardó: una fila por prenda (`items`), no las líneas tecleadas.
      prendas: items.map((it) => {
        const v = variantes.find((x) => x.varianteId === it.variante_id);
        return { etiqueta: v ? etiquetaDePrenda(v) : "Prenda", cantidad: it.cantidad };
      }),
    });
    setLoading(false);
    avisar.exito(`${unidades} ${unidades === 1 ? "prenda enviada" : "prendas enviadas"} a ${destino}`, {
      detalle: "Salió de tu almacén ahora. Entra a la otra sede cuando la cuenten al recibirla.",
    });
    router.refresh();
  }

  /** «Revisar si se guardó»: le pregunta a la base por el envío en duda. */
  async function revisar() {
    const token = intento.instantanea()?.marca.token;
    setRevisando(true);
    const res = await intento.revisar();
    setRevisando(false);
    if (res.tipo === "sin_respuesta") {
      avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
      return;
    }
    if (token) guardar(claveTraslado, sinEnvio(trasladosGuardados(leer(claveTraslado, [])), token));
    if (res.tipo === "no_llego") {
      avisar.aviso("El traslado no se envió", { detalle: "No salió nada de tu almacén. Revisa los datos y vuelve a enviarlo." });
      return;
    }
    // Salió: lo que se ve es lo que estaba en el formulario (congelado desde el envío, así que es lo mismo que se guardó).
    const items = juntarPorPrenda(lineas.map((l) => ({ ...l, cantidadNum: enteroEscrito(l.cantidad) ?? 0 })));
    const sedeDestino = destinos.find((d) => d.id === destinoId);
    const unidades = typeof res.datos.prendas === "number" ? res.datos.prendas : items.reduce((acc, it) => acc + it.cantidad, 0);
    await mostrarEnviado(typeof res.datos.transferencia_id === "string" ? res.datos.transferencia_id : null, items, sedeDestino?.nombre ?? "", sedeDestino?.whatsapp ?? null, unidades);
  }

  if (ok) {
    return (
      <TrasladoEnviado
        id={ok.id}
        numero={ok.numero}
        origen={origenEtiqueta}
        destino={ok.destino}
        whatsappDestino={ok.whatsapp}
        prendas={ok.prendas}
        origenId={origenId}
        destinoId={destinoId}
        paraGuia={paraGuia}
        onOtro={() => {
          // El siguiente envío también empieza vacío: el destino de este no se arrastra al otro.
          setOk(null);
          setDestinoId("");
          setLineas([{ ...LINEA_VACIA, clave: siguienteClave.current++ }]);
          setNota("");
          setEtaLocal("");
        }}
      />
    );
  }

  if (variantes.length === 0) {
    return (
      <div className="card-cayla">
        <Vacio icono={<Package />} titulo="No hay prendas para mover">
          {origenEtiqueta} no tiene stock disponible para mover.
        </Vacio>
      </div>
    );
  }

  return (
    <>
    {/* `noValidate`: los avisos del navegador salen en su propio globo y su idioma; los de este formulario, junto al campo. */}
    <form onSubmit={onSubmit} noValidate className="card-cayla space-y-5 p-5">
      {/* Los campos se congelan mientras no se sabe si el traslado salió (`useIntento`): solo se puede reenviar lo mismo o revisar. */}
      <fieldset disabled={intento.incierto} className="campos-congelables min-w-0 space-y-5">
      <div data-guia="nuevo-traslado.ruta" className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className={campoEtiqueta}>Desde</span>
          <p className="w-full border-b border-tinta/10 px-1 py-2 text-sm text-tinta/75">{origenEtiqueta}</p>
        </div>
        {/* Vacío hasta que la persona elige (marcador, no una opción): ADR-0209. El id es el del disparador, para
            llevar el cursor ahí si falta. El error va en el renglón que `Campo` ya reserva: aparecer no mueve nada. */}
        <CampoGuiado id="destino" guia={guia}>
          <CampoSelect
            etiqueta="Hacia"
            ayuda={OBLIGATORIO}
            id="mover-destino"
            valor={destinoId}
            onValor={setDestinoId}
            opciones={destinos.map((d) => ({ valor: d.id, texto: d.nombre }))}
            marcador="Elige a qué sede"
            pie={guia.errorDe("destino") ?? undefined}
            tono={guia.errorDe("destino") ? "error" : "neutro"}
          />
        </CampoGuiado>
      </div>

      <div data-guia="nuevo-traslado.cuando" className="grid gap-4 sm:grid-cols-2">
        {/* Obligatoria, y ahora lo dice: su marca, el «*» y, al intentar enviar, su error en el renglón reservado (antes salía un aviso que
            empujaba todo hacia abajo). La etiqueta va por `aria-labelledby`: con `htmlFor`, el pie llevaría un id que la guía esconde. */}
        <CampoGuiado id="eta" guia={guia}>
          <Campo
            etiqueta={guia.etiqueta("eta", <>Llega aproximadamente{OBLIGATORIO}</>)}
            idEtiqueta="mover-eta-etiqueta"
            pie={guia.errorDe("eta") ?? undefined}
            tono={guia.errorDe("eta") ? "error" : "neutro"}
          >
            <input
              id="mover-eta"
              type="datetime-local"
              aria-labelledby="mover-eta-etiqueta"
              aria-required
              className={campoTexto}
              min={`${hoyLima()}T00:00`}
              value={etaLocal}
              onChange={(e) => setEtaLocal(e.target.value)}
            />
          </Campo>
        </CampoGuiado>
        <div className="space-y-1.5">
          <label className={campoEtiqueta} htmlFor="mover-nota">
            Nota (opcional)
          </label>
          <input id="mover-nota" value={nota} maxLength={MAX_NOTA_TRASLADO} onChange={(e) => setNota(e.target.value)} className={campoTexto} />
        </div>
      </div>

      <div data-guia="nuevo-traslado.prendas" className="space-y-3">
        <p className={campoEtiqueta}>Prendas que envías{OBLIGATORIO}</p>
        {lineas.map((l, i) => {
          const tope = stockDe(l.varianteId);
          const idGuia = idCampoLinea(l.clave);
          // Lo mal escrito de la cantidad se dice al salir de la caja; lo que falta, al intentar enviar (la guía, que manda).
          const malEscrita = avisoVisible(l.salio ?? false, problemaDeCantidadDeLinea(l.cantidad));
          // Desde el Taller: el precio con que sale (a quien lo ve) o el aviso de que le falta, con «Poner precio» si puede ponerlo.
          const modelo = modeloDelTaller(preciosTaller, l.varianteId);
          const sinPrecio = faltaPrecioDelTaller(preciosTaller, l.varianteId);
          const ponerPrecio = sinPrecio?.produccionId && preciosTaller?.puedeFijar ? sinPrecio.produccionId : null;
          // Si lo que falta es el precio, lo dice su aviso (con «Poner precio»), en rojo desde que se intenta enviar: no se repite en el
          // renglón del error. La guía lo cuenta como lo que falta de esta línea (`camposDelTraslado`), igual que una cantidad vacía.
          const errorGuia = guia.errorDe(idGuia);
          const faltaSoloPrecio = sinPrecio !== null && preciosTaller !== null && errorGuia === textoSinPrecioDelTaller(preciosTaller.puedeFijar);
          const error = (faltaSoloPrecio ? null : errorGuia) ?? malEscrita;
          // Una prenda va una sola vez por traslado: la que ya está en otra línea se ve, con su motivo, pero no se elige.
          const yaElegidas = prendasNoDisponibles(lineas, i);
          return (
            <CampoGuiado key={l.clave} id={idGuia} guia={guia}>
            {/* `Campo` reserva el renglón del error bajo la línea: aparecer o irse no corre las líneas de abajo. */}
            <Campo etiqueta={`Prenda ${i + 1}`} etiquetaOculta pie={error ?? undefined} tono={error ? "error" : "neutro"}>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[14rem] flex-1">
                {/* Vacía hasta que se elige (ADR-0239): el marcador lo pide. El código va al final y solo si existe —
                    sirve para buscar escribiéndolo, pero no es lo que se lee primero. */}
                <Desplegable
                  id={idLinea(i)}
                  valor={l.varianteId}
                  onValor={(v) => actualizarLinea(i, { varianteId: v })}
                  opciones={variantes.map((v) => {
                    const repetida = yaElegidas.has(v.varianteId);
                    return {
                      valor: v.varianteId,
                      texto: `${etiquetaDePrenda(v)} — hay ${v.cantidad}${repetida ? " · ya está en otra línea" : ""}${v.sku ? ` · ${v.sku}` : ""}`,
                      deshabilitada: repetida,
                    };
                  })}
                  marcador="Elige la prenda"
                  etiquetaAccesible={`Prenda ${i + 1}`}
                />
              </div>
              <input
                inputMode="numeric"
                autoComplete="off"
                aria-label="Cantidad"
                aria-invalid={malEscrita ? true : undefined}
                aria-required
                value={l.cantidad}
                onChange={(e) => actualizarLinea(i, { cantidad: limpiarCantidad(e.target.value) })}
                onBlur={() => normalizarCantidad(i)}
                className={`caja-campo-input w-20 text-center ${CLASE_MONTO_ILEGIBLE}`}
              />
              {/* «de N» y «Quitar» guardan su lugar aunque no se vean: elegir la prenda o sumar una línea no corre la fila. */}
              {/* «1 de 13, a S/ 31 cada una»: una sola frase. Separados, «de 13 S/ 31» se lee como otra cifra. */}
              <span aria-hidden={!l.varianteId || undefined} className={`min-w-[3.5rem] text-sm tabular-nums text-tenue ${l.varianteId ? "" : "invisible"}`}>
                de {tope}
                {modelo?.precio != null && `, ${textoPrecioDeLinea(modelo.precio)}`}
              </span>
              <button
                type="button"
                onClick={() => quitarLinea(i)}
                disabled={lineas.length < 2}
                aria-hidden={lineas.length < 2 || undefined}
                tabIndex={lineas.length < 2 ? -1 : undefined}
                className={`btn-cayla btn-peligro btn-chico ${lineas.length < 2 ? "invisible" : ""}`}
              >
                Quitar
              </button>
            </div>
            {sinPrecio && preciosTaller && !error && (
              <Aviso
                tono={faltaSoloPrecio ? "error" : "atencion"}
                chico
                guia="nuevo-traslado.precio-taller"
                accion={
                  ponerPrecio ? (
                    <Boton type="button" peso="fantasma" onClick={() => setPrecioDe(ponerPrecio)} className="btn-chico">
                      Poner precio
                    </Boton>
                  ) : undefined
                }
              >
                {textoSinPrecioDelTaller(preciosTaller.puedeFijar)}
              </Aviso>
            )}
            </Campo>
            </CampoGuiado>
          );
        })}
        {/* Una acción chica que agrega algo: botón chico (ADR-0358, ronda 9); el «+» lo dibuja la pieza y da su cuarto de vuelta. */}
        <Boton type="button" peso="discreto" onClick={agregarLinea} className="btn-chico self-start">
          + Agregar otra prenda
        </Boton>
      </div>

      <div data-guia="nuevo-traslado.responsable">
        <CampoGuiado id="responsable" guia={guia}>
          {/* El renglón de su error, reservado (el combo trae su propia etiqueta, visible). */}
          <Campo etiqueta="Responsable" etiquetaOculta pie={guia.errorDe("responsable") ?? undefined} tono={guia.errorDe("responsable") ? "error" : "neutro"}>
            <ComboResponsable control={responsable} deshabilitado={loading || intento.incierto} />
          </Campo>
        </CampoGuiado>
      </div>
      </fieldset>
      {intento.incierto && <AvisoIntentoIncierto onRevisar={revisar} revisando={revisando} />}
      <PieGuia guia={guia} />
      <Boton
        type="submit"
        peso="primario"
        cargando={loading}
        textoCargando="Enviando…"
        data-guia="nuevo-traslado.enviar"
        disabled={revisando}
        confirma={guia}
        title={guia.frase ?? undefined}
        className={`flex-1 ${guia.claseConfirmar}`}
      >
        {intento.incierto ? "Volver a intentar" : destinoId ? `Enviar a ${destinos.find((d) => d.id === destinoId)?.nombre ?? "…"}` : "Enviar traslado"}
      </Boton>
    </form>
    {/* Fuera del formulario: el Enter y el «Guardar» de la hoja no suben hasta el envío del traslado. Al guardar, la hoja relee la página. */}
    {precioDe && <PrecioDelTallerModal produccionId={precioDe} ubicacionId={origenId} ubicacionNombre={origenEtiqueta} onClose={() => setPrecioDe(null)} refrescarAlCerrar />}
    </>
  );
}
