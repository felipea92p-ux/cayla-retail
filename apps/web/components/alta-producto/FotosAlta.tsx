"use client";

import { useRef, type ChangeEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { MenuAcciones } from "@/components/ui/MenuAcciones";
import { useConDedo } from "@/components/ui/useEnCelular";
import type { ColorAlta } from "@/lib/alta-producto";
import type { Lectura } from "@/lib/colores-de-la-foto";

// Las fotos del alta, POR COLOR, sin subir nada todavía (spike Nuevo producto, 2026-09-24).
//
// Por qué antes no se podía: la edición (`FotosPorColor`, con `useSubirFotos`) sube cada archivo al almacén apenas se elige.
// En el alta eso dejaba el archivo huérfano si la persona cancelaba el formulario, así que las fotos se habían dejado
// para después de crear. Felipe (2026-09-24): «cuando agrego un nuevo producto no puedo cargar imagen».
//
// Ahora el archivo se guarda en el NAVEGADOR (con una vista previa local, `URL.createObjectURL`) y recién se sube
// cuando la base ya creó el producto (`NuevoProductoForm.onSubmit`). Cancelar no deja nada en el almacén, y crear el
// producto sigue siendo una sola transacción: si una foto no sube, el producto ya existe y la pantalla de éxito dice
// cuál faltó (principio 9: se degrada, no pierde el producto).
//
// Desde el ADR-0442 (Felipe, 2026-10-17) la foto no pasa por ninguna revisión ni preparación: queda aquí TAL CUAL la entrega la IA del
// equipo (un PNG con fondo transparente, por ejemplo) y se sube igual al crear. Antes, `RevisarFotosModal` la preparaba (ADR-0228).

export type FotoPendiente = {
  clave: string;
  /** La foto tal cual la eligieron: la que se sube y se muestra. */
  archivo: File;
  /** URL local (blob:) solo para mostrarla; se libera al quitarla o al salir. */
  vista: string;
  colorCodigo: string | null;
  /** Cómo se leyeron sus colores (ADR-0663), si el color salió de la foto: lo usa el «¿Por qué?» de su tarjeta. */
  lectura?: Lectura<ColorAlta>;
  /**
   * «Catálogo con IA» (2026-11-13): la versión de catálogo de esta foto, ya preparada en el navegador. `usar` dice cuál queda: con la de IA,
   * `vista` es la suya y al crear el producto se sube el par (`subirParDeCatalogo`); con «Usar mi foto», `vista` vuelve a `vistaReal`.
   */
  ia?: { png: Blob; vistaIA: string; vistaReal: string; usar: boolean };
};

/** La × que va sobre la miniatura de una foto y dice, sin abrir nada, «aquí se quita». Antes «Quitar» solo vivía dentro de la
 *  hoja que abre el enlace «1 foto» (alta) o la tarjeta (ficha), y quien se equivocaba de foto no lo encontraba (Felipe,
 *  2026-10-14). Con una sola foto la quita; con varias, `onClick` abre la hoja donde se elige cuál. Quitar una foto no
 *  pide confirmación (ley 7 de /formidable: perdonar antes que preguntar): en el alta todavía no se subió nada y en la
 *  ficha no se guarda hasta «Guardar». `className` la ubica en su esquina. */
export function BotonQuitarFoto({
  onClick,
  etiqueta,
  disabled = false,
  grande = false,
  className = "",
}: {
  onClick: () => void;
  etiqueta: string;
  disabled?: boolean;
  /** Sobre una tarjeta grande (la ficha) el círculo es de 28 px; sobre la miniatura de la tabla, de 20. */
  grande?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={etiqueta}
      title={etiqueta}
      // `before:` agranda el área que se toca sin agrandar el círculo (queda sobre una miniatura de 34 px).
      className={`absolute z-[1] grid ${grande ? "h-7 w-7" : "h-5 w-5"} place-items-center rounded-full bg-tinta text-crema shadow-sm transition-colors before:absolute before:-inset-1 before:content-[''] hover:bg-rojo-profundo disabled:opacity-40 ${className}`}
    >
      <X /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ aria-hidden className="h-3 w-3" strokeWidth={3} />
    </button>
  );
}

/** El botón que abre el selector de archivos. Sin `children` es la casilla «+» de siempre; la tabla de la prenda le
 *  pasa su propio aspecto (cámara, miniatura) con `className` y `children`. */
export function BotonFoto({
  onArchivos,
  disabled,
  etiqueta,
  className = "grid h-16 w-[3.25rem] place-items-center rounded-md border border-dashed border-tinta/25 text-lg text-taupe transition-colors hover:border-tinta/50 hover:text-tinta disabled:opacity-40",
  children = "+",
  accept = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
  multiple = true,
  capture,
  camaraOGaleria = false,
  guia,
}: {
  onArchivos: (f: File[]) => void;
  disabled: boolean;
  etiqueta: string;
  className?: string;
  children?: ReactNode;
  /** Lo que se puede elegir. Recibir acepta también HEIC y AVIF (`ACEPTA_FOTO_TOMADA`), que se convierten al abrirse. */
  accept?: string;
  multiple?: boolean;
  /** En el celular, abre la cámara directo (como «Tomar foto» de Contar). */
  capture?: "environment" | "user";
  /** Con el dedo, el botón pregunta «Tomar foto» o «Elegir de la galería» (Felipe 2026-12-21). Hace falta: en Android, Chrome abre
   *  el selector de fotos del sistema cuando solo se aceptan imágenes, y ese selector no trae la cámara. Con el mouse, el selector de siempre. */
  camaraOGaleria?: boolean;
  /** El `data-guia` del botón, si la guía interactiva de la pantalla lo enciende. */
  guia?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const camara = useRef<HTMLInputElement>(null);
  const conDedo = useConDedo();
  const preguntar = camaraOGaleria && conDedo && !capture;
  const alElegir = (e: ChangeEvent<HTMLInputElement>) => {
    onArchivos(Array.from(e.target.files ?? []));
    e.target.value = "";
  };
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple={multiple}
        capture={capture}
        accept={accept}
        className="sr-only"
        // El camino es el botón de al lado, que tiene su nombre: el input escondido no se alcanza con Tab ni lo lee el lector de pantalla
        // (lo encontraba como «archivo» sin nombre, WCAG 4.1.2; /milimetro 2026-11-16). Igual que `ElegirDibujoDeInsignia`.
        tabIndex={-1}
        aria-hidden
        disabled={disabled}
        onChange={alElegir}
      />
      {preguntar && (
        // La cámara, aparte: con `capture` el teléfono la abre directo (en Android y en iPhone), una foto a la vez.
        <input ref={camara} type="file" capture="environment" accept={accept} className="sr-only" tabIndex={-1} aria-hidden disabled={disabled} onChange={alElegir} />
      )}
      {preguntar ? (
        <MenuAcciones
          etiqueta={etiqueta}
          deshabilitado={disabled}
          guia={guia}
          cara={{ clase: className, contenido: children }}
          items={[
            // El clic de la opción todavía es el toque de la persona: el navegador deja abrir el selector desde él.
            { clave: "camara", etiqueta: "Tomar foto", onSelect: () => camara.current?.click() },
            { clave: "galeria", etiqueta: "Elegir de la galería", onSelect: () => input.current?.click() },
          ]}
        />
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={disabled}
          aria-label={etiqueta}
          title={etiqueta}
          data-guia={guia}
          className={className}
        >
          {children}
        </button>
      )}
    </>
  );
}
