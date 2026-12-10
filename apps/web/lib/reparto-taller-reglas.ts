// La propuesta del reparto del Taller (ADR-0738, corte 7a; Felipe 2026-12-08: «Sistema propone, sede confirma»). El Taller ofrece un modelo de
// su almacén y el sistema propone cuánto de cada talla y color le toca a cada tienda; la tienda lo pide entero, menos o nada. Las reglas son
// las del primer reparto de ADR-0730 (decisiones 9 a 13), que hasta hoy no se habían construido:
//   - se queda alrededor del 30 % en el almacén del Taller como reserva (decisión 11), redondeado hacia abajo: con 1 a 3 prendas no queda nada;
//   - la cantidad por tienda sigue a lo que vende cada una de la categoría del modelo en los últimos 30 días (decisiones 10 y 13);
//   - entra una tienda que vendió al menos el 10 % de esa categoría (decisión 9: Trujillo y Arequipa venden el 69 % y el 29 %; Lima, el 2 %, no
//     entra en la primera tanda: decisión 14). Con menos de 10 ventas de la categoría entre todas (la muestra mínima de ADR-0214: una cifra con
//     poca muestra no es una cifra) o una familia fuera de los motores (ADR-0377), todas por igual;
//   - al menos 1 por talla y color a cada tienda, si alcanza (decisión 10);
//   - una orden de reposición ya sabe a qué tienda va (decisión 7): todo a esa tienda, sin reserva.
// La base pone los límites (nunca más de lo libre: `ofrecer_a_las_sedes`); esta regla solo propone. Sin azar: lo mismo da lo mismo.

import { MUESTRA_MINIMA } from "./calidad-reglas";

export const RESERVA_DEL_TALLER = 0.3;
export const PARTE_MINIMA_DE_UNA_TIENDA = 0.1;

export type VarianteDelReparto = { varianteId: string; talla: string | null; color: string | null; colorHex: string | null; libre: number };
export type SedeDelReparto = {
  sedeId: string;
  nombre: string;
  /** Lo que vendió de la categoría en 30 días; `null` si la categoría no cuenta para los motores. */
  vendidas: number | null;
  /** Su última oferta de este modelo (sin las retiradas). */
  oferta: { id: string; estado: "ofrecida" | "pedida" | "declinada"; propuesta: number; pedida: number | null; ofrecidaEn: string } | null;
};
export type RepartoDelTaller = { categoriaEntraAMotores: boolean; variantes: VarianteDelReparto[]; sedes: SedeDelReparto[] };

export type LineaPropuesta = { varianteId: string; cantidad: number };
export type PropuestaDeSede = { sedeId: string; nombre: string; lineas: LineaPropuesta[]; total: number };
export type Propuesta = { sedes: PropuestaDeSede[]; reserva: number; libre: number };

/** Las tiendas que entran y su parte (suman 1). */
export function partesDeLasTiendas(sedes: readonly SedeDelReparto[], destinoUnico: string | null): { sedeId: string; nombre: string; parte: number }[] {
  if (destinoUnico) {
    const s = sedes.find((x) => x.sedeId === destinoUnico);
    return s ? [{ sedeId: s.sedeId, nombre: s.nombre, parte: 1 }] : [];
  }
  const total = sedes.reduce((a, s) => a + Math.max(s.vendidas ?? 0, 0), 0);
  if (total < MUESTRA_MINIMA) return sedes.map((s) => ({ sedeId: s.sedeId, nombre: s.nombre, parte: 1 / sedes.length }));
  const entran = sedes.filter((s) => Math.max(s.vendidas ?? 0, 0) / total >= PARTE_MINIMA_DE_UNA_TIENDA);
  const suma = entran.reduce((a, s) => a + (s.vendidas ?? 0), 0);
  return entran
    .map((s) => ({ sedeId: s.sedeId, nombre: s.nombre, parte: (s.vendidas ?? 0) / suma }))
    .sort((a, b) => b.parte - a.parte || a.nombre.localeCompare(b.nombre, "es"));
}

/** Reparte `n` prendas entre las tiendas según su parte: al menos 1 a cada una si alcanza, el resto por la parte, y lo que sobra del redondeo a la
 *  que más se le acercaba (restos mayores). Las tiendas vienen de la que más vende a la que menos. Un empate (la misma parte, el mismo resto) se
 *  rota con `turno` (el número de la talla): si no, la prenda impar de cada talla iría siempre a la misma tienda. */
export function repartirUnaTalla(n: number, partes: readonly { parte: number }[], turno = 0): number[] {
  const k = partes.length;
  if (n <= 0 || k === 0) return partes.map(() => 0);
  // El orden de preferencia: más parte primero; en un empate, empieza la tienda que le toca en esta talla.
  const rango = (i: number) => (i - (turno % k) + k) % k;
  const orden = partes.map((_, i) => i).sort((a, b) => partes[b].parte - partes[a].parte || rango(a) - rango(b));
  if (n <= k) {
    const salida = partes.map(() => 0);
    for (const i of orden.slice(0, n)) salida[i] = 1;
    return salida;
  }
  const ideal = partes.map((p) => p.parte * n);
  const base = ideal.map((x) => Math.max(1, Math.floor(x)));
  let suma = base.reduce((a, b) => a + b, 0);
  // El mínimo de 1 pudo pasarse de `n`: se quita a la que más tiene por encima de 1.
  while (suma > n) {
    let i = -1;
    for (const j of orden) if (base[j] > 1 && (i < 0 || base[j] > base[i])) i = j;
    base[i]--;
    suma--;
  }
  while (suma < n) {
    let i = orden[0];
    for (const j of orden) if (ideal[j] - base[j] > ideal[i] - base[i] + 1e-9) i = j;
    base[i]++;
    suma++;
  }
  return base;
}

/** La propuesta del reparto. `destinoUnico`: la tienda de una orden de reposición (todo va ahí, sin reserva). */
export function propuestaDeReparto(r: RepartoDelTaller, destinoUnico: string | null = null): Propuesta {
  const partes = partesDeLasTiendas(r.sedes, destinoUnico);
  const porSede = new Map(partes.map((p) => [p.sedeId, { sedeId: p.sedeId, nombre: p.nombre, lineas: [] as LineaPropuesta[], total: 0 }]));
  let reserva = 0;
  let libre = 0;
  r.variantes.forEach((v, turno) => {
    const deEsta = Math.max(v.libre, 0);
    libre += deEsta;
    const guarda = destinoUnico ? 0 : Math.floor(deEsta * RESERVA_DEL_TALLER);
    reserva += guarda;
    repartirUnaTalla(deEsta - guarda, partes, turno).forEach((cantidad, i) => {
      if (cantidad <= 0) return;
      const s = porSede.get(partes[i].sedeId)!;
      s.lineas.push({ varianteId: v.varianteId, cantidad });
      s.total += cantidad;
    });
  });
  return { sedes: [...porSede.values()].filter((s) => s.total > 0), reserva, libre };
}

/** Lo que dice la fila de una tienda en la tarjeta del Taller. */
export function estadoDeLaOferta(o: SedeDelReparto["oferta"]): string | null {
  if (!o) return null;
  if (o.estado === "ofrecida") return `Por responder (${o.propuesta})`;
  if (o.estado === "declinada") return "No, gracias";
  return o.pedida === o.propuesta ? `Pidió ${o.propuesta}` : `Pidió ${o.pedida ?? 0} de ${o.propuesta}`;
}

/** Leer la respuesta de `fn_reparto_del_taller`; `null` si no se entiende. */
export function leerRepartoDelTaller(crudo: unknown): RepartoDelTaller | null {
  if (!crudo || typeof crudo !== "object") return null;
  const r = crudo as Record<string, unknown>;
  if (!Array.isArray(r.variantes) || !Array.isArray(r.sedes)) return null;
  const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  return {
    categoriaEntraAMotores: r.categoria_entra_a_motores !== false,
    variantes: (r.variantes as Record<string, unknown>[]).map((v) => ({
      varianteId: String(v.variante_id),
      talla: (v.talla as string | null) ?? null,
      color: (v.color as string | null) ?? null,
      colorHex: (v.color_hex as string | null) ?? null,
      libre: num(v.libre),
    })),
    sedes: (r.sedes as Record<string, unknown>[]).map((s) => {
      const o = s.oferta as Record<string, unknown> | null;
      return {
        sedeId: String(s.sede_id),
        nombre: String(s.nombre),
        vendidas: s.vendidas === null || s.vendidas === undefined ? null : num(s.vendidas),
        oferta: o
          ? {
              id: String(o.id),
              estado: o.estado as "ofrecida" | "pedida" | "declinada",
              propuesta: num(o.propuesta),
              pedida: o.pedida === null || o.pedida === undefined ? null : num(o.pedida),
              ofrecidaEn: String(o.ofrecida_en),
            }
          : null,
      };
    }),
  };
}

// ---------- Las RPC y lo que ve la tienda ----------
export const RPC_REPARTO_DEL_TALLER = "fn_reparto_del_taller";
export const RPC_OFRECER_A_LAS_SEDES = "ofrecer_a_las_sedes";
export const RPC_OFERTAS_DE_LA_SEDE = "fn_ofertas_taller_de_la_sede";
export const RPC_RESPONDER_OFERTA = "responder_oferta_taller";

export type LineaOfertada = { varianteId: string; talla: string | null; color: string | null; colorHex: string | null; propuesta: number };
export type OfertaDeLaSede = {
  id: string;
  ofrecidaEn: string;
  taller: string;
  productoId: string;
  referencia: string;
  categoria: { nombre: string; prefijo: string | null; familia: string | null } | null;
  lineas: LineaOfertada[];
  total: number;
};

/** Leer la respuesta de `fn_ofertas_taller_de_la_sede`; `null` si no se entiende. */
export function leerOfertasDeLaSede(crudo: unknown): OfertaDeLaSede[] | null {
  if (!Array.isArray(crudo)) return null;
  return (crudo as Record<string, unknown>[]).map((o) => {
    const lineas = Array.isArray(o.lineas)
      ? (o.lineas as Record<string, unknown>[]).map((l) => ({
          varianteId: String(l.variante_id),
          talla: (l.talla as string | null) ?? null,
          color: (l.color as string | null) ?? null,
          colorHex: (l.color_hex as string | null) ?? null,
          propuesta: Number(l.propuesta) || 0,
        }))
      : [];
    const c = o.categoria as Record<string, unknown> | null;
    return {
      id: String(o.id),
      ofrecidaEn: String(o.ofrecida_en),
      taller: String(o.taller ?? "El Taller"),
      productoId: String(o.producto_id),
      referencia: String(o.referencia ?? ""),
      categoria: c ? { nombre: String(c.nombre ?? ""), prefijo: (c.prefijo as string | null) ?? null, familia: (c.familia as string | null) ?? null } : null,
      lineas,
      total: lineas.reduce((a, l) => a + l.propuesta, 0),
    };
  });
}

/** Lo que dice el botón de la tienda. */
export function textoPedir(total: number): string {
  return `Pedir ${total}`;
}

/** Lo que viaja a `ofrecer_a_las_sedes`. */
export function ofertasParaLaBase(p: Propuesta): { sede_id: string; lineas: { variante_id: string; cantidad: number }[] }[] {
  return p.sedes.map((s) => ({ sede_id: s.sedeId, lineas: s.lineas.map((l) => ({ variante_id: l.varianteId, cantidad: l.cantidad })) }));
}

/** Lo que la base dice que quedó, frente a lo que esta hoja pidió: «pedida» si se pidió, «declinada» si se dijo que no; lo otro es que ya estaba respondida. */
export function estadoDeLaRespuesta(estado: string | null, pidio: boolean): "como-se-pidio" | "ya-respondida" {
  if (estado === null) return "como-se-pidio";
  return (pidio ? estado === "pedida" : estado === "declinada") ? "como-se-pidio" : "ya-respondida";
}
