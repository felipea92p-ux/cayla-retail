import { redirect } from "next/navigation";

// Los envíos de quien compra viven en la lista única de Mis compras, en su pestaña (ADR-0782). La dirección de antes lleva ahí.
export default function MisEnviosPage() {
  redirect("/compras/mi-plata?ver=envios");
}
