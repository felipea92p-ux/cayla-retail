import { EsperaPantalla } from "@/components/ui/Espera";

// Ventas sin registrar es hija de Inventario: al llegar desde Existencias (el botón «Por regularizar», ADR-0709 act. 2026-11-30) el
// layout de Inventario se queda y el `loading.tsx` de `(app)` no vuelve a montarse, así que sin este archivo la pantalla no mostraba
// NADA hasta que el servidor terminaba (Felipe 2026-11-30: «pareciera que no tuvo efecto el botón»). Con él, el toque responde al
// instante (Next precarga este estado con el enlace) y la espera es la de siempre (ADR-0149, ADR-0623).
export default function Loading() {
  return (
    <>
      <EsperaPantalla />
      <div className="min-h-[40vh]" aria-busy="true" />
    </>
  );
}
