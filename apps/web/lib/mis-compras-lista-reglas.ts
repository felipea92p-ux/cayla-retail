import { textoSticker } from "./compra-bolsas-reglas";
import { nombreCortoTienda, nombreSinSociedad } from "./compra-rapida-reglas";
import { diaLima, diaMes } from "./fechas-lima";
import { listaDicha } from "./lista-dicha";
import { marcasDichas, type MarcasDeCompras } from "./marcas-de-compras-reglas";
import { MEDIOS_PLATA, nombreDelDia, siglaTienda, type EntradaHistorial, type MiPlata, type MovimientoCompradora } from "./mi-plata-reglas";
import { montoSolo, prendasDichas, type Voz } from "./mis-compras-portada-reglas";
import { ESTADO_ENVIO, cuandoSalio, diasSinAbrir, prendasQueFaltaron, prendasQueSobraron, type EnvioMio } from "./mis-envios-reglas";

// La lista única de Mis compras (ADR-0782, maqueta docs/maquetas/mis-compras-mesa-2026-12/, Felipe 2026-12-29): en una sola tarjeta, con
// pestañas, lo que antes vivía en tres pantallas: lo de esta ronda por día, los envíos y las rondas anteriores. Aquí se decide qué dice cada fila,
// cómo se busca y cómo se filtra. Los movimientos, los envíos y el historial son los de siempre (`movimientosDeLaCompradora`, `leerMisEnvios`,
// `historialDeLaCompradora`): ninguna regla de negocio nueva. Sin Supabase.

export type VistaDeLaLista = "ronda" | "envios" | "rondas" | "definir";
const VISTAS: readonly VistaDeLaLista[] = ["ronda", "envios", "rondas", "definir"];

/** La pestaña que pide la dirección (`?ver=envios`), si existe hoy; si no, la primera que haya. */
export function vistaDeLaDireccion(ver: string | null | undefined, hay: readonly VistaDeLaLista[]): VistaDeLaLista | null {
  const pedida = VISTAS.find((v) => v === ver);
  return pedida && hay.includes(pedida) ? pedida : (hay[0] ?? null);
}

/** Cuántas filas se ven de una vez; el resto se pide de a tantas. */
export const POR_VEZ = 12;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** «Del 26 al 27 de diciembre», «Del 30 de diciembre al 2 de enero», «10 de diciembre». */
function diasDichos(ddmm: string): string {
  const [a, b] = ddmm.split(" al ").map((x) => x.split("/").map(Number));
  const largo = ([d, m]: number[]): string => `${d} de ${MESES[m - 1]}`;
  if (!b) return largo(a);
  return a[1] === b[1] ? `Del ${a[0]} al ${largo(b)}` : `Del ${largo(a)} al ${largo(b)}`;
}
/** «Hoy 18:20», «lun 28 dic»: la hora de otro día la dice su hoja. */
function salioDicho(e: EnvioMio, hoy: string): string {
  const dia = diaLima(e.salioEn);
  if (!dia || dia === hoy) return cuandoSalio(e, hoy);
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(/[,.]/g, "");
}

const contar = (n: number, uno: string, varios: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? uno : varios}`;
const redondear = (n: number): number => Math.round(n * 100) / 100;
/** Sin tildes ni mayúsculas, para buscar. */
const llano = (t: string): string => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u00a0/g, " ").toLowerCase().trim();
const contiene = (texto: string, q: string): boolean => llano(texto).includes(llano(q));

// ---------- Lo de la ronda ----------

export type FilaMovimiento = {
  clave: string;
  /** El movimiento de siempre: con él se abre su hoja. */
  m: MovimientoCompradora;
  titulo: string;
  detalle: string;
  /** Solo una compra: «12 prendas» y «a Trujillo y Lima». */
  cuantas: string | null;
  adonde: string | null;
  prendas: number;
  /** De esas, las que todavía no salieron: de una compra con dos bolsas puede haberse ido una. */
  prendasPorMandar: number;
  /** Los stickers de sus bolsas, a qué tienda va cada una y si ya salió. */
  stickers: { texto: string; tienda: string; salio: boolean }[];
  faltaMandar: boolean;
  /** Tiene foto de su papel. `null`: la base no lo dice. */
  conFoto: boolean | null;
  /** «−500.00», «+300.00», «Sin pagar». */
  monto: string;
  /** «Compras paga 120.00»: lo que no pagó ella. */
  saldo: string | null;
  /** Solo la plata: Compras todavía no la confirma. */
  porConfirmar: boolean;
  /** «29/12», para verla fuera de su día. */
  dia: string;
  tiendas: string[];
  marcas: string[];
  busca: string;
};

export function filasDeMovimientos(movimientos: readonly MovimientoCompradora[], plata: Pick<MiPlata, "compras" | "gastos" | "anotada">, marcas: MarcasDeCompras, voz: Voz): FilaMovimiento[] {
  const compras = new Map(plata.compras.map((c) => [`compra-${c.id}`, c]));
  const gastos = new Map(plata.gastos.map((g) => [`gasto-${g.id}`, g]));
  const platas = new Map(plata.anotada.map((a) => [`plata-${a.id}`, a]));
  return movimientos.map((m) => {
    const anoto = m.partes.find((p) => p.startsWith("Lo anotó ")) ?? null;
    const base = { clave: m.clave, m, cuantas: null, adonde: null, prendas: 0, prendasPorMandar: 0, stickers: [], faltaMandar: false, conFoto: null, saldo: null, porConfirmar: false, dia: diaMes(diaLima(m.creadoEn) ?? m.fecha.slice(0, 10)), tiendas: [], marcas: [] };
    const c = compras.get(m.clave);
    if (c) {
      const suyas = marcas.get(c.id) ?? [];
      const proveedor = nombreSinSociedad(c.proveedor);
      const titulo = marcasDichas(suyas) ?? proveedor;
      const tiendas = c.tiendas.map(nombreCortoTienda);
      const debe = redondear(c.monto - c.pagado);
      const stickers = c.bolsas.map((b) => ({ texto: textoSticker(b.sticker), tienda: nombreCortoTienda(b.tienda), salio: b.envio !== null }));
      const detalle = [llano(proveedor) === llano(titulo) ? null : proveedor, m.delDia ? `del ${m.delDia}` : null, anoto ? minuscula(anoto) : null].filter(Boolean).join(", ");
      return {
        ...base,
        titulo,
        detalle: conMayuscula(detalle),
        cuantas: prendasDichas(c.prendas),
        adonde: tiendas.length === 0 ? null : tiendas.length > 2 ? `a ${tiendas.length} tiendas` : `a ${listaDicha(tiendas)}`,
        prendas: c.prendas,
        prendasPorMandar: c.bolsas.length > 0 ? c.bolsas.filter((b) => b.envio === null).reduce((s, b) => s + b.prendas, 0) : c.porMandar.length > 0 ? c.prendas : 0,
        stickers,
        faltaMandar: c.porMandar.length > 0,
        conFoto: c.conFoto ?? null,
        monto: c.pagado > 0.004 ? `−${montoSolo(c.pagado)}` : "Sin pagar",
        saldo: debe > 0.004 ? `Compras paga ${montoSolo(debe)}` : null,
        tiendas,
        marcas: [...suyas],
        busca: llano([titulo, ...suyas, proveedor, ...stickers.map((s) => s.texto), ...c.bolsas.map((b) => b.envio ?? ""), ...tiendas, montoSolo(c.pagado), montoSolo(c.monto)].join(" ")),
      };
    }
    const a = platas.get(m.clave);
    if (a) {
      const yaTenia = a.medio === "ya_tenia";
      const titulo = yaTenia ? (voz.tuya ? "La que ya tenías" : "La que ya tenía") : voz.tuya ? "Te dieron plata" : "Le dieron plata";
      const medio = yaTenia ? "De antes" : MEDIOS_PLATA[a.medio].nombre;
      return { ...base, titulo, detalle: [medio, anoto ? minuscula(anoto) : null].filter(Boolean).join(", "), monto: `+${montoSolo(m.valor)}`, porConfirmar: !a.confirmada, busca: llano(`${titulo} ${medio} plata ${montoSolo(m.valor)}`) };
    }
    const g = gastos.get(m.clave);
    return { ...base, titulo: m.titulo, detalle: [g && !g.conFoto ? "Sin foto del papel" : null, anoto ? minuscula(anoto) : null].filter(Boolean).join(", "), conFoto: g?.conFoto ?? null, monto: `−${montoSolo(m.valor)}`, busca: llano(`${m.titulo} gasto ${montoSolo(m.valor)}`) };
  });
}

const conMayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const minuscula = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1);

/** Una fila del día: un movimiento, o tres platas o más del mismo día juntas («Te dieron plata 5 veces»), que se abren al tocarla. */
export type FilaDelDia = { tipo: "una"; clave: string; fila: FilaMovimiento } | { tipo: "juntas"; clave: string; filas: FilaMovimiento[]; total: string };
export type DiaDeCompras = {
  fecha: string;
  nombre: string;
  /** «3 compras, 45 prendas». */
  resumen: string;
  /** «−1,250.00»: lo que salió de la plata ese día. Vacío si no salió nada. */
  salio: string;
  filas: FilaDelDia[];
};

/** «Hoy, martes 29 de diciembre»: la palabra y también la fecha, que en el papel va la fecha. */
function diaDicho(fecha: string, hoy: string): string {
  const corto = nombreDelDia(fecha, hoy);
  return corto === "Hoy" || corto === "Ayer" ? `${corto}, ${minuscula(nombreDelDia(fecha, "2000-01-01"))}` : corto;
}

export function porDia(filas: readonly FilaMovimiento[], hoy: string): DiaDeCompras[] {
  const grupos = new Map<string, FilaMovimiento[]>();
  for (const f of filas) {
    const fecha = diaLima(f.m.creadoEn) ?? f.m.fecha.slice(0, 10);
    grupos.set(fecha, [...(grupos.get(fecha) ?? []), f]);
  }
  return [...grupos].map(([fecha, suyas]) => {
    const compras = suyas.filter((f) => f.m.tipo === "compra");
    const salio = redondear(suyas.filter((f) => !f.m.entra).reduce((s, f) => s + f.m.valor, 0));
    const platas = suyas.filter((f) => f.m.tipo === "plata");
    const juntar = platas.length >= 3;
    const deUna = (f: FilaMovimiento): FilaDelDia => ({ tipo: "una", clave: f.clave, fila: f });
    return {
      fecha,
      nombre: diaDicho(fecha, hoy),
      resumen: compras.length > 0 ? `${contar(compras.length, "compra", "compras")}, ${prendasDichas(compras.reduce((s, f) => s + f.prendas, 0))}` : "",
      salio: salio > 0.004 ? `−${montoSolo(salio)}` : "",
      filas: juntar
        ? [{ tipo: "juntas", clave: `juntas-${fecha}`, filas: platas, total: `+${montoSolo(platas.reduce((s, f) => s + f.m.valor, 0))}` }, ...suyas.filter((f) => f.m.tipo !== "plata").map(deUna)]
        : suyas.map(deUna),
    };
  });
}

/** Los días que nacen plegados: con mucho anotado, todos menos los dos últimos; su línea igual dice cuánto hubo y cuánto salió. */
export function diasPlegados(dias: readonly DiaDeCompras[]): string[] {
  const filas = dias.reduce((s, d) => s + d.filas.length, 0);
  return filas <= POR_VEZ ? [] : dias.slice(2).map((d) => d.fecha);
}

/** Las primeras `cuantas` y cuántas quedan; si solo quedan una o dos, salen de una vez: un botón para ver una fila ocupa lo mismo que la fila. */
export function cortar<T>(filas: readonly T[], cuantas: number): { ver: T[]; quedan: number } {
  return filas.length - cuantas <= 2 ? { ver: [...filas], quedan: 0 } : { ver: filas.slice(0, cuantas), quedan: filas.length - cuantas };
}

// ---------- Los filtros ----------

const F_QUE: Record<string, string> = { "q:compra": "Compras", "q:plata": "Plata", "q:gasto": "Otros gastos" };
const F_COMO: Record<string, string> = { "c:mandar": "Falta mandar", "c:salio": "Ya salió", "c:revisa": "Compras la confirma", "c:debe": "Con saldo por pagar", "c:sinfoto": "Sin foto del papel" };
const F_ENVIO: Record<string, string> = { "e:sin": "Sin recibir", "e:recibido": "Recibidos", "e:aviso": "Con aviso", "e:esta": "De esta ronda" };
const F_RONDA: Record<string, string> = { "r:revision": "En revisión" };

export const nombreDelFiltro = (f: string): string => (f.startsWith("t:") || f.startsWith("m:") ? f.slice(2) : (F_QUE[f] ?? F_COMO[f] ?? F_ENVIO[f] ?? F_RONDA[f] ?? f));

const cumple = (f: FilaMovimiento, filtro: string): boolean => {
  const compra = f.m.tipo === "compra";
  if (filtro.startsWith("q:")) return filtro === `q:${f.m.tipo}`;
  if (filtro.startsWith("t:")) return f.tiendas.includes(filtro.slice(2));
  if (filtro.startsWith("m:")) return f.marcas.includes(filtro.slice(2));
  if (filtro === "c:mandar") return compra && f.faltaMandar;
  if (filtro === "c:salio") return compra && !f.faltaMandar;
  if (filtro === "c:revisa") return f.porConfirmar;
  if (filtro === "c:debe") return f.saldo !== null;
  if (filtro === "c:sinfoto") return compra && f.conFoto === false;
  return true;
};

/** Dos filtros del mismo grupo suman (Trujillo o Lima); de grupos distintos, se cruzan (Trujillo y falta mandar). */
function pasa(filtros: readonly string[], cumpleUno: (filtro: string) => boolean): boolean {
  const grupos = new Map<string, string[]>();
  for (const f of filtros) grupos.set(f.slice(0, 2), [...(grupos.get(f.slice(0, 2)) ?? []), f]);
  return [...grupos.values()].every((g) => g.some(cumpleUno));
}

export const filtrarMovimientos = (filas: readonly FilaMovimiento[], filtros: readonly string[], q: string): FilaMovimiento[] =>
  filas.filter((f) => (!q.trim() || f.busca.includes(llano(q))) && pasa(filtros, (x) => cumple(f, x)));

export type OpcionDeFiltro = { valor: string; texto: string; apartado: string; cantidad: number };

const opciones = (mapa: Record<string, string>, apartado: string, cuantos: (f: string) => number): OpcionDeFiltro[] =>
  Object.entries(mapa).map(([valor, texto]) => ({ valor, texto, apartado, cantidad: cuantos(valor) })).filter((o) => o.cantidad > 0);

const valores = (prefijo: "t:" | "m:", apartado: string, lista: readonly string[]): OpcionDeFiltro[] => {
  const n = new Map<string, number>();
  for (const v of lista) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n].sort(([a], [b]) => a.localeCompare(b)).map(([v, cantidad]) => ({ valor: prefijo + v, texto: v, apartado, cantidad }));
};

/** Solo lo que deja algo: un filtro que dejaría la lista vacía no se ofrece. */
export function filtrosDeMovimientos(filas: readonly FilaMovimiento[]): OpcionDeFiltro[] {
  const cuantos = (f: string) => filas.filter((x) => cumple(x, f)).length;
  return [
    ...opciones(F_QUE, "Qué", cuantos),
    ...opciones(F_COMO, "Cómo va", cuantos),
    ...valores("t:", "Tienda", filas.flatMap((f) => f.tiendas)),
    ...valores("m:", "Marca", filas.flatMap((f) => f.marcas)),
  ];
}

// ---------- Mis envíos ----------

export type FilaDeEnvioMio = {
  e: EnvioMio;
  sigla: string;
  tienda: string;
  salio: string;
  fardos: string;
  /** Lo que pide algo: nadie lo abrió hace días, o la tienda contó otra cantidad. */
  aviso: string | null;
  /** Contándose ahora: cuánto van. */
  contando: { pct: number; texto: string } | null;
  estado: { texto: string; tono: (typeof ESTADO_ENVIO)[EnvioMio["estado"]]["tono"] };
};

export function filaDeEnvio(e: EnvioMio, hoy: string): FilaDeEnvioMio {
  const dias = diasSinAbrir(e, hoy);
  const faltaron = prendasQueFaltaron(e);
  const sobraron = prendasQueSobraron(e);
  const diferencia = [faltaron > 0 ? `${faltaron === 1 ? "faltó" : "faltaron"} ${faltaron}` : null, sobraron > 0 ? `${sobraron === 1 ? "llegó" : "llegaron"} ${sobraron} de más` : null].filter((x): x is string => x !== null);
  return {
    e,
    sigla: siglaTienda(e.destino),
    tienda: nombreCortoTienda(e.destino),
    salio: salioDicho(e, hoy),
    fardos: contar(e.fardos, "fardo", "fardos"),
    aviso: dias !== null ? `Salió hace ${dias} días y nadie lo abrió` : diferencia.length > 0 ? conMayuscula(listaDicha(diferencia)) : null,
    contando: e.estado === "abierto" && e.prendas > 0 ? { pct: Math.min(100, Math.floor((e.contadas / e.prendas) * 100)), texto: `Contando, van ${e.contadas} de ${e.prendas}` } : null,
    estado: ESTADO_ENVIO[e.estado],
  };
}

const cumpleEnvio = (f: FilaDeEnvioMio, filtro: string, rondaId: string | null): boolean => {
  if (filtro.startsWith("t:")) return f.tienda === filtro.slice(2);
  if (filtro === "e:sin") return f.e.estado === "en_camino" || f.e.estado === "abierto";
  if (filtro === "e:recibido") return f.e.estado === "cerrado";
  if (filtro === "e:aviso") return f.aviso !== null;
  if (filtro === "e:esta") return rondaId !== null && f.e.rondaId === rondaId;
  return true;
};

/** `stickers`: los de cada envío (`stickersPorEnvio`), para encontrarlo por el número que se pegó en la bolsa. */
export function filtrarEnviosMios(filas: readonly FilaDeEnvioMio[], filtros: readonly string[], q: string, rondaId: string | null, stickers: ReadonlyMap<string, readonly string[]> = new Map()): FilaDeEnvioMio[] {
  return filas.filter(
    (f) => (!q.trim() || contiene([f.e.numero, f.tienda, f.e.ronda ?? "", ...(stickers.get(f.e.numero) ?? [])].join(" "), q)) && pasa(filtros, (x) => cumpleEnvio(f, x, rondaId)),
  );
}

export function filtrosDeEnvios(filas: readonly FilaDeEnvioMio[], rondaId: string | null): OpcionDeFiltro[] {
  return [...opciones(F_ENVIO, "Cómo va", (x) => filas.filter((f) => cumpleEnvio(f, x, rondaId)).length), ...valores("t:", "Tienda", filas.map((f) => f.tienda))];
}

/** Qué stickers llevaba cada envío, de las bolsas de las compras que llegaron. */
export function stickersPorEnvio(compras: MiPlata["compras"]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const b of compras.flatMap((c) => c.bolsas)) if (b.envio) m.set(b.envio, [...(m.get(b.envio) ?? []), textoSticker(b.sticker)]);
  return m;
}

// ---------- Rondas anteriores ----------

export type EntradaRonda = Extract<EntradaHistorial, { tipo: "ronda" }>;
export type FilaDeRonda =
  | {
      tipo: "ronda";
      clave: string;
      e: EntradaRonda;
      /** «Del 26 al 27 de diciembre». */
      titulo: string;
      codigo: string;
      compras: string;
      prendas: string | null;
      /** Cómo cerró: «Te quedaste con S/ 80.00», «Devolviste S/ 60.00». */
      cierre: string;
      enRevision: boolean;
      monto: string;
    }
  /** Plata anotada entre dos rondas: no es una ronda, pero es suya y se tiene que poder encontrar. */
  | { tipo: "plata"; clave: string; fila: FilaMovimiento };

export function filasDeRondas(historial: readonly EntradaHistorial[], prendasDe: ReadonlyMap<string, number>, plataSuelta: readonly FilaMovimiento[], voz: Voz): FilaDeRonda[] {
  const cierres = new Map(historial.filter((e) => e.tipo === "cierre").map((e) => [e.clave.replace(/^cierre-/, ""), e]));
  const sueltas = new Map(plataSuelta.map((f) => [f.clave, f]));
  return historial.flatMap((e): FilaDeRonda[] => {
    if (e.tipo === "cierre") return [];
    if (e.tipo === "plata") {
      const fila = sueltas.get(e.clave);
      return fila ? [{ tipo: "plata", clave: e.clave, fila }] : [];
    }
    const id = e.clave.replace(/^ronda-/, "");
    const cierre = cierres.get(id) ?? null;
    const compras = e.movimientos.filter((m) => m.tipo === "compra");
    const prendas = compras.reduce((s, m) => s + (prendasDe.get(m.compraId ?? "") ?? 0), 0);
    const [dias] = e.detalle.split(", ");
    const esDias = dias !== undefined && /^\d/.test(dias);
    return [
      {
        tipo: "ronda",
        clave: e.clave,
        e,
        titulo: esDias ? diasDichos(dias) : e.titulo,
        codigo: esDias ? e.titulo.replace(/^Ronda\s+/, "") : "",
        compras: contar(compras.length, "compra", "compras"),
        prendas: prendas > 0 ? prendasDichas(prendas) : null,
        cierre: cierre && cierre.tipo === "cierre" ? `${conMayuscula(paraQuien(cierre.titulo, voz))} ${cierre.monto}` : e.cierre ? paraQuien(e.cierre.replace(/^Te quedaste (.+) para tu próxima ronda\.$/, "Te quedaste con $1").replace(/\.$/, ""), voz) : "",
        enRevision: e.pendiente || (cierre?.tipo === "cierre" && cierre.estado.pendiente),
        monto: `−${montoSolo(e.movimientos.filter((m) => !m.entra).reduce((s, m) => s + m.valor, 0))}`,
      },
    ];
  });
}

/** El historial habla de «tú»; mirando las compras de otra persona, de ella. */
function paraQuien(texto: string, voz: Voz): string {
  if (voz.tuya) return texto;
  return texto
    .replace(/^Te quedaste/, "Se quedó")
    .replace(/^Devolviste/, "Devolvió")
    .replace(/^Pusiste de tu/, "Puso de su")
    .replace("para tu próxima", "para su próxima")
    .replace("No te quedó", "No le quedó");
}

export const filtrarRondas = (filas: readonly FilaDeRonda[], filtros: readonly string[], q: string): FilaDeRonda[] =>
  filas.filter((f) => {
    const texto = f.tipo === "ronda" ? `${f.codigo} ${f.titulo} ${f.e.titulo} ${f.e.detalle}` : f.fila.busca;
    return (!q.trim() || contiene(texto, q)) && (!filtros.includes("r:revision") || (f.tipo === "ronda" ? f.enRevision : f.fila.porConfirmar));
  });

export const filtrosDeRondas = (filas: readonly FilaDeRonda[]): OpcionDeFiltro[] =>
  opciones(F_RONDA, "Cómo va", () => filas.filter((f) => (f.tipo === "ronda" ? f.enRevision : f.fila.porConfirmar)).length);
