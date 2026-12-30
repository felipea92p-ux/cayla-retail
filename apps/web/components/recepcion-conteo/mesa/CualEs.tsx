"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MessageSquarePlus, Plus, ScanLine, Trash2 } from "lucide-react";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { EscanerBusqueda } from "@/components/EscanerBusqueda";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { Buscador } from "@/components/ui/Buscador";
import { Chip } from "@/components/ui/Chip";
import { useEnCelular } from "@/components/ui/useEnCelular";
import { busquedaDesdeLectura } from "@/lib/cambios-atajos-reglas";
import { buscarEnElCatalogo, leerRecibidasDelProveedorEnLaBase } from "@/lib/recepcion-envio-acciones";
import type { CategoriaParaRecibir } from "@/lib/recepcion-envio-reglas";
import { coloresDeLaPrenda, galeriaDePrendas, type ReferenciaDelModelo } from "@/lib/recepcion-galeria-reglas";
import { gruposDeCategorias, laDeLaEtiqueta, type PrendaDelCatalogo } from "@/lib/recepcion-cual-es-reglas";
import { CampoDeLista, dibujoDe } from "./CampoDeLista";
import { Tela } from "./Tela";

// «¿Cuál es?» (ADR-0781): la prenda se reconoce por su foto. Se lee su etiqueta, se escribe su nombre o su color, o se mira la galería; si no está, «Es nueva». Es
// la misma cara para una fila de la lista que todavía no dice qué prenda es y para lo que sale de la caja sin estar en la lista.
//
// Medidas: app/estilos/vidrio/recibir-cual.css, con las de la maqueta que Felipe aprobó.

const DE_A = 40;
const MAX_PUNTOS = 7;

/** No se pudo poner esa prenda: qué pasó o, si depende de la persona, qué puede hacer. */
export type FalloAlElegir = string | { texto: string; opciones: readonly { texto: string; hacer: () => Promise<FalloAlElegir> }[] } | null;

export function AvisoAlElegir({ fallo, ocupado, onHacer }: { fallo: FalloAlElegir; ocupado: boolean; onHacer: (hacer: () => Promise<FalloAlElegir>) => void }) {
  if (!fallo) return null;
  if (typeof fallo === "string") {
    return (
      <Aviso tono="error" chico>
        {fallo}
      </Aviso>
    );
  }
  return (
    <Aviso
      tono="atencion"
      chico
      accion={
        <span className="flex flex-wrap items-center gap-x-4">
          {fallo.opciones.map((o) => (
            <button key={o.texto} type="button" className="btn-cayla btn-enlace" disabled={ocupado} onClick={() => onHacer(o.hacer)}>
              {o.texto}
            </button>
          ))}
        </span>
      }
    >
      {fallo.texto}
    </Aviso>
  );
}

/** La fila de la lista que se está diciendo qué es. */
export type FilaPorDecir = {
  /** Su campo en la guía («Falta: …» trae aquí). */
  campo: string;
  categoria: { id: string; nombre: string; prefijo: string | null; familia: string | null } | null;
  /** La categoría se elige: se está cambiando una prenda que no era. */
  libre?: boolean;
  /** Lo que se anotó de ella: su nombre, su marca, cuántas avisaron. */
  datos: readonly string[];
  foto: string | null;
  notas?: ReactNode;
  /** Lo que hay que saber antes de elegir. */
  aviso?: ReactNode;
  estado: string | null;
  onNota: () => void;
  onQuitar?: () => void;
  menu: ReactNode;
  /** Cambiarle la categoría a la fila. Sin él, no se puede desde aquí. */
  onCambiarCategoria?: () => void;
};

export function CualEs({
  titulo,
  fila,
  categoriaInicial,
  categorias,
  uso,
  marcas,
  proveedorIds,
  referencia,
  enLaLista,
  error,
  onReintentar,
  onElegir,
  onNueva,
  salida,
}: {
  titulo: string;
  fila: FilaPorDecir | null;
  categoriaInicial: string;
  categorias: readonly CategoriaParaRecibir[];
  uso: Readonly<Record<string, number>>;
  /** Las marcas del envío: sus prendas van primero. */
  marcas: readonly string[];
  proveedorIds: readonly string[];
  referencia: ReferenciaDelModelo | null;
  enLaLista: ReadonlySet<string>;
  error: string | null;
  /** Sin él, se reintenta eligiendo otra vez. */
  onReintentar?: () => void;
  onElegir: (p: PrendaDelCatalogo) => Promise<FalloAlElegir>;
  onNueva: (desde: { categoriaId: string; nombre: string }) => void;
  /** «Dejar para después» o «Contar sin decir cuál». */
  salida: { texto: string; onClick: () => void } | null;
}) {
  const enCelular = useEnCelular();
  const [categoriaId, setCategoriaId] = useState(fila?.categoria?.id ?? categoriaInicial);
  const [q, setQ] = useState("");
  /** Lo que se leyó de una etiqueta: se busca en todo el catálogo, sea de la categoría que sea. */
  const [leida, setLeida] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const [camara, setCamara] = useState(false);
  const [eligiendo, setEligiendo] = useState<string | null>(null);
  const [falla, setFalla] = useState<FalloAlElegir>(null);
  const buscador = useRef<HTMLInputElement>(null);

  const categoria = categorias.find((c) => c.id === categoriaId) ?? (fila?.categoria?.id === categoriaId ? fila.categoria : null);
  const busqueda = q.trim();
  const enTodo = leida !== null && leida === busqueda;
  const pedido = `${enTodo ? "" : categoriaId}|${busqueda}|${vez}`;
  const claveMarcas = [...marcas].sort().join(",");
  const [hallado, setHallado] = useState<{ pedido: string; prendas: PrendaDelCatalogo[]; error: boolean; pideCategoria: boolean } | null>(null);
  const buscando = hallado?.pedido !== pedido;

  const donde = useRef({ categoria, enTodo });
  useEffect(() => {
    donde.current = { categoria, enTodo };
  });
  useEffect(() => {
    let vigente = true;
    const t = window.setTimeout(
      () => {
        const d = donde.current;
        void buscarEnElCatalogo({ categoria: d.enTodo ? null : d.categoria, busqueda, marcas: claveMarcas ? claveMarcas.split(",") : [] }).then((r) => {
          if (vigente) setHallado({ pedido, prendas: r.prendas, error: r.error !== null, pideCategoria: r.pideCategoria });
        });
      },
      busqueda ? 250 : 0,
    );
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [pedido, busqueda, claveMarcas]);

  // Lo que ya mandó el proveedor va primero. Si no responde, se ordena sin ello.
  const [recibidas, setRecibidas] = useState<ReadonlyMap<string, string>>(new Map());
  const claveProveedores = [...proveedorIds].sort().join(",");
  useEffect(() => {
    if (!categoriaId || !claveProveedores) return;
    let vigente = true;
    void leerRecibidasDelProveedorEnLaBase(categoriaId, claveProveedores.split(",")).then((m) => vigente && setRecibidas(m));
    return () => {
      vigente = false;
    };
  }, [categoriaId, claveProveedores]);

  const prendas = useMemo(() => {
    const p = hallado?.prendas ?? [];
    // Sin categoría, el orden ya viene de la base: la de la etiqueta, las marcas del envío y lo más reciente.
    if (!categoriaId || enTodo) return p;
    const exactas = p.filter((x) => x.exacta);
    return [...exactas, ...(galeriaDePrendas(p.filter((x) => !x.exacta), { busqueda: "", marcasDelEnvio: claveMarcas.split(","), recibidas, referencia }) as PrendaDelCatalogo[])];
  }, [hallado, categoriaId, enTodo, claveMarcas, recibidas, referencia]);

  // De a 40: el resto se dibuja al acercarse al final.
  const [tope, setTope] = useState(DE_A);
  const final = useRef<HTMLSpanElement>(null);
  const hayMas = tope < prendas.length;
  useEffect(() => {
    const el = final.current;
    if (!el || !hayMas) return;
    const mira = new IntersectionObserver((v) => v.some((x) => x.isIntersecting) && setTope((t) => t + DE_A), { rootMargin: "300px" });
    mira.observe(el);
    return () => mira.disconnect();
  }, [hayMas, tope]);

  const enVuelo = useRef(false);
  const avisos = useRef<HTMLDivElement>(null);
  async function hacer(cual: string, que: () => Promise<FalloAlElegir>) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEligiendo(cual);
    setFalla(null);
    const fallo = await que();
    enVuelo.current = false;
    setEligiendo(null);
    setFalla(fallo);
    // Se elige desde abajo de la galería: lo que falta decidir se dice arriba.
    if (fallo) requestAnimationFrame(() => avisos.current?.scrollIntoView({ block: "nearest" }));
  }
  const elegir = (p: PrendaDelCatalogo) => hacer(p.productoId, () => onElegir(p));

  // La etiqueta es de una sola prenda: se elige sin preguntar.
  const elegirAlDia = useRef(elegir);
  useEffect(() => {
    elegirAlDia.current = elegir;
  });
  const resuelta = useRef<string | null>(null);
  useEffect(() => {
    if (!hallado || hallado.pedido !== pedido || !enTodo || resuelta.current === pedido) return;
    resuelta.current = pedido;
    const la = laDeLaEtiqueta(hallado.prendas);
    if (la) void elegirAlDia.current(la);
  }, [hallado, pedido, enTodo]);

  function escribir(t: string) {
    setQ(t);
    setTope(DE_A);
    if (t.trim() !== leida) setLeida(null);
  }
  function leer(codigo: string) {
    const texto = busquedaDesdeLectura(codigo);
    if (!texto) return;
    setQ(texto);
    setLeida(texto);
    setTope(DE_A);
    // La misma etiqueta otra vez es otro pedido.
    setVez((n) => n + 1);
  }

  const vacia = !buscando && prendas.length === 0;
  return (
    <div className="rm-prenda rq-cual" data-campo={fila?.campo}>
      <header className="rm-tit">
        {fila?.foto && (
          <FotoQueSeAgranda src={fila.foto} nombre="Tu foto" className="rq-tu-foto">
            <Tela foto={fila.foto} categoria={fila.categoria} ancho={60} />
          </FotoQueSeAgranda>
        )}
        <div className="rm-quees">
          <h2 title={titulo}>{titulo}</h2>
          {fila && (fila.datos.length > 0 || fila.estado) && (
            <div className="rm-ligas">
              {fila.datos.map((d) => (
                <span key={d}>{d}</span>
              ))}
              {fila.estado && (
                <span className="rm-estado" aria-live="polite">
                  {fila.estado}
                </span>
              )}
            </div>
          )}
        </div>
        {fila && (
          <div className="rm-acc">
            <Boton type="button" peso="discreto" className="rm-acc-nota" data-guia="recepcion.observaciones" aria-label="Anotar algo de estas prendas" onClick={fila.onNota}>
              <span className="inline-flex items-center gap-2">
                <MessageSquarePlus aria-hidden className="h-4 w-4 shrink-0" />
                <span className="rm-acc-texto">Nota</span>
              </span>
            </Boton>
            {fila.onQuitar && (
              <Boton type="button" peso="discreto" aria-label="Quitar estas prendas del envío" onClick={fila.onQuitar}>
                <span className="inline-flex items-center gap-2">
                  <Trash2 aria-hidden className="h-4 w-4 shrink-0" />
                  <span className="rm-acc-texto">Quitar</span>
                </span>
              </Boton>
            )}
            {fila.menu}
          </div>
        )}
      </header>

      <div className="rm-cuerpo">
        <div className="rm-avisos" ref={avisos}>
          {error ? (
            <Aviso
              tono="error"
              chico
              accion={
                onReintentar && (
                  <button type="button" className="btn-cayla btn-enlace" onClick={onReintentar}>
                    Reintentar
                  </button>
                )
              }
            >
              {error}
            </Aviso>
          ) : falla ? (
            <AvisoAlElegir fallo={falla} ocupado={eligiendo !== null} onHacer={(que) => void hacer("opcion", que)} />
          ) : (
            fila?.aviso
          )}
        </div>
        <div className="rq-busca">
          <Boton type="button" peso="primario" className="rq-leer" data-guia="recepcion.leer-etiqueta" onClick={() => setCamara(true)}>
            <span className="inline-flex items-center gap-2">
              <ScanLine aria-hidden className="h-4 w-4 shrink-0" />
              Leer etiqueta
            </span>
          </Boton>
          <Buscador
            ref={buscador}
            className="rq-buscador"
            guia="recepcion.cual-es"
            valor={q}
            onCambio={escribir}
            buscando={buscando}
            etiqueta="Buscar la prenda en el catálogo"
            placeholder="Nombre, color o etiqueta" // sugerir-fijo: dice en qué se busca, no un ejemplo de prenda
            autoFocus={!enCelular}
            enterKeyHint="search"
            onKeyDown={(e) => {
              // La pistola escribe el código y manda Enter: eso es una lectura.
              if (e.key !== "Enter" || !q.trim()) return;
              e.preventDefault();
              leer(q);
            }}
          />
          {fila?.categoria && !fila.libre ? (
            <button type="button" className="rq-elige rq-pildora" disabled={!fila.onCambiarCategoria} title={fila.onCambiarCategoria ? "Cambiar la categoría" : undefined} onClick={fila.onCambiarCategoria}>
              {dibujoDe(fila.categoria)}
              <span>{fila.categoria.nombre}</span>
            </button>
          ) : (
            <CampoDeLista
              pildora
              etiqueta="Categoría"
              titulo="Categoría"
              valor={categoriaId}
              texto={categoria?.nombre ?? ""}
              marcador="Todas las categorías"
              todas="Todas las categorías"
              grupos={gruposDeCategorias(categorias, uso)}
              icono={categoria ? dibujoDe(categoria) : undefined}
              iconoDe={(id) => (id ? dibujoDe(categorias.find((c) => c.id === id)) : null)}
              onElegir={(id) => {
                setCategoriaId(id);
                setLeida(null);
                setTope(DE_A);
              }}
            />
          )}
        </div>

        {fila?.notas}
        <div className="rq-galeria" data-guia="recepcion.galeria" aria-busy={buscando}>
          {hallado === null &&
            Array.from({ length: enCelular ? 9 : 12 }, (_, i) => (
              <span key={i} aria-hidden className="rq-tarjeta rq-espera">
                <span className="rp-tela" />
                <b />
                <small />
              </span>
            ))}
          {prendas.slice(0, tope).map((p) => (
            <Tarjeta key={p.productoId} p={p} enLista={enLaLista.has(p.productoId)} ocupada={eligiendo !== null} esta={eligiendo === p.productoId} onElegir={() => void elegir(p)} />
          ))}
          {vacia && hallado && (
            <div className="rq-nada">
              {hallado.error ? (
                <Aviso
                  tono="error"
                  chico
                  titulo="No se pudo buscar en el catálogo"
                  accion={
                    <button type="button" className="btn-cayla btn-enlace" onClick={() => setVez((n) => n + 1)}>
                      Reintentar
                    </button>
                  }
                />
              ) : (
                <>
                  <p>{hallado.pideCategoria ? "Elige la categoría para buscar." : `No está en ${categoria && !enTodo ? categoria.nombre : "el catálogo"}. Créala con «Es nueva».`}</p>
                  {/* Con una categoría puesta solo se miró ahí: antes de crearla, se busca en las demás (repetiría una prenda que ya existe). */}
                  {categoria && !enTodo && busqueda && !(fila?.categoria && !fila.libre) && (
                    <button
                      type="button"
                      className="btn-cayla btn-enlace area-dedo"
                      onClick={() => {
                        setCategoriaId("");
                        setTope(DE_A);
                      }}
                    >
                      Buscar en todas las categorías
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        {hayMas && <span ref={final} aria-hidden className="block h-px" />}
      </div>

      <footer className="rm-pie rq-pie">
        {salida && (
          <Boton type="button" peso="discreto" data-guia="recepcion.sin-decir" onClick={salida.onClick}>
            {salida.texto}
          </Boton>
        )}
        {/* Con el error a la vista no se sabe si existe: crearla a ciegas repite prendas en el catálogo. Se ofrece igual, porque sin internet tampoco se crea. */}
        <Boton type="button" peso="fantasma" className="rq-nueva" data-guia="recepcion.prenda-nueva" disabled={hallado === null} onClick={() => onNueva({ categoriaId, nombre: enTodo ? "" : busqueda })}>
          <span className="inline-flex items-center gap-2">
            <Plus aria-hidden className="h-4 w-4 shrink-0" />
            Es nueva
          </span>
        </Boton>
      </footer>

      {camara && (
        <EscanerBusqueda
          titulo="Leer la etiqueta"
          pista="Centra la etiqueta de la prenda en el cuadro"
          onCodigo={(codigo) => {
            setCamara(false);
            leer(codigo);
          }}
          onEscribir={() => {
            setCamara(false);
            window.setTimeout(() => buscador.current?.focus(), 0);
          }}
          onClose={() => setCamara(false)}
        />
      )}
    </div>
  );
}

function Tarjeta({ p, enLista, ocupada, esta, onElegir }: { p: PrendaDelCatalogo; enLista: boolean; ocupada: boolean; esta: boolean; onElegir: () => void }) {
  const colores = coloresDeLaPrenda(p);
  return (
    <button type="button" className="rq-tarjeta" disabled={ocupada && !esta} aria-busy={esta || undefined} onClick={onElegir}>
      <Tela foto={p.fotoUrl} categoria={p.categoria ? { nombre: p.categoria.nombre, prefijo: p.categoria.prefijo, familia: p.categoria.familia } : null} colorHex={colores[0]?.hex ?? null} ancho={180} />
      <b>{p.nombre}</b>
      <small>{p.marca?.nombre ?? "Sin marca"}</small>
      {colores.length > 0 && (
        <span className="rq-puntos" title={colores.map((c) => c.nombre).join(", ")}>
          <span className="sr-only">{colores.map((c) => c.nombre).join(", ")}</span>
          {colores.slice(0, MAX_PUNTOS).map((c) => (
            <i key={c.nombre} aria-hidden data-color-dato style={c.hex ? { background: c.hex } : undefined} />
          ))}
        </span>
      )}
      {enLista && (
        <span className="rq-en-lista">
          <Chip tono="pizarra">En la lista</Chip>
        </span>
      )}
    </button>
  );
}
