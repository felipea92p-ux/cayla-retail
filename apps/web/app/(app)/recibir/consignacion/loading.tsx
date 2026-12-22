// Esqueleto de carga de «Prendas de BHKM»: la silueta de la pantalla (etiquetar a la izquierda, la tanda a la derecha y la lista de
// abajo) mientras Postgres responde. Sin texto: la forma ya dice qué viene.
import { EsperaPantalla } from "@/components/ui/Espera";

export default function LoadingConsignacion() {
  return (
    <>
      <EsperaPantalla />
      <div className="animate-pulse space-y-8" aria-busy="true" aria-label="Cargando prendas en consignación">
        <div className="space-y-2">
          <div className="h-3 w-24 rounded-sm bg-sand" />
          <div className="h-7 w-64 rounded-sm bg-sand" />
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="card-cayla space-y-4 p-5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-10 rounded-sm bg-sand/60" />
            ))}
          </div>
          <div className="card-cayla h-56" />
        </div>
        <div className="card-cayla h-40" />
      </div>
    </>
  );
}
