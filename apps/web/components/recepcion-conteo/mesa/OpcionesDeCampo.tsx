"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, Plus } from "lucide-react";
import { Buscador } from "@/components/ui/Buscador";
import { TAMANO_PAGINA_COMBO } from "@/lib/combo-reglas";
import type { GrupoDeCampo, OpcionDeCampo } from "@/lib/recepcion-campo-lista-reglas";

// Lo de adentro de la lista de un campo (ADR-0781): la caja de buscar, las opciones por grupo y «Crear …».

/** Desde cuántas opciones hay caja de buscar. */
const CON_BUSCADOR = 6;

export function BuscarEnLaLista({ total, q, onQ, onEnter, alLado }: { total: number; q: string; onQ: (q: string) => void; onEnter: () => void; alLado?: ReactNode }) {
  if (total <= CON_BUSCADOR) return null;
  return (
    <div className="rf-busca">
      <Buscador
        valor={q}
        onCambio={(v) => onQ(v)}
        etiqueta="Buscar en la lista"
        placeholder={`Buscar entre ${total}`}
        enterKeyHint="done"
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (q.trim()) onEnter();
        }}
      />
      {alLado}
    </div>
  );
}

export function OpcionesDeCampo({
  grupos,
  elegidos,
  varias = false,
  icono,
  notaDe,
  sinTocar,
  onTocar,
  nada,
  children,
}: {
  grupos: readonly GrupoDeCampo[];
  elegidos: readonly string[];
  /** Se marcan varias, o se elige una. */
  varias?: boolean;
  icono?: (o: OpcionDeCampo) => ReactNode;
  /** Lo que se dice al final de la fila («Base»). */
  notaDe?: (o: OpcionDeCampo) => string | null;
  sinTocar?: (o: OpcionDeCampo) => boolean;
  onTocar: (valor: string) => void;
  /** Qué se dice cuando no hay ninguna. */
  nada: string;
  /** Las filas de más: «Crear …». */
  children?: ReactNode;
}) {
  const id = useId();
  const [tope, setTope] = useState(TAMANO_PAGINA_COMBO);
  const total = grupos.reduce((a, g) => a + g.opciones.length, 0);
  // De a 50: el resto se dibuja al llegar al final, venga del mouse, del dedo o de las flechas.
  const final = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = final.current;
    if (!el || tope >= total) return;
    const mira = new IntersectionObserver((vistas) => vistas.some((v) => v.isIntersecting) && setTope((t) => t + TAMANO_PAGINA_COMBO), { rootMargin: "240px" });
    mira.observe(el);
    return () => mira.disconnect();
  }, [tope, total]);

  const mostrados = grupos.map((g, i) => {
    const antes = grupos.slice(0, i).reduce((a, x) => a + x.opciones.length, 0);
    return { ...g, opciones: g.opciones.slice(0, Math.max(0, tope - antes)) };
  });
  return (
    <div className="rf-lista" role="listbox" /* unificar-fijo: carta de colores y mezclas (ADR-0781) */ aria-multiselectable={varias || undefined} aria-label="Opciones">
      {total === 0 && <p className="rf-nada">{nada}</p>}
      {mostrados
        .filter((g) => g.opciones.length > 0)
        .map((g, i) => (
          <div key={g.titulo || i} role="group" aria-labelledby={g.titulo ? `${id}-${i}` : undefined}>
            {g.titulo && (
              <p id={`${id}-${i}`} className="rf-titulo">
                {g.titulo}
              </p>
            )}
            {g.opciones.map((o) => {
              const puesta = elegidos.includes(o.valor);
              const nota = notaDe?.(o) ?? null;
              return (
                <button key={o.valor} type="button" role="option" data-op aria-selected={puesta} disabled={!!o.motivo || sinTocar?.(o)} title={o.motivo ?? o.ayuda} className="rf-op" onClick={() => onTocar(o.valor)}>
                  {icono?.(o)}
                  <span>
                    {o.texto}
                    {(o.motivo ?? o.detalle) && <small>{o.motivo ?? o.detalle}</small>}
                  </span>
                  {nota && <small>{nota}</small>}
                  {puesta && <Check aria-hidden className="h-4 w-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        ))}
      {tope < total && <span ref={final} aria-hidden className="block h-px" />}
      {children}
    </div>
  );
}

/** La última fila: crear lo que se escribió y no está. */
export function CrearDeLaLista({ texto, detalle, icono, deshabilitado = false, onClick }: { texto: string; detalle?: string; icono?: ReactNode; deshabilitado?: boolean; onClick: () => void }) {
  return (
    <button type="button" data-op disabled={deshabilitado} className="rf-op rf-crea" onClick={onClick}>
      {icono ?? <Plus aria-hidden className="h-4 w-4 shrink-0" />}
      <span>
        {texto}
        {detalle && <small>{detalle}</small>}
      </span>
      {icono && <Plus aria-hidden className="h-4 w-4 shrink-0" />}
    </button>
  );
}
