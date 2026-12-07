// Vigila `levantar-base.mjs`, el único lugar del CI que levanta la base local:
//   node --test scripts/ci/levantar-base.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PAUSA_S, levantar, puertoDelChoque, quienTieneElPuerto } from "./levantar-base.mjs";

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

/**
 * Programas falsos: `npx … start` responde con `inicios`, en orden; `stop`, con `stop`; `sudo ss`, con `ss`; `docker port`,
 * con el puerto publicado. Anota cada llamada, cada pausa y cada línea que el script registra.
 */
function falsos({ inicios, stop = 0, ss = SS }) {
  const llamadas = [];
  const pausas = [];
  const registro = [];
  return {
    llamadas,
    pausas,
    registro,
    correr: async (programa, argumentos) => {
      llamadas.push([programa, ...argumentos].join(" "));
      if (programa === "npx" && argumentos[1] === "start") return inicios.shift();
      if (programa === "npx") return { codigo: stop, texto: "" };
      if (programa === "sudo") return { codigo: 0, texto: ss };
      return { codigo: 0, texto: "0.0.0.0:54422\n[::]:54422\n" };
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
const migracionRota = { codigo: 1, texto: "ERROR: relation \"retail.x\" does not exist (SQLSTATE 42P01)\nAt statement: 3" };

describe("levantar: supabase start con un reintento", () => {
  it("si arranca a la primera, no baja nada ni espera, y dice dónde quedó la base", async () => {
    const f = falsos({ inicios: [ok] });
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 0);
    assert.deepEqual(f.llamadas, [`npx ${CLI} start -x ${SIN}`, "docker port supabase_db_cayla-retail 5432/tcp"]);
    assert.deepEqual(f.pausas, []);
    assert.equal(f.registro.filter((l) => l.startsWith("::warning")).length, 0);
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
    assert.equal(f.llamadas.filter((l) => l.startsWith("docker")).length, 0, "sin base arriba no hay puerto que mostrar");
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
    assert.equal(f.registro.filter((l) => l.startsWith("::warning title=Puerto 54422 del runner ocupado::")).length, 1);
  });

  it("cae dos veces por el puerto (lo que pasó las cinco veces medidas): lo mira dos veces, para ver si es la misma conexión", async () => {
    const f = falsos({ inicios: [choque, choque] });
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 1);
    assert.equal(f.llamadas.filter((l) => l === "sudo ss -tanpoe sport = :54422").length, 2);
  });

  it("dice el rango que Linux reparte y lo reservado; si ya nadie lo tiene, lo dice", async () => {
    const f = falsos({ inicios: [], ss: "State Recv-Q Send-Q Local Address:Port Peer Address:Port Process\n" });
    await quienTieneElPuerto(54422, f);
    assert.match(f.registro.join("\n"), /ip_local_port_range\): 32768–60999; reservados \(ip_local_reserved_ports\): 54420–54429/);
    assert.match(f.registro.at(-1), /ninguna: ya lo soltaron/);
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

describe("los workflows levantan la base con este script, no con una copia del reintento", () => {
  for (const archivo of ["ci.yml", "deriva-diaria.yml"]) {
    it(archivo, () => {
      const yml = readFileSync(join(RAIZ, ".github", "workflows", archivo), "utf8");
      assert.doesNotMatch(yml, /\bstart -x\b/, `${archivo}: una línea con su propio «start -x»; usa scripts/ci/levantar-base.mjs`);
      assert.match(yml, /node scripts\/ci\/levantar-base\.mjs "\$SUPABASE_CLI(_E2E)?" "\$SIN_SERVICIOS(_E2E)?"/);
    });
  }
});
