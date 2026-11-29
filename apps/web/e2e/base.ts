// Lo que la pantalla escribió, leído en la base (ADR-0723). Una prueba de punta a punta que solo mira la pantalla no ve lo grave:
// un stock que ya no cuadra, una venta cuyos pagos no suman. Por eso cada camino del dinero pregunta aquí qué cambió.
//
// Habla con el Postgres del contenedor por `docker exec … psql`, como las pruebas de `scripts/pruebas/`. Lee como superusuario
// (RLS no le esconde filas) y escribe SOLO para preparar el punto de partida de una prueba, por las mismas funciones que usa el ERP.

import { execFileSync } from "node:child_process";
import { INVARIANTES, evaluar, fotoDe, nuevasContra } from "../../../scripts/chaos/invariantes.mjs";
import { CONTENEDOR, CUENTAS } from "./entorno";

/** Corre SQL en la base de las pruebas y devuelve lo que imprime `psql` (sin alinear, una fila por línea). */
export function psql(sql: string): string {
  return execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "supabase_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-At", "-f", "-"], {
    input: sql,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).trim();
}

/** Un texto como literal de SQL. Los valores de estas pruebas son constantes, pero un nombre con apóstrofo no rompe nada. */
export const literal = (texto: string) => `'${texto.replace(/'/g, "''")}'`;

/** Las filas de una consulta, como objetos. */
export function filas<T = Record<string, unknown>>(consulta: string): T[] {
  const salida = psql(`select row_to_json(x)::text from (${consulta.trim().replace(/;\s*$/, "")}) x;`);
  return salida ? salida.split("\n").map((linea) => JSON.parse(linea) as T) : [];
}

/** Un solo valor (la primera columna de la primera fila), o `null`. */
export function valor(consulta: string): string | null {
  const salida = psql(`${consulta.trim().replace(/;\s*$/, "")};`);
  return salida === "" ? null : salida.split("\n")[0];
}

/** Un número de la base. `null` y vacío cuentan como 0. */
export const numero = (consulta: string) => Number(valor(consulta) ?? 0);

/** SQL con la sesión de una cuenta, como lo hace el seed: las funciones del ERP leen `auth.uid()` de esta variable. */
export function como(cuenta: keyof typeof CUENTAS, sql: string): string {
  return psql(`begin; set local request.jwt.claim.sub = ${literal(CUENTAS[cuenta].authId)};\n${sql}\ncommit;`);
}

/** El id de una sede por su nombre exacto («Tienda Lima»). */
export function idDeSede(nombre: string): string {
  const id = valor(`select id from retail.ubicaciones where nombre = ${literal(nombre)}`);
  if (!id) throw new Error(`No hay una sede «${nombre}» en la base de las pruebas: ¿es la base del seed?`);
  return id;
}

/** El id de una variante por su SKU. */
export function idDeVariante(sku: string): string {
  const id = valor(`select id from retail.variantes where sku = ${literal(sku)}`);
  if (!id) throw new Error(`No hay una variante «${sku}» en la base de las pruebas: ¿es la base del seed?`);
  return id;
}

/** Las partes de una tienda que usan las pruebas (`sububicaciones.tipo`): el piso de venta y el almacén de la tienda. */
type Parte = "piso_venta" | "almacen_tienda";
const idDeParte = (sedeId: string, parte: Parte) =>
  `(select id from retail.sububicaciones where ubicacion_id = ${literal(sedeId)} and tipo = ${literal(parte)})`;

/** Cuántas unidades hay de una variante en una parte de una sede. */
export function stockEn(sedeId: string, varianteId: string, parte: Parte): number {
  return numero(
    `select coalesce(sum(cantidad), 0) from retail.stock
      where ubicacion_id = ${literal(sedeId)} and variante_id = ${literal(varianteId)} and sububicacion_id = ${idDeParte(sedeId, parte)}`,
  );
}

/** Cuántas unidades hay de una variante en toda la sede (el Taller no se parte en piso y almacén). */
export const stockTotal = (sedeId: string, varianteId: string) =>
  numero(`select coalesce(sum(cantidad), 0) from retail.stock where ubicacion_id = ${literal(sedeId)} and variante_id = ${literal(varianteId)}`);

/** Deja al menos `cuantas` unidades en el Taller, con «Ajustar stock» si faltan (como `asegurarEnAlmacen`, pero sin partes). */
export function asegurarEnTaller(tallerId: string, varianteId: string, cuantas: number) {
  const faltan = cuantas - stockTotal(tallerId, varianteId);
  if (faltan <= 0) return;
  como(
    "felipe",
    `select retail.ajustar_inventario(${literal(tallerId)}, null,
       jsonb_build_array(jsonb_build_object('variante_id', ${literal(varianteId)}, 'cantidad', ${faltan})), 'reposicion', '[]'::jsonb,
       false, 'Preparación de la prueba de punta a punta', gen_random_uuid());`,
  );
}

/**
 * Deja al menos `cuantas` unidades en el almacén de la tienda. Si faltan, las suma con «Ajustar stock» (`ajustar_inventario`,
 * motivo reposición): nunca se escribe en `stock` a mano. En el CI sobra el seed; en local, tras muchas corridas, se agota.
 */
export function asegurarEnAlmacen(sedeId: string, varianteId: string, cuantas: number) {
  const faltan = cuantas - stockEn(sedeId, varianteId, "almacen_tienda");
  if (faltan <= 0) return;
  como(
    "felipe",
    `select retail.ajustar_inventario(${literal(sedeId)}, ${idDeParte(sedeId, "almacen_tienda")},
       jsonb_build_array(jsonb_build_object('variante_id', ${literal(varianteId)}, 'cantidad', ${faltan})), 'reposicion', '[]'::jsonb,
       false, 'Preparación de la prueba de punta a punta', gen_random_uuid());`,
  );
}

/**
 * Deja al menos `cuantas` unidades en el piso de venta, bajándolas del almacén de la tienda con la misma función que usa
 * «Bajar al piso» (`mover_interno`): nunca se escribe en `stock` a mano. Es el punto de partida de una prueba, no la prueba.
 */
export function asegurarEnPiso(sedeId: string, varianteId: string, cuantas: number) {
  const faltan = cuantas - stockEn(sedeId, varianteId, "piso_venta");
  if (faltan <= 0) return;
  asegurarEnAlmacen(sedeId, varianteId, faltan);
  como(
    "felipe",
    `select retail.mover_interno(${literal(sedeId)}, ${literal(varianteId)}, ${faltan}, ${idDeParte(sedeId, "almacen_tienda")},
       ${idDeParte(sedeId, "piso_venta")}, 'Preparación de la prueba de punta a punta', gen_random_uuid());`,
  );
}

/**
 * Deja la sede con una serie de nota de crédito para boletas (empieza con B, como pide SUNAT). El seed no trae ninguna, y sin ella
 * una devolución de una venta con boleta aceptada queda registrada pero no se aprueba. La registra un líder en Facturación con
 * `registrar_serie_comprobante`; la prueba hace lo mismo, con la primera serie libre (una serie nunca se vuelve a usar).
 */
export function asegurarSerieDeNotaDeCredito(sedeId: string) {
  const activa = valor(
    `select serie from retail.series_comprobantes where ubicacion_id = ${literal(sedeId)} and tipo = 'nota_credito'
        and archivada_at is null and left(serie, 1) = 'B'`,
  );
  if (activa) return;
  const libre = valor(
    `select s from generate_series(1, 99) n, lpad(n::text, 2, '0') d, concat('BC', d) s
      where not exists (select 1 from retail.series_comprobantes where tipo = 'nota_credito' and serie = s) order by s limit 1`,
  );
  como("felipe", `select retail.registrar_serie_comprobante(${literal(sedeId)}, 'nota_credito', ${literal(libre ?? "BC99")}, 1);`);
}

/** La caja abierta de una sede, o `null`. */
export const cajaAbierta = (sedeId: string) =>
  valor(`select id from retail.cajas where ubicacion_id = ${literal(sedeId)} and estado = 'abierta' and not es_prueba order by abierta_en desc limit 1`);

/** Lo que la caja espera tener en efectivo ahora (`fn_calcular_esperado_caja`, la misma cuenta que muestra Caja). */
export const esperadoDeCaja = (cajaId: string) => numero(`select esperado from retail.fn_calcular_esperado_caja(${literal(cajaId)})`);

/** Deja la caja de la sede abierta: si no hay, la abre con lo que quedó en el cajón al último cierre (así no hay diferencia). */
export function asegurarCajaAbierta(sedeId: string): string {
  const abierta = cajaAbierta(sedeId);
  if (abierta) return abierta;
  const fondo = numero(
    `select coalesce((select monto_fondo from retail.cajas where ubicacion_id = ${literal(sedeId)} and estado = 'cerrada' and not es_prueba
                       order by cerrada_en desc limit 1), 0)`,
  );
  como("felipe", `select retail.abrir_caja(${literal(sedeId)}, ${fondo}, null);`);
  const id = cajaAbierta(sedeId);
  if (!id) throw new Error("La caja no quedó abierta después de abrirla para la prueba.");
  return id;
}

/** Los ids de una tabla que cumplen un filtro: con dos fotos (antes y después) se sabe exactamente qué filas nacieron. */
export const ids = (tabla: string, donde: string) => new Set(filas<{ id: string }>(`select id from retail.${tabla} where ${donde}`).map((f) => f.id));

/** Las filas que están en `despues` y no estaban en `antes`. */
export const nacieron = (antes: Set<string>, despues: Set<string>) => [...despues].filter((id) => !antes.has(id));

// ── Las invariantes de /chaos ─────────────────────────────────────────────────────────────────────────────────────────────────
// Las mismas 30 consultas que usa `/chaos` (`scripts/chaos/invariantes.mjs`): estados que el negocio declara imposibles y que
// la base no impide sola (stock contra movimientos, venta contra pagos, caja, comprobantes). Una prueba saca la foto antes y,
// después de su camino, exige que no haya NINGUNA violación nueva. Las que ya traía la base no cuentan.

type Resultado = ReturnType<typeof evaluar> & { id: string };
const evaluarTodas = (): Resultado[] => INVARIANTES.map((inv) => ({ id: inv.id, ...evaluar(inv, psql) }));

/** La foto de las violaciones que ya hay. */
export const fotoDeInvariantes = () => fotoDe(evaluarTodas());

/** Las violaciones nuevas desde la foto, en una línea cada una (vacío = ninguna). Una consulta que no pudo correr también se dice. */
export function invariantesNuevas(foto: ReturnType<typeof fotoDe>): string[] {
  const revisadas: Resultado[] = nuevasContra(foto, evaluarTodas());
  return revisadas
    .filter((r) => r.estado !== "limpia")
    .map((r) => {
      const inv = INVARIANTES.find((i) => i.id === r.id);
      return r.estado === "error" ? `${r.id} no se pudo mirar: ${r.mensaje}` : `${r.id} (${inv?.nombre ?? "sin nombre"}): ${r.filas.length} nueva(s)`;
    });
}
