"use client";

import { leerConteos } from "@/lib/recepcion-conteo-acciones";
import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck, SearchX, SlidersHorizontal } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Buscador } from "@/components/ui/Buscador";
import { Boton, BotonEnlace } from "@/components/ui/campos";
import { EnlaceVer } from "@/components/ui/EnlaceVer";
import { DesplegablePildora } from "@/components/ui/FiltrosPildora";
import { BotonLimpiar, FiltroPuesto } from "@/components/ui/FiltrosPuestos";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { Vacio } from "@/components/ui/Vacio";
import { BotonVerMas } from "@/components/ui/VerMas";
import type { CostoRecepcion } from "@/components/RecepcionesRecientes";
import { CancelarRecepcion } from "@/components/recepcion-conteo/CancelarRecepcion";
import { EnvioAbierto } from "@/components/recepcion-conteo/RecibidoPorEnvio";
import type { RecepcionReciente } from "@/lib/compras-reglas";
import {
  VISTAS_DE_ENVIOS,
  alternarFiltro,
  cuentaPorVista,
  enviosPorCerrar,
  filasDeLaSede,
  filtrarEnvios,
  haceCuanto,
  marcasDichas,
  opcionesDeFiltro,
  paraAnular,
  parteEnStock,
  sinNadaContado,
  textoAvance,
  textoBuscableDeFila,
  textoDeFiltro,
  vistaDe,
  vistaInicial,
  type FilaDeEnvio,
  type VistaDeEnvios,
} from "@/lib/envios-de-la-sede-reglas";
import { diaLima } from "@/lib/fechas-lima";
import { TERMINADOS_MAXIMO } from "@/lib/por-terminar-reglas";
import type { EnvioEnPortada } from "@/lib/portada-de-recibir-reglas";
import type { PendientesDeLaSede } from "@/lib/recepcion-conteo-reglas";
import { coincideConBusqueda } from "@/lib/recepcion-envio-busqueda";
import { TEXTO_LA_RECIBE_OTRA, type EnvioPorAbrir, type OrdenDirecta } from "@/lib/recepcion-envio-reglas";
import { fechaDiaMes } from "@/lib/tabla-viva-reglas";
import { useResponsable } from "@/lib/useResponsable";
import { HojaDetalle } from "./DetalleEnvioPorRecibir";
import { CerrarJuntos } from "./CerrarJuntos";
import { seCierraJunto } from "@/lib/cerrar-juntos-reglas";
import { FotosDeLaFila } from "./FotosDeEnvio";
import { PlacasDeRecibir } from "./PlacasDeRecibir";
import { HojaRecibirSinGuia } from "./RecibirSinGuia";

// La portada de Recibir mercadería (ADR-0781, Felipe 2026-12-29, maqueta docs/maquetas/recibir-tres-toques-2026-12): arriba, lo que toca hacer
// (`PlacasDeRecibir`); debajo, cada envío una vez, repartido en cuatro pestañas por lo que hay que hacer con él: terminar de contarlo, cerrarlo,
// esperarlo o mirarlo. Cada fila se reconoce por las fotos de lo que trae y dice en palabras cuánto falta. La lista única de una fila por envío es
// de ADR-0676 (propuesta «C · Índice»); lo que cambia es el orden por tarea y las fotos. Lo que es un estado («Contando», «Terminado») ya lo dice
// la pestaña y la línea del avance: no va además en una insignia.
//
// La fila abre lo de su estado: una orden sin guía y un envío en camino, su hoja de siempre; uno que se está contando o que falta terminar
// lleva a su envío; uno cerrado abre lo que trajo. Quien hizo la orden no la recibe (decisión 17): su fila lo dice en vez del botón.

const ANCLA_CERRADOS = { guia: "recibir.envios-terminados" };
const ENVIOS = { uno: "envío", varios: "envíos" } as const;
const VACIA: Record<VistaDeEnvios, { titulo: string; texto: (sede: string) => string }> = {
  terminar: { titulo: "Nada por terminar", texto: (sede) => `Todo lo que se contó en ${sede} ya está en el stock.` },
  cerrar: { titulo: "Nada por cerrar", texto: () => "Un envío llega aquí cuando todo lo que trajo ya está en el stock." },
  camino: { titulo: "Nada en camino", texto: (sede) => `Compras no mandó nada a ${sede} que falte recibir.` },
  cerrados: { titulo: "Todavía no hay envíos cerrados", texto: () => "Lo que se termine de recibir aparece aquí." },
};
/** Cuántos envíos se ven de una vez: con fotos, cincuenta filas juntas son una página que nadie recorre. */
const POR_VEZ = 12;

export function EnviosDeLaSede({
  envios,
  ordenes,
  sinLeerPorRecibir = false,
  sede,
  aMedias,
  proveedoresSinAviso,
  portada = null,
  pendientes,
  recibidos,
  costos,
  hoy,
}: {
  envios: EnvioPorAbrir[];
  ordenes: OrdenDirecta[];
  /** Los envíos por recibir no se pudieron leer: la tarjeta lo dice en vez de afirmar que no hay nada. */
  sinLeerPorRecibir?: boolean;
  sede: string;
  /** Lo contado y lo que ya entró al stock de cada envío abierto, por id (`fn_envios_a_medias`). */
  aMedias?: Readonly<Record<string, { enStock: number; contadas: number }>>;
  /** De quién es cada envío sin aviso abierto, por id. */
  proveedoresSinAviso?: Readonly<Record<string, readonly string[]>>;
  /** Cuánto falta en cada envío y qué prendas trae (`fn_portada_de_recibir`); `null` con una base que todavía no la tiene: sin fotos. */
  portada?: Readonly<Record<string, EnvioEnPortada>> | null;
  /** Lo que quedó por terminar; `null` si no se pudo leer. */
  pendientes: PendientesDeLaSede | null;
  /** Las últimas llegadas a la sede (hasta `TERMINADOS_MAXIMO`). */
  recibidos: RecepcionReciente[];
  /** El costo de cada llegada, solo para quien ve el dinero de Compras. */
  costos?: Record<string, CostoRecepcion>;
  /** El día de Lima (ISO): con él, la fecha dice «hace 5 días». */
  hoy: string;
}) {
  const router = useRouter();
  const todas = useMemo(
    () => filasDeLaSede({ envios, ordenes, aMedias, proveedoresSinAviso, portada, porTerminar: pendientes?.envios ?? [], recibidos }),
    [envios, ordenes, aMedias, proveedoresSinAviso, portada, pendientes, recibidos],
  );
  const [vista, setVista] = useState<VistaDeEnvios>(() => vistaInicial(todas));
  const [busqueda, setBusqueda] = useState("");
  const [cuantas, setCuantas] = useState(POR_VEZ);
  // La fila abierta en su lugar (una hoja): una orden sin guía, un envío en camino o uno cerrado.
  const [abierta, setAbierta] = useState<FilaDeEnvio | null>(null);
  const [anulando, setAnulando] = useState<FilaDeEnvio | null>(null);
  const [cerrandoJuntos, setCerrandoJuntos] = useState(false);
  // «Cerrar» de una fila: la misma hoja de «Cerrar juntos», con ese solo envío (se relee y se firma igual).
  const [cerrandoUno, setCerrandoUno] = useState<FilaDeEnvio | null>(null);

  const [filtros, setFiltros] = useState<string[]>([]);

  const cuenta = cuentaPorVista(todas);
  const q = busqueda.trim();
  // Se busca en las cuatro pestañas a la vez: quien busca «la caja de Kantu» no sabe si está por cerrar o cerrada.
  const deLaVista = useMemo(() => (q ? todas.filter((f) => coincideConBusqueda(textoBuscableDeFila(f), q)) : todas.filter((f) => vistaDe(f) === vista)), [todas, vista, q]);
  const visibles = useMemo(() => filtrarEnvios(deLaVista, filtros, hoy), [deLaVista, filtros, hoy]);
  const opciones = useMemo(() => opcionesDeFiltro(deLaVista), [deLaVista]);
  // De a doce: lo que sigue se pide con «Ver más». Si solo quedan una o dos, salen de una vez: un botón para ver una fila ocupa lo mismo que la fila.
  const quedan = visibles.length - cuantas > 2 ? visibles.length - cuantas : 0;

  function abrir(f: FilaDeEnvio) {
    if (f.href) router.push(f.href);
    else if (f.estado === "terminado" || !f.creadoPorMi) setAbierta(f);
  }
  function cambiarVista(v: VistaDeEnvios) {
    setVista(v);
    setBusqueda("");
    setCuantas(POR_VEZ);
    // Un filtro de la otra pestaña dejaría la lista vacía sin que se entienda por qué.
    setFiltros([]);
  }
  const faltaLeer = sinLeerPorRecibir && !q && vista !== "cerrados";

  return (
    <div className="rp">
      <PlacasDeRecibir filas={todas} hoy={hoy} onCerrar={() => setCerrandoJuntos(true)} />
      <section data-guia="recibir.envios" className="rp-lista" aria-labelledby="recibir-envios">
        <h2 id="recibir-envios" className="sr-only">
          Envíos de {sede}
        </h2>
        <div className="rp-herr">
          <div data-guia="recibir.envios-vista" className="min-w-0 max-w-full">
            <SegmentoDeslizante
              forma="modo"
              etiqueta="Qué envíos ver"
              valor={vista}
              onCambio={(v) => cambiarVista(v as VistaDeEnvios)}
              opciones={VISTAS_DE_ENVIOS.map((v) => ({ clave: v.clave, etiqueta: v.texto, conteo: cuenta[v.clave], ...(v.clave === "cerrados" && ANCLA_CERRADOS) }))}
            />
          </div>
          <div className="rp-busca">
            <Buscador
              valor={busqueda}
              onCambio={setBusqueda}
              placeholder="Marca, prenda o número" // sugerir-fijo: dice en qué se busca, no depende de nada elegido antes
              etiqueta="Buscar un envío por marca, prenda, proveedor, número o guía"
              guia="recibir.envios-buscar"
            />
            <div className="rp-filtros" data-guia="recibir.envios-filtrar">
              <DesplegablePildora icono={SlidersHorizontal} etiqueta="Filtros" opciones={opciones} queCuenta={ENVIOS} anchoMinimo={290} varias={{ valores: filtros, onValores: setFiltros, alternar: alternarFiltro }} />
              {filtros.length > 0 && (
                <span aria-hidden className="rp-filtros-n">
                  {filtros.length}
                </span>
              )}
            </div>
          </div>
        </div>
        {filtros.length > 0 && (
          <div className="rp-puestos">
            {filtros.map((x) => (
              <FiltroPuesto key={x} onQuitar={() => setFiltros((f) => alternarFiltro(f, x))} etiqueta={`Quitar ${textoDeFiltro(x)}`}>
                {textoDeFiltro(x)}
              </FiltroPuesto>
            ))}
            <BotonLimpiar onClick={() => setFiltros([])}>Limpiar filtros</BotonLimpiar>
          </div>
        )}
        {faltaLeer && (
          <div className="p-4">
            <Aviso tono="atencion" chico titulo="No se pudieron leer los envíos por recibir">
              Recarga la página. Lo que quedó por terminar y lo cerrado sí se ve.
            </Aviso>
          </div>
        )}
        {visibles.length > 0 ? (
          <ul>
            {visibles.slice(0, quedan > 0 ? cuantas : undefined).map((f, i) => (
              <Fila key={f.clave} f={f} hoy={hoy} primera={i === 0} onAbrir={() => abrir(f)} onAnular={() => setAnulando(f)} onCerrar={() => setCerrandoUno(f)} />
            ))}
          </ul>
        ) : faltaLeer ? null : q || filtros.length > 0 ? (
          <Vacio icono={<SearchX />} titulo={q ? `Ningún envío con «${q}»` : "Ningún envío con esos filtros"} />
        ) : (
          <Vacio icono={<PackageCheck />} titulo={VACIA[vista].titulo}>
            {VACIA[vista].texto(sede)}
          </Vacio>
        )}
        {(quedan > 0 || cuantas > POR_VEZ) && (
          <BotonVerMas abierto={quedan === 0} onCambiar={(abrirMas) => setCuantas(abrirMas ? cuantas + POR_VEZ : POR_VEZ)} texto={quedan > POR_VEZ ? `Ver ${POR_VEZ} más de ${quedan}` : `Ver ${quedan} más`} />
        )}
        {vista === "cerrados" && !q && (
          <div className="rp-abajo">
            {recibidos.length >= TERMINADOS_MAXIMO && <p className="rp-sub">Las {TERMINADOS_MAXIMO} llegadas más recientes.</p>}
            <EnlaceVer href="/recibir?vista=recibidas" guia="recibir.ver-todo">
              Ver todo lo recibido
            </EnlaceVer>
          </div>
        )}
      </section>

      {cerrandoJuntos && <CerrarVarios completos={enviosPorCerrar(todas)} hoy={hoy} onCerrados={() => router.refresh()} onClose={() => setCerrandoJuntos(false)} />}
      {cerrandoUno && <CerrarVarios completos={[cerrandoUno]} hoy={hoy} onCerrados={() => router.refresh()} onClose={() => setCerrandoUno(null)} />}
      {anulando && (
        <AnularVacio
          envio={anulando}
          onCerrar={() => setAnulando(null)}
          onAnulado={() => {
            setAnulando(null);
            router.refresh();
          }}
        />
      )}
      {abierta?.estado === "terminado" && abierta.recibido && <EnvioAbierto envio={abierta.recibido} costos={costos} onClose={() => setAbierta(null)} />}
      {abierta?.estado === "en_camino" && abierta.envio && <HojaDetalle envio={abierta.envio} sede={sede} onCerrar={() => setAbierta(null)} />}
      {abierta?.estado === "sin_guia" && abierta.orden && <HojaRecibirSinGuia orden={abierta.orden} sede={sede} onCerrar={() => setAbierta(null)} />}
    </div>
  );
}

/** Lo que se hace con un envío, en una palabra; quien hizo la orden no la recibe (decisión 17). */
function Accion({ f, hoy, onAbrir, onAnular, onCerrar }: { f: FilaDeEnvio; hoy: string; onAbrir: () => void; onAnular: () => void; onCerrar: () => void }) {
  const cual = f.numero ?? "el envío";
  if (f.estado === "terminado")
    return (
      <Boton type="button" peso="discreto" onClick={onAbrir} aria-label={`Ver ${cual}`}>
        Ver
      </Boton>
    );
  if (f.creadoPorMi) return <span className="rp-sub">{TEXTO_LA_RECIBE_OTRA}</span>;
  if (paraAnular(f, hoy))
    return (
      <Boton type="button" peso="discreto" onClick={onAnular} aria-label={`Anular ${cual}`}>
        Anular
      </Boton>
    );
  // Completo: se puede cerrar aquí mismo o seguir sumándole prendas (Felipe 2026-12-30: casi todo se recibe sin aviso y el envío sigue
  // creciendo). El que pide decidir algo (la guía, un proveedor) también trae los dos, pero su «Cerrar» entra al envío: se decide adentro.
  if (f.href && vistaDe(f) === "cerrar")
    return (
      <>
        <BotonEnlace href={f.href} peso="discreto" aria-label={`Seguir ${cual}`}>
          Seguir
        </BotonEnlace>
        {seCierraJunto(f) ? (
          <Boton type="button" peso="fantasma" onClick={onCerrar} aria-label={`Cerrar ${cual}`}>
            {"Cerrar" /* unificar-fijo: cierra el envío (lo da por recibido), no una hoja */}
          </Boton>
        ) : (
          <BotonEnlace href={f.href} peso="fantasma" aria-label={`Cerrar ${cual}: falta decidir algo adentro`}>
            {"Cerrar" /* unificar-fijo: cierra el envío (lo da por recibido), no una hoja */}
          </BotonEnlace>
        )}
      </>
    );
  if (f.href) {
    const verbo = f.estado === "por_terminar" ? "Terminar" : "Seguir";
    return (
      <BotonEnlace href={f.href} peso="fantasma" aria-label={`${verbo} ${cual}`}>
        {verbo}
      </BotonEnlace>
    );
  }
  // Abre la hoja con lo que trae: ahí se empieza a recibir o, en una orden sin guía, se dice que llegó (decisión 48).
  return (
    <Boton type="button" peso="fantasma" onClick={onAbrir} aria-label={`Abrir ${f.numero ?? f.sinNumero ?? "el envío"}: ver lo que trae y empezar a recibir`}>
      Abrir
    </Boton>
  );
}

/** Un envío: las fotos y las marcas primero, como se reconoce la caja (ADR-0644); su código; desde cuándo; cuánto falta, y qué hacer. */
function Fila({ f, hoy, primera, onAbrir, onAnular, onCerrar }: { f: FilaDeEnvio; hoy: string; primera: boolean; onAbrir: () => void; onAnular: () => void; onCerrar: () => void }) {
  const codigo = f.numero ?? f.sinNumero ?? "Envío";
  // Casi siempre llega de muchos proveedores (Felipe 2026-11-17): sus nombres están en lo que la fila abre, en el globo y en el buscador.
  const nombre = marcasDichas(f.marcas) ?? marcasDichas(f.proveedores) ?? (sinNadaContado(f) ? "Sin prendas" : codigo);
  const dia = diaLima(f.instante);
  const parte = f.estado === "terminado" ? null : parteEnStock(f);
  return (
    <li className="rp-env" data-guia={primera ? "recibir.envios-fila" : undefined}>
      <FotosDeLaFila prendas={f.prendas} />
      <span className="rp-que">
        <button type="button" onClick={onAbrir} className="rp-nombre" title={[f.marcas.join(", "), f.proveedores.join(", ")].filter(Boolean).join(". ") || undefined}>
          {nombre}
        </button>
        <span className="rp-sub tabular-nums">
          {nombre === codigo ? null : codigo}
          {/* ADR-0721: un fardo de bolsas dice cuántas trae (se abre por su número en el contador). */}
          {f.bolsas > 0 && ` (${f.bolsas} ${f.bolsas === 1 ? "bolsa" : "bolsas"})`}
        </span>
      </span>
      <span className="rp-fecha">
        <b>{dia ? fechaDiaMes(dia, hoy) : "—"}</b>
        {dia && <span className="rp-sub">{haceCuanto(f, hoy)}</span>}
      </span>
      <span className="rp-avance" data-guia={primera ? "recibir.envios-recibido" : undefined}>
        {parte !== null && <BarraAvance pct={parte * 100} color={f.faltan > 0 ? "var(--color-avance-medio)" : undefined} decorativa />}
        <span>{textoAvance(f)}</span>
      </span>
      <span className="rp-accion">
        <Accion f={f} hoy={hoy} onAbrir={onAbrir} onAnular={onAnular} onCerrar={onCerrar} />
      </span>
    </li>
  );
}

/** Cerrar de una vez los completos, con su propia firma: se pide recién al abrir la hoja. */
function CerrarVarios(p: Omit<ComponentProps<typeof CerrarJuntos>, "responsable">) {
  return <CerrarJuntos {...p} responsable={useResponsable()} />;
}

/** Anular desde la lista un envío que nadie contó: la misma hoja que dentro del envío. Con su propia firma, que se pide recién al abrirla. */
function AnularVacio({ envio, onCerrar, onAnulado }: { envio: FilaDeEnvio; onCerrar: () => void; onAnulado: () => void }) {
  const responsable = useResponsable();
  // La lista se leyó hace un rato: si alguien empezó a contarlo después, la hoja lo dice («Se descartan N prendas contadas») en vez de
  // prometer que nadie contó nada (auditoría 2026-12-30). Si la lectura falla, queda lo que decía la lista.
  const [contadas, setContadas] = useState(0);
  // Cuántas veces se leyó: la hoja vuelve a leer cuando la base le dice que lo contado cambió.
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    let vivo = true;
    void leerConteos(envio.clave).then(({ conteos }) => {
      if (vivo && conteos) setContadas(conteos.conteos.reduce((a, c) => a + c.contadas, 0));
    });
    return () => {
      vivo = false;
    };
  }, [envio.clave, vuelta]);
  return (
    <CancelarRecepcion
      detalle={{ id: envio.clave, numero: envio.numero ?? "el envío", version: envio.version ?? 0 }}
      contadas={contadas}
      responsable={responsable}
      onCambio={() => setVuelta((v) => v + 1)}
      onCancelado={onAnulado}
      onCerrar={onCerrar}
    />
  );
}
