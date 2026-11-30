import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";

// Una respuesta a «¿Qué hiciste?» (maqueta docs/maquetas/mis-compras-rediseno-2026-10/, Felipe 2026-10-24): «Compré ropa» es la grande, a
// todo el ancho y en tinta (pasa a rojo profundo al pasar el mouse, como todo botón negro); «Me dieron plata» y «Gasté en otra cosa» van
// debajo, de a dos, con su ícono, su nombre en serif y un ejemplo. Lleva a otra pantalla (`href`) o abre
// una hoja (`onClick`). Sin estado propio: la usan el servidor (el enlace) y las hojas (el botón). `ancha`: sola en su fila (sin ronda
// abierta, «Me dieron plata» es la única), a todo el ancho y en una línea; a media columna dejaba un hueco al lado.
// Su cara de vidrio, «A · Gota grande» (Felipe 2026-11-02, docs/maquetas/mis-compras-vidrio-2026-11/): la grande es la gota ahumada del
// botón primario y las otras, gotas claras; vive en estilos/vidrio/pantalla.css (`.mc-accion`).
// `compacta` (maqueta docs/maquetas/mis-compras-compacto-2026-11/, Felipe 2026-11-30): las tres en una columna a la altura de la billetera, cada
// una una fila con su ícono, su nombre, su ejemplo y la flecha; en el celular (bajo `lg`), tres botones en fila, solo ícono y nombre. La cara de
// vidrio es la misma.
export function AccionDelDia({
  titulo,
  detalle,
  icono,
  grande = false,
  ancha = false,
  compacta = false,
  href,
  onClick,
  guia,
}: {
  titulo: string;
  detalle: string;
  icono: ReactNode;
  grande?: boolean;
  ancha?: boolean;
  compacta?: boolean;
  href?: string;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  guia?: string;
}) {
  if (compacta) {
    const clase = `mc-accion mov-boton flex min-h-[5.5rem] w-full min-w-0 flex-col items-center justify-center gap-2 border p-3 text-center lg:min-h-16 lg:flex-1 lg:flex-row lg:justify-start lg:gap-3 lg:px-3.5 lg:py-2.5 lg:text-left ${grande ? "text-crema" : "text-tinta"}`;
    const dentro = (
      <>
        <span className="mc-accion-icono grid h-10 w-10 shrink-0 place-items-center rounded-full text-tinta">{icono}</span>
        <span className="min-w-0 lg:flex-1">
          <span className="block text-sm font-semibold leading-tight">{titulo}</span>
          <span className={`mc-accion-detalle mt-0.5 hidden text-detalle lg:block ${grande ? "text-crema/75" : "text-taupe"}`}>{detalle}</span>
        </span>
        <ChevronRight className={`hidden h-4 w-4 shrink-0 lg:block ${grande ? "text-crema/75" : "text-taupe"}`} aria-hidden />
      </>
    );
    return href ? (
      <Link href={href} data-guia={guia} data-grande={grande || undefined} data-compacta className={clase}>
        {dentro}
      </Link>
    ) : (
      <button type="button" data-guia={guia} data-grande={grande || undefined} data-compacta onClick={onClick} className={clase}>
        {dentro}
      </button>
    );
  }
  const cara = grande
    ? "col-span-2 flex-row items-center gap-4 text-crema"
    : ancha
      ? "col-span-2 flex-row items-center gap-3"
      : "flex-col items-start gap-2.5";
  const contenido = (
    <>
      <span
        className={`mc-accion-icono grid shrink-0 place-items-center rounded-full text-tinta ${grande ? "h-[46px] w-[46px]" : "h-[38px] w-[38px]"}`}
      >
        {icono}
      </span>
      <span className="min-w-0">
        <span className={`block font-serif leading-tight ${grande ? "text-2xl" : "text-xl text-tinta"}`}>{titulo}</span>
        <span className={`mc-accion-detalle mt-0.5 block text-sm ${grande ? "text-crema/75" : "text-taupe"}`}>{detalle}</span>
      </span>
    </>
  );
  const clase = `mc-accion mov-boton flex w-full border p-3.5 text-left ${cara}`;
  return href ? (
    <Link href={href} data-guia={guia} data-grande={grande || undefined} className={clase}>
      {contenido}
    </Link>
  ) : (
    <button type="button" data-guia={guia} data-grande={grande || undefined} onClick={onClick} className={clase}>
      {contenido}
    </button>
  );
}
