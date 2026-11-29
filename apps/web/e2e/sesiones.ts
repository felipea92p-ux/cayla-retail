// Dónde guarda el arranque las cookies de cada cuenta del seed (fuera de git: `e2e/.sesion/`).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Cuenta } from "./entorno";

export const DIR_SESIONES = join(dirname(fileURLToPath(import.meta.url)), ".sesion");
export const archivoDeSesion = (cuenta: Cuenta) => join(DIR_SESIONES, `${cuenta}.json`);
