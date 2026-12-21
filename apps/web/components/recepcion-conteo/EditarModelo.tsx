"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Boton, Campo, CampoSelect, CampoTexto } from "@/components/ui/campos";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { useEnCelular } from "@/components/ui/useEnCelular";
import type { CatalogoParaRecibir, CategoriaDeLinea } from "@/lib/recepcion-envio-reglas";
import { TOPES_CONTEO } from "@/lib/recepcion-conteo-reglas";
import { paradaDelNombre, type CategoriaDelEnvio, type ModeloDelConteo } from "@/lib/recepcion-modelos-reglas";
import { sugerirDescripcion, sugerirNombre } from "@/lib/sugerencias-alta-producto";
import type { ControlResponsable } from "@/lib/useResponsable";
import { MarcaNuevaRecepcion, type MarcaRegistrada } from "./MarcaNuevaRecepcion";
import type { ProveedorDeLaLista } from "./ProveedorNuevoRecepcion";

// Ponerle su nombre a un modelo agregado al contar, o cambiárselo («Blusa 1» no deja cerrar el envío). No toca lo contado (Felipe 2026-11-03, ADR-0604).
// Desde el 2026-12-21 (Felipe: «más opciones para cambiar lo que se puso en la prenda, tanto como la marca y todo lo que se necesite editar») también su
// categoría y su marca: es lo que se eligió al agregarlo y se equivoca igual que el nombre. Cambiarlas pasa el modelo, con lo contado, a la línea de esa
// categoría y esa marca, en una transacción (`mover_modelo_al_contar`). Solo para lo agregado al contar y sin prenda: lo que anotó Compras se corrige en «Corregir categoría y marca».

/** «Sin marca» en el combo: vacío es «sin elegir», así que deshacer una marca elegida necesita su propio valor (como en `NuevoModelo`). */
const SIN_MARCA = "sin-marca";

export type CambioDelModelo = { nombre: string; nota: string | null; categoriaId: string; marcaId: string | null };

export function EditarModelo({
  modelo,
  categoria,
  marca,
  enLista,
  todas,
  catalogo,
  proveedorId,
  proveedores,
  puedeAgregarProveedor,
  responsable,
  onProveedorNuevo,
  onMarcaNueva,
  onGuardar,
  onCerrar,
}: {
  modelo: ModeloDelConteo;
  categoria: CategoriaDeLinea;
  /** La marca de su línea (`id` nulo: sin marca). */
  marca: { id: string | null; nombre: string };
  enLista: CategoriaDelEnvio;
  /** Todas las categorías del envío: el nombre no se repite en la categoría a la que pasa. */
  todas: readonly CategoriaDelEnvio[];
  /** Sin catálogo (no se pudo leer), solo se cambian el nombre y la descripción. */
  catalogo: CatalogoParaRecibir | null;
  /** El proveedor de su línea: sus marcas salen primero, y una marca nueva queda unida a él. */
  proveedorId: string | null;
  /** A quién se puede unir una marca nueva. */
  proveedores: readonly ProveedorDeLaLista[];
  puedeAgregarProveedor: boolean;
  responsable: ControlResponsable;
  onProveedorNuevo?: (p: ProveedorDeLaLista) => void;
  onMarcaNueva?: (r: MarcaRegistrada) => void;
  /** Guarda el cambio. Devuelve el error en palabras, o `null` si quedó. */
  onGuardar: (cambio: CambioDelModelo) => Promise<string | null> | string | null;
  onCerrar: () => void;
}) {
  // Un nombre por defecto no se ofrece para corregirlo: se reemplaza.
  const [nombre, setNombre] = useState(modelo.porDefecto ? "" : modelo.nombre);
  const [nota, setNota] = useState(modelo.nota ?? "");
  const [categoriaId, setCategoriaId] = useState(categoria.id);
  const [marcaId, setMarcaId] = useState(marca.id ?? "");
  const [creandoMarca, setCreandoMarca] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idComboMarca = useId();
  const enCelular = useEnCelular();

  const categorias = catalogo?.categorias ?? [];
  const elegida = categorias.find((c) => c.id === categoriaId) ?? categoria;
  // El nombre no se repite en la categoría a la que va: la suya, o la nueva si se cambió.
  const listaDestino = categoriaId === categoria.id ? enLista : (todas.find((c) => c.categoria?.id === categoriaId) ?? null);
  const texto = nombre.trim();
  const otro = texto && listaDestino ? paradaDelNombre(listaDestino, texto) : null;
  const repetido = !!otro && otro.modelo?.clave !== modelo.clave;
  const cambiaDeLinea = categoriaId !== categoria.id || (marcaId || null) !== (marca.id || null);

  const marcas = useMemo(() => {
    const suyas = new Set((catalogo?.vinculos ?? []).filter((v) => proveedorId && v.proveedorId === proveedorId).map((v) => v.marcaId));
    return [...(catalogo?.marcas ?? [])].sort((a, b) => Number(suyas.has(b.id)) - Number(suyas.has(a.id)) || a.nombre.localeCompare(b.nombre, "es"));
  }, [catalogo, proveedorId]);

  const guia = useGuiaCampos([
    { id: "editar-nombre", nombre: "El nombre", requerido: true, hecho: texto !== "" && !repetido, pendiente: repetido ? "Ya hay un modelo con ese nombre." : "Escribe cómo se llama." },
    { id: "editar-nota", nombre: "La descripción", requerido: false, hecho: nota.trim() !== "", pendiente: "" },
    ...(catalogo
      ? [
          { id: "editar-categoria", nombre: "Qué es", requerido: true, hecho: categoriaId !== "", pendiente: "Elige la categoría." },
          { id: "editar-marca", nombre: "La marca", requerido: false, hecho: marcaId !== "", pendiente: "" },
        ]
      : []),
  ]);

  // Dos toques en el mismo instante leen `guardando` antes de que cambie: el freno es una ref (/chaos 2026-12-21). La base igual no mueve dos veces.
  const enviando = useRef(false);
  async function guardar(cerrar: () => void) {
    if (!guia.puedeConfirmar || enviando.current) return;
    enviando.current = true;
    setGuardando(true);
    setError(null);
    const problema = await onGuardar({ nombre: texto, nota: nota.trim() || null, categoriaId, marcaId: marcaId || null });
    enviando.current = false;
    setGuardando(false);
    if (problema) setError(problema);
    else cerrar();
  }

  return (
    <Modal titulo={modelo.porDefecto ? `¿Cómo se llama ${modelo.nombre}?` : `Editar ${modelo.nombre}`} subtitulo="Lo contado no cambia." bloqueado={guardando} onClose={onCerrar} focoEnLaHoja={enCelular}>
      {(cerrar) => (
        <>
          <form
            noValidate
            onKeyDown={enterNoGuarda}
            onSubmit={(e) => {
              e.preventDefault();
              void guardar(cerrar);
            }}
            className="space-y-4"
          >
            <CampoGuiado id="editar-nombre" guia={guia}>
              <CampoTexto
                etiqueta={guia.etiqueta("editar-nombre", "El nombre")}
                value={nombre}
                maxLength={TOPES_CONTEO.descripcionNueva}
                onChange={(e) => setNombre(e.target.value)}
                placeholder={`Ej. ${sugerirNombre(elegida).texto}`}
                tono={repetido ? "error" : undefined}
                pie={repetido ? `Ya hay un modelo con ese nombre en ${elegida.nombre.toLowerCase()}.` : undefined}
                // En el teléfono no abre el teclado solo: taparía la categoría y la marca, que también se cambian aquí. La hoja tampoco
                // enfoca este campo al abrirse (`focoEnLaHoja`): Radix enfoca el primer control, y aquí es el nombre.
                autoFocus={!enCelular}
              />
            </CampoGuiado>
            {catalogo && (
              <div className="grid gap-4 sm:grid-cols-2">
                <CampoGuiado id="editar-categoria" guia={guia}>
                  <CampoSelect
                    etiqueta={guia.etiqueta("editar-categoria", "Qué es")}
                    valor={categoriaId}
                    onValor={(v) => {
                      setCategoriaId(v);
                      setError(null);
                    }}
                    deshabilitado={guardando}
                    opciones={categorias.map((c) => ({ valor: c.id, texto: c.nombre }))}
                    sinPie
                  />
                </CampoGuiado>
                <CampoGuiado id="editar-marca" guia={guia}>
                  <Campo etiqueta={guia.etiqueta("editar-marca", "La marca")} htmlFor={idComboMarca} sinPie>
                    <ComboBuscable
                      id={idComboMarca}
                      etiquetaAccesible="La marca: elige una o agrega una nueva"
                      valor={marcaId}
                      onValor={(v) => {
                        setMarcaId(v === SIN_MARCA ? "" : v);
                        setError(null);
                      }}
                      // Vacía = sin marca: «Sin marca» solo aparece para deshacer una ya elegida.
                      opciones={[...(marcaId ? [{ valor: SIN_MARCA, texto: "Sin marca" }] : []), ...marcas.map((m) => ({ valor: m.id, texto: m.nombre }))]}
                      marcador="Déjala vacía si no tiene"
                      crearArriba
                      crear={{ etiqueta: (q) => (q ? `+ Marca nueva «${q}»` : "+ Marca nueva"), onCrear: (q) => setCreandoMarca(q) }}
                    />
                  </Campo>
                </CampoGuiado>
              </div>
            )}
            <CampoGuiado id="editar-nota" guia={guia}>
              <CampoTexto
                etiqueta={guia.etiqueta("editar-nota", "La descripción (para no confundirlo con otro)")}
                value={nota}
                maxLength={TOPES_CONTEO.descripcionNueva}
                onChange={(e) => setNota(e.target.value)}
                placeholder={`Ej. ${sugerirDescripcion(elegida).texto}`}
              />
            </CampoGuiado>
            {/* Cambiar de categoría o de marca lo pasa a otra línea del envío: se dice antes de guardar, en una línea. */}
            {cambiaDeLinea && (
              <p className="nota-cayla text-sm">
                Pasa a {elegida.nombre.toLowerCase()} {marcaId ? `de ${marcas.find((m) => m.id === marcaId)?.nombre ?? "otra marca"}` : "sin marca"}, con lo que ya contaste.
              </p>
            )}
            {error && <Aviso tono="error" titulo="No se pudo guardar">{error}</Aviso>}
            <div className="pie-hoja-fijo space-y-2 pt-2 sm:space-y-3">
              <PieGuia guia={guia} listo="Todo listo." />
              <div className="pie-acciones">
                <Boton type="button" peso="fantasma" onClick={cerrar} disabled={guardando}>
                  Cancelar
                </Boton>
                <Boton type="submit" peso="primario" cargando={guardando} confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                  Guardar
                </Boton>
              </div>
            </div>
          </form>
          {creandoMarca !== null && (
            <MarcaNuevaRecepcion
              tipeado={creandoMarca}
              marcas={catalogo?.marcas ?? []}
              vinculos={catalogo?.vinculos ?? []}
              proveedores={proveedores}
              proveedorInicial={proveedorId ?? ""}
              puedeAgregarProveedor={puedeAgregarProveedor}
              responsable={responsable}
              onProveedorNuevo={(p) => onProveedorNuevo?.(p)}
              onRegistrada={(r) => {
                onMarcaNueva?.(r);
                setMarcaId(r.marca.id);
                setCreandoMarca(null);
              }}
              onCerrar={() => setCreandoMarca(null)}
            />
          )}
        </>
      )}
    </Modal>
  );
}
