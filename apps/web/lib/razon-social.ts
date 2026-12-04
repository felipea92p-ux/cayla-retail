// El nombre de un proveedor sin su forma legal al final («S.A.C.», «E.I.R.L.», «S.R.L.»…), para mostrarlo donde el espacio es poco (la tarjeta del
// paso en el celular, Felipe 2026-12-04: «solo mostrar información necesaria»). La forma legal no ayuda a reconocer a quién se le mandó la tela, y
// en un nombre largo es lo que lo hacía bajar de línea. El nombre completo sigue en la ficha del proveedor y en lo que se imprime: esto es solo
// para leerlo, nunca para guardarlo ni para buscarlo.

// Solo al final y en mayúsculas, con o sin puntos y separada por un espacio o una coma: «Bordados Lima SAC», «Hilos, S.A.» («Rosa» o «Casa Sa» no
// se tocan). De la más larga a la más corta, para que «S.A.C.» no se quede en «S.A.» + «C.».
const FORMA_LEGAL = /[\s,]+(?:E\.?\s?I\.?\s?R\.?\s?L\.?|S\.?\s?A\.?\s?C\.?|S\.?\s?A\.?\s?A\.?|S\.?\s?R\.?\s?L\.?|S\.?\s?A\.?)$/;

/** «Confecciones del Norte S.A.C.» → «Confecciones del Norte». Si no queda nada (el nombre ERA la forma legal), devuelve el nombre tal cual. */
export function sinRazonSocial(nombre: string): string {
  const limpio = nombre.trim();
  const corto = limpio.replace(FORMA_LEGAL, "").trim();
  return corto.length > 0 ? corto : limpio;
}
