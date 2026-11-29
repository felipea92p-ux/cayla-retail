// El arranque de las pruebas del dinero (ADR-0723): revisa los candados y entra UNA vez con cada cuenta del seed. Las cookies
// quedan en `e2e/.sesion/` (fuera de git) y cada prueba parte de ellas, sin volver a pasar por el login.

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { valor } from "./base";
import { BASE_URL, CANAL, CLAVE_DEL_SEED, CUENTAS, exigirBaseDesechable, type Cuenta } from "./entorno";
import { archivoDeSesion, DIR_SESIONES } from "./sesiones";

async function entrar(cuenta: Cuenta) {
  const navegador = await chromium.launch({ channel: CANAL });
  try {
    const pagina = await navegador.newPage();
    await pagina.goto(`${BASE_URL}/login`);
    // El formulario se escribe recién cuando React tomó la página: si no, el estado queda vacío y el servidor responde 400.
    await pagina.waitForLoadState("networkidle");
    await pagina.locator('input[type="email"]').fill(CUENTAS[cuenta].correo);
    await pagina.locator('input[type="password"]').fill(CLAVE_DEL_SEED);
    await pagina.locator('button[type="submit"]').click();
    await pagina.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60_000 });
    await pagina.context().storageState({ path: archivoDeSesion(cuenta) });
  } finally {
    await navegador.close();
  }
}

export default async function arranque() {
  exigirBaseDesechable();
  // Es la base del seed (datos inventados) y no otra: si no está la cuenta de Felipe del seed, no se toca nada.
  if (valor(`select count(*) from auth.users where email = '${CUENTAS.felipe.correo}'`) !== "1") {
    throw new Error("La base de las pruebas no es la del seed (falta felipe@cayla.local): no se corre nada.");
  }
  mkdirSync(DIR_SESIONES, { recursive: true });
  for (const cuenta of Object.keys(CUENTAS) as Cuenta[]) await entrar(cuenta);
}
