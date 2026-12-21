"use client";

import { useRef, useState } from "react";
import { Lock } from "lucide-react";
import { FichaDeConsumoHoja } from "@/components/orden-produccion/FichaDeConsumoHoja";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Boton, HiloEnEspera } from "@/components/ui/campos";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { Punto } from "@/components/alta-producto/ElegirColores";
import { InterruptorCatalogoIA } from "@/components/alta-producto/FotosDeColores";
import { tonosDeMezcla } from "@/lib/color-combinado";
import { esFotoIA } from "@/lib/foto-catalogo-reglas";
import { vistaDeFotos, type FotoLocal } from "@/lib/fotos-por-color-reglas";
import { compararTallas } from "@/lib/tallas";
import type { FilaFicha } from "@/lib/variantes-ficha-reglas";
import type { PendienteFicha } from "@/lib/producto-ficha-guia";
import { rangoDePrecios, tonoDeBarra } from "@/lib/matriz-ficha-reglas";
import { useSubirFotos, type FotoSubida } from "./useSubirFotos";
import type { CatalogoIA } from "./useCatalogoIA";
import { Chip } from "@/components/ui/Chip";
import type { ContextoFicha } from "./piezas";
import type { StockFicha } from "./useStockFicha";
import { numeroDeMonto } from "@/lib/monto-plata-reglas";
import type { PuertaDeLaFicha } from "@/lib/ficha-consumo-datos";

// Panel del taller (maqueta B, Felipe 2026-10-02): la columna derecha que usa el ancho que ADR-0257 dejó libre. Es la identidad
// visual de la prenda en vivo —la foto del color elegido, sus colores, el stock por talla de ese color, el precio y lo que le falta—
// para que quien ajusta precios o stock a la izquierda vea de un vistazo qué le falta sin bajar a buscarlo.
//
// NO es un segundo lugar para guardar (ADR-0257: guardar es solo la barra de abajo). Lo que hace aquí es lo mismo que hace la
// izquierda, por el mismo camino: el stock de cada talla se ve con su candado (tocarlo abre «Ajustar stock» en Existencias, ADR-0494), y
// «Cambiar foto» sube la foto con la misma revisión de siempre (`useSubirFotos`, ADR-0228) y la deja en la ficha hasta «Revisar y
// guardar», como cualquier foto de la sección «Fotos».

export function PanelDelTaller({
  ctx,
  filas,
  colores,
  colorMostrado,
  onElegirColor,
  fotosVista,
  onFotosSubidas,
  stock,
  onAjustar,
  pendientes,
  completadaAqui,
  onIrPendiente,
  campana = null,
  fichaConsumo = null,
  deshabilitado,
  catalogo,
}: {
  ctx: ContextoFicha;
  filas: readonly FilaFicha[];
  /** Los colores que la prenda vende hoy, en el orden de la ficha. */
  colores: readonly string[];
  /** El color que el panel muestra (el elegido, o el que tiene el mouse encima en la matriz). */
  colorMostrado: string | null;
  onElegirColor: (c: string | null) => void;
  fotosVista: readonly FotoLocal[];
  /** Fotos recién subidas desde el panel: van al color mostrado y pasan a ser su portada. */
  onFotosSubidas: (nuevas: FotoSubida[]) => void;
  stock: StockFicha;
  /** El candado de una talla guardada: abre «Ajustar stock» (la puerta a Existencias, ADR-0494). `etiqueta` es «Blanco · S». */
  onAjustar: (varianteId: string, etiqueta: string) => void;
  pendientes: readonly PendienteFicha[];
  completadaAqui: boolean;
  onIrPendiente: (p: PendienteFicha, colorSinFoto: string | null) => void;
  /** Lo que cobra la caja hoy con la campaña de la prenda, o lo que cobrará al guardar (`fraseCajaCobra`, ADR-0472). `null` = sin
   *  campaña: la tarjeta dice solo el precio, como siempre. */
  campana?: { texto: string; alGuardar: boolean } | null;
  /** La puerta de la ficha de consumo (ADR-0513): con ella se dibuja la tarjeta que abre su hoja. `null` = sin tarjeta. */
  fichaConsumo?: (PuertaDeLaFicha & { productoId: string; referencia: string }) | null;
  deshabilitado: boolean;
  /** «Catálogo con IA»: encendido, «Cambiar foto» abre la hoja de ángulos en vez de subir tal cual. */
  catalogo: CatalogoIA;
}) {
  const n = ctx.nombres;
  const [fichaAbierta, setFichaAbierta] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const { elegir, ocupado } = useSubirFotos({ onSubidas: onFotosSubidas });

  const vista = vistaDeFotos(colores, fotosVista as FotoLocal[]);
  const tarjeta = vista.tarjetas.find((t) => t.codigo === colorMostrado);
  const propia = tarjeta?.fotos[0] ?? null;
  const foto = propia ?? vista.general.fotos[0] ?? null;
  // «Catálogo con IA» en el panel (formidable, 2026-11-13): la persona trabaja aquí, así que aquí se ve la foto que se prepara y aquí se
  // vuelve a la suya. Antes el panel decía «Sin foto todavía» mientras la IA trabajaba y «Usar mi foto» vivía solo en la sección «Fotos».
  const preparandoAqui = catalogo.preparandoDe(colorMostrado);
  const alternativa = propia && !preparandoAqui ? catalogo.alternativa(propia) : null;
  const sinFoto = (c: string) => vista.tarjetas.find((t) => t.codigo === c)?.estado === "sin-foto";
  const color = (c: string | null) => ctx.colores.find((x) => x.codigo === c);
  // Una mezcla («Negro con crudo», ADR-0643) parte su muestra con los tonos de sus colores, la base a la izquierda.
  const porCodigo = new Map(ctx.colores.map((x) => [x.codigo, x] as const));
  const tonos = (c: string | null) => {
    const col = color(c);
    return col ? tonosDeMezcla(col, porCodigo) : null;
  };

  const delColor = filas
    .filter((f) => f.activo && f.colorCodigo === colorMostrado)
    .slice()
    .sort((a, b) => compararTallas(n.talla(a.tallaId), n.talla(b.tallaId)));
  const numero = (f: FilaFicha) => (f.id && f.guardada ? stock.numero(f.id) : stock.numeroNueva(f.clave));
  const max = Math.max(1, ...delColor.map(numero));

  const precios = filas
    .filter((f) => f.activo)
    .map((f) => numeroDeMonto(f.precio))
    .filter((p) => p > 0);
  const primerSinFoto = colores.find(sinFoto) ?? null;
  const pendiente = pendientes[0];

  return (
    // Pegado bajo la cabecera fija de 64 px (`top-20`: con `top-6` la foto quedaba debajo de ella) y con tope de alto: si el panel mide más
    // que la ventana, corre por su cuenta en vez de esconder su pie hasta el final del formulario.
    <aside
      aria-label="Identidad y stock de la prenda"
      className="taller-panel scroll-cayla min-w-0 @min-[50rem]:sticky @min-[50rem]:top-20 @min-[50rem]:max-h-[calc(100dvh-6rem)] @min-[50rem]:overflow-y-auto"
    >
      <div data-guia="editar.foto" className="taller-panel-foto">
        <div className="taller-foto-grande">
          {preparandoAqui ? (
            // La foto que se prepara, atenuada con el hilo de espera: lo mismo que su tarjeta en «Fotos».
            <div aria-busy className="absolute inset-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- vista local (blob:), no pasa por el optimizador */}
              <img src={preparandoAqui} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40 grayscale-[.4]" />
              <span className="absolute inset-0 grid place-content-center justify-items-center gap-2 text-sm font-medium text-tinta">
                <span className="relative block h-[2px] w-28">
                  <HiloEnEspera />
                </span>
                Preparando…
              </span>
            </div>
          ) : foto ? (
            <ImagenDePrenda key={foto.url} src={foto.url} alt="" fill sizes="340px" className="taller-foto-img object-cover" fallback={null} />
          ) : (
            <div className="taller-foto-vacia">{colorMostrado ? `Sin foto de ${n.color(colorMostrado)} todavía` : "Sin fotos todavía"}</div>
          )}
          {alternativa && (
            <span className="absolute left-3 top-3 z-[2] flex items-center gap-2 rounded-full bg-papel/95 py-1 pl-1.5 pr-3">
              {propia && esFotoIA(propia.url) && <Chip tono="pizarra">Con IA</Chip>}
              <button type="button" disabled={deshabilitado} onClick={alternativa.usar} className="btn-cayla btn-enlace text-sm">
                {alternativa.texto}
              </button>
            </span>
          )}
          {colorMostrado && (
            <span className="taller-tagcolor">
              <span className="grid h-[9px] w-[9px] place-items-center overflow-hidden rounded-full">
                <span className="block scale-[1.1]">
                  <Punto hex={color(colorMostrado)?.hex ?? null} familia={color(colorMostrado)?.familiaColor} tonos={tonos(colorMostrado)} />
                </span>
              </span>
              {n.color(colorMostrado)}
            </span>
          )}
          <button
            type="button"
            className="taller-btn-foto"
            data-sin-foto={!propia || undefined}
            disabled={deshabilitado || ocupado || Boolean(preparandoAqui)}
            onClick={() => archivo.current?.click()}
          >
            {propia ? "Cambiar foto" : "+ Agregar foto"}
          </button>
          <input
            ref={archivo}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            hidden
            onChange={(e) => {
              const archivos = [...(e.target.files ?? [])];
              e.target.value = "";
              if (archivos.length === 0) return;
              if (catalogo.encendido) catalogo.abrir(archivos, colorMostrado);
              else elegir(archivos, colorMostrado);
            }}
          />
        </div>
        {/* La misma opción de «Fotos por color», aquí donde se sube la foto: esa sección entra plegada y quien cambiaba la foto desde el panel
            no veía que existía (Felipe 2026-12-16). Sin colores es lo último de la tarjeta y cierra con su aire. */}
        {catalogo.disponible && (
          <div className="px-3.5 pt-3 last:pb-3.5" data-guia="editar.foto-catalogo-ia">
            <InterruptorCatalogoIA catalogo={catalogo} disabled={deshabilitado} />
          </div>
        )}
        {colores.length > 0 && (
          <div className="taller-swatches">
            {colores.map((c) => {
              const col = color(c);
              return (
                <button
                  key={c}
                  type="button"
                  className="taller-swatch"
                  aria-pressed={c === colorMostrado}
                  data-sin-foto={sinFoto(c) || undefined}
                  title={sinFoto(c) ? `${n.color(c)} — sin foto` : n.color(c)}
                  aria-label={n.color(c)}
                  onClick={() => onElegirColor(c)}
                >
                  <span className="absolute inset-0 grid place-items-center overflow-hidden rounded-full">
                    <span className="block scale-[2.9]">
                      <Punto hex={col?.hex ?? null} familia={col?.familiaColor} tonos={tonos(c)} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Una prenda «Sin color» (ninguna variante tiene color) también muestra su stock por talla: antes el panel lo escondía. */}
      {(colorMostrado !== null || colores.length === 0) && delColor.length > 0 && (
        <div data-guia="editar.stock-talla" className="taller-tarjeta">
          <p className="taller-tit mb-2.5 flex justify-between">
            <span>Stock por talla</span>
            <span>{n.color(colorMostrado)}</span>
          </p>
          <div className="taller-tallas">
            {delColor.map((f) => {
              const u = numero(f);
              const guardada = !!(f.id && f.guardada);
              const esperando = guardada && stock.cargando;
              const talla = n.talla(f.tallaId) || "Única";
              const nombre = `${n.color(colorMostrado)} · ${talla}`;
              // Lo puesto en una variante NUEVA y sin guardar va en ámbar, como en la matriz: el panel no puede decir «8» como si ya estuviera guardado.
              const cambiada = !guardada && u > 0;
              const tituloNumero = cambiada ? "Entra como stock inicial al guardar" : undefined;
              // Sin «Ajustar stock» no hay candado ni stepper, ni en una variante nueva (no se le podría cargar stock inicial).
              const conBotones = stock.puedeAjustar;
              return (
                <div key={f.clave} className="taller-barra-talla">
                  <b className="min-w-0 text-sm text-taupe">{talla}</b>
                  {/* La barra a escala del sistema (ronda 14 de /unificar): en tinta, ámbar si quedan pocas (lo pinta la pantalla). */}
                  <BarraAvance
                    pct={esperando ? 0 : (u / max) * 100}
                    tono={tonoDeBarra(u) === "bajo" ? "ambar" : "tinta"}
                    etiqueta={nombre}
                    texto={`${u} ${u === 1 ? "unidad" : "unidades"}`}
                  />
                  {conBotones ? (
                    // El número va dentro del paso de cantidad (ADR-0358, ronda 17): ocupa las dos últimas columnas de la fila. Una talla
                    // guardada lleva candado (se ajusta en Existencias); solo una variante nueva lleva − y + (sus unidades de partida).
                    guardada ? (
                      <PasoCantidad
                        tamano="celda"
                        sinTab
                        className="col-span-2 cursor-pointer justify-self-end"
                        title="Tiene candado: el stock se ajusta en Existencias"
                        onClick={() => onAjustar(f.id!, nombre)}
                        menos={{ onClick: () => {}, bloqueado: true, etiqueta: `Ajustar stock de ${nombre}` }}
                        mas={{ onClick: () => {}, bloqueado: true, etiqueta: `Ajustar stock de ${nombre}` }}
                      >
                        <span className="inline-flex items-center justify-center gap-1">
                          {esperando ? "…" : u}
                          <Lock aria-hidden className="h-3 w-3 text-taupe" />
                        </span>
                      </PasoCantidad>
                    ) : (
                      <PasoCantidad
                        tamano="celda"
                        className="col-span-2 justify-self-end"
                        menos={{ onClick: () => stock.pasoNueva(f.clave, -1), deshabilitado: deshabilitado || u <= 0, etiqueta: `Una menos de ${nombre}` }}
                        mas={{ onClick: () => stock.pasoNueva(f.clave, 1), deshabilitado, etiqueta: `Una más de ${nombre}` }}
                      >
                        <span className={cambiada ? "text-ambar-profundo" : undefined} title={tituloNumero}>
                          {u}
                        </span>
                      </PasoCantidad>
                    )
                  ) : (
                    <>
                      <span className={`text-right text-sm tabular-nums ${cambiada ? "font-semibold text-ambar-profundo" : "text-tinta"}`} title={tituloNumero}>
                        {esperando ? "…" : u}
                      </span>
                      <span />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {precios.length > 0 && (
        <div data-guia="editar.precio" className="taller-tarjeta">
          <div className="flex items-center justify-between">
            <span className="taller-tit">Precio de la prenda</span>
            <span className="taller-rango">{rangoDePrecios(precios).replace("–", " – ")}</span>
          </div>
          {/* La campaña no toca el precio guardado: la caja la descuenta al cobrar. Sin esta línea, poner una etiqueta con descuento
              parecía no hacer nada (ADR-0472). Lo que cambia al guardar va en ámbar, como todo lo cambiado de la ficha. */}
          {campana && (
            <p role="status" className={`mt-2 border-t border-sand pt-2 text-sm leading-snug ${campana.alGuardar ? "text-ambar-profundo" : "text-tinta/75"}`}>
              {campana.texto}
            </p>
          )}
        </div>
      )}

      {fichaConsumo && (
        <div data-guia="editar.ficha-consumo" className="taller-tarjeta">
          <div className="flex items-center justify-between gap-2">
            <span className="taller-tit">Ficha de consumo</span>
            <Boton type="button" peso="fantasma" aria-haspopup="dialog" onClick={() => setFichaAbierta(true)}>
              Abrir la ficha
            </Boton>
          </div>
          <p className="mt-2 text-sm leading-snug text-tinta/75">Cuánta tela y qué avíos lleva una prenda.</p>
        </div>
      )}

      {pendiente ? (
        <button type="button" data-guia="editar.falta" className="taller-tarjeta taller-guia" onClick={() => onIrPendiente(pendiente, primerSinFoto)} title={pendiente.detalle}>
          <span className="taller-hilo" aria-hidden />
          <span>
            Falta <b>{pendiente.etiqueta.charAt(0).toLowerCase() + pendiente.etiqueta.slice(1)}</b>
            {pendientes.length > 1 ? ` y ${pendientes.length - 1} más` : ""} — no hace falta para guardar
          </span>
        </button>
      ) : (
        completadaAqui && (
          <div className="taller-tarjeta taller-guia" data-completa="true" role="status">
            <span className="taller-hilo" aria-hidden />
            Ficha completa
          </div>
        )
      )}

      <p data-guia="editar.guardar" className="text-center text-sm text-tinta/45">Guardar sigue abajo, en la barra.</p>
      {fichaAbierta && fichaConsumo && (
        <FichaDeConsumoHoja tallerId={fichaConsumo.tallerId} tallerNombre={fichaConsumo.tallerNombre} productoId={fichaConsumo.productoId} referencia={fichaConsumo.referencia} insumos={fichaConsumo.insumos} onClose={() => setFichaAbierta(false)} />
      )}
    </aside>
  );
}
