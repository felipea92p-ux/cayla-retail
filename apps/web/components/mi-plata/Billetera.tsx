import { HandCoins } from "lucide-react";
import { soles } from "@/lib/compras-reglas";
import { soloNumero } from "./montos";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { cuentaDeLaBilletera, detalleTienes, textoPorConfirmar, usoDeLaPlata, type MiPlata } from "@/lib/mi-plata-reglas";

// La billetera de Mis compras (maqueta docs/maquetas/mis-compras-rediseno-2026-10/, Felipe 2026-10-24): una cifra grande —lo que tienes para
// comprar— y debajo la cuenta de la ronda en tres columnas: te dieron, compraste, gastaste. Sin ronda abierta no hay nada que contar y
// queda solo la cifra. Si la cifra es negativa, una nota dice qué hacer; si Compras todavía revisa plata anotada, otra dice que ya se puede
// usar. Tinta sobre crema: en modo oscuro se invierte sola, como todo token. Sin JavaScript propio: la dibuja el servidor. Su cara de vidrio,
// «A · Ahumada» (Felipe 2026-11-02, docs/maquetas/mis-compras-vidrio-2026-11/), vive en estilos/vidrio/pantalla.css (`.mc-billetera`).
// `sinRonda`: con la ronda abierta en «Mis compras» compacta (maqueta mis-compras-compacto-2026-11, Felipe 2026-11-30) el número de la ronda va
// una sola vez, junto al título de la pantalla; aquí ya no se repite.
export function Billetera({ plata, sinRonda = false }: { plata: Pick<MiPlata, "tiene" | "porConfirmar" | "ronda">; sinRonda?: boolean }) {
  const cuenta = cuentaDeLaBilletera(plata);
  const revisando = textoPorConfirmar(plata.porConfirmar);
  const negativa = detalleTienes(plata.tiene);
  const antes = cuenta && Math.abs(cuenta.antes) >= 0.005 ? cuenta.antes : null;
  const uso = usoDeLaPlata(cuenta);
  return (
    <section aria-label="Tu plata para compras" data-guia="mi-plata.tienes" className="mc-billetera flex flex-col gap-2.5 px-5 pb-4 pt-[18px] text-crema">
      <span className="flex items-baseline justify-between gap-3">
        <span className="label-cayla text-xs text-crema/75">Tienes para comprar</span>
        {!sinRonda && (
          <span className="whitespace-nowrap text-sm tabular-nums text-crema/75" data-guia="mi-plata.ronda" title="Lo comprado y gastado es de esta ronda">
            {plata.ronda.abierta ? `Ronda ${plata.ronda.abierta.texto}` : "Sin ronda"}
          </span>
        )}
      </span>
      {/* El «−» va delante del «S/», como en cada renglón de abajo («− S/ 20.00»). */}
      <p className="whitespace-nowrap font-serif text-[46px] leading-none tabular-nums">
        {plata.tiene < 0 ? <span className="mr-2">−</span> : null}
        <span className="mr-1 align-[0.35em] text-2xl text-crema/70">S/</span>
        {soloNumero(Math.abs(plata.tiene))}
      </p>
      {uso && (
        // Cuánto de lo que te dieron ya usaste (maqueta mis-compras-pc-mesa, Felipe 2026-10-28): la barra y, debajo, lo dicho en palabras.
        <div className="flex flex-col gap-1.5">
          <BarraAvance pct={uso.pct} sobreTinta etiqueta="Lo usado de tu plata para comprar" texto={`${soles(uso.usado)} de ${soles(uso.base)}`} />
          <p className="text-sm text-crema/75">{uso.texto}</p>
        </div>
      )}
      {negativa && <p className="mc-billetera-nota rounded-md px-2.5 py-2 text-sm">{negativa}</p>}
      {cuenta && (
        <dl className="grid grid-cols-3 gap-1.5 border-t border-crema/20 pt-2.5 text-sm">
          {[
            // Las tres cifras van iguales, sin signo: «Compraste» y «Gastaste» ya dicen que bajan. Con el «−» solo en dos de tres, «Compraste
            // − S/ 448» se leía como un saldo negativo (auditoría 2026-11-12).
            { clave: "dieron", nombre: "Te dieron", monto: cuenta.dieron },
            { clave: "compraste", nombre: "Compraste", monto: cuenta.compraste },
            { clave: "gastaste", nombre: "Otros gastos", monto: cuenta.gastaste },
          ].map((c) => (
            // Los montos quedan alineados abajo aunque un nombre ocupe dos líneas a 375 px.
            <div key={c.clave} className="flex min-w-0 flex-col justify-between gap-px">
              <dt className="text-crema/75">{c.nombre}</dt>
              <dd className="whitespace-nowrap text-sm font-semibold tabular-nums">{soles(c.monto)}</dd>
            </div>
          ))}
        </dl>
      )}
      {antes !== null && (
        <p className="text-sm text-crema/75">
          {antes > 0 ? `Incluye ${soles(antes)} que ya tenías al abrir tu ronda.` : `Al abrir tu ronda te debían ${soles(-antes)}.`}
        </p>
      )}
      {revisando && (
        <p className="flex items-center gap-2 mc-billetera-nota rounded-md px-2.5 py-2 text-sm" data-guia="mi-plata.revisando">
          <HandCoins className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {revisando}
        </p>
      )}
    </section>
  );
}
