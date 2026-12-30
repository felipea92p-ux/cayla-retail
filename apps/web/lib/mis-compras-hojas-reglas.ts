import { textoSticker } from "./compra-bolsas-reglas";
import { nombreCortoTienda, nombreSinSociedad } from "./compra-rapida-reglas";
import { soles } from "./compras-reglas";
import type { CuentaOpcion } from "./fondos-reglas";
import { diaLima, horaLima } from "./fechas-lima";
import type { CampoDeGuia } from "./guia-campos";
import { listaDicha } from "./lista-dicha";
import { marcasDichas, type MarcasDeCompras } from "./marcas-de-compras-reglas";
import { faltaCuentaDeLaDevolucion, nombreDelDia, puedeCerrarLaRonda, resumenRonda, siglaTienda, type DecisionCierre, type EntradaHistorial, type MiPlata } from "./mi-plata-reglas";
import { bolsasPorSalir, montoSolo, prendasDichas, vos, type PorSalir, type Voz } from "./mis-compras-portada-reglas";
import { diasSinAbrir, prendasQueFaltaron, prendasQueSobraron, type EnvioMio, type EnvioSalido } from "./mis-envios-reglas";

// Las hojas de Mis compras (ADR-0782, parte 4, maqueta docs/maquetas/mis-compras-mesa-2026-12/): mandar a las tiendas, un envío, cerrar la ronda, «Me
// dieron plata» y «Otro gasto». Aquí se decide qué dicen: el botón negro nombra lo primero que falta, y las cifras salen de las reglas de siempre
// (`resumenRonda`, `bolsasPorSalir`), sin cuentas nuevas. Sin Supabase.

const contar = (n: number, uno: string, varios: string): string => `${n.toLocaleString("en-US")} ${n === 1 ? uno : varios}`;
const redondear = (n: number): number => Math.round(n * 100) / 100;
export const fardosDichos = (n: number): string => contar(n, "fardo", "fardos");

// ---------- Mandar a las tiendas ----------

export type TiendaPorMandar = {
  tiendaId: string;
  tienda: string;
  unidades: number;
  /** «34 prendas en 3 bolsas»; lo anotado prenda por prenda no tiene bolsa que contar: «8 prendas de 2 compras». */
  lleva: string;
  bolsas: PorSalir[];
};

export function tiendasPorMandar(porMandar: MiPlata["porMandar"], marcas: MarcasDeCompras = new Map()): TiendaPorMandar[] {
  return porMandar
    .filter((t) => t.unidades > 0)
    .map((t) => {
      const bolsas = bolsasPorSalir([t], marcas);
      const conSticker = bolsas.length > 0 && bolsas.every((b) => b.sticker !== null);
      const de = conSticker ? ` en ${contar(bolsas.length, "bolsa", "bolsas")}` : ` de ${contar(new Set(bolsas.map((b) => b.papelId)).size, "compra", "compras")}`;
      return { tiendaId: t.tiendaId, tienda: nombreCortoTienda(t.tienda), unidades: t.unidades, lleva: `${prendasDichas(t.unidades)}${bolsas.length > 0 ? de : ""}`, bolsas };
    });
}

/** Las etiquetas que se ven en la tarjeta de cada tienda: hasta seis, todas; con más, cinco y «y 4 más». */
export function etiquetasDeLaTienda<T>(bolsas: readonly T[]): { ver: T[]; mas: number } {
  return bolsas.length > 6 ? { ver: bolsas.slice(0, 5), mas: bolsas.length - 5 } : { ver: [...bolsas], mas: 0 };
}

export function verboDeMandar(van: readonly Pick<TiendaPorMandar, "unidades">[]): string {
  const n = van.reduce((s, t) => s + t.unidades, 0);
  return n > 0 ? `Mandar ${prendasDichas(n)}` : "Elige una tienda";
}

/** El título y la bajada de lo que acaba de salir. */
export function tituloDeLoQueSalio(envios: readonly Pick<EnvioSalido, "destino" | "fardos">[]): { titulo: string; bajada: string } {
  if (envios.length === 1) {
    const [e] = envios;
    return { titulo: `Salió a ${nombreCortoTienda(e.destino)}`, bajada: e.fardos > 1 ? "Escribe este código en cada fardo" : "Escribe este código en el fardo" };
  }
  return { titulo: `Salieron ${envios.length} envíos`, bajada: "En cada fardo escribe el código de su tienda" };
}

// ---------- Un envío ----------

/** «Hoy, 09:48», «Miércoles 23 de diciembre, 17:15»: en hora de Lima. Ilegible: nada. */
export function cuandoFue(instante: string | null, hoy: string): string {
  const dia = instante ? diaLima(instante) : null;
  if (!instante || !dia) return "";
  const hora = horaLima(instante);
  return hora ? `${nombreDelDia(dia, hoy)}, ${hora}` : nombreDelDia(dia, hoy);
}

/** Bajo el nombre de la tienda: «26 prendas en 1 fardo, ronda RC-000010». */
export function resumenDelEnvio(e: Pick<EnvioMio, "prendas" | "fardos" | "ronda">): string {
  return `${prendasDichas(e.prendas)} en ${fardosDichos(e.fardos)}${e.ronda ? `, ronda ${e.ronda}` : ""}`;
}

export type PasoDelEnvio = { clave: string; titulo: string; detalle: string; hecho: boolean };

/** La historia de un envío: salió, la tienda lo cuenta, recibido. Lo que todavía no pasa se dice como tal. */
export function pasosDelEnvio(e: EnvioMio, hoy: string, anotadoPor: string | null = null): PasoDelEnvio[] {
  const salio = { clave: "salio", titulo: "Salió", detalle: [cuandoFue(e.salioEn, hoy), anotadoPor ? `lo anotó ${anotadoPor}` : null].filter(Boolean).join(", "), hecho: true };
  if (e.estado === "anulado") {
    const cuando = cuandoFue(e.anuladoEn, hoy);
    return [
      salio,
      { clave: "anulado", titulo: "Anulado", detalle: [cuando, e.motivoAnulacion].filter(Boolean).join(": ") || "Se anuló", hecho: true },
      { clave: "vuelve", titulo: "Lo que llevaba", detalle: "Volvió a «Falta mandar»", hecho: true },
    ];
  }
  const cuenta =
    e.estado === "en_camino"
      ? { titulo: "La tienda lo cuenta", detalle: "Todavía no lo abre", hecho: false }
      : e.estado === "abierto"
        ? { titulo: "La tienda lo está contando", detalle: `Van ${e.contadas} de ${e.prendas}`, hecho: true }
        : { titulo: "La tienda lo contó", detalle: `Contaron ${e.contadas} de ${e.prendas}`, hecho: true };
  const recibido = e.estado === "cerrado";
  return [
    salio,
    { clave: "cuenta", ...cuenta },
    { clave: "recibido", titulo: "Recibido", detalle: recibido ? [cuandoFue(e.cerradoEn, hoy), e.cerradoPor ? `por ${e.cerradoPor}` : null].filter(Boolean).join(" ") || "Ya está en la tienda" : "Todavía no", hecho: recibido },
  ];
}

/** El aviso ámbar de un envío: nadie lo abrió hace días, o la tienda contó otra cantidad. Nada más: no inventa culpables. */
export function avisoDelEnvio(e: EnvioMio, hoy: string): { titulo: string; texto: string } | null {
  const dias = diasSinAbrir(e, hoy);
  if (dias !== null) {
    return { titulo: `Salió hace ${dias} días y nadie lo abrió`, texto: `Avísale a ${nombreCortoTienda(e.destino)} el código: lo busca en Recibir.` };
  }
  const faltaron = prendasQueFaltaron(e);
  const sobraron = prendasQueSobraron(e);
  if (faltaron === 0 && sobraron === 0) return null;
  const falto = faltaron > 0 ? `${faltaron === 1 ? "Faltó" : "Faltaron"} ${faltaron}` : null;
  const sobro = sobraron > 0 ? `${falto ? "llegaron" : "Llegaron"} ${sobraron} de más` : null;
  return { titulo: `La tienda contó ${e.contadas} de ${e.prendas}`, texto: `${[falto, sobro].filter(Boolean).join(" y ")}. El área de Compras lo revisa con el proveedor.` };
}

export type LoQueLleva = { clave: string; sigla: string; sticker: string | null; titulo: string; detalle: string | null; cantidad: number };

/**
 * Lo que lleva un envío: cada bolsa con su sticker, su marca y quién la vendió (se cruza con las compras que llegaron) y, de una compra anotada
 * prenda por prenda, cada prenda con su nombre. Una bolsa de una compra que ya no está entre las que llegaron conserva su número.
 */
export function loQueLlevaElEnvio(e: Pick<EnvioMio, "numero" | "destino" | "lineas">, compras: MiPlata["compras"], marcas: MarcasDeCompras = new Map()): LoQueLleva[] {
  const deBolsa = new Map(compras.flatMap((c) => c.bolsas.filter((b) => b.envio === e.numero).map((b) => [textoSticker(b.sticker), { c, b }] as const)));
  return e.lineas.map((l, i): LoQueLleva => {
    const base = { clave: `${l.nombre}-${i}`, sigla: siglaTienda(e.destino), cantidad: l.cantidad };
    const sticker = /^Bolsa (\d+)$/.exec(l.nombre)?.[1] ?? null;
    if (sticker === null) return { ...base, sticker: null, titulo: l.nombre, detalle: null };
    const hallada = deBolsa.get(sticker);
    if (!hallada) return { ...base, sticker, titulo: l.nombre, detalle: null };
    const proveedor = nombreSinSociedad(hallada.c.proveedor);
    const marca = hallada.b.marca ?? marcasDichas(marcas.get(hallada.c.id));
    return { ...base, sticker, titulo: marca ?? proveedor, detalle: marca && marca !== proveedor ? proveedor : null };
  });
}

// ---------- Cerrar la ronda ----------

export type RenglonDelCuaderno = { clave: string; rotulo: string; detalle: string | null; monto: string };

/** Un cero no suma ni resta: va sin signo. */
const conSigno = (signo: "+" | "−", n: number): string => (Math.abs(n) < 0.005 ? montoSolo(0) : `${signo}${montoSolo(n)}`);

/** La cuenta de la ronda como un cuaderno: con cuánto la abrió, lo que entró, lo que salió y lo que queda. */
export function cuadernoDelCierre(plata: Pick<MiPlata, "tiene" | "ronda">, voz: Voz): { renglones: RenglonDelCuaderno[]; total: { rotulo: string; monto: string } } {
  const d = resumenRonda(plata);
  return {
    renglones: [
      ...(Math.abs(d.antes) >= 0.005
        ? [
            d.antes > 0
              ? { clave: "antes", rotulo: vos(voz, "Tenías al abrirla", "Tenía al abrirla"), detalle: null, monto: montoSolo(d.antes) }
              : { clave: "antes", rotulo: vos(voz, "Te debían al abrirla", "Le debían al abrirla"), detalle: null, monto: `−${montoSolo(-d.antes)}` },
          ]
        : []),
      { clave: "dieron", rotulo: vos(voz, "Te dieron", "Le dieron"), detalle: null, monto: conSigno("+", d.dieron) },
      { clave: "pago", rotulo: vos(voz, "Pagaste", "Pagó"), detalle: contar(d.compras, "compra", "compras"), monto: conSigno("−", d.compraste) },
      { clave: "gastos", rotulo: "Otros gastos", detalle: null, monto: conSigno("−", d.gastaste) },
    ],
    total: { rotulo: d.queda < -0.004 ? vos(voz, "Pusiste de tu bolsillo", "Puso de su bolsillo") : vos(voz, "Te queda", "Le queda"), monto: soles(Math.abs(d.queda)) },
  };
}

/** Lo que falta pagar a los proveedores de esta ronda. `null` si no falta nada, o si no llegaron todas sus compras: antes que una cifra a medias, nada. */
export function faltaPagarDeLaRonda(plata: Pick<MiPlata, "ronda" | "compras">, voz: Voz): string | null {
  const abierta = plata.ronda.abierta;
  const suyas = abierta ? plata.compras.filter((c) => c.rondaId === abierta.id) : [];
  if (!abierta || suyas.length !== abierta.compras) return null;
  const debe = redondear(suyas.reduce((s, c) => s + Math.max(0, c.monto - c.pagado), 0));
  return debe > 0 ? `Falta pagar ${soles(debe)} a proveedores. Los paga el área de Compras, no salen de ${vos(voz, "tu", "su")} plata.` : null;
}

/** «En esta ronda salieron 4 envíos: 2 a Trujillo, 1 a Arequipa y 1 a Lima.» Sin envíos vivos, nada. */
export function enviosDeLaRondaDichos(envios: readonly EnvioMio[]): string | null {
  const vivos = envios.filter((e) => e.estado !== "anulado");
  if (vivos.length === 0) return null;
  const por = new Map<string, number>();
  for (const e of vivos) por.set(nombreCortoTienda(e.destino), (por.get(nombreCortoTienda(e.destino)) ?? 0) + 1);
  if (vivos.length === 1) return `En esta ronda salió un envío a ${[...por.keys()][0]}.`;
  if (por.size === 1) return `En esta ronda salieron ${vivos.length} envíos a ${[...por.keys()][0]}.`;
  return `En esta ronda salieron ${vivos.length} envíos: ${listaDicha([...por].map(([t, n]) => `${n} a ${t}`))}.`;
}

/** Los campos del cierre: solo hay algo que elegir si queda plata y ya no falta mandar nada. */
export function camposCierre(
  v: { decision: DecisionCierre | null; cuentaId: string | null },
  plata: Pick<MiPlata, "tiene" | "porMandar">,
  cuentas: readonly CuentaOpcion[],
): CampoDeGuia[] {
  if (plata.tiene <= 0 || !puedeCerrarLaRonda(plata.porMandar)) return [];
  return [
    { id: "decision", nombre: "Qué haces con lo que te queda", requerido: true, hecho: v.decision !== null, pendiente: "Elige qué haces con lo que te queda." },
    ...(v.decision === "devuelve" && cuentas.length > 0
      ? [{ id: "cuenta", nombre: "A qué cuenta", requerido: true, hecho: !faltaCuentaDeLaDevolucion(v.decision, cuentas, v.cuentaId), pendiente: "Elige a qué cuenta de CAYLA lo devuelves." }]
      : []),
  ];
}

/** La cuenta de una ronda cerrada: lo que pagó en compras y en otros gastos. */
export function deLaRonda(e: Extract<EntradaHistorial, { tipo: "ronda" }>): { renglones: RenglonDelCuaderno[] } {
  const de = (tipo: "compra" | "gasto") => e.movimientos.filter((m) => m.tipo === tipo);
  const suma = (tipo: "compra" | "gasto") => `−${montoSolo(de(tipo).reduce((s, m) => s + m.valor, 0))}`;
  return {
    renglones: [
      { clave: "compras", rotulo: "Compras", detalle: contar(de("compra").length, "compra", "compras"), monto: suma("compra") },
      ...(de("gasto").length > 0 ? [{ clave: "gastos", rotulo: "Otros gastos", detalle: contar(de("gasto").length, "gasto", "gastos"), monto: suma("gasto") }] : []),
    ],
  };
}

// ---------- El botón negro dice lo primero que falta ----------

function verbo(campos: readonly CampoDeGuia[], falta: Record<string, string>, listo: string): string {
  const primero = campos.find((c) => c.requerido && !c.hecho);
  return primero ? (falta[primero.id] ?? primero.pendiente) : listo;
}

export const verboDeCierre = (campos: readonly CampoDeGuia[]): string => verbo(campos, { decision: "Elige una de las dos", cuenta: "Falta la cuenta" }, "Cerrar la ronda");

const faltaElMonto = (monto: string): string => (monto.trim() === "" ? "Falta cuánto" : "Revisa el monto");

/** «Falta cómo se dio», «Falta cuánto», «Falta de dónde salió» o, con todo, lo que hace. */
export const verboDePlata = (campos: readonly CampoDeGuia[], monto: string, listo: string): string =>
  verbo(campos, { medio: "Falta cómo se dio", monto: faltaElMonto(monto), banco: "Falta de qué banco salió", origen: "Falta de dónde salió", dia: "Revisa el día", responsable: "Falta quién anota" }, listo);

export const verboDeGasto = (campos: readonly CampoDeGuia[], monto: string, listo: string): string =>
  verbo(campos, { concepto: "Elige en qué fue el gasto", nota: "Escribe qué fue", monto: faltaElMonto(monto), ruc: "Revisa el RUC" }, listo);
