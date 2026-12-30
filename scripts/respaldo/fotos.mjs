#!/usr/bin/env node
/**
 * La copia de las fotos fuera de Supabase, y su camino de vuelta (ADR-0783).
 *
 * EL PROBLEMA. Supabase respalda la base todos los días, pero NO los archivos: el respaldo trae la lista de fotos, no las fotos
 * (https://supabase.com/docs/guides/platform/backups). Una foto borrada, un almacén vaciado o el proyecto perdido no tenían vuelta. Medido el
 * 2026-12-29: 4 900 archivos y 4,5 GB, y crece ~1,3 GB al mes.
 *
 * QUÉ PROMETE
 *   · `copiar`: baja a una carpeta lo nuevo y lo que cambió de todos los almacenes `retail-…` (uno nuevo entra solo). Cada archivo se
 *     comprueba contra la huella que da Supabase antes de darlo por bueno. Cortarlo a la mitad no rompe nada: la siguiente vez sigue.
 *   · NUNCA borra de la copia. Si una foto desaparece de Supabase, aquí queda y se anota desde cuándo falta; si cambia, la anterior se guarda
 *     en `_anteriores/`. Si faltan muchas de golpe, termina en rojo: es la pérdida que esta copia cuida.
 *   · `verificar`: vuelve a leer cada archivo de la copia y confirma que sigue sano (un disco también se daña). `copiar` repone los dañados.
 *   · `devolver`: sube a un proyecto lo que le falta. Sin `--si` solo dice qué haría. Nunca pisa una foto que tenga otro contenido.
 *
 * LA TRAMPA DE LA VUELTA. En un proyecto recién restaurado, Supabase dice que TODAS las fotos están (la lista vive en la base y volvió con
 * ella) y rechaza subirlas «porque ya existen», aunque no haya ni un archivo. Por eso `devolver` abre cada una en vez de creerle a la lista.
 *
 * QUÉ NO PROMETE. No copia la base ni los almacenes de Dynamic. No corre sola: si nadie la lanza, la copia envejece (dice de cuándo es la
 * anterior cada vez). No cifra: la carpeta tiene comprobantes de gastos de viaje, se guarda como se guardaría ese papel.
 *
 * QUÉ ASUME. Una llave secreta del proyecto (`sb_secret_…`), creada solo para esto y borrable sin afectar nada más. Se lee del Llavero de la
 * Mac (`security add-generic-password -U -s cayla-copia-fotos -a <proyecto>.supabase.co -w`) o de la variable `COPIA_FOTOS_LLAVE`. Nunca se
 * pasa como argumento, no se imprime ni se guarda en la copia.
 *
 * USO
 *   pnpm fotos:copiar    --destino <carpeta>                        [--origen https://<proyecto>.supabase.co]
 *   pnpm fotos:verificar --destino <carpeta>
 *   pnpm fotos:devolver  --destino <carpeta> --hacia https://<proyecto>.supabase.co [--solo retail-productos-fotos/] [--incluir-borradas] [--si]
 * Salida: 0 todo bien · 1 algo quedó mal o faltan fotos de golpe · 2 no se pudo empezar.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, statfs, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { PREFIJO_DE_RETAIL, almacenDe, cuando, huellaDe, origenLimpio, perdidasGrandes, planDeCopia, planDeDevolucion, rutaDe, rutaLocal, tamanoDicho } from "./fotos-reglas.mjs";

/** El proyecto de producción. No es un secreto: va en la dirección de cada foto pública. */
const PRODUCCION = "https://vovjyyiafkxteijimpuy.supabase.co";
const MANIFIESTO = "manifiesto.json";
const A_LA_VEZ = 6;
const ESPERAS_MS = [500, 2000];
/** Lo que se deja libre en el disco después de copiar. */
const COLCHON = 1024 ** 3;

const md5 = (datos) => createHash("md5").update(datos).digest("hex");
const dormir = (ms) => new Promise((listo) => setTimeout(listo, ms));

// ── El almacén ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

class ErrorDelAlmacen extends Error {
  constructor(mensaje, estado) {
    super(mensaje);
    this.estado = estado;
  }
}

/** Habla con el Storage de un proyecto. Reintenta lo pasajero (red, 429, 5xx); un «no» de verdad sale a la primera. */
export function clienteDeAlmacen(origen, llave, { esperas = ESPERAS_MS } = {}) {
  // Una llave nueva (`sb_secret_…`) va solo en `apikey`; la antigua (`service_role`, un JWT) también en `Authorization`.
  const llaves = { apikey: llave, ...(llave.startsWith("eyJ") ? { authorization: `Bearer ${llave}` } : {}) };
  const enUrl = (almacen, ruta) => `/object/${encodeURIComponent(almacen)}/${ruta.split("/").map(encodeURIComponent).join("/")}`;

  async function pedir(ruta, opciones = {}, { reintentos = esperas.length } = {}) {
    for (let intento = 0; ; intento++) {
      let respuesta;
      let fallo;
      try {
        respuesta = await fetch(`${origen}/storage/v1${ruta}`, { ...opciones, headers: { ...llaves, ...opciones.headers }, signal: AbortSignal.timeout(120_000) });
        if (respuesta.ok) return { respuesta, datos: Buffer.from(await respuesta.arrayBuffer()) };
        fallo = new ErrorDelAlmacen(`Supabase respondió ${respuesta.status}: ${(await respuesta.text()).slice(0, 200)}`, respuesta.status);
      } catch (e) {
        fallo = new ErrorDelAlmacen(`No se pudo hablar con ${origen} (${e.cause?.code ?? e.name})`, 0);
      }
      const pasajero = fallo.estado === 0 || fallo.estado === 429 || fallo.estado >= 500;
      if (!pasajero || intento >= reintentos) throw fallo;
      await dormir(esperas[intento]);
    }
  }
  const json = async (ruta, cuerpo) =>
    JSON.parse((await pedir(ruta, cuerpo ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) } : {})).datos.toString());

  return {
    async almacenes() {
      const todos = await json("/bucket").catch((e) => {
        // El Storage contesta 400 (con un 403 adentro) a una llave que no reconoce.
        if ([400, 401, 403].includes(e.estado)) throw new Error(`Supabase no aceptó la llave de ${origen}. ¿Es la secreta de ese proyecto y sigue activa?`);
        throw e;
      });
      return { retail: todos.filter((b) => b.id.startsWith(PREFIJO_DE_RETAIL)), otros: todos.filter((b) => !b.id.startsWith(PREFIJO_DE_RETAIL)).length };
    },
    /** Todas las fotos de esos almacenes: `almacén/ruta` → lo que Supabase dice de ella. */
    async listar(almacenes) {
      const remotos = new Map();
      for (const { id } of almacenes) {
        let cursor;
        do {
          const pagina = await json(`/object/list-v2/${encodeURIComponent(id)}`, { limit: 1000, with_delimiter: false, ...(cursor ? { cursor } : {}) });
          for (const o of pagina.objects) {
            const m = o.metadata ?? {};
            remotos.set(`${id}/${o.name}`, { bytes: Number(m.size ?? 0), huella: huellaDe(m.eTag), tipo: m.mimetype ?? "application/octet-stream", cache: m.cacheControl ?? null });
          }
          cursor = pagina.hasNext ? pagina.nextCursor : undefined;
          if (pagina.hasNext && !cursor) throw new Error(`Supabase dijo que faltaban fotos de ${id} y no dio cómo pedirlas.`);
        } while (cursor);
      }
      return remotos;
    },
    bajar: async (clave) => (await pedir(enUrl(almacenDe(clave), rutaDe(clave)))).datos,
    /**
     * ¿El archivo se puede abrir de verdad? Pide un solo byte y no reintenta: en un proyecto recién restaurado fallan TODOS, y esperar 2,5 s por
     * cada uno era media hora con las 4 900 fotos (ensayo del 2026-12-29). Un fallo pasajero solo hace subir de nuevo la misma foto.
     */
    async abre(clave) {
      try {
        await pedir(enUrl(almacenDe(clave), rutaDe(clave)), { headers: { range: "bytes=0-0" } }, { reintentos: 0 });
        return true;
      } catch (e) {
        if (e.estado === 0 || e.estado === 401 || e.estado === 403 || e.estado === 429) throw e;
        return false;
      }
    },
    subir: (clave, datos, { tipo, cache }, { encima }) =>
      pedir(enUrl(almacenDe(clave), rutaDe(clave)), {
        method: "POST",
        headers: { "content-type": tipo, ...(cache ? { "cache-control": cache } : {}), "x-upsert": String(encima) },
        body: datos,
      }),
  };
}

// ── La carpeta ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function leerManifiesto(destino) {
  const ruta = join(destino, MANIFIESTO);
  if (!existsSync(ruta)) return null;
  const m = JSON.parse(await readFile(ruta, "utf8"));
  if (m.version !== 1) throw new Error(`No conozco la versión ${m.version} de ${ruta}.`);
  return m;
}

/** Entero o nada: se escribe al lado y se cambia el nombre. La lista anterior queda como `manifiesto.anterior.json`. */
async function guardarManifiesto(destino, manifiesto) {
  const ruta = join(destino, MANIFIESTO);
  await writeFile(`${ruta}.parcial`, JSON.stringify(manifiesto, null, 1));
  if (existsSync(ruta)) await copyFile(ruta, join(destino, "manifiesto.anterior.json"));
  await rename(`${ruta}.parcial`, ruta);
}

const LEEME = `Copia de las fotos del ERP de CAYLA (repo cayla-retail, ADR-0783)

- Cada carpeta «retail-…» es un almacén de Supabase, con las mismas rutas.
- manifiesto.json dice de cada archivo su tamaño, su huella (md5), su tipo y si ya no está en Supabase.
- _anteriores/ guarda la versión vieja de una foto que cambió.
- No borres nada a mano ni cambies nombres: la copia dejaría de servir para devolver esas fotos.
- Para devolverlas: pnpm fotos:devolver, o docs/datos/16-RECUPERACION.md. Si el repo no existe, sube las carpetas a
  almacenes con el mismo nombre usando cualquier programa que hable S3 con Supabase Storage.
- Aquí hay fotos de comprobantes de gastos de viaje: guarda este disco como guardarías esos papeles.
`;

/** Corre `tarea` sobre cada cosa, unas pocas a la vez. Junta los fallos en vez de cortar: una foto mala no detiene a las demás. */
async function deAPocas(cosas, tarea, alAvanzar = () => {}) {
  const fallos = [];
  let siguiente = 0;
  let hechas = 0;
  await Promise.all(
    Array.from({ length: Math.min(A_LA_VEZ, cosas.length) }, async () => {
      while (siguiente < cosas.length) {
        const cosa = cosas[siguiente++];
        try {
          await tarea(cosa);
        } catch (e) {
          fallos.push({ clave: cosa, motivo: e.message });
        }
        alAvanzar(++hechas, cosas.length);
      }
    }),
  );
  return fallos;
}

// ── Las tres órdenes ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function copiar({ destino, origen, almacen, decir = console.log, avance, ahora = () => new Date().toISOString() }) {
  const previo = await leerManifiesto(destino);
  // El repo es público y la copia trae papeles privados: un `git add` de más los publicaría.
  if (dentroDeUnRepo(destino)) throw new Error(`${destino} está dentro de un repositorio de git. Elige una carpeta fuera de él, mejor en un disco externo.`);
  if (!previo && !existsSync(dirname(destino))) throw new Error(`No existe ${dirname(destino)}. ¿Está conectado el disco?`);
  if (previo && previo.origen !== origen) throw new Error(`Esa carpeta es la copia de ${previo.origen}, no de ${origen}. Usa otra carpeta.`);
  decir(previo ? `Copia anterior: ${cuando(previo.terminada)}.` : "Es la primera copia en esa carpeta.");

  const { retail, otros } = await almacen.almacenes();
  if (!retail.length) throw new Error("La llave no ve ningún almacén de retail: no se copió nada.");
  const remotos = await almacen.listar(retail);
  const conocidos = previo?.archivos ?? {};
  const plan = planDeCopia(remotos, conocidos);
  // Lo que la lista da por copiado también tiene que estar sano en el disco: si se dañó, se repone ahora, mientras Supabase todavía lo tiene.
  const danadas = await deAPocas(plan.iguales, async (clave) => {
    if ((await huellaEnDisco(enCarpeta(destino, clave))) !== conocidos[clave].md5) throw new Error("falta o está dañado");
  });
  plan.bajar.push(...danadas.map((f) => f.clave));
  if (danadas.length) decir(`${danadas.length} de la copia faltan en el disco o están dañados: se vuelven a bajar.`);

  const porBajar = plan.bajar.reduce((s, clave) => s + remotos.get(clave).bytes, 0);
  decir(`En Supabase: ${remotos.size} archivos en ${retail.length} almacenes. Por bajar: ${plan.bajar.length} (${tamanoDicho(porBajar)}).`);
  if (otros) decir(`Fuera de esta copia: ${otros} almacenes de Dynamic.`);
  await mkdir(destino, { recursive: true });
  const disco = await statfs(destino);
  const libre = disco.bavail * disco.bsize;
  if (libre < porBajar + COLCHON) throw new Error(`No entra: faltan bajar ${tamanoDicho(porBajar)} y el disco tiene ${tamanoDicho(libre)} libres (se deja 1 GB de colchón).`);

  async function traer(clave, remoto, guardado, ruta) {
    // Un corte a la mitad deja archivos buenos que la lista no conoce: si la huella coincide, se adoptan sin volver a bajarlos.
    const habia = await huellaEnDisco(ruta);
    const sirve = habia !== null && habia === remoto.huella;
    const datos = sirve ? await readFile(ruta) : await almacen.bajar(clave);
    const huella = md5(datos);
    if (datos.length !== remoto.bytes) throw new Error(`llegó incompleto (${datos.length} de ${remoto.bytes} bytes)`);
    if (remoto.huella && huella !== remoto.huella) throw new Error("llegó dañado (la huella no coincide)");
    const anteriores = [...(guardado?.anteriores ?? [])];
    if (!sirve) {
      await mkdir(dirname(ruta), { recursive: true });
      await writeFile(`${ruta}.parcial`, datos);
      // La versión vieja se guarda. Un archivo dañado (no es el que se copió) no es una versión: el bueno ocupa su lugar.
      if (habia !== null && habia !== huella && (!guardado || habia === guardado.md5)) {
        const vieja = `_anteriores/${rutaLocal(almacenDe(clave), rutaDe(clave))}.${habia.slice(0, 8)}`;
        await mkdir(dirname(join(destino, vieja)), { recursive: true });
        await rename(ruta, join(destino, vieja));
        anteriores.push({ archivo: vieja, md5: habia, reemplazada: ahora() });
      }
      await rename(`${ruta}.parcial`, ruta);
    }
    return { bytes: datos.length, md5: huella, tipo: remoto.tipo, cache: remoto.cache, copiada: ahora(), ...(anteriores.length ? { anteriores } : {}) };
  }

  const archivos = { ...conocidos };
  // Un disco que no distingue mayúsculas guardaría dos fotos distintas en el mismo archivo.
  const ocupado = new Map(Object.keys(conocidos).map((clave) => [rutaLocal(almacenDe(clave), rutaDe(clave)).toLowerCase(), clave]));
  const fallos = await deAPocas(
    [...plan.bajar],
    async (clave) => {
      const lugar = rutaLocal(almacenDe(clave), rutaDe(clave)).toLowerCase();
      const vecina = ocupado.get(lugar);
      if (vecina && vecina !== clave) throw new Error(`su nombre choca con el de ${vecina}`);
      ocupado.set(lugar, clave);
      archivos[clave] = await traer(clave, remotos.get(clave), conocidos[clave], enCarpeta(destino, clave));
    },
    avance,
  );
  const perdidas = perdidasGrandes(plan.faltan, conocidos);
  for (const clave of plan.faltan) archivos[clave] = { ...conocidos[clave], noEsta: conocidos[clave].noEsta ?? ahora() };
  for (const clave of plan.iguales) if (archivos[clave].noEsta) archivos[clave] = { ...archivos[clave], noEsta: undefined };
  await guardarManifiesto(destino, { version: 1, origen, terminada: ahora(), completa: fallos.length === 0, almacenes: Object.fromEntries(retail.map((b) => [b.id, { publico: b.public }])), archivos });
  await writeFile(join(destino, "LEEME.txt"), LEEME);

  const nuevasFaltas = plan.faltan.filter((clave) => !conocidos[clave].noEsta).length;
  decir(`Copiados ${plan.bajar.length - fallos.length}. La copia tiene ${Object.keys(archivos).length} archivos (${tamanoDicho(Object.values(archivos).reduce((s, a) => s + a.bytes, 0))}).`);
  if (nuevasFaltas) decir(`${nuevasFaltas} ya no están en Supabase desde la copia anterior. Aquí se conservan.`);
  contarFallos(fallos, "no se pudieron copiar", decir);
  for (const p of perdidas) decir(`✗ En ${p.almacen} faltan de golpe ${p.perdio} de ${p.tenia} fotos. Si nadie las borró a propósito, mira docs/datos/16-RECUPERACION.md.`);
  return { ok: !fallos.length && !perdidas.length, fallos, perdidas, plan };
}

function dentroDeUnRepo(carpeta) {
  for (let c = carpeta; ; c = dirname(c)) {
    if (existsSync(join(c, ".git"))) return true;
    if (c === dirname(c)) return false;
  }
}

const enCarpeta = (destino, clave) => join(destino, rutaLocal(almacenDe(clave), rutaDe(clave)));
const huellaEnDisco = (ruta) => readFile(ruta).then(md5, () => null);

function contarFallos(fallos, que, decir) {
  if (!fallos.length) return;
  decir(`✗ ${fallos.length} ${que}:`);
  for (const f of fallos.slice(0, 10)) decir(`   ${f.clave}: ${f.motivo}`);
  if (fallos.length > 10) decir(`   y ${fallos.length - 10} más`);
}

async function exigirManifiesto(destino) {
  const m = await leerManifiesto(destino);
  if (!m) throw new Error(`En ${destino} no hay una copia de fotos. ¿Está conectado el disco?`);
  return m;
}

export async function verificar({ destino, decir = console.log, avance }) {
  const { archivos, terminada, completa } = await exigirManifiesto(destino);
  const partes = Object.entries(archivos).flatMap(([clave, a]) => [
    { clave, ruta: rutaLocal(almacenDe(clave), rutaDe(clave)), md5: a.md5 },
    ...(a.anteriores ?? []).map((v) => ({ clave: v.archivo, ruta: v.archivo, md5: v.md5 })),
  ]);
  const fallos = (
    await deAPocas(
      partes,
      async (p) => {
        const datos = await readFile(join(destino, p.ruta)).catch(() => null);
        if (!datos) throw new Error("no está en la carpeta");
        if (md5(datos) !== p.md5) throw new Error("está dañado");
      },
      avance,
    )
  ).map((f) => ({ clave: f.clave.clave, motivo: f.motivo }));
  decir(`Copia del ${cuando(terminada)}: ${partes.length - fallos.length} de ${partes.length} archivos sanos.`);
  contarFallos(fallos, "con problema (fotos:copiar repone los que sigan en Supabase)", decir);
  if (!completa) decir("✗ La última copia terminó con archivos pendientes: vuelve a correr fotos:copiar.");
  return { ok: !fallos.length && completa, fallos };
}

export async function devolver({ destino, almacen, hacia, solo = "", incluirBorradas = false, si = false, decir = console.log, avance }) {
  const { archivos, terminada, almacenes } = await exigirManifiesto(destino);
  decir(`Copia del ${cuando(terminada)} → ${hacia}`);
  const { retail } = await almacen.almacenes();
  const plan = planDeDevolucion(archivos, await almacen.listar(retail), { solo, incluirBorradas });
  const existe = new Set(retail.map((b) => b.id));
  const sinAlmacen = [...new Set(plan.subir.map(almacenDe))].filter((id) => !existe.has(id));
  if (sinAlmacen.length)
    throw new Error(`En ese proyecto no existe: ${sinAlmacen.map((id) => `${id} (${almacenes[id]?.publico ? "público" : "privado"})`).join(", ")}. Créalo en Storage y vuelve a correr.`);

  const vacias = [];
  const fallos = await deAPocas(plan.probar, async (clave) => ((await almacen.abre(clave)) ? undefined : vacias.push(clave)), avance);
  const subir = [...plan.subir.map((clave) => ({ clave, encima: false })), ...vacias.map((clave) => ({ clave, encima: true }))];
  decir(`Ya están y se abren: ${plan.probar.length - vacias.length - fallos.length}. Por subir: ${subir.length} (${vacias.length} figuran en la lista pero no tienen archivo).`);
  if (plan.borradas.length) decir(`${plan.borradas.length} ya no estaban en Supabase cuando se copió: no se suben. Para devolverlas también, --incluir-borradas.`);
  if (plan.distintas.length) decir(`${plan.distintas.length} tienen otro contenido en ese proyecto: no se tocan. La primera: ${plan.distintas[0]}`);
  if (!si) {
    contarFallos(fallos, "no se pudieron revisar", decir);
    decir("Fue un simulacro: no se subió nada. Para hacerlo, la misma orden con --si.");
    return { ok: !fallos.length, subidas: 0, porSubir: subir.length, plan, fallos };
  }
  const alSubir = await deAPocas(
    subir,
    async ({ clave, encima }) => {
      const a = archivos[clave];
      const datos = await readFile(enCarpeta(destino, clave)).catch(() => null);
      if (!datos || md5(datos) !== a.md5) throw new Error("en la copia falta o está dañado: no se sube");
      await almacen.subir(clave, datos, a, { encima });
      if (!(await almacen.abre(clave))) throw new Error("se subió y no se abre");
    },
    avance,
  );
  fallos.push(...alSubir.map((f) => ({ clave: f.clave.clave, motivo: f.motivo })));
  decir(`Subidas ${subir.length - alSubir.length} de ${subir.length}.`);
  contarFallos(fallos, "fallaron", decir);
  return { ok: !fallos.length, subidas: subir.length - alSubir.length, porSubir: subir.length, plan, fallos };
}

// ── La línea de comandos ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function llaveDe(origen) {
  if (process.env.COPIA_FOTOS_LLAVE) return process.env.COPIA_FOTOS_LLAVE.trim();
  const proyecto = new URL(origen).host;
  try {
    return execFileSync("security", ["find-generic-password", "-s", "cayla-copia-fotos", "-a", proyecto, "-w"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    throw new Error(`Falta la llave de ${proyecto}. Guárdala en el Llavero de la Mac (te la pide sin mostrarla):\n  security add-generic-password -U -s cayla-copia-fotos -a ${proyecto} -w`);
  }
}

function avanceEnPantalla() {
  if (!process.stdout.isTTY) return undefined;
  return (hechas, total) => (hechas % 20 === 0 || hechas === total) && process.stdout.write(`\r  ${hechas} de ${total}${hechas === total ? "\n" : ""}`);
}

async function main(args) {
  const { values: v, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { destino: { type: "string" }, origen: { type: "string" }, hacia: { type: "string" }, solo: { type: "string" }, "incluir-borradas": { type: "boolean" }, si: { type: "boolean" } },
  });
  const [orden] = positionals;
  if (!["copiar", "verificar", "devolver"].includes(orden)) throw new Error("Dime qué hacer: copiar, verificar o devolver.");
  if (!v.destino) throw new Error("Falta --destino: la carpeta de la copia, mejor en un disco externo.");
  const destino = resolve(v.destino);
  const avance = avanceEnPantalla();
  if (orden === "verificar") return verificar({ destino, avance });
  if (orden === "copiar") {
    const origen = origenLimpio(v.origen ?? PRODUCCION);
    return copiar({ destino, origen, almacen: clienteDeAlmacen(origen, llaveDe(origen)), avance });
  }
  if (!v.hacia) throw new Error("Falta --hacia: la dirección del proyecto que recibe las fotos.");
  const hacia = origenLimpio(v.hacia);
  return devolver({ destino, hacia, almacen: clienteDeAlmacen(hacia, llaveDe(hacia)), solo: v.solo, incluirBorradas: v["incluir-borradas"], si: v.si, avance });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).then(
    (r) => (process.exitCode = r.ok ? 0 : 1),
    (e) => {
      console.error(`✗ ${e.message}`);
      process.exitCode = 2;
    },
  );
}
