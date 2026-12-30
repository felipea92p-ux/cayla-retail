"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera, FileText } from "lucide-react";

/** La foto puesta, tal como se tomó. Un PDF, o una foto que este navegador no sabe dibujar, se dice con su nombre. */
export function VistaDelPapel({ archivo }: { archivo: File }) {
  const vista = useMemo(() => (archivo.type.startsWith("image/") ? URL.createObjectURL(archivo) : null), [archivo]);
  useEffect(() => () => (vista ? URL.revokeObjectURL(vista) : undefined), [vista]);
  const [sinDibujo, setSinDibujo] = useState<string | null>(null);
  return (
    <>
      {vista && sinDibujo !== vista ? (
        // eslint-disable-next-line @next/next/no-img-element -- la foto recién tomada vive en el aparato (blob:): el optimizador no la puede leer
        <img src={vista} alt="La foto del papel" onError={() => setSinDibujo(vista)} />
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
