"use client";

import type { ReactNode } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { Modal } from "@/components/ui/Modal";

/** El piso nunca cuadrado (ADR-0391): lo que dice y por qué importa, en UN lugar. Lo dibujan la franja sobre las tarjetas (desde
 *  640 px) y la hoja «Avisos» del celular; cada una le pone su botón. */
export function AvisoPisoSinCuadrar({ accion, guia, className }: { accion?: ReactNode; guia?: string; className?: string }) {
  return (
    <Aviso tono="atencion" guia={guia} className={className} titulo="El piso de esta tienda nunca se ha cuadrado" accion={accion}>
      Lo que dice «en almacén» puede estar colgado hasta el primer cuadre.
    </Aviso>
  );
}

/* ====================================================================
   La hoja «Avisos» de Existencias en el celular (Felipe 2026-11-17: «que se abra como se abren los filtros»)

   Bajo 640 px la franja «El piso de esta tienda nunca se ha cuadrado» ocupaba ~120 px sobre la primera prenda, partida en cuatro líneas
   y sin lugar para su explicación. Aquí el aviso cabe entero, con su porqué. La abre «Avisos» del menú de la cabecera
   (`OpcionesExistencias`, 2026-12-23; antes, su propio ícono), que solo está cuando hay aviso y lleva su número en ámbar a la esquina
   del «⋯». Desde 640 px no cambia nada: la franja sigue sobre las tarjetas.
   ==================================================================== */
export function HojaAvisos({
  puedeCuadrar,
  onClose,
}: {
  /** El barrido barre SIEMPRE la sede activa: sin esto (un líder mirando otra sede), el aviso informa y no lleva botón. */
  puedeCuadrar: boolean;
  onClose: () => void;
}) {
  return (
    // Sin bajada: la sede ya está en la barra del ERP. `mt-5`: sin ella, la × (44 px) quedaba 16 px sobre la esquina del aviso.
    <Modal titulo="Avisos" onClose={onClose} conCerrar>
      <div className="mt-5 grid gap-4">
        <AvisoPisoSinCuadrar />
        {puedeCuadrar && (
          // El barrido es la entrada de la tienda para cuadrar (2026-11-26, como la franja de la computadora).
          <BotonVer href="/inventario/barrido" alNavegar={onClose} className="w-full justify-center">
            Hacer el barrido
          </BotonVer>
        )}
      </div>
    </Modal>
  );
}
