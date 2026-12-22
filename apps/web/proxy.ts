import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { direccionDeSinBase } from "@/lib/base-caida-reglas";
import { RUTA_ELEGIR_SEDE, rutaDeLaVistaGlobal, VALOR_VISTA_GLOBAL } from "@/lib/vista-global";
import { esRutaPublica } from "@/lib/rutas-publicas";
import { pasaComoCron } from "@/lib/rutas-cron";
import { saleDelLogin } from "@/lib/login-aterrizaje";

// Este archivo se llamaba `middleware.ts` hasta Next 16, que renombró la convención a
// `proxy` (el nombre viejo sigue funcionando pero avisa en cada build que está deprecado).
// El nombre importa más de lo que parece: "middleware" se confundía con el de Express —
// algo que corre DENTRO de la app— cuando en realidad es una barrera de red por DELANTE,
// que puede correr en otra región y otro proceso. De ahí que `cache()` de React no
// comparta nada entre este archivo y el render (ver lib/persona.ts).
//
// Cambia solo el nombre del archivo y el de la función; `config.matcher` de abajo sigue
// idéntico. Desde Next 16 corre en runtime Node.js por defecto (antes Edge), así que
// respeta la región de `vercel.json` — ver ADR-0013.
//
// OJO al tocar el matcher: las Server Actions NO son rutas propias — viajan como POST a
// la ruta donde se usan. Si el matcher excluye esa ruta, esta barrera tampoco corre para
// la acción. Por eso cada Server Action valida por su cuenta: `app/actions/sede.ts`
// vuelve a pedir el usuario y su rol antes de escribir la cookie, sin confiar en que este
// archivo la haya cubierto. Toda escritura real de stock pasa además por RPC con
// fn_puede_operar_sede (0012), que es la barrera que de verdad protege los datos.
export async function proxy(request: NextRequest) {
  // Los trabajos programados de Vercel (PL-113, la cola de SUNAT; ADR-0288 G-15, la conservación del club) no traen sesión:
  // traen `Bearer $CRON_SECRET`. Pasan sin tocar cookies y cada ruta vuelve a comprobar la clave (esta barrera puede dejar de
  // cubrirla si alguien cambia el matcher). Solo SUS rutas (`RUTAS_DE_CRON`): la clave no abre ninguna otra pantalla ni API.
  if (pasaComoCron(request.nextUrl.pathname, request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.next();
  }

  // Las páginas públicas del Club CAYLA (ADR-0288 act. g): el registro de cada tienda (`/club/<uuid>`, al que llevan el QR
  // del cartel y el del ticket), la política y los términos. Las abre una clienta sin cuenta. Pasan antes de tocar la
  // sesión —ni la piden ni la refrescan— y antes de la barrera de CAYLA Global (un aparato de la tienda con la cookie
  // «global» las abriría igual). También las acciones del registro, que viajan como POST a esa misma ruta y se validan
  // solas (`app/actions/club-registro.ts`). Solo esas tres formas: ver `lib/rutas-publicas.ts`.
  if (esRutaPublica(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  // La pantalla que se pidió, para que quien la necesite del lado del servidor sepa a dónde volver (`/sin-base` cuando la base no
  // responde: `lib/persona-actual.ts`). Se pisa siempre: lo que llegue de afuera con este nombre no vale.
  request.headers.set("x-cayla-ruta", request.nextUrl.pathname + request.nextUrl.search);

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // getClaims() en vez de getUser(): el proyecto firma los JWT con clave asimétrica
  // (ES256, ver /auth/v1/.well-known/jwks.json), así que la verificación se hace LOCAL
  // con WebCrypto — sin viaje de red. getUser() siempre preguntaba al servidor de Auth,
  // y como este archivo corre en una invocación distinta del render, ese mismo viaje se
  // pagaba dos veces por navegación (acá y en lib/persona.ts). — ADR-0013.
  //
  // Lo que NO cambia: si el token está por vencer, getClaims() refresca la sesión antes
  // de validar, igual que antes; el setAll() de arriba sigue escribiendo las cookies
  // nuevas. Y si algún día el proyecto volviera a firmar con secreto simétrico, getClaims()
  // cae solo al viaje de red — se comporta como hoy, no se rompe.
  const { data: verificado, error: errorDeSesion } = await supabase.auth.getClaims();
  const haySesion = verificado?.claims != null;
  // «No pude comprobar la sesión» no es «no hay sesión» (ADR-0450). Si el access token venció y renovarlo falló porque Auth no
  // respondió (la base caída, un corte), la persona sigue con su sesión abierta: mandarla al login la hacía escribir su contraseña
  // en una pantalla que tampoco podía hablar con la base. Lo mismo hace la tienda (`apps/tienda/proxy.ts`, «no_se»).
  const noSePudoComprobar = !haySesion && errorDeSesion != null && isAuthRetryableFetchError(errorDeSesion);

  const isLoginPage = request.nextUrl.pathname.startsWith("/login");
  const isAuthCallback = request.nextUrl.pathname.startsWith("/auth");
  const isApi = request.nextUrl.pathname.startsWith("/api/");

  if (noSePudoComprobar && !isLoginPage && !isAuthCallback) {
    // A una ruta de API, un 503 que quien llama distingue de «sesión vencida» (el 401 de abajo hace que se pida volver a entrar).
    if (isApi) {
      return NextResponse.json(
        { error: "No hay conexión con la base. Tu sesión sigue abierta; vuelve a intentarlo en un momento.", codigo: "base_no_responde" },
        { status: 503, headers: { "Retry-After": "15", "Cache-Control": "no-store" } },
      );
    }
    // A una pantalla, la que espera y vuelve sola. Una acción de servidor (POST) sigue de largo: falla con su propio aviso y lo que
    // la persona escribió se queda en la pantalla.
    if (request.method === "GET" || request.method === "HEAD") {
      return NextResponse.redirect(new URL(direccionDeSinBase(request.nextUrl.pathname + request.nextUrl.search), request.url));
    }
    return response;
  }

  if (!haySesion && !isLoginPage && !isAuthCallback) {
    // A una pantalla se la manda al login; a una ruta de API, no. Un `fetch()`
    // sigue el redirect en silencio, recibe el HTML del login y revienta al
    // intentar leerlo como JSON — el formulario terminaba diciendo "no se pudo
    // consultar" cuando lo que pasó fue que la sesión venció. Con esto, quien
    // llama recibe un 401 que puede distinguir y explicar.
    if (isApi) {
      return NextResponse.json({ error: "Sesión vencida. Vuelve a entrar." }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Si viene con ?error=sin_persona, se queda en /login mostrando el aviso — si no,
  // entraría en un bucle infinito con requirePersonaActual() (login.tsx/lib/persona.ts),
  // que manda para acá cuando el usuario está autenticado pero no tiene fila en `personas`.
  // Solo al abrir la página: el POST de la Server Action del login (`marcarCambioDeCuenta`) viaja aquí con la sesión recién
  // abierta y tiene que llegar (`saleDelLogin`, lib/login-aterrizaje.ts).
  const tieneError = request.nextUrl.searchParams.has("error");
  if (isLoginPage && saleDelLogin({ haySesion, metodo: request.method, tieneError })) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // ADR-0275: en CAYLA Global (la cookie de la sede dice «global») una pantalla que trabaja en UNA sede no se abre con
  // los datos de la sede donde trabaja la persona bajo el título «CAYLA Global»: lleva a elegir sede. El Inicio sí se abre
  // (ADR-0322: para el Admin es el Observatorio, de toda CAYLA; a quien no es Admin la página lo manda al tablero). Una sola barrera para todas las rutas, tengan o no `exigirModulo`. Solo navegaciones GET: una Server
  // Action viaja como POST a la ruta donde se usa y se valida sola. No es un permiso —la cookie «global» solo la escribe
  // `cambiarUbicacionActiva` después de preguntarle a la base, y cada pantalla vuelve a preguntar—, es la perspectiva.
  const ruta = request.nextUrl.pathname;
  if (
    haySesion &&
    request.method === "GET" &&
    !isLoginPage &&
    !isAuthCallback &&
    request.cookies.get("cayla_ubicacion_activa")?.value === VALOR_VISTA_GLOBAL &&
    !rutaDeLaVistaGlobal(ruta)
  ) {
    const url = request.nextUrl.clone();
    url.search = "";
    url.pathname = RUTA_ELEGIR_SEDE;
    url.searchParams.set("desde", ruta);
    const redireccion = NextResponse.redirect(url);
    // Si getClaims() refrescó la sesión en esta misma petición, las cookies nuevas viajan con la redirección.
    response.cookies.getAll().forEach((c) => redireccion.cookies.set(c));
    return redireccion;
  }

  return response;
}

export const config = {
  // `sw.js` y `sin-conexion.html` (ADR-0210) tampoco pasan por la sesión: el navegador pide el service worker sin
  // cookies de la app a veces, y un redirect a /login lo rompería; la página sin conexión no tiene nada privado.
  // `mac-etiquetas/` (ADR-0304), igual: el instalador del ayudante se baja con `curl`, sin sesión; redirigido al login,
  // Terminal recibía HTML y la instalación fallaba. Son dos scripts públicos, sin datos.
  // `windows-etiquetas/` (ADR-0750), por lo mismo: PowerShell baja el instalador con `irm … | iex`, sin sesión; redirigido al
  // login, `iex` recibía la pantalla de ingreso. También son dos scripts públicos, sin datos.
  // `manifest.webmanifest` (ADR-0582), igual: el navegador lo pide sin cookies; redirigido al login, el ERP no se podía instalar.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js|sin-conexion\\.html|manifest\\.webmanifest|mac-etiquetas/|windows-etiquetas/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
