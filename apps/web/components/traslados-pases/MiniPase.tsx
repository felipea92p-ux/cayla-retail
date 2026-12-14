"use client";

import Link from "next/link";
import { LineaViaje } from "@/components/traslados-pases/LineaViaje";
import { SelloPase, glifoDeTono } from "@/components/traslados-pases/SelloPase";
import { Chip } from "@/components/ui/Chip";
import { AYUDA_CAJA_DE_FALLA, type VistaPase } from "@/lib/traslados-pases-reglas";

/** Un pase en la billetera: se ve la franja de arriba (qué le toca y el número) y, si es el elegido o el último, la ruta entera. */
export function MiniPase({ pase, actual, href }: { pase: VistaPase; actual: boolean; href: string }) {
  return (
    <Link href={href} scroll={false} data-guia="traslados.mini" className="tp-mini" data-tp-tono={pase.tono} aria-current={actual ? "page" : undefined}>
      <span className="tp-mini-banda">
        <SelloPase glifo={glifoDeTono(pase.tono)} tono={pase.tono} tamano={28} />
        <span className="tp-mini-nombre">{pase.nombre}</span>
        {/* En la billetera las cajas se apilan y solo se ve esta franja: la marca «Falla» va aquí, igual que en el frente. */}
        {pase.falla && (
          <Chip tono="tinta" title={AYUDA_CAJA_DE_FALLA}>
            Falla
          </Chip>
        )}
        <span className="tp-mini-num">{pase.rotulo}</span>
      </span>
      <span className="tp-mini-ruta">
        <b className="tp-cod" data-guia="traslados.mini-origen" data-largo={pase.codigoOrigen.length > 3 ? "" : undefined}>
          {pase.codigoOrigen}
        </b>
        <LineaViaje progreso={pase.progreso} conCamion={pase.conCamion} tarde={pase.tarde} quieto />
        <b className="tp-cod" data-largo={pase.codigoDestino.length > 3 ? "" : undefined}>
          {pase.codigoDestino}
        </b>
        <span className="tp-mini-cifra">
          {pase.sello ? (
            <span className="tp-mini-sello">{pase.sello.texto}</span>
          ) : (
            <>
              <b>{pase.cifra.grande}</b>
              <small>{pase.cifra.chica}</small>
            </>
          )}
        </span>
      </span>
    </Link>
  );
}
