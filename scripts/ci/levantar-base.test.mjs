// Vigila `levantar-base.mjs`, el único lugar del CI que levanta la base local, y el puerto en que el CI la publica:
//   node --test scripts/ci/levantar-base.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PAUSA_S, PUBLICADOS, comprobarPuertos, levantar, puertoDelChoque, quienTieneElPuerto } from "./levantar-base.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLI = "supabase@2.118.0";
const SIN = "gotrue,kong";
// Lo que dijo el CLI en la tanda 6 del 2026-12-07 (corrida 47879815792), recortado.
const CHOQUE =
  'failed to start docker container "supabase_db_cayla-retail": Error response from daemon: failed to set up container networking: ' +
  "driver failed programming external connectivity on endpoint supabase_db_cayla-retail (b5bf8567e808): failed to bind host port " +
  "0.0.0.0:54422/tcp: address already in use";
const SS = [
  "State     Recv-Q Send-Q Local Address:Port  Peer Address:Port Process",
  "TIME-WAIT 0      0         10.1.0.4:54422 140.82.113.21:443  timer:(timewait,41sec,0) ino:0 sk:1",
].join("\n");
const ENTORNO_CI = { SUPABASE_DB_PORT: "24422" };

/**
 * Programas falsos: `npx … start` responde con `inicios`, en orden; `stop`, con `stop`; `sudo ss`, con `ss`; `docker port`,
 * con lo que diga `publicado` para ese contenedor. Anota cada llamada, cada pausa y cada línea que el script registra.
 */
function falsos({ inicios = [], stop = 0, ss = SS, publicado = { supabase_db_cayla_retail: "24422" }, entorno = ENTORNO_CI }) {
  const llamadas = [];
  const pausas = [];
  const registro = [];
  return {
    llamadas,
    pausas,
    registro,
    entorno,
    correr: async (programa, argumentos) => {
      llamadas.push([programa, ...argumentos].join(" "));
      if (programa === "npx" && argumentos[1] === "start") return inicios.shift();
      if (programa === "npx") return { codigo: stop, texto: "" };
      if (programa === "sudo") return { codigo: 0, texto: ss };
      const puerto = publicado[argumentos[1].replaceAll("-", "_")];
      return puerto ? { codigo: 0, texto: `0.0.0.0:${puerto}\n[::]:${puerto}\n` } : { codigo: 1, texto: "Error: No such container" };
    },
    dormir: async (s) => {
      pausas.push(s);
    },
    leer: (ruta) => (ruta.endsWith("ip_local_port_range") ? "32768–60999" : "54420–54429"),
    registrar: (linea) => registro.push(linea),
  };
}
const ok = { codigo: 0, texto: "Started supabase local development setup." };
const choque = { codigo: 1, texto: CHOQUE };
const migracionRota = { codigo: 1, texto: 'ERROR: relation "retail.x" does not exist (SQLSTATE 42P01)\nAt statement: 3' };
const errores = (registro) => registro.filter((l) => l.startsWith("::error"));
const avisos = (registro) => registro.filter((l) => l.startsWith("::warning"));

describe("levantar: supabase start con un reintento", () => {
  it("si arranca a la primera, no baja nada ni espera, y comprueba dónde quedó la base", async () => {
    const f = falsos({ inicios: [ok] });
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 0);
    assert.deepEqual(f.llamadas, [`npx ${CLI} start -x ${SIN}`, "docker port supabase_db_cayla-retail 5432/tcp"]);
    assert.deepEqual(f.pausas, []);
    assert.deepEqual([...errores(f.registro), ...avisos(f.registro)], []);
  });

  it("si falla, baja lo que quedó, espera 15 s y lo intenta una vez más", async () => {
    const f = falsos({ inicios: [migracionRota, ok] });
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 0);
    assert.deepEqual(f.llamadas, [
      `npx ${CLI} start -x ${SIN}`,
      `npx ${CLI} stop --no-backup`,
      `npx ${CLI} start -x ${SIN}`,
      "docker port supabase_db_cayla-retail 5432/tcp",
    ]);
    assert.deepEqual(f.pausas, [PAUSA_S]);
    assert.equal(PAUSA_S, 15);
  });

  it("un error de verdad falla igual en el segundo intento: sale con su código, aunque `stop` también falle, y sin mirar puertos", async () => {
    const f = falsos({ inicios: [migracionRota, { ...migracionRota, codigo: 3 }], stop: 1 });
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 3);
    assert.equal(f.llamadas.filter((l) => l.startsWith("sudo")).length, 0, "un error que no es del puerto no pide `ss`");
    assert.equal(f.llamadas.filter((l) => l.startsWith("docker")).length, 0, "sin base arriba no hay puerto que comprobar");
  });
});

describe("el puerto ocupado: quién lo tenía, antes de reintentar", () => {
  it("cae por el puerto y el reintento entra: mira el puerto ENTRE el primer intento y el `stop`", async () => {
    const f = falsos({ inicios: [choque, ok] });
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 0);
    assert.deepEqual(f.llamadas, [
      `npx ${CLI} start -x ${SIN}`,
      "sudo ss -tanpoe sport = :54422",
      `npx ${CLI} stop --no-backup`,
      `npx ${CLI} start -x ${SIN}`,
      "docker port supabase_db_cayla-retail 5432/tcp",
    ]);
    assert.equal(avisos(f.registro).filter((l) => l.startsWith("::warning title=Puerto 54422 del runner ocupado::")).length, 1);
  });

  it("cae dos veces por el puerto (lo que pasó las cinco veces medidas): lo mira dos veces, para ver si es la misma conexión", async () => {
    const f = falsos({ inicios: [choque, choque] });
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 1);
    assert.equal(f.llamadas.filter((l) => l === "sudo ss -tanpoe sport = :54422").length, 2);
  });

  it("dice el rango que Linux reparte y lo reservado; si ya nadie lo tiene, lo dice", async () => {
    const f = falsos({ ss: "State Recv-Q Send-Q Local Address:Port Peer Address:Port Process\n" });
    await quienTieneElPuerto(54422, f);
    assert.match(f.registro.join("\n"), /ip_local_port_range\): 32768–60999; reservados \(ip_local_reserved_ports\): 54420–54429/);
    assert.match(f.registro.at(-1), /ninguna: ya lo soltaron/);
  });
});

describe("comprobarPuertos: la base quedó donde la pide el CI, fuera de los puertos que Linux presta", () => {
  it("en el puerto pedido y fuera del rango: verde, y lo dice", async () => {
    const f = falsos({});
    assert.equal(await comprobarPuertos(f), 0);
    assert.match(f.registro.at(-1), /La base quedó en el 24422, fuera de los puertos que Linux presta en este runner \(32768–60999\)/);
  });

  it("el CLI dejó de tomar SUPABASE_DB_PORT (la base quedó en el 54422 de config.toml): rojo, y dice qué revisar", async () => {
    const f = falsos({ publicado: { supabase_db_cayla_retail: "54422" } });
    assert.equal(await comprobarPuertos(f), 1);
    assert.match(errores(f.registro)[0], /SUPABASE_DB_PORT=24422, pero Docker la publicó en «54422»/);
  });

  it("no se puede saber dónde quedó (docker port falla): rojo, nunca «todo bien»", async () => {
    const f = falsos({ publicado: {} });
    assert.equal(await comprobarPuertos(f), 1);
  });

  it("un puerto pedido DENTRO del rango del runner: avisa, no falla (la base sí quedó donde se pidió)", async () => {
    const f = falsos({ publicado: { supabase_db_cayla_retail: "40000" }, entorno: { SUPABASE_DB_PORT: "40000" } });
    assert.equal(await comprobarPuertos(f), 0);
    assert.match(avisos(f.registro)[0], /^::warning title=SUPABASE_DB_PORT dentro de los puertos que Linux presta::El 40000/);
  });

  it("los caminos del dinero piden también la API: comprueba Kong; donde no se pide, no lo mira", async () => {
    const conApi = falsos({
      publicado: { supabase_db_cayla_retail: "24422", supabase_kong_cayla_retail: "24421" },
      entorno: { SUPABASE_DB_PORT: "24422", SUPABASE_API_PORT: "24421" },
    });
    assert.equal(await comprobarPuertos(conApi), 0);
    assert.ok(conApi.llamadas.includes("docker port supabase_kong_cayla-retail 8000/tcp"));
    const sinApi = falsos({});
    await comprobarPuertos(sinApi);
    assert.ok(!sinApi.llamadas.some((l) => l.includes("kong")));
  });

  it("sin puerto pedido (fuera del CI): solo muestra dónde quedó la base", async () => {
    const f = falsos({ publicado: { supabase_db_cayla_retail: "54422" }, entorno: {} });
    assert.equal(await comprobarPuertos(f), 0);
    assert.deepEqual(f.llamadas, ["docker port supabase_db_cayla-retail 5432/tcp"]);
  });
});

describe("puertoDelChoque: el puerto, leído del error de Docker", () => {
  it("Docker 28+ (el de los runners de hoy), IPv4 e IPv6", () => {
    assert.equal(puertoDelChoque(CHOQUE), 54422);
    assert.equal(puertoDelChoque("failed to bind host port [::]:54421/tcp: address already in use"), 54421);
  });

  it("el formato de antes, con la dirección del contenedor", () => {
    assert.equal(puertoDelChoque("Error starting userland proxy: failed to bind host port for 0.0.0.0:54422:172.18.0.2:5432/tcp: address already in use"), 54422);
  });

  it("cualquier otro error no es un puerto", () => {
    assert.equal(puertoDelChoque(migracionRota.texto), null);
    assert.equal(puertoDelChoque("toomanyrequests: Rate exceeded"), null);
  });
});

// Los workflows, partidos en sus jobs (dos espacios de sangría bajo `jobs:`).
function jobs(yml) {
  const cuerpo = yml.slice(yml.indexOf("\njobs:\n"));
  return cuerpo.split(/\n(?=  [a-z0-9-]+:\n)/).slice(1);
}
const valor = (texto, clave) => texto.match(new RegExp(`^\\s+${clave}: "?([^"\\n]+)"?$`, "m"))?.[1];
const WORKFLOWS = ["ci.yml", "deriva-diaria.yml"].map((archivo) => [archivo, readFileSync(join(RAIZ, ".github", "workflows", archivo), "utf8")]);
const QUE_LEVANTAN = WORKFLOWS.flatMap(([archivo, yml]) =>
  jobs(yml)
    .filter((job) => job.includes("scripts/ci/levantar-base.mjs"))
    .map((job) => [`${archivo} › ${job.match(/^ {2}([a-z0-9-]+):/)[1]}`, job]),
);

describe("los workflows levantan la base con este script, no con una copia del reintento", () => {
  for (const [archivo, yml] of WORKFLOWS) {
    it(archivo, () => {
      assert.doesNotMatch(yml, /\bstart -x\b/, `${archivo}: una línea con su propio «start -x»; usa scripts/ci/levantar-base.mjs`);
      assert.match(yml, /node scripts\/ci\/levantar-base\.mjs "\$SUPABASE_CLI(_E2E)?" "\$SIN_SERVICIOS(_E2E)?"/);
    });
  }
});

describe("estado imposible: el CI nunca publica la base (ni la API) donde Linux presta puertos a las conexiones salientes", () => {
  it("son los de siempre: las tandas (dos pasos), los caminos del dinero y la deriva diaria", () => {
    assert.deepEqual(QUE_LEVANTAN.map(([nombre]) => nombre), ["ci.yml › caminos-dinero", "ci.yml › pruebas-postgres-tandas", "deriva-diaria.yml › deriva"]);
  });

  for (const [nombre, job] of QUE_LEVANTAN) {
    it(`${nombre}: SUPABASE_DB_PORT bajo 32768 (donde empieza el rango de Linux) y, si corre la API, también SUPABASE_API_PORT`, () => {
      const db = valor(job, "SUPABASE_DB_PORT");
      assert.ok(db, `${nombre}: sin SUPABASE_DB_PORT, la base cae en el 54422 de config.toml, dentro del rango que Linux presta`);
      assert.ok(Number(db) > 1024 && Number(db) < 32768, `${nombre}: SUPABASE_DB_PORT=${db} tiene que ir entre 1024 y 32768`);
      const sinServicios = valor(job, "SIN_SERVICIOS(?:_E2E)?") ?? "";
      if (!sinServicios.split(",").includes("kong")) {
        const api = valor(job, "SUPABASE_API_PORT");
        assert.ok(api && Number(api) > 1024 && Number(api) < 32768, `${nombre}: corre la API (Kong) y la publica en ${api ?? "el 54421 de config.toml"}`);
      }
    });
  }

  it("el mismo número en todos: la base del CI vive en un solo puerto", () => {
    assert.equal(new Set(QUE_LEVANTAN.map(([, job]) => valor(job, "SUPABASE_DB_PORT"))).size, 1);
  });

  it("lo que comprueba el script es lo que fijan los workflows", () => {
    const fijadas = new Set(WORKFLOWS.flatMap(([, yml]) => [...yml.matchAll(/^\s+(SUPABASE_[A-Z_]+_PORT):/gm)].map((m) => m[1])));
    for (const variable of fijadas) assert.ok(PUBLICADOS.some((p) => p.variable === variable), `${variable}: súmala a PUBLICADOS para que se compruebe`);
  });
});
