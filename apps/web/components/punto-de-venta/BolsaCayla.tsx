import { LogoCayla } from "@/components/ui/LogoCayla";

/** La bolsa de la tienda, para el mostrador vacío del celular (ADR-0773). Dibujada, no una foto: pesa nada y se ve nítida en cualquier
 *  teléfono. El logo va ENCIMA y no dentro del dibujo (`foreignObject` se pinta fuera de lugar en Safari). Sus colores son los del papel
 *  de la bolsa, un objeto: no se oscurecen. Es decorativa: el texto de abajo dice todo. */
export function BolsaCayla() {
  return (
    <div aria-hidden className="mv-bolsa">
      <svg viewBox="0 0 220 230">
        <defs>
          <linearGradient id="mv-bolsa-frente" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="mv-bolsa-luz" />
            <stop offset="1" className="mv-bolsa-media" />
          </linearGradient>
          <linearGradient id="mv-bolsa-lado" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" className="mv-bolsa-honda" />
            <stop offset="1" className="mv-bolsa-media" />
          </linearGradient>
          <radialGradient id="mv-bolsa-sombra">
            <stop offset="0" className="mv-bolsa-suelo" />
            <stop offset="1" className="mv-bolsa-suelo" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="112" cy="212" rx="104" ry="13" fill="url(#mv-bolsa-sombra)" />
        <path d="M84 78C84 34 100 18 116 18s30 16 32 60" className="mv-bolsa-asa" data-atras />
        <path d="M34 72l12-7h138l-14 7z" className="mv-bolsa-boca" />
        <path d="M170 72l14-7 12 134-22 12z" fill="url(#mv-bolsa-lado)" />
        <path d="M34 72h136l4 139H22z" fill="url(#mv-bolsa-frente)" />
        <path d="M66 88C66 40 82 22 100 22s34 18 36 66" className="mv-bolsa-asa" />
        <circle cx="66" cy="89" r="4" className="mv-bolsa-ojal" />
        <circle cx="136" cy="89" r="4" className="mv-bolsa-ojal" />
      </svg>
      <LogoCayla className="mv-bolsa-logo" />
    </div>
  );
}
