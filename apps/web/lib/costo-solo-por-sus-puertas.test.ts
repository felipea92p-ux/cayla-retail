import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
// El escáner es la ÚNICA definición de «escribir variantes.costo»: la prueba lo importa en vez de copiarlo, como
// `lib/antes-de-declarar.test.ts` con el suyo. También corre a mano: `pnpm migraciones:costo-solo-por-sus-puertas`.
import { LEGADO, PERMITIDAS, cuentaPorArchivo, escrituras, migracionesQueEscribenElCosto } from "../../../scripts/migraciones/costo-solo-por-sus-puertas.mjs";

// REGLA (2026-12-04, ADR-0735, a raíz de la auditoría de ADR-0067): `variantes.costo` es la caché del último `costo_resultante` de
// `costo_historial`, como `stock` lo es de `movimientos`. Lo escriben solo las puertas que dejan su rastro (PERMITIDAS). El 2026-11-04
// `corregir_salida` agregó su propio `update` y durante un mes el Balance leyó un costo que ya no era el real: ninguna prueba lo miraba.
// Lo que ya existía el 2026-12-04 queda en LEGADO, con su cuenta exacta: solo se ajusta con una auditoría nueva, nunca para dejar pasar un archivo nuevo.

const DIR = new URL("../../../supabase/migrations/", import.meta.url);
const NOMBRES = readdirSync(DIR).filter((n) => n.endsWith(".sql")).sort();
const TODAS: [string, string][] = NOMBRES.map((n) => [n, readFileSync(new URL(n, DIR), "utf8")]);

type Escritura = { linea: number; funcion: string };
const donde = (sql: string) => (escrituras(sql) as Escritura[]).map((e) => e.funcion);
const enFuncion = (nombre: string, cuerpo: string) => `create or replace function retail.${nombre}() returns void language plpgsql as $$\nbegin\n${cuerpo}\nend;\n$$;`;
const malas = (sql: string, archivo = "20271231000000_nueva.sql") => migracionesQueEscribenElCosto([[archivo, sql]]) as { archivo: string; escrituras: Escritura[]; legado: number }[];

describe("variantes.costo solo se escribe por sus puertas", () => {
  it("las migraciones de hoy cumplen: ninguna escritura nueva fuera de una función permitida", () => {
    const rojas = migracionesQueEscribenElCosto(TODAS) as { archivo: string; escrituras: Escritura[] }[];
    expect(rojas.map((r) => `${r.archivo}: ${r.escrituras.map((e) => `línea ${e.linea} en ${e.funcion}`).join(", ")}`)).toEqual([]);
  });

  it("el legado es exacto y no se pudre: cada archivo existe y tiene las escrituras que dice", () => {
    // Solo los archivos del legado. Una migración nueva que escribe el costo DENTRO de una puerta (otra versión de `fn_recalcular_costo_variante`
    // o de `fn_revertir_costo_de_entrada`, como las de ADR-0734) no entra al legado: está permitida y la mide la primera prueba.
    const hoy = [...(cuentaPorArchivo(TODAS) as [string, number][])]
      .filter(([a]) => (LEGADO as Map<string, number>).has(a))
      .sort(([a], [b]) => a.localeCompare(b));
    const dicho = [...(LEGADO as Map<string, number>)].sort(([a], [b]) => a.localeCompare(b));
    expect(hoy).toEqual(dicho);
  });

  it("ve el caso que lo originó: el `update` que `corregir_salida` tenía desde el 2026-11-04", () => {
    // Si esta prueba se pone roja, el escáner dejó de ver la línea que rompió el invariante de ADR-0067 durante un mes.
    const sql = readFileSync(new URL("20261104005000_salida_anticipada_de_un_modelo.sql", DIR), "utf8");
    expect(donde(sql)).toEqual(["corregir_salida"]);
  });

  it("toda función permitida existe en alguna migración (un nombre mal escrito no autoriza nada)", () => {
    // Las dos puertas del libro no se quitan de la lista: son la razón de que el candado exista (ADR-0067, ADR-0735).
    expect((PERMITIDAS as Map<string, string>).has("fn_recalcular_costo_variante")).toBe(true);
    expect((PERMITIDAS as Map<string, string>).has("fn_revertir_costo_de_entrada")).toBe(true);
    for (const nombre of (PERMITIDAS as Map<string, string>).keys()) {
      const existe = TODAS.some(([, sql]) => new RegExp(String.raw`create\s+(?:or\s+replace\s+)?function\s+(?:retail\.)?${nombre}\s*\(`, "i").test(sql));
      expect(existe, nombre).toBe(true);
    }
  });

  it("ve cada forma de escribir el costo y dice en qué función", () => {
    expect(donde(enFuncion("corregir_x", "update retail.variantes set costo = 5 where id = 1;"))).toEqual(["corregir_x"]);
    expect(donde(enFuncion("a", "update retail.variantes vr set costo = (v_l ->> 'costo_antes')::numeric where vr.id = 1;"))).toEqual(["a"]);
    expect(donde(enFuncion("a", "update retail.variantes as v set precio = 1, costo = 2 where v.id = 1;"))).toEqual(["a"]);
    expect(donde(enFuncion("a", "update variantes set (precio, costo) = (1, 2);"))).toEqual(["a"]);
    expect(donde(enFuncion("a", "update only retail.variantes set costo = costo * 1.1;"))).toEqual(["a"]);
    expect(donde(enFuncion("a", "update retail.variantes set precio = coalesce(precio, 0), costo = 5 where id = 1;"))).toEqual(["a"]); // la coma de adentro de un paréntesis no corta la lista
    expect(donde(enFuncion("a", "insert into retail.variantes (id, costo) values (1, 2) on conflict (id) do update set costo = excluded.costo;"))).toEqual(["a"]);
    expect(donde(enFuncion("a", "merge into retail.variantes v using t on v.id = t.id when matched then update set costo = t.c;"))).toEqual(["a"]);
    // El mismo `update` armado como texto corre igual que el suelto.
    expect(donde(enFuncion("a", "execute 'update retail.variantes set costo = 0';"))).toEqual(["a"]);
  });

  it("lo que está fuera de una función se dice «(suelta)», aunque venga después de una función permitida", () => {
    const sql = `${enFuncion("fn_recalcular_costo_variante", "null;")}\nupdate retail.variantes set costo = 0;\ndo $$ begin update retail.variantes set costo = 1; end $$;`;
    expect(donde(sql)).toEqual(["(suelta)", "(suelta)"]);
    expect(malas(sql)[0].escrituras.length).toBe(2);
  });

  it("también ve el texto de un reemplazo anclado que trae la línea de escribir el costo", () => {
    const sql = `select pg_temp.reemplazar_anclado('retail.f()', $v$    update retail.variantes vr set costo = 1;\n$v$, $n$    null;\n$n$);`;
    expect(donde(sql)).toEqual(["(suelta)"]);
  });

  it("no grita por lo que no escribe el costo", () => {
    expect(donde(enFuncion("a", "update retail.variantes set precio = 10 where costo = 5;"))).toEqual([]); // `costo` solo en el where
    expect(donde(enFuncion("a", "update retail.variantes set nombre = 'uno, costo = 1' where id = 1;"))).toEqual([]); // dentro de un texto, con su coma
    expect(donde(enFuncion("a", "insert into retail.variantes_algo (id, costo) values (1, 2) on conflict (id) do update set costo = excluded.costo;"))).toEqual([]); // upsert de otra tabla con prefijo parecido
    expect(donde(enFuncion("a", "update retail.variantes set costo_dudoso = true;"))).toEqual([]); // otra columna
    expect(donde(enFuncion("a", "update retail.variantes set stock_minimo = (select max(costo) from retail.costo_historial);"))).toEqual([]); // a la derecha
    expect(donde(enFuncion("a", "update retail.variantes v set precio = t.p from (select 1 as p) t, retail.costo c where v.id = c.id;"))).toEqual([]); // lo que viene después del `from`
    expect(donde(enFuncion("a", "update retail.productos set costo = 1;"))).toEqual([]); // otra tabla
    expect(donde(enFuncion("a", "update retail.variantes_algo set costo = 1;"))).toEqual([]); // otra tabla con prefijo parecido
    expect(donde(enFuncion("a", "-- update retail.variantes set costo = 1;\n/* update retail.variantes set costo = 2; */ null;"))).toEqual([]); // comentarios
    expect(donde(enFuncion("a", "insert into retail.variantes (producto_id, costo) values (1, 2);"))).toEqual([]); // nace con su costo declarado
    expect(donde(enFuncion("a", "insert into retail.variantes (id) values (1) on conflict (id) do update set precio = 2;"))).toEqual([]);
  });

  it("una migración nueva solo escribe el costo dentro de una función permitida", () => {
    for (const nombre of (PERMITIDAS as Map<string, string>).keys()) {
      expect(malas(enFuncion(nombre, "update retail.variantes set costo = 5;"))).toEqual([]);
    }
    const roja = malas(enFuncion("corregir_salida", "update retail.variantes set costo = 5;"));
    expect(roja).toHaveLength(1);
    expect(roja[0].escrituras.map((e) => e.funcion)).toEqual(["corregir_salida"]);
  });

  it("una migración nueva que reescribe una puerta no se pide en el legado ni lo pudre", () => {
    // Lo que pasó al traer ADR-0734: la 3a reescribe `fn_recalcular_costo_variante` y `20261207234000`, `fn_revertir_costo_de_entrada`.
    const nueva: [string, string] = ["20271231000000_puerta_nueva.sql", enFuncion("fn_revertir_costo_de_entrada", "update retail.variantes set costo = 5;")];
    expect(migracionesQueEscribenElCosto([nueva])).toEqual([]);
    const conLaNueva = (cuentaPorArchivo([...TODAS, nueva]) as [string, number][]).filter(([a]) => (LEGADO as Map<string, number>).has(a));
    expect(conLaNueva).toHaveLength((LEGADO as Map<string, number>).size);
  });

  it("una migración del legado no puede sumar una escritura más de las que tenía", () => {
    const [archivo, tantas] = [...(LEGADO as Map<string, number>)][0];
    const una = enFuncion("cualquiera", "update retail.variantes set costo = 5;");
    expect(migracionesQueEscribenElCosto([[archivo, Array(tantas).fill(una).join("\n")]])).toEqual([]);
    expect(migracionesQueEscribenElCosto([[archivo, Array(tantas + 1).fill(una).join("\n")]])).toHaveLength(1);
  });
});
