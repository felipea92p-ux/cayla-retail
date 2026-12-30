"use client";

import { useRef, type ComponentType } from "react";
import { Asterisk, BadgeCheck, Check, Flame, Gem, PenTool, Spool, Waves } from "lucide-react";
import { Ayuda } from "@/components/Ayuda";
import { useReglasDePrecio } from "@/components/ReglasDePrecio";
import { Casilla } from "@/components/ui/Casilla";
import { ParDato } from "@/components/ui/ParDato";
import { soles } from "@/lib/compras-reglas";
import { DE_DONDE_SALE, desglosarSugerido, margenObjetivo, precioSiSeMarca, sugerirPrecio, type Casilla as CasillaDePrecio, type DesgloseDelSugerido, type PrecioSugerido, type Rasgo, type ReglasDePrecio } from "@/lib/margen-por-rasgos";
import { iconoDeRasgo, pieDeRasgo, preguntaDeRasgo, type IconoDeRasgo } from "@/lib/rasgos-de-prenda";

// «¿Qué tiene esta prenda?» (ADR-0700): una sola pieza para «Compré ropa», Nuevo producto y Editar producto. Las casillas salen de la lista
// que edita el Admin en Configuración ▸ Precios (20261124201000). Recibe lo que la prenda tiene EN EFECTO (con la tela por su tejido y la marca
// por su lista): la pantalla decide qué guarda. Opcional: nunca frena nada.
//
// Versión A (Felipe la eligió mirando el 2026-11-29, docs/maquetas/casillas-precio-2026-11/): cada casilla lleva su ícono en su lente y la fila
// marcada se enciende (vd-marca); su «?» dice qué es, cómo reconocerla y, con el costo, cuánto suma en soles en ESTA prenda, y con mouse se abre
// también al pasar por la fila (solo aquí). Arriba, con el costo, una línea responde al marcar: «Objetivo» y «Sugerido»; su «?» arma el precio
// desde el precio base, en soles y sin el % de la base (Felipe: «solo en soles»; ADR-0700, decisión 5). A la vista sigue «+3 %» (Felipe 2026-11-24).

const ICONOS: Readonly<Record<IconoDeRasgo, ComponentType<{ className?: string; "aria-hidden"?: boolean }>>> = {
  gem: Gem,
  flame: Flame,
  waves: Waves,
  "pen-tool": PenTool,
  spool: Spool,
  "badge-check": BadgeCheck,
  asterisk: Asterisk,
};

/** El ícono de una casilla (el de respaldo para las que crea el Admin), para dibujarlo fuera de la pieza: Recibir. */
export function IconoDeRasgoDibujado({ codigo, className }: { codigo: Rasgo; className?: string }) {
  const Icono = ICONOS[iconoDeRasgo(codigo)];
  return <Icono className={className} aria-hidden />;
}

export function QueTieneLaPrenda({
  rasgos,
  alCambiar,
  guia,
  disabled = false,
  costo,
  afuera,
  tejido,
  sinVeredicto = false,
}: {
  rasgos: readonly Rasgo[];
  alCambiar: (rasgo: Rasgo, valor: boolean) => void;
  /** El ancla de la guía interactiva de la pantalla (`data-guia`). */
  guia?: string;
  disabled?: boolean;
  /** Lo que costó (con IGV). Con él se dibuja la línea «Objetivo / Sugerido» y cada «?» dice cuánto suma en soles. */
  costo?: number | null;
  /** El precio al que se vio afuera: el techo del sugerido. */
  afuera?: number | null;
  /** El nombre del tejido elegido, para decir por qué llegó marcada la tela. */
  tejido?: string | null;
  /** Sin la línea «Objetivo / Sugerido»: la pantalla ya muestra el sugerido justo arriba (Nuevo producto, «Precio sugerido»). */
  sinVeredicto?: boolean;
}) {
  const reglas = useReglasDePrecio();
  const { casillas } = reglas;
  const conCosto = typeof costo === "number" && costo > 0;
  const sugerido = conCosto ? sugerirPrecio({ costo, reglas, rasgos, afuera }) : null;
  const desglose = conCosto ? desglosarSugerido({ costo, reglas, rasgos }) : null;
  const visibles = casillas.filter((c) => c.origen !== "por_marca" || rasgos.includes(c.codigo));
  return (
    <div role="group" aria-label="¿Qué tiene esta prenda?" className="@container" data-guia={guia}>
      {/* Con `costo` en juego (aunque todavía vacío) la línea ocupa su lugar desde el principio: escribir el costo no empuja las casillas (ADR-0185). */}
      {!sinVeredicto && costo !== undefined && <Veredicto objetivo={margenObjetivo(reglas, rasgos)} sugerido={sugerido} desglose={desglose} />}
      {visibles.length === 0 ? (
        <p className="text-sm text-secundario">El precio sale de tu margen base.</p>
      ) : (
        <div className="grid gap-1.5 @[34rem]:grid-cols-2">
          {visibles.map((c) => (
            <Renglon
              key={c.codigo}
              casilla={c}
              marcada={rasgos.includes(c.codigo)}
              alCambiar={alCambiar}
              disabled={disabled}
              enSoles={conCosto ? lineaEnSoles(c, { costo, reglas, rasgos, sugerido, desglose }) : null}
              tejido={tejido ?? null}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Lo que el «?» de una casilla dice en soles para ESTA prenda; si el precio lo manda otra cosa, lo dice en vez de prometer una subida. */
function lineaEnSoles(
  c: CasillaDePrecio,
  e: { costo: number; reglas: ReglasDePrecio; rasgos: readonly Rasgo[]; sugerido: PrecioSugerido | null; desglose: DesgloseDelSugerido | null },
): string | null {
  if (e.sugerido?.motivo === "afuera") return "Ahora no mueve el precio: manda lo que viste afuera.";
  if (e.sugerido?.motivo === "pierdes") return "Ahora no mueve el precio: manda el mínimo para no perder.";
  if (e.sugerido?.motivo === "parecidas") return "Ahora no mueve el precio: mandan las parecidas.";
  const tramo = e.desglose?.tramos.find((t) => t.codigo === c.codigo);
  if (tramo) return `En esta prenda suma ${soles(tramo.soles)}.`;
  if (c.origen === "por_marca") return null;
  const siMarca = precioSiSeMarca({ costo: e.costo, reglas: e.reglas, rasgos: e.rasgos, codigo: c.codigo });
  return siMarca === null ? null : `Si la marcas: ${soles(siMarca)}.`;
}

function Renglon({
  casilla: c,
  marcada,
  alCambiar,
  disabled,
  enSoles,
  tejido,
}: {
  casilla: CasillaDePrecio;
  marcada: boolean;
  alCambiar: (rasgo: Rasgo, valor: boolean) => void;
  disabled: boolean;
  enSoles: string | null;
  tejido: string | null;
}) {
  const fila = useRef<HTMLDivElement>(null);
  const Icono = ICONOS[iconoDeRasgo(c.codigo)];
  const sola = c.origen === "por_marca";
  const deDonde =
    c.origen === "por_tejido" ? (tejido ? `Llega marcada por el tejido ${tejido}. Si no se nota, quítala.` : DE_DONDE_SALE.por_tejido) : sola ? "No se marca aquí: si no va, sácala de esa lista en Configuración ▸ Precios." : preguntaDeRasgo(c.codigo);
  return (
    <div
      ref={fila}
      // La marcada se enciende (vd-marca, su filo de borde-control) y la que no, queda en la placa: se ve sin mirar el cuadrito.
      className={`flex min-h-11 items-center gap-2.5 rounded-campo px-3 py-1.5 transition-[background-color,box-shadow] duration-(--t-resp) ease-[var(--ease-cayla)] ${marcada ? "vd-marca" : "vd-placa"} ${disabled ? "opacity-60" : ""}`}
    >
      <label className={`flex min-w-0 flex-1 items-center gap-2.5 self-stretch ${disabled || sola ? "" : "cursor-pointer"}`}>
        {sola ? (
          // La marca no se marca: aplica sola por la lista del Admin. Su ✓ verde va en el lugar de la casilla.
          <span className="grid h-5 w-5 shrink-0 place-items-center">
            <Check className="h-4 w-4 text-verde" aria-hidden />
          </span>
        ) : (
          <Casilla marcada={marcada} onCambio={() => alCambiar(c.codigo, !marcada)} etiqueta={`${c.nombre}, suma ${c.puntos} % al objetivo`} disabled={disabled} />
        )}
        <span className="vd-lente grid h-8 w-8 shrink-0 place-items-center rounded-full">
          <Icono className={`h-5 w-5 transition-colors duration-(--t-resp) ${marcada ? "text-tinta" : "text-tenue"}`} aria-hidden />
        </span>
        <span className="min-w-0 flex-1 text-sm text-tinta">
          {c.nombre}
          {sola && <span className="sr-only">: aplica sola, suma {c.puntos} % al objetivo</span>}
        </span>
      </label>
      <Ayuda
        titulo={c.nombre}
        abrirAlPasar={fila}
        mas={
          <>
            {deDonde && <p>{deDonde}</p>}
            {enSoles && <p className="font-semibold text-tinta">{enSoles}</p>}
            <p>{pieDeRasgo(c.puntos)}</p>
          </>
        }
      >
        {c.ayuda ?? DE_DONDE_SALE[c.origen]}
      </Ayuda>
      {c.puntos > 0 && <span className={`text-detalle tabular-nums ${marcada ? "text-secundario" : "text-tenue"}`}>+{c.puntos} %</span>}
    </div>
  );
}

/** La línea que responde al marcar: el objetivo de margen y, con el costo, el precio que se sugiere; su «?» arma ese precio en soles. */
function Veredicto({ objetivo, sugerido, desglose }: { objetivo: number; sugerido: PrecioSugerido | null; desglose: DesgloseDelSugerido | null }) {
  if (!sugerido || !desglose) {
    return (
      <div className="vd-placa mb-3 flex items-end justify-between gap-4 rounded-campo px-4 py-2.5" data-sin-cascada>
        <ParDato rotulo="Objetivo" grande>
          <span className="tabular-nums">{objetivo} %</span>
        </ParDato>
        <ParDato rotulo="Sugerido" grande className="text-right">
          <span className="text-tenue" title="Escribe el costo">—</span>
        </ParDato>
      </div>
    );
  }
  const razon =
    sugerido.motivo === "afuera"
      ? `La viste afuera: no la pasamos. Te sugerimos ${soles(sugerido.precio)}.`
      : sugerido.motivo === "pierdes"
        ? `Más abajo pierdes: el mínimo es ${soles(sugerido.precio)}.`
        : sugerido.motivo === "parecidas"
          ? `Las parecidas se venden a más: te sugerimos ${soles(sugerido.precio)}.`
          : null;
  return (
    <div className="vd-placa mb-3 flex items-end justify-between gap-4 rounded-campo px-4 py-2.5" aria-live="polite" data-sin-cascada>
      <ParDato rotulo="Objetivo" grande>
        <span className="tabular-nums">{desglose.margen} %</span>
      </ParDato>
      <ParDato rotulo="Sugerido" grande className="text-right">
        <span className="tabular-nums">{soles(sugerido.precio)}</span>
        <Ayuda
          titulo="Cómo sale este precio"
          mas={
            <>
              {razon && <p>{razon}</p>}
              <p>Lo que suma cada casilla es un punto de partida: se ajusta con tus ventas.</p>
            </>
          }
        >
          <span className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 tabular-nums">
            <span>Precio base</span>
            <span />
            <span className="text-right">{soles(desglose.base)}</span>
            {desglose.tramos.map((t) => (
              <span key={t.codigo} className="contents">
                <span>{t.nombre}</span>
                <span className="text-right">+{t.puntos} %</span>
                <span className="text-right">+{soles(t.soles)}</span>
              </span>
            ))}
            <span className="border-t border-sand pt-1 font-semibold">Objetivo</span>
            <span className="border-t border-sand pt-1 text-right font-semibold">{desglose.margen} %</span>
            <span className="border-t border-sand pt-1 text-right font-semibold">{soles(desglose.regla)}</span>
          </span>
        </Ayuda>
      </ParDato>
    </div>
  );
}
