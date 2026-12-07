/**
 * Lo que comparten las tres pruebas del reparto entre proveedores (`proveedor_reparto.mjs`, `proveedor_prendas_origen.mjs` y
 * `proveedores_ventas_diarias.mjs`): la comprobación de que ejercitan la versión VIVA de sus funciones y no una vieja.
 *
 * EL PROBLEMA QUE CUIDA (2026-12-05). Las tres pegaban `20261026194000_proveedor_reparto_entre_proveedores.sql` al empezar su transacción (y dos de
 * ellas, además, `20261024231000…` o `20261026172000…`). Eso devolvía `fn_proveedor_reparto()` y las tres lecturas de proveedor
 * (`fn_proveedor_prendas_base`, `fn_proveedores_ventas_diarias`, `fn_proveedor_tallas_sedes`) a su cuerpo del 26 de octubre. Pero
 * `20261107202000_rendimiento_reparto_por_proveedor.sql` (ADR-0622) las había reescrito encima de `fn_proveedor_reparto_de`, el motor que usa
 * producción desde el 2026-11-07. `20261024231000` devolvía también `fn_proveedores_rendimiento()` a su versión sin ritmo (20261024234000). Las tres
 * pruebas daban verde sobre funciones que ya no corrían en ningún lado. Ahora no pegan nada: corren lo que deja la base (en el CI, todas las
 * migraciones), y esta comprobación lo demuestra en cada transacción.
 *
 * QUÉ PROMETE. `CHEQUEO_VERSION_VIVA` se corre al final de cada transacción de la prueba (lo agrega su `correr`) y escribe dos líneas:
 *   · `motor|ok` si `fn_proveedor_reparto_de` existe y las cuatro funciones que la usan desde ADR-0622 la llaman; si no, `motor|<las que no>`.
 *     Mira el cuerpo y no las filas: la versión vieja y la viva dan las mismas filas (ADR-0622 lo comprobó con md5), así que comparar resultados
 *     no dice cuál corrió. Se pone rojo si alguien vuelve a pegar una migración de antes de ADR-0622, o si la base local va atrás de main.
 *   · `huella|<md5>`: el de los cuerpos, la seguridad y los permisos de las ocho funciones del reparto y sus lecturas. `SQL_HUELLA` corrido fuera
 *     de toda transacción da la huella de la base; `revisarVersionViva` exige que cada transacción vea esa misma. Se pone rojo si una prueba
 *     redefine cualquiera de las ocho, aunque sea con un cuerpo que también llama al motor: volver a pegar `20261107202000` encima de un arreglo
 *     posterior (como `20261205150000`, PR #2105) lo deshace sin que `motor` lo note.
 *   Una transacción que tiene que fallar (la llave) corre el chequeo ANTES de lo que falla: si no llega a escribir sus dos líneas, la revisión
 *   también se pone roja. Así ninguna transacción de estas pruebas se queda sin decir qué versión corrió.
 *
 * NO PROMETE que la base tenga el último arreglo de main: eso lo asegura el CI, que arma la base con todas las migraciones. En local, la base
 * tiene que estar al día con main para que la huella sea la de producción.
 */

/** Las cuatro funciones que, desde ADR-0622, leen el reparto de su motor `fn_proveedor_reparto_de`. */
const LEEN_EL_MOTOR = [
  "retail.fn_proveedor_reparto()",
  "retail.fn_proveedor_prendas_base(uuid)",
  "retail.fn_proveedores_ventas_diarias(integer)",
  "retail.fn_proveedor_tallas_sedes(uuid)",
];

/** El motor y todo lo que estas pruebas leen encima de él: lo que no se puede redefinir dentro de una prueba. */
const DEL_REPARTO = [
  "retail.fn_proveedor_reparto_de(uuid,timestamptz)",
  ...LEEN_EL_MOTOR,
  "retail.fn_proveedor_prendas(uuid)",
  "retail.fn_proveedores_prendas()",
  "retail.fn_proveedores_rendimiento()",
];

const lista = (firmas) => `array[${firmas.map((f) => `'${f}'`).join(", ")}]`;

/** Una línea `motor|ok`, o `motor|` con las firmas que faltan o no llaman al motor. */
const SQL_MOTOR = `select 'motor|' || coalesce(string_agg(x.firma, ', ' order by x.firma) filter (where not x.bien), 'ok')
from (
  select t.firma,
         case when t.firma = 'retail.fn_proveedor_reparto_de(uuid,timestamptz)' then p.oid is not null
              else coalesce(position('retail.fn_proveedor_reparto_de(' in p.prosrc) > 0, false) end as bien
  from unnest(${lista(["retail.fn_proveedor_reparto_de(uuid,timestamptz)", ...LEEN_EL_MOTOR])}) as t(firma)
  left join pg_proc p on p.oid = to_regprocedure(t.firma)
) x;`;

/** Una línea `huella|<md5>` de las ocho funciones: cuerpo, si es security definer y sus permisos (una que falta cuenta como «falta»). */
export const SQL_HUELLA = `select 'huella|' || md5(string_agg(
  t.firma || '=' || coalesce(md5(p.prosrc) || ':' || p.prosecdef || ':' || coalesce(p.proacl::text, ''), 'falta'), ';' order by t.firma))
from unnest(${lista(DEL_REPARTO)}) as t(firma)
left join pg_proc p on p.oid = to_regprocedure(t.firma);`;

/** Lo que cada transacción corre al final (o antes de lo que tiene que fallar). */
export const CHEQUEO_VERSION_VIVA = `${SQL_MOTOR}\n${SQL_HUELLA}`;

const esDeVersion = (l) => l.startsWith("motor|") || l.startsWith("huella|");
const lineas = (texto, prefijo) => String(texto ?? "").split("\n").filter((l) => l.startsWith(prefijo));

/**
 * Separa lo que escribió el chequeo de lo que escribió la prueba: `salida` queda como si el chequeo no estuviera (las comprobaciones de siempre
 * leen lo mismo que antes) y `version` guarda sus líneas para `revisarVersionViva`.
 */
export function separarVersion(salida) {
  const todas = String(salida ?? "").split("\n");
  return { salida: todas.filter((l) => !esDeVersion(l)).join("\n").trim(), version: todas.filter(esDeVersion).join("\n") };
}

/** La huella de la base, de lo que devolvió `SQL_HUELLA` corrido fuera de toda transacción. */
export const huellaDe = (salida) => lineas(salida, "huella|")[0] ?? "huella|(no se pudo leer)";

/**
 * Revisa lo que escribió cada transacción (`versiones`: lo que `separarVersion` apartó de cada una, en orden): `motor` dice si corrió el motor de
 * ADR-0622 y `huella`, si corrió exactamente lo que deja la base. Cada una trae su detalle (qué transacción y qué escribió) para el mensaje.
 */
export function revisarVersionViva(huellaBase, versiones) {
  const malas = (prefijo, bien) =>
    versiones
      .map((v, i) => ({ n: i + 1, vistas: lineas(v, prefijo) }))
      .filter((c) => c.vistas.length === 0 || !c.vistas.every(bien))
      .map((c) => `transacción ${c.n} de ${versiones.length}: ${c.vistas.length ? c.vistas.join(" ") : "no llegó a escribir qué versión corrió"}`);
  const motor = malas("motor|", (l) => l === "motor|ok");
  const huella = malas("huella|", (l) => l === huellaBase);
  return {
    transacciones: versiones.length,
    motor: { ok: versiones.length > 0 && motor.length === 0, detalle: motor.join("\n") },
    huella: { ok: versiones.length > 0 && huella.length === 0, detalle: [`la base: ${huellaBase}`, ...huella].join("\n") },
  };
}
