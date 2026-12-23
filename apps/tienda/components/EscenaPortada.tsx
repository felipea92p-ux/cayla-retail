"use client";

import { Adorno, TextoDeFiesta } from "@/components/Fiestas";
import Link from "next/link";
import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { Icono } from "@/components/Icono";
import { escalaDePrenda, ordenDeLaEscena, topeDeCategoria } from "@/lib/escena-portada";
import type { GrupoDePortada } from "@/lib/portada-l";
import { urlDeRecorte } from "@/lib/recorte";

const SEGUNDOS_POR_GRUPO = 6;

/** Si el recorte no está, la foto original: nunca un hueco. */
function alFallar(e: SyntheticEvent<HTMLImageElement>) {
  const i = e.currentTarget;
  if (i.dataset.original && i.src !== i.dataset.original) i.src = i.dataset.original;
}

/** Con la foto cargada se conoce su forma: la prenda toma su tamaño, sin deformarse. */
function alCargar(e: SyntheticEvent<HTMLImageElement>) {
  const i = e.currentTarget;
  if (i.naturalWidth > 0) i.style.setProperty("--esc", String(escalaDePrenda(i.dataset.categoria ?? null, i.naturalWidth / i.naturalHeight)));
}

/**
 * La portada del rediseño (ADR-0615): el título y el botón, y tres prendas reales recién llegadas sobre sus pedestales, que rotan por grupos.
 */
export function EscenaPortada({ grupos, hrefNuevo }: { grupos: GrupoDePortada[]; hrefNuevo: string }) {
  const [grupo, setGrupo] = useState(0);
  const [cambiando, setCambiando] = useState(false);
  const pausa = useRef(false);

  useEffect(() => {
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (grupos.length < 2 || quieto) return;
    let espera = 0;
    const reloj = window.setInterval(() => {
      if (document.hidden || pausa.current) return;
      setCambiando(true);
      espera = window.setTimeout(() => {
        setGrupo((g) => (g + 1) % grupos.length);
        setCambiando(false);
      }, 420);
    }, SEGUNDOS_POR_GRUPO * 1000);
    return () => {
      window.clearInterval(reloj);
      window.clearTimeout(espera);
    };
  }, [grupos.length]);

  // La siguiente tanda ya descargada: al rotar no aparece un hueco.
  useEffect(() => {
    for (const p of grupos[(grupo + 1) % grupos.length]?.prendas ?? []) new Image().src = urlDeRecorte(p.foto, 640) ?? p.foto;
  }, [grupo, grupos]);

  const actual = grupos[grupo % grupos.length];
  if (!actual) return null;
  return (
    <section className="dn-heroe" aria-labelledby="dn-lo-nuevo">
      <div className="dn-heroe-rejilla">
        <div className="dn-heroe-texto">
          <h1 id="dn-lo-nuevo">
            <TextoDeFiesta texto="Lo nuevo" />
          </h1>
          <p className="dn-heroe-bajada">
            <TextoDeFiesta texto="Prendas que inspiran tu estilo." />
          </p>
          <Link className="t-btn" href={hrefNuevo}>
            Descubrir novedades <Icono nombre="flecha" />
          </Link>
          {grupos.length > 1 && (
            <div className="dn-puntos">
              {grupos.map((_, i) => (
                <button key={i} type="button" aria-label={`Ver el grupo ${i + 1}`} aria-current={i === grupo ? "true" : undefined} onClick={() => setGrupo(i)} />
              ))}
            </div>
          )}
        </div>
        <div className="dn-escena" data-cambiando={cambiando ? "" : undefined} onMouseEnter={() => (pausa.current = true)} onMouseLeave={() => (pausa.current = false)}>
          <div className="dn-arco" />
          <Adorno en="escena" />
          <div className="dn-podios">
            {/* El pedestal es del lugar, no de la prenda: su clave es la posición, así sigue puesto al rotar y solo cambia la foto de encima. */}
            {ordenDeLaEscena(actual.prendas).map((p, i) => (
              <Link key={i} className={`dn-podio${i === 1 ? " alto" : ""}`} href={p.href} aria-label={`${p.nombre}, ${p.precio}`}>
                <img className="dn-base" src={`/escenario/pedestal-${i === 1 ? "alto" : "bajo"}.webp`} alt="" width={760} height={i === 1 ? 351 : 268} />
                <span className="dn-contacto" />
                {i !== 1 && (
                  <img className="dn-flor" data-lado={i === 0 ? "izq" : "der"} src={`/escenario/flor-${i === 0 ? "izquierda" : "derecha"}.webp`} alt="" width={420} height={420} />
                )}
                <img
                  key={p.id}
                  className="dn-prenda"
                  src={urlDeRecorte(p.foto, 640) ?? p.foto}
                  data-original={p.foto}
                  data-categoria={p.categoria ?? undefined}
                  alt={p.nombre}
                  fetchPriority={grupo === 0 ? "high" : "auto"}
                  style={{ "--esc": topeDeCategoria(p.categoria) } as React.CSSProperties}
                  onError={alFallar}
                  onLoad={alCargar}
                />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** Lo que se ve mientras llega el Inicio: la misma escena y el mismo texto, sin prendas. Así la portada no salta al cargar. */
export function EscenaEnEspera() {
  return (
    <div className="dn-heroe">
      <div className="dn-heroe-rejilla">
        <div className="dn-heroe-texto">
          <div className="dn-titulo-espera">
            <TextoDeFiesta texto="Lo nuevo" />
          </div>
          <p className="dn-heroe-bajada">
            <TextoDeFiesta texto="Prendas que inspiran tu estilo." />
          </p>
          <span className="t-btn">
            Descubrir novedades <Icono nombre="flecha" />
          </span>
        </div>
        <div className="dn-escena">
          <div className="dn-arco" />
          <div className="dn-podios">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`dn-podio${i === 1 ? " alto" : ""}`}>
                <img className="dn-base" src={`/escenario/pedestal-${i === 1 ? "alto" : "bajo"}.webp`} alt="" width={760} height={i === 1 ? 351 : 268} />
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
