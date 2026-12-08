import { CalendarClock, FileX, Shirt, Wallet } from "lucide-react";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getOpcionesNuevaOrden } from "@/lib/produccion";
import { puedeVerProduccion } from "@/lib/produccion-menu";
import { getEdicionDeTela, getOrdenProduccionPagina, sePuedeEditarLaTela } from "@/lib/orden-pagina";
import { cifrasDeLaOrden, fraseDeLaOrden, pasosAgregables, puedeCambiarQuien, puedeRegistrarQuien } from "@/lib/orden-pagina-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { getTasaDelTaller } from "@/lib/costo-con-taller";
import { getSegundasDeOrden } from "@/lib/destino-segundas";
import { hayQueLeerSegundas } from "@/lib/destino-segundas-reglas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { ResumenSede } from "@/components/ui/ResumenSede";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { Vacio } from "@/components/ui/Vacio";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { ProduccionSoloEnTaller } from "@/components/ProduccionSoloEnTaller";
import { FichaDeLaOrden } from "@/components/orden-pagina/FichaDeLaOrden";
import { RutaViva } from "@/components/orden-pagina/RutaViva";
import { TelaDeLaOrdenVista } from "@/components/orden-pagina/TelaDeLaOrdenVista";
import { CostoDeLaOrden } from "@/components/orden-pagina/CostoDeLaOrden";
import { PrecioDelTaller } from "@/components/orden-pagina/PrecioDelTaller";
import { getPrecioDelTaller } from "@/lib/precio-taller";
import { RepartoDelTaller } from "@/components/orden-pagina/RepartoDelTaller";
import { getRepartoDelTaller } from "@/lib/reparto-taller";
import { LineaDeTiempo } from "@/components/orden-pagina/LineaDeTiempo";
import { AccionesDeLaOrden } from "@/components/orden-pagina/AccionesDeLaOrden";
import { CostoPorCompletar } from "@/components/orden-pagina/CostoPorCompletar";
import { getCostoPorCompletar } from "@/lib/orden-costo-por-completar";

// Una orden de producción en su propia página (ADR-0400, actividad 3): `/produccion/ordenes/OP-000012`. Desde el 2026-10-29 es la «Ruta viva» (ADR-0570, actividad 1; versión A de
// `docs/maquetas/produccion-taller-2026-10/`, elegida por Felipe): la cabecera dice qué orden es, qué prenda y cuántas; bajo ella, la ruta con un color por paso y el paso que toca
// abierto con su botón; debajo, la tela y el costo; al costado, la ficha y la historia. Se llega desde la lista de Órdenes y se puede mandar el enlace. La puerta del módulo la pone el
// layout de `/produccion`; aquí se pide la persona para la cabecera y para saber si está parada en el Taller.
export default async function OrdenProduccionPage({ params }: { params: Promise<{ numero: string }> }) {
  const persona = await requirePersonaActualV2();
  const volver = <Volver href="/produccion/ordenes" a="Órdenes" />;
  if (!puedeVerProduccion(persona)) return <ProduccionSoloEnTaller ubicacionActual={persona.ubicacionEtiqueta} puedeCambiarUbicacion={persona.puedeCambiarUbicacion} />;
  const { numero } = await params;
  const { orden: datos, falla } = await getOrdenProduccionPagina(numero);

  if (falla || !datos) {
    return (
      <div className="space-y-6">
        <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo="Orden de producción" subtitulo="Un lote que se fabrica en el Taller." volver={volver} />
        {falla ? (
          <Aviso tono="error" titulo="No se pudo leer la orden">
            {falla}
          </Aviso>
        ) : (
          <div className="card-cayla">
            <Vacio
              icono={<FileX />}
              titulo="No encontramos esa orden"
              acciones={
                <BotonVer href="/produccion/ordenes">Ver las órdenes</BotonVer>
              }
            >
              El enlace no corresponde a ninguna orden del Taller.
            </Vacio>
          </div>
        )}
      </div>
    );
  }

  const hoy = hoyLima();
  const cifras = cifrasDeLaOrden(datos, hoy);
  // «Cambiar quién» necesita la lista de servicios con sus tarifas, y «Editar tela y avíos» lo que ya reservan las demás órdenes y el consumo del modelo; solo se pide si alguna de las dos
  // cosas se puede hacer. Es dato secundario: si no responde, la página se ve igual.
  const puedeEditarTela = sePuedeEditarLaTela(datos);
  // «Agregar un paso» también la usa (quién lo hace, a quién y a cuánto): se pide si hay un paso que agregar, aunque ninguna fase pueda cambiar de quién (ADR-0586: la orden que ya avanzó entera).
  const hayPasoQueAgregar = pasosAgregables(datos, { esLider: persona.rol === "lider" }).ofrecidos.length > 0;
  const opciones = datos.fases.some((f) => puedeCambiarQuien(f, datos) || puedeRegistrarQuien(f, datos)) || puedeEditarTela || hayPasoQueAgregar ? await getOpcionesNuevaOrden(datos.orden.ubicacionId) : null;
  // El precio del Taller (ADR-0733): solo de un lote ya guardado en el almacén y para quien ve sus costos (la misma puerta de `fn_precio_taller_contexto`).
  const conPrecio = datos.orden.estado === "terminada" && !datos.orden.esMuestra && datos.permisos.veCostos;
  // ADR-0732: las segundas y su destino (si la orden ya empezó: un destino puede quedar «de más» con 0 segundas hoy, `hayQueLeerSegundas`) y la tasa del Taller
  // para «Con el Taller» (solo a quien ve costos; el cargador vuelve a mirar el permiso de Eficiencia). Las tres lecturas de al lado son secundarias: si no
  // responden, la página se ve igual, sin el botón ni la fila.
  // ADR-0734 (5a): si el lote entró con costo estimado, el aviso «Costo por completar» y su hoja (también secundario: sin la lectura, no se ofrece).
  const leeCostoPorCompletar = datos.orden.estado === "terminada" && !datos.orden.esMuestra && datos.permisos.veCostos;
  // ADR-0738 (7a): repartir a las tiendas lo que el lote dejó en el almacén. Solo un lote guardado y quien opera el Taller (la base lo vuelve a mirar).
  const leeReparto = datos.orden.estado === "terminada" && !datos.orden.esMuestra && datos.permisos.puedeOperar;
  const [edicionDeTela, precio, lecturaSegundas, tasa, costoPorCompletar, reparto] = await Promise.all([
    getEdicionDeTela(datos, opciones?.datos ?? null, hoy),
    conPrecio ? getPrecioDelTaller(datos.orden.id) : Promise.resolve(null),
    hayQueLeerSegundas(datos.fases) ? getSegundasDeOrden(datos.orden.id) : Promise.resolve({ segundas: null, falla: null }),
    datos.permisos.veCostos ? getTasaDelTaller({ tallerId: datos.orden.ubicacionId }) : Promise.resolve(null),
    leeCostoPorCompletar ? getCostoPorCompletar(datos.orden.id) : Promise.resolve(null),
    leeReparto ? getRepartoDelTaller(datos.orden.ubicacionId, datos.orden.producto.id) : Promise.resolve(null),
  ]);

  return (
    <div className="op-pagina space-y-6">
      <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo={datos.orden.numeroTexto} subtitulo={fraseDeLaOrden(datos.orden)} volver={volver} acciones={<AccionesDeLaOrden datos={datos} edicion={edicionDeTela.datos} esLider={persona.rol === "lider"} segundas={lecturaSegundas.segundas} />}>
        <ResumenSede
          sede={persona.ubicacionEtiqueta}
          cifras={[
            { valor: cifras.prendas.valor, etiqueta: cifras.prendas.etiqueta, aparte: cifras.prendas.aparte ?? undefined, icono: Shirt },
            { valor: cifras.entrega.valor, etiqueta: cifras.entrega.etiqueta, nota: cifras.entrega.nota ?? undefined, icono: CalendarClock, alerta: cifras.entrega.atrasada },
            ...(cifras.costo ? [{ valor: cifras.costo.valor, formato: "soles" as const, etiqueta: cifras.costo.etiqueta, nota: cifras.costo.nota, icono: Wallet }] : []),
          ]}
        />
      </EncabezadoPagina>

      <RutaViva
        datos={datos}
        opciones={opciones}
        hoy={hoy}
        esLider={persona.rol === "lider"}
        edicion={edicionDeTela.datos}
        izquierda={
          <>
            <CostoPorCompletar
              costo={costoPorCompletar}
              produccionId={datos.orden.id}
              ubicacionId={datos.orden.ubicacionId}
              ubicacionNombre={datos.orden.ubicacionNombre}
              referencia={datos.orden.producto.referencia}
            />
            <TelaDeLaOrdenVista datos={datos} edicion={edicionDeTela.datos} edicionFalla={edicionDeTela.falla} />
            <CostoDeLaOrden datos={datos} tasa={tasa} />
            {precio && <PrecioDelTaller datos={datos} contexto={precio.contexto} falla={precio.falla} />}
            {reparto && <RepartoDelTaller datos={datos} reparto={reparto} />}
          </>
        }
        derecha={
          <>
            <FichaDeLaOrden datos={datos} hoy={hoy} />
            <LineaDeTiempo datos={datos} hoy={hoy} esLider={persona.rol === "lider"} destinos={lecturaSegundas.segundas?.anotaciones} />
          </>
        }
      />
    </div>
  );
}
