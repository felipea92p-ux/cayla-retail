import { cantidadesQueFaltan, esPrimeraFase, type FasePagina, type OrdenPagina } from "./orden-pagina-reglas";
import { lineasDeModeloExistente } from "./orden-tabla-reglas";
import { avisoCorteSinTela } from "./orden-tela-sin-anotar-reglas";
import { telasDeLaOrden } from "./orden-tela-usada-reglas";

// «Terminé» de un toque (ADR-0734, actividad 5b; Felipe 2026-12-08, «Un toque con Deshacer»). En el Taller casi siempre se termina TODO lo que falta de un paso: la hoja nacía
// precargada con eso y la persona solo tenía que confirmar. Ahora el botón del paso lo anota de una vez, y el aviso trae «Deshacer»; «Por talla» abre la hoja de siempre para lo
// que no se terminó entero, con falla o de otro día.
//
// El toque anota EXACTAMENTE lo que la hoja traería sin tocar nada (`cantidadesQueFaltan` → `lineasDeModeloExistente`): misma llamada, mismas cantidades, mismo día (hoy). No
// decide nada que la hoja no decidiera. Cuando la hoja tendría algo que preguntar o avisar, el toque no existe y el botón abre la hoja:
//   - el corte (la primera fase) con una tela que todavía no se anotó: la hoja pregunta cuánto quedó en el estante;
//   - el corte de una orden que no declaró tela: la hoja avisa que no se descuenta nada.
// Lo que depende de la cuenta (que el responsable venga puesto) lo decide el componente, no esta regla: sin responsable, el toque abre la hoja.

export type TermineDeUnToque = {
  /** Lo que viaja a `anotar_termine_con_tela` como `p_lineas`: cada talla y color con lo que le falta. */
  lineas: { variante_id: string; cantidad: number }[];
  total: number;
};

/** Lo que el botón anota de un toque, o `null` si ese paso pide la hoja (nada que terminar, o el corte pregunta o avisa algo de la tela). */
export function termineDeUnToque(fase: FasePagina, datos: Pick<OrdenPagina, "fases" | "lineas" | "insumos">): TermineDeUnToque | null {
  const faltan = cantidadesQueFaltan(fase, datos.fases);
  const lineas = lineasDeModeloExistente(datos.lineas, Object.fromEntries(Object.entries(faltan).map(([id, n]) => [id, String(n)])));
  const total = lineas.reduce((s, l) => s + l.cantidad, 0);
  if (total <= 0) return null;
  // El toque siempre completa el paso: en el corte, eso es lo que hace que la hoja pregunte la tela (o avise que no hay).
  if (esPrimeraFase(fase, datos.fases)) {
    const preguntaLaTela = telasDeLaOrden(datos.insumos).some((t) => t.tipo === "tela" && (t.falta > 0 || t.usado === 0));
    if (preguntaLaTela || avisoCorteSinTela(datos.insumos, true) !== null) return null;
  }
  return { lineas, total };
}

/** Lo que dice el botón: con una sola prenda, «la última»; con más, cuántas. Siempre son todas las que faltan en ese paso. */
export function textoTermineDeUnToque(total: number): string {
  return total === 1 ? "Terminé la última" : `Terminé las ${total}`;
}
