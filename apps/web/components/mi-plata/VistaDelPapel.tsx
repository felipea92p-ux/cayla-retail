"use client";

import { useCallback, useState } from "react";
import { Camera, FileText } from "lucide-react";

/** La foto puesta, tal como se tomó. Un PDF, o una foto que este navegador no sabe dibujar, se dice con su nombre. */
export function VistaDelPapel({ archivo }: { archivo: File }) {
  const [sinDibujo, setSinDibujo] = useState<File | null>(null);
  // La dirección de la foto nace y se suelta con su `<img>`: una guardada aparte se soltaba antes de dibujarse.
  const poner = useCallback(
    (img: HTMLImageElement) => {
      const url = URL.createObjectURL(archivo);
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [archivo],
  );
  return (
    <>
      {archivo.type.startsWith("image/") && sinDibujo !== archivo ? (
        // eslint-disable-next-line @next/next/no-img-element -- la foto recién tomada vive en el aparato (blob:): el optimizador no la puede leer
        <img ref={poner} alt="La foto del papel" onError={() => setSinDibujo(archivo)} />
      ) : (
        <>
          <FileText aria-hidden className="mcm-camara-icono" />
          <span className="mcm-camara-nombre">{archivo.name}</span>
        </>
      )}
      <span className="mcm-camara-otra">
        <Camera aria-hidden className="h-4 w-4" />
        Otra foto
      </span>
    </>
  );
}
