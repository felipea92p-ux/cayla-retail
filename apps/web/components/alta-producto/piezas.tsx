"use client";

import { useContext, type ReactNode } from "react";
import { EtiquetaAhora, MarcaCampo, VozDelEstado } from "@/components/alta-producto/guia";
import { RetencionLuzContexto, useRetenerLuz, type ModoRetencion } from "@/components/guia-de-foco/useRetenerLuz";
import type { CampoAlta, EstadoCampo } from "@/lib/alta-producto-guia";

// Piezas compartidas del formulario "Nuevo producto" (ADR-0109).
//
// Regla de marca (globals.css): el rojo es acento, máx. 2 por pantalla. El
// formulario anterior pintaba de rojo cada chip elegido; acá "elegido" se
// dice con tinta (borde y fondo oscuros suaves + marca ✓), el rojo queda para
// lo que bloquea, y el ámbar para lo que avisa pero deja seguir.

/** El chip de elegir/desmarcar. `aria-pressed` para que un lector de pantalla diga "activado". */
export function ChipOpcion({
  elegido,
  onClick,
  children,
  className = "",
  disabled = false,
  chico = false,
}: {
  elegido: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  /** Dentro de una celda de tabla (las causas del cierre de Recibir): 32 px de alto, letra de 13 px y lo elegido relleno, para que tres opciones quepan
   *  en dos líneas de la columna y la fila no se estire. */
  chico?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={elegido}
      disabled={disabled}
      className={`relative flex items-center gap-1.5 rounded-md border transition-colors disabled:opacity-40 ${chico ? "min-h-8 px-2 py-1 text-xs" : "min-h-9 px-4 py-1.5 text-sm"} ${
        elegido
          ? chico
            ? "border-tinta bg-tinta text-crema"
            : "border-tinta bg-tinta/[0.07] text-tinta"
          : "border-tinta/15 text-tinta/75 hover:border-tinta/40"
      } ${className}`}
    >
      {/* La chica marca lo elegido rellenándose (como la maqueta de Recibir), sin el ✓: el ✓ la ensanchaba y empujaba a sus vecinas a
          otra línea en una celda angosta. En la normal, el ✓ va en el margen que ya tiene: elegir una talla no mueve a las demás. */}
      {elegido && !chico && (
        <span aria-hidden className="absolute left-1 top-1/2 -translate-y-1/2 text-xs leading-none">
          ✓
        </span>
      )}
      {children}
    </button>
  );
}

/**
 * El paso abierto del alta (spike 2026-09-24; 4 preguntas desde el spike v2 del 2026-09-28). Desde el 2026-10-06 (ADR-0260,
 * actualización) se dibuja SOLO el paso abierto, sin número: dónde está la persona, qué hizo y qué le falta lo dicen los puntos de
 * avance de arriba (`PuntosAvance`), y a un paso hecho se vuelve tocando su punto. Antes los pasos hechos se plegaban en una línea
 * con «Cambiar» y los que venían eran líneas punteadas: con los puntos, eran dos marcadores para lo mismo. El paso lleva abajo su
 * `pie`: qué le falta (o «Listo…», en verde) y las acciones que lo cierran —«← Atrás» y «Seguir →» en los pasos 2 y 3,
 * «← Atrás» y «Crear producto» en el 4—. El 1 no lleva pie: avanza solo al elegir la categoría.
 */
export function PasoAlta({
  numero,
  titulo,
  pie,
  children,
}: {
  numero: number;
  titulo: string;
  /** `texto`: lo primero que falta, o la frase de «listo» (`listo` la pinta en verde). `accion`: los botones que cierran el paso.
   *  `faltan`: «Falta: Marca · Tejido…» tocable (ADR-0284); si viene y el paso no está listo, reemplaza a `texto` a la vista y
   *  `texto` queda solo para el lector de pantalla. */
  pie?: { texto: string; listo: boolean; accion: ReactNode; faltan?: ReactNode };
  children: ReactNode;
}) {
  const id = `paso-${numero}`;
  return (
    // `scroll-mt`: al abrir el paso la página lo lleva arriba, bajo los puntos de avance pegados; la cabecera fija ya la descuenta la
    // página (`scroll-padding-top` de `<html>`, decisión 1A de Felipe, 2026-11-16). En el celular los puntos miden ~56 px y no 104.
    <section aria-labelledby={id} className="scroll-mt-[4.25rem] rounded-xl sm:scroll-mt-[7.5rem] border border-sand bg-papel">
      <div className="px-4 pt-4 sm:px-5">
        <h2 id={id} className="text-detalle font-semibold text-tinta">{/* unificar-fijo: el título de un paso de Nuevo producto, que tiene su diseño aprobado (ADR-0260, ADR-0284) */}
          {titulo}
        </h2>
      </div>
      {/* La entrada SIN `fill-mode: both` (a diferencia de `anim-revelar`): terminada, no le deja un `transform` puesto al
          contenedor. Si se lo dejara, las listas en `position: fixed` de adentro (ComboBuscable, el combo Responsable) se
          medirían contra este cuadro y no contra la ventana, y abrirían corridas lejos de su campo. Sin número a la izquierda, el
          contenido usa todo el ancho de la tarjeta (antes empezaba 56 px adentro, alineado con el título tras el número). */}
      <div className="px-4 pb-5 pt-3 [animation:cayla-revelar_var(--t-cambio)_var(--ease-cayla)] sm:px-5">
        {children}
        {pie && (
          // Pegado al borde de abajo de la ventana mientras el paso siga más abajo (ADR-0284): el paso 3 mide varias pantallas, y
          // el «qué falta» y el «Seguir →» no pueden quedar enterrados al fondo. Sale de los márgenes del contenido (`-mx`) y
          // se pega al fondo de la tarjeta (`-mb-5`) para que, en su lugar natural, no deje un hueco. Solo desde `xl` (el mismo corte que el
          // resumen de la derecha, FichaPrevia): en celular y tablet
          // la barra de la ficha ya va pegada abajo con su «Siguiente: …» tocable, y las dos juntas taparían un cuarto de la pantalla.
          <div data-pie-alta className="z-10 xl:sticky xl:bottom-0 -mx-4 -mb-5 mt-5 flex flex-wrap items-center justify-end gap-3 rounded-b-xl border-t border-sand bg-papel px-4 py-3.5 sm:-mx-5 sm:px-5">
            {pie.faltan && !pie.listo ? (
              <>
                <p role="status" className="sr-only">
                  {pie.texto}
                </p>
                {pie.faltan}
              </>
            ) : (
              <p role="status" className={`mr-auto text-sm ${pie.listo ? "text-verde" : "text-taupe"}`}>
                {pie.texto}
              </p>
            )}
            {pie.accion}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Un campo dentro de un paso (spike v2, 2026-09-28): el título ARRIBA y su ayuda al lado, en la misma línea; los controles
 * debajo, a todo el ancho. Antes el título iba en una columna de 8rem a la izquierda y le robaba ancho a las muestras de
 * tejido y a la tabla. Sin «obligatorio» en rojo: casi todo lo es, así que la ayuda marca lo opcional («Opcional · …») y
 * el rojo queda para los errores.
 *
 * «El hilo» (ADR-0284): con `campo` y `estado`, el título lleva a su izquierda una marca (hecho, sigue aquí, falta, opcional) y
 * el campo que sigue se tiñe y dice «Sigue aquí». Sin ellos, la fila se dibuja como siempre.
 */
export function FilaAlta({
  etiqueta,
  ayuda,
  accion,
  campo,
  estado,
  retiene,
  children,
}: {
  etiqueta: string;
  ayuda?: ReactNode;
  /** A la derecha del título (atajos). */
  accion?: ReactNode;
  campo?: CampoAlta;
  estado?: EstadoCampo;
  /** «texto» (por defecto): la luz espera mientras se teclea en la fila. «fila»: para tallas y colores, donde se eligen VARIAS
   *  opciones: espera mientras se siga eligiendo dentro de ella. */
  retiene?: ModoRetencion;
  children: ReactNode;
}) {
  // La luz se queda en esta fila mientras la persona la está llenando; ver `useRetenerLuz`. El formulario provee quién escucha; fuera
  // de él (o sin `campo`) no hace nada.
  const retener = useRetenerLuz(campo, useContext(RetencionLuzContexto), retiene);
  const titulo = (
    <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {campo && estado && estado !== "opcional" && (
        <span className="self-center">
          <MarcaCampo estado={estado} />
        </span>
      )}
      <span className="text-sm font-semibold text-tinta">
        {estado && <VozDelEstado estado={estado} />}
        {etiqueta}
      </span>
      {estado === "ahora" && <EtiquetaAhora flota />}
      {ayuda && <span className="text-sm leading-snug text-taupe">{ayuda}</span>}
      {accion && <span className="ml-auto">{accion}</span>}
    </div>
  );
  if (!campo || !estado) {
    return (
      <div className="border-t border-sand py-3.5 first:border-t-0 first:pt-0.5">
        {titulo}
        <div className="min-w-0">{children}</div>
      </div>
    );
  }
  return (
    <div {...retener} data-campo={campo} data-estado={estado} className="hilo-fila scroll-mt-8">
      <div className="hilo-fila-in">
        {titulo}
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

/**
 * Un grupo opcional y plegable («Temporada y etiquetas · opcional»); quien lo usa decide si arranca abierto. Plegado,
 * la línea dice qué se eligió («— Verano, 2 etiquetas»): nadie tiene que abrirlo para saber si ya lo llenó. Lo de
 * adentro se desmonta al plegar, así que su estado tiene que vivir en el formulario (las etiquetas propuestas ya viven
 * ahí por eso).
 */
export function PlegableAlta({
  titulo,
  resumen,
  abierto,
  onAlternar,
  children,
}: {
  titulo: string;
  /** Lo elegido adentro, o null si nada. */
  resumen: string | null;
  abierto: boolean;
  onAlternar: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-t border-sand pt-3">
      <button type="button" onClick={onAlternar} aria-expanded={abierto} className="flex w-full items-baseline gap-2 text-left text-xs font-semibold text-tinta">
        <span
          aria-hidden
          className={`inline-block transition-transform duration-(--t-cambio) [transition-timing-function:var(--ease-cayla)] motion-reduce:transition-none ${abierto ? "rotate-90" : ""}`}
        >
          ›
        </span>
        {titulo}
        <span className="font-normal text-taupe">
          · opcional
          {resumen && (
            <>
              {" — "}
              <b className="font-semibold text-tinta">{resumen}</b>
            </>
          )}
        </span>
      </button>
      {abierto && <div className="mt-1.5 [animation:cayla-revelar_var(--t-cambio)_var(--ease-cayla)]">{children}</div>}
    </div>
  );
}
