"use client";

import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { CampoMonto, CampoTexto } from "@/components/ui/campos";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import type { GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { CONCEPTOS_GASTO, type ConceptoGasto } from "@/lib/mi-plata-reglas";
import { vos, vozDe } from "@/lib/mis-compras-portada-reglas";
import { PAPELES_GASTO, papelesParaGasto, type PapelGasto } from "@/lib/revisar-compras-reglas";
import { ICONO_GASTO } from "./iconos";
import { usePorOtra } from "./PorOtra";
import { TarjetaFoto } from "./TarjetaFoto";

// Los campos de un gasto que no es ropa (ADR-0480; su cara, ADR-0782): en qué fue (con «Otro», qué fue), cuánto, qué papel le dieron y su foto. Son los de
// «Otro gasto» y los de corregirlo (ADR-0572): una sola pieza, para que anotar y corregir se vean y se sientan igual (ADR-0358).

export function CamposDelGasto({
  guia,
  concepto,
  nota,
  monto,
  archivo,
  guardando,
  yaTieneFoto = false,
  papel,
  ruc = "",
  alPapel,
  alRuc,
  alConcepto,
  alNota,
  alMonto,
  alArchivo,
}: {
  guia: GuiaCampos;
  concepto: ConceptoGasto | null;
  nota: string;
  monto: string;
  archivo: File | null;
  guardando: boolean;
  /** Al corregir: el gasto ya tiene su foto; elegir otra la cambia. */
  yaTieneFoto?: boolean;
  /** Al anotar (ADR-0574): el papel que le dieron y su RUC. Al corregir no se piden (el papel que dijo no cambia): sin `alPapel`, no se dibujan. */
  papel?: PapelGasto | null;
  ruc?: string;
  alPapel?: (p: PapelGasto) => void;
  alRuc?: (t: string) => void;
  alConcepto: (c: ConceptoGasto) => void;
  alNota: (t: string) => void;
  alMonto: (t: string) => void;
  alArchivo: (f: File | null) => void;
}) {
  const voz = vozDe(usePorOtra());
  const enQue = vos(voz, "¿En qué gastaste?", "¿En qué gastó?");
  const quePapel = vos(voz, "¿Qué papel te dieron?", "¿Qué papel le dieron?");
  return (
    <div className="mch-campos">
      <CampoGuiado id="concepto" guia={guia} titulo={enQue}>
        <div role="group" aria-label={enQue} className="mch-ops" data-menor="" data-guia="mi-plata.concepto">
          {(Object.keys(CONCEPTOS_GASTO) as ConceptoGasto[]).map((k) => {
            const Icono = ICONO_GASTO[k];
            return (
              <button key={k} type="button" className="mch-opc" aria-pressed={concepto === k} disabled={guardando} onClick={() => alConcepto(k)}>
                <Icono aria-hidden />
                <span>
                  <b>{CONCEPTOS_GASTO[k].nombre}</b>
                  <small>{CONCEPTOS_GASTO[k].ejemplo}</small>
                </span>
              </button>
            );
          })}
        </div>
      </CampoGuiado>
      {concepto === "otro" && (
        <CampoGuiado id="nota" guia={guia} titulo="¿Qué fue?">
          <CampoTexto
            etiqueta="¿Qué fue?"
            caja
            autoComplete="off"
            maxLength={120}
            placeholder="Ej. Estacionamiento" // sugerir-fijo: solo se ve con «Otro», que por definición no es ninguno de los demás
            value={nota}
            disabled={guardando}
            onChange={(e) => alNota(e.target.value)}
          />
        </CampoGuiado>
      )}
      <CampoGuiado id="monto" guia={guia} titulo="¿Cuánto fue?" className="mch-monto">
        <CampoMonto
          etiqueta="¿Cuánto fue?"
          etiquetaOculta
          sinPie
          data-guia="mi-plata.monto-gasto"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={monto}
          disabled={guardando}
          onChange={(e) => alMonto(e.target.value)}
        />
      </CampoGuiado>
      {alPapel && concepto !== null && (
        <CampoGuiado id="papel" guia={guia} titulo={quePapel}>
          <div data-guia="mi-plata.papel-gasto">
            <SegmentoDeslizante
              forma="modo"
              className="mcm-seg mcm-seg-papel"
              etiqueta={quePapel}
              valor={papel ?? ""}
              onCambio={(v) => alPapel(v as PapelGasto)}
              opciones={papelesParaGasto(concepto).map((k) => ({ clave: k, etiqueta: PAPELES_GASTO[k].nombre, deshabilitada: guardando }))}
            />
          </div>
        </CampoGuiado>
      )}
      {alPapel && papel === "factura" && alRuc && (
        <CampoGuiado id="ruc" guia={guia} titulo={vos(voz, "RUC de quien te la dio", "RUC de quien se la dio")}>
          <CampoTexto
            etiqueta="RUC"
            caja
            autoComplete="off"
            inputMode="numeric"
            maxLength={11}
            placeholder="11 números" // sugerir-fijo: el formato de un RUC no depende de nada elegido antes
            value={ruc}
            disabled={guardando}
            onChange={(e) => alRuc(e.target.value)}
          />
        </CampoGuiado>
      )}
      <CampoGuiado id="foto" guia={guia}>
        <TarjetaFoto
          forma="boton"
          titulo={yaTieneFoto ? "Cambiar la foto del papel" : "Foto del papel"}
          ayuda={yaTieneFoto ? "Ya tiene una foto: si eliges otra, la reemplaza" : "La boleta, la factura o el ticket"}
          archivo={archivo}
          deshabilitada={guardando}
          onArchivo={alArchivo}
        />
      </CampoGuiado>
    </div>
  );
}
