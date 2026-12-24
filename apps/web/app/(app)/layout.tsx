import { cookies } from "next/headers";
import { COOKIE_LATERAL, COOKIE_LATERAL_PLEGADO } from "@/lib/lateral-cookie";
import { puede, requirePersonaActualV2 } from "@/lib/persona-actual";
import { getSedesActivas } from "@/lib/ubicaciones";
import { getNumeroDelMenuTraslados } from "@/lib/traslados";
import { getPedidosWebPorConfirmar } from "@/lib/pedidos-web";
import { AppShell } from "@/components/AppShell";
import { SedeActivaProveedor } from "@/components/SedeActiva";
import { ColasSinConexion } from "@/components/ColasSinConexion";
import { PreciosEnVivo } from "@/components/PreciosEnVivo";
import { AvisoDeGuias } from "@/components/guia-remision/AvisoDeGuias";
import { RefrescoTrasCorte } from "@/components/RefrescoTrasCorte";
import { ContextoDeErrores } from "@/components/ContextoDeErrores";
import { SinConexion } from "@/components/SinConexion";
import { VersionNueva } from "@/components/VersionNueva";
import { EstacionDeImpresion } from "@/components/impresion/EstacionDeImpresion";
import { EstacionDeEtiquetas } from "@/components/impresion/EstacionDeEtiquetas";
import { CronometroDelClic } from "@/components/CronometroDelClic";
import { RecordatorioCierreCaja } from "@/components/RecordatorioCierreCaja";
import { EsperaAlVelo } from "@/components/login/EntradaColibri";
import { getRecordatorioCierre, recibeRecordatorioCierre } from "@/lib/recordatorio-cierre";
import { getAsistenteEncendido } from "@/lib/asistente/sedes-servidor";
import { indiceDeGuias } from "@/lib/guias/titulos";
import { getReglasParaLasHojas } from "@/lib/reglas-de-precio-datos";
import { ReglasDePrecioProveedor } from "@/components/ReglasDePrecio";

// Fase UI 1 (2026-09-11): usa la persona V2 (`ubicacion_id`), no la V1
// (`sede_id`). Fase 2 (2026-09-13): el selector de ubicación del líder ya
// no está pendiente — trae la lista completa solo cuando hace falta
// (`puedeCambiarUbicacion`), para no pedirle nada extra a un integrante.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const persona = await requirePersonaActualV2();
  // El contador de «Traslados» del menú (2026-09-18): en paralelo con la lista de ubicaciones, y
  // total (nunca lanza) — este layout no tiene `error.tsx` propio, así que una excepción acá
  // dejaría sin pantalla a toda la app por un número.
  // ADR-0275: quien ve CAYLA Global sin ser líder también tiene selector, con su propia sede y la vista global.
  // El recordatorio de cierre de caja (ADR-0305): total como el contador, solo para quien puede cerrar la caja de una tienda.
  const recibeRecordatorio = recibeRecordatorioCierre(persona);
  // «Pedidos web N» (ADR-0408, act. 8): los que esperan confirmación en la tienda activa. Solo a quien ve el módulo y parado en una
  // tienda (la función igual responde nada sin el módulo); total como el de Traslados.
  const vePedidosWeb = persona.ubicacionTipo === "tienda" && persona.modulos.some((m) => m.clave === "pedidos_web");
  // «Pregúntale a CAYLA» (ADR-0536, act. 8): el botón sale solo en las sedes con el asistente encendido (en CAYLA Global, si alguna lo
  // tiene). Total como el contador: sin respuesta, sale apagado.
  // Las reglas del precio sugerido (ADR-0700): base y puntos de las casillas, para toda hoja que fija un precio. Total como el contador:
  // sin respuesta, la de fábrica.
  // Las sedes del selector salen del vocabulario guardado (ADR-0765), sin su cierre de hoy: el selector no lo usa, y el horario es otra
  // consulta en cada pantalla. Quien sí lo necesita (el recordatorio de cierre, más abajo) lo pide con `getUbicaciones()`.
  const [todasLasUbicaciones, trasladosPorAtender, recordatorioCierre, pedidosWebPorConfirmar, asistenteEncendido, reglasDePrecio] = await Promise.all([
    persona.puedeCambiarUbicacion || persona.puedeVerGlobal ? getSedesActivas() : Promise.resolve([]),
    getNumeroDelMenuTraslados(persona.ubicacionId, puede(persona, "ajustarInventario")),
    recibeRecordatorio ? getRecordatorioCierre(persona) : Promise.resolve(null),
    vePedidosWeb ? getPedidosWebPorConfirmar(persona.ubicacionId) : Promise.resolve(null),
    getAsistenteEncendido(persona.vista === "global" ? null : persona.ubicacionId),
    getReglasParaLasHojas(),
  ]);

  const ubicaciones = persona.puedeCambiarUbicacion ? todasLasUbicaciones : todasLasUbicaciones.filter((u) => u.id === persona.ubicacionId);

  // El lateral plegado (2026-09-19) se lee acá y no en el cliente: así la primera pintura ya sale
  // con el ancho que la persona dejó, sin el salto de 17rem a 4.75rem que daría localStorage.
  const lateralPlegado = (await cookies()).get(COOKIE_LATERAL)?.value === COOKIE_LATERAL_PLEGADO;

  return (
    <AppShell
      persona={{
        nombre: persona.nombre,
        personaId: persona.personaId,
        rol: persona.rol,
        ubicacionId: persona.ubicacionId,
        ubicacionEtiqueta: persona.ubicacionEtiqueta,
        ubicacionTipo: persona.ubicacionTipo,
        puedeCambiarUbicacion: persona.puedeCambiarUbicacion,
        puedeVerGlobal: persona.puedeVerGlobal,
        vista: persona.vista,
        terminal: persona.terminal,
        permisos: persona.permisos,
        modulos: persona.modulos.map((m) => m.clave),
      }}
      ubicaciones={ubicaciones}
      trasladosPorAtender={trasladosPorAtender}
      pedidosWebPorConfirmar={pedidosWebPorConfirmar}
      asistenteEncendido={asistenteEncendido}
      lateralPlegado={lateralPlegado}
      // Lo justo de cada guía (sin sus pasos): el texto de todas baja recién cuando alguien va a ver una demo (ADR-0674 act. h).
      guias={indiceDeGuias()}
    >
      {/* Recién iniciada la sesión, la app espera a que el velo del colibrí tape la pantalla para mostrarse (Felipe 2026-10-13, «se ve el inicio»).
          Va fuera de todo `loading.tsx` (ninguno la envuelve), así mientras tanto queda el login a la vista. Fuera de esa entrada no hace nada. */}
      <EsperaAlVelo />
      {/* Quién y dónde, para el aviso a Felipe cuando una pantalla se cae (ADR-0424): el id de la cuenta, la sede y el rol, sin nombres. */}
      <ContextoDeErrores cuenta={persona.personaId} sede={persona.ubicacionEtiqueta} rol={persona.rol} />
      {/* La sede activa y quién inició sesión, para el combo «Responsable» (ADR-0161, A11), sin pasarlas por props a cada pantalla. */}
      <SedeActivaProveedor
        ubicacionId={persona.ubicacionId}
        etiqueta={persona.ubicacionEtiqueta}
        personaSesionId={persona.personaId}
        esAdmin={persona.esAdmin}
        nombreSesion={persona.nombre}
        firmaRespaldo={persona.firmaRespaldo}
      >
        {/* Service worker, copias por persona y aviso «sin conexión / copia guardada» (ADR-0210). `generadoEn` sella
            esta carga: en una copia servida sin red, es la hora de la copia. */}
        <SinConexion cuenta={persona.personaId ?? `terminal:${persona.nombre}`} generadoEn={new Date().toISOString()} />
        {/* «Hay una versión nueva de CAYLA» (ADR-0422): quien tiene el ERP abierto desde antes de la última publicación lo sabe y actualiza cuando termina. */}
        <VersionNueva />
        {/* El cronómetro del clic (ADR-0654): cuánto tarda en llegar cada pantalla, por sede, a los registros del servidor. No dibuja nada. */}
        <CronometroDelClic sedeId={persona.vista === "global" ? "global" : persona.ubicacionId} />
        <ReglasDePrecioProveedor valor={reglasDePrecio}>{children}</ReglasDePrecioProveedor>
        {/* Sube lo guardado sin conexión (ADR-0210) desde cualquier pantalla. */}
        <ColasSinConexion />
        {/* Precio o campaña cambiados desde otra pestaña o caja: la pantalla abierta se pone al día sola (2026-10-08). */}
        <PreciosEnVivo ubicacionId={persona.ubicacionId} />
        {/* «SUNAT aceptó la guía T002-3», con su PDF, en la pantalla en la que estés: SUNAT contesta minutos después de emitirla. */}
        <AvisoDeGuias />
        {/* Un guardado que se quedó sin respuesta (ADR-0410): la pantalla se vuelve a leer sola cuando la base responda (ADR-0411). */}
        <RefrescoTrasCorte />
        {/* La estación de la caja: en «CAYLA Caja», imprime las boletas que se venden en el piso (migración 20261116204000). */}
        <EstacionDeImpresion />
        {/* La estación de etiquetas: donde la Brother imprime sin cuadro, saca las tandas que el celular pidió al almacén (migración 20261221215000). */}
        <EstacionDeEtiquetas />
        {/* «Es hora de cerrar caja» (ADR-0305): desde la hora de cierre de la tienda hasta que la caja se cierra, en toda pantalla. */}
        {recibeRecordatorio && <RecordatorioCierreCaja inicial={recordatorioCierre} />}
      </SedeActivaProveedor>
    </AppShell>
  );
}
