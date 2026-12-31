import { leerPrendas, leerSticker, pagadoDe, problemaPrendas, problemaReparto, problemaSticker, repartoVigente, textoSticker, type ApunteBolsa, type MarcaDeLaBolsa } from "./compra-bolsas-reglas";
import { nombreCortoTienda, nombreSinSociedad, problemaPagado, type PagoCompra, type TipoPapel } from "./compra-rapida-reglas";
import { soles } from "./compras-reglas";
import { campoFechaDelPapel, type FechaDelPapel } from "./fecha-del-papel-reglas";
import { MONTO_MAXIMO_PLATA, problemaDeMonto } from "./fondos-reglas";
import type { CampoDeGuia } from "./guia-campos";
import { diaLima } from "./fechas-lima";
import { nombreDelDia, siglaTienda, type CompraAnotada, type MiPlata } from "./mi-plata-reglas";
import { marcasDichas, type MarcasDeCompras } from "./marcas-de-compras-reglas";
import type { FilaMovimiento } from "./mis-compras-lista-reglas";
import { prendasDichas, type Voz } from "./mis-compras-portada-reglas";
import { leerMontoPlata } from "./monto-plata-reglas";

// La mesa de Mis compras (ADR-0782, maqueta docs/maquetas/mis-compras-mesa-2026-12/, Felipe 2026-12-29): a la izquierda lo anotado en la ronda, a la
// derecha la compra que se está anotando (o una ya anotada). Aquí se decide qué falta, qué sticker sigue y cuánta plata quedaría; lo que la base
// exige sigue en lib/compra-bolsas-reglas.ts. Sin Supabase ni React.

// ---------- La compra a medias ----------

/** Una bolsa: a qué tienda va y su sticker. Con varias, también cuánto lleva; `undefined` = no lo escribió nadie y se reparte solo. */
export type FilaDeBolsa = {
  tiendaId: string | null;
  sticker: string;
  /** Alguien escribió o borró el sticker: deja de seguir al rollo (`bolsasVigentes`). */
  stickerPropio?: boolean;
  prendas?: string;
  monto?: string;
  /** Al corregir, la bolsa que ya estaba anotada; una que se agrega no lo tiene. */
  id?: string;
  /** Ya salió: no cambia de tienda ni se quita. */
  salio?: boolean;
  /** La tienda ya la abrió: tampoco cambian sus prendas ni su sticker. */
  abierta?: boolean;
};

/** Lo escrito de una compra que todavía no se guarda. Vive fuera de la pantalla: se puede ir a mirar otra cosa y volver. */
export type BorradorDeCompra<Foto = unknown> = {
  /** El identificador con el que se guarda: es el mismo en cada reintento, así un corte de red no la anota dos veces. */
  id: string;
  foto: Foto | null;
  /** La foto que ya se subió y dónde quedó: en un reintento no se sube de nuevo. */
  subida: { foto: Foto; ruta: string } | null;
  /** Al corregir: ya tiene su foto guardada. */
  yaConFoto?: boolean;
  /** Dijo que no hay foto: deja de pedirla. */
  sinFoto: boolean;
  marcaId: string | null;
  proveedorId: string | null;
  total: string;
  prendas: string;
  pago: PagoCompra;
  /** Lo pagado sigue al total hasta que alguien lo cambia (Felipe 2026-11-28). */
  pagadoPropio: boolean;
  bolsas: FilaDeBolsa[];
  tipo: TipoPapel | null;
  fecha: FechaDelPapel;
};

/** Una compra nueva. La tienda viene puesta con la última a la que mandó: casi siempre la siguiente bolsa va a la misma. */
export function compraNueva<Foto>(id: string, tiendaId: string | null): BorradorDeCompra<Foto> {
  return {
    id,
    foto: null,
    subida: null,
    sinFoto: false,
    marcaId: null,
    proveedorId: null,
    total: "",
    prendas: "",
    pago: { forma: "ahora", pagado: "", medio: null },
    pagadoPropio: false,
    bolsas: [{ tiendaId, sticker: "" }],
    tipo: null,
    fecha: null,
  };
}

/** Hay algo escrito que se perdería al cerrarla. La tienda que vino puesta no cuenta. */
export function estaAMedias(b: BorradorDeCompra | null): boolean {
  if (!b) return false;
  return Boolean(b.foto || b.marcaId || b.proveedorId || b.total.trim() || b.prendas.trim() || b.pago.medio || b.pago.forma === "despues" || b.tipo || b.fecha !== null || b.bolsas.length > 1 || b.bolsas.some((x) => x.sticker.trim()));
}

/** Lo pagado que se ve y se guarda: lo escrito o, mientras nadie lo cambie, el total. */
export const pagoVigente = (b: Pick<BorradorDeCompra, "pago" | "pagadoPropio" | "total">): PagoCompra =>
  b.pago.forma === "ahora" && !b.pagadoPropio ? { ...b.pago, pagado: b.total } : b.pago;

/** Lo escrito, como lo entienden las reglas que comparte con la base (`apunteParaBase`). */
export function apunteDe(b: BorradorDeCompra, marca: MarcaDeLaBolsa | null, hoy: string): ApunteBolsa {
  const conTienda = b.bolsas.filter((x): x is FilaDeBolsa & { tiendaId: string } => x.tiendaId !== null);
  return {
    conFoto: Boolean(b.foto || b.yaConFoto),
    marca,
    total: b.total,
    prendas: b.prendas,
    pago: pagoVigente(b),
    tiendaIds: conTienda.map((x) => x.tiendaId),
    tipo: b.tipo,
    sticker: b.bolsas[0]?.sticker ?? "",
    reparto: Object.fromEntries(
      conTienda.map((x) => [x.tiendaId, { sticker: x.sticker, ...(x.prendas === undefined ? {} : { prendas: x.prendas }), ...(x.monto === undefined ? {} : { monto: x.monto }) }]),
    ),
    fecha: { valor: b.fecha, hoy },
  };
}

// ---------- El sticker ----------

/** Quién tiene ya un sticker: para decirlo antes de guardar. La base manda igual (puede tenerlo la bolsa de otra compradora). */
export type UsoDeSticker = { marca: string; tienda: string; salio: boolean };

export function stickersUsados(compras: MiPlata["compras"], marcas: MarcasDeCompras): Map<number, UsoDeSticker> {
  const m = new Map<number, UsoDeSticker>();
  for (const c of compras) {
    for (const b of c.bolsas) m.set(b.sticker, { marca: b.marca ?? marcasDichas(marcas.get(c.id)) ?? nombreSinSociedad(c.proveedor), tienda: nombreCortoTienda(b.tienda), salio: b.envio !== null });
  }
  return m;
}

const masReciente = (compras: MiPlata["compras"]): CompraAnotada | null =>
  compras.reduce<CompraAnotada | null>((a, c) => (c.bolsas.length > 0 && (a === null || (Date.parse(c.creadoEn) || 0) > (Date.parse(a.creadoEn) || 0)) ? c : a), null);

/** El sticker de la última bolsa que anotó: el rollo sigue desde ahí. Sin ninguna bolsa antes, `null`: no se adivina. */
export function ultimoSticker(compras: MiPlata["compras"]): number | null {
  const c = masReciente(compras);
  return c ? Math.max(...c.bolsas.map((b) => b.sticker)) : null;
}

/** La tienda a la que mandó la última vez, si sigue entre las que se pueden elegir; con una sola tienda, esa. */
export function ultimaTienda(compras: MiPlata["compras"], tiendas: readonly { id: string; nombre: string }[]): string | null {
  if (tiendas.length === 1) return tiendas[0].id;
  const ultima = compras.reduce<CompraAnotada | null>((a, c) => (a === null || (Date.parse(c.creadoEn) || 0) > (Date.parse(a.creadoEn) || 0) ? c : a), null);
  const nombre = ultima ? (ultima.bolsas[0]?.tienda ?? ultima.tiendas[0]) : undefined;
  return nombre === undefined ? null : (tiendas.find((t) => nombreCortoTienda(t.nombre) === nombreCortoTienda(nombre))?.id ?? null);
}

/**
 * El número que sigue en el rollo para la bolsa `i`: uno más que el último pegado, saltando los usados y los de las otras bolsas de esta compra.
 * En una compra nueva la caja nace con él (`bolsasVigentes`); si alguien la borra, o al corregir una compra, se ofrece («Usar el 0411»).
 * El número que vale es el que está pegado en la bolsa: por eso se puede cambiar siempre.
 */
export function proximoSticker(bolsas: readonly FilaDeBolsa[], i: number, usados: ReadonlyMap<number, unknown>, ultimo: number | null): number | null {
  const otros = bolsas.flatMap((b, j) => (j === i ? [] : [leerSticker(b.sticker)])).filter((n): n is number => n !== null);
  const desde = otros.length > 0 ? Math.max(...otros) : ultimo;
  if (desde === null) return null;
  let n = desde + 1 + bolsas.slice(0, i).filter((b) => leerSticker(b.sticker) === null).length;
  while (usados.has(n) || otros.includes(n)) n += 1;
  return leerSticker(String(n));
}

/** La caja está como nació: nadie escribió ni borró su sticker. */
const esStickerDelRollo = (b: FilaDeBolsa): boolean => !b.stickerPropio && !b.sticker.trim();

/**
 * Las bolsas como se ven y se guardan (Felipe 2026-12-30): el sticker escrito o, mientras nadie lo toque, el que sigue en el rollo. Igual que lo pagado
 * sigue al total (`pagoVigente`): no se guarda en el borrador, así una compra en blanco sigue en blanco y el número se mueve si el rollo avanzó.
 * Sin ninguna bolsa antes no hay de dónde seguir y la caja queda vacía.
 */
export function bolsasVigentes<B extends FilaDeBolsa>(bolsas: readonly B[], usados: ReadonlyMap<number, unknown>, ultimo: number | null): B[] {
  const vigentes = [...bolsas];
  for (let i = 0; i < vigentes.length; i += 1) {
    if (!esStickerDelRollo(vigentes[i])) continue;
    const sigue = proximoSticker(vigentes, i, usados, ultimo);
    if (sigue !== null) vigentes[i] = { ...vigentes[i], sticker: textoSticker(sigue) };
  }
  return vigentes;
}

/** El número escrito ya es de otra bolsa: en cuál, para corregirlo ahí mismo. `null` si está libre o todavía no se lee. */
export function stickerRepetido(bolsas: readonly FilaDeBolsa[], i: number, usados: ReadonlyMap<number, UsoDeSticker>): string | null {
  const s = leerSticker(bolsas[i]?.sticker ?? "");
  if (s === null) return null;
  if (bolsas.some((b, j) => j !== i && leerSticker(b.sticker) === s)) return "Cada bolsa lleva su propio sticker.";
  const uso = usados.get(s);
  if (!uso) return null;
  return uso.salio ? `El ${textoSticker(s)} ya salió en otra bolsa, de ${uso.marca}.` : `El ${textoSticker(s)} ya está en la bolsa de ${uso.marca}, a ${uso.tienda}.`;
}

// ---------- Qué falta ----------

/** Un campo de la guía (ADR-0284) y lo que dice el botón negro mientras ese sea el que falta: «Falta la marca». */
export type CampoDeLaMesa = CampoDeGuia & { dice: string };
type Responsable = { esPersona: boolean; listo: boolean; motivo: string | null };

/**
 * Lo que se llena, en el orden de la pantalla. La foto conviene pero no frena: hay quien no da papel, y a veces no hay luz ni batería. Son las mismas
 * condiciones que exige la base; aquí solo se dicen antes.
 */
export function camposDeLaMesa(b: BorradorDeCompra, marca: MarcaDeLaBolsa | null, usados: ReadonlyMap<number, UsoDeSticker>, r: Responsable, hoy: string): CampoDeLaMesa[] {
  const a = apunteDe(b, marca, hoy);
  const total = problemaDeMonto(b.total, undefined, MONTO_MAXIMO_PLATA);
  const prendas = problemaPrendas(b.prendas);
  const pagado = a.pago.forma === "ahora" ? problemaPagado(a.pago.pagado, b.total) : null;
  const sinMedio = a.pago.forma === "ahora" && a.pago.medio === null;
  const bolsas = problemaDeLasBolsas(b, usados);
  return [
    { id: "foto", nombre: "La foto del papel", requerido: false, sugerido: !b.sinFoto && b.tipo !== "sin_comprobante", hecho: a.conFoto, pendiente: "Tómale una foto al papel.", dice: "" },
    marca === null && b.marcaId !== null
      ? { id: "marca", nombre: "Quién la vendió", requerido: true, hecho: false, pendiente: "Elige quién la vendió esta vez.", dice: "Falta quién la vendió" }
      : { id: "marca", nombre: "La marca", requerido: true, hecho: marca !== null, pendiente: "Elige de qué marca es.", dice: "Falta la marca" },
    { id: "total", nombre: "El total del papel", requerido: true, hecho: total === null, pendiente: total ?? "", dice: b.total.trim() ? "Revisa el total" : "Falta el total" },
    { id: "prendas", nombre: "Cuántas prendas", requerido: true, hecho: prendas === null, pendiente: prendas ?? "", dice: b.prendas.trim() ? "Revisa las prendas" : "Falta cuántas prendas" },
    {
      id: "pago",
      nombre: "Cómo se pagó",
      requerido: true,
      hecho: !sinMedio && pagado === null,
      pendiente: sinMedio ? "Elige cómo se pagó, o «Aún no»." : (pagado ?? ""),
      dice: sinMedio ? "Falta cómo se pagó" : "Revisa lo pagado",
    },
    { id: "bolsas", nombre: bolsas?.nombre ?? "La tienda y el sticker", requerido: true, hecho: bolsas === null, pendiente: bolsas?.pendiente ?? "", dice: bolsas?.dice ?? "" },
    { id: "tipo", nombre: "Qué papel dieron", requerido: true, hecho: b.tipo !== null, pendiente: "Elige qué papel dieron.", dice: "Falta qué papel dieron" },
    { ...campoFechaDelPapel(b.fecha, hoy), dice: "Revisa el día" },
    ...(r.esPersona ? [] : [{ id: "responsable", nombre: "Quién compró", requerido: true, hecho: r.listo, pendiente: r.motivo ?? "Elige quién compró.", dice: "Falta quién compró" }]),
  ];
}

/** Lo primero que falta de las bolsas: la tienda, un sticker, uno repetido o la suma. `null` si están completas. */
function problemaDeLasBolsas(b: BorradorDeCompra, usados: ReadonlyMap<number, UsoDeSticker>): { nombre: string; pendiente: string; dice: string } | null {
  if (b.bolsas.some((x) => x.tiendaId === null)) return { nombre: "A qué tienda va", pendiente: "Elige a qué tienda va.", dice: "Falta la tienda" };
  for (let i = 0; i < b.bolsas.length; i += 1) {
    const falta = problemaSticker(b.bolsas[i].sticker);
    if (falta) return { nombre: "El sticker", pendiente: falta, dice: b.bolsas[i].sticker.trim() ? "Revisa el sticker" : "Falta el sticker" };
    const repetido = stickerRepetido(b.bolsas, i, usados);
    if (repetido) return { nombre: "El sticker", pendiente: repetido, dice: "Cambia el sticker" };
  }
  if (b.bolsas.length < 2 || leerPrendas(b.prendas) === null || !((leerMontoPlata(b.total) ?? 0) > 0)) return null;
  const a = apunteDe(b, null, "");
  const suma = problemaReparto(a.tiendaIds, b.prendas, b.total, repartoVigente(a.tiendaIds, b.prendas, b.total, a.reparto));
  return suma ? { nombre: "Cuánto va a cada tienda", pendiente: suma, dice: "Las bolsas no suman" } : null;
}

/** Lo que dice el botón negro: lo primero que falta o, sin nada pendiente, lo que hace. */
export const verboDeAnotar = (campos: readonly CampoDeLaMesa[], hace = "Anotar la compra"): string => campos.find((c) => c.requerido && !c.hecho)?.dice ?? hace;

/** Cómo suman las bolsas contra el papel, para la línea de abajo. `null` con una sola bolsa o sin de qué sumar. */
export function sumaDeLasBolsas(b: BorradorDeCompra): { cuadra: boolean; texto: string } | null {
  const total = leerMontoPlata(b.total);
  const prendas = leerPrendas(b.prendas);
  if (b.bolsas.length < 2 || total === null || total <= 0 || prendas === null) return null;
  const a = apunteDe(b, null, "");
  const filas = Object.values(repartoVigente(a.tiendaIds, b.prendas, b.total, a.reparto));
  const p = filas.reduce((s, f) => s + (leerPrendas(f.prendas) ?? 0), 0);
  const m = Math.round(filas.reduce((s, f) => s + (leerMontoPlata(f.monto) ?? 0), 0) * 100) / 100;
  if (p !== prendas) return { cuadra: false, texto: `${p === 1 ? "Suma" : "Suman"} ${prendasDichas(p)} y el papel dice ${prendas}` };
  if (Math.abs(m - total) > 0.004) return { cuadra: false, texto: `Suman ${soles(m)} y el papel dice ${soles(total)}` };
  return { cuadra: true, texto: "Suman lo mismo que el papel" };
}

/** «S/ 32.00 cada una», bajo las prendas: un cero de más se nota ahí. */
export function costoDeCadaUna(total: string, prendas: string): string | null {
  const t = leerMontoPlata(total);
  const p = leerPrendas(prendas);
  return t !== null && t > 0 && p !== null ? `${soles(t / p)} cada una` : null;
}

/** Qué pasa con lo que no se pagó, junto a lo pagado: quién se lo paga al proveedor. `null` mientras falte el total o no se lea. */
export function loQueQuedaConElProveedor(total: string, pago: PagoCompra, proveedor: string | null): { texto: string; mal: boolean } | null {
  const t = leerMontoPlata(total);
  const p = pagadoDe(pago);
  if (t === null || t <= 0 || p === null) return null;
  const a = proveedor ? ` a ${proveedor}` : "";
  const queda = Math.round((t - p) * 100) / 100;
  if (queda < 0) return { texto: "Es más que el total del papel", mal: true };
  return { texto: queda === 0 ? `Pagado completo${a}` : `El área de Compras le paga ${soles(queda)}${a}`, mal: false };
}

// ---------- La plata, en vivo ----------

/** Lo que dice la cabecera mientras se anota: cuánto queda ahora o cuánto quedaría después de esta compra. Al corregir, lo que ya había pagado por ella
 *  (`yaPagado`) ya bajó de su plata: solo cuenta la diferencia. */
export function plataEnVivo(
  plata: Pick<MiPlata, "tiene">,
  borrador: Pick<BorradorDeCompra, "pago" | "pagadoPropio" | "total"> | null,
  voz: Voz,
  yaPagado = 0,
): { monto: string; frase: string; falta: boolean; queda: number } {
  // Un monto que no se lee o que es negativo no mueve su plata: el campo ya dice que hay que revisarlo.
  const pagado = borrador ? pagadoDe(pagoVigente(borrador)) : null;
  const sale = borrador ? Math.round(((pagado !== null && pagado >= 0 ? pagado : yaPagado) - yaPagado) * 100) / 100 : 0;
  const queda = Math.round((plata.tiene - sale) * 100) / 100;
  const dicho = (tuya: string, suya: string) => (voz.tuya ? tuya : suya);
  const frase =
    queda < 0
      ? sale > 0
        ? dicho("pondrías de tu bolsillo", "pondría de su bolsillo")
        : dicho("pusiste de tu bolsillo", "puso de su bolsillo")
      : sale !== 0
        ? `${dicho("te quedarán", "le quedarán")} después de esta compra`
        : `${dicho("te quedan", "le quedan")} para comprar`;
  return { monto: soles(Math.abs(queda)), frase, falta: queda < 0, queda };
}

// ---------- Lo anotado, a la izquierda ----------

/** «Trujillo, 0409»; con varias bolsas, «TRU, AQP, 2 bolsas»; si una ya se fue, solo la que falta: «Lima, 0413». Sin sticker (anotada prenda por
 *  prenda), solo la tienda. */
export function detalleEnLaMesa(f: Pick<FilaMovimiento, "tiendas" | "stickers">): string {
  const faltan = f.stickers.filter((s) => !s.salio);
  if (faltan.length > 0 && faltan.length < f.stickers.length) {
    return faltan.length === 1 ? `${faltan[0].tienda}, ${faltan[0].texto}` : `Faltan ${faltan.length} de ${f.stickers.length} bolsas`;
  }
  const tiendas = f.tiendas.length > 1 ? f.tiendas.map(siglaTienda).join(", ") : (f.tiendas[0] ?? "");
  if (f.stickers.length === 0) return tiendas;
  return [tiendas, f.stickers.length > 1 ? `${f.stickers.length} bolsas` : f.stickers[0].texto].filter(Boolean).join(", ");
}

export type DiaQueSalio = { fecha: string; nombre: string; filas: FilaMovimiento[]; prendas: number };

/** Lo que falta mandar va suelto y arriba; lo que ya salió se junta por día: la lista mide casi lo mismo con 8 compras que con 90. */
export function loAnotadoEnLaMesa(filas: readonly FilaMovimiento[], hoy: string): { porMandar: FilaMovimiento[]; yaSalio: DiaQueSalio[] } {
  const compras = filas.filter((f) => f.m.tipo === "compra");
  const dias = new Map<string, FilaMovimiento[]>();
  for (const f of compras.filter((x) => !x.faltaMandar)) {
    const dia = diaLima(f.m.creadoEn) ?? f.m.fecha.slice(0, 10);
    dias.set(dia, [...(dias.get(dia) ?? []), f]);
  }
  return {
    porMandar: compras.filter((f) => f.faltaMandar),
    yaSalio: [...dias].map(([fecha, suyas]) => ({ fecha, nombre: nombreDelDia(fecha, hoy).split(" de ")[0], filas: suyas, prendas: suyas.reduce((s, f) => s + f.prendas, 0) })),
  };
}

// ---------- Una compra ya anotada ----------

/** «Hoy, martes 29, 10:20»: cuándo se anotó. */
export function cuandoSeAnoto(creadoEn: string, hoy: string, hora: string | null): string {
  const fecha = diaLima(creadoEn);
  if (!fecha) return "";
  const corto = nombreDelDia(fecha, hoy);
  const dia = nombreDelDia(fecha, "2000-01-01").split(" de ")[0];
  const dicho = corto === "Hoy" || corto === "Ayer" ? `${corto}, ${dia.charAt(0).toLowerCase()}${dia.slice(1)}` : corto;
  return hora ? `${dicho}, ${hora}` : dicho;
}
