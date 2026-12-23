import { TEXTOS_DE_FIESTA, type TextoConFiesta } from "@/lib/fiestas";

/** Un lugar para un adorno de fin de año: vacío y sin tamaño fuera de temporada. Qué se ve lo decide `app/estilos/fiestas.css`. */
export function Adorno({ en }: { en: "cabecera" | "pie" | "escena" }) {
  return (
    <span className={`fi-${en}`} aria-hidden="true">
      {Array.from({ length: en === "escena" ? 13 : 3 }, (_, i) => (
        <i key={i} />
      ))}
    </span>
  );
}

/** El texto de siempre y el de cada temporada: la hoja de estilos deja a la vista (y para el lector de pantalla) solo el que toca. */
export function TextoDeFiesta({ texto }: { texto: string }) {
  if (!(texto in TEXTOS_DE_FIESTA)) return texto;
  const { navidad, anio } = TEXTOS_DE_FIESTA[texto as TextoConFiesta];
  return (
    <>
      <span className="fi-hoy">{texto}</span>
      <span className="fi-navidad">{navidad}</span>
      <span className="fi-anio">{anio}</span>
    </>
  );
}
