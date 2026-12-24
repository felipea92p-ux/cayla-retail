// `next/link`, `next/image`, `next/script` y `next/form`: componentes de Next que corren en el navegador. Para el servidor son una
// referencia, como cualquier archivo "use client" (ADR-0767).
import { referenciaDeCliente } from "./cliente.mjs";

export default referenciaDeCliente("next", "default");
