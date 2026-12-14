// Los ejemplos de la hoja «Precio del Taller» (ADR-0290): el porqué de un cambio sigue a hacia dónde va el precio. Si sube, lo usual es que
// costó más hacerla; si baja, que costó menos o que el Taller quiere que rote en las tiendas. Sin precio vigente o sin precio escrito, no hay
// cambio que explicar y el ejemplo no promete nada.

export function ejemploDeMotivo(vigente: number | null, escrito: number | null): string {
  if (vigente === null || escrito === null || escrito === vigente) return "Por qué cambia";
  return escrito > vigente ? "Ej. subió la tela" : "Ej. bajó la tela o queremos que rote";
}
