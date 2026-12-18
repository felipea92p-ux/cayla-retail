// El borrador de la guía de remisión (Felipe 2026-12-17: «antes de emitir realizamos un borrador de cómo se vería la guía y luego pasamos a
// emitir, como hace SUNAT»). Es el último paso de la hoja: el papel con los datos que van a SUNAT, para revisarlos antes de que salga un
// documento que ya no se deshace. Lógica pura (la pieza `BorradorDeGuia` solo la dibuja): lo que falta dice «—», nunca se inventa, y el
// transporte dice lo mismo que manda `payloadGuiaDe` (en un auto o una moto, ni placa ni conductor: SUNAT los rechaza, T003-1).

import { nombreDelConductor, type ConductorDeGuia, type Modalidad } from "./guias-remision-reglas";

export type PuntoDelBorrador = { sede: string | null; direccion: string | null; ubigeo: string | null; codigo: string | null };

export type EntradaDelBorrador = {
  /** «T001-5» si se corrige una pendiente; null si el número sale al emitir. */
  numero: string | null;
  hoy: string;
  /** «14:35», la hora en que salió (la guía impresa la lee del XML); sin ella, solo la fecha. */
  hora?: string | null;
  modalidad: Modalidad;
  /** `AAAA-MM-DD`: la entrega al transportista (público) o la salida (privado). */
  fecha: string | null;
  empresa: { ruc: string; razon_social: string } | null;
  partida: PuntoDelBorrador;
  llegada: PuntoDelBorrador;
  transportista: { ruc: string; razon_social: string } | null;
  vehiculo: { placa: string; categoria_m1_l: boolean } | null;
  /** Privado en un auto o una moto: no lleva vehículo ni conductor (20261217224000). */
  autoOMoto?: boolean;
  conductor: Pick<ConductorDeGuia, "nombres" | "apellidos" | "numero_documento" | "licencia"> | null;
  /** Las líneas que se declaran. null: las del traslado, que la hoja no tiene a mano (la base las arma, una por prenda). */
  lineas: { codigo: string | null; descripcion: string; cantidad: number }[] | null;
  prendas: number;
  /** El número del traslado, si la guía sale de uno. */
  traslado: number | null;
  pesoKg: number | null;
  bultos: number | null;
  nota: string | null;
};

export type FilaDelBorrador = { rotulo: string; valor: string };

export type Borrador = {
  numero: string;
  emisor: FilaDelBorrador[];
  traslado: FilaDelBorrador[];
  partida: FilaDelBorrador[];
  llegada: FilaDelBorrador[];
  transporte: FilaDelBorrador[];
  bienes: { n: number; codigo: string; descripcion: string; unidad: string; cantidad: number }[];
  /** Cuando la hoja no tiene las líneas (las de un traslado): lo que se declara, en una frase. */
  bienesEnFrase: string | null;
  nota: string | null;
};

const NADA = "—";
const o = (v: string | null | undefined): string => (v && v.trim() !== "" ? v.trim() : NADA);

/** «17/12/2026», como la fecha de un papel de SUNAT. Sin fecha o mal escrita, «—». */
export function fechaDePapel(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : NADA;
}

function punto(p: PuntoDelBorrador): FilaDelBorrador[] {
  return [
    { rotulo: "Sede", valor: p.sede ? `${p.sede}${p.codigo ? ` (anexo ${p.codigo})` : ""}` : NADA },
    { rotulo: "Dirección", valor: o(p.direccion) },
    { rotulo: "Ubigeo", valor: o(p.ubigeo) },
  ];
}

/** El transporte, dicho como lo recibirá SUNAT (lo mismo que arma `payloadGuiaDe`). */
function transporte(e: EntradaDelBorrador): FilaDelBorrador[] {
  if (e.modalidad === "01") {
    return [
      { rotulo: "Modalidad", valor: "Transporte público" },
      { rotulo: "Transportista", valor: o(e.transportista?.razon_social) },
      { rotulo: "RUC", valor: o(e.transportista?.ruc) },
    ];
  }
  const filas: FilaDelBorrador[] = [{ rotulo: "Modalidad", valor: "Transporte privado" }];
  if (e.autoOMoto || e.vehiculo?.categoria_m1_l) {
    return [...filas, { rotulo: "Vehículo", valor: "Auto o moto (categoría M1 o L)" }, { rotulo: "Placa y conductor", valor: "No van en un auto o una moto" }];
  }
  if (!e.vehiculo) return [...filas, { rotulo: "Vehículo", valor: NADA }];
  return [
    ...filas,
    { rotulo: "Placa", valor: e.vehiculo.placa },
    { rotulo: "Conductor", valor: e.conductor ? `${nombreDelConductor(e.conductor)}, DNI ${e.conductor.numero_documento}` : NADA },
    { rotulo: "Licencia", valor: o(e.conductor?.licencia) },
  ];
}

export function armarBorrador(e: EntradaDelBorrador): Borrador {
  const lineas = e.lineas ?? [];
  return {
    numero: e.numero ?? "El número sale al emitir",
    emisor: [
      // Motivo 04: la misma empresa envía y recibe, así que es una sola fila.
      { rotulo: "Remitente y destinatario", valor: e.empresa ? `${e.empresa.razon_social}, RUC ${e.empresa.ruc}` : NADA },
      { rotulo: "Motivo", valor: "Traslado entre establecimientos de la misma empresa" },
    ],
    traslado: [
      { rotulo: "Fecha de emisión", valor: `${fechaDePapel(e.hoy)}${e.hora ? ` ${e.hora}` : ""}` },
      { rotulo: e.modalidad === "02" ? "Inicio del traslado" : "Entrega al transportista", valor: fechaDePapel(e.fecha) },
      ...(e.traslado !== null ? [{ rotulo: "Traslado del ERP", valor: `N.º ${e.traslado}` }] : []),
      { rotulo: "Peso bruto", valor: e.pesoKg !== null && Number.isFinite(e.pesoKg) ? `${Number(e.pesoKg.toFixed(3))} kg` : NADA },
      { rotulo: "Bultos", valor: e.bultos !== null && Number.isFinite(e.bultos) ? String(e.bultos) : NADA },
    ],
    partida: punto(e.partida),
    llegada: punto(e.llegada),
    transporte: transporte(e),
    bienes: lineas.map((l, i) => ({ n: i + 1, codigo: o(l.codigo), descripcion: l.descripcion, unidad: "Unidad", cantidad: l.cantidad })),
    bienesEnFrase:
      e.lineas === null
        ? `${e.prendas} ${e.prendas === 1 ? "prenda" : "prendas"}${e.traslado !== null ? ` del traslado ${e.traslado}` : ""}, una línea por modelo, color y talla.`
        : null,
    nota: e.nota && e.nota.trim() !== "" ? e.nota.trim() : null,
  };
}
