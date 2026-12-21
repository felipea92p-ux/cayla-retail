import Link from "next/link";
import { Aviso } from "@/components/ui/Aviso";
import type { AvisoEnvioAbierto } from "@/lib/ajuste-envio-abierto";

/** El aviso de «Ajustar stock» cuando se resta una prenda que entró por un envío que sigue abierto. Avisa: no frena el guardado. */
export function AvisoEntroPorEnvio({ aviso, className }: { aviso: AvisoEnvioAbierto | null; className?: string }) {
  if (!aviso) return null;
  const enlaces = aviso.enlaces.map((e) => (
    <Link key={e.href} href={e.href} className="btn-enlace">
      {e.texto}
    </Link>
  ));
  // Un envío: su enlace a la derecha. Varios (una prenda que entró por más de uno): bajo la frase, que a la derecha no caben a 375 px.
  return (
    <Aviso tono="atencion" titulo={aviso.titulo} className={className} guia="existencias.ajuste-envio-abierto" accion={enlaces.length === 1 ? enlaces[0] : undefined}>
      {aviso.texto}
      {enlaces.length > 1 && <span className="mt-1 flex flex-wrap gap-x-5 gap-y-3">{enlaces}</span>}
    </Aviso>
  );
}
