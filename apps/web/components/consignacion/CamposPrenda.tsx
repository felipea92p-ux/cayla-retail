"use client";

import { useMemo, useRef, type ReactNode } from "react";
import { Banknote, Palette, Ruler, Tag } from "lucide-react";
import { CampoMonto } from "@/components/ui/campos";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { CapsulaColor, VARIOS_COLORES } from "@/components/ui/MuestraColor";
import { IconoCategoria } from "@/components/IconoCategoria";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import type { GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { gruposDeTallas, opcionesDeColor, tallasDeCategoria, type ListasPrendaLibre, type Talla } from "@/lib/prenda-sin-registrar-reglas";
import { leerMontoPlata } from "@/lib/monto-plata-reglas";
import { sinonimosDeCategoria } from "@/lib/sugerir-categoria-sin-registrar";
import { precioEnTexto } from "@/lib/sugerencias-consignacion";
import type { PrendaEnForma } from "@/lib/consignacion-reglas";

/** El título de un campo con su ícono (14 px, mudo): la marca de la guía la pone `CampoGuiado` a la izquierda. */
function Titulo({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="text-tenue [&>svg]:h-3.5 [&>svg]:w-3.5">
        {icono}
      </span>
      {children}
    </span>
  );
}

/**
 * Lo que dice una prenda en consignación (ADR-0751): categoría, talla, color y precio, con su guía de foco. Lo comparten «Etiquetar» (la
 * prenda que se arma) y la hoja «Corregir» (la que se arregla), para que las dos ofrezcan lo mismo: las tallas de la categoría, con las
 * habituales adelante, los colores de la lista y, bajo el precio, los ya usados en esa categoría (`sugeridos`).
 */
export function CamposPrenda({
  prenda,
  onCambio,
  guia,
  listas,
  sugeridos,
  onEnter,
}: {
  prenda: PrendaEnForma;
  onCambio: (cambio: (p: PrendaEnForma) => PrendaEnForma) => void;
  guia: GuiaCampos;
  listas: ListasPrendaLibre;
  /** Los precios ya usados en la categoría elegida (`preciosSugeridos`). */
  sugeridos: readonly number[];
  /** Enter en el precio: agrega (Etiquetar) o guarda (Corregir). */
  onEnter?: () => void;
}) {
  const raiz = useRef<HTMLDivElement>(null);
  const enfocarPrecio = () => raiz.current?.querySelector<HTMLInputElement>('[data-campo="precio"] input')?.focus();

  const categoria = listas.categorias.find((c) => c.id === prenda.categoriaId) ?? null;
  const tallasDe = (categoriaId: string | null): Talla[] =>
    tallasDeCategoria(categoriaId ? (listas.tallasPorCategoria?.[categoriaId] ?? undefined) : undefined, listas.tallas, listas.tallasPorCategoria !== null);
  const grupos = gruposDeTallas(categoria ? tallasDe(categoria.id) : [], categoria ? listas.habitualesPorCategoria[categoria.id] : undefined);

  const opcionesCategoria = useMemo(
    () =>
      listas.categorias.map((c) => ({
        valor: c.id,
        texto: c.nombre,
        claves: sinonimosDeCategoria(c.prefijo),
        icono: <IconoCategoria prefijo={c.prefijo} familia={c.familia} className="h-4 w-4 text-secundario" />,
      })),
    [listas.categorias],
  );
  const opcionesColor = useMemo(
    () =>
      opcionesDeColor(listas.colores, undefined).map((c) => ({
        valor: c.valor,
        texto: c.texto,
        detalle: c.detalle,
        claves: c.claves,
        // `inline-block`: la lista del combo la pone en línea, y sin esto la cápsula no tiene ancho.
        icono: <CapsulaColor fondo={c.hex ?? VARIOS_COLORES} compacta className="inline-block align-middle" />,
      })),
    [listas.colores],
  );

  function elegirCategoria(id: string) {
    const suyas = tallasDe(id);
    onCambio((p) => ({
      ...p,
      categoriaId: id,
      // Una categoría de una sola talla la pone sola; si la de antes no es de la nueva, se borra (nunca una talla ajena).
      tallaId: suyas.length === 1 ? suyas[0]!.id : suyas.some((t) => t.id === p.tallaId) ? p.tallaId : null,
    }));
  }

  const pildoraTalla = (t: Talla) => (
    <button key={t.id} type="button" className="pildora-cayla" aria-pressed={prenda.tallaId === t.id} onClick={() => onCambio((p) => ({ ...p, tallaId: t.id }))}>
      {t.valor}
    </button>
  );

  return (
    <div ref={raiz} className="space-y-4">
      <CampoGuiado id="categoria" guia={guia} titulo={<Titulo icono={<Tag />}>Categoría</Titulo>}>
        <ComboBuscable
          valor={prenda.categoriaId ?? ""}
          onValor={elegirCategoria}
          opciones={opcionesCategoria}
          // sugerir-fijo: no es un ejemplo, es la instrucción del combo mientras no hay categoría
          marcador="Busca la categoría"
          etiquetaAccesible="Categoría"
          caja
        />
      </CampoGuiado>

      {/* Sin `retiene`: una talla se elige de un toque y la luz pasa al color en el acto (Formidable 2026-12-22: con «fila», «Sigue» se quedaba
          en Talla hasta salir de la fila y la persona dudaba si la talla había quedado). */}
      <CampoGuiado id="talla" guia={guia} titulo={<Titulo icono={<Ruler />}>Talla</Titulo>}>
        {!categoria ? (
          <p className="text-sm text-secundario">Primero la categoría: las tallas salen de ella.</p>
        ) : grupos.unica ? (
          // Una sola talla: ya quedó puesta (`elegirCategoria`), y se ve como lo que es, una talla elegida.
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Talla">
            <button type="button" className="pildora-cayla" aria-pressed>
              {grupos.unica.valor}
            </button>
          </div>
        ) : (
          <div className="space-y-2.5" role="group" aria-label="Talla">
            <div className="flex flex-wrap gap-1.5">{[...grupos.habituales, ...(grupos.estandar ? [grupos.estandar] : [])].map(pildoraTalla)}</div>
            {grupos.otras.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-detalle text-secundario">Otras de {categoria.nombre.toLowerCase()}</p>
                <div className="flex flex-wrap gap-1.5">{grupos.otras.map(pildoraTalla)}</div>
              </div>
            )}
          </div>
        )}
      </CampoGuiado>

      <CampoGuiado id="color" guia={guia} titulo={<Titulo icono={<Palette />}>Color</Titulo>}>
        <ComboBuscable
          valor={prenda.colorCodigo ?? ""}
          onValor={(codigo) => onCambio((p) => ({ ...p, colorCodigo: codigo }))}
          opciones={opcionesColor}
          // sugerir-fijo: no es un ejemplo, es la instrucción del combo mientras no hay color
          marcador="Busca el color"
          etiquetaAccesible="Color"
          caja
        />
      </CampoGuiado>

      <CampoGuiado id="precio" guia={guia} titulo={<Titulo icono={<Banknote />}>Precio</Titulo>}>
        <CampoMonto
          etiqueta="Precio"
          etiquetaOculta
          value={prenda.precio}
          // Lo tecleado se guarda tal cual y se lee como todo monto del ERP: sin foco, la caja lo muestra ordenado (/chaos ENT-07).
          onChange={(e) => onCambio((p) => ({ ...p, precio: e.target.value }))}
          leer={leerMontoPlata}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
          inputMode="decimal"
          autoComplete="off"
          // sugerir-fijo: el formato de un monto en soles, no depende de nada elegido antes
          placeholder="0.00"
          sinPie
        />
        {sugeridos.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Precios ya usados en ${categoria?.nombre.toLowerCase() ?? "esta categoría"}`}>
            {sugeridos.map((n) => (
              <button
                key={precioEnTexto(n)}
                type="button"
                className="pildora-cayla tabular-nums"
                aria-pressed={prenda.precio === precioEnTexto(n)}
                onClick={() => {
                  onCambio((p) => ({ ...p, precio: precioEnTexto(n) }));
                  enfocarPrecio();
                }}
              >
                S/&nbsp;{precioEnTexto(n)}
              </button>
            ))}
          </div>
        )}
      </CampoGuiado>
    </div>
  );
}
