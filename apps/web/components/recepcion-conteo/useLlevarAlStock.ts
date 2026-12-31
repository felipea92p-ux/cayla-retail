"use client";

import { useRef, useState } from "react";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import type { ControlResponsable } from "@/lib/useResponsable";
import { costoDeAntes } from "@/lib/costo-de-antes-reglas";
import { avisar } from "@/components/ui/Avisos";
import { camposDeLoQueEntra, faltaDelCosto, faltaDelPrecio, precioSinElDeHoy, precioYaEscritoAqui, TEXTO_ESPERA_EL_PRECIO, TEXTO_PRECIO_DE_ANTES } from "@/lib/costo-y-precio-al-recibir";
import { hayQueElegirDueno } from "@/lib/dueno-reglas";
import { esRespuestaIncierta } from "@/lib/error-escritura";
import { llevarAlStock, llevarAlStockConPrecio } from "@/lib/recepcion-conteo-acciones";
import { ALCANCE_DE_FABRICA, cambioDePrecioDeVenta, costoComoTexto, costoDePrendaEnLinea, HINT_CONTEO_CAMBIADO, hoyDelPrecio, leerCostoCierre, mensajeAlGuardar, textoConteoCambiado, type LineaParaContar } from "@/lib/recepcion-conteo-reglas";
import {
  cambiaAlgunPrecio,
  conCostoEnFilas,
  filaSinSuDato,
  preciosDistintos,
  tandasPorCosto,
  unirSalidas,
  type Distinto,
  type FilaDistinta,
} from "@/lib/recepcion-distinto-reglas";
import { leerCostoAtipicoRecepcion, type CostoAtipicoRecepcion } from "@/lib/recepcion-envio-reglas";
import { listaDicha } from "@/lib/lista-dicha";
import { argsLlevarAlStock, esRechazoDelPrecio, firmaDePrecios, type ResultadoDeSalida } from "@/lib/recepcion-salida-reglas";
import { dudaDeCosto } from "@/lib/referencia-de-costo";
import { useEmpresasDeSede } from "@/lib/useEmpresasDeSede";
import type { usePreciosDeVenta } from "./usePreciosDeVenta";
import { useReferenciasDeCosto } from "./useReferenciasDeCosto";
import { useUltimaCompra } from "./useUltimaCompra";

// Llevar una prenda al stock, sin su cara (ADR-0781). Lo usan dos: el pie de la prenda en la mesa de Recibir (costo, precio y botón a la vista) y la hoja
// de `LlevarAlStock` (cuando se vuelve de «Corregir»). Es dinero y stock: una sola regla para los dos, o uno dejaría pasar lo que el otro frena.
//
// CONTRATO
//   PROMETE: lleva exactamente las `variantes` que recibe, una sola vez por `token` (un doble clic o un reintento por la red devuelven lo mismo); con el
//            costo y el precio que se ven; y si algo falta no sale nada y la guía dice qué. El precio se guarda ANTES de llevar: si la base lo rechaza, no
//            entra nada. Con costos distintos por color o por talla, va una tanda por costo, una tras otra: si una no entra, las de antes quedan en el
//            stock (`onParcial`) y las demás siguen contadas.
//   ASUME:   que `variantes` es lo que la base tiene guardado del conteo (`esperandoGuardar` y `noSeGuardo` lo dicen: con cualquiera de los dos no llama).
//   NO HACE: no imprime ni avisa; eso es de quien lo usa, con `onHecho`.

export type VarianteQueSale = { varianteId: string; cantidad: number; danadas: number; solucion: string | null; talla: string | null; color: string | null };

/** La marca de un intento de llevar una tanda, y la versión del conteo con que salió la primera vez. */
/** `precios`: con qué precio nuevo viajó (`firmaDePrecios`), si viajó con alguno. */
export type IntentoDeLlevar = { token: string; version: number; precios?: string };
const HINT_SALIDA_OTROS_DATOS = "salida_otros_datos";
/** El campo de la guía que dice «primero las tallas»: no tiene caja propia, el tablero ya está a la vista. */
const ID_FALTAN_TALLAS = "salida-tallas";

export function useLlevarAlStock({
  activo,
  despachoId,
  nombre,
  sedeId,
  linea,
  productoId,
  variantes,
  variantesDeLaPrenda,
  creadaAqui,
  soloSede,
  vienDeCorregir = false,
  responsable,
  esperandoGuardar,
  noSeGuardo,
  precios,
  costoEscrito,
  onCosto,
  distinto = null,
  onHecho,
  onParcial,
  onSinRespuesta,
  onConteoCambiado,
  onYaHabiaEntrado,
  intentos: intentosDeFuera,
  enModal = true,
}: {
  /** Recién con esto se leen lo que costó antes y las referencias: la hoja cerrada no pregunta nada. */
  activo: boolean;
  despachoId: string;
  nombre: string;
  sedeId: string | null;
  linea: LineaParaContar;
  productoId: string;
  variantes: readonly VarianteQueSale[];
  /** De qué variantes pedir las referencias de costo. Con todas las de la prenda no se vuelve a preguntar en cada toque. Sin decirlo, las que salen. */
  variantesDeLaPrenda?: readonly string[];
  creadaAqui: boolean;
  soloSede: boolean;
  vienDeCorregir?: boolean;
  responsable: ControlResponsable;
  esperandoGuardar: boolean;
  noSeGuardo: boolean;
  precios: ReturnType<typeof usePreciosDeVenta>;
  /** Lo que dice la caja del costo. `undefined`: nadie la tocó, y vale lo que ya sabe el envío. */
  costoEscrito: string | undefined;
  onCosto: (texto: string) => void;
  /** «Distinto por color o talla»: manda sobre la caja del costo y la del precio. `null`: todas cuestan y se venden igual. */
  distinto?: { valor: Distinto; filas: readonly FilaDistinta[]; poner: (d: Distinto) => void } | null;
  onHecho: (r: ResultadoDeSalida) => void;
  /** Entraron unas tandas y otra no: lo que ya está en el stock y lo que sigue por llevar. */
  onParcial?: (r: ResultadoDeSalida, quedan: readonly VarianteQueSale[]) => void;
  /** Una tanda se quedó sin respuesta: puede haber entrado. */
  onSinRespuesta?: (tanda: readonly VarianteQueSale[]) => void;
  onConteoCambiado: () => void;
  /** La base dice que lo mandado antes sí entró (su respuesta se había perdido) y aquí ya se cambió algo: lo escrito no vale. Sin decirlo, se relee. */
  onYaHabiaEntrado?: () => void;
  /**
   * Dónde se guardan las marcas de los intentos. Las guarda quien llama cuando la prenda puede salir de la mano y volver: con la marca
   * guardada aquí, al volver el reintento salía con otra y la base no lo reconocía como el mismo. `de`: de qué prenda son.
   */
  intentos?: { mapa: Map<string, IntentoDeLlevar>; de: string };
  /** La guía vive en una hoja (`true`) o en la pantalla. */
  enModal?: boolean;
}) {
  // Un código por tanda: el mismo mientras no se sepa si entró, otro cuando la base ya contestó. `version`: la del conteo en el primer intento.
  const intentosPropios = useRef(new Map<string, IntentoDeLlevar>());
  const mapaDeIntentos = () => intentosDeFuera?.mapa ?? intentosPropios.current;
  const claveDeIntento = (tanda: string) => (intentosDeFuera ? `${intentosDeFuera.de}|${tanda}` : tanda);
  /** La versión del conteo que dejó la última tanda: la siguiente sale antes de que la pantalla relea el envío. */
  const versionQueDejo = useRef(0);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [atipicos, setAtipicos] = useState<CostoAtipicoRecepcion[] | null>(null);
  /** De qué tanda es el costo que la base no reconoce: el «Sí» vale para ella y para ninguna otra. */
  const [tandaAtipica, setTandaAtipica] = useState<string | null>(null);
  const [costosConfirmados, setCostosConfirmados] = useState<readonly number[]>([]);
  const enVuelo = useRef(false);

  // El costo que la BASE ya conoce: lo que entra con `costo: null`. Contra él se mide si se cambió. El que se escribió al crear la prenda ya está en
  // el envío (ADR-0737) y llega aquí en `costosPrendas`. Un 0 es «no se sabe», no un costo: la caja sale vacía.
  const costoInicial = costoDePrendaEnLinea(linea, productoId);
  const textoInicial = costoInicial ? costoComoTexto(costoInicial) : "";
  const costo = costoEscrito ?? textoInicial;
  const lectura = leerCostoCierre(costo);

  const venta = precios.ventas[productoId];
  const alcance = soloSede ? "sede" : (venta?.alcance ?? ALCANCE_DE_FABRICA);
  const precioYaEscrito = precioYaEscritoAqui({ creadaAqui, vieneDeCorregir: vienDeCorregir, costoDeEsteEnvio: linea.conteo?.costosPrendas[productoId] != null });
  const sinPrecio = distinto ? filaSinSuDato("precio", distinto.filas, distinto.valor) : null;
  const faltaPrecio = distinto ? (venta?.rechazo ? "Cambia el precio de venta." : sinPrecio ? `Falta el precio de ${sinPrecio.nombre}.` : null) : faltaDelPrecio(venta, precioYaEscrito);
  const cambioVenta = cambioDePrecioDeVenta(nombre, hoyDelPrecio({ actual: venta?.actual, actualSede: venta?.actualSede, alcance }), venta?.valor ?? "", alcance);

  // ADR-0668 (A4): un costo dudoso (440 por 44, lo de la orden sin IGV, fuera de lo que suele costar) se confirma por su monto antes de llevar.
  const { refs, falla: sinReferencia } = useReferenciasDeCosto(
    { variantes: variantesDeLaPrenda ?? variantes.map((v) => v.varianteId), categorias: linea.categoria?.id ? [linea.categoria.id] : [], lineasDelEnvio: linea.linea ? [linea.linea.id] : [] },
    activo,
  );
  // Lo que costó antes, al lado de la caja (Felipe 2026-12-29). Solo si nadie trae ya un costo: una línea de orden o lo escrito al crear mandan.
  const sinCostoPropuesto = textoInicial === "";
  const ultima = useUltimaCompra(productoId, activo && sinCostoPropuesto);
  // Contra qué variantes se compara: las que salen o, si todavía no hay ninguna, todas las de la prenda.
  const contra = variantes.length > 0 ? variantes.map((v) => v.varianteId) : [...(variantesDeLaPrenda ?? [])];
  // Hacen falta las dos lecturas (la referencia dice si fue con factura): mientras viajan se guarda el lugar; sin referencia, no se afirma nada.
  const deAntes = !sinCostoPropuesto || sinReferencia ? null : ultima.leida && refs ? costoDeAntes(ultima.compra, contra, refs) : undefined;
  const valorQueQueda = lectura.problema === null ? lectura.valor : null;
  const dudaDe = (valor: number | null, ids: string[]) => dudaDeCosto(valor, refs, { varianteIds: ids, categoriaId: linea.categoria?.id ?? null, lineaId: linea.linea?.id ?? null });
  const tandas = distinto ? tandasPorCosto(distinto.filas, distinto.valor, variantes) : [];
  // Con costos distintos se pregunta de a uno: el primero que todavía no se confirmó.
  const tandaEnDuda = tandas.find((t) => !costosConfirmados.includes(t.costo) && dudaDe(t.costo, t.variantes.map((v) => v.varianteId)) !== null) ?? null;
  const duda = distinto ? (tandaEnDuda ? dudaDe(tandaEnDuda.costo, tandaEnDuda.variantes.map((v) => v.varianteId)) : null) : dudaDe(valorQueQueda, contra);
  const dudaSinConfirmar = distinto ? duda : duda && valorQueQueda !== null && !costosConfirmados.includes(valorQueQueda) ? duda : null;
  const sinCosto = distinto ? filaSinSuDato("costo", distinto.filas, distinto.valor) : null;
  const unidadesDe = (l: readonly { cantidad: number }[]) => l.reduce((a, v) => a + v.cantidad, 0);
  // Todas las que salen tienen que estar en alguna tanda: una talla que la hoja no conoce no se deja atrás en silencio.
  const alguienFuera = distinto !== null && !sinCosto && unidadesDe(tandas.flatMap((t) => t.variantes)) !== unidadesDe(variantes);
  const faltaCosto = distinto ? (sinCosto ? `Falta el costo de ${sinCosto.nombre}.` : tandaEnDuda ? "Confirma lo que pagaste." : alguienFuera ? "Revisa el costo de cada una." : null) : faltaDelCosto(costo, dudaSinConfirmar !== null);

  // En una sede con dos empresas, lo que entra lleva su dueño (ADR-0542), como al cerrar. La base no lo deja entrar sin él.
  const empresas = useEmpresasDeSede(sedeId);
  const preguntaDueno = hayQueElegirDueno(empresas);
  const [duenoId, setDuenoId] = useState("");

  // Costo y precio van lado a lado, del mismo tamaño (Felipe 2026-11-12), y cada uno es un campo de la guía: se dice cuál de los dos falta.
  const guia = useGuiaCampos(
    [
      // Sin tallas repartidas no hay nada que llevar: lo que sigue es contarlas, no el costo. Sin este campo el hilo «Sigue» marcaba Costo
      // mientras el botón decía «Cuenta las tallas» (auditoría 2026-12-30). El botón lleva a las tallas; aquí solo se apaga la luz de más.
      ...(unidadesDe(variantes) === 0 ? [{ id: ID_FALTAN_TALLAS, nombre: "Tallas", requerido: true, hecho: false, pendiente: "Cuenta las tallas." }] : []),
      ...camposDeLoQueEntra([{ productoId, nombre, costo: faltaCosto, precio: faltaPrecio }]),
      ...(responsable.listo ? [] : [{ id: "salida-responsable", nombre: "Quién lo lleva", requerido: true, hecho: false, pendiente: responsable.motivo ?? "Elige quién lo lleva." }]),
      ...(preguntaDueno ? [{ id: "salida-dueno", nombre: "De quién es", requerido: true, hecho: duenoId !== "", pendiente: "Di si lo que entra al stock es de CAYLA o de CLAURE." }] : []),
    ],
    { enModal },
  );

  /** Con lo último contado todavía viajando (o sin guardar), la base respondería que el conteo cambió, o movería otro número que el que se ve. */
  async function llevar(confirma: boolean) {
    if (guardando || enVuelo.current || esperandoGuardar || noSeGuardo) return;
    // Cada campo que falta dice qué le falta, y el cursor va al primero.
    if (!guia.revisar()) return;
    if (!linea.conteo || variantes.length === 0) return;
    // El precio se escribió antes de que llegara «el de hoy»: llevar ahora lo dejaba sin guardar. Se espera a que llegue.
    if (!distinto && precioSinElDeHoy(venta, alcance)) return void setError(TEXTO_ESPERA_EL_PRECIO);
    enVuelo.current = true;
    setGuardando(true);
    setError(null);
    const terminar = (texto: string | null) => {
      enVuelo.current = false;
      setGuardando(false);
      setError(texto);
    };
    // El precio nuevo viaja con la primera tanda, en la misma transacción (`llevar_al_stock_con_precio`): si esa tanda no entra, el precio no
    // cambia. Antes iba en una llamada aparte, antes del stock, y un fallo del stock lo dejaba cambiado sin decirlo (auditoría 2026-12-30).
    const nuevos = distinto
      ? preciosDistintos(distinto.filas, distinto.valor, variantes)
      : cambioVenta
        ? Object.fromEntries(variantes.filter((v) => v.cantidad > 0).map((v) => [v.varianteId, cambioVenta.despues]))
        : {};
    let precioPorGuardar = distinto ? cambiaAlgunPrecio(nuevos, venta?.porVariante ?? null, alcance) : !!cambioVenta;
    const firmaDeLosPrecios = firmaDePrecios(nuevos, alcance);

    const cambio = costo.trim() !== textoInicial.trim();
    const porLlevar = distinto
      ? tandas.map((t) => ({ clave: String(t.costo), costo: t.costo as number | null, variantes: t.variantes as readonly VarianteQueSale[], nombre: listaDicha(t.filas.map((f) => f.nombre)) }))
      : [{ clave: "todas", costo: cambio ? lectura.valor : null, variantes, nombre: nombre }];
    let version = Math.max(linea.conteo.version, versionQueDejo.current);
    const hechas: ResultadoDeSalida[] = [];
    for (const [i, t] of porLlevar.entries()) {
      const conPrecio = precioPorGuardar;
      const intento: IntentoDeLlevar = mapaDeIntentos().get(claveDeIntento(t.clave)) ?? { token: crypto.randomUUID(), version, ...(conPrecio ? { precios: firmaDeLosPrecios } : {}) };
      mapaDeIntentos().set(claveDeIntento(t.clave), intento);
      const pagado = t.costo ?? valorQueQueda;
      const args = argsLlevarAlStock({
        despachoId,
        despachoItemId: linea.linea?.id ?? null,
        extraPosicion: linea.conteo.extraPosicion,
        versionConteo: version,
        productoId,
        variantes: t.variantes,
        costo: t.costo,
        // El «Sí, pagué» confirma ESTE costo: la base lo compara con el que entra (ADR-0668).
        confirma: (confirma && (tandaAtipica === null || tandaAtipica === t.clave)) || (pagado !== null && costosConfirmados.includes(pagado)),
        token: intento.token,
      });
      const { resultado, error: falla } = conPrecio
        ? await llevarAlStockConPrecio({ ...args, p_precios: nuevos, p_alcance: alcance }, responsable.firma(), preguntaDueno ? duenoId : null)
        : await llevarAlStock(args, responsable.firma(), preguntaDueno ? duenoId : null);
      if (!falla) {
        if (conPrecio) {
          precioPorGuardar = false;
          // Un reintento de algo que ya había entrado: la base dejó el precio de AQUELLA vez. Si desde entonces se escribió otro, no se da por guardado.
          if (resultado?.repetido && intento.precios !== firmaDeLosPrecios) avisar.aviso(TEXTO_PRECIO_DE_ANTES);
          else precios.aplicado(productoId, nuevos, alcance);
        }
        // La que ya había entrado (un reintento) movió la versión la primera vez, no ahora.
        version = resultado?.repetido ? Math.max(version, intento.version + 1) : version + 1;
        versionQueDejo.current = version;
        mapaDeIntentos().delete(claveDeIntento(t.clave));
        if (resultado) hechas.push(resultado);
        continue;
      }
      responsable.despues(falla);
      // Lo rechazó la parte del precio: no entró nada (es una sola transacción) y el motivo sale junto al campo del precio.
      if (conPrecio && esRechazoDelPrecio(falla)) {
        mapaDeIntentos().delete(claveDeIntento(t.clave));
        const texto = mensajeAlGuardar(falla, "cambiar el precio");
        precios.rechazar(productoId, texto);
        return terminar(`No se llevó nada al stock: el precio no se pudo guardar. ${texto}`);
      }
      const quedan = porLlevar.slice(i).flatMap((x) => x.variantes);
      const entraron = hechas.length > 0 ? unirSalidas(hechas) : null;
      const antes = entraron ? `${entraron.unidades === 1 ? "Entró 1" : `Entraron ${entraron.unidades}`} de ${listaDicha(porLlevar.slice(0, i).map((x) => x.nombre))}. ` : "";
      if (entraron) onParcial?.(entraron, quedan);
      const atip = leerCostoAtipicoRecepcion(falla);
      if (atip && atip.length > 0) {
        setTandaAtipica(t.clave);
        setAtipicos(atip);
        return terminar(antes ? `${antes}Lo demás sigue aquí.` : null);
      }
      setAtipicos(null);
      // Sin respuesta no se sabe si entró: el reintento va con el MISMO token, y si ya entró la base devuelve lo mismo. Vale igual para una
      // respuesta sin el veredicto de la base (un 502 o 504 del camino): la base pudo guardar. Antes se tomaba por un rechazo, se decía
      // «No se pudo» de algo que sí había entrado y se soltaba la marca (reproducido en local el 2026-12-30).
      if (esRespuestaIncierta(falla)) {
        onSinRespuesta?.(t.variantes);
        return terminar(`${antes}No hubo respuesta${porLlevar.length > 1 ? ` de ${t.nombre}` : ""} y no sabemos si entró. Revisa tu conexión y vuelve a intentar: no se mete dos veces.`);
      }
      // Lo que rechazó la base no se escribió: un intento nuevo lleva otro token, porque puede llevar otros datos.
      mapaDeIntentos().delete(claveDeIntento(t.clave));
      // La base conoce esa marca con OTROS datos: lo que se mandó antes sí entró y después se cambió algo aquí. Lo escrito ya no vale: se
      // suelta y se relee, para que el intento siguiente no meta otra vez lo que ya entró.
      if (falla.hint === HINT_SALIDA_OTROS_DATOS) {
        (onYaHabiaEntrado ?? onConteoCambiado)();
        return terminar(`${antes}Lo que mandaste antes sí entró al stock. Mira lo que falta y vuelve a llevarlo.`);
      }
      const otraPersona = falla.hint === HINT_CONTEO_CAMBIADO;
      terminar(`${antes}${antes ? "Lo demás sigue aquí: " : ""}${otraPersona ? textoConteoCambiado(falla.message) : mensajeAlGuardar(falla, "llevarlo al stock")}`);
      // Otra persona lo cambió: se trae lo último, para que el próximo intento vea su versión.
      if (otraPersona) onConteoCambiado();
      return;
    }
    responsable.despues(null);
    setAtipicos(null);
    setTandaAtipica(null);
    terminar(null);
    if (hechas.length > 0) onHecho(unirSalidas(hechas));
  }

  return {
    guia,
    llevar,
    guardando,
    error,
    atipicos,
    volverDeAtipicos: () => {
      setAtipicos(null);
      setTandaAtipica(null);
    },
    costo: {
      texto: costo,
      inicial: textoInicial,
      lectura,
      /** El que se ve en la caja. Con costos distintos, el que está en duda. */
      valor: distinto ? (tandaEnDuda?.costo ?? null) : valorQueQueda,
      poner: onCosto,
      /** «Usar S/ 44»: en la caja o, con costos distintos, en las filas de esa tanda. */
      usar: (texto: string) => (distinto && tandaEnDuda ? distinto.poner(conCostoEnFilas(distinto.valor, tandaEnDuda.filas.map((f) => f.clave), texto)) : onCosto(texto)),
      confirmar: (n: number) => setCostosConfirmados((c) => (c.includes(n) ? c : [...c, n])),
      falta: faltaCosto,
      duda: dudaSinConfirmar,
      /** Con costos distintos, de cuáles es el que está en duda: «Negro y Azul». */
      dudaEn: tandaEnDuda ? listaDicha(tandaEnDuda.filas.map((f) => f.nombre)) : null,
      deAntes,
      sinReferencia,
    },
    precio: { editado: venta, alcance, yaEscrito: precioYaEscrito, falta: faltaPrecio },
    dueno: { pregunta: preguntaDueno, empresas, id: duenoId, elegir: setDuenoId },
  };
}
