// El layout de la pantalla de control (ADR-0767): existe para probar el medidor, no es una pantalla del ERP.
// Hace lo que hace el layout de un módulo: pregunta quién es la cuenta. La página pregunta lo mismo, y `cache()` lo deja en UNA consulta.
import type { ReactNode } from "react";
import { quienEs } from "./lecturas";

export default async function LayoutDeControl({ children }: { children: ReactNode }) {
  await quienEs();
  return <section>{children}</section>;
}
