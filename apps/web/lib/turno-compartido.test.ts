import { describe, expect, it } from "vitest";
import type { FilaDeTurno, TurnoGuardado } from "./responsable-reglas";
import { crearTurnoCompartido, FOTO_SIN_TURNO } from "./turno-compartido";

const ana: FilaDeTurno = { persona_id: "a", nombre_corto: "Ana P.", estado_ahora: "presente", es_de_esta_sede: true };
const eva: FilaDeTurno = { persona_id: "e", nombre_corto: "Eva R.", estado_ahora: "en_pausa", es_de_esta_sede: true };
const AHORA = new Date("2026-12-22T15:00:00.000Z");

/** Un entorno de mentira: la base responde cuando la prueba quiere, y el reloj late cuando la prueba lo dice. */
function entorno(inicial: { guardado?: TurnoGuardado | null; visible?: boolean; sesion?: boolean } = {}) {
  const estado = { visible: inicial.visible ?? true, sesion: inicial.sesion ?? true };
  const pedidas: { ubicacionId: string; responder: (filas: FilaDeTurno[] | null) => void }[] = [];
  const relojes: { fn: () => void; ms: number; vivo: boolean }[] = [];
  const vueltas: { fn: () => void; vivo: boolean }[] = [];
  const guardadas: { ubicacionId: string; turno: TurnoGuardado }[] = [];
  const turno = crearTurnoCompartido({
    leer: (ubicacionId) => new Promise((responder) => pedidas.push({ ubicacionId, responder })),
    puedeSondear: async () => estado.visible && estado.sesion,
    memoria: { leer: () => inicial.guardado ?? null, guardar: (ubicacionId, t) => void guardadas.push({ ubicacionId, turno: t }) },
    ahora: () => AHORA,
    cadaCuanto: (fn, ms) => {
      const reloj = { fn, ms, vivo: true };
      relojes.push(reloj);
      return () => {
        reloj.vivo = false;
      };
    },
    alVolver: (fn) => {
      const vuelta = { fn, vivo: true };
      vueltas.push(vuelta);
      return () => {
        vuelta.vivo = false;
      };
    },
  });
  return { turno, estado, pedidas, relojes, vueltas, guardadas };
}

/** Deja correr lo que quedó pendiente (las promesas del sondeo). */
const asentar = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
const relojesVivos = (e: ReturnType<typeof entorno>) => e.relojes.filter((r) => r.vivo);

describe("un solo reloj de turno por pestaña y sede (ADR-0758)", () => {
  it("tres combos de la misma sede comparten un reloj y una sola pregunta por vuelta", async () => {
    const e = entorno();
    const avisos = [0, 0, 0];
    const soltar = avisos.map((_, i) => e.turno.suscribir("tru", 20_000, () => void avisos[i]++));
    await asentar();
    // Los tres llegaron a la vez: una pregunta, no tres.
    expect(e.pedidas).toHaveLength(1);
    expect(relojesVivos(e)).toHaveLength(1);
    expect(relojesVivos(e)[0].ms).toBe(20_000);
    e.pedidas[0].responder([ana]);
    await asentar();
    expect(avisos).toEqual([1, 1, 1]);
    expect(e.turno.foto("tru")).toEqual({ filas: [ana], cargo: true, fallo: false, deMemoria: null });

    // Una vuelta del reloj: una pregunta para los tres.
    relojesVivos(e)[0].fn();
    await asentar();
    expect(e.pedidas).toHaveLength(2);

    // El último que se va apaga el reloj y deja de escuchar la pestaña.
    soltar[0]();
    soltar[1]();
    expect(relojesVivos(e)).toHaveLength(1);
    soltar[2]();
    expect(relojesVivos(e)).toHaveLength(0);
    expect(e.vueltas.every((v) => !v.vivo)).toBe(true);
    expect(e.turno.foto("tru")).toBe(FOTO_SIN_TURNO);
  });

  it("un combo que se monta después pregunta al llegar, como antes, y ve enseguida la lista que ya había", async () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    let avisos = 0;
    e.turno.suscribir("tru", 20_000, () => void avisos++);
    expect(e.turno.foto("tru").filas).toEqual([ana]);
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    expect(avisos).toBe(1);
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
  });

  it("una lectura igual a la anterior no repinta a nadie, y conserva el mismo objeto", async () => {
    const e = entorno();
    let avisos = 0;
    e.turno.suscribir("tru", 20_000, () => void avisos++);
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    const antes = e.turno.foto("tru");
    relojesVivos(e)[0].fn();
    await asentar();
    e.pedidas[1].responder([{ ...ana }]);
    await asentar();
    expect(avisos).toBe(1);
    expect(e.turno.foto("tru")).toBe(antes);
    // …pero la memoria del navegador sí anota la lectura nueva (su hora es la que vale sin red).
    expect(e.guardadas).toHaveLength(2);
  });

  it("con la pestaña oculta o sin sesión el reloj no pregunta; lo que pide la persona, sí", async () => {
    const e = entorno({ visible: false });
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    relojesVivos(e)[0].fn();
    await asentar();
    expect(e.pedidas).toHaveLength(0);

    e.estado.visible = true;
    e.estado.sesion = false;
    relojesVivos(e)[0].fn();
    e.vueltas[0].fn();
    await asentar();
    expect(e.pedidas).toHaveLength(0);

    void e.turno.recargar("tru");
    await asentar();
    expect(e.pedidas).toHaveLength(1);

    e.estado.sesion = true;
    e.vueltas[0].fn();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
  });

  it("una lectura que falla conserva la última lista buena y lo dice", async () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    relojesVivos(e)[0].fn();
    await asentar();
    e.pedidas[1].responder(null);
    await asentar();
    expect(e.turno.foto("tru")).toEqual({ filas: [ana], cargo: true, fallo: true, deMemoria: null });
    expect(e.guardadas).toHaveLength(1);
  });

  it("una lectura vieja que llega después de otra más nueva no la pisa", async () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    // Abre el combo mientras el sondeo sigue en camino: pide otra, y esa responde primero.
    void e.turno.recargar("tru");
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
  });

  it("arranca con la lista que el navegador recordaba si tiene menos de 12 h, y lo dice", async () => {
    const reciente = { filas: [eva], leidoEn: "2026-12-22T14:00:00.000Z" };
    const e = entorno({ guardado: reciente });
    e.turno.suscribir("tru", 20_000, () => {});
    expect(e.turno.foto("tru")).toEqual({ filas: [eva], cargo: true, fallo: false, deMemoria: reciente.leidoEn });
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    expect(e.turno.foto("tru")).toEqual({ filas: [ana], cargo: true, fallo: false, deMemoria: null });

    const vieja = entorno({ guardado: { filas: [eva], leidoEn: "2026-12-21T01:00:00.000Z" } });
    vieja.turno.suscribir("tru", 20_000, () => {});
    expect(vieja.turno.foto("tru")).toBe(FOTO_SIN_TURNO);
  });

  it("cada sede tiene su lista y su reloj, y la respuesta de una sede que ya nadie escucha se descarta", async () => {
    const e = entorno();
    const soltarTru = e.turno.suscribir("tru", 20_000, () => {});
    e.turno.suscribir("lima", 20_000, () => {});
    await asentar();
    expect(e.pedidas.map((p) => p.ubicacionId)).toEqual(["tru", "lima"]);
    expect(relojesVivos(e)).toHaveLength(2);
    soltarTru();
    e.pedidas[0].responder([ana]);
    e.pedidas[1].responder([eva]);
    await asentar();
    expect(e.turno.foto("tru")).toBe(FOTO_SIN_TURNO);
    expect(e.turno.foto("lima").filas).toEqual([eva]);
    expect(e.guardadas.map((g) => g.ubicacionId)).toEqual(["lima"]);
  });

  it("el reloj late al ritmo del que más seguido pregunta", () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    const soltarRapido = e.turno.suscribir("tru", 5_000, () => {});
    expect(relojesVivos(e).map((r) => r.ms)).toEqual([5_000]);
    soltarRapido();
    expect(relojesVivos(e).map((r) => r.ms)).toEqual([20_000]);
  });
});
