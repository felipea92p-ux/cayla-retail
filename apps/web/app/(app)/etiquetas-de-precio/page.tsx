import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getEtiquetasDePrecio, type OrigenEtiquetas } from "@/lib/etiquetas-precio";
import { encabezadoDeEtiquetas, fechaEtiqueta, idsDeParam, unidadesDeParam, volverDeEtiquetas, type OrigenDeTexto } from "@/lib/etiqueta-precio-reglas";
import { desdeDeParams } from "@/lib/vuelta-productos";
import { hoyLima } from "@/lib/fechas-lima";
import { ImprimirEtiquetasPrecio } from "@/components/ImprimirEtiquetasPrecio";

// Etiquetas de precio (ADR-0180). Se llega desde:
//   - el resultado de Recibir (`?lotes=` con los lotes del envío, y `?envio=` para volver a él) o de Ingreso sin comprobante (`?lotes=` con su lote);
//   - una orden cerrada del Taller (`?produccion=`);
//   - una campaña (`?campana=`): sus prendas en la tienda, con el precio de campaña o, si ya terminó, el normal;
//   - un producto (`?producto=`): sus tallas y colores en la tienda.
//   - tallas sueltas (`?variantes=`): las marcadas en Existencias con «Etiquetas» (ADR-0237), las marcadas en la Tabla de
//     Productos o la impresora de UNA talla (Tabla y Grilla); con `?desde=` de Productos el encabezado habla de Productos.
//   - las unidades que acaban de entrar desde Editar producto (`?unidades=id:n`): una etiqueta por unidad nueva (ADR-0313), o desde
//     «Ajustar stock» de Existencias (`?unidades=` + `?ajuste=1`, ADR-0494).
// La etiqueta dice lo que la caja cobra HOY: con campaña vigente, el precio rebajado exacto (ADR-0180 paso 2, ADR-0302).
//
// No es un módulo del menú (ADR-0161): es la salida de otras pantallas que ya tienen su módulo, así que no lleva
// `exigirModulo`. Lo que cuida los datos es la base: `movimientos_select` y `stock_select` solo dejan ver lo de las
// sedes que uno opera, y un id escrito a mano de otra tienda devuelve una lista vacía.
type Params = {
  lotes?: string | string[];
  produccion?: string;
  campana?: string;
  producto?: string;
  variantes?: string | string[];
  unidades?: string | string[];
  desde?: string | string[];
  /** El traslado de donde se salió (`?unidades=` + `?traslado=`: «Lo siguiente» del detalle): cambia el texto y adónde vuelve «Volver». */
  traslado?: string | string[];
  /** Llegó desde «Ajustar stock» de Existencias (`?unidades=` + `?ajuste=1`, ADR-0494): cambia el texto; «Volver» ya va a Existencias. */
  ajuste?: string | string[];
  /** El envío de Recibir de donde se salió (`?lotes=` o `?unidades=` + `?envio=`): «Volver» regresa a ese envío, no a la lista. */
  envio?: string | string[];
};

export default async function EtiquetasDePrecioPage({ searchParams }: { searchParams: Promise<Params> }) {
  const persona = await requirePersonaActualV2();
  const params = await searchParams;
  const hoy = hoyLima();
  const lotes = idsDeParam(params.lotes);
  const [produccion] = idsDeParam(params.produccion);
  const [campana] = idsDeParam(params.campana);
  const [producto] = idsDeParam(params.producto);
  const unidades = unidadesDeParam(params.unidades);
  const variantes = unidades.size > 0 ? [...unidades.keys()] : idsDeParam(params.variantes);
  const desde = desdeDeParams(params.desde);
  const [traslado] = idsDeParam(params.traslado);
  const [envio] = idsDeParam(params.envio);

  const origen: OrigenEtiquetas | null = produccion
    ? { tipo: "produccion", id: produccion, ubicacionId: persona.ubicacionId }
    : lotes.length > 0
      ? { tipo: "lotes", ids: lotes, ubicacionId: persona.ubicacionId }
      : campana
        ? { tipo: "campana", id: campana, ubicacionId: persona.ubicacionId }
        : producto
          ? { tipo: "producto", id: producto, ubicacionId: persona.ubicacionId }
          : variantes.length > 0
            ? { tipo: "variantes", ids: variantes, ubicacionId: persona.ubicacionId, ...(unidades.size > 0 ? { unidades } : {}) }
            : null;
  const datos = origen ? await getEtiquetasDePrecio(origen, hoy) : { etiquetas: [], sinCodigo: [] };

  const texto: OrigenDeTexto =
    origen?.tipo === "campana"
      ? { tipo: "campana", campana: datos.campana ?? null }
      : origen?.tipo === "producto"
        ? { tipo: "producto", nombre: datos.producto ?? null }
        : origen?.tipo === "variantes"
          ? { tipo: "variantes", desdeProductos: desde !== null, tallas: variantes.length, entraron: unidades.size > 0, desdeTraslado: unidades.size > 0 && traslado !== undefined, desdeAjuste: unidades.size > 0 && params.ajuste !== undefined, desdeEnvio: unidades.size > 0 && envio !== undefined }
          : origen
            ? { tipo: origen.tipo }
            : { tipo: "ninguno" };
  const cuenta = {
    unidades: datos.etiquetas.reduce((a, e) => a + e.cantidad, 0),
    modelos: new Set(datos.etiquetas.map((e) => e.prenda)).size,
  };

  return (
    <ImprimirEtiquetasPrecio
      sede={persona.ubicacionEtiqueta}
      encabezado={encabezadoDeEtiquetas(texto, cuenta, persona.ubicacionEtiqueta)}
      etiquetas={datos.etiquetas}
      sinCodigo={datos.sinCodigo}
      modelos={datos.modelos ?? []}
      impreso={fechaEtiqueta(hoy)}
      volver={volverDeEtiquetas(origen, desde, unidades.size > 0 ? (traslado ?? null) : null, origen?.tipo === "lotes" || unidades.size > 0 ? (envio ?? null) : null)}
    />
  );
}
