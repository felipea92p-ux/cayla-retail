// Lo que la portada de Recibir sabe de cada envío (ADR-0781): cuánto falta, si solo falta cerrarlo y qué prendas trae, con su foto. Sale de
// UNA lectura (`retail.fn_portada_de_recibir`, 20261229233000). Lógica pura: aquí se lee lo que manda la base; la pantalla solo lo dibuja.

export const RPC_PORTADA_DE_RECIBIR = "fn_portada_de_recibir";

/** Una prenda de un envío, para su foto. Sin `id`: lo contado que nadie dijo cuál es (o lo de la guía sin prenda elegida), con su categoría. */
export type PrendaDeEnvio = {
  id: string | null;
  nombre: string | null;
  foto: string | null;
  colorHex: string | null;
  prefijo: string | null;
  familia: string | null;
  categoria: string | null;
  enStock: number;
  falta: number;
};

export type EnvioEnPortada = {
  /** La versión que se vio: con ella se cierra o se anula desde la portada. Si alguien lo tocó después, la base lo rechaza. */
  version: number;
  sinAviso: boolean;
  contadas: number;
  enStock: number;
  /** De lo que entró, las que entraron como dañadas (van aparte, no a la venta). 0 si la base todavía no lo manda. */
  danadas: number;
  /** Lo que decía su guía; 0 si llegó sin aviso. */
  esperadas: number;
  /** Prendas que todavía no están en el stock. */
  faltan: number;
  /** Se cierra sin decidir nada: todo lo contado entró y, si traía guía, llegó lo que decía. */
  calza: boolean;
  marcas: string[];
  proveedores: string[];
  proveedorPorConfirmar: boolean;
  /** Marcas a las que hay que elegirles proveedor antes de cerrar (la base no tiene a quién proponer, ADR-0752). */
  sinProveedor: string[];
  modelos: number;
  /** Los nombres de sus prendas, para buscar un envío por lo que trae. */
  nombres: string[];
  /** Hasta 8, primero lo que falta. */
  prendas: PrendaDeEnvio[];
};

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const cifra = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);

function leerPrenda(v: unknown): PrendaDeEnvio | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  return {
    id: texto(r.id),
    nombre: texto(r.nombre),
    foto: texto(r.foto),
    colorHex: texto(r.color_hex),
    prefijo: texto(r.prefijo),
    familia: texto(r.familia),
    categoria: texto(r.categoria),
    enStock: cifra(r.en_stock),
    falta: cifra(r.falta),
  };
}

/** Los envíos de la portada por id. Una fila sin id se descarta; un dato que falta queda en vacío, nunca tumba la pantalla. */
export function leerPortada(data: unknown): Record<string, EnvioEnPortada> {
  if (!Array.isArray(data)) return {};
  return Object.fromEntries(
    data.flatMap((v: unknown): [string, EnvioEnPortada][] => {
      if (!v || typeof v !== "object") return [];
      const r = v as Record<string, unknown>;
      const id = texto(r.id);
      if (!id) return [];
      return [
        [
          id,
          {
            version: cifra(r.version),
            sinAviso: r.sin_aviso === true,
            contadas: cifra(r.contadas),
            enStock: cifra(r.en_stock),
            danadas: cifra(r.danadas),
            esperadas: cifra(r.esperadas),
            faltan: cifra(r.faltan),
            calza: r.calza === true,
            marcas: textos(r.marcas),
            proveedores: textos(r.proveedores),
            proveedorPorConfirmar: r.por_confirmar === true,
            sinProveedor: textos(r.sin_proveedor),
            modelos: cifra(r.modelos),
            nombres: textos(r.nombres),
            prendas: (Array.isArray(r.prendas) ? r.prendas : []).map(leerPrenda).filter((p): p is PrendaDeEnvio => p !== null),
          },
        ],
      ];
    }),
  );
}
