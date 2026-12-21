"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ExternalLink, SearchX } from "lucide-react";
import { Buscador } from "@/components/ui/Buscador";
import { Vacio } from "@/components/ui/Vacio";
import { Aviso } from "@/components/ui/Aviso";
import { FotoDePrenda } from "@/components/ui/FotoDePrenda";
import { Chip } from "@/components/ui/Chip";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { useEnCelular } from "@/components/ui/useEnCelular";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { buscarParecidasEnTodasLasMarcas, buscarPrendasParaRecibir, leerRecibidasDelProveedorEnLaBase } from "@/lib/recepcion-envio-acciones";
import { MAX_PRENDAS_PARA_RECIBIR, type CategoriaDeLinea, type PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import { MAX_COLORES_EN_TARJETA, coloresDeLaPrenda, galeriaDePrendas, porQueArriba, type ReferenciaDelModelo } from "@/lib/recepcion-galeria-reglas";

// «Ya la tengo» (ADR-0362, fase 4): la prenda que llegó ya existe en el catálogo. Se busca entre las de ESA categoría y marca
// (`fn_prendas_para_recibir`, hasta 30) o de todas las marcas (`fn_parecidas_para_recibir`, hasta 200) mientras se escribe —nunca esperando
// un Enter (ADR-0358, buscador)—.
//
// Desde el 2026-11-14 (tablero de Recibir, tarea 9) es una GALERÍA: la reposición se reconoce por la foto, así que cada prenda es una tarjeta
// con su foto en grande, su nombre, su marca y sus colores. Al escribir quedan solo las que coinciden (antes solo se ordenaban) y salen
// primero las marcas que ya trae el envío (`galeriaDePrendas`, lógica pura con su prueba). Tocar una tarjeta la ELIGE ahí mismo, sin abrir su
// ficha: descartar una candidata ya no cuesta abrir y volver. La ficha queda a un toque («Ver ficha») para cuando haya duda.
// Arriba van las más parecidas (Felipe 2026-11-14): lo que este proveedor ya mandó, y lo de mismo costo y precio que el modelo que llegó; cada
// tarjeta dice su porqué en una línea. Lo que ya está en la lista del envío lleva «En tu lista» sobre la foto.

export function ElegirPrendaExistente({
  categoria,
  marca,
  todasLasMarcas = false,
  marcasDelEnvio = [],
  elegidaId = null,
  proveedorIds = [],
  referencia = null,
  enLaLista,
  onElegir,
  onVerFicha,
  onEsNueva,
  catalogoHref,
  foto = null,
  deACuatro = false,
  onListo,
}: {
  categoria: CategoriaDeLinea;
  /** `id` vacío = sin marca (ADR-0393, 2026-10-14). */
  marca: { id: string | null; nombre: string };
  /** Busca en todas las marcas de la categoría (`fn_parecidas_para_recibir`), y cada tarjeta dice la suya. `marca` queda solo como nombre del filtro. */
  todasLasMarcas?: boolean;
  /** Las marcas que ya trae este envío: sus prendas salen primero. */
  marcasDelEnvio?: readonly (string | null)[];
  /** La tarjeta elegida, marcada con su ✓. */
  elegidaId?: string | null;
  /** Los proveedores del envío: lo que ya mandaron sale primero (`fn_recibidas_del_proveedor`). */
  proveedorIds?: readonly string[];
  /** El costo y el precio del modelo que llegó: lo de mismo costo y precio sale arriba. */
  referencia?: ReferenciaDelModelo | null;
  /** Las prendas que ya están en la lista del envío. */
  enLaLista?: ReadonlySet<string>;
  onElegir: (prenda: PrendaRecepcion) => void;
  /** Abre la ficha de la elegida. Sin él, no se ofrece. */
  onVerFicha?: () => void;
  /** Crearla como nueva, desde el vacío. Sin él (la hoja ya lo tiene en su pie), el vacío no lo repite. */
  onEsNueva?: () => void;
  /** El catálogo con la misma categoría y marca, para abrirlo en otra pestaña. Sin él, no se ofrece. */
  catalogoHref?: string;
  /** La foto que se tomó al contar: junto al buscador, para compararla con las de la galería (Felipe 2026-12-07, cara A de la maqueta). */
  foto?: string | null;
  /** Las tarjetas de a cuatro por fila («¿Esta prenda ya existe?», cara A); sin esto, las que quepan. */
  deACuatro?: boolean;
  /** Ya respondió la búsqueda de esta categoría y marca (bien o mal): quien crea «como nueva» espera a que se vean las que ya existen. */
  onListo?: (listo: boolean) => void;
}) {
  // Abre SIEMPRE vacío, con toda la categoría y marca a la vista (Felipe 2026-12-07): el nombre anotado al contar puede ser cualquiera
  // («Chaleco xd»), y buscar por él escondía la prenda que ya existe. Se busca por nombre solo si la persona lo escribe.
  const [busqueda, setBusqueda] = useState("");
  const enCelular = useEnCelular();
  const [prendas, setPrendas] = useState<PrendaRecepcion[] | null>(null);
  // Arranca buscando: al abrirse ya pide las prendas de la categoría y marca.
  const [buscando, setBuscando] = useState(true);
  const [fallo, setFallo] = useState(false);
  // La respuesta que llega tarde (de una búsqueda vieja) no pisa a la última.
  const vuelta = useRef(0);
  // Hasta la primera respuesta de ESTA categoría y marca, la galería guarda el lugar de cuatro tarjetas (Formidable 2026-12-07, cambio 1: al
  // llegar las prendas, «Crear como nueva» bajaba ~300 px y el clic se perdía o creaba la prenda sin haber visto la que ya existía).
  const claveGaleria = `${categoria.id}|${marca.id ?? ""}|${todasLasMarcas}`;
  const [respondio, setRespondio] = useState<string | null>(null);
  const listo = respondio === claveGaleria;
  const onListoRef = useRef(onListo);
  useEffect(() => {
    onListoRef.current = onListo;
  });
  useEffect(() => {
    onListoRef.current?.(listo);
  }, [listo]);
  // Lo que ya mandó el proveedor: se pide una vez por categoría. Si no responde, la galería ordena sin ello.
  const [recibidas, setRecibidas] = useState<ReadonlyMap<string, string>>(new Map());
  const claveProveedores = [...proveedorIds].sort().join(",");
  useEffect(() => {
    let vigente = true;
    const ids = claveProveedores ? claveProveedores.split(",") : [];
    void leerRecibidasDelProveedorEnLaBase(categoria.id, ids).then((m) => {
      if (vigente) setRecibidas(m);
    });
    return () => {
      vigente = false;
    };
  }, [categoria.id, claveProveedores]);

  function escribir(texto: string) {
    setBusqueda(texto);
    setBuscando(true);
  }

  useEffect(() => {
    const mia = ++vuelta.current;
    const t = window.setTimeout(
      async () => {
        const { prendas: halladas, error } = todasLasMarcas
          ? await buscarParecidasEnTodasLasMarcas(categoria.id, busqueda)
          : await buscarPrendasParaRecibir(categoria.id, marca.id, busqueda);
        if (mia !== vuelta.current) return;
        setBuscando(false);
        setFallo(Boolean(error));
        setPrendas(error ? [] : halladas);
        setRespondio(`${categoria.id}|${marca.id ?? ""}|${todasLasMarcas}`);
      },
      busqueda ? 250 : 0,
    );
    return () => window.clearTimeout(t);
  }, [categoria.id, marca.id, busqueda, todasLasMarcas]);

  const filtrada = useMemo(
    () => (prendas ? galeriaDePrendas(prendas, { busqueda, marcasDelEnvio, recibidas, referencia }) : null),
    [prendas, busqueda, marcasDelEnvio, recibidas, referencia],
  );
  const galeria = filtrada;
  const elegida = elegidaId ? galeria?.find((p) => p.productoId === elegidaId) ?? prendas?.find((p) => p.productoId === elegidaId) ?? null : null;

  // `fn_parecidas_para_recibir` trae hasta 200; `fn_prendas_para_recibir`, hasta MAX_PRENDAS_PARA_RECIBIR.
  const tope = todasLasMarcas ? 200 : MAX_PRENDAS_PARA_RECIBIR;
  const conteo =
    galeria === null || galeria.length === 0
      ? ""
      : !busqueda.trim() && (prendas?.length ?? 0) >= tope
        ? `Las primeras ${tope}: escribe para encontrar la tuya`
        : `${galeria.length} ${galeria.length === 1 ? "prenda" : "prendas"}`;
  // Cómo se nombra lo que se busca: «polos de Miramhe», «polos sin marca» o, en todas las marcas, solo «polos».
  const deQue = `${categoria.nombre.toLowerCase()}${todasLasMarcas ? "" : marca.id ? ` de ${marca.nombre}` : " sin marca"}`;
  const hayEnLaCategoria = (prendas?.length ?? 0) > 0;

  // En el teléfono (Felipe 2026-12-21: «el buscador debería subir para dar más espacio a las prendas»): al tocar el buscador, su fila sube al borde
  // de arriba de la hoja, y la galería queda a la vista sobre el teclado. Espera a que el teclado termine de subir: antes, la hoja todavía no se
  // apoyó sobre él y la fila quedaría donde ya no se ve.
  const filaBuscador = useRef<HTMLDivElement>(null);
  function llevarArriba() {
    if (!enCelular) return;
    window.setTimeout(() => filaBuscador.current?.scrollIntoView({ block: "start", behavior: prefiereQuieto() ? "auto" : "smooth" }), 320);
  }

  return (
    <div data-guia="recepcion.ya-la-tengo" className="space-y-2.5">
      <div ref={filaBuscador} className="flex scroll-mt-8 items-start gap-3.5" onFocus={llevarArriba}>
        {foto && (
          <FotoQueSeAgranda src={foto} nombre="Tu foto" className="grid shrink-0 justify-items-center gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element -- la foto que se tomó al contar puede ser un `blob:` que todavía no se sube */}
            <img src={foto} alt="" className="h-15 w-12 rounded-md object-cover vd-hundido" />
            <span className="text-xs font-semibold uppercase tracking-wide text-tenue">Tu foto</span>
          </FotoQueSeAgranda>
        )}
        <div className="min-w-0 flex-1">
          <Buscador
            valor={busqueda}
            onCambio={escribir}
            buscando={buscando}
            conteo={conteo}
            placeholder="Nombre, código, marca o color" // sugerir-fijo: dice en qué se busca, no un ejemplo de prenda
            // La misma frase del vacío: «entre camisas y blusas sin marca», nunca «de Sin marca».
            etiqueta={`Buscar la prenda entre ${deQue}`}
            // En el teléfono no abre el teclado solo: la prenda se reconoce por su foto, y el teclado tapaba la mitad de la galería al llegar.
            autoFocus={!enCelular}
          />
        </div>
      </div>
      {fallo && (
        <Aviso tono="error" chico titulo="No se pudo buscar">
          Vuelve a escribir en un momento; si sigue, crea la prenda como nueva.
        </Aviso>
      )}
      {galeria !== null && galeria.length === 0 && !fallo && !buscando && (
        <Vacio
          tamano="chico"
          icono={<SearchX />}
          // Con algo escrito y prendas en la categoría, volver a verlas todas; sin nada que mostrar, crearla (si el pie de la hoja no lo ofrece ya).
          accion={
            busqueda.trim() && hayEnLaCategoria
              ? { texto: "Ver todas", onClick: () => escribir("") }
              : onEsNueva
                ? { texto: "Crearla como nueva", onClick: onEsNueva }
                : undefined
          }
        >
          {/* Lo buscado se parte donde haga falta: un código o un enlace pegados, sin espacios, desbordaban la hoja (/chaos 2026-12-21). */}
          <span className="[overflow-wrap:anywhere]">{busqueda.trim() ? `No hay ${deQue} que digan «${busqueda.trim()}».` : `Todavía no hay ${deQue} en el catálogo.`}</span>
        </Vacio>
      )}
      {/* La línea está desde antes de elegir: si apareciera al tocar, empujaría la galería bajo el dedo (ADR-0185). */}
      {onVerFicha && (!listo || (galeria !== null && galeria.length > 0)) && (
        // Sin «Toca la que llegó» (Felipe 2026-12-07: «texto mínimo»): la galería ya se toca. Con una elegida, su ficha a un toque.
        <p className="flex min-h-6 items-baseline gap-1.5 text-sm text-secundario" aria-live="polite">
          {elegida ? (
            // Un nombre largo se recorta; el enlace queda siempre a la vista, también a 375 px.
            <button type="button" className="btn-enlace min-w-0 truncate" onClick={onVerFicha}>
              Ver la ficha de {elegida.nombre}
            </button>
          ) : (
            catalogoHref && (
              <a className="btn-enlace inline-flex items-center gap-1" href={catalogoHref} target="_blank" rel="noopener noreferrer">
                Ver el catálogo
                <ExternalLink aria-hidden className="h-3.5 w-3.5" />
              </a>
            )
          )}
        </p>
      )}
      {!listo && (
        <ul aria-hidden className={`rc-galeria ${deACuatro ? "rc-galeria-cuatro" : ""}`}>
          {[0, 1, 2, 3].map((i) => (
            <li key={i}>
              <span className="rc-galeria-tarjeta">
                <span className="block aspect-[3/4] w-full animate-pulse rounded-campo bg-tinta/10" />
                <span className="block h-4 w-3/4 animate-pulse rounded-sm bg-tinta/10" />
                <span className="block h-3.5 w-1/2 animate-pulse rounded-sm bg-tinta/10" />
              </span>
            </li>
          ))}
        </ul>
      )}
      {listo && galeria !== null && galeria.length > 0 && (
        <ul data-resultados className={`rc-galeria ${deACuatro ? "rc-galeria-cuatro" : ""}`} aria-label={`Prendas de ${categoria.nombre}`}>
          {galeria.map((p) => {
            const colores = coloresDeLaPrenda(p);
            const marcaDe = todasLasMarcas ? (p.marca?.nombre ?? "Sin marca") : null;
            const esta = p.productoId === elegidaId;
            const porQue = porQueArriba(p, { recibidas, referencia });
            return (
              <li key={p.productoId}>
                <button type="button" className="rc-galeria-tarjeta" aria-pressed={esta} onClick={() => onElegir(p)}>
                  <span className="rc-galeria-foto">
                    {/* `next/image` carga la foto recién cuando la tarjeta se acerca a la vista: 200 tarjetas no bajan 200 fotos al abrir. */}
                    <FotoDePrenda fotoUrl={p.fotoUrl} colorHex={colores[0]?.hex ?? null} prefijo={categoria.prefijo} familia={categoria.familia} categoria={categoria.nombre} />
                    {esta && (
                      <span className="rc-galeria-visto" aria-hidden>
                        <Check className="h-3.5 w-3.5" strokeWidth={3} /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3 */ />
                      </span>
                    )}
                  </span>
                  {/* Junto al texto y no sobre la foto: sobre una foto rosa o estampada no se leía. */}
                  {enLaLista?.has(p.productoId) && (
                    <span className="rc-galeria-en-lista">
                      <Chip tono="pizarra">En tu lista</Chip>
                    </span>
                  )}
                  <span className="rc-galeria-nombre">{p.nombre}</span>
                  {(marcaDe || p.codigo) && (
                    <span className="rc-galeria-dato">
                      {marcaDe && <span className="mr-2">{marcaDe}</span>}
                      {p.codigo && <span>{p.codigo}</span>}
                    </span>
                  )}
                  {porQue && <span className="rc-galeria-porque">{porQue}</span>}
                  {colores.length > 0 && (
                    <span className="rc-galeria-colores" title={colores.map((c) => c.nombre).join(", ")}>
                      <span className="sr-only">{colores.map((c) => c.nombre).join(", ")}</span>
                      {colores.slice(0, MAX_COLORES_EN_TARJETA).map((c) => (
                        <span key={c.nombre} aria-hidden data-color-dato className="rc-galeria-punto" style={c.hex ? { backgroundColor: c.hex } : undefined} />
                      ))}
                      {colores.length > MAX_COLORES_EN_TARJETA && <span aria-hidden>+{colores.length - MAX_COLORES_EN_TARJETA}</span>}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
