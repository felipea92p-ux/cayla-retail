import { MuestraPatron } from "@/components/MuestraPatron";
import { MuestraTejido } from "@/components/MuestraTejido";
import { familiaDePatron } from "@/lib/patron-visual";
import { familiaDeTejido } from "@/lib/tejido-visual";

/**
 * La tela, en chico: la foto o el dibujo de un tejido o un patrón junto a su nombre, en su campo y en su lista (ADR-0781). Es la misma muestra de Atributos y de Nuevo
 * producto (ADR-0256). Una que nadie sabe dibujar deja su hueco, para que los nombres sigan en columna. Muda: el nombre va al lado.
 */
export function MuestraDeTela({ eje, nombre, imagenUrl }: { eje: "tejidos" | "patrones"; nombre: string; imagenUrl?: string }) {
  const Muestra = eje === "tejidos" ? MuestraTejido : MuestraPatron;
  const seDibuja = !!imagenUrl || (eje === "tejidos" ? familiaDeTejido(nombre) : familiaDePatron(nombre)) !== null;
  return (
    <span aria-hidden data-color-dato data-sin={seDibuja ? undefined : ""} className="rq-muestra">
      {seDibuja && <Muestra nombre={nombre} imagenUrl={imagenUrl} className="h-full w-full" />}
    </span>
  );
}
