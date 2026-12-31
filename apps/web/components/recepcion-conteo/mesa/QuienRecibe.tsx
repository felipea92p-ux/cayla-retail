import { ShieldCheck, UserRound } from "lucide-react";
import { AvatarPersona } from "@/components/ui/AvatarPersona";
import { MenuAcciones } from "@/components/ui/MenuAcciones";
import { nombresCortos } from "@/lib/nombre-integrante";
import { sinTurno } from "@/lib/recepcion-mesa-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";

/**
 * Quién está recibiendo, en la cabecera del envío: su foto y su nombre en una píldora, y un toque para cambiar de persona. Es el mismo control de `<ComboResponsable>`
 * (la lista de turno, quién está en pausa, la firma), con la cara que cabe en una cabecera; elegir por primera vez lo pide la hoja «¿Quién va a contar?».
 * A quien guarda a su propio nombre (un Admin) o a una terminal con firma de respaldo no se le pide nada: solo se dice. Sin turno no va aquí: el aviso con sus pasos sale debajo.
 */
export function QuienRecibe({ control }: { control: ControlResponsable }) {
  const { estado, lista, elegidoId, sede } = control;
  if (sinTurno(estado)) return null;
  if (estado === "admin" || estado === "respaldo") {
    const admin = estado === "admin";
    return (
      <span
        role="status"
        className="rm-quien"
        data-guia="recepcion.quien-cuenta"
        title={admin ? "Eres Admin: lo que guardes queda a tu nombre, sin autorización." : "Esta terminal no pide responsable: lo que guardes queda a nombre de quien la respalda."}
      >
        <span className="rm-quien-cara">
          <ShieldCheck aria-hidden className="h-4 w-4" />
        </span>
        <span className="rm-quien-nombre">{admin ? "A tu nombre" : (control.firmaDeRespaldo ?? "Sin responsable")}</span>
      </span>
    );
  }
  const personas = [...lista.elegibles, ...lista.enPausa];
  const cortos = nombresCortos(personas.map((p) => p.nombre));
  const elegido = lista.elegibles.find((p) => p.personaId === elegidoId) ?? null;
  const dicho = elegido ? (cortos.get(elegido.nombre) ?? elegido.nombre) : estado === "cargando" ? "Leyendo…" : "¿Quién recibe?"; // unificar-fijo: dice que la lista de turno viene en camino, no es un loader
  return (
    <MenuAcciones
      etiqueta={elegido ? `Recibe ${elegido.nombre.replace(/\.$/, "")}. Cambiar de persona, de turno en ${sede}` : "Elegir quién recibe"}
      guia="recepcion.quien-cuenta"
      deshabilitado={estado === "cargando"}
      cara={{
        clase: "rm-quien",
        contenido: (
          <>
            <span className="rm-quien-cara">{elegido ? <AvatarPersona personaId={elegido.personaId} nombre={elegido.nombre} tamano={32} /> : <UserRound aria-hidden className="h-4 w-4" />}</span>
            <span className="rm-quien-nombre">{dicho}</span>
          </>
        ),
      }}
      items={personas.map((p) => ({
        clave: p.personaId,
        etiqueta: cortos.get(p.nombre) ?? p.nombre,
        elegida: p.personaId === elegidoId,
        motivo: p.enPausa ? "En pausa: no puede firmar" : undefined,
        onSelect: () => control.elegir(p.personaId),
      }))}
    />
  );
}
