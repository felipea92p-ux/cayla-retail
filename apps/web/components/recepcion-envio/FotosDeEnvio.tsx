import type { CSSProperties } from "react";
import { Check, PackageOpen } from "lucide-react";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { SinFoto } from "@/components/ui/PrendaCelda";
import type { PrendaDeEnvio } from "@/lib/portada-de-recibir-reglas";

// Las fotos de lo que trae un envío (ADR-0781): un envío se reconoce por sus prendas, no por su número. Grandes en las placas de la portada y chicas
// en cada fila. Una prenda sin foto —o contada sin decir cuál es— dibuja su categoría (ADR-0333), nunca el isotipo.
// Estilos: app/estilos/vidrio/recibir-portada.css.

const nombreDe = (p: PrendaDeEnvio) => p.nombre ?? (p.categoria ? `${p.categoria}, sin decir cuál` : "Prenda sin decir cuál");

/** Una prenda sobre su tela, a la proporción del catálogo (4:5). `falta`: el filo ámbar de lo que todavía no está en el stock. */
function Tela({ prenda, ancho, falta = false }: { prenda: PrendaDeEnvio; ancho: number; falta?: boolean }) {
  const sinFoto = <SinFoto tamano="h-full w-full" colorHex={prenda.colorHex} prefijo={prenda.prefijo} familia={prenda.familia} categoria={prenda.categoria} />;
  return (
    <span data-color-dato className="rp-tela" data-falta={falta || undefined} data-sin-decir={(!prenda.id && !prenda.foto) || undefined} title={nombreDe(prenda)}>
      {prenda.foto ? <ImagenDePrenda src={prenda.foto} alt="" width={ancho} height={Math.round((ancho * 5) / 4)} fallback={sinFoto} /> : sinFoto}
    </span>
  );
}

/** El perchero de una placa: las que caben y cuántas más hay. Es adorno para el lector de pantalla: el titular ya lo dice. */
export function PercheroDeFotos({ prendas, ancho, hechas = false, mas }: { prendas: readonly PrendaDeEnvio[]; ancho: number; /** Ya están en el stock: cada una con su visto. */ hechas?: boolean; mas: number }) {
  if (prendas.length === 0) return null;
  return (
    <ul aria-hidden className="rp-perchero" style={{ "--rp-foto": `${ancho}px` } as CSSProperties}>
      {prendas.map((p, i) => (
        <li key={`${p.id ?? "sin"}-${i}`}>
          <Tela prenda={p} ancho={ancho} falta={!hechas && p.falta > 0} />
          {hechas && (
            <span className="rp-visto">
              <Check className="h-3 w-3" strokeWidth={3} /> {/* unificar-fijo: la marca sobre un punto lleno lleva 3, como la casilla */}
            </span>
          )}
        </li>
      ))}
      {mas > 0 && <li className="rp-mas">y {mas.toLocaleString("es-PE")} más</li>}
    </ul>
  );
}

/** Una sola, chica: la de un renglón de «Cerrar los 13». */
export function UnaFoto({ prenda }: { prenda: PrendaDeEnvio | undefined }) {
  return prenda ? (
    <span aria-hidden className="rp-trio">
      <Tela prenda={prenda} ancho={44} />
    </span>
  ) : (
    <FotosDeLaFila prendas={[]} />
  );
}

/** Hasta tres fotos chicas al inicio de la fila; sin ninguna, el paquete (nadie contó, o la base no las mandó). */
export function FotosDeLaFila({ prendas }: { prendas: readonly PrendaDeEnvio[] }) {
  return (
    <span aria-hidden className="rp-trio">
      {prendas.length === 0 ? (
        <span className="rp-tela" data-hueca>
          <PackageOpen className="h-4 w-4" strokeWidth={1.5} /> {/* unificar-fijo: hace de foto, con el trazo del ícono de una prenda sin foto */}
        </span>
      ) : (
        prendas.slice(0, 3).map((p, i) => <Tela key={`${p.id ?? "sin"}-${i}`} prenda={p} ancho={44} />)
      )}
    </span>
  );
}
