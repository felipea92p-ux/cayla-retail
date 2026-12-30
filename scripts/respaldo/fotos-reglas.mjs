/**
 * Las reglas de la copia de fotos (ADR-0783): qué se baja, qué se devuelve y cuándo hay que alarmarse. Sin red ni disco: eso es de `fotos.mjs`.
 */

/** Solo los almacenes de retail. Los demás del mismo proyecto son de Dynamic (contratos, boletas y documentos del personal): no se tocan. */
export const PREFIJO_DE_RETAIL = "retail-";

/**
 * Si en un almacén faltan de golpe más de esta parte de las fotos que la copia conocía, no es una limpieza: es la pérdida que esta copia cuida.
 * Con menos de `MINIMO_QUE_ALARMA` no avisa: `retail-fotos-por-qr` guarda un par de fotos de paso que el ERP borra al recibirlas.
 */
export const PARTE_QUE_ALARMA = 0.05;
export const MINIMO_QUE_ALARMA = 10;

const LETRA_SEGURA = /[A-Za-z0-9_-]/;

/**
 * La ruta de una foto dentro de la copia. Todo lo que no sea letra, número, guion o punto se escribe `%XX`: así un nombre raro no se sale de la
 * carpeta (`..`), no choca con lo que un disco externo prohíbe (`:`, `?`, `*`) y dos rutas distintas nunca dan la misma.
 */
export function rutaLocal(almacen, ruta) {
  return [almacen, ...ruta.split("/")].map(nombreSeguro).join("/");
}

function nombreSeguro(parte) {
  if (parte === "") return "%";
  const soloPuntos = /^\.+$/.test(parte);
  return [...parte]
    .map((c) => (LETRA_SEGURA.test(c) || (c === "." && !soloPuntos) ? c : [...Buffer.from(c)].map((b) => `%${b.toString(16).toUpperCase().padStart(2, "0")}`).join("")))
    .join("");
}

/** La huella que da el almacén, sin comillas. Es el md5 del archivo salvo en una subida por partes, que trae `-N` y no sirve para comparar. */
export function huellaDe(etag) {
  const limpia = String(etag ?? "").replaceAll('"', "").toLowerCase();
  return /^[0-9a-f]{32}$/.test(limpia) ? limpia : null;
}

/** ¿Lo que dice el almacén y lo que dice la copia son el mismo archivo? Sin huella que comparar, decide el tamaño. */
export function esElMismo(remoto, guardado) {
  if (remoto.bytes !== guardado.bytes) return false;
  return remoto.huella === null || remoto.huella === guardado.md5;
}

/**
 * Qué hacer con cada foto, comparando lo que hay hoy en el almacén con lo que la copia ya conocía.
 * `faltan` son las que la copia tiene y el almacén ya no: nunca se borran de la copia, solo se anotan.
 */
export function planDeCopia(remotos, conocidos) {
  const bajar = [];
  const iguales = [];
  for (const [clave, remoto] of remotos) {
    const guardado = conocidos[clave];
    (guardado && esElMismo(remoto, guardado) ? iguales : bajar).push(clave);
  }
  const faltan = Object.keys(conocidos).filter((clave) => !remotos.has(clave));
  return { bajar, iguales, faltan };
}

/** Los almacenes que perdieron de golpe demasiado de lo que tenían la última vez. */
export function perdidasGrandes(faltanAhora, conocidos) {
  const tenia = new Map();
  for (const [clave, a] of Object.entries(conocidos)) if (!a.noEsta) sumar(tenia, almacenDe(clave));
  const perdio = new Map();
  for (const clave of faltanAhora) if (!conocidos[clave].noEsta) sumar(perdio, almacenDe(clave));
  return [...perdio].filter(([almacen, n]) => n >= MINIMO_QUE_ALARMA && n / tenia.get(almacen) > PARTE_QUE_ALARMA).map(([almacen, n]) => ({ almacen, perdio: n, tenia: tenia.get(almacen) }));
}

const sumar = (mapa, clave) => mapa.set(clave, (mapa.get(clave) ?? 0) + 1);
export const almacenDe = (clave) => clave.slice(0, clave.indexOf("/"));
export const rutaDe = (clave) => clave.slice(clave.indexOf("/") + 1);

/**
 * Qué devolver a un proyecto. La lista del almacén no basta: un proyecto recién restaurado dice que tiene todas las fotos (la lista vive en la
 * base y volvió con ella) aunque no tenga ningún archivo. Por eso lo que figura igual queda en `probar`: hay que abrirlo.
 * Lo que figura con OTRO contenido no se pisa nunca.
 */
export function planDeDevolucion(guardados, remotos, { solo = "", incluirBorradas = false } = {}) {
  const plan = { subir: [], probar: [], distintas: [], borradas: [] };
  for (const [clave, guardado] of Object.entries(guardados)) {
    if (!clave.startsWith(solo)) continue;
    const remoto = remotos.get(clave);
    if (remoto) (esElMismo(remoto, guardado) ? plan.probar : plan.distintas).push(clave);
    else if (guardado.noEsta && !incluirBorradas) plan.borradas.push(clave);
    else plan.subir.push(clave);
  }
  return plan;
}

/** «https://abc.supabase.co/algo» → «https://abc.supabase.co». Fuera de este equipo solo se habla por https: la llave viaja en cada pedido. */
export function origenLimpio(texto) {
  let url;
  try {
    url = new URL(texto);
  } catch {
    throw new Error(`«${texto}» no es una dirección. Va como https://<proyecto>.supabase.co`);
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) throw new Error("La dirección del proyecto tiene que empezar con https://");
  return url.origin;
}

export function tamanoDicho(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(bytes ? 1 : 0, Math.round(bytes / 1024))} KB`;
}

/** «29 de diciembre de 2026, 19:22», la hora de las tiendas y no la del servidor. */
export const cuando = (iso) => new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "long", timeStyle: "short", hourCycle: "h23" });
