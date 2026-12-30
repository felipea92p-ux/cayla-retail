// La cifra que salta (`CifraQueSalta`, excepción de ADR-0136 act. 2026-12-29): solo en Compras ▸ Por pagar.
//
// Lógica pura: del texto de antes y el de ahora (YA formateados, «S/ 8,420.00») dice qué se queda quieto y qué salta. Lo que las dos
// cifras comparten a la izquierda no se mueve; desde el primer carácter distinto, cada dígito salta y se lleva al que estaba en su lugar,
// contando desde la derecha (así «S/ 12,000.00» y «S/ 3,850.00» comparan unidades con unidades). Los dos últimos dígitos salen un paso y dos
// después, como en la receta original. Sin texto de antes (la cifra recién llega) saltan todos y no se va ninguno.

export type PiezaQueSalta = { clave: string; texto: string; salta: boolean; viejo: string | null; turno: 0 | 1 | 2 };

const esDigito = (c: string | undefined): c is string => c !== undefined && c >= "0" && c <= "9";

export function piezasQueSaltan(antes: string | null, ahora: string): PiezaQueSalta[] {
  const a = [...ahora];
  const v = [...(antes ?? "")];
  let iguales = 0;
  if (antes !== null) while (iguales < a.length && iguales < v.length && a[iguales] === v[iguales]) iguales++;
  return a.map((texto, i) => {
    const desdeElFinal = a.length - 1 - i;
    const salta = i >= iguales && esDigito(texto);
    const viejo = v[v.length - 1 - desdeElFinal];
    return { clave: `c${desdeElFinal}`, texto, salta, viejo: salta && esDigito(viejo) ? viejo : null, turno: desdeElFinal === 1 ? 1 : desdeElFinal === 0 ? 2 : 0 };
  });
}
