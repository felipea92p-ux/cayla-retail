// Las fiestas de fin de año en la tienda (Felipe 2026-12-23; maqueta en docs/maquetas/tienda-navidad-2026-12): qué temporada toca por la fecha
// de Lima, qué adorno lleva cada página y los textos que cambian. Es una capa: sin temporada no hay atributo en `<html>` y la tienda se ve como
// siempre, así que se apaga sola. Lo marca un script en el `<head>` antes de pintar (como el tema, lib/tema.ts) porque las páginas salen guardadas
// de la caché: el servidor no sabe a qué hora las mira cada quien. Los estilos: app/estilos/fiestas.css.

export type Temporada = "navidad" | "anio";
type Adorno = "hilo" | "cinta" | "luces";
/** Dónde cuelga el adorno de la cabecera en la computadora: donde esa página no tiene un enlace ni un texto. */
type Cuelga = "portada" | "centro" | "medio" | "derecha" | "nunca";
export type VestidoDePagina = { adorno: Adorno; cuelga: Cuelga; /** En el celular no cuelga nada. */ celular: boolean; /** El adorno al lado del título. */ titulo: boolean };

/** Desde qué día (de Lima, a las 00:00) empieza cada temporada; `null` = se apaga. En orden. El 7 de enero, pasados los Reyes, no queda nada. */
export const CALENDARIO: readonly [string, Temporada | null][] = [
  ["2026-12-01", "navidad"],
  ["2026-12-31", "anio"],
  ["2027-01-07", null],
];

/** Lima va 5 horas detrás de UTC todo el año. */
const DESFASE_LIMA_MS = 5 * 3600_000;

export function temporadaDe(ahora: number): Temporada | null {
  const dia = new Date(ahora - DESFASE_LIMA_MS).toISOString().slice(0, 10);
  let toca: Temporada | null = null;
  for (const [desde, temporada] of CALENDARIO) if (dia >= desde) toca = temporada;
  return toca;
}

/** La primera que calza manda: [ruta, adorno, dónde cuelga, cuelga en el celular, adorno en el título]. Lo legal solo lleva el pie. */
const REGLAS: readonly [string, Adorno, Cuelga, boolean, boolean][] = [
  ["^/(inicio)?$", "hilo", "portada", true, false],
  ["^/(entrar|crear-cuenta|olvide-mi-contrasena|nueva-contrasena|restablecer-acceso)$", "luces", "nunca", false, true],
  ["^/bolsa/separado/", "cinta", "nunca", false, false],
  ["^/bolsa$", "hilo", "centro", false, true],
  ["^/looks/arma$", "cinta", "nunca", false, true],
  ["^/looks$", "hilo", "centro", true, true],
  ["^/looks/", "hilo", "derecha", false, false],
  ["^/tiendas$", "cinta", "medio", true, true],
  ["^/(club|cambios-y-devoluciones)$", "hilo", "medio", true, true],
  ["^/nuestra-historia$", "hilo", "derecha", false, true],
  ["^/catalogo/", "hilo", "derecha", true, false],
  ["^/(libro-de-reclamaciones|privacidad|terminos-del-club)(/|$)", "hilo", "nunca", false, false],
  ["^/(catalogo|cuenta|notificaciones|recomendaciones|trabaja-con-nosotros|como-separar|preguntas-frecuentes|tu-look|vista-previa)(/|$)", "hilo", "derecha", true, true],
  // Lo que no es ninguna página de la tienda: «Esta página no está».
  ["", "cinta", "derecha", true, true],
];

export function vestidoDe(ruta: string): VestidoDePagina {
  const [, adorno, cuelga, celular, titulo] = REGLAS.find(([patron]) => new RegExp(patron).test(ruta))!;
  return { adorno, cuelga, celular, titulo };
}

/** Los atributos de `<html>` que lee la hoja de estilos; `null` = quitar el atributo. */
export function atributosDeFiesta(ahora: number, ruta: string): Record<string, string | null> {
  const temporada = temporadaDe(ahora);
  const v = vestidoDe(ruta);
  return {
    "data-fiesta": temporada && v.adorno,
    "data-temporada": temporada,
    "data-cuelga": temporada && v.cuelga,
    "data-cuelga-celular": temporada && !v.celular ? "no" : null,
    "data-adorno-titulo": temporada && v.titulo ? "si" : null,
  };
}

/** Corre en el `<head>` antes de pintar, con las mismas tablas de arriba (su prueba compara los dos resultados). Si algo falla, no hay adornos. */
export const SCRIPT_DE_FIESTAS = `try{var h=document.documentElement,f=new Date(Date.now()-${DESFASE_LIMA_MS}).toISOString().slice(0,10),t=null;${JSON.stringify(CALENDARIO)}.forEach(function(c){if(f>=c[0])t=c[1]});if(t){var v=${JSON.stringify(REGLAS)}.find(function(r){return new RegExp(r[0]).test(location.pathname)});h.setAttribute("data-temporada",t);h.setAttribute("data-fiesta",v[1]);h.setAttribute("data-cuelga",v[2]);if(!v[3])h.setAttribute("data-cuelga-celular","no");if(v[4])h.setAttribute("data-adorno-titulo","si");h.setAttribute("data-fiesta-llega","")}}catch(e){}`;

/** Lo que dice la tienda en cada temporada en vez de su texto de siempre. */
export const TEXTOS_DE_FIESTA = {
  "Separa sin pagar": { navidad: "Esta Navidad, separa sin pagar", anio: "Para Año Nuevo, separa sin pagar" },
  "Lo nuevo": { navidad: "Navidad en CAYLA", anio: "Año Nuevo, algo nuevo" },
  "Prendas que inspiran tu estilo.": { navidad: "Para regalar y para estrenar.", anio: "Para estrenar en Año Nuevo." },
  "Elige una prenda y su talla, o agrega un outfit completo.": {
    navidad: "¿Falta un regalo? Elige una prenda y su talla, o agrega un outfit completo.",
    anio: "¿Qué vas a estrenar? Elige una prenda y su talla, o agrega un outfit completo.",
  },
  /** El saludo de «¡Listo, lo separaste!»: solo en la temporada. */
  "": { navidad: "¡Feliz Navidad!", anio: "¡Feliz Año Nuevo!" },
} as const satisfies Record<string, Record<Temporada, string>>;

export type TextoConFiesta = keyof typeof TEXTOS_DE_FIESTA;
