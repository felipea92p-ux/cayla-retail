"use client";

import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { Globito } from "@/components/ui/Globito";
import { Plus } from "lucide-react";
import { money } from "@/lib/money";
import type { ItemCarrito, VarianteBusqueda } from "@/components/PuntoDeVenta";
import { colorInicial, puntosAVista, resumenDePrenda, type GrupoCatalogo, type PrendaCatalogo } from "@/lib/catalogo-grupos";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { precargarMiniaturas } from "@/components/ui/precargar-miniaturas";
import { SIZES_OPCIONES_VENDER, SIZES_TARJETA_VENDER as SIZES_FOTO } from "@/lib/fotos-tamanos";
import { textoOtrasSedes } from "@/lib/stock-por-sede";
import { listaDicha } from "@/lib/lista-dicha";
import { motivoNoCobrable, textoPieSinStock, tooltipTallaSinPiso } from "@/lib/vender-stock-local";
import { estiloMosaicoColor } from "@/lib/color-prenda-reglas";
import { fotoQueDistingue, inicialDeEstampado } from "@/lib/color-estampado-reglas";
import { MuestraEstampado } from "@/components/ui/MuestraEstampado";
import { MosaicoPrenda } from "@/components/MosaicoPrenda";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { InsigniaEmpresa } from "@/components/InsigniaEmpresa";
import { fondoDelPunto } from "@/lib/color-combinado";

/** Cuántos puntos de color entran en la tarjeta más angosta (un celular de 320 px, dos columnas): con más, «+N». */
const PUNTOS_A_LA_VISTA = 5;

type Color = GrupoCatalogo<VarianteBusqueda>;

type Props = {
  prenda: PrendaCatalogo<VarianteBusqueda>;
  bloqueado: boolean;
  carrito: ItemCarrito[];
  /** Turno de la tarjeta en la cascada de entrada. */
  indice: number;
  /** El pulso del tope si esta prenda es la que se pidió de más (ver `topeTarjeta` en `PuntoDeVenta`). */
  pulsoTope: number | null;
  onAgregar: (v: VarianteBusqueda) => void;
  /** Tocar la prenda (o «+N»): el padre abre «Todo de la prenda» en el color que se está viendo. */
  onAbrir: (clave: string, colorClave: string | undefined) => void;
  /** «Precio de Trujillo» bajo el precio si este color se vende aquí a precio propio (Felipe 2026-10-09). */
  etiquetaPrecioSede: string;
  /** La tarjeta es un resultado del buscador (ADR-0744): si aquí no queda, dice en qué otra sede hay. */
  buscando: boolean;
  /** El color que coincide con lo escrito; sin búsqueda, ninguno. */
  colorPedido?: string;
};

/**
 * La tarjeta de una prenda en la grilla de Vender (ADR-0323). Los puntos ELIGEN el color (en escritorio, pasar el mouse
 * lo anticipa) y la tarjeta cambia a ese color; debajo va lo que falta elegir: las tallas de ese color, o «Agregar» si
 * la prenda es de talla única. Con color y talla conocidos son dos toques y ninguna ventana.
 *
 * El color elegido es estado local de PRESENTACIÓN (como `catalogoAbierto` del panel, ADR-0043): no cambia nada de
 * negocio y vivir en el padre haría redibujar el ticket con cada punto.
 */
export function TarjetaPrenda({ prenda, bloqueado, carrito, indice, pulsoTope, onAgregar, onAbrir, etiquetaPrecioSede, buscando, colorPedido }: Props) {
  const [fijo, setFijo] = useState<string | null>(null);
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);
  const buscar = (clave: string | null) => (clave ? prenda.colores.find((c) => c.clave === clave) : undefined);
  // Otra búsqueda que pide otro color suelta el que se había tocado. Ajuste en el render, como el fundido de abajo.
  const [pedidoPrevio, setPedidoPrevio] = useState(colorPedido);
  if (pedidoPrevio !== colorPedido) {
    setPedidoPrevio(colorPedido);
    if (colorPedido) setFijo(null);
  }
  // Si el color fijado desaparece (se vendió y «Solo con stock» lo escondió), vuelve al inicial sin quedar colgado.
  const elegido = buscar(fijo) ?? buscar(colorPedido ?? null) ?? colorInicial(prenda);
  const mostrado = buscar(vistaPrevia) ?? elegido;

  // Fundido entre colores: la capa del color anterior queda debajo hasta que la nueva termina de aparecer. Ajuste EN EL
  // RENDER (mismo idioma que `filtroPrevio` del panel), sin un efecto aparte.
  const [enPantalla, setEnPantalla] = useState(mostrado?.clave);
  const [saliente, setSaliente] = useState<string | null>(null);
  if (mostrado && enPantalla !== mostrado.clave) {
    setSaliente(enPantalla ?? null);
    setEnPantalla(mostrado.clave);
  }
  if (!elegido || !mostrado) return null;

  const sinStock = prenda.stockTotal === 0;
  const soloEnAlmacen = sinStock && prenda.almacenTotal > 0;
  // Buscando, lo sin stock apaga solo la foto: lo que dice (dónde hay, «Apartada») es justo lo que se buscó y tiene que leerse.
  const apagaSoloLaFoto = sinStock && (soloEnAlmacen || buscando);
  const enCarrito = prenda.colores.reduce(
    (acc, c) => acc + c.tallas.reduce((a, t) => a + (carrito.find((it) => it.claveLinea === t.variante.varianteId)?.cantidad ?? 0), 0),
    0,
  );
  const { aVista, resto } = puntosAVista(prenda.colores, elegido.clave, PUNTOS_A_LA_VISTA);
  const nombre = prenda.referencia;
  const nombreColor = [nombre, elegido.color].filter(Boolean).join(" ");

  function elegir(c: Color) {
    setFijo(c.clave);
    setVistaPrevia(null);
  }
  // Flechas dentro del grupo de colores (radio): se mueve la elección, como cualquier grupo de opciones.
  function alTecladoPuntos(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    e.stopPropagation();
    const i = aVista.findIndex((c) => c.clave === elegido!.clave);
    const siguiente = aVista[(i + (e.key === "ArrowRight" ? 1 : -1) + aVista.length) % aVista.length];
    if (!siguiente) return;
    elegir(siguiente);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-color="${CSS.escape(siguiente.clave)}"]`)?.focus();
  }

  const piso = elegido.stockTotal;
  const almacen = elegido.almacenTotal;
  // Buscando y sin nada aquí de este color: dónde sí hay, sumado por sede (antes lo decía la lista de resultados).
  const enOtrasSedes = buscando && piso === 0 && almacen === 0 ? otrasSedesDelColor(elegido) : [];
  const capa = (c: Color, entra: boolean) => {
    const v = c.tallas[0]?.variante;
    // Sin foto: el ícono de su categoría sobre el COLOR de la prenda (`MosaicoPrenda`, el mismo del buscador).
    const sinFoto = <MosaicoPrenda colorHex={v?.colorHex} prefijo={v?.categoriaPrefijo} familia={v?.categoriaFamilia ?? null} categoria={v?.categoria} forma="grilla" className="h-full w-full !rounded-none" />;
    return (
      <div
        key={c.clave}
        className={`vg-capa ${entra && saliente ? "vg-capa-entra" : ""}`}
        onAnimationEnd={entra ? (e) => e.target === e.currentTarget && setSaliente(null) : undefined}
      >
        {c.fotoUrl ? (
          <ImagenDePrenda src={c.fotoUrl} alt={[nombre, c.color].filter(Boolean).join(" ")} fill sizes={SIZES_FOTO} className="object-cover transition-transform duration-(--t-momento) ease-[var(--ease-cayla)] group-hover:scale-[1.04]" fondo={v?.colorHex} fallback={sinFoto} />
        ) : (
          sinFoto
        )}
        {c.color && (
          <span className="vg-capa-nombre absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-papel/90 px-2 py-0.5 text-sm font-semibold text-tinta">
            {c.color}
          </span>
        )}
      </div>
    );
  };

  return (
    <article
      data-guia="vender.prenda"
      aria-label={nombre}
      style={{ "--i": Math.min(indice, 11) } as CSSProperties}
      // Toda la prenda sin nada en el piso: «solo en el almacén» se distingue de «agotada» (D-40). Al 55 % el ámbar ya
      // no se leía, así que en ese caso se apaga solo la foto.
      // Con el mouse encima, las fotos de los otros colores empiezan a bajar: al pasar por un punto de color la foto ya está.
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return;
        // La foto de la hoja de opciones (la del color elegido) se adelanta: tocar la prenda abre la hoja con la foto ya lista.
        precargarMiniaturas([elegido?.fotoUrl], SIZES_OPCIONES_VENDER);
        precargarMiniaturas(prenda.colores.map((c) => c.fotoUrl), SIZES_FOTO);
      }}
      // «B · Foto al aire» (vender-vidrio-2026-11): sin tarjeta; la foto es la pieza y lo demás va plano debajo (vidrio/vender.css).
      data-estado={soloEnAlmacen ? "almacen" : sinStock ? "agotada" : undefined}
      className={`pv-prenda anim-entra group relative flex h-full flex-col gap-2 ${sinStock && !apagaSoloLaFoto ? "opacity-55" : ""}`}
    >
      {/* Toda la tarjeta abre «Todo de la prenda». Botón superpuesto (no `<article onClick>`) para teclado y lectores de
          pantalla; los puntos, las tallas y «Agregar» van por encima (`z-10`). */}
      <button
        type="button"
        onClick={() => onAbrir(prenda.clave, elegido.clave)}
        disabled={bloqueado}
        aria-label={`Ver todos los colores y tallas de ${nombre}`}
        data-guia="vender.prenda-abrir"
        className="pv-prenda-abrir absolute inset-0 cursor-pointer disabled:cursor-default"
      />
      <div className={`pv-prenda-foto pointer-events-none relative aspect-square overflow-hidden vd-hundido ${apagaSoloLaFoto ? "opacity-55" : ""}`}>
        {saliente && buscar(saliente) && capa(buscar(saliente)!, false)}
        {capa(mostrado, true)}
      </div>

      <div className="pointer-events-none">
        {/* Dos líneas: en un celular de 320 la tarjeta mide ~140 px y una sola dejaba «Pantalón…» sin decir cuál. */}
        <p className="line-clamp-2 text-sm leading-snug font-semibold text-tinta">{nombre}</p>
        <p className="mt-0.5 text-sm text-tinta/55">{resumenDePrenda(prenda)}</p>
        {/* ADR-0505: en Lima, «CLAURE» bajo el nombre, para no venderla como la blusa de CAYLA que se le parece. */}
        <InsigniaEmpresa nombre={elegido.tallas[0]?.variante.empresa} className="mt-1" />
      </div>

      {prenda.colores.length > 1 && (
        <div role="radiogroup" aria-label={`Color de ${nombre}`} data-guia="vender.prenda-colores" onKeyDown={alTecladoPuntos} className="relative z-10 flex flex-wrap items-center gap-1" onPointerLeave={() => setVistaPrevia(null)}>
          {aVista.map((c) => {
            const estado = c.stockTotal > 0 ? "piso" : c.almacenTotal > 0 ? "almacen" : "agotado";
            const activo = c.clave === elegido.clave;
            const detalle = estado === "almacen" ? ", solo en el almacén" : estado === "agotado" ? ", sin stock aquí" : "";
            const variante = c.tallas[0]?.variante;
            const fotoEstampado = variante?.colorEstampado ? fotoQueDistingue(c.fotoUrl, prenda.colores.map((x) => x.fotoUrl)) : null;
            return (
              <button
                key={c.clave}
                type="button"
                role="radio"
                aria-checked={activo}
                tabIndex={activo ? 0 : -1}
                data-color={c.clave}
                data-estado={estado}
                disabled={bloqueado}
                onClick={() => elegir(c)}
                onPointerEnter={(e) => e.pointerType === "mouse" && setVistaPrevia(c.clave)}
                title={`${c.color ?? "Sin color"}${detalle}`}
                aria-label={`${c.color ?? "Sin color"}${detalle}`}
                className="vg-punto"
              >
                {fotoEstampado ? (
                  <i className="vg-punto-foto"><MuestraEstampado fotoUrl={fotoEstampado} hex={variante?.colorHex} /></i>
                ) : variante?.colorEstampado && inicialDeEstampado(c.color) ? (
                  // Sin foto que lo distinga, dos estampados del mismo color serían dos puntos iguales (ADR-0634): la letra los separa.
                  <i aria-hidden data-color-dato className="vg-punto-inicial" style={{ backgroundColor: estiloMosaicoColor(variante.colorHex)?.fondo ?? "var(--color-hueso)", color: estiloMosaicoColor(variante.colorHex)?.trazo ?? "var(--color-tinta-fija)" }}>
                    {inicialDeEstampado(c.color)}
                  </i>
                ) : (
                  // Una mezcla («Hueso con azul», ADR-0643) parte su punto: la base a la izquierda.
                  <i style={{ background: fondoDelPunto(estiloMosaicoColor(variante?.colorHex)?.fondo, variante?.colorTonos) ?? "var(--color-hueso)" /* beige-fijo: muestra de prenda sin color, el beige es el dato */ }} />
                )}
              </button>
            );
          })}
          {resto > 0 && (
            <button
              type="button"
              onClick={() => onAbrir(prenda.clave, elegido.clave)}
              disabled={bloqueado}
              aria-label={`Ver los ${prenda.colores.length} colores de ${nombre}`}
              className="pv-talla h-[1.625rem] min-w-[1.875rem] px-1.5 text-xs font-semibold tabular-nums text-tinta/70"
            >
              +{resto}
            </button>
          )}
        </div>
      )}

      {/* Lo que falta elegir. `key` por color: al cambiar de color, las tallas entran en cascada corta. */}
      <div key={elegido.clave} className="relative z-10 flex min-h-8 flex-wrap gap-1" aria-label={prenda.tallaUnica ? undefined : "Tallas"}>
        {prenda.tallaUnica ? (
          <BotonAgregar color={elegido} bloqueado={bloqueado} onAgregar={onAgregar} />
        ) : (
          elegido.tallas.map((t, i) => (
            <CasillaTalla key={t.variante.varianteId} t={t} i={i} nombre={nombreColor} precioBase={elegido.precioMin} bloqueado={bloqueado} onAgregar={onAgregar} />
          ))
        )}
        {enOtrasSedes.length > 0 && <span className="self-center text-sm text-secundario">{listaDicha(enOtrasSedes)}</span>}
      </div>

      {/* `flex-wrap` + `whitespace-nowrap`: a 375 px la tarjeta mide ~140 px; si precio y stock no caben en una fila, el
          stock baja entero a la siguiente en vez de partirse encima del precio. */}
      <div className="pointer-events-none mt-auto flex flex-wrap items-end justify-between gap-x-2 pt-1">
        <span className="flex flex-col">
          <span className="text-sm font-bold tabular-nums text-tinta">
            {elegido.precioMin === elegido.precioMax ? money(elegido.precioMin) : `desde ${money(elegido.precioMin)}`}
          </span>
          {/* Para la colaboradora, no para el cliente: este precio es el de su tienda, distinto del de las demás. */}
          {elegido.tallas.some((t) => t.variante.precioDeSede) && (
            <span className="whitespace-nowrap text-sm font-semibold text-ambar-profundo">{etiquetaPrecioSede}</span>
          )}
        </span>
        {/* En una tienda es solo el PISO del color elegido; en el Taller (sin almacén) es todo lo de la sede. */}
        <span className={`whitespace-nowrap text-sm tabular-nums ${piso === 0 && almacen > 0 ? "text-ambar-profundo" : piso > 0 ? "text-tinta/60" : textoPieSinStock(elegido.tallas.map((t) => t.variante)) === "Apartada" ? "text-pizarra" : "text-rojo-profundo"}`}>
          {piso > 0
            ? `${piso} ${elegido.separaPiso ? "en piso" : "en sede"}${almacen > 0 ? ` · ${almacen} alm.` : ""}`
            : almacen > 0
              ? `${almacen} en almacén`
              : textoPieSinStock(elegido.tallas.map((t) => t.variante))}
        </span>
      </div>

      {/* Tope de stock: velo rojo suave que respira dos veces y se apaga solo (`anim-tope`). El aviso de arriba es el que
          se lee con lector de pantalla. */}
      {pulsoTope !== null && (
        <span
          key={`tope-${pulsoTope}`}
          aria-hidden
          className="anim-tope pv-prenda-tope pointer-events-none absolute inset-0 z-20 overflow-hidden bg-rojo/[0.06] shadow-lg shadow-rojo/25 ring-1 ring-inset ring-rojo/50"
        >
          <span className="anim-tope-barrido absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-rojo/15 to-transparent" />
          <span className="label-cayla absolute top-3 left-3 rounded-full bg-papel/90 px-2 py-0.5 text-xs text-rojo-profundo">Máximo alcanzado</span>
        </span>
      )}

      {/* El globito se re-asienta cada vez que cambia la cantidad (`key`). */}
      <Globito n={enCarrito} esquina late etiqueta="en el ticket" className="absolute top-2 right-2 z-20" />
    </article>
  );
}

/** «4 en LIM»: lo que hay de un color en cada otra sede, sumando sus tallas. */
function otrasSedesDelColor(color: Color): string[] {
  const porSede = new Map<string, number>();
  for (const t of color.tallas) for (const o of t.variante.stockOtrasSedes ?? []) porSede.set(o.sede, (porSede.get(o.sede) ?? 0) + o.cantidad);
  return [...porSede].sort((a, b) => b[1] - a[1]).map(([sede, cantidad]) => `${cantidad} en ${sede}`);
}

/** Prenda de talla única: el último toque es «Agregar» con el color a la vista (se ve lo que va a entrar al ticket). */
function BotonAgregar({ color, bloqueado, onAgregar }: { color: Color; bloqueado: boolean; onAgregar: (v: VarianteBusqueda) => void }) {
  const t = color.tallas[0];
  if (!t) return null;
  const motivo = motivoNoCobrable(t.variante);
  const base =
    "pv-talla vg-entra label-cayla flex h-8 min-w-0 flex-1 items-center justify-center gap-1.5 px-2 text-xs active:translate-y-px";
  if (motivo === "cobrable")
    return (
      <button
        type="button"
        onClick={() => onAgregar(t.variante)}
        disabled={bloqueado}
        aria-label={`Agregar ${t.variante.referencia} ${color.color ?? ""}`.trim()}
        data-talla="piso"
        className={`${base} text-tinta hover:text-crema`}
      >
        <Plus aria-hidden className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{color.color ? `Agregar · ${color.color}` : "Agregar"}</span>
      </button>
    );
  // En el almacén de esta sede: tocarlo deja que `agregar()` ofrezca registrar la bajada (ADR-0321).
  if (motivo === "en_almacen")
    return (
      <button
        type="button"
        onClick={() => onAgregar(t.variante)}
        disabled={bloqueado}
        aria-label={`${t.variante.referencia} ${color.color ?? ""}: ${t.almacenAqui} en el almacén`.trim()}
        data-talla="almacen"
        className={`${base} text-ambar-profundo`}
      >
        <span className="truncate">{t.almacenAqui} en el almacén</span>
      </button>
    );
  return (
    <span data-talla={motivo === "apartada" ? "apartada" : "agotada"} className={`${base} cursor-default ${motivo === "apartada" ? "text-pizarra" : "text-tinta/40"}`}>
      <span className="truncate">{motivo === "apartada" ? "Apartada" : "Sin stock aquí"}</span>
    </span>
  );
}

/**
 * Una talla del color elegido: tocarla AGREGA esa variante. Agotada se queda a la vista, tachada (no es lo mismo «no hay
 * M» que «no existe M»); con el piso en 0 y prendas en el almacén de esta sede no se tacha (D-40): punteada en ámbar y,
 * al tocarla, el aviso ofrece agregarla registrando la bajada (ADR-0321).
 */
function CasillaTalla({
  t,
  i,
  nombre,
  precioBase,
  bloqueado,
  onAgregar,
}: {
  t: Color["tallas"][number];
  i: number;
  nombre: string;
  precioBase: number;
  bloqueado: boolean;
  onAgregar: (v: VarianteBusqueda) => void;
}) {
  const estilo = { "--i": i } as CSSProperties;
  // Cada talla es una gota, como las píldoras de filtro (vidrio/vender.css): `data-talla` dice cuál es su cara.
  const base = "pv-talla vg-entra label-cayla flex h-8 min-w-8 items-center justify-center px-2 text-xs";
  if (t.stockAqui <= 0 && t.almacenAqui > 0)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            style={estilo}
            onClick={() => onAgregar(t.variante)}
            disabled={bloqueado}
            aria-label={`Talla ${t.talla} de ${nombre}: ${t.almacenAqui} en el almacén`}
            data-talla="almacen"
            className={`${base} text-ambar-profundo active:translate-y-px`}
          >
            {t.talla}
          </button>
        </TooltipTrigger>
        <TooltipContent sideOffset={4}>{`${t.almacenAqui} en el almacén · si la tienes en la mano, tócala: se registra la bajada`}</TooltipContent>
      </Tooltip>
    );
  if (t.stockAqui > 0)
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            style={estilo}
            onClick={() => onAgregar(t.variante)}
            disabled={bloqueado}
            aria-label={`Agregar ${nombre} talla ${t.talla}`}
            data-talla="piso"
            className={`${base} text-tinta hover:text-crema active:translate-y-px`}
          >
            {t.talla}
          </button>
        </TooltipTrigger>
        <TooltipContent sideOffset={4}>
          {[`${t.stockAqui} aquí`, textoOtrasSedes(t.variante.stockOtrasSedes ?? []), t.variante.precio !== precioBase ? money(t.variante.precio) : null].filter(Boolean).join(" · ")}
        </TooltipContent>
      </Tooltip>
    );
  // Sin piso: el tooltip dice dónde sí hay. `tabIndex` para leerlo con teclado; no es botón porque no agrega nada.
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          style={estilo}
          aria-label={`Talla ${t.talla} ${motivoNoCobrable(t.variante) === "apartada" ? "apartada para un cliente" : "sin stock aquí"}`}
          data-talla={motivoNoCobrable(t.variante) === "apartada" ? "apartada" : "agotada"}
          className={`${base} outline-none ${
            // Agotada: tachada. Apartada para un cliente: SIN tachar y en el token informativo.
            motivoNoCobrable(t.variante) === "apartada" ? "text-pizarra" : "text-tinta/35 line-through"
          }`}
        >
          {t.talla}
        </span>
      </TooltipTrigger>
      <TooltipContent sideOffset={4}>{tooltipTallaSinPiso(t.variante, textoOtrasSedes(t.variante.stockOtrasSedes ?? []))}</TooltipContent>
    </Tooltip>
  );
}
