"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { avisar } from "@/components/ui/Avisos";
import { Boton, CampoSelect, CampoTexto } from "@/components/ui/campos";
import { Modal } from "@/components/ui/Modal";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { camposDeProveedor } from "@/lib/proveedor-produccion-guia";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { normalizarCci, normalizarCelular } from "@/lib/proveedores-reglas";
import {
  BANCOS_COMUNES,
  BILLETERAS,
  ETIQUETA_BILLETERA,
  cuentasDeFila,
  escribirCci,
  escribirCelular,
  primerErrorCuentas,
  validarCuentas,
  type Billetera,
} from "@/lib/proveedores-cuentas-form";
import { ETIQUETA_FORMA_PAGO, RUBROS_PRODUCCION, avisoDelRuc, type ProveedorProduccion, type RubroProduccion } from "@/lib/proveedores-produccion-reglas";

// Alta y edición de un proveedor de Producción (ADR-0133, F4a). Un solo formulario para las dos cosas: `guardar_proveedor_produccion`
// crea si no recibe id y reemplaza si lo recibe. Es solo del líder (lleva datos bancarios de un tercero). Con `<Modal>` del
// sistema (ADR-0136). Las reglas de CCI, celular y billetera son las mismas de Compras (`lib/proveedores-cuentas-form`),
// pero el formulario NO es el de Compras: este directorio es aparte (D-H) y no comparte sus RPC ni sus tablas.
//
// Archivar no borra: los lotes y, más adelante, los comprobantes cuelgan del proveedor.

/** Lo que una pantalla que registró un proveedor desde adentro necesita de inmediato: el id para elegirlo y su nombre y rubro para listarlo. */
export type ProveedorProduccionNuevo = { id: string; nombre: string; rubro: RubroProduccion };

// Alta DESDE OTRA PANTALLA (la hoja «Nueva orden» y «Cambiar quién» de una fase): con `alGuardar` el formulario no refresca la página (un
// refresco remontaría la hoja y se perdería lo que ya se llenó); avisa a quien lo abrió y esa pantalla suma el proveedor a su lista y lo elige.
// `rubros` limita los botones de «¿Qué le vende al Taller?» (para elegir a quién le sale una fase, tela y avíos no sirven) y `rubroInicial` deja uno puesto.
export function ProveedorProduccionModal({
  proveedor,
  onClose,
  nombreInicial,
  rubroInicial,
  rubros,
  alGuardar,
}: {
  proveedor: ProveedorProduccion | null;
  onClose: () => void;
  nombreInicial?: string;
  rubroInicial?: RubroProduccion;
  rubros?: readonly RubroProduccion[];
  alGuardar?: (proveedor: ProveedorProduccionNuevo) => void;
}) {
  const router = useRouter();
  const esAlta = proveedor === null;
  const cuentasIniciales = cuentasDeFila({
    cci: proveedor?.cci ?? null,
    celular_billetera: proveedor?.celularBilletera ?? null,
    billeteras: proveedor?.billeteras ?? null,
    titular_cuenta: proveedor?.titularCuenta ?? null,
  });

  const [nombre, setNombre] = useState(proveedor?.nombre ?? nombreInicial ?? "");
  const [rubro, setRubro] = useState<RubroProduccion | "">(proveedor?.rubro ?? rubroInicial ?? "");
  const rubrosOfrecidos = rubros ? RUBROS_PRODUCCION.filter((r) => rubros.includes(r.valor)) : RUBROS_PRODUCCION;
  const [ruc, setRuc] = useState(proveedor?.ruc ?? "");
  const [contacto, setContacto] = useState(proveedor?.contacto ?? "");
  const [telefono, setTelefono] = useState(proveedor?.telefono ?? "");
  const [plazo, setPlazo] = useState(proveedor?.plazoCreditoDias ? String(proveedor.plazoCreditoDias) : "");
  const [forma, setForma] = useState(proveedor?.formaPagoPreferida ?? "");
  const [banco, setBanco] = useState(proveedor?.banco ?? "");
  const [cuenta, setCuenta] = useState(proveedor?.cuentaBancaria ?? "");
  const [cci, setCci] = useState(cuentasIniciales.cci);
  const [celular, setCelular] = useState(cuentasIniciales.celularBilletera);
  const [billeteras, setBilleteras] = useState<string[]>(cuentasIniciales.billeteras);
  const [titular, setTitular] = useState(cuentasIniciales.titularCuenta);
  const [cargando, setCargando] = useState(false);
  const [archivando, setArchivando] = useState(false);
  // Responsable (ADR-0161 act. d): crear, editar, archivar y reactivar quedan en `creado_por`/`modificado_por` con quien
  // se elige en el combo. Uno solo para los dos botones del pie.
  const responsable = useResponsable();
  // La guía de foco (ADR-0284): cada campo dice si es obligatorio u opcional. Lo obligatorio es lo que `guardar` ya exige; nada más (`lib/proveedor-produccion-guia.ts`).
  const guia = useGuiaCampos(
    camposDeProveedor({
      nombre,
      rubro,
      ruc,
      contacto,
      telefono,
      plazo,
      forma,
      tieneCuentas: [banco, cuenta, cci, celular, titular].some((v) => v.trim() !== "") || billeteras.length > 0,
      responsableListo: responsable.listo,
    }),
    { conGrado: true },
  );

  const errores = validarCuentas({ cci, celularBilletera: celular, billeteras, titularCuenta: titular });
  const rucDigitos = ruc.replace(/\D/g, "");
  const errorRuc = ruc.trim() !== "" && rucDigitos.length !== 11 ? "El RUC tiene 11 dígitos." : null;
  // P06 del análisis del Taller: un RUC de 11 dígitos que no existe se avisa, no se frena (el RUC es opcional).
  const avisoRuc = errorRuc ? null : avisoDelRuc(ruc);
  const plazoNum = plazo.trim() === "" ? null : Number(plazo);
  const errorPlazo = plazoNum !== null && (!Number.isInteger(plazoNum) || plazoNum <= 0) ? "Días enteros, mayores a cero." : null;

  function alternarBilletera(b: Billetera) {
    setBilleteras((prev) => (prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b]));
  }

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!nombre.trim()) return avisar.error("El proveedor necesita un nombre.");
    if (!rubro) return avisar.error("Elige a qué le vende al Taller: tela, avíos, maquila u otro.");
    const primero = primerErrorCuentas(errores);
    if (errorRuc || errorPlazo || primero) return avisar.error(errorRuc ?? errorPlazo ?? primero?.mensaje ?? "Revisa los datos.");

    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    setCargando(true);
    const { data: idGuardado, error } = await firmar(createClient().rpc("guardar_proveedor_produccion", {
      // p_proveedor_id no tiene DEFAULT en Postgres (hay que pasarlo siempre), pero sí acepta
      // NULL como valor explícito ("id nulo = crear", ver la migración) — el tipo generado no
      // lo refleja porque el generador solo agrega `| null` a parámetros con DEFAULT.
      p_proveedor_id: (proveedor?.id ?? null) as string,
      p_nombre: nombre.trim(),
      p_rubro: rubro,
      p_ruc: rucDigitos || undefined,
      p_contacto: contacto.trim() || undefined,
      p_telefono: telefono.trim() || undefined,
      p_plazo_credito_dias: plazoNum ?? undefined,
      p_forma_pago_preferida: forma || undefined,
      p_banco: banco.trim() || undefined,
      p_cuenta_bancaria: cuenta.trim() || undefined,
      p_cci: normalizarCci(cci) || undefined,
      p_celular_billetera: normalizarCelular(celular) || undefined,
      p_billeteras: billeteras.length > 0 ? billeteras : undefined,
      p_titular_cuenta: titular.trim() || undefined,
    }), responsable.firma());
    setCargando(false);
    responsable.despues(error);
    if (error) {
      avisar.error(traducirError(error, esAlta ? "crear el proveedor" : "guardar el proveedor"));
      return;
    }
    avisar.exito(esAlta ? `${nombre.trim()} entró al directorio` : `${nombre.trim()} se actualizó`);
    if (alGuardar && idGuardado) {
      alGuardar({ id: idGuardado as string, nombre: nombre.trim(), rubro });
    } else {
      router.refresh();
    }
    onClose();
  }

  async function cambiarEstado() {
    if (!proveedor) return;
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    setArchivando(true);
    const { error } = await firmar(
      createClient().rpc("cambiar_estado_proveedor_produccion", { p_proveedor_id: proveedor.id, p_activo: !proveedor.activo }),
      responsable.firma(),
    );
    setArchivando(false);
    responsable.despues(error);
    if (error) {
      avisar.error(traducirError(error, proveedor.activo ? "archivar el proveedor" : "reactivar el proveedor"));
      return;
    }
    avisar.exito(proveedor.activo ? `${proveedor.nombre} quedó archivado` : `${proveedor.nombre} volvió a estar activo`, {
      detalle: proveedor.activo ? "No se borra: sus lotes y su historia se conservan." : undefined,
    });
    router.refresh();
    onClose();
  }

  return (
    <Modal titulo={esAlta ? "Nuevo proveedor" : proveedor.nombre} subtitulo={esAlta ? "Quien le vende tela, avíos o maquila al Taller" : "Proveedor de Producción"} onClose={onClose} tamano="mediana">
      <form onSubmit={guardar} className="space-y-5">
        <CampoGuiado id="nombre" guia={guia}>
        <div data-guia="prod-proveedor-modal.nombre">
        <CampoTexto etiqueta={guia.etiqueta("nombre", "Nombre o razón social")} placeholder="Textiles Gamarra SAC" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus={esAlta} />
        </div>
        </CampoGuiado>

        <CampoGuiado id="rubro" guia={guia} retiene="fila">
        <fieldset data-guia="prod-proveedor-modal.rubro">
          <legend className="label-cayla text-xs text-tinta/65">{guia.etiqueta("rubro", "¿Qué le vende al Taller?")}</legend>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {rubrosOfrecidos.map((r) => (
              <button
                key={r.valor}
                type="button"
                aria-pressed={rubro === r.valor}
                title={r.ayuda}
                onClick={() => setRubro(r.valor)}
                className="area-dedo rounded-full border border-tinta/15 px-3.5 py-1.5 text-sm text-tinta/80 outline-none transition-colors hover:border-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-rojo/60 aria-pressed:border-tinta aria-pressed:bg-tinta aria-pressed:text-crema"
              >
                {r.etiqueta}
              </button>
            ))}
          </div>
          <p className="mt-1 min-h-4 text-sm text-tinta/65">{RUBROS_PRODUCCION.find((r) => r.valor === rubro)?.ayuda ?? ""}</p>
        </fieldset>
        </CampoGuiado>

        <div data-guia="prod-proveedor-modal.ruc" className="grid gap-3 sm:grid-cols-2">
          <CampoGuiado id="ruc" guia={guia}>
          <CampoTexto etiqueta={guia.etiqueta("ruc", "RUC")} mono inputMode="numeric" placeholder="11 dígitos" value={ruc} onChange={(e) => setRuc(e.target.value)} tono={errorRuc ? "error" : avisoRuc ? "aviso" : "neutro"} pie={errorRuc ?? (avisoRuc ? `${avisoRuc}. Puedes guardarlo igual; revisa que esté bien escrito.` : undefined)} />
          </CampoGuiado>
          <CampoGuiado id="contacto" guia={guia}>
          <CampoTexto etiqueta={guia.etiqueta("contacto", "Contacto")} placeholder="Persona con quien se habla" value={contacto} onChange={(e) => setContacto(e.target.value)} />
          </CampoGuiado>
        </div>
        <div data-guia="prod-proveedor-modal.plazo" className="grid gap-3 sm:grid-cols-3">
          <CampoGuiado id="telefono" guia={guia}>
          <CampoTexto etiqueta={guia.etiqueta("telefono", "Teléfono")} inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          </CampoGuiado>
          <CampoGuiado id="plazo" guia={guia}>
          <CampoTexto
            etiqueta={guia.etiqueta("plazo", "Plazo de crédito (días)")}
            inputMode="numeric"
            placeholder="Contado"
            value={plazo}
            onChange={(e) => setPlazo(e.target.value)}
            tono={errorPlazo ? "error" : "neutro"}
            pie={errorPlazo ?? "Vacío = paga al contado"}
          />
          </CampoGuiado>
          <CampoGuiado id="forma" guia={guia}>
          <CampoSelect
            etiqueta={guia.etiqueta("forma", "Forma de pago")}
            valor={forma}
            onValor={(v) => setForma(v)}
            opciones={[{ valor: "", texto: "Sin preferencia" }, ...Object.entries(ETIQUETA_FORMA_PAGO).map(([k, v]) => ({ valor: k, texto: v }))]}
          />
          </CampoGuiado>
        </div>

        <CampoGuiado id="pagarle" guia={guia}>
        <div data-guia="prod-proveedor-modal.pagarle" className="space-y-3 rounded-2xl border border-sand bg-crema p-3.5">
          <p className="label-cayla text-xs text-tinta/65">{guia.etiqueta("pagarle", "Cómo pagarle")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <CampoTexto etiqueta="Banco" list="bancos-produccion" placeholder="BCP, Interbank…" value={banco} onChange={(e) => setBanco(e.target.value)} />
            <CampoTexto etiqueta="N.° de cuenta" mono inputMode="numeric" placeholder="Depósito o mismo banco" value={cuenta} onChange={(e) => setCuenta(e.target.value)} />
          </div>
          <datalist id="bancos-produccion">
            {BANCOS_COMUNES.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
          <CampoTexto
            etiqueta="CCI (transferencia de otro banco)"
            mono
            inputMode="numeric"
            placeholder="20 dígitos"
            value={cci}
            onChange={(e) => setCci(escribirCci(e.target.value))}
            tono={errores.cci ? "error" : "neutro"}
            pie={errores.cci}
          />
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <CampoTexto
              etiqueta="Celular Yape / Plin"
              mono
              inputMode="tel"
              placeholder="987 654 321"
              value={celular}
              onChange={(e) => setCelular(escribirCelular(e.target.value))}
              tono={errores.celular || errores.billeteras ? "error" : "neutro"}
              pie={errores.celular ?? errores.billeteras}
            />
            <div>
              <p className="label-cayla text-xs text-tinta/65">App</p>
              <div className="mt-1.5 flex gap-1.5">
                {BILLETERAS.map((b) => (
                  <button
                    key={b}
                    type="button"
                    aria-pressed={billeteras.includes(b)}
                    onClick={() => alternarBilletera(b)}
                    className="area-dedo h-9 rounded-md border border-tinta/15 px-3 text-sm text-tinta/80 outline-none transition-colors hover:border-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-rojo/60 aria-pressed:border-tinta aria-pressed:bg-tinta aria-pressed:text-crema"
                  >
                    {ETIQUETA_BILLETERA[b]}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <CampoTexto
            etiqueta="Titular de la cuenta"
            placeholder="Como lo muestra el banco al pagar"
            value={titular}
            onChange={(e) => setTitular(e.target.value)}
            tono={errores.titular ? "error" : "neutro"}
            pie={errores.titular}
          />
        </div>
        </CampoGuiado>

        <div data-guia="prod-proveedor-modal.guardar" className="space-y-5">
        <CampoGuiado id="quien" guia={guia}>
        <ComboResponsable control={responsable} deshabilitado={cargando || archivando} />
        </CampoGuiado>

        <div className="pie-hoja-fijo space-y-3 pt-2">
        <PieGuia guia={guia} listo="Todo listo para guardar." />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          {proveedor ? (
            <Boton textoCargando={proveedor.activo ? "Archivando…" : "Reactivando…"} peso="discreto" type="button" cargando={archivando} disabled={!responsable.listo} title={responsable.motivo ?? undefined} onClick={cambiarEstado}>
              {proveedor.activo ? "Archivar proveedor" : "Reactivar proveedor"}
            </Boton>
          ) : (
            <span />
          )}
          <Boton peso="primario" type="submit" cargando={cargando} confirma={guia} title={guia.frase ?? responsable.motivo ?? undefined} className={`sm:min-w-44 ${guia.claseConfirmar}`}>
            {esAlta ? "Agregar al directorio" : "Guardar cambios"}
          </Boton>
        </div>
        </div>
        </div>
      </form>
    </Modal>
  );
}
