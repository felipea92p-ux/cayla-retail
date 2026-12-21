"use client";

import type { ReactNode } from "react";
import { ArrowRight, Check, Clock, Grid3x3, PackageCheck, Sparkles } from "lucide-react";
import { Punto } from "@/components/alta-producto/Punto";
import { Boton } from "@/components/ui/campos";
import type { ColorAlta } from "@/lib/alta-producto";
import type { VarianteSeparada } from "@/lib/recepcion-conteo-reglas";
import { pieAlMover } from "@/lib/recepcion-correccion-reglas";
import { conMiles } from "@/lib/recepcion-modelos-reglas";
import { reparteLas, type EstadoDeLaTarjeta, type ModoDeTallas } from "@/lib/recepcion-tallas-reglas";

// El paso 2 del contador (ADR-0645, Felipe 2026-11-11): una tarjeta que dice cómo van las tallas y colores de este modelo y tiene UN botón, que abre la hoja donde se reparten.
// Reemplaza a la pregunta «¿Qué deseas hacer?», que había que contestar en cada modelo: ahora viene contestada por lo que es la prenda (lo del catálogo se reparte ahora; lo nuevo,
// después) y la tarjeta ofrece el otro camino en un enlace. La tabla dejó la placa porque ahí no cabía: se abre en una hoja con espacio.

const sinTildes = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("es");

export function TarjetaDeTallas({
  estado,
  contadas,
  repartidas,
  variantes,
  colores,
  esperaTabla,
  onAbrir,
  onModo,
  despues,
  nuevaParaDespues = false,
  dejarEnElPie = false,
  soloMover = false,
}: {
  estado: EstadoDeLaTarjeta;
  /** Lo que hay que repartir: lo contado menos lo que ya entró al stock. */
  contadas: number;
  repartidas: number;
  /** Lo repartido y guardado, para decirlo en chips. */
  variantes: readonly VarianteSeparada[] | null;
  colores: readonly ColorAlta[];
  /** Hay algo escrito en la tabla que todavía no cuadra: espera en la pantalla. */
  esperaTabla: boolean;
  onAbrir: () => void;
  onModo: (m: ModoDeTallas) => void;
  /** «Llevar al stock ahora»: con todo repartido es el botón principal de la tarjeta; a medias, acompaña a «Seguir repartiendo». */
  despues?: ReactNode;
  /** Una prenda nueva que quien recibe dejó para después con «Dejar para después» (ADR-0699). Sin eso, crearla es lo que toca. */
  nuevaParaDespues?: boolean;
  /** En el teléfono, «Dejar para después» va en el pie del paso, junto a la flecha de volver (Felipe 2026-12-21): aquí solo se ve en la computadora. */
  dejarEnElPie?: boolean;
  /** Vuelve de corregir la talla o el color: pasarse se arregla quitando, no cambiando lo contado. */
  soloMover?: boolean;
}) {
  const flecha = <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />;
  const colorDe = (nombre: string | null) => (nombre ? (colores.find((c) => sinTildes(c.nombre) === sinTildes(nombre)) ?? null) : null);
  const chips = (variantes ?? []).filter((v) => v.cantidad > 0);
  const resumen = chips.length > 0 && (
    <ul className="rc-reparto" aria-label="Lo repartido">
      {chips.slice(0, 8).map((v) => {
        const color = colorDe(v.color);
        return (
          <li key={v.varianteId}>
            {color && <Punto hex={color.hex} familia={color.familiaColor} tipo={color.tipo} />}
            <span>{[v.color, v.talla].filter(Boolean).join(" ") || "Única"}</span>
            <b>×{conMiles(v.cantidad)}</b>
          </li>
        );
      })}
      {chips.length > 8 && <li className="rc-reparto-mas">y {chips.length - 8} más</li>}
    </ul>
  );
  const dejar = (
    <button type="button" className="btn-cayla btn-enlace" onClick={() => onModo("despues")}>
      Dejar para después
    </button>
  );

  if (estado === "en-stock") {
    return (
      <div className="rc-tarjeta" data-tono="lista" data-guia="recepcion.que-hacer">
        <span className="rc-tarjeta-ic" aria-hidden>
          <PackageCheck className="h-5 w-5" />
        </span>
        <div className="rc-tarjeta-textos">
          <b>Ya están en el stock</b>
          <span>Están en el almacén: se venden cuando las bajes al piso. No se vuelven a contar.</span>
        </div>
      </div>
    );
  }
  if (estado === "espera") {
    return (
      <div className="rc-tarjeta" data-tono="espera" data-guia="recepcion.que-hacer">
        <span className="rc-tarjeta-ic" aria-hidden>
          <Grid3x3 className="h-5 w-5" />
        </span>
        <div className="rc-tarjeta-textos">
          <b>Todavía no</b>
          <span>Primero cuenta cuántas llegaron.</span>
        </div>
      </div>
    );
  }
  // Una prenda nueva se crea en el contador y sale a la venta hoy (ADR-0699, Felipe 2026-11-24: «no tengan luego que ir a otro apartado»). Hasta ese día
  // quedaba para después sin que nadie lo eligiera (ADR-0645) y se terminaba en «Por terminar». Dejarla para después sigue a un toque, y se ve.
  // «Crear o asociar» (Felipe 2026-12-07, cara A de `docs/maquetas/recibir-sin-aviso-2026-12/`): el paso es el botón, sin la tarjeta ni su frase. Abre primero
  // las que se parecen («¿Esta prenda ya existe?»): si es una de ellas, se asocia; si no, desde ahí se crea.
  if (estado === "nueva" && !nuevaParaDespues) {
    return (
      <div className="rc-tarjeta-acciones" data-guia="recepcion.que-hacer">
        <Boton type="button" peso="primario" onClick={() => onModo("ahora")}>
          <span className="inline-flex items-center gap-2">
            Crear o asociar
            {flecha}
          </span>
        </Boton>
        {/* Con pasos, en el teléfono va en el pie del paso (`rc-dejar-en-pie`): aquí se esconde ahí, y sigue en la computadora. */}
        {dejarEnElPie ? <span className="rc-dejar-en-tarjeta">{dejar}</span> : dejar}
      </div>
    );
  }
  if (estado === "nueva") {
    return (
      <div className="rc-tarjeta" data-tono="despues" data-guia="recepcion.que-hacer">
        <span className="rc-tarjeta-ic" aria-hidden>
          <Sparkles className="h-5 w-5" />
        </span>
        <div className="rc-tarjeta-textos">
          <b>Es una prenda nueva: queda para después</b>
          <span>Entra al almacén contada. Se vende cuando la crees y le pongas tallas y colores, ahora o después de cerrar.</span>
        </div>
        <div className="rc-tarjeta-acciones">
          <Boton type="button" peso="fantasma" onClick={() => onModo("ahora")}>
            Crearla ahora
          </Boton>
        </div>
      </div>
    );
  }
  if (estado === "despues") {
    return (
      <div className="rc-tarjeta" data-tono="despues" data-guia="recepcion.que-hacer">
        <span className="rc-tarjeta-ic" aria-hidden>
          <Clock className="h-5 w-5" />
        </span>
        <div className="rc-tarjeta-textos">
          <b>Tallas y colores, para después</b>
          <span>Entra al almacén contada: no se vende hasta ponérselas.</span>
        </div>
        <div className="rc-tarjeta-acciones">
          <Boton type="button" peso="fantasma" onClick={() => onModo("ahora")} data-guia="recepcion.abrir-tallas">
            Repartir ahora
          </Boton>
        </div>
      </div>
    );
  }
  // Volvió de corregir y nadie la tocó: se enseña como estaba y se lleva desde la tabla, no desde aquí.
  if (estado === "por-revisar") {
    return (
      <div className="rc-tarjeta" data-tono="atencion" data-guia="recepcion.que-hacer">
        <span className="rc-tarjeta-ic" aria-hidden>
          <Grid3x3 className="h-5 w-5" />
        </span>
        <div className="rc-tarjeta-textos">
          <b>El reparto de antes de corregir</b>
          <span>Revísalo antes de llevar al stock.</span>
          {resumen}
        </div>
        <div className="rc-tarjeta-acciones">
          <Boton type="button" peso="primario" onClick={onAbrir} data-guia="recepcion.abrir-tallas">
            <span className="inline-flex items-center gap-2">
              Revisar el reparto
              {flecha}
            </span>
          </Boton>
          {dejar}
        </div>
      </div>
    );
  }
  if (estado === "lista") {
    return (
      <div className="rc-tarjeta" data-tono="lista" data-guia="recepcion.que-hacer">
        <span className="rc-tarjeta-ic" aria-hidden>
          <Check className="h-5 w-5" />
        </span>
        <div className="rc-tarjeta-textos">
          {/* Con una sola, en singular («las 1» no se dice). */}
          <b>{contadas === 1 ? "Repartida la que llegó" : `Repartidas las ${conMiles(contadas)}`}</b>
          <span>{contadas === 1 ? "Entra al stock al cerrar, o antes si tú la llevas." : "Entran al stock al cerrar, o antes si tú las llevas."}</span>
          {resumen}
        </div>
        <div className="rc-tarjeta-acciones">
          {despues}
          <button type="button" className="btn-cayla btn-enlace" onClick={onAbrir} data-guia="recepcion.abrir-tallas">
            Editar tallas
          </button>
        </div>
      </div>
    );
  }
  const falta = contadas - repartidas;
  return (
    <div className="rc-tarjeta" data-tono={estado === "de-mas" ? "atencion" : "ahora"} data-guia="recepcion.que-hacer">
      <span className="rc-tarjeta-ic" aria-hidden>
        <Grid3x3 className="h-5 w-5" />
      </span>
      <div className="rc-tarjeta-textos">
        <b>{estado === "repartir" ? reparteLas(contadas) : estado === "a-medias" ? `Repartidas ${conMiles(repartidas)} de ${conMiles(contadas)} (${falta === 1 ? "falta 1" : `faltan ${conMiles(falta)}`})` : `Repartiste ${conMiles(repartidas)} y contaste ${conMiles(contadas)}`}</b>
        <span>
          {estado === "repartir"
            ? "Di cuántas llegaron de cada talla y color: con eso entran al stock."
            : estado === "a-medias"
              ? esperaTabla
                ? "Se guarda cuando lo repartido cuadre con lo contado."
                : "Sigue repartiendo las que faltan."
              : soloMover
                ? pieAlMover(contadas, repartidas)
                : "Baja una cantidad, o corrige lo contado desde la tabla."}
        </span>
      </div>
      <div className="rc-tarjeta-acciones">
        <Boton type="button" peso="primario" onClick={onAbrir} data-guia="recepcion.abrir-tallas">
          <span className="inline-flex items-center gap-2">
            {estado === "repartir" ? "Repartir tallas y colores" : estado === "a-medias" ? "Seguir repartiendo" : "Revisar el reparto"}
            {flecha}
          </span>
        </Boton>
        {estado === "a-medias" && despues}
        {dejar}
      </div>
    </div>
  );
}
