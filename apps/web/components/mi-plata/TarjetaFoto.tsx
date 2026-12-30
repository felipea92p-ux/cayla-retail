"use client";

import { useState } from "react";
import { Camera, Check } from "lucide-react";
import { objecionArchivo } from "@/lib/adjuntos-compra";
import { PapelDeCompra } from "./EtiquetaBolsa";
import { VistaDelPapel } from "./VistaDelPapel";

// La foto de un papel (el voucher, la boleta del gasto, el papel de la compra) como una tarjeta punteada de un toque, con su ayuda; lista,
// con el borde verde y el nombre del archivo (maqueta docs/maquetas/compras-formidable-2026-10/). La usan las hojas de Mi plata y el paso
// del papel de «Compré ropa»: una sola cara para lo mismo (ADR-0358).
//
// `camara` (de fábrica): el celular abre la cámara directo, para fotografiar un papel. Sin ella deja elegir también de la galería: el
// voucher de un Yape o de una transferencia casi siempre es una captura de pantalla que ya está en el celular, y con la cámara forzada
// no había cómo adjuntarla.
//
// `forma="camara"` (la mesa de Mis compras, ADR-0782): la misma tarjeta, parada y al costado del formulario; con la foto puesta, se ve la foto. Sus
// medidas: app/estilos/vidrio/mis-compras-mesa.css (`mcm-camara`).
//
// `forma="boton"` (las hojas «Me dieron plata» y «Otro gasto»): un botón, porque ahí la foto acompaña y no manda; puesta, se vuelve verde y dice «Foto
// lista».
//
// Un archivo que no se puede subir (muy pesado, de otro tipo) se rechaza al elegirlo, con el motivo en la tarjeta: antes se aceptaba y
// recién al tocar «Anotar» o «Guardar», con todo lo demás ya llenado, decía «No se subió la foto».
export function TarjetaFoto({
  archivo,
  onArchivo,
  titulo = "Tomar la foto",
  ayuda,
  camara = true,
  deshabilitada = false,
  forma = "fila",
  yaTiene = false,
  guia,
}: {
  archivo: File | null;
  onArchivo: (f: File | null) => void;
  titulo?: string;
  /** Lo que se lee debajo mientras no hay foto: «Que se lea el total y el número». Con forma de botón, su pista al pasar el mouse. */
  ayuda: string;
  /** Abre la cámara directo (un papel); `false` deja elegir de la galería (una captura de pantalla). */
  camara?: boolean;
  deshabilitada?: boolean;
  forma?: "fila" | "camara" | "boton";
  /** Al corregir (`forma="camara"`): ya hay una foto guardada; tocarla la cambia. */
  yaTiene?: boolean;
  guia?: string;
}) {
  const [rechazo, setRechazo] = useState<string | null>(null);
  const entrada = (
    <input
      type="file"
      accept="image/*,application/pdf"
      capture={camara ? "environment" : undefined}
      className="sr-only"
      disabled={deshabilitada}
      onChange={(e) => {
        const f = e.target.files?.[0] ?? null;
        e.target.value = "";
        // Cancelar el selector no borra la foto que ya estaba.
        if (!f) return;
        const motivo = objecionArchivo(f);
        setRechazo(motivo);
        if (!motivo) onArchivo(f);
      }}
    />
  );
  if (forma === "camara") {
    return (
      <label data-guia={guia} className="mcm-camara" data-puesta={archivo || yaTiene ? "" : undefined} data-guardada={(yaTiene && !archivo) || undefined} data-apagada={deshabilitada || undefined}>
        {archivo ? (
          <VistaDelPapel archivo={archivo} />
        ) : yaTiene ? (
          <>
            <span className="mcm-papelote">
              <PapelDeCompra conFoto />
            </span>
            <span className="mcm-camara-otra">
              <Camera aria-hidden className="h-4 w-4" />
              Otra foto
            </span>
          </>
        ) : (
          <>
            <Camera aria-hidden className="mcm-camara-icono" />
            <b>{titulo}</b>
            {!rechazo && <span>{ayuda}</span>}
          </>
        )}
        {rechazo && (
          <span role="alert" data-mal>
            {rechazo} Elige otra.
          </span>
        )}
        {entrada}
      </label>
    );
  }
  if (forma === "boton") {
    return (
      <div className="grid justify-items-start gap-1.5">
        <label data-guia={guia} title={archivo ? archivo.name : ayuda} className="btn-cayla btn-secundario mch-foto" data-puesta={archivo ? "" : undefined} data-apagada={deshabilitada || undefined}>
          <span className="relative">
            {archivo ? <Check aria-hidden /> : <Camera aria-hidden />}
            {archivo ? "Foto lista" : titulo}
          </span>
          {entrada}
        </label>
        {rechazo && (
          <p className="text-detalle text-rojo-profundo" role="alert">
            {rechazo} Elige otra.
          </p>
        )}
      </div>
    );
  }
  return (
    <label
      data-guia={guia}
      // El `<input>` está oculto (`sr-only`): con el teclado, el anillo de foco del sistema se dibuja en la tarjeta entera (`has-…:focus-visible`).
      className={`mov-boton flex w-full cursor-pointer items-center gap-3 rounded-2xl border-[1.5px] p-3.5 text-left has-[:focus-visible]:[outline-offset:var(--foco-separacion)] has-[:focus-visible]:[outline:var(--foco-ancho)_solid_var(--foco-color)] ${
        archivo ? "border-solid border-verde" : "border-dashed border-borde-control"
      } ${deshabilitada ? "pointer-events-none opacity-60" : ""}`}
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl vd-lente text-tinta">
        {archivo ? <Check className="h-5 w-5 text-verde" aria-hidden /> : <Camera className="h-5 w-5" aria-hidden />}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium text-tinta">{archivo ? `Lista: ${archivo.name}` : titulo}</span>
        {rechazo ? (
          <span className="block text-sm text-rojo-profundo" role="alert">
            {rechazo} Elige otra.
          </span>
        ) : (
          <span className="block text-sm text-taupe">{archivo ? "Toca para cambiarla" : ayuda}</span>
        )}
      </span>
      {entrada}
    </label>
  );
}
