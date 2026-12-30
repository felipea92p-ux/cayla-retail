import { redirect } from "next/navigation";

// Las rondas anteriores viven en la lista única de Mis compras, en su pestaña (ADR-0782). La dirección de antes lleva ahí.
export default function HistorialDeRondasPage() {
  redirect("/compras/mi-plata?ver=rondas");
}
