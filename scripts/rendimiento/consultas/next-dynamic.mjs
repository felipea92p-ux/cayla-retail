// `next/dynamic`: lo que devuelve se carga después, en el navegador. Para el servidor es una referencia (ADR-0767).
import { referenciaDeCliente } from "./cliente.mjs";

export default function dynamic() {
  return referenciaDeCliente("next/dynamic", "dinamico");
}
