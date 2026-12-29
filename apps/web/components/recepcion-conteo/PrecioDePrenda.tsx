"use client";

import { useMargenObjetivo, useRasgosDePrendas } from "@/components/ReglasDePrecio";
import { useEffect, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import type { GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { CampoTexto } from "@/components/ui/campos";
import { PropuestaDePrecio } from "@/components/alta-producto/PropuestaDePrecio";
import { pideRevisarAlRecibir, textoRevisarAlRecibir } from "@/lib/precio-propuesto-reglas";
import { LineaMargen } from "@/components/ui/LineaMargen";
import { ElegirOpcion } from "@/components/recepcion-envio/BloquePrenda";
import { ALCANCE_DE_FABRICA, cambioDePrecioDeVenta, costoComoTexto, hoyDelPrecio, leerCostoCierre, leerPrecioNuevo, type PrecioEditado, type PrendaSeparada, type RangoDePrecio } from "@/lib/recepcion-conteo-reglas";
import { leerPreciosDePrenda } from "@/lib/recepcion-conteo-acciones";
import { fraseDelCostoDeAntes, montoDeAntes, type CostoDeAntes } from "@/lib/costo-de-antes-reglas";
import { fraseDelPrecioDeHoy, idCampoCosto, idCampoPrecio } from "@/lib/costo-y-precio-al-recibir";
import { hoyLima } from "@/lib/fechas-lima";
import type { DudaDeCosto } from "@/lib/referencia-de-costo";
import { AvisoCostoDudoso } from "@/components/recepcion-conteo/AvisoCostoDudoso";

// El costo y el precio de venta de una prenda que va a entrar al stock. Los dos se escriben siempre (Felipe 2026-12-29: «el costo debe ser ingresado
// manualmente siempre y el precio de venta también, pero que muestre los últimos»): las cajas salen vacías y al lado va lo último, con «Costó igual» y
// «Queda igual» para no volver a teclearlo. El precio vale para la sede donde se recibe (la primera opción y la que viene elegida, Felipe 2026-10-26) o
// para todas (una terminal, solo la suya). NO guarda aquí: lo aplica la hoja que lo muestra. Rige hacia adelante: lo ya vendido guarda su precio y el
// cambio queda en el historial de la prenda (Catálogo ▸ Productos ▸ Historial).

const monto = (n: number) => `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Lleva el cursor al campo del precio de una prenda (para decirle a quien escribe cuál hay que corregir). */
export function enfocarPrecio(productoId: string) {
  const campo = document.querySelector<HTMLInputElement>(`[data-precio-prenda="${CSS.escape(productoId)}"] [data-caja-precio] input`);
  campo?.scrollIntoView({ block: "center", behavior: "smooth" });
  campo?.focus({ preventScroll: true });
}

/** Lleva el cursor al campo del costo de una prenda (para decirle a quien escribe cuál hay que corregir). */
export function enfocarCosto(productoId: string) {
  const campo = document.querySelector<HTMLInputElement>(`[data-costo-prenda="${CSS.escape(productoId)}"] input`);
  campo?.scrollIntoView({ block: "center", behavior: "smooth" });
  campo?.focus({ preventScroll: true });
}

/** El costo de compra de una prenda (ADR-0519, Felipe 2026-10-26): lo que dice el campo, qué cuesta su línea (lo que se usa si lo deja vacío), qué
 *  decía al abrir y si lo escrito está mal. Sin esto, el campo no se dibuja (quien no ve el costo de una línea de fuera de la guía). */
export type CostoDePrenda = {
  valor: string;
  deLaLinea: string;
  antes: string;
  problema: string | null;
  /** ADR-0668 (A4): el costo tiene una duda que la persona todavía no confirmó (`null`: ninguna, o ya dijo «Sí, pagué»). Mientras dure, no
   *  hay línea «Te quedan» ni propuesta de precio. */
  duda?: DudaDeCosto | null;
  /** «Sí, pagué S/ X»: la pantalla guarda ESE monto como confirmado. */
  onConfirmar?: (monto: number) => void;
  /** Sin la lectura de referencia (la base no respondió): la hoja deja guardar y lo dice en una línea. */
  sinReferencia?: boolean;
  /** Se viene de corregir y la base soltó este costo: se dice con cuánto habían entrado y se ofrece usarlo (ADR-0735 act. 2026-12-07). */
  soltado?: number | null;
  /** Lo que costó antes, al lado de la caja (Felipe 2026-12-29). `undefined`: se está leyendo y se guarda su lugar; `null`: no hay nada que decir. Sin
   *  la llave, la pantalla no lo ofrece. */
  deAntes?: CostoDeAntes | null;
};

export function PrecioDePrenda({
  prenda,
  sede,
  soloSede = false,
  sedeId,
  editado,
  costo,
  onActual,
  onValor,
  onIgual,
  onAlcance,
  onCosto,
  guia,
  sinNombre = false,
  sinMargen = false,
  onPideRevisar,
}: {
  /** `cantidad`: cuántas llegaron (la columna «Llegaron»); sin ella (la hoja de tallas de una sola prenda, donde todavía se está contando) no hay columna. */
  prenda: Pick<PrendaSeparada, "productoId" | "nombre" | "codigo"> & { cantidad?: number };
  /** El nombre de la sede que recibe: «Solo Tienda Lima». */
  sede: string;
  /** Una terminal: el precio vale solo en su sede. No se ofrece «Todas las sedes»; se dice dónde vale. */
  soloSede?: boolean;
  /** La sede que recibe, para leer el precio que la prenda tiene en ella (`null`: no se sabe, vale el general). */
  sedeId: string | null;
  editado: PrecioEditado | undefined;
  /** El costo de compra de ESTA prenda (por defecto el de su línea) y qué hacer al escribirlo; sin él, no hay campo de costo. */
  costo?: CostoDePrenda;
  /** El precio de hoy ya se leyó (el general y el de esta sede): la pantalla lo guarda, para decirlo al lado de la caja. */
  onActual: (general: RangoDePrecio | null, enSede: RangoDePrecio | null | undefined) => void;
  onValor: (valor: string) => void;
  /** «Queda igual»: el precio de hoy sigue. */
  onIgual: () => void;
  onAlcance: (alcance: "todas" | "sede") => void;
  onCosto?: (valor: string) => void;
  /** La guía de foco de la hoja, si esta prenda va a entrar (`camposDeLoQueEntra`): cada caja lleva su marca y dice lo que le falta. */
  guia?: GuiaCampos;
  /** La hoja ya dice de qué prenda es (la de «Tallas y colores» de una sola): no se repite su nombre, solo el precio de hoy, y los campos van en una línea. */
  sinNombre?: boolean;
  /** Sin la línea del margen bajo costo y precio: «Llevar al stock» (Felipe 2026-12-07: «quítala», como en el paso Precio de la prenda nueva). Lo que
   *  pide revisar el precio sigue avisando con `onPideRevisar`. */
  sinMargen?: boolean;
  /** Avisa cuando el precio pide que lo mires (margen bajo o costo que cambió): «Llevar al stock» abre su ficha para que no pase de largo. */
  onPideRevisar?: (pide: boolean) => void;
}) {
  // El objetivo de la regla del Admin con lo que tiene ESTA prenda (ADR-0700): con él se decide «Revisa el precio», como el ámbar de la línea de al lado.
  const rasgos = useRasgosDePrendas([prenda.productoId]).get(prenda.productoId);
  const margenObjetivo = useMargenObjetivo(rasgos);
  // La misma cuenta del margen que la línea viva (sin IGV, con o sin factura): la propuesta se ofrece cuando la línea se pone ámbar.
  const nombre = prenda.nombre ?? prenda.codigo ?? "la prenda";
  const alcance = editado?.alcance ?? ALCANCE_DE_FABRICA;
  const lectura = leerPrecioNuevo(editado?.valor ?? "");
  // Lo mal escrito se dice bajo su caja; lo que la base no aceptaría, bajo las dos, porque su motivo es largo. Nunca en un aviso aparte.
  const malEscrito = editado?.igual ? null : lectura.problema;
  const rechazo = editado?.rechazo ?? null;
  // «Antes S/ …» bajo el precio, como bajo el costo: solo si lo escrito es un precio válido y distinto del de hoy (y el de hoy es uno solo).
  const antesDelPrecio = cambioDePrecioDeVenta(nombre, hoyDelPrecio({ actual: editado?.actual, actualSede: editado?.actualSede, alcance }), editado?.valor ?? "", alcance)?.antes ?? null;

  useEffect(() => {
    let vivo = true;
    void leerPreciosDePrenda(prenda.productoId, sedeId).then((p) => vivo && onActual(p.general, p.enSede));
    return () => {
      vivo = false;
    };
    // Se lee una vez por prenda; `onActual` es de la pantalla y cambia en cada dibujo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prenda.productoId, sedeId]);

  // Una fila por prenda (Felipe 2026-10-26): de izquierda a derecha van el nombre con su precio de hoy, lo que llegó de esa prenda, lo que
  // costó, el precio de venta y las dos opciones de dónde vale. Cabe en una fila desde 1000 px de ancho del contenedor de `Tabla` (con el
  // costo) o desde 820 px (sin él); en angosto, el nombre y la cantidad arriba y los campos con sus opciones debajo. Cada columna lleva su
  // título arriba, en cada fila (Felipe 2026-10-26: «Precio de venta» sobre cada campo), y su contenido mide lo que la caja (40 px).
  const conCosto = costo !== undefined && onCosto !== undefined;
  // Costo y precio lado a lado, en dos columnas iguales: en la hoja de una sola prenda.
  const lado = sinNombre && conCosto;
  // En el celular, a media hoja y con su marca, «Precio de venta» se partía en dos líneas y desnivelaba las cajas: a la vista va «Precio».
  const tituloPrecio = lado ? (
    <>
      Precio<span className="sr-only sm:not-sr-only"> de venta</span>
    </>
  ) : guia ? (
    // Con la marca de la guía no cabe en su caja de 144 px, y el título del grupo ya dice «Precio de venta».
    <>
      Precio<span className="sr-only"> de venta</span>
    </>
  ) : (
    "Precio de venta"
  );
  // «Antes S/ …»: solo si lo que dice el campo es un monto válido y distinto de lo que traía al abrir.
  const nuevoCosto = conCosto ? leerCostoCierre(costo.valor.trim() ? costo.valor : costo.deLaLinea) : null;
  // Sin un costo de antes (una prenda sin aviso, que llega sin costo) no hay nada que decir: «Antes S/ —» era ruido.
  const hayCambio = conCosto && costo.antes.trim() !== "" && nuevoCosto !== null && nuevoCosto.problema === null && nuevoCosto.valor !== leerCostoCierre(costo.antes).valor;
  const contenido = conCosto
    ? "@min-[1000px]:flex @min-[1000px]:min-h-10 @min-[1000px]:flex-col @min-[1000px]:justify-center"
    : "@min-[820px]:flex @min-[820px]:min-h-10 @min-[820px]:flex-col @min-[820px]:justify-center";
  // ADR-0641 act. 2026-11-11 (Felipe: «solo propone si el costo cambió o el margen quedó bajo 30 %»): una cuenta gratis con el precio que va a
  // quedar (lo escrito, o el de hoy) y el costo de esta compra; solo entonces se ofrece pedirle a la IA un precio para esta prenda.
  const precioHoy = hoyDelPrecio({ actual: editado?.actual, actualSede: editado?.actualSede, alcance });
  const precioQueQueda = lectura.valor ?? (precioHoy && precioHoy.desde === precioHoy.hasta ? precioHoy.desde : null);
  const costoQueQueda = conCosto ? (nuevoCosto?.problema === null ? nuevoCosto.valor : null) : null;
  // ADR-0668 (A4): con el costo en duda, nada se sugiere hasta que la persona lo confirme o lo corrija.
  const duda = conCosto && costoQueQueda !== null ? (costo.duda ?? null) : null;
  const revisar = conCosto && !duda ? pideRevisarAlRecibir({ precio: precioQueQueda, costo: costoQueQueda, costoAntes: leerCostoCierre(costo.antes).valor, margenObjetivo }) : null;
  const pideRevisar = revisar !== null;
  useEffect(() => {
    onPideRevisar?.(pideRevisar);
    // Solo cuando cambia la respuesta; `onPideRevisar` es de la pantalla y cambia en cada dibujo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pideRevisar]);
  return (
    <div
      className={
        sinNombre
          ? "min-w-0 space-y-2"
          : `grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 gap-y-2 ${
              conCosto
                ? "@min-[1000px]:grid-cols-[minmax(0,16rem)_6.5rem_9rem_9rem_auto] @min-[1000px]:justify-start"
                : "@min-[820px]:grid-cols-[minmax(0,18rem)_6.5rem_9rem_auto] @min-[820px]:justify-start"
            }`
      }
      data-precio-prenda={prenda.productoId}
    >
      {!sinNombre && (
        <div className="min-w-0">
          <span className="campo-etiqueta block">Prenda</span>
          <div className={`mt-1.5 ${contenido}`}>
            <p className="truncate text-sm font-medium leading-tight text-tinta" title={nombre}>{nombre}</p>
          </div>
        </div>
      )}
      {!sinNombre && prenda.cantidad !== undefined && (
        <div className={`whitespace-nowrap text-right ${conCosto ? "@min-[1000px]:text-left" : "@min-[820px]:text-left"}`}>
          <span className="campo-etiqueta block">Llegaron</span>
          <div className={`mt-1.5 ${contenido}`}>
            <p className="text-sm font-semibold leading-tight tabular-nums text-tinta">
              {prenda.cantidad.toLocaleString("es-PE")} {prenda.cantidad === 1 ? "unidad" : "unidades"}
            </p>
          </div>
        </div>
      )}
      {/* En ancho, `contents` deja al campo y a las opciones como celdas de la fila; en angosto son una segunda línea. */}
      {/* En una hoja de una sola prenda con costo (Llevar al stock, la hoja de tallas), costo y precio van lado a lado y del mismo tamaño, y
          «¿Dónde vale?» debajo (Felipe 2026-11-12: «que estén alineados el costo y el precio y que ambos tengan el mismo tamaño»). */}
      <div
        className={
          sinNombre
            ? lado
              ? "grid grid-cols-2 items-start gap-x-3 gap-y-3"
              : "flex flex-wrap items-start gap-x-3 gap-y-2"
            : `col-span-2 flex flex-wrap items-start gap-x-3 gap-y-2 ${conCosto ? "@min-[1000px]:contents" : "@min-[820px]:contents"}`
        }
      >
        {conCosto && (
          <div className={lado ? "min-w-0" : "w-36 shrink-0"} data-costo-prenda={prenda.productoId}>
            <EnLaGuia guia={guia} id={idCampoCosto(prenda.productoId)}>
            <CampoTexto
              etiqueta={guia ? guia.etiqueta(idCampoCosto(prenda.productoId), "Costo") : "Costo"}
              aria-label={`Costo de ${nombre}`}
              inputMode="decimal"
              value={costo.valor}
              // sugerir-fijo: un costo es un monto de soles, no depende de nada elegido antes
              placeholder={costo.deLaLinea.trim() ? `S/\u00a0${costo.deLaLinea}` : "S/\u00a00.00"}
              onChange={(e) => onCosto(e.target.value)}
              tono={costo.problema ? "error" : undefined}
              pie={costo.problema ?? (hayCambio ? `Antes S/\u00a0${costo.antes.trim()}` : undefined)}
              sinPie={!costo.problema && !hayCambio}
              className="text-right font-semibold tabular-nums"
            />
            </EnLaGuia>
          </div>
        )}
        <div className={lado ? "min-w-0" : "w-36 shrink-0"} data-caja-precio>
          <EnLaGuia guia={guia} id={idCampoPrecio(prenda.productoId)}>
          <CampoTexto
            etiqueta={guia ? guia.etiqueta(idCampoPrecio(prenda.productoId), tituloPrecio) : tituloPrecio}
            aria-label={`Precio de venta de ${nombre}`}
            inputMode="decimal"
            value={editado?.valor ?? ""}
            // sugerir-fijo: un precio es un monto de soles, no depende de nada elegido antes
            placeholder={editado?.igual ? "Queda igual" : "S/\u00a00.00"}
            onChange={(e) => onValor(e.target.value)}
            tono={malEscrito || rechazo ? "error" : undefined}
            pie={malEscrito ?? (antesDelPrecio !== null ? `Antes ${monto(antesDelPrecio)}` : undefined)}
            sinPie={!malEscrito && antesDelPrecio === null}
            className="text-right font-semibold tabular-nums"
          />
          </EnLaGuia>
        </div>
        {conCosto && costo.soltado != null && (
          <p className={`text-sm text-secundario ${lado ? "col-span-2" : "basis-full"}`}>
            Habían entrado a {monto(costo.soltado)}.{" "}
            <button type="button" className="btn-cayla btn-enlace text-sm" onClick={() => onCosto(costoComoTexto(costo.soltado ?? null))}>
              Usar ese costo
            </button>
          </p>
        )}
        {conCosto && costo.soltado == null && "deAntes" in costo && costo.deAntes !== null && (
          <CostoDeAntesAlLado
            deAntes={costo.deAntes}
            vacia={costo.valor.trim() === ""}
            nombre={nombre}
            onIgual={(m, conTeclado) => {
              onCosto(costoComoTexto(m));
              // El botón se va al tocarlo: con el teclado, el cursor queda en la caja que acaba de llenar.
              if (conTeclado) enfocarCosto(prenda.productoId);
            }}
            className={lado ? "col-span-2" : "basis-full"}
          />
        )}
        <PrecioDeHoyAlLado
          editado={editado}
          sede={sede}
          nombre={nombre}
          onIgual={(conTeclado) => {
            onIgual();
            if (conTeclado) enfocarPrecio(prenda.productoId);
          }}
          className={lado ? "col-span-2" : "basis-full"}
        />
        {/* Tarea 8 de Recibir: el margen a la vista, bajo costo y precio, solo donde se ve el costo. Cambia con cada número que se escribe. */}
        {conCosto && duda && costoQueQueda !== null && costo.onConfirmar && (
          <AvisoCostoDudoso
            duda={duda}
            costo={costoQueQueda}
            nombre={nombre}
            onConfirmar={costo.onConfirmar}
            onUsar={(m) => onCosto(m.toFixed(2))}
            className={lado ? "col-span-2" : "basis-full"}
          />
        )}
        {conCosto && !duda && !sinMargen && <LineaMargen costo={costoQueQueda} precio={precioQueQueda} rasgos={rasgos} className={lado ? "col-span-2 -mt-1" : "basis-full"} />}
        {conCosto && costo.sinReferencia && <p className={`text-sm text-taupe ${lado ? "col-span-2" : "basis-full"}`}>No pude comparar con lo de antes.</p>}
        <div className={lado ? "col-span-2" : undefined}>
          <span className="campo-etiqueta block">¿Dónde vale?</span>
          <div className={`mt-1.5 ${sinNombre ? "flex min-h-10 items-center" : conCosto ? "@min-[1000px]:flex @min-[1000px]:min-h-10 @min-[1000px]:items-center" : "@min-[820px]:flex @min-[820px]:min-h-10 @min-[820px]:items-center"}`}>
            {soloSede ? (
              // Una terminal (Felipe 2026-10-26, ADR-0531): solo su sede; la base no le deja cambiar el de todas.
              <p className="text-sm text-taupe">Solo en {sede}: las otras sedes no cambian.</p>
            ) : (
              <ElegirOpcion
                chico
                etiqueta={`Dónde vale el precio de venta de ${nombre}`}
                // Felipe 2026-10-26: la primera opción es la sede que recibe y viene marcada; «Todas las sedes» es la segunda.
                opciones={[
                  { valor: "sede", texto: `Solo ${sede}` },
                  { valor: "todas", texto: "Todas las sedes" },
                ]}
                valor={alcance}
                onValor={(v) => onAlcance(v as "todas" | "sede")}
              />
            )}
          </div>
        </div>
      </div>
      {revisar && precioQueQueda !== null && costoQueQueda !== null && (
        <div className="col-span-full" data-revisar-precio={prenda.productoId}>
          <p className="text-sm text-taupe">{textoRevisarAlRecibir(revisar)}</p>
          <PropuestaDePrecio
            origen="recepcion"
            productoId={prenda.productoId}
            categoriaId=""
            tejidoId=""
            referencia={prenda.nombre ?? ""}
            descripcion=""
            costoBase={String(costoQueQueda)}
            precioBase={editado?.valor ?? ""}
            onUsar={onValor}
          />
        </div>
      )}
      {/* El motivo va bajo la fila, a todo el ancho (el campo es angosto y un motivo largo se partía en una columna), con el pie de error de siempre. */}
      {rechazo && (
        <p role="alert" className="col-span-full text-sm leading-tight text-rojo-profundo">
          <span className="pie-error trazo-dibuja anim-revelar">
            <CircleAlert aria-hidden />
            <span>{rechazo}</span>
          </span>
        </p>
      )}
    </div>
  );
}

/** Una caja dentro de la guía de foco de su hoja; sin guía (la prenda todavía no entra), la caja sola. */
function EnLaGuia({ guia, id, children }: { guia: GuiaCampos | undefined; id: string; children: ReactNode }) {
  return guia ? (
    <CampoGuiado id={id} guia={guia}>
      {children}
    </CampoGuiado>
  ) : (
    children
  );
}

/**
 * «La última vez costó S/ 45.00, el 3 de diciembre» y «Costó igual», al lado de la caja del costo. La caja va vacía a propósito: si trajera el costo
 * de antes ya escrito, una subida pasaría sin que nadie la mire.
 */
function CostoDeAntesAlLado({ deAntes, vacia, nombre, onIgual, className }: { deAntes: CostoDeAntes | undefined; vacia: boolean; nombre: string; onIgual: (monto: number, conTeclado: boolean) => void; className: string }) {
  if (!deAntes) return <LoUltimo className={className} />;
  const igual = montoDeAntes(deAntes);
  return (
    <LoUltimo
      frase={fraseDelCostoDeAntes(deAntes, hoyLima(), monto)}
      boton={vacia && igual !== null ? { texto: "Costó igual", lector: `Costó igual: ${monto(igual)} por cada ${nombre}`, alTocar: (conTeclado) => onIgual(igual, conTeclado) } : null}
      className={className}
    />
  );
}

/** «Hoy se vende a S/ 59.90» y «Queda igual», al lado de la caja del precio. Con tallas que valen distinto, el botón las deja a cada una como está. */
function PrecioDeHoyAlLado({ editado, sede, nombre, onIgual, className }: { editado: PrecioEditado | undefined; sede: string; nombre: string; onIgual: (conTeclado: boolean) => void; className: string }) {
  if (!editado || editado.actual === undefined) return <LoUltimo className={className} />;
  const frase = fraseDelPrecioDeHoy(editado, sede, monto);
  if (!frase) return null;
  return (
    <LoUltimo
      frase={{ ...frase, despues: editado.igual && editado.valor === "" ? ", y queda igual." : "." }}
      boton={editado.valor.trim() === "" && !editado.igual ? { texto: "Queda igual", lector: `Queda igual: ${nombre} se sigue vendiendo a ${frase.monto}`, alTocar: onIgual } : null}
      className={className}
    />
  );
}

/** Lo último de una caja, en una línea con su botón. El botón solo está con la caja vacía (no pisa lo escrito) y su lugar se conserva; sin `frase`
 *  todavía se está leyendo y se guarda el lugar. */
function LoUltimo({ frase, boton = null, className }: { frase?: { antes: string; monto: string; despues: string }; boton?: { texto: string; lector: string; alTocar: (conTeclado: boolean) => void } | null; className: string }) {
  if (!frase) return <div aria-hidden className={`min-h-12 sm:min-h-10 ${className}`} />;
  return (
    <div className={`flex min-h-12 items-center gap-x-3 sm:min-h-10 ${className}`} data-lo-ultimo>
      <p className="min-w-0 flex-1 text-sm text-secundario">
        {frase.antes} <span className="whitespace-nowrap font-medium tabular-nums text-tinta">{frase.monto}</span>
        {frase.despues}
      </p>
      {boton && (
        <button type="button" className="btn-cayla btn-secundario btn-chico shrink-0" aria-label={boton.lector} onClick={(e) => boton.alTocar(e.detail === 0)}>
          {boton.texto}
        </button>
      )}
    </div>
  );
}
