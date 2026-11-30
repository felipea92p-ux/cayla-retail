/**
 * Varias pruebas vuelven a pegar migraciones viejas de los pedidos web y de la tienda (20261014235000, 20261015010000, la anulación de un
 * pagado, la cuenta de la tienda, el correo de la ficha) sobre la base de hoy. Esas migraciones reconocen la función que parchan por un
 * ancla o por su huella (md5), y 20261130142000 (ADR-0724, «Dar más tiempo» y «Volver a abrir») cambió después doce de esas funciones —
 * dos de ellas, además, devuelven una columna más (`pagar_hasta`) —, así que el pegado viejo aborta o choca con el tipo que devuelven.
 *
 * Igual que `_deshacer_20261114010000.mjs`, dentro de la transacción de la prueba (que se deshace):
 *   · `DESHACER_20261130142000` saca los parches de 20261130142000 de las funciones vivas: lee sus reemplazos anclados de la PROPIA migración
 *     (así no se desfasan) y los revierte del último al primero; las dos que devuelven otra cosa se sueltan y se vuelven a crear con sus
 *     permisos y su comentario. Lo que la base no tiene se salta. Con eso, la base queda como en main antes de ADR-0724.
 * No hay un «rehacer»: el pegado viejo reescribe funciones enteras a su versión de entonces, y ahí las anclas de 20261130142000 ya no
 * están. La prueba mide lo mismo que medía antes de ADR-0724. Lo de ADR-0724 lo prueba `pedidos_web_mas_tiempo.mjs`, que la pega dos veces.
 * En una rama sin 20261130142000 no hace nada.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261130142000_pedidos_web_mas_tiempo_y_reabrir.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // relleno-a-proposito: una rama sin 20261130142000 no tiene nada que deshacer.
}

/** Cada llamada a `pg_temp.reescribir_con_anclas` de la migración: la firma, sus pares (viejo, nuevo) y si cambia lo que devuelve. */
function parches() {
  const llamadas = texto.split("\nselect pg_temp.reescribir_con_anclas(").slice(1).map((t) => {
    const fin = t.indexOf("\n\n");
    const c = fin >= 0 ? t.slice(0, fin) : t;
    const firma = /^\s*'([^']+)'/.exec(c)?.[1];
    const viejos = [...c.matchAll(/\$v\$([\s\S]*?)\$v\$/g)].map((m) => m[1]);
    const nuevos = [...c.matchAll(/\$n\$([\s\S]*?)\$n\$/g)].map((m) => m[1]);
    if (!firma || viejos.length === 0 || viejos.length !== nuevos.length) {
      throw new Error("_deshacer_20261130142000: no entiendo un reemplazo de la migración; actualiza este archivo.");
    }
    return { firma, viejos, nuevos, cambia: /,\s*true\);\s*$/.test(c) };
  });
  const pares = llamadas.reduce((n, l) => n + l.viejos.length, 0);
  if (llamadas.length !== 12 || pares !== 21) {
    throw new Error(`_deshacer_20261130142000: esperaba 12 funciones y 21 reemplazos en la migración; encontré ${llamadas.length} y ${pares}. Actualiza este archivo.`);
  }
  return llamadas;
}

const Q = (s) => {
  if (s.includes("$q0724$")) throw new Error("_deshacer_20261130142000: un texto trae $q0724$.");
  return `$q0724$${s}$q0724$`;
};

export const DESHACER_20261130142000 = texto
  ? `reset role;
create or replace function pg_temp.deshacer_0724(p_firma text, p_viejos text[], p_nuevos text[], p_cambia boolean)
returns void
language plpgsql
as $f0724$
declare
  v_def text;
  v_cambio boolean := false;
  v_acl aclitem[];
  v_comentario text;
  r record;
begin
  if to_regprocedure(p_firma) is null then
    return;
  end if;
  v_def := pg_get_functiondef(p_firma::regprocedure);
  for i in reverse cardinality(p_nuevos) .. 1 loop
    if position(p_nuevos[i] in v_def) > 0 then
      v_def := replace(v_def, p_nuevos[i], p_viejos[i]);
      v_cambio := true;
    end if;
  end loop;
  if not v_cambio then
    return;
  end if;
  if not p_cambia then
    execute v_def;
    return;
  end if;
  v_acl := (select p.proacl from pg_proc p where p.oid = p_firma::regprocedure);
  v_comentario := obj_description(p_firma::regprocedure, 'pg_proc');
  execute format('drop function %s', p_firma::regprocedure);
  execute v_def;
  if v_acl is not null then
    execute format('revoke all on function %s from public', p_firma::regprocedure);
    for r in select ro.rolname from pg_roles ro where ro.rolname in ('anon', 'authenticated', 'service_role', 'tienda_web') loop
      execute format('revoke all on function %s from %I', p_firma::regprocedure, r.rolname);
    end loop;
    for r in select a.grantee from aclexplode(v_acl) a where a.privilege_type = 'EXECUTE' loop
      if r.grantee = 0 then
        execute format('grant execute on function %s to public', p_firma::regprocedure);
      else
        execute format('grant execute on function %s to %I', p_firma::regprocedure, (select ro.rolname from pg_roles ro where ro.oid = r.grantee));
      end if;
    end loop;
  end if;
  if v_comentario is not null then
    execute format('comment on function %s is %L', p_firma::regprocedure, v_comentario);
  end if;
end;
$f0724$;
do $d0724$
begin
${parches()
  .reverse()
  .map(
    ({ firma, viejos, nuevos, cambia }) =>
      `  perform pg_temp.deshacer_0724('${firma}', array[${viejos.map(Q).join(", ")}]::text[], array[${nuevos.map(Q).join(", ")}]::text[], ${cambia});`,
  )
  .join("\n")}
end
$d0724$;
`
  : "";
