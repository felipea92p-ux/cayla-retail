// La pantalla de control (ADR-0767): existe para probar el medidor de consultas, no es una pantalla del ERP.
//
// Pide un número conocido de consultas, de las formas en que una pantalla de verdad las pide: dos tablas y una función a la vez, la
// identidad que ya pidió su layout (no suma), una lectura idéntica a otra (Next la junta: no viaja), una lectura del catálogo que se
// guarda entre visitas, y un Server Component de adentro con su propia lectura. Con `?deMas=1` pide UNA consulta más, que es lo que
// el candado tiene que ver: «una pantalla con una consulta de más sale en rojo, y el mensaje dice cuál».
// Con `?romper=1` falla a medias y deja lecturas corriendo: esas lecturas no se le pueden contar a la pantalla que se mide después
// (con `?lenta=1` esa pantalla de después tarda lo suficiente como para que las lecturas sueltas le caigan en medio).
import { createClient } from "@/lib/supabase/server";
import { coloresDelCatalogo, quienEs } from "./lecturas";

export default async function PantallaDeControl({ searchParams }: { searchParams: Promise<{ deMas?: string; romper?: string; lenta?: string }> }) {
  const { deMas, romper, lenta } = await searchParams;
  const supabase = await createClient();
  await quienEs();
  if (romper === "1") await Promise.all([lecturasQueSiguenCorriendo(), Promise.reject(new Error("La pantalla de control falló a propósito"))]);
  if (lenta === "1") await new Promise((listo) => setTimeout(listo, 40));
  await Promise.all([
    supabase.from("cajas").select("id").eq("estado", "abierta"),
    supabase.from("ubicaciones").select("id, nombre"),
    supabase.from("ubicaciones").select("id, nombre"),
    supabase.rpc("fn_horas_de_cierre" as never),
    coloresDelCatalogo(),
  ]);
  return (
    <div>
      <DeAdentro />
      {deMas === "1" ? <LaDeMas /> : null}
    </div>
  );
}

async function DeAdentro() {
  const supabase = await createClient();
  await supabase.from("sububicaciones").select("id");
  return <p>adentro</p>;
}

/** Tarda un rato y recién entonces consulta: cuando lo hace, la pantalla ya falló y el medidor va por la siguiente. */
async function lecturasQueSiguenCorriendo() {
  await new Promise((listo) => setTimeout(listo, 10));
  const supabase = await createClient();
  await Promise.all([supabase.from("cajas").select("id, estado"), supabase.rpc("fn_nombres_personas", { p_ids: [] })]);
}

async function LaDeMas() {
  const supabase = await createClient();
  await supabase.rpc("fn_nombres_personas", { p_ids: [] });
  return null;
}
