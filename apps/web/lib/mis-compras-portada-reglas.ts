import { nombreCortoTienda, nombreSinSociedad } from "./compra-rapida-reglas";
import { soles } from "./compras-reglas";
import { diaLima } from "./fechas-lima";
import { listaDicha } from "./lista-dicha";
import { marcasDichas, type MarcasDeCompras } from "./marcas-de-compras-reglas";
import { cuentaDeLaBilletera, pasoDeLaRonda, puedeReabrirLaRonda, siglaTienda, type MiPlata, type UltimaRondaVista } from "./mi-plata-reglas";
import { primerNombreDe } from "./por-otra-persona-reglas";

// La portada de Mis compras (ADR-0782, maqueta docs/maquetas/mis-compras-mesa-2026-12/, Felipe 2026-12-29): dos placas. La de la izquierda responde
// «¿cuánto me queda?»; la de la derecha, «¿qué sigue?», con los stickers de las bolsas que todavía no salen. Aquí solo se decide qué se dice y con
// qué cifras: las cuentas son las mismas de siempre (`cuentaDeLaBilletera`, `pasoDeLaRonda`), sin reglas nuevas. Sin Supabase.

/** A quién le habla la pantalla: a quien compró («Te queda») o a quien mira las compras de otra persona («Le queda», ADR-0741). */
export type Voz = { tuya: boolean; nombre: string };
export const vozDe = (elegida: { nombre: string } | null): Voz => ({ tuya: elegida === null, nombre: elegida ? primerNombreDe(elegida.nombre) : "" });
export const vos = (v: Voz, tuya: string, suya: string): string => (v.tuya ? tuya : suya);

const contar = (n: number, uno: string, varios: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? uno : varios}`;
export const prendasDichas = (n: number): string => contar(n, "prenda", "prendas");

/** Las marcas de cada compra, sumando las que se escribieron en sus bolsas: una compra por bolsa no tiene prendas de donde leerlas. */
export function conMarcasDeBolsas(marcas: MarcasDeCompras, compras: MiPlata["compras"]): Map<string, string[]> {
  const todas = new Map([...marcas].map(([id, m]): [string, string[]] => [id, [...m]]));
  for (const c of compras) {
    if ((todas.get(c.id) ?? []).length > 0) continue;
    const suyas = [...new Set(c.bolsas.flatMap((b) => (b.marca ? [b.marca] : [])))];
    if (suyas.length > 0) todas.set(c.id, suyas);
  }
  return todas;
}

const redondear = (n: number): number => Math.round(n * 100) / 100;
/** «1,250.00»: el monto sin «S/», para donde la moneda ya está dicha una vez. */
export const montoSolo = (n: number): string => Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- La placa de la plata ----------

export type ParteDeLaPlata = {
  clave: "antes" | "plata" | "compra" | "gasto";
  rotulo: string;
  monto: string;
  /** Qué deja en la lista al tocarla; lo que ya tenía al abrir no es una fila de la lista. */
  filtra: "plata" | "compra" | "gasto" | null;
};

export type PlacaPlata = {
  rotulo: string;
  /** La cifra partida: los soles se leen grandes y los centavos chicos. */
  entero: string;
  centavos: string;
  /** Más de seis cifras: baja de tamaño para caber en la placa. */
  larga: boolean;
  /** Cuánto de la plata de la ronda ya se usó. `null`: no hay ronda abierta o no hay de qué medir. */
  uso: number | null;
  partes: ParteDeLaPlata[];
  /** Sin ronda abierta: de dónde sale lo que hay. */
  deDonde: string | null;
  /** Solo lo que pide algo: puso de su bolsillo, se le acabó o Compras todavía confirma. */
  nota: string | null;
};

/** Con cuánto contó en esta ronda: lo que le dieron más lo que ya tenía. Es el «todo» de la barra de la plata. */
export function loQueEntro(plata: Pick<MiPlata, "ronda" | "tiene">): number {
  const cuenta = cuentaDeLaBilletera(plata);
  return cuenta ? redondear(cuenta.dieron + Math.max(0, cuenta.antes)) : 0;
}

export function placaDeLaPlata(plata: Pick<MiPlata, "tiene" | "porConfirmar" | "ronda" | "anotada">, voz: Voz): PlacaPlata {
  const cuenta = cuentaDeLaBilletera(plata);
  const [entero = "0", centavos = "00"] = montoSolo(plata.tiene).split(".");
  const debe = plata.tiene < -0.004;
  const base = loQueEntro(plata);
  const usado = cuenta ? cuenta.compraste + cuenta.gastaste : 0;
  const partes: ParteDeLaPlata[] = cuenta
    ? [
        ...(Math.abs(cuenta.antes) >= 0.005
          ? [
              cuenta.antes > 0
                ? { clave: "antes" as const, rotulo: vos(voz, "Ya tenías", "Ya tenía"), monto: montoSolo(cuenta.antes), filtra: null }
                : { clave: "antes" as const, rotulo: vos(voz, "Te debían", "Le debían"), monto: montoSolo(cuenta.antes), filtra: null },
            ]
          : []),
        { clave: "plata", rotulo: vos(voz, "Te dieron", "Le dieron"), monto: montoSolo(cuenta.dieron), filtra: "plata" },
        { clave: "compra", rotulo: vos(voz, "Pagaste", "Pagó"), monto: montoSolo(cuenta.compraste), filtra: "compra" },
        { clave: "gasto", rotulo: "Otros gastos", monto: montoSolo(cuenta.gastaste), filtra: "gasto" },
      ]
    : [];
  return {
    rotulo: debe ? vos(voz, "CAYLA te debe", "CAYLA le debe") : cuenta ? vos(voz, "Te queda para comprar", "Le queda para comprar") : vos(voz, "Tienes para la próxima", "Tiene para la próxima"),
    entero,
    centavos,
    larga: entero.length > 6,
    uso: cuenta && base > 0.004 ? Math.min(100, Math.max(0, Math.floor((usado / base) * 100))) : null,
    partes,
    deDonde: cuenta ? null : deDondeSale(plata, voz),
    nota: notaDeLaPlata(plata, voz, cuenta !== null && base > 0.004),
  };
}

/**
 * De lo que Compras todavía no confirma, cuánto es de antes de esta ronda (de otra ronda, o lo que ya tenía). `null` cuando no se puede saber: no
 * hay ronda abierta, o lo que llegó de esta ronda no suma lo que la base dice que le dieron. Partir mal la cuenta confunde más que no partirla.
 */
function porConfirmarDeAntes({ porConfirmar, ronda, anotada }: Pick<MiPlata, "porConfirmar" | "ronda" | "anotada">): number | null {
  if (!ronda.abierta) return null;
  const suyas = anotada.filter((a) => a.rondaId === ronda.abierta?.id);
  const dieron = suyas.reduce((s, a) => s + (a.montoConfirmado ?? a.monto), 0);
  if (Math.abs(dieron - ronda.abierta.dieron) >= 0.005) return null;
  const deAntes = redondear(porConfirmar - suyas.filter((a) => !a.confirmada).reduce((s, a) => s + a.monto, 0));
  return deAntes >= 0 ? deAntes : null;
}

function notaDeLaPlata(plata: Pick<MiPlata, "tiene" | "porConfirmar" | "ronda" | "anotada">, voz: Voz, huboPlata: boolean): string | null {
  const abierta = plata.ronda.abierta !== null;
  if (plata.tiene < -0.004 && abierta) {
    return vos(voz, "Pusiste de tu bolsillo. Pide más plata o cierra tu ronda para que te la devuelvan.", "Puso de su bolsillo. Se le devuelve al cerrar su ronda.");
  }
  if (abierta && huboPlata && Math.abs(plata.tiene) < 0.005) return vos(voz, "Usaste todo: pide más plata.", "Usó todo.");
  if (plata.porConfirmar > 0) {
    // Lo de rondas anteriores se dice aparte: si no, el total no calza a simple vista con «Te dieron», que es solo de esta.
    const deAntes = porConfirmarDeAntes(plata) ?? 0;
    const deEsta = redondear(plata.porConfirmar - deAntes);
    // «De rondas anteriores» y no «de antes», que al lado de «Ya tenías» suena a lo mismo con otro monto. Lo que ya tenía no es de ninguna ronda.
    const sinRonda = plata.anotada.some((a) => !a.confirmada && a.rondaId === null);
    const partido =
      deAntes < 0.005
        ? ""
        : deEsta < 0.005
          ? sinRonda ? ", de antes de esta ronda" : ", de rondas anteriores"
          : `: ${soles(deEsta)} de esta ronda y ${soles(deAntes)} ${sinRonda ? "de antes" : "de rondas anteriores"}`;
    return `Falta que el área de Compras confirme ${soles(plata.porConfirmar)}${partido}. ${vos(voz, "Ya la puedes usar.", "Ya la puede usar.")}`;
  }
  return null;
}

/** Sin ronda abierta: de dónde sale lo que hay para la próxima. Dice lo que la base ya dice; si las cifras no cuadran con la última ronda, calla. */
function deDondeSale(plata: Pick<MiPlata, "tiene" | "ronda" | "anotada">, voz: Voz): string {
  const u = plata.ronda.ultimaCerrada;
  const cerro = u ? Date.parse(u.cerradaEn) || 0 : 0;
  // Lo que le dieron después de cerrar la última (o, sin ninguna, todo lo anotado), sin lo que «ya tenía».
  const nuevas = plata.anotada.filter((a) => !a.rondaId && a.medio !== "ya_tenia" && (Date.parse(a.creadoEn) || 0) > cerro);
  const dieron = redondear(nuevas.reduce((s, a) => s + (a.confirmada && a.montoConfirmado != null ? a.montoConfirmado : a.monto), 0));
  const deAntes = redondear(plata.tiene - dieron);
  const deLaUltima = vos(voz, "de tu última ronda", "de su última ronda");
  if (dieron > 0.004) {
    if (deAntes > 0.004) {
      return `${soles(deAntes)} ${u ? deLaUltima : vos(voz, "que ya tenías", "que ya tenía")} y ${soles(dieron)} ${vos(voz, "que te dieron", "que le dieron")}.`;
    }
    return vos(voz, "Es lo que te dieron. Entra en tu próxima ronda.", "Es lo que le dieron. Entra en su próxima ronda.");
  }
  if (!u) {
    return plata.tiene > 0.004
      ? vos(voz, "Es la que ya tenías. Entra en tu primera ronda.", "Es la que ya tenía. Entra en su primera ronda.")
      : vos(voz, "Cuando te den plata para comprar, anótala aquí.", "Cuando le den plata para comprar, anótala aquí.");
  }
  if (plata.tiene > 0.004) return vos(voz, "Te la quedaste al cerrar tu última ronda.", "Se la quedó al cerrar su última ronda.");
  if (u.decision === "le_deben" && u.monto > 0) {
    return u.resuelto
      ? `CAYLA ya ${vos(voz, "te", "le")} devolvió ${soles(u.monto)} ${deLaUltima}.`
      : `CAYLA ${vos(voz, "te", "le")} debe ${soles(u.monto)} ${deLaUltima}.`;
  }
  if (u.decision === "devuelve" && u.monto > 0) {
    return u.resuelto
      ? `${vos(voz, "Devolviste", "Devolvió")} ${soles(u.monto)} al cerrar ${vos(voz, "tu", "su")} última ronda.`
      : `${vos(voz, "Entrega", "Tiene que entregar")} ${soles(u.monto)} en caja: es lo que ${vos(voz, "te", "le")} quedó ${deLaUltima}.`;
  }
  return `No ${vos(voz, "te", "le")} quedó plata ${deLaUltima}.`;
}

// ---------- Las bolsas que todavía no salen ----------

/** Una bolsa que falta mandar, como se ve en el fardo: su sticker, a qué tienda va y de qué marca es. */
export type PorSalir = {
  clave: string;
  papelId: string;
  /** «0411». `null`: una compra anotada prenda por prenda, que no lleva sticker. */
  sticker: string | null;
  tienda: string;
  /** Tres letras, para la franja de la etiqueta. */
  sigla: string;
  marca: string;
  prendas: number;
};

/** Los stickers de lo que falta mandar, por número; al final, lo anotado sin sticker (una ficha por compra y tienda). */
export function bolsasPorSalir(porMandar: MiPlata["porMandar"], marcas: MarcasDeCompras = new Map()): PorSalir[] {
  const filas = new Map<string, PorSalir>();
  for (const t of porMandar) {
    for (const p of t.prendas) {
      const clave = `${p.papelId}|${t.tiendaId}|${p.sticker ?? ""}`;
      const ya = filas.get(clave);
      if (ya) {
        ya.prendas += p.cantidad;
        continue;
      }
      filas.set(clave, {
        clave,
        papelId: p.papelId,
        sticker: p.sticker ?? null,
        tienda: nombreCortoTienda(t.tienda),
        sigla: siglaTienda(t.tienda),
        marca: marcasDichas(marcas.get(p.papelId)) ?? nombreSinSociedad(p.proveedor),
        prendas: p.cantidad,
      });
    }
  }
  return [...filas.values()].sort((a, b) => (a.sticker === null ? 1 : 0) - (b.sticker === null ? 1 : 0) || Number(a.sticker ?? 0) - Number(b.sticker ?? 0) || a.marca.localeCompare(b.marca));
}

/** Cuántas etiquetas caben a la vista: hasta siete se ven todas; con más, cinco y «y 12 más». */
export function percheroDe<T>(bolsas: readonly T[]): { ver: T[]; mas: number } {
  return bolsas.length > 7 ? { ver: bolsas.slice(0, 5), mas: bolsas.length - 5 } : { ver: [...bolsas], mas: 0 };
}

// ---------- La placa de lo que sigue ----------

export type PlacaSigue = {
  /** Qué hace su botón: mandar, anotar, cerrar; o ver y reabrir la última ronda. `null`: solo dice. */
  accion: "mandar" | "anotar" | "cerrar" | "ultima" | null;
  /** Los pasos encendidos. `null`: sin camino (prendas de una ronda ya cerrada que faltan mandar). */
  paso: 0 | 1 | 2 | 3 | null;
  titulo: string;
  detalle: string;
  boton: string | null;
  /** «62 de 119 ya salieron». */
  avance: string | null;
  /** La última ronda se puede reabrir: Compras todavía no recibió su cierre. */
  reabrir: boolean;
};

/** «3 a Trujillo, 1 a Arequipa y 1 a Lima»; con una sola tienda, «a Trujillo»; con más de cuatro, «a 9 tiendas». */
export function aDondeVan(bolsas: readonly Pick<PorSalir, "tienda">[]): string {
  const por = new Map<string, number>();
  for (const b of bolsas) por.set(b.tienda, (por.get(b.tienda) ?? 0) + 1);
  if (por.size === 1) return ` a ${[...por.keys()][0]}`;
  if (por.size > 4) return ` a ${por.size} tiendas`;
  return `: ${listaDicha([...por].map(([t, n]) => `${n} a ${t}`))}`;
}

export function placaDeLoQueSigue(
  plata: Pick<MiPlata, "ronda" | "porMandar" | "compras">,
  bolsas: readonly PorSalir[],
  voz: Voz,
  ultima: UltimaRondaVista | null,
): PlacaSigue {
  const abierta = plata.ronda.abierta;
  const faltan = bolsas.reduce((s, b) => s + b.prendas, 0);
  const base = { avance: null, reabrir: false };
  if (faltan > 0) {
    const tiendas = new Set(bolsas.map((b) => b.tienda));
    // Las bolsas con sticker se cuentan como bolsas; lo anotado prenda por prenda, como compras: no tiene bolsa que contar.
    const conSticker = bolsas.every((b) => b.sticker !== null);
    const deRonda = abierta ? faltanDeLaRonda(plata, bolsas) : null;
    const total = prendasDeLaRonda(plata) ?? 0;
    const salieron = deRonda === null ? 0 : total - deRonda;
    return {
      ...base,
      accion: "mandar",
      paso: abierta ? pasoDeLaRonda(plata) : null,
      titulo: `Falta mandar ${prendasDichas(faltan)}`,
      detalle: `${conSticker ? contar(bolsas.length, "bolsa", "bolsas") : contar(new Set(bolsas.map((b) => b.papelId)).size, "compra", "compras")}${conSticker ? aDondeVan(bolsas) : ` a ${tiendas.size > 4 ? `${tiendas.size} tiendas` : listaDicha([...tiendas])}`}`,
      boton: tiendas.size === 1 ? `Mandar a ${[...tiendas][0]}` : "Mandar a las tiendas",
      avance: salieron > 0 ? `${salieron} de ${total} ya salieron` : null,
    };
  }
  if (abierta) {
    if (abierta.compras === 0) {
      return {
        ...base,
        accion: "anotar",
        paso: 1,
        titulo: vos(voz, "Anota lo primero que compres", "Anota lo primero que compró"),
        detalle: "La marca, el total, cuántas prendas y a qué tienda va.",
        boton: "Anotar compra",
      };
    }
    const prendas = prendasDeLaRonda(plata);
    const compras = contar(abierta.compras, "compra", "compras");
    return {
      ...base,
      accion: "cerrar",
      paso: 3,
      titulo: "Todo está mandado",
      detalle: `${prendas === null ? conMayuscula(compras) : `${prendasDichas(prendas)} de ${compras}`}. ${vos(voz, "Si ya no vas a comprar, cierra tu ronda.", "Si ya no va a comprar, cierra su ronda.")}`,
      boton: vos(voz, "Cerrar mi ronda", "Cerrar su ronda"),
    };
  }
  if (!ultima) {
    return voz.tuya
      ? {
          ...base,
          accion: null,
          paso: 0,
          titulo: "Abre tu primera ronda",
          detalle: "Una ronda es una salida a comprar. La abres, anotas lo que compras, lo mandas a las tiendas y la cierras.",
          boton: null,
        }
      : { ...base, accion: null, paso: 0, titulo: `${voz.nombre} no tiene una ronda abierta`, detalle: "Para anotar sus compras, primero ábrele una.", boton: null };
  }
  const codigo = ultima.ronda.titulo.replace(/^Ronda\s+/, "");
  return {
    accion: "ultima",
    paso: 0,
    titulo: vos(voz, "¿Sales a comprar?", `¿${voz.nombre} sale a comprar?`),
    detalle: `${vos(voz, "Tu ronda", "Su ronda")} ${codigo}: ${ultima.ronda.detalle.toLowerCase()}. ${ultima.estado.pendiente && ultima.cierre ? `${ultima.comoCerro}.` : ""}`.trim(),
    boton: `Ver ${codigo}`,
    avance: null,
    reabrir: puedeReabrirLaRonda(plata.ronda),
  };
}

const conMayuscula = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Las prendas de la ronda abierta, sumadas de sus compras: la cifra que manda la base (`ronda.abierta.prendas`) solo cuenta las anotadas prenda
 * por prenda, no las bolsas. `null` si no llegaron todas sus compras: antes que un total a medias, no se dice.
 */
export function prendasDeLaRonda(plata: Pick<MiPlata, "ronda" | "compras">): number | null {
  const abierta = plata.ronda.abierta;
  if (!abierta) return null;
  const suyas = plata.compras.filter((c) => c.rondaId === abierta.id);
  return suyas.length === abierta.compras ? suyas.reduce((s, c) => s + c.prendas, 0) : null;
}

/** De lo que falta mandar, cuánto es de la ronda abierta. `null` si alguna compra no está entre las que llegaron: entonces no se dice el avance. */
function faltanDeLaRonda(plata: Pick<MiPlata, "ronda" | "compras">, bolsas: readonly PorSalir[]): number | null {
  const ronda = new Map(plata.compras.map((c) => [c.id, c.rondaId]));
  let faltan = 0;
  for (const b of bolsas) {
    if (!ronda.has(b.papelId)) return null;
    if (ronda.get(b.papelId) === plata.ronda.abierta?.id) faltan += b.prendas;
  }
  return faltan;
}

/** «desde el viernes 26»; de otro mes, «desde el 26 de noviembre». Junto al número de la ronda, en la línea de arriba. */
export function desdeCuandoVa(abiertaEn: string, hoy: string): string | null {
  const dia = diaLima(abiertaEn);
  if (!dia) return null;
  if (dia === hoy) return "desde hoy";
  const cerca = (Date.parse(hoy) - Date.parse(dia)) / 86_400_000 < 25;
  const d = new Date(`${dia}T12:00:00Z`);
  const partes = cerca ? ({ weekday: "long", day: "numeric" } as const) : ({ day: "numeric", month: "long" } as const);
  return `desde el ${d.toLocaleDateString("es-PE", { ...partes, timeZone: "UTC" }).replace(",", "")}`;
}
