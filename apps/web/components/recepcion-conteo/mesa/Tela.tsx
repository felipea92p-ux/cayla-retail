import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { SinFoto } from "@/components/ui/PrendaCelda";

export type CategoriaDeLaTela = { prefijo: string | null; familia: string | null; nombre: string } | null;

/**
 * La foto de una prenda en Recibir: 4 × 5, sobre su tela. Sin foto, el ícono de su categoría sobre su color (ADR-0333); `hueca`, un marco punteado para lo que
 * todavía no se sabe cuál es. El tamaño lo pone quien la usa (`.rp-tela` en su lugar): `ancho` solo dice qué imagen pedir.
 */
export function Tela({ foto, categoria, colorHex = null, ancho, hueca = false }: { foto: string | null; categoria: CategoriaDeLaTela; colorHex?: string | null; ancho: number; hueca?: boolean }) {
  const sinFoto = <SinFoto tamano="h-full w-full" colorHex={colorHex} prefijo={categoria?.prefijo} familia={categoria?.familia} categoria={categoria?.nombre} />;
  if (!foto)
    return (
      <span aria-hidden className="rp-tela" data-hueca={hueca ? "" : undefined} data-sin-decir={hueca ? "" : undefined}>
        {sinFoto}
      </span>
    );
  return (
    <span aria-hidden data-color-dato className="rp-tela">
      {foto.startsWith("blob:") ? (
        // La que se acaba de tomar: todavía vive en el aparato y next/image no la sirve.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={foto} alt="" />
      ) : (
        <ImagenDePrenda src={foto} alt="" width={ancho} height={Math.round((ancho * 5) / 4)} fallback={sinFoto} />
      )}
    </span>
  );
}
