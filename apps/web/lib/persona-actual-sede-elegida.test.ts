import { beforeEach, describe, expect, it, vi } from "vitest";

// La sede que un líder elige con el selector de arriba (la cookie `cayla_ubicacion_activa`). Hasta ADR-0765, `requirePersonaActualV2`
// la buscaba con una consulta más en CADA pantalla (`ubicaciones` por id y activa); ahora la saca del vocabulario de sedes guardado.
// Aquí se corre la función de verdad y se comprueba que decide lo mismo que esa consulta: la sede elegida si existe y está activa, y
// si no (o si la lista no se pudo leer), la propia. Y que no le pregunta nada a quien no eligió otra sede.

const estado = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  esLider: true,
  veGlobal: false,
  sedes: [] as { id: string; nombre: string; tipo: string; activo: boolean }[],
  fallaLaLista: false,
  lecturasDeSedes: 0,
  consultasPorId: 0,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub: "cuenta-1" } }, error: null }) },
    rpc: (nombre: string) => {
      const sesion = {
        resumen: [{ nombre: "Ana Líder", es_lider: estado.esLider, ubicacion_id: "u-lim", ubicacion_nombre: "Tienda Lima", ubicacion_tipo: "tienda" }],
        terminal: null,
        modulos: [{ clave: "vender", completo: true }, ...(estado.veGlobal ? [{ clave: "cayla_global", completo: true }] : [])],
        persona_id: "p-1",
        es_admin: false,
        pantalla_principal: null,
      };
      return Promise.resolve(nombre === "fn_mi_sesion" ? { data: sesion, error: null, status: 200 } : { data: null, error: null, status: 200 });
    },
    // La consulta de antes: si alguien vuelve a buscar la sede por id en la base, esta cuenta lo delata.
    from: () => {
      estado.consultasPorId++;
      return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }), maybeSingle: async () => ({ data: null, error: null }) }) }) };
    },
  }),
}));
vi.mock("@/lib/base-caida-reglas", () => import("./base-caida-reglas"));
vi.mock("@/lib/mi-sesion-reglas", () => import("./mi-sesion-reglas"));
vi.mock("@/lib/modulos", () => import("./modulos"));
vi.mock("@/lib/vista-global", () => import("./vista-global"));
vi.mock("@/lib/vocabularios-copia", () => ({
  sedesSinPuerta: async () => {
    estado.lecturasDeSedes++;
    if (estado.fallaLaLista) throw new Error("No se pudo leer las ubicaciones: la base no respondió");
    return estado.sedes;
  },
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (nombre: string) => (nombre === "cayla_ubicacion_activa" && estado.cookie ? { value: estado.cookie } : undefined) }),
  headers: async () => new Headers(),
}));

async function dondeQueda() {
  const { requirePersonaActualV2 } = await import("./persona-actual");
  const p = await requirePersonaActualV2();
  return { ubicacionId: p.ubicacionId, etiqueta: p.ubicacionEtiqueta, tipo: p.ubicacionTipo, propia: p.sedePropiaId, vista: p.vista };
}

const EN_LIMA = { ubicacionId: "u-lim", etiqueta: "Tienda Lima", tipo: "tienda", propia: "u-lim", vista: "sede" };

beforeEach(() => {
  vi.resetModules();
  estado.cookie = undefined;
  estado.esLider = true;
  estado.veGlobal = false;
  estado.sedes = [
    { id: "u-lim", nombre: "Tienda Lima", tipo: "tienda", activo: true },
    { id: "u-tal", nombre: "Taller", tipo: "taller", activo: true },
    { id: "u-tru", nombre: "Tienda Trujillo", tipo: "tienda", activo: true },
    { id: "u-vieja", nombre: "Tienda cerrada", tipo: "tienda", activo: false },
  ];
  estado.fallaLaLista = false;
  estado.lecturasDeSedes = 0;
  estado.consultasPorId = 0;
});

describe("la sede elegida por un líder sale del vocabulario de sedes", () => {
  it("eligió otra sede activa: queda parado en ella, con su nombre y su tipo; su sede propia no cambia", async () => {
    estado.cookie = "u-tal";
    expect(await dondeQueda()).toEqual({ ubicacionId: "u-tal", etiqueta: "Taller", tipo: "taller", propia: "u-lim", vista: "sede" });
    expect(estado.lecturasDeSedes).toBe(1);
    expect(estado.consultasPorId).toBe(0);
  });

  it("eligió una sede que ya no está activa, o que no existe: queda en la suya (como `.eq(\"activo\", true)` sin fila)", async () => {
    estado.cookie = "u-vieja";
    expect(await dondeQueda()).toEqual(EN_LIMA);
    vi.resetModules();
    estado.cookie = "u-que-no-existe";
    expect(await dondeQueda()).toEqual(EN_LIMA);
  });

  it("la lista de sedes no se pudo leer: queda en la suya, sin caerse (la base vuelve a validar cada operación)", async () => {
    estado.cookie = "u-tru";
    estado.fallaLaLista = true;
    expect(await dondeQueda()).toEqual(EN_LIMA);
  });
});

describe("a quien no eligió otra sede no se le pregunta nada", () => {
  it("un líder sin cookie, o con la cookie de su propia sede", async () => {
    expect(await dondeQueda()).toEqual(EN_LIMA);
    vi.resetModules();
    estado.cookie = "u-lim";
    expect(await dondeQueda()).toEqual(EN_LIMA);
    expect(estado.lecturasDeSedes).toBe(0);
  });

  it("una integrante con una cookie de sede: la cookie no vale para ella y no se lee la lista", async () => {
    estado.esLider = false;
    estado.cookie = "u-tru";
    expect(await dondeQueda()).toEqual(EN_LIMA);
    expect(estado.lecturasDeSedes).toBe(0);
  });

  it("quien mira CAYLA Global: la vista es global y tampoco se lee la lista", async () => {
    estado.veGlobal = true;
    estado.cookie = "global";
    expect(await dondeQueda()).toMatchObject({ ubicacionId: "u-lim", propia: "u-lim", vista: "global" });
    expect(estado.lecturasDeSedes).toBe(0);
  });
});
