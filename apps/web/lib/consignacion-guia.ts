// La guía de foco de «Prendas de BHKM» (`/recibir/consignacion`, ADR-0751; regla «Guía de foco», ADR-0284). Sin React ni red.
//
// Dos acciones, dos guías: «Agregar» pide la prenda de ahora (categoría, talla, color y precio) y «Guardar» pide la tanda y quién etiqueta.
// No agrega reglas: «falta» es exactamente lo que `prendaLista` (agregar) y la base (guardar) rechazarían; `consignacion-guia.test.ts`
// exige que coincidan. Mientras la tanda está vacía, la guía de guardar se calla (`noSeEscribe`): la luz es de lo que sigue de verdad,
// la prenda de arriba, y nunca hay dos «Sigue» por esa razón.
import type { CampoDeGuia } from "./guia-campos";
import { MAX_MOTIVO_ANULAR, precioValido, type MotivoAnular, type PrendaEnForma } from "./consignacion-reglas";

/** Los campos de la prenda de ahora, en el orden de la pantalla. Sus ids son los `data-campo` de la pantalla. */
export function camposGuiaPrenda(p: PrendaEnForma): CampoDeGuia[] {
  return [
    { id: "categoria", nombre: "Categoría", requerido: true, hecho: p.categoriaId !== null, pendiente: "Elige la categoría." },
    { id: "talla", nombre: "Talla", requerido: true, hecho: p.tallaId !== null, pendiente: "Elige la talla." },
    { id: "color", nombre: "Color", requerido: true, hecho: p.colorCodigo !== null, pendiente: "Elige el color." },
    {
      id: "precio",
      nombre: "Precio",
      requerido: true,
      hecho: precioValido(p.precio) !== null,
      pendiente: p.precio.trim() === "" ? "Escribe el precio." : "El precio va de S/\u00a00.01 a S/\u00a099,999.99, con dos decimales como mucho.",
    },
  ];
}

/** Lo que pide «Guardar»: al menos una prenda en la tanda y quién etiqueta (el combo «Responsable», ADR-0161). */
export function camposGuiaTanda({
  etiquetas,
  responsableListo,
  responsableMotivo,
}: {
  etiquetas: number;
  responsableListo: boolean;
  responsableMotivo: string | null;
}): CampoDeGuia[] {
  const vacia = etiquetas === 0;
  return [
    { id: "tanda", nombre: "Tanda", requerido: true, hecho: !vacia, noSeEscribe: vacia, pendiente: "Agrega al menos una prenda a la tanda." },
    {
      id: "responsable",
      nombre: "Quién etiqueta",
      requerido: true,
      hecho: responsableListo,
      noSeEscribe: vacia,
      pendiente: responsableMotivo ?? "Di quién etiqueta.",
    },
  ];
}

/** Corregir una prenda (la hoja): los mismos cuatro campos y quién corrige. */
export function camposGuiaCorregir(p: PrendaEnForma, responsable: { listo: boolean; motivo: string | null }): CampoDeGuia[] {
  return [
    ...camposGuiaPrenda(p),
    { id: "responsable", nombre: "Quién corrige", requerido: true, hecho: responsable.listo, pendiente: responsable.motivo ?? "Di quién corrige." },
  ];
}

/** Anular una etiqueta (la hoja): por qué —con «Otro», lo escrito— y quién anula. Lo mismo que rechaza `anular_prenda_consignada`. */
export function camposGuiaAnular(
  { elegido, escrito }: { elegido: MotivoAnular | null; escrito: string },
  responsable: { listo: boolean; motivo: string | null },
): CampoDeGuia[] {
  const texto = escrito.trim();
  const motivoListo = elegido !== null && (elegido !== "Otro" || (texto !== "" && texto.length <= MAX_MOTIVO_ANULAR));
  return [
    {
      id: "motivo",
      nombre: "Motivo",
      requerido: true,
      hecho: motivoListo,
      pendiente: elegido === "Otro" ? (texto === "" ? "Escribe por qué se anula." : `El motivo va en ${MAX_MOTIVO_ANULAR} letras como mucho.`) : "Elige por qué se anula.",
    },
    { id: "responsable", nombre: "Quién anula", requerido: true, hecho: responsable.listo, pendiente: responsable.motivo ?? "Di quién anula." },
  ];
}
