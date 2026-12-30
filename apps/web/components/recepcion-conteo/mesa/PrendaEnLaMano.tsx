"use client";

import { IdentidadAltaProveedor } from "@/components/alta-producto/IdentidadAlta";
import { useCallback, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { Check, MessageSquarePlus, Trash2 } from "lucide-react";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { Chip } from "@/components/ui/Chip";
import type { ColorAlta } from "@/lib/alta-producto";
import { idCampoCosto } from "@/lib/costo-y-precio-al-recibir";
import type { LineaParaContar } from "@/lib/recepcion-conteo-reglas";
import type { PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import { esDensa } from "@/lib/recepcion-mesa-reglas";
import { conMiles } from "@/lib/recepcion-modelos-reglas";
import type { ResultadoDeSalida } from "@/lib/recepcion-salida-reglas";
import type { BorradorTallas } from "@/lib/recepcion-tallas-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { useLlevarAlStock, type VarianteQueSale, type IntentoDeLlevar } from "../useLlevarAlStock";
import type { usePreciosDeVenta } from "../usePreciosDeVenta";
import { PieDeLlevar } from "./PieDeLlevar";
import { TableroDeTallas, type ListasDeLaPrenda } from "./TableroDeTallas";
import { Tela, type CategoriaDeLaTela } from "./Tela";

// La prenda en la mano (ADR-0781): qué es, cuántas llegaron de cada talla, cuánto costó, a cuánto se vende y un botón que la lleva al stock. Todo a la vista, sin
// hojas en el camino. Es la cara de una prenda que YA está en el catálogo; la que todavía no existe pasa antes por «¿Cuál es?» (`CualEs`).
//
// Sus datos y su foto no se editan aquí: se cambian en Catálogo, que es de quien tiene ese módulo. Medidas: app/estilos/vidrio/recibir-prenda.css.

export function PrendaEnLaMano({
  productoId,
  nombre,
  marca,
  nueva,
  foto,
  categoria,
  coloresCatalogo,
  prenda,
  onLeer,
  borrador,
  contadas,
  dijeron,
  enStock,
  soloMover,
  aviso,
  abrirTallas,
  llenar,
  estado,
  error,
  onReintentar,
  onNota,
  notas,
  menu,
  onQuitar,
  onOtraPrenda,
  onLoQueAnoto,
  onCambiar,
  onDejarSuma,
  listas,
  salen,
  despachoId,
  linea,
  sede,
  sedeId,
  soloSede,
  creadaAqui,
  responsable,
  esperandoGuardar,
  noSeGuardo,
  precios,
  costoEscrito,
  onCosto,
  etiquetas,
  onEtiquetas,
  distinto,
  onHecho,
  onParcial,
  onSinRespuesta,
  onConteoCambiado,
  onLlevando,
  onYaHabiaEntrado,
  intentos,
}: {
  productoId: string;
  nombre: string;
  marca: string | null;
  /** Llegó por primera vez: se creó al recibir. */
  nueva: boolean;
  foto: string | null;
  categoria: CategoriaDeLaTela;
  coloresCatalogo: readonly ColorAlta[];
  /** `null` mientras se leen sus tallas y colores. */
  prenda: PrendaRecepcion | null;
  /** La trae; `false` si no se pudo. */
  onLeer: () => Promise<boolean>;
  borrador: BorradorTallas | null;
  contadas: number;
  dijeron: number | null;
  /** Las que ya entraron desde este envío. */
  enStock: number;
  soloMover: boolean;
  /** Lo que hay que saber antes de tocar: volvió de corregir, o la pantalla quedó atrás. */
  aviso?: ReactNode;
  abrirTallas: number;
  llenar: number;
  /** «Guardando…», «Guardado» o quién la contó. */
  estado: string | null;
  error: string | null;
  onReintentar: () => void;
  /** Abre la hoja de la observación. En el celular vive en el «⋯». */
  onNota: () => void;
  notas?: ReactNode;
  /** El «⋯»: lo que se usa a veces (`MenuDeLaPrenda`). */
  menu: ReactNode;
  onQuitar?: () => void;
  onOtraPrenda?: () => void;
  onLoQueAnoto?: () => void;
  onCambiar: (b: BorradorTallas) => void;
  onDejarSuma: (n: number) => void;
  listas: ListasDeLaPrenda;
  /** Lo que sale al tocar el botón, según el tablero. */
  salen: { unidades: number; danadas: number; variantes: readonly VarianteQueSale[] };
  despachoId: string;
  linea: LineaParaContar;
  sede: string;
  sedeId: string | null;
  soloSede: boolean;
  creadaAqui: boolean;
  responsable: ControlResponsable;
  esperandoGuardar: boolean;
  noSeGuardo: boolean;
  precios: ReturnType<typeof usePreciosDeVenta>;
  costoEscrito: string | undefined;
  onCosto: (texto: string) => void;
  etiquetas: boolean;
  onEtiquetas: (si: boolean) => void;
  /** «Distinto por color o talla». `null`: llegó en un color y una talla, no hay nada distinto que decir. */
  distinto: ComponentProps<typeof PieDeLlevar>["distinto"];
  onHecho: (r: ResultadoDeSalida) => void;
  onParcial: (r: ResultadoDeSalida, quedan: readonly VarianteQueSale[]) => void;
  onSinRespuesta: (tanda: readonly VarianteQueSale[]) => void;
  onConteoCambiado: () => void;
  /** Avisa mientras la prenda está entrando al stock: la mesa no recibe toques en ese rato. */
  onLlevando: (si: boolean) => void;
  onYaHabiaEntrado: () => void;
  /** Las marcas de los intentos de llevar, guardadas por la mesa: la prenda puede salir de la mano y volver. */
  intentos: { mapa: Map<string, IntentoDeLlevar>; de: string };
}) {
  const cuerpo = useRef<HTMLDivElement>(null);
  const [vez, setVez] = useState(0);
  const salida = useLlevarAlStock({
    activo: true,
    despachoId,
    nombre,
    sedeId,
    linea,
    productoId,
    variantes: salen.variantes,
    variantesDeLaPrenda: prenda?.variantes.map((v) => v.id),
    creadaAqui,
    soloSede,
    responsable,
    esperandoGuardar,
    noSeGuardo,
    precios,
    costoEscrito,
    onCosto,
    distinto: distinto?.valor ? { valor: distinto.valor, filas: distinto.filas[distinto.valor.modo], poner: distinto.onPoner } : null,
    onParcial,
    onSinRespuesta,
    onHecho: (r) => {
      setVez((n) => n + 1);
      onHecho(r);
    },
    onConteoCambiado,
    onYaHabiaEntrado,
    intentos,
    enModal: false,
  });

  const llevando = salida.guardando;
  useEffect(() => {
    onLlevando(llevando);
    return () => onLlevando(false);
  }, [llevando, onLlevando]);

  // Las tallas y los colores se leen al elegir la prenda. Si no llegan se dice y se reintenta: sin ellas no hay dónde contar.
  const [sinTallas, setSinTallas] = useState(false);
  const leer = useRef(onLeer);
  useEffect(() => {
    leer.current = onLeer;
  });
  const traer = useCallback(async () => {
    setSinTallas(false);
    // relleno-a-proposito: un corte de red se dice igual que una lectura vacía, con «Reintentar»
    setSinTallas(!(await leer.current().catch(() => false)));
  }, []);
  const falta = prenda === null;
  useEffect(() => {
    if (!falta) return;
    const t = window.setTimeout(() => void traer(), 0);
    return () => window.clearTimeout(t);
  }, [falta, traer]);

  const tallasALaVista = borrador?.tallas.length ?? 0;
  const densa = esDensa(tallasALaVista);
  const primerColor = borrador?.colores[0] ? (coloresCatalogo.find((c) => c.codigo === borrador.colores[0])?.hex ?? null) : null;
  /** Falta contar: el cursor a la primera talla; con el dedo solo se lleva a la vista, para que el teclado no tape el tablero. */
  const irATallas = () => {
    const casilla = cuerpo.current?.querySelector<HTMLInputElement>("input[data-variante]");
    casilla?.scrollIntoView({ block: "center" });
    if (window.matchMedia("(pointer: fine)").matches) casilla?.focus({ preventScroll: true });
  };

  return (
    <div className="rm-prenda" data-densa={densa || undefined} data-tallas={tallasALaVista}>
      <header className="rm-tit">
        <span aria-hidden className="rm-mini">
          <Tela foto={foto} categoria={categoria} colorHex={primerColor} ancho={60} />
        </span>
        <div className="rm-quees">
          <h2 title={nombre}>{nombre}</h2>
          <div className="rm-ligas">
            {marca && <span>{marca}</span>}
            {nueva && <Chip tono="pizarra">Nueva</Chip>}
            {onOtraPrenda && (
              <button type="button" className="btn-cayla btn-enlace" onClick={onOtraPrenda}>
                Es otra prenda
              </button>
            )}
            {onLoQueAnoto && (
              <button type="button" className="btn-cayla btn-enlace" data-guia="recepcion.compra" onClick={onLoQueAnoto}>
                Lo que anotó Compras
              </button>
            )}
            {estado && (
              <span className="rm-estado" aria-live="polite">
                {estado}
              </span>
            )}
          </div>
        </div>
        <div className="rm-acc">
          <Boton type="button" peso="discreto" className="rm-acc-nota" data-guia="recepcion.observaciones" aria-label={`Anotar algo de ${nombre}`} onClick={onNota}>
            <span className="inline-flex items-center gap-2">
              <MessageSquarePlus aria-hidden className="h-4 w-4 shrink-0" />
              <span className="rm-acc-texto">Nota</span>
            </span>
          </Boton>
          {onQuitar && (
            <Boton type="button" peso="discreto" aria-label={`Quitar ${nombre} del envío`} onClick={onQuitar}>
              <span className="inline-flex items-center gap-2">
                <Trash2 aria-hidden className="h-4 w-4 shrink-0" />
                <span className="rm-acc-texto">Quitar</span>
              </span>
            </Boton>
          )}
          {menu}
        </div>
      </header>

      <div ref={cuerpo} className="rm-cuerpo">
        <div className="rm-avisos">
          {falta && sinTallas && (
            <Aviso
              tono="error"
              chico
              titulo="No se pudieron leer sus tallas y colores"
              accion={
                <button type="button" className="btn-cayla btn-enlace" onClick={() => void traer()}>
                  Reintentar
                </button>
              }
            />
          )}
          {aviso}
        </div>
        <div className="rm-cuantas" style={{ "--rm-n": tallasALaVista } as CSSProperties}>
          <div className="rm-foto">
            {foto ? (
              <FotoQueSeAgranda src={foto} nombre={nombre} className="rm-foto-boton">
                <Tela foto={foto} categoria={categoria} colorHex={primerColor} ancho={270} />
              </FotoQueSeAgranda>
            ) : (
              <Tela foto={null} categoria={categoria} colorHex={primerColor} ancho={270} />
            )}
          </div>
          <div className="min-w-0">
            {enStock > 0 && (
              <p className="rm-nota">
                <Chip tono="verde" versalitas={false}>
                  <Check aria-hidden className="h-3 w-3" />
                  {enStock === 1 ? "1 ya en el stock" : `${conMiles(enStock)} ya en el stock`}
                </Chip>
              </p>
            )}
            {prenda && borrador && (
              <IdentidadAltaProveedor control={responsable}>
              <TableroDeTallas
                key={vez}
                prenda={prenda}
                coloresCatalogo={coloresCatalogo}
                categoria={categoria}
                borrador={borrador}
                contadas={contadas}
                dijeron={dijeron}
                soloMover={soloMover}
                abrir={abrirTallas}
                llenar={llenar}
                onCambiar={onCambiar}
                onDejarSuma={onDejarSuma}
                listas={listas}
                alTerminar={() => document.getElementById(`rm-${idCampoCosto(productoId)}`)?.focus()}
              />
              </IdentidadAltaProveedor>
            )}
            {notas}
          </div>
        </div>
      </div>

      <PieDeLlevar
        salida={salida}
        precios={precios}
        productoId={productoId}
        nombre={nombre}
        sede={sede}
        sedeId={sedeId}
        soloSede={soloSede}
        unidades={salen.unidades}
        danadas={salen.danadas}
        danadasPorDecir={false}
        responsable={responsable}
        esperandoGuardar={esperandoGuardar}
        noSeGuardo={noSeGuardo}
        aviso={
          error && (
            <Aviso
              tono="error"
              chico
              accion={
                <button type="button" className="btn-cayla btn-enlace" onClick={onReintentar}>
                  Reintentar
                </button>
              }
            >
              {error}
            </Aviso>
          )
        }
        etiquetas={etiquetas}
        onEtiquetas={onEtiquetas}
        onIrATallas={irATallas}
        distinto={distinto}
      />
    </div>
  );
}
