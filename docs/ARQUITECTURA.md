# Arquitectura de cayla-retail

> ⚠️ **Para el MODELO DE DATOS, este archivo ya no es la fuente.** Ve a
> **[`docs/datos/`](datos/README.md)**: ahí el diccionario se regenera desde la base real
> y no puede envejecer en silencio. Este documento sigue siendo el mapa del grafo
> rutas↔lib↔RPC del front, pero su foto del esquema quedó vieja — las afirmaciones que el
> SQL no respalda están listadas con archivo y línea en
> [`docs/datos/13-PROMESAS-INCUMPLIDAS.md`](datos/13-PROMESAS-INCUMPLIDAS.md).

> Mapa de referencia del sistema completo: negocio, stack, modelo de datos y
> el grafo de conexiones real entre rutas, componentes, `lib/` y la base de
> datos. Generado el 2026-09-04 leyendo el código fuente (no la visión de
> `CLAUDE.md`, que describe una arquitectura futura hipotética NestJS/Prisma —
> ver nota al final). Si el código cambia, este documento se desactualiza:
> no es la fuente de verdad, es un mapa para orientarse rápido.

---

## 1. Qué es CAYLA

CAYLA es retail de indumentaria y bisutería peruana con producción textil
propia: 3 tiendas (TRU-Trujillo, AQP-Arequipa, LIM-Lima) más un Taller en
Lima que corta, confecciona y termina prendas. Antes de este sistema, la
operación se llevaba en un Excel llamado "SINATRA" (ventas 2026 medidas ahí:
S/438k TRU, S/177k AQP, S/30k LIM). `cayla-retail` es el ERP que lo
reemplaza: inventario, ventas de tienda, producción del Taller y
contabilidad, todo sobre una misma base de datos.

CAYLA comparte dueño (Felipe) y algunas sedes con otro sistema, **cayla-
dynamic** (RR.HH. / personas), pero son dos repos y dos dominios de negocio
distintos que hoy conviven en el mismo proyecto de Supabase — ver §7.

---

## 2. Stack y decisión de arquitectura

| Capa | Tecnología |
|---|---|
| Monorepo | pnpm workspaces + Turborepo |
| Frontend/servidor | Next.js (App Router: Server Components + Server Actions) |
| Base de datos | Postgres vía Supabase, **Row Level Security** + funciones RPC `security definer` |
| Tipos/validación compartida | `packages/shared` (Zod, enums), `packages/database` (tipos generados del schema) |
| Idioma del esquema | Español, tablas en `snake_case`, sin `tenant_id` |

**Decisión ya tomada (2026-07-16, documentada en `CLAUDE.md`):** no se migra
a NestJS + Prisma + inglés + `tenant_id`, que era el diseño de referencia
original. Se construye sobre lo que ya existe y está verificado:
**Next.js + Supabase con RLS**, tablas en español, CAYLA como único tenant
(la sede reemplaza la dimensión de aislamiento que en un SaaS multi-tenant
resolvería `tenant_id`). Esa combinación NestJS/Prisma queda como visión de
referencia para el día que CAYLA venda el sistema a otra marca — no es una
tarea pendiente de hoy.

**Cómo se escriben las políticas (ADR-0176, 2026-09-22):** las funciones de permisos
(`fn_es_lider()`, `fn_puede_editar_catalogo()`, …) van envueltas en `(select …)` y
`fn_puede_operar_ubicacion(col)` se abre en `(select fn_es_lider()) or col = (select
fn_ubicacion_actual_persona())`. Así Postgres las evalúa una vez por consulta y no una vez
por fila: con 24 mil movimientos, eso es la diferencia entre 57 s y 14 ms. Toda migración
que cree políticas termina con `select retail.fn_rls_una_vez_por_consulta();`.

---

## 3. Cómo se conecta todo (el grafo real)

```mermaid
flowchart TB
    subgraph Cliente["Navegador"]
        UI["Componentes 'use client'\n(components/*.tsx)"]
    end

    subgraph Next["Next.js App Router (apps/web)"]
        Rutas["Rutas — Server Components\n(app/(app)/**/page.tsx)"]
        Actions["Server Actions\n(app/actions/*.ts)"]
        Lib["lib/*.ts\nlectura + cálculo de negocio"]
    end

    subgraph DB["Postgres / Supabase — schema retail"]
        RPC["Funciones RPC\nsecurity definer"]
        Tablas["Tablas + RLS"]
    end

    UI -- "supabase.rpc(...) / insert-update directo" --> RPC
    UI -- "Server Action" --> Actions
    Rutas -- "await lib.getX(persona)" --> Lib
    Lib -- "solo SELECT" --> Tablas
    RPC -- "transacción" --> Tablas
    Actions --> Tablas
```

**Patrón consistente en todo el repo:**
- **Lectura** (armar una pantalla): la ruta (Server Component) llama a
  `lib/*.ts`, que hace `SELECT` puro contra Postgres. Ningún archivo de
  `lib/` escribe ni llama RPCs.
- **Escritura** (mutar dinero, stock o producción): el componente cliente
  llama **directo** `supabase.rpc('nombre_funcion', ...)`. Las mutaciones
  no pasan por `lib/`. La única excepción es `SedeSwitcher`, que usa la
  Server Action `cambiarSedeActiva` (cambia una cookie, no datos de negocio).
- Todos los imports de `lib/` usan el alias `@/lib` (0 imports relativos),
  y los tipos/enums compartidos vienen de `@cayla-retail/shared` y
  `@cayla-retail/database`.
- **Consultas por petición (ADR-0767, 2026-12-22):** el cliente de Supabase del servidor (`lib/supabase/server.ts`) recibe un `fetch` que
  cuenta las consultas de cada petición (`lib/consultas-por-peticion.ts` y `-servidor.ts`: solo nombres de tabla o función, cuentas y
  milisegundos). En desarrollo deja una línea por petición; en producción, la línea `consultas_por_peticion` desde 30 consultas
  (`CONSULTAS_AVISO_DESDE`). El tope de consultas a la vez (`CONSULTAS_A_LA_VEZ`) nace apagado. El presupuesto por pantalla vive en
  `scripts/rendimiento/consultas.json` y lo vigila el CI (`pnpm rendimiento:consultas`; se acepta con `pnpm rendimiento:consultas:aceptar`).
- **Avisos en vivo por Broadcast (ADR-0759, 2026-12-22):** `stock` y `ventas` ya no se escuchan por Postgres Changes. Tres disparadores por
  sentencia en cada tabla llaman a `retail.fn_tiempo_real_avisar()`, que manda UN aviso sin datos por sede y por transacción al tema
  `retail:sede:<id>` (`realtime.send`); una venta nunca falla por el aviso. La web escucha un canal privado por sede
  (`lib/useCambiosEnVivo.ts` + `lib/cambios-en-vivo-reglas.ts`; lo usan `useStockEnVivo`, `useCajaEnVivo`, `useRefrescoEnVivo` y
  `impresion/EstacionActiva.tsx`) y vuelve a leer por sus puertas de siempre. Quién escucha cada canal lo decide la política
  `retail_tiempo_real_escuchar` de `realtime.messages` (`fn_tiempo_real_puede_escuchar`: quien puede operar esa sede). Migraciones
  `20261223015000` (avisos y política) y `20261223020000` (saca las dos tablas de la publicación; se pega DESPUÉS de publicar la web).
  `pnpm pruebas:tiempo-real-broadcast`.

### 3.1 Mapa por dominio (ruta → lib → componentes → RPC/tablas)

**Inicio (`/`)**
- **«Tu piso» (ADR-0395, 2026-10-13):** en el Inicio de una TIENDA (no terminal), `<Suspense>` con `components/inicio/PisoDelInicio.tsx` (Server Component async; sin módulo nuevo: cada tarjeta la ve quien ve `frescura` o `plan_piso`). Qué se dice vive en `lib/inicio-piso-reglas.ts` (`pisoQueSeVe`, `vistaFrescuraInicio`, `vistaPlanInicio`, `vistaPisoInicio`; pura, con su prueba). Lecturas que nunca lanzan (`LecturaParaElInicio`: ok / no aplica / falló): `getPisoDeFrescuraParaElInicio` (`lib/frescura.ts`: `rpcFrescura` + `armarFrescuraSede` + `puertaDelPiso`, una sola tienda, sin caché) y `getPisoDelPlanParaElInicio` (`lib/plan-piso-servidor.ts`: `armarPropuesta` + `getCapacidadPisoConEstado`). La barra y la línea de porcentajes (`segmentosDelPiso`, `lineaDelPiso`) viven en `lib/frescura-piso.ts` y las usan también `FrescuraPiso` y `FrescuraRed`. Lleva a `/gestion/frescura` y `/gestion/plan-del-piso`. Guía: paso `piso` de `GUIA_INICIO`.
- **Entrar sin pasar por el Inicio (2026-10-13, ADR-0136 act. e):** el login (`app/login/page.tsx`) pregunta a `/api/aterrizaje` a qué pantalla entra la
  cuenta y navega UNA vez ahí (`router.replace`, sin `router.refresh()`); con el colibrí, la app recién abierta no se muestra hasta que el velo tapa la
  pantalla (`EsperaAlVelo` de `components/login/EntradaColibri.tsx`, montada en `app/(app)/layout.tsx`; la espera vive en `lib/entrada-estado.ts`,
  `veloPendiente`). Lo que hace el login con la respuesta, en `lib/login-aterrizaje.ts` (si no sabe, va a `/`). **Antes de navegar, el navegador
  olvida lo que aprendió sin esta cuenta (2026-11-16):** a la par de la pregunta, el login llama a la Server Action `marcarCambioDeCuenta`
  (`app/actions/entrada.ts`), que borra una cookie y así vacía la caché de rutas de Next; sin eso, una precarga de `/` hecha sin sesión al salir
  dejaba la entrada en «Entrando…». El proxy no redirige ese POST a `/login` (`saleDelLogin`). ADR-0136 act. 2026-11-16.
- `app/(app)/page.tsx`: aterriza según el rol (`aterrizajeDe`, la misma regla del login: pantalla principal, terminal, CAYLA Global salvo el Admin) y, si se queda, arma «Hoy», «Te toca», accesos y «Equipo de hoy»
  (`lib/inicio.ts`, `lib/inicio-reglas.ts`, `lib/inicio-avisos.ts`; ADR-0225). **Una cuenta de almacén** (`esPerfilAlmacen`: no vende, ve Productos,
  puede crear productos y recibe) usa su propio cuerpo: `components/inicio-almacen/InicioAlmacen.tsx` (cabina «Nuevo producto», «Te toca», «Nuevo en el
  catálogo», pulso, en camino, por colgar y accesos; botón fijo de celular `DockAlmacen`). Lecturas: `lib/inicio-almacen.ts`
  (`getInicioAlmacen`: productos nuevos, fotos, por completar, por recibir, el piso de la sede —el bloque «Por colgar» y el aviso
  «Baja al piso N tallas por colgar» (o «Cuadrar el piso» con las tallas que esperan): UNA lectura del motor del piso
  (`fn_piso_plan_lectura` → `lib/piso-plan.ts`) pasada como filas (`filasDelPiso`) por `porColgarDeLaSede`, la MISMA cuenta de
  «Para hoy» y del filtro «Hoy» de Existencias (ADR-0331 act. b; lo vigila `lib/inicio-almacen-reglas.test.ts`)—, movimientos de
  hoy, en camino), cada una tolerante.
  Reglas puras con pruebas: `lib/inicio-almacen-reglas.ts`. La sigla de la sede donde se registró cada producto sale de `fn_producto_origen` (tabla `producto_origen` + disparador en `productos`, migración `20260930170000`; `components/inicio-almacen/ChipSede.tsx`). Estilos: `app/estilos/inicio-almacen.css` (clases `ia-*`, bloque «AMBIENTE» aislado). Ocupa todo el ancho del `<main>`: el marcador `data-ancho-completo` de `InicioAlmacen` le quita el tope de 64 rem que `AppShell` pone por defecto (`has-[[data-ancho-completo]]:max-w-none`; `lib/ancho-completo.test.ts`). ADR-0292.
  **Aviso del líder «Pérdidas que se repiten»** (ADR-0328 act. 14): `getFuentesAvisos` → `lib/perdidas.ts:getAvisoPerdidas` (los últimos 30 días
  de `fn_perdidas_resumen` por la regla `perdidasQueSeRepiten`) → clave `perdidas` de `avisosInicio`, que lleva a
  `/inventario/movimientos?vista=perdidas` filtrada si es un solo hallazgo.
- **Una cuenta Admin** (`persona.esAdmin`) tiene el **Observatorio** (ADR-0322): `components/observatorio/Observatorio.tsx` (raíz: estado, lectura cada
  30 s, teclado, «Repetir el día»), `Mapa.tsx` (zoom y transformación del contorno, cuadro a cuadro sobre el DOM), `PanelGlobal.tsx`, `PanelTienda.tsx`
  (Ritmo, Productos, Equipo, Stock), `Abajo.tsx` (Taller y «Por revisar»), `piezas.tsx` (odómetro, cifras, anillos, trazos, control segmentado) e
  `iconos.tsx`. Lecturas: `lib/observatorio.ts` (`getDatosObservatorio` → RPC `fn_observatorio`; `getAvisosObservatorio`, sobre las lecturas de caja,
  por regularizar, traslados, apartados, por pagar, fotos, SUNAT, devoluciones y «Pérdidas que se repiten» (ADR-0328 act. 14: `fn_perdidas_resumen`
  de los últimos 30 días de cada tienda por `perdidasQueSeRepiten`, armado en `avisoPerdidasObs`); `getTallerObservatorio`; `getDatosTienda` → RPC
  `fn_observatorio_tienda` + ritmo de Existencias + traslados). Cuentas puras: `lib/observatorio-reglas.ts`; geometría del mapa:
  `lib/observatorio-mapa.ts` y sus contornos generados `lib/observatorio-mapa-datos.ts` (INEI, MPL-2.0; `scripts/observatorio/contornos.py`).
  Estilos: `app/estilos/observatorio.css` (clases `o-*` bajo `.obs`, modo oscuro listo bajo `[data-tema="oscuro"]`). Es el único Inicio que se abre en
  CAYLA Global; si `fn_observatorio` falla, el Admin ve el Inicio de siempre. Todo el ancho, como el de almacén.

**Identidad y sede**
- `lib/persona.ts` (`requirePersonaActual`, cacheado) resuelve rol
  (`lider`/`integrante`) y sede activa desde `personas` + cookie
  `cayla_sede_activa`. Se usa en *todas* las rutas. El permiso real lo
  valida el servidor vía `fn_puede_operar_sede` — la cookie es solo UX.
- `(app)/layout.tsx` → `AppShell.tsx` (shell de navegación de todo el app) +
  `SedeSwitcher.tsx` → Server Action `cambiarSedeActiva`. Monta además `SedeActiva.tsx` (la sede activa como contexto
  de cliente, de donde sale `x-ubicacion`).
- **Modo oscuro (ADR-0336, 2026-10-05; sin base de datos).** Preferencia del aparato: `app/layout.tsx` pone en el `<head>` el script
  `SCRIPT_TEMA_ANTES_DE_PINTAR` (de `lib/tema-reglas.ts`) que lee `localStorage["cayla-tema"]` y fija `data-tema` en `<html>` antes de
  pintar; `components/ui/BotonTema.tsx` (en `AppShell`, entre «Actividad» y `SedeSwitcher`) lo alterna con una transición de vista
  (`lib/tema-cliente.ts`). Los tokens oscuros viven en `app/estilos/tema.css` (mismos nombres que `globals.css`, `tinta` y `crema`
  intercambiados, dentro de `@media screen`: imprimir sale en claro), junto con `.papel-fijo` (papel físico: tokens claros) y el
  piso de legibilidad del texto tenue. Candado de CI: `lib/tema-tokens.test.ts` (tokens sincronizados, contraste, toda
  `var(--color-…)` existe) y `lib/tema-colores.test.ts` + `lib/tema-colores-archivos.ts` (ningún color suelto en la interfaz; deuda 0).
  Herramienta de auditoría: `apps/web/tema/` (`pnpm --filter web tema:auditar`; cuentas de prueba con `pnpm --filter web tema:cuentas`;
  escenarios en `tema/escenarios/registro.mjs`). Páginas fuera del `(app)` que dibujan sin `globals.css` (`app/global-error.tsx`,
  `public/sin-conexion.html`) llevan su propia paleta y leen la misma preferencia. Las tres páginas públicas del club se quedan en claro.
- **Quién firma vs. quién tiene permiso (ADR-0161/0162, rama `claude/responsable-y-roles-spike`, sin pegar en
  producción).** Son dos preguntas distintas y viven en funciones distintas:
  - **Quién FIRMA** (`usuario_id`, `creado_por`, `*_por`): `retail.fn_actor_persona_id(p_de_tienda)`. Con sesión de
    **terminal** devuelve la persona del encabezado `x-responsable`, siempre, y exige que esté activa, con acceso a retail
    y **presente ahora** en la tienda de la terminal (`fn_persona_presente`); si no, lanza 42501 con `hint`
    `responsable_requerido` | `responsable_sin_acceso` | `responsable_no_presente`. Con sesión de **persona** devuelve a la
    persona misma, salvo en una operación de tienda (`p_de_tienda = true`) donde llegue `x-responsable` (o donde
    `fn_exige_responsable()` esté encendido): entonces exige también `x-ubicacion` (`ubicacion_requerida`) y la misma
    presencia. `x-momento` (hora de la venta sin conexión, acotada a 7 días atrás y 5 min adelante) reemplaza a `now()`
    al validar la presencia. La F3 cambió en 65 funciones la búsqueda `select id into v_persona from personas where
    auth_user_id = auth.uid()` por esta llamada: 36 de tienda (`true`) y 29 que no (`false`: Compras, Producción,
    Colaboradores — firman siempre a nombre de quien inició sesión).
  - **Quién tiene PERMISO**: sigue siendo la **cuenta** (`auth.uid()`): `fn_es_lider`, las cinco `fn_puede_*`,
    `fn_tiene_acceso_retail`. Una terminal nunca es líder aunque la responsable elegida lo sea; si no, elegir a una líder
    en el combo (sin PIN) daría sus poderes a cualquiera. Excepciones decididas por Felipe: una terminal **descuenta sin
    tope** (`registrar_venta`: tope NULL) y **libera cualquier apartado** (`liberar_apartado` y `puede_liberar` de
    `listar_apartados`).
  - **`fn_exige_responsable()`**: interruptor, hoy `select false`. Mientras esté apagado, una persona que no manda
    `x-responsable` sigue firmando a su nombre; las terminales lo exigen siempre. Se enciende con un `create or replace`
    cuando la web publicada ya mande el encabezado en todas las pantallas de tienda.
  - **La web:** `lib/responsable-reglas.ts` (puro, con test: lista del combo desde `fn_asesoras_de_turno`, estado del
    combo, `firmar(consulta, firma)` que agrega los encabezados con `.setHeader`, `firmaDeEncabezados` para las rutas
    `/api/*`, traducción de los `hint`), `lib/useDeTurno.ts` (lee la asistencia), `lib/useResponsable.ts` (el estado:
    vacío siempre, vuelve a vacío al guardar) y `components/ComboResponsable.tsx` (el combo; botón apagado hasta
    elegir, bloqueo si no hay nadie presente). Pantallas conectadas: Punto de venta y ventas sin conexión, Caja,
    Cambios, Devoluciones, Facturación, Inventario (ajuste, apartados, piso, dañadas, conteo, traslados) y Catálogo. La
    lista completa y lo que queda fuera a propósito: ADR-0161, sección «F4b».
- `/colaboradores` (solo líder; ADR-0145, ADR-0148 y ADR-0157) → `lib/colaboradores.ts` (lecturas: `fn_colaboradores`,
  `fn_colaboradores_pendientes`, `fn_colaboradores_suspendidos`, `fn_colaboradores_inactivos`, `fn_colaboradores_actividad`,
  `fn_dynamic_disponibles`, y `fn_asesoras_de_turno` por sede para el punto «de turno hoy») → `ColaboradoresPanel.tsx` (dos secciones —Equipo y Roles y
  accesos—, y «Actividad del equipo» en `colaboradores/ActividadEquipo.tsx`, que lee `fn_actividad` de los módulos colaboradores y roles; ADR-0172, ADR-0340 y ADR-0343) → `colaboradores/EquipoLista.tsx` (la lista por sede, con «Esperan tu ok») +
  `colaboradores/FichaColaborador.tsx` y `colaboradores/FichaTerminal.tsx` (las fichas al costado, sobre `colaboradores/CajonFicha.tsx`; ADR-0342) sobre las reglas
  puras de `lib/equipo-reglas.ts`; `colaboradores/DarAccesoModal.tsx` (dar acceso: quién, sede y rol, con su guía; reglas en `lib/dar-acceso-reglas.ts`; ADR-0341) +
  `ColaboradoresTablas.tsx` (aparatos y actividad) + `ColaboradoresModales.tsx` (desactivar aparato). Escribe por `lib/colaboradores-acciones.ts` → RPC
  `agregar_colaboradores` (con `p_rol_id` desde ADR-0341: lo que da un líder entra activo), `fn_aprobar_alta_colaborador`, `suspender_colaborador`, `reactivar_colaborador`,
  `cambiar_ubicacion_colaborador`, `quitar_colaborador`. Reglas puras en `colaboradores-reglas.ts`.
  **Roles y accesos** (`RolesPanel.tsx`: tarjetas de roles y baldosas por módulo con `colaboradores/IconoModulo.tsx`, ADR-0342; `lib/roles.ts`, `lib/roles-reglas.ts`): lee `roles` y `rol_modulos` por RLS y,
  para el Líder de equipo, `fn_lider_modulos_ocultos()` (ADR-0253: el Líder ve todo menos lo que un Admin le quitó);
  escribe por `lib/roles-acciones.ts` → `crear_rol`, `guardar_modulos_rol` (también los del Líder), `renombrar_rol`,
  `archivar_rol`, `restaurar_rol`, `asignar_rol`.
  **Suspender mueve la fila** de `colaboradores` a `colaboradores_suspendidos`; el historial vive en
  `colaboradores_historial` (solo se agrega). `/vender/historial` también lee estas listas para el filtro «vendedor».
  **Terminales sin persona (ADR-0162, reemplaza la terminal-persona de ADR-0152/0160):** un aparato por fila en
  `retail.terminales` (tienda, tipo `ventas` | `administrativa`, cuenta de Auth propia, una activa de cada tipo por tienda).
  Cuentas ▸ Terminales lee `fn_terminales()` (`getTerminales` en `lib/colaboradores.ts`, tolerado) y hace
  `desactivar_terminal` / `reactivar_terminal` (`colaboradores/FichaTerminal.tsx`, `AlternarTerminalModal`). **Crear y cambiar la clave no
  es una RPC:** exige la llave de servicio y lo hace `pnpm terminales:crear` (`scripts/terminales/`). `colaboradores.terminal`
  quedó retirada (siempre null) y `agregar_terminal` lanza 0A000. Los poderes siguen siendo las cinco capacidades
  (`fn_puede_gestionar_caja`, `fn_puede_ajustar_inventario`, `fn_puede_editar_catalogo`, `fn_puede_editar_cuentas_proveedor` y, del
  líder o de un rol con Etiquetas —ADR-0293, antes solo líder—, `fn_puede_dar_descuento_por_etiqueta`); `fn_es_terminal` / `fn_mi_terminal` ahora leen `retail.terminales`. La web
  pregunta por permiso (`puede`/`exigirPermiso` en `lib/persona-actual.ts`, `permisosDe(rol, terminal)` y `terminales` por nodo
  en `lib/menu.ts`); `persona.terminal` distinto de null = la sesión es un APARATO (pie del lateral con el aparato, sin «Mi perfil»).
  La sesión de una terminal entra por el mismo `requirePersonaActualV2` (su fila viene de `fn_persona_actual_resumen`,
  que ahora tiene rama de terminal); una terminal desactivada ve su propio aviso en `/login`. **Desde ADR-0657 (20261113200000)
  `requirePersonaActualV2` pide las seis respuestas de identidad en UN viaje** (`fn_mi_sesion()` ↔ `lib/mi-sesion-reglas.ts`, que las
  traduce a las seis de siempre) y vuelve a las seis RPC si la base aún no la tiene (PGRST202); `fn_mis_modulos` y `fn_mi_sesion`
  comparten la regla `fn_modulos_de` (capa 2 «regla por fila», sin `security definer`, vigilada por `pnpm pruebas:reglas-por-fila`). Desde 20261223002000 (ADR-0755) las puertas de identidad y de permisos son PL/pgSQL (guardan su
  plan por conexión) y deciden con dos fichas internas, `fn_sesion_persona()` y `fn_sesion_terminal()`, lo único que busca la identidad por
  `auth.uid()` (`pnpm pruebas:identidad-plan-guardado`). `desactivar_terminal` corta
  la sesión en el acto (`fn_terminal_actual` deja de devolverla). Alta y clave: `pnpm terminales:crear` (lo corre Felipe con
  la llave de servicio; muestra la clave una sola vez; partes puras probadas con `pnpm terminales:probar`).
  **D-70 (ADR-0157): el alta de un colaborador (persona) no queda operativa sola.** `colaboradores.estado`
  (`pendiente_aprobacion`/`activo`) gatea `fn_es_lider`, `fn_ubicacion_actual_persona`, `fn_tiene_acceso_retail`, `fn_mi_perfil`,
  `fn_persona_actual_resumen` (el gate de login) y `fn_stock_por_sede` — las seis funciones que leen
  `colaboradores`, no solo las tres obvias. (`fn_stock_por_sede` tenía su propia puerta y dejaba a las terminales con cero
  filas; desde `20261004110000` pasa por `fn_tiene_acceso_retail`, que sí conoce la terminal: ADR-0289, segunda tanda.) `fn_aprobar_alta_colaborador` (solo líder) es el segundo paso.
  **Fotos de perfil (20260925210000): son de Dynamic y retail no las copia.** `public.personas.foto_url` guarda la RUTA en
  el bucket público `fotos-perfil` (`perfil/<persona>/<archivo>.jpg`), nunca una URL; `lib/foto-perfil.ts` (`urlFotoPerfil`,
  pura) arma la URL. `retail.fn_fotos_personas(uuid[])` devuelve la ruta de cada colaborador pedido (solo colaboradores de
  retail; sin foto = sin fila) y `lib/useFotoPersona.ts` la pide por lotes y la recuerda por sesión. Toda cara de persona se
  pinta con `components/ui/AvatarPersona.tsx` (foto o iniciales, nunca imagen rota): pie del lateral, «Mi perfil», combo
  «Responsable» y las tablas de Colaboradores. «Mi perfil» sube la foto a `fotos-perfil` y guarda la RUTA con
  `actualizar_mi_foto_perfil` → `public.fn_actualizar_foto_perfil` (rechaza lo que no empiece por `perfil/`).
  **Guías interactivas (ADR-0389, 2026-10-07):** `components/guias/MotorGuias.tsx`, montado en `AppShell`, ofrece la demo de la pantalla
  una vez por persona (`fn_guias_vistas` / `marcar_guia_vista` sobre `retail.guias_vistas`, migración `20261007180000`, aún no en
  producción; sin ella, se recuerda en el navegador) y la arranca con `?demo=1` o con el evento `cayla:abrir-guia`. «Mi perfil ▸ Demo»
  abre `components/guias/ElegirDemoModal.tsx` (las filas del lateral de la cuenta). El contenido vive en `lib/guias/pantallas/`, el tablero
  en `lib/guias/registro.ts` y el candado en `lib/guias.test.ts` + `guias/escaner.mjs` (huellas en `lib/guias/huellas/`).

**Catálogo / inventario**
- `/inventario` (Existencias; rediseño 2026-10-04, ADR-0331) → `app/(app)/inventario/page.tsx` lee `lib/inventario-v2.ts`
  (`getExistencias`, RPC `fn_stock_por_sede_json`), `lib/valor-inventario.ts` (`getValorInventario`, RPC `fn_valor_inventario_existencias`, que vale cada prenda al costo de su sede —lo
  del Taller con la vista `costo_taller_hoy`, ADR-0734—: «Ver el
  valor a costo» de `components/existencias/ValorInventarioExistencias.tsx`, solo si la cuenta ve el dinero de Compras; su «Ver cuáles» pide
  `fn_tallas_sin_costo` desde el navegador; reglas en `lib/valor-inventario-reglas.ts`, ADR-0557; desde el 2026-11-26 va bajo las cifras, ADR-0709), `lib/capacidad-piso-servidor.ts`
  (`getCapacidadPiso`, RPC `fn_capacidad_piso`, tabla `capacidad_piso`, ADR-0329: la nota «de 600» de «Colgadas en el piso»; mientras la
  sede no tenga cuadre dice «según el sistema» y no compara (ADR-0709) —`cuadrado_en`, leído de `cuadres_piso` si existe—; esa tarjeta cuenta solo la ropa
  del riel, por `categorias.familia`, y dice aparte «+ N accesorios» (`cifraColgadasEnElPiso`), reglas en
  `lib/capacidad-piso.ts`; la escritura `fijar_capacidad_piso` vive desde el 2026-11-14 en la hoja «Configurar piso» del Plan del piso, solo del líder:
  `components/plan-piso/ConfigurarPiso.tsx`, reglas puras en `lib/capacidad-piso-config.ts`; ADR-0329, «Actualización 2026-11-14») y la cabecera con `existencias/CifrasExistencias.tsx` (ADR-0391: las cifras «Colgadas en el piso» y «Guardadas en el
  almacén» FILTRAN la lista por la URL —`condicion=colgadas|guardadas`, `lib/existencias-filtros.ts`— sobre `ui/ResumenSede`; reemplazó
  al selector «Piso · Almacén · Ambos» de las tarjetas, que se guardaba por computadora) → `InventarioPanel.tsx` (con el aviso «El piso de
  esta tienda nunca se ha cuadrado» cuando `plan.enPausa` y no hay un barrido abierto; su botón lleva al barrido, ADR-0709; al pie de la lista,
  «Descargar CSV», «Resumen por categoría» y el interruptor `BotonSonidoConfirmar.tsx`, `lib/sonido-confirmar.ts`) →
  `FiltrosExistencias.tsx` (con los atajos `existencias/FiltrosRapidos.tsx`, `lib/existencias-rapidos.ts`; en «Filtros ▸ Vista», «Ver como»
  —tarjetas, tabla o por talla— y el orden; «Colgar primero» se quitó el 2026-10-06, ADR-0344; «Gestión», el anillo «N de M hoy» con
  «Pendientes de hoy», «Se acaban» y «Sin ventas», el 2026-11-26, ADR-0709),
  `ExistenciasTarjetas.tsx` (un icono por tarjeta y su ventana de acciones: `existencias/AccionesTarjeta.tsx`, `lib/existencias-acciones.ts`; desde el
  2026-10-12, ADR-0391, una columna por talla con el número grande = colgadas y «+N guardadas» debajo —`lineaGuardadas`,
  `lib/existencias-tarjeta-compacta.ts`—, sin selector de lugar; qué junta cada tarjeta —el modelo, o la prenda con «Hoy»— y su conteo:
  `lib/existencias-tarjetas.ts`), la pistola sin buscador
  (`lib/existencias-pistola.ts`), la tabla «Ver detalle» y el **modal de la prenda** `existencias/PanelTalla.tsx` (ADR-0391, «Foto y lista»: un
  `<Modal variante="hoja">` al centro con la foto grande, la fila Etiquetas · Rótulo · Historial · Catálogo, «Dónde está», «Qué hago» con lo
  posible y la línea «No ahora», el código copiable y la pestaña «Todas» —colgadas y guardadas por talla con totales y las casillas que filtran
  la tabla—; reemplazó al cajón lateral de ADR-0344; el ritmo lleva `existencias/AroSemanas.tsx`) con sus pasos `existencias/FlujoTalla.tsx`
  (`lib/existencias-panel-talla.ts`, `lib/existencias-flujos.ts`) → RPC `bajar_al_piso` (Colgar y Colgar varias), `retirar_del_piso` y
  `subir_para_enviar` (Subir), `pedir_a_otra_sede` y `pedir_prenda_para_apartar` (Pedir), `ajustar_inventario` (Ajustar: desde el
  2026-10-23 es la **planilla de todo el modelo** dentro del mismo modal, ADR-0494 —la banda «¿No es lo que ves en la tienda?» o la tecla 6,
  `existencias/AjusteDelModelo.tsx` con `existencias/useAjusteDelModelo.ts` y la lógica pura de `lib/existencias-ajuste-modelo.ts`; con «Conté»
  cada línea lleva `esperado` y `ajustar_inventario` rechaza con `ajuste_cambio_al_contar` si cambió mientras se contaba; al guardar
  lo que entró, «Etiquetas de lo que entró» de `ficha-producto/ImprimirLoQueEntro.tsx` lleva a `/etiquetas-de-precio?…&ajuste=1`—, que
  reemplazó al recorrido de 4 pasos por talla; «Ajustar stock» de la cabecera, `existencias/BotonAjustarStock.tsx`, abre
  `existencias/BuscarPrendaParaAjustar.tsx` con `lib/existencias-buscar-ajuste.ts`; la ventana completa `AjustarInventarioModal.tsx` queda
  para enlazar con un conteo). Las dos hojas de Ajustar avisan cuando lo que se resta entró por una tanda vigente de un envío abierto de la sede
  (`fn_envios_abiertos_de_las_prendas`, `lib/useEnviosAbiertos.ts`, `lib/ajuste-envio-abierto.ts`, `existencias/AvisoEntroPorEnvio.tsx`; avisa, no
  frena; 20261217015000), y `reportar_danada` («Reportar dañada», en «Qué hago» de la talla:
  el paso «Reportar dañada» de `FlujoTalla`, con la validación de `lib/danadas-reglas.ts`; ADR-0328 act. 10; la ventana `ReportarDanadaModal.tsx` ya no existe). La lista de Dañadas
  (`ResolverDanadosModal.tsx`, «Para hoy» ▸ Decidir) lee `prendas_danadas` (`getPrendasDanadasPendientes`) y resuelve con
  `arreglar_prenda_danada` («Se arregló»: vuelve al almacén o, con `p_destino = piso`, al piso en dos traslados internos; `p_costo` opcional), `liquidar_prenda_danada` y `resolver_prenda_danada`. **Desde el 2026-10-28 (ADR-0564)** `reportar_danada` lleva `p_tipo` (lista corta: `TIPOS_DANO` en `lib/danadas-reglas.ts`) y la foto opcional (`registrar_foto_danada`, `fotos_de_danadas`, bucket `retail-danadas`, `lib/danadas-foto.ts`); la lista marca dónde las dejan (`definir_lugar_danadas`, `lib/danadas-lugar.ts`), cuáles salieron a arreglar (`sacar_danada_a_arreglar`: cerca o Taller, sin mover stock) y cuáles volvieron sin arreglo (`no_se_pudo_arreglar`; `lib/danadas-arreglo.ts`); «Para hoy» sube a rojo las que llevan 7 días separadas (`contarDanadasViejas`); y `/inventario?danada=1` (el botón «Separé una dañada» de Vender, `punto-de-venta/AccesosVenta.tsx`, y del Inicio de almacén, `inicio-almacen/CabinaAlmacen.tsx`) abre `BuscarPrendaParaAjustar modo="danada"` y de ahí el mismo paso «Reportar dañada». **Desde el 2026-11-10 (ADR-0640)** lo reportado por error se corrige en la misma lista, nunca con «Ajustar stock»: «Me equivoqué de prenda» (`corregir_prenda_danada`: la equivocada vuelve a su lugar y la correcta, del mismo modelo, pasa a la cuarentena en dos traslados internos; la fila anota `corregida_de_variante_id`) y «No estaba dañada» (`devolver_danada_sin_dano`, estado `no_estaba_danada`); reglas en `lib/danadas-correccion.ts`, y `getPrendasDanadasPendientes` lee de dónde salió cada una (`desde`). En «Todas» la dañada se ve en su celda y la casilla dice su talla (`dondeEstanLasDanadas`); «Volvió arreglada» en «Qué hago» abre Dañadas con su «Se arregló» listo (`arregloInicial`). **Desde la 3c de ADR-0734 (2026-12-04, sin pegar)** una prenda que llegó del Taller con precio tiene además «Devolver al Taller» (`devolver_danada_al_taller`, estado `devuelta_taller`, `vuelta_item_id`): `getPrendasDanadasPendientes` lee `fn_danadas_al_taller` (`alTaller`; sin la función, la lista sale sin el botón) y las reglas están en `lib/danadas-reglas.ts` (`RPC_DEVOLVER_AL_TALLER`, `leerRespuestaVuelta`, `vueltaPideReleer`). La regla de cada talla: `lib/existencias-hoy.ts` (`hoyDeTalla`) sobre
  `lib/existencias-recomendaciones.ts` y `lib/politica-operativa-inventario.ts`. (Hasta el 2026-09-12 esta línea describía V1:
  `lib/inteligencia.ts` e `InventarioAgrupado.tsx` ya no existen.)
- `/inventario/almacen` → `AlmacenStockList.tsx` → `BajarATiendaModal.tsx`
  → RPC `bajar_a_piso` (mueve de `stock_almacen` a `stock` de piso). (V1; hoy: esa ruta y `bajar_a_piso` no
  existen; se baja con `mover_interno` desde «Reponer» de Existencias o con `bajar_al_piso` desde
  `/inventario/bajar`, ver «Inventario V2».)
- `/recibir` y `/recibir/envio/[id]` (Recibir mercadería, ADR-0393/0503): la puerta lista TODOS los envíos de la sede en una sola tarjeta
  (ADR-0676, 2026-11-17: `recepcion-envio/EnviosDeLaSede.tsx` sobre `TablaViva`, reglas en `lib/envios-de-la-sede-reglas.ts`: «Por recibir ·
  Terminados · Todos», cada envío una fila con un estado, del más nuevo al más antiguo; `EnviosParaRecibir.tsx` + `RecibidoEnLaSede.tsx`
  quedan solo para la cara anterior, cuando la base no cuenta primero) y el botón «Sin Aviso» (`LlegoSinAviso.tsx`); el cierre
  (`recepcion-conteo/CerrarEnvio.tsx`) abre cada prenda a su matriz de color × talla (`PrendaConCombinaciones.tsx`, reglas en `lib/recepcion-combinaciones-reglas.ts`): el costo viaja en `costos_prendas` por combinación a `cerrar_conteo_envio` y el precio por `validar_precios_en_recepcion` / `cambiar_precios_en_recepcion` (ADR-0393 act. 2026-10-28 (c); la tarjeta «Costos y precios» por prenda y `cambiar_precio_en_recepcion` quedan para «Para después»).
  Con el envío cerrado, «Para después» (`EnvioCerrado.tsx` → `HacerAhora.tsx`) termina lo pendiente con `resolver_pendiente_envio`, y
  «Crear ahora» deja la prenda recién creada (o la que «ya existe») ligada a su pendiente con `ligar_prenda_a_pendiente` (el «crear» pasa a
  «detalle»; migración `20261026163000`, ADR-0393 act. 2026-10-26). En esas hojas («Tallas y colores» y «Separar») `PreciosDeVenta.tsx` ofrece el
  precio de venta de la prenda identificada (`usePreciosDeVenta`, `ConfirmarPrecios`, compartidos con `CerrarEnvio`) → RPC
  `cambiar_precio_en_recepcion`, que con el envío cerrado solo acepta lo que sigue «para después» o entró hace menos de una hora (`20261026180000`).
  El precio nace «solo para la sede que recibe» (`ALCANCE_DE_FABRICA`, `lib/recepcion-conteo-reglas.ts`) y, antes de la confirmación, `usePreciosDeVenta.validar` →
  RPC `validar_precio_en_recepcion` (lectura: corre la función real en una subtransacción que se deshace) dice por qué un precio no se podría guardar.
  El mismo bloque trae el costo de la prenda (`PrecioDePrenda` con `costo`; `costoInicialDePrenda` / `costosDeHacerAhora` en `lib/recepcion-conteo-reglas.ts`): viaja en
  `p_separado -> 'costos'` a `resolver_pendiente_envio`, que lo valida con `fn_envio_costos_prendas` y lo deja en `despacho_conteos.costos_prendas` para lo que falte de esa prenda
  (`20261026210000`, ADR-0393 act. 2026-10-27, sobre ADR-0519).
  **Contar va en dos mitades (ADR-0645, 2026-11-11):** `recepcion-conteo/ContarEnvio.tsx` arma, a la izquierda, la lista del envío
  (`CategoriasAcordeon.tsx` con `AvanceDelEnvio`, `FiltrosDelEnvio` y `PieDeLaLista`: quién cuenta y el único «Revisar y cerrar») y, a la
  derecha, el contador del modelo (`PlacaDelModelo.tsx`: ¿Cuántas llegaron? · Tallas y colores · ¿Pasó algo?). Las tallas se reparten en
  `HojaRepartir.tsx` (la tabla `TallasDeLaPlaca`, con guardado solo) desde `TarjetaDeTallas.tsx`; «Agregar talla o color» abre
  `recepcion-envio/HojaPrenda.tsx` con `enTabla`. En el celular, `ListaEnElCelular.tsx` (la isla y la hoja de la lista). Reglas en
  `lib/recepcion-modelos-reglas.ts` (`fraseDelAvance`, `siguientePendiente`, `porLlevarAlStock`) y `lib/recepcion-tallas-reglas.ts`
  (`modoDeTallas`, `estadoDeLaTarjeta`, `tablaConLoMarcado`). Sin RPC nuevas.
  **Imprimir la tanda sin salir (2026-11-14, ADR-0180 act.):** la hoja `SalidaHecha` (`recepcion-conteo/LlevarAlStock.tsx`) pide las etiquetas de lo
  que acaba de entrar con `lib/useEtiquetasDeLaTanda.ts` → `GET /api/etiquetas-de-precio/tanda?unidades=` (`getEtiquetasDePrecio`, la lectura de la
  pantalla de Etiquetas) y las imprime ahí con `impresion/HojaEtiquetasPrecio.tsx` + `useImpresionBrother().imprimirYSaber`. Solo lectura.
  **El costo de antes al llevar al stock (2026-12-29, ADR-0699 act.):** sin costo escrito, `LlevarAlStock.tsx` abre la caja vacía y dice al lado lo que
  costó la última vez: `useUltimaCompra.ts` → `leerUltimaCompra` (`lib/recepcion-conteo-acciones.ts`, RPC `fn_costo_de_la_prenda`, la de Historial ▸
  Costo) y `lib/costo-de-antes-reglas.ts`; lo dibuja `PrecioDePrenda.tsx` (`costo.deAntes`).
  **Sin costo y sin precio de venta no entra (2026-12-29, ADR-0699 act. b):** la regla es una, `lib/costo-y-precio-al-recibir.ts` (qué falta, qué ya
  está escrito para este envío y los campos de la guía), y la preguntan las tres salidas al stock: `LlevarAlStock.tsx`, `HacerAhora.tsx`
  («Para después», con `PreciosDeVenta.tsx`) y `CerrarEnvio.tsx` (ahí solo el costo). La base lo vuelve a exigir en la puerta
  única al stock de un envío: `fn_recepcion_entrar` pregunta a `fn_recepcion_lo_que_falta` (act. c, migración `20261229232000`).
- `/recibir/consignacion` (Prendas de BHKM, ADR-0751, 2026-12-22): las prendas que un dueño deja para vender, etiquetadas sin catálogo ni stock.
  Entrada: el botón «Prendas de <sigla>» en la cabecera de `/recibir` (solo en una tienda; `getConsignantes`). `page.tsx` → `lib/consignacion.ts`
  (`fn_consignantes`, `fn_prendas_consignadas`; si la función no existe, un `Vacio`) → `consignacion/PantallaConsignacion.tsx` (la cabecera con
  el `<Chip>` de la cola en su `pie`; imprime con `HojaEtiquetasPrecio` + `useImpresionBrother`, o con «Imprimir en el almacén» manda las prendas
  a la cola) → `EtiquetarPrendas.tsx` + `CamposPrenda.tsx` (la etiqueta en vivo, `EtiquetaPrecio vistaPrevia`) → `lib/consignacion-acciones.ts`
  → RPC `etiquetar_prendas_consignadas` (un token por tanda). Una tanda es de su sede: la pantalla lleva `key={persona.ubicacionId}` y
  `EtiquetarPrendas` usa `useSalidaSinGuardar` (como Recibir); el precio se lee con `leerMontoPlata` (ADR-0419). El interruptor «Imprimir en el
  almacén» y el chip de la cola van junto a «Guardar». «En tienda» (`PrendasEnTienda.tsx`): «Reimprimir» y el «⋯» con
  `CorregirPrendaModal.tsx` → `corregir_prenda_consignada` y `AnularPrendaModal.tsx` → `anular_prenda_consignada`. Reglas puras:
  `lib/consignacion-reglas.ts`, `lib/consignacion-guia.ts`, `lib/sugerencias-consignacion.ts`. La cola del almacén (ADR-0670):
  `impresion/colaDelAlmacen.ts` → `pedir_etiquetas_consignacion`; la estación (`impresion/EstacionDeEtiquetasActiva.tsx`) → `tomar_etiquetas`
  (columna `consignadas`) → `fn_etiquetas_consignadas`. Migración `20261222013000` (dos partes; no está en producción).
- `/inventario/recibir` → `lib/catalogo.ts` → `RecibirLoteForm.tsx` → RPC
  `recibir_lote` (la función más inestable del sistema, ver §6).
- `/inventario/compras` → `ComprasManager.tsx` (escribe directo en
  `ordenes_compra`, sin RPC).
- `/inventario/proveedores` → `ProveedoresManager.tsx` (directo en
  `proveedores`).
- `/inventario/etiquetas` → `lib/catalogo.ts` → `EtiquetasGenerator.tsx`
  (solo lectura, genera Code128 e imprime).
- `/buscar` → `lib/catalogo.ts` + `lib/sedes.ts` → `BuscadorHero.tsx`.
- `/producto/[varianteId]` → `lib/inteligencia.ts` → `FotoProducto.tsx`,
  `MinimosPorSede.tsx` (RPC `fijar_stock_minimo`), `RecetaCosto.tsx`
  (BOM: `insert`/`delete` directo en `bom_items`).
- `/inventario/resumen`, `/inventario/frescura`, `/inventario/frescura/tienda` y `/inventario/plan-del-piso` → **redirects puros** en
  `next.config.ts` a `/gestion/analisis`, `/gestion/frescura`, `/gestion/frescura/tienda` y `/gestion/plan-del-piso` (ADR-0392,
  2026-10-13; conservan la query: `?vista=`, `?cat=`, `?tienda=`).
- `/almacen` y `/almacen/recibir` → **redirects puros**, declarados en
  `redirects()` de `next.config.ts` (movidos desde página-stub el 2026-09-17,
  ver ✨ MEJORAR de BACKLOG) a `/inventario` y `/recibir` (desde ADR-0330, 2026-10-04; antes `/inventario/recibir`, que
  hoy también es un redirect a `/recibir`)
  (compat de enlaces guardados tras el rediseño UX 2026-07-18; resuelven en
  el edge, sin sesión ni consulta a Supabase — no es código en `app/`).
  `/almacen` ya NO apunta a `/inventario/almacen` — esa ruta murió el
  2026-09-16 (ADR-0071 unificó piso+almacén dentro de `/inventario`) y el
  stub viejo quedó redirigiendo a un 404 sin que nadie lo notara; corregido
  de paso al mover esto a la config (ver nota en `next.config.ts`).
- `/inventario/movimientos` (V2, 2026-09-15, ADR-0050; mudada desde `/movimientos`
  el 2026-09-16, ADR-0071 — la ruta vieja es un `permanentRedirect` que conserva
  los filtros; simplificada el 2026-09-19, ADR-0127) → `lib/movimientos-v2.ts`
  (`listarMovimientos`, `getResumenMovimientos`) → RPC `fn_movimientos` /
  `fn_movimientos_resumen` (lectura pura, cursor, filtros en Postgres; la búsqueda
  por prenda **y por proceso** —«Traslado 24», «B001-000184»— la resuelve
  `fn_movimientos_busqueda`, una sola vez para la lista y las tarjetas; la parte de prenda es
  el Filtro de búsqueda especial escrito en SQL, `fn_movimientos_variantes`, migración `20260921153700`:
  ver su fila en la tabla de RPC y el ADR-0071) →
  `FiltrosMovimientos.tsx` (rediseño 2026-09-22: fila 1 buscador + Período; fila 2 Tipo con
  su cifra y Sububicación segmentada; debajo, los procesos del tipo elegido —
  `PROCESOS_POR_CATEGORIA`—; todo en la URL; la sede la decide solo el selector de la
  cabecera) + `MovimientosLista.tsx` (lista de la guía oficial agrupada por día: punto ·
  prenda con talla, color, hora y dónde · proceso con origen → destino · referencia ·
  cantidad; en celular, dos líneas; la referencia —`Traslado N`, `Conteo N`, `Boleta …`, `Factura …`—
  enlaza a `/inventario/traslados/[id]` y `/inventario/conteo/[id]`, y Traslados
  cuenta el proceso completo) + `MovimientoDetalle.tsx` (modal por proceso, sin
  segunda consulta; ahí sigue la persona). Sin filtro por persona ni columna
  «Responsable»: la autoría sigue en `movimientos.usuario_id`. Las reglas de pantalla
  (categoría, signo, nombre del proceso, referencia por proceso, período) viven en
  `lib/movimientos-reglas.ts`, sin servidor. Sin escritura: el ledger es inmutable.
  **2026-09-26 (ADR-0234):** las cifras salen de `getResumenTienda` → RPC `fn_movimientos_resumen_procesos` (por grupo de
  filtro y proceso: operaciones, entran, salen, movidas; `fn_movimientos_resumen` queda para la web vieja); la lista agrupa
  por operación (`agruparPorOperacion`, clave = hora de la transacción + persona + proceso + documento) con
  `FilaMovimiento.tsx` / `FilaOperacion`; cuántas quedaron después de cada movimiento con `getSaldosDeMovimientos` → RPC
  `fn_movimientos_saldos` (texto en `lib/movimientos-saldo.ts`); foto, producto y stock de hoy de cada prenda con `getPrendasDeMovimientos`
  (`variantes` + `producto_fotos` + `stock`, las reglas de Existencias); la boleta abre `DetalleVentaModal`; exportar es la
  ruta `inventario/movimientos/exportar/route.ts` (CSV, como la de Historial); Traslado y Conteo aceptan `?volver=`
  (`volverAMovimientos`).
  **2026-09-26 (ADR-0241, conectado):** atajos del detalle y de la operación en `lib/movimientos-atajos.ts`
  (`atajosDeMovimiento`, `atajosDeOperacion`) → `/cambios?q=`, `/devoluciones?q=`, `/inventario/bajar?lineas=`,
  `/etiquetas-de-precio?variantes=`, `/inventario/conteo?variantes=` (nuevo: `pendientesDeLista`),
  `/inventario?variante=` (nuevo: abre el detalle de la prenda) y `/vender/apartados?abrir=` (nuevo: Entregar o Todos con
  ese apartado); «Corregir» abre `AjustarInventarioModal`. El apartado de cada movimiento con `getApartadosDeMovimientos`
  (`apartados.movimiento_id`/`movimiento_cierre_id` → `separaciones`). Bajadas del día plegadas (`plegarBajadas`,
  `FilaBajadas`); «Hoy» por defecto en el celular (`userAgent` en la página); filtros en hoja y cámara en el celular;
  Exportar en el «⋯» (`MenuMovimientos.tsx`).
  **2026-10-03 (ADR-0327, cifras que dicen la verdad):** la tarjeta Ajustes va en bruto («−35 faltaron · +87 aparecieron») y por respaldo
  («a mano» / «en un conteo», `desgloseAjustes`, `respaldoDeAjuste`); la fila de un ajuste sin conteo dice «Sin documento» con su nota
  (`referenciaSinDocumento`); «30 vendidas (2 se anularon)» (`ventasAnuladas`); la banda del día no lleva cifra; toda frase de «Entró» y
  «Salió» la exige una prueba (`FRASE_PROCESO`). Sin migración.
  **2026-10-28 (ADR-0565, pestaña «Ingresos»):** `?vista=ingresos` (como Pérdidas, sin módulo): qué prendas entraron por modelo. `app/(app)/inventario/movimientos/page.tsx`
  (`PaginaIngresos`) → `lib/ingresos.ts` (`getIngresosPorModelo`, foto y categoría por lotes) → RPC `fn_ingresos_por_modelo` (solo lectura; migración
  `20261029022000`; **en producción desde el 2026-10-29** como `20261029135109`); reglas puras en `lib/ingresos-reglas.ts` (rango, Nuevo/Reingreso, precio y costo, matriz de color y talla, orden y búsqueda) y
  `lib/ingresos-exportar.ts` (los dos CSV); piezas en `components/ingresos/` (`IngresosVista`, `IngresosTabla`, `SelectorRangoIngresos`, `MatrizIngreso`, `HojaIngresos`) y
  `app/estilos/ingresos-impresion.css` (la hoja A4). El costo solo para quien pasa `fn_puede_ver_dinero_de_compras()`.
  **2026-12-22 (ADR-0752, Ingresos por envío; migración `20261222200000`, en producción):** la pestaña abre «Por envío»; «Por modelo» es `?agrupar=modelo`.
  `getIngresosPorEnvio` → RPC `fn_ingresos_por_envio` (las mismas entradas repartidas por envío, ingreso sin envío o carga inicial; sin dinero), que `lib/ingresos-envio-reglas.ts`
  junta con la lectura por modelo → `IngresosPorEnvio.tsx`, con `IngresosTabla` adentro de cada envío. Si la función falta, avisa y muestra la lista por modelo.
  **2026-10-05 (ADR-0353, los tipos que se ven):** cada fila se dibuja con su **tipo** (`lib/movimientos-tipos.ts`: `tipoVisual`, `TIPOS_VISUALES`,
  `GRUPOS_TIPO`, `rotuloDeMovimiento`, `kindDeLugar`) con su sello (`components/movimientos/SelloTipo.tsx`) y su trayecto (`TrayectoMovimiento.tsx`); estilos en
  `app/estilos/movimientos-sellos.css` (`mv-*`). **Los siete botones de tipo en una columna a la derecha** (`TiposMovimiento.tsx`) son el filtro Y la cifra: reemplazan
  las píldoras de tipo de `FiltrosMovimientos` y las tres tarjetas de arriba. La base acepta `p_categoria` `venta | colgada | guardada | llegada | traslado | cliente`
  en `fn_movimientos` y suma esos grupos en `fn_movimientos_resumen_procesos` (migración `20261005160000`, solo lectura; prueba
  `pnpm pruebas:movimientos-colgada-y-guardada`). El día lleva su franja de operaciones (`EncabezadoDia.tsx`, sin cifra) y las colgadas y las guardadas del día van en
  mazos separados (`plegarBajadas`, `FilaBajadas`); el cajón trae sello, ruta y «Qué pasó» (`pasosDeOperacion`). «Colgada en piso» y «Guardada en almacén» reemplazan
  «Bajada al piso» y «Retiro del piso» solo dentro de Movimientos.
  **2026-10-04 (ADR-0328 act. 14, pestaña «Pérdidas»):** `?vista=perdidas` (`PaginaPerdidas` en `page.tsx`, pestañas `Pestanas`) →
  `lib/perdidas.ts` (`getResumenPerdidas`) → RPC `fn_perdidas_resumen(sede, desde, hasta, prenda?, zona?)` (jsonb: perdido, aparecido,
  por razón, categoría y talla, «más faltan», hechos; costo por prenda solo del líder) → `components/perdidas/PerdidasVista.tsx`. La
  definición única vive en la base: `fn_perdida_razon` / `fn_perdida_lado` / `fn_es_perdida` (movimientos),
  `fn_perdidas_de_traslados` (enviado − recibido de un traslado cerrado) y `fn_perdidas_hechos` (los tres orígenes, con la venta
  anulada no vendible); Finanzas la lee por `fn_es_merma` (alias) y `fn_asientos` (regla `merma_traslado`), el Balance retiró la
  causa `faltante_traslado` y `fn_resumen_variantes.mermas` usa la misma regla (migración `20261004220000`). Reglas puras con
  pruebas: `lib/perdidas-reglas.ts` (período, palabras, regla «se repite» `perdidasQueSeRepiten`, aviso `avisoPerdidas`); la vista
  se prueba con datos reales en `lib/perdidas-vista.test.ts` (`perdidas.fixture.json`). Parámetros: `p` (mes, mes_pasado, 30, 90),
  `variante`, `zona`.

**Inventario V2 — cuatro pantallas operativas (2026-09-16, ADR-0071; la quinta, Análisis, 2026-09-17, ADR-0101) y, desde el
2026-10-13 (ADR-0392), el grupo «Gestión».** El lateral tiene un grupo "Inventario" —la única navegación entre ellas desde
2026-09-21: `inventario/layout.tsx` ya no monta franja de pestañas— con Existencias · Movimientos · Traslados · Conteo. Las tres de
decisión —Análisis, Frescura del piso y Plan del piso— y Rendimiento viven en el grupo **«Gestión»**, debajo de Inicio (`lib/menu.ts`;
rutas `/gestion/analisis`, `/gestion/frescura`, `/gestion/plan-del-piso` y `/rendimiento`; `gestion/layout.tsx` es el mismo envoltorio de
espaciado; la puerta `/gestion/page.tsx` redirige a la primera que la cuenta ve). Sus entradas siguen abajo, en este mismo bloque. Todo
`/inventario/*` y `/gestion/*` va a ancho completo (`SIN_TOPE_DE_ANCHO`).
- `/inventario` (Existencias) → `lib/inventario-v2.ts:getExistencias` = `getStockPorUbicacion`
  (tabla `stock` agregada por variante) + RPC `fn_stock_por_sede` (dónde más hay, la misma
  de Vender, vía `lib/stock-por-sede.ts`) + RPC `fn_stock_por_dueno` (ADR-0542: de quién son las unidades de cada talla en una sede con
  dos empresas, solo las prendas con unidades de CLAURE; vía `lib/stock-por-dueno.ts`, la línea «De quién es» de `PanelTalla`) +
  `transferencia_items` en tránsito hacia acá →
  + RPC `fn_piso_plan_lectura` (ADR-0328 act. 7, migraciones `20261004213000` y `20261005160100`: lo libre en piso y almacén, lo vendido
  escaneado y anotado «sin registrar» en 14 días —la anotada cuenta mientras no tenga prenda: pendiente o cerrada sin prenda,
  ADR-0334— por prenda y por categoría × talla × familia de color —lo que el cliente
  se llevó: un cambio cuenta como la prenda nueva, sin devoluciones aprobadas ni liquidaciones de dañadas—, lo anotado a mano
  hoy y ayer por categoría × talla × color (el reloj rápido de lo que no tiene prenda), las curvas de
  tallas y la fecha del último cuadre del piso —`cuadres_piso`, actividad 3; sin ella, lo que manda a bajar queda «En pausa»,
  ADR-0328 decisión 5—; solo para quien opera esa sede; vía `lib/piso-plan-servidor.ts`, que se la pasa al motor puro
  `lib/piso-plan.ts`: «Hoy» de cada talla —por colgar · sin stock atrás · mantener, más «En pausa»—, la lista del
  día y «se vendió rápido y falta»; la
  decisión viaja en `FilaExistencias.planPiso` —desde el 2026-11-13 (ADR-0662) en dos tiempos: la página no espera al plan, le pasa al
  panel su PROMESA recortada a las tallas de la sede (`lib/existencias-plan-panel.ts:planDelPanel`) y el panel la pone en cada fila al
  llegar (`components/existencias/usePlanDelPiso.ts` → `aplicarPlan`); mientras tanto, «calculando»— y la leen la tabla, el filtro, la
  tarjeta, el cajón y «Subir prenda»; cada carga deja la línea `existencias_tramos` en el registro (`lib/medir-tramos.ts`); ningún
  umbral de piso vive fuera de ese archivo, `lib/piso-plan-umbral.test.ts`; cuántas tallas hay «por colgar» o «en pausa» lo
  cuenta solo `porColgarDeLaSede`, `lib/existencias-para-hoy.ts`, con el orden de la lista del día) →
  `InventarioPanel.tsx` (tres tarjetas, filtros en memoria —el buscador es el Filtro de búsqueda especial,
  `lib/filtro-busqueda-especial.ts`: términos en cualquier orden sobre nombre/SKU/código/color/talla—, «Hoy» de cada talla con las
  palabras de ADR-0326 en `lib/existencias-hoy.ts` (tres: «Por reponer» se fundió en «Por colgar»), leyenda; primera columna
  «Producto / variante» con
  `MiniaturaPrenda` de `ui/PrendaCelda.tsx`, la misma miniatura que dibuja Conteo) → «Colgar en el piso» y «Subir a almacén» se hacen dentro del panel de
  la talla (`PanelTalla` + `FlujoTalla`, 2026-10-06): las ventanas «Reponer prenda» y «Subir prenda» (y `MatrizMover.tsx`) ya no existen. Su lógica pura
  sigue en `lib/reponer-prenda-reglas.ts` y `lib/retiro-reglas.ts`, y los errores de la bajada en `lib/bajada-reglas.ts`. «Ver detalle»
  de la tarjeta es un icono con tooltip. Ambas solo si la sede que se mira es la activa, porque firman con su Responsable;
  `<Modal bloqueado>` no deja cerrar mientras guarda, y tras un corte de red las cifras quedan fijas hasta «Confirmar de nuevo»; y
  `AjustarInventarioModal.tsx` (filas por talla con `SelectorDeAjuste.tsx`, mismo lenguaje que Reponer y Subir a almacén, ADR-0300; RPC `ajustar_inventario` desde ADR-0240: todo el ajuste en una llamada, con marca, que por
  dentro usa `cargar_stock_inicial` y `registrar_movimiento`; «Apartar» va por `apartar_prenda`, que pide «Apartados»; «Pedir para una clienta» en «Dónde más hay» abre el
  `PedirOtraSedeModal` de Apartados (RPC `pedir_prenda_para_apartar`, ADR-0233; tarea #9 del análisis); lo que decide cada
  botón del detalle vive en `lib/existencias-permisos.ts`;
  desde 2026-09-25, ADR-0208, en una
  tienda que separa piso y almacén el Motivo no ofrece «Reposición» cuando la ubicación es Piso —`motivosAjusteDisponibles`
  y `NOTA_REPOSICION_CERRADA` de `lib/ajuste-reglas.ts`, con la nota que reserva su alto, ADR-0185— y la base lo
  rechaza igual con el hint `reposicion_piso_cerrada`, migración `20260926000400`, pegada en producción según Felipe).
  La cabecera de Existencias muestra además el botón «Bajar al piso» (→ `/inventario/bajar`, única entrada a esa
  pantalla; web publicada, y en producción su función, `0200`, pegada y su módulo, `0000`, sin confirmar) solo si el rol
  ve `bajada_piso` (`veModulo`), la sede que se mira es la activa y esa sede tiene piso y almacén.
  **Barrido del piso (ADR-0690, 2026-11-22):** `/inventario/barrido` (`app/(app)/inventario/barrido/`, módulo `existencias`) →
  `components/barrido-piso/BarridoPiso.tsx` (escáner, cola por pantalla en el aparato, puesta al día cada 5 s; lógica pura en
  `lib/barrido-piso-reglas.ts`, lectura del servidor en `lib/barrido-piso.ts`) con sus hojas `HojaLoEscaneado` (tramos, quitar),
  `HojaApartar` (foto al bucket `retail-barridos`), `HojaConfirmar` y la sección `PorResolver` + `HojaResolver`. RPC:
  `fn_barrido_piso_estado`, `abrir_barrido_piso`, `registrar_lecturas_barrido`, `fn_barrido_piso_lecturas`, `anular_lecturas_barrido`,
  `registrar_hallazgo_barrido`, `fn_barrido_piso_hallazgos`, `anular_hallazgo_barrido`, `previsualizar_barrido_piso`,
  `confirmar_barrido_piso` (4 parámetros: con la huella), `cancelar_barrido_piso`, `fn_barrido_piso_por_resolver`,
  `resolver_pendiente_barrido`. Entrada: `components/existencias/BotonBarrido.tsx` en la cabecera de Existencias y el aviso
  del barrido en curso o del mes (`avisoDeBarrido`); Cuadrar el piso lo ofrece como camino alterno.
  Historial (actividad 9): `/inventario/barrido/historial` (lista, `getHistorialBarridos` → `fn_barridos_piso_historial`) y
  `/inventario/barrido/historial/[id]` (detalle, `getDetalleBarrido` → `fn_barrido_piso_detalle`), con «Ver cada lectura»
  (`VerLecturasDelBarrido`: `HojaLoEscaneado` sin `onAnular`, solo para leer, con el catálogo de la sede del barrido).
  **Existencias conectada (ADR-0237, 2026-09-26):** la lista entra por prenda (`components/ExistenciasPorPrenda.tsx`,
  agrupación en `lib/existencias-prendas.ts`; «Por talla» es la tabla de siempre), tocar una prenda abre
  `DetallePrendaExistencias.tsx`, y lo marcado se lleva con la lista cargada a `/inventario/bajar?lineas=`,
  `/inventario/mover?lineas=` y `/etiquetas-de-precio?producto=|?variantes=`. Cabecera: accesos a `/recibir`,
  `/inventario/conteo` y `/vender/apartados` según módulo. Celular: «Escanear prenda» (`existencias/CamaraExistencias`,
  sobre `EscanerConteo`): una sola cámara que ve la prenda o arma una tanda (`useTandaEnCamara`, `lib/tanda-en-camara.ts`); «Listo» va a
  `/inventario/bajar?tanda=1[&en_mano=<variante>]`, que retoma la lista del borrador del aparato (`cayla:bajada:<sede>:borrador`).
  El detalle termina con «Eliminar el producto» (ADR-0252, actualización): `permisosDelDetalle().eliminar` (quien edita el
  catálogo, en su sede; hasta el 2026-10-03, solo Admin) → `InventarioPanel` cierra el detalle y abre `EliminarProductoModal` (la de Productos, con `numVariantes` en `null` y el
  estado del producto que la página pega a cada fila con `conEstadoProducto`).
  **Existencias en tarjetas (2026-09-29, maqueta `docs/maquetas/existencias-tarjetas-2026-09/`):** la lista de ENTRADA son tarjetas
  (`components/ExistenciasTarjetas.tsx`: una por modelo, con sus colores adentro; la pastilla es `queHacerPrenda`); «Ver detalle»
  (junto a «Ordenar por») pasa a la tabla de siempre (`ExistenciasPorPrenda` / «Por talla»), que es donde vive el cajón de la
  prenda. Reponer y Ajustar de la tarjeta abren las mismas ventanas, con `permisosDelDetalle`. Solo web, sin RPC ni migración.
  **Barra de filtros con la estructura de Productos (2026-10-03, ADR-0326):** `components/FiltrosExistencias.tsx` (piezas de
  `ui/FiltrosPildora`; no es `FiltrosProductos`) lee y escribe la URL con `components/useFiltrosExistencias.ts` (`history.pushState`,
  sin navegar ni pedir la página). El filtro completo, los chips y los números de cada opción (disyuntivos, por producto) son puros en
  `lib/existencias-filtros.ts`; «Hoy» (Por colgar · Sin stock atrás · Mantener) en `lib/existencias-hoy.ts`, que también
  leen la pastilla de la tarjeta, `ExistenciasPorPrenda`, el cajón y la columna «Hoy» de la tabla. La familia de cada color llega de
  `lib/existencias-catalogo.ts:getColoresParaExistencias` (tolerante) + `conFamiliaDeColor`.
  **Prioridades de hoy (2026-09-29):** las cuatro tarjetas van en este orden —Resumen disponible, «Reponer a piso hoy»
  (`components/TarjetaReponerAPiso.tsx`: hasta tres prendas que piden piso, las de `ordenarPorUrgencia`; tocar una filtra la lista),
  En camino hacia acá e Incidencias—. «Resumen disponible» abre `ResumenStockOverlay.tsx` («Resumen del stock», ADR-0303, 2026-10-01: tabla de prendas por categoría en
  almacén y piso con lo vendido en el mes, lo que más se vende, de lo que más hay y lo que espera en el almacén; sin cobertura). Lo que hay sale
  del `stock` que el panel ya trae (cuentas puras en `lib/existencias-resumen.ts`); lo vendido se lee al abrir con
  `lib/useVentasDelMes.ts` → `GET /api/existencias/ventas-del-mes` (`getVentasDelMesDeSede`: del día 1 del mes a hoy, hora de Lima, así que
  vuelve a cero solo cada día 1). Solo web, sin RPC ni migración.
- `/inventario/traslados` = **billetera de pases** (ADR-0355, 2026-10-06; reemplaza la bandeja de ADR-0242 D-1). Grupo de rutas
  `traslados/(billetera)/`: el `layout.tsx` (cabecera + `BotonPedirAOtraSede` + «+ Nuevo traslado» + `Billetera.tsx`) y dos páginas
  (`page.tsx` abre `paseInicial`; `[id]/page.tsx` abre el pase de la URL, con «← Movimientos» si se llegó de ahí, ADR-0234) que pasan por
  `Escenario.tsx`: un `<uuid>` es una caja (`EscenarioPase.tsx`), `pedido-<id>` un pedido entre sedes y `enviar-<sede>` lo subido para
  enviar (`PasePedido.tsx`; `claseDelId`). `traslados/layout.tsx` (`exigirModulo`) y `nuevo/` no cambian.
  **Datos:** `lib/traslados-carga.ts` (ADR-0764: `cargarBilleteraDeTraslados` y `cargarPaseDeTraslado` piden en una ronda lo que la página y
  cada pase pedían por separado) → `lib/traslados-billetera.ts` → `getBilleteraDeLaSede` (`cache()`; `getTrasladosDeLaSede` de `lib/traslados.ts` —en curso + 30
  terminadas, fotos con UNA consulta, nombres por `fn_nombres_personas`, vacíos aparte (ADR-0172)—, `getPedidosPorAtender`,
  `getCodigosDeSede` (código TRU/LIM/AQP del nombre, el Taller entero; `getUbicaciones`) y `getEnviosDeLaSede` (`cache()`:
  `getPedidosEntreSedes` = RPC `fn_pedidos_entre_sedes`, `getPedidosConCliente` = RPC `fn_pedidos_con_cliente`, `juntarPedidos`,
  `getParaEnviar` = RPC `fn_para_enviar`, `agruparPorDestino`), y la arma con `componerBilletera`). **Reglas puras:**
  `lib/traslados-billetera-reglas.ts` (la billetera: `componerBilletera` —pases en su pestaña, orden de `ordenarBilletera`, cuentas y
  anillo— y, al sellar un pase, `cajaAlSellar`/`pedidoAlSellar`/`billeteraAlSellar`: el pase sellado entra a la billetera con esas mismas
  reglas hasta que llega la página nueva, ADR-0355 act. 2026-12-07), `lib/traslados-pases-reglas.ts` (qué dice cada pase:
  tono, pestaña, nombre, campos a ciegas con `esCiego`, la marca «Falla» de una caja de Dañadas con `esCajaDeFalla` (ADR-0734, 3c: en la
  franja de `PaseFrente.tsx` y de `MiniPase.tsx`), botón, sello, anillo `anilloDelDia`/`hechasHoy`, `paseInicial`, `vecinosEnPestana`;
  la caja como la deja lo que se hizo, `trasladoTrasDesenlace`/`paseAlSellar`; se apoya en `situacionTraslado`/`ordenarTraslados` de
  `lib/traslados-reglas.ts`), `lib/traslados-pedidos-pases-reglas.ts` (los pedidos y «Para enviar» como pases: `pestanaDelPedido`,
  `vistaDelPedido`, `vistaParaEnviar`, `pedidoPorHacer` = lo que cuenta `contarTePiden`; al responder, `pedidoTrasRespuesta` y
  `selloDeLaRespuesta`; `esDireccionDePase`, lo que `[id]/page.tsx` deja pasar sin 404) y `lib/traslados-reverso-reglas.ts`
  (`modoDelReverso`, `faltaQue`, la guía de foco del reverso).
  **Componentes** (`components/traslados-pases/`): `Billetera.tsx` (pestañas, anillo, buscador con `coincideBusqueda`, pila de
  `MiniPase.tsx`, ← →), `PaseTraslado.tsx` (el escenario que gira, `usePase()` = `girar`/`sellar`; «Lo siguiente» en el frente),
  `PaseFrente.tsx` (+ `LetrasQueGiran`, `LineaViaje`, `SelloPase`, `TrasladoMiniaturas`), `ReversoPase.tsx` + `useRecepcion.ts`.
  Estilos: `app/estilos/traslados-pases.css` (`tp-*`).
  **Guía impresa (ADR-0242 D-3, act. 2026-10-06):** `/inventario/traslados/guia/[id]` (fuera de `(billetera)`) → `getTrasladoDetalle` →
  `guiaDelTraslado` (`lib/traslados-guia-reglas.ts`: sin cantidades, sin la nota) → `components/traslados-guia/ImprimirGuiaTraslado.tsx`
  (térmica 80 mm o A4, `localStorage`) + `HojaGuia.tsx` (el papel, con el QR de `urlDelQrDeLaGuia`); impresión `#guia-traslado-print` en
  `app/estilos/traslados-guia.css`. El frente del pase que sale lleva `QrDeLaGuia.tsx` (`VistaPase.conGuia` = `llevaGuia`) y el reverso,
  «Guía». Sin RPC nueva.
  **Guía de remisión electrónica (ADR-0745, 2026-12-15):** `/inventario/traslados/guia-de-remision/[id]` (fuera de `(billetera)`) → `getTrasladoDetalle` + `leerGuiaDelTraslado` /
  `leerTransportistas` (`lib/guias-remision-lecturas.ts`: RPC `fn_guia_del_traslado`, `fn_transportistas_para_guia`) → `components/guia-remision/GuiaDelTraslado.tsx` (estado, imprimir, reenviar; avisa tras releer con `lib/useRefrescarYAvisar.ts`,
  preguntar) y su hoja `HojaEmitirGuia.tsx`, que llama a `POST /api/lucode/guia` → `lib/transmitir-guia.ts` (RPC `reservar_guia_traslado`, `emitirGuiaLucode` de `lib/lucode.ts`, y
  `actualizar_transmision_guia` / `registrar_fallo_transmision_guia`, solo con la llave de servicio). Enlaces: `TrasladoEnviado` y `ReversoPase`; el layout de `(billetera)` avisa «Faltan guías»
  con `fn_traslados_sin_guia`. Es la guía de SUNAT, no la hoja de arriba (esa se pega en la caja para contar).
  **Guía privada y sin traslado (ADR-0748, 2026-12-16):** `/inventario/traslados/guias` (la lista, fuera de `(billetera)`) → `leerGuias` (RPC `fn_guias_remision`) → `ListaDeGuias.tsx`, y
  `EmitirGuiaSinTraslado.tsx` abre la misma hoja sin traslado; `/inventario/traslados/guias/[id]` → `leerGuia` (`fn_guia_remision`) → `GuiaDelTraslado.tsx`. La hoja (`HojaEmitirGuia.tsx`, con
  `TarjetasOpcion.tsx` y, en su último paso, `BorradorDeGuia.tsx` con `lib/guias-remision-borrador.ts`) lee `leerDatosParaHoja` (`fn_transportistas_para_guia`, `fn_vehiculos_para_guia`, `fn_conductores_para_guia`, `fn_sedes_para_guia`, las categorías, y `leerPapelDeGuia` para el borrador) y da de
  alta con `registrar_transportista`, `registrar_vehiculo` y `registrar_conductor`. `POST /api/lucode/guia` reserva con `reservar_guia_remision` (de un traslado o sin traslado, transporte 01 o 02;
  `reservar_guia_traslado` queda como envoltura). Al enviar un traslado, `TrasladoEnviado` abre la hoja sola.
  **La guía rechazada, la consulta sola y el PDF (ADR-0748 act. 2026-12-17):** corregir una rechazada le da el número siguiente (`reservar_guia_remision`, `20261217201000`,
  columna `rechazos`); `POST /api/lucode/guia/consultar` → `consultarGuia` (la pantalla, al abrir una enviada, y su botón «Preguntar»); el cron `GET /api/lucode/reintentar` suma
  `consultarGuiasEnTramite`; `AvisoDeGuias` (montado en `app/(app)/layout.tsx`, lista en `lib/guias-esperando-sunat.ts`) pregunta lo mismo y avisa en cualquier pantalla; `GET /api/lucode/guia/pdf?id=` baja de Lucode el PDF de una aceptada («Descargar PDF» en `GuiaDelTraslado` y `TrasladoEnviado`). En un auto o una moto,
  `payloadGuiaDe` manda la marca sin placa ni conductor.
  **La guía impresa (act. 2026-12-17 c):** `/inventario/traslados/guias/[id]/imprimir` → `leerGuia` + `leerQrYHoraDeGuia` (`lib/guia-impresa.ts`: baja de Lucode la
  constancia y el XML; `qrDeLaConstancia`, `horaDelXml` en `lib/guia-impresa-reglas.ts`) → `ImprimirGuiaRemision.tsx` con `GuiaImpresa.tsx`
  (`app/estilos/guia-remision-impresa.css`, raíz `#guia-remision-print`). «Imprimir la guía» lleva ahí (`rutaParaImprimirGuia`).
  **Dar de baja y el auto o la moto (act. 2026-12-17 d, `20261217224000`):** «Dar de baja» en `GuiaDelTraslado` abre `HojaBajaGuia.tsx` →
  `POST /api/lucode/guia/baja` → `registrarBajaDeGuia` (`lib/transmitir-guia.ts`, RPC `registrar_baja_guia_remision`, con la sesión: no llama a
  Lucode); «Emitir otra guía» reabre `HojaEmitirGuia` con el número siguiente. En auto o moto la hoja manda `auto_o_moto` y la reserva
  `p_auto_o_moto`, sin placa ni conductor.
  **Recibir (ADR-0239, sin cambios de regla):** `getTrasladoDetalle` (líneas por `fn_traslado_lineas`) → `ReversoPase` → `useRecepcion`:
  conteo a ciegas con `leerConteo`; cada casilla se guarda sola en `registrar_recepcion_traslado` con `x-espera: no` (`crearColaEnSerie`; lo guardado lo recuerda la pestaña en `lib/recepcion-traslado-memoria.ts` y, si al volver con «atrás» se dibuja la copia del router, `useTrasladoAlDia` lo pone encima y pide la página de nuevo con `lib/copia-de-pagina.ts`, ADR-0239 act. 2026-11-11);
  escaneo `resolverEscaneo` (pistola o cámara: `EscanerConteo`), prenda de más; «Terminé de contar» compara; `confirmar_traslado(p_destino)`
  (piso o almacén, D-131); `cerrar_traslado_con_diferencia` (líder, con nota); `anular_traslado` (origen o líder, con motivo, responsable y
  token); «Avisar por WhatsApp» con `mensajeParaLaOtraSede`. **Quién recibe (ADR-0328):** en una terminal, `getFirmaRecepcion` → RPC
  `fn_traslado_firma_recepcion` y `firmaDelPaso`; si hace falta, el reverso pregunta «¿Quién recibe?» una vez y las prendas esperan (`inert`).
  **Lo siguiente (ADR-0242 D-6.1):** `EscenarioPase` calcula `loSiguienteDeLaRecepcion` (con `getStockPorUbicacion` + `aPrendasBajables`
  solo si iba a ofrecer bajar) y el frente del pase lo dibuja como su botón: «Bajar estas al piso» → `/inventario/bajar?lineas=`,
  «Imprimir etiquetas» → `/etiquetas-de-precio?unidades=…&traslado=<id>`.
  **Pedidos entre sedes como pases (ADR-0355, actividad 4):** Envías lleva «X te pide» (RPC `enviar_pedido_a_otra_sede` /
  `enviar_pedido_para_apartar` / `cancelar_pedido_a_otra_sede` / `cancelar_pedido_para_apartar` desde el reverso) y «Para enviar a X» («Armar
  el envío» → Nuevo traslado con `urlArmarEnvio`; «Ya no la envío» → `YaNoLaEnvioModal` de `ParaEnviar.tsx` → RPC `cancelar_para_enviar`);
  Te llegan, lo que pediste mientras esté abierto o pida «Avisar al cliente» / «¿Sigue en pie?» (`PedidoClienteModales.tsx`: RPC
  `subir_pedido_al_almacen`, `marcar_pedido_avisado`, `confirmar_pedido_sigue_en_pie`). El lado que envía nunca ve el nombre del cliente
  (`paraQuien`). **Pedir a otra sede (ADR-0242 D-7):** `BotonPedirAOtraSede.tsx` → `PedirAOtraSedeModal.tsx` → `GET
  /api/traslados/prendas-de-sede?sede=` (`fn_existencias` de esa sede; solo lo que puede enviar: `filasEnviables`) → RPC
  `pedir_a_otra_sede` con token atado al contenido.
  **El número del menú y el anillo** son lo mismo: `getNumeroDelMenuTraslados` = `getTrasladosPorAtender` (`contarRequierenAccion`,
  `transferencia_items!inner` deja fuera los vacíos) + `fn_pedidos_por_atender` (`numeroDelMenuTraslados`) → `(app)/layout.tsx` →
  `AppShell`; la billetera suma lo mismo (`anilloDelDia`, dos pruebas lo exigen). «Para enviar» no suma: lo que lleva más de 3 días se
  avisa en el Inicio de la sede (`paraEnviarAtrasadas`). Conteo y Caja usan solo lo que llega. Solo web, sin migración.
- `/inventario/conteo` (**Conteo rediseñado**, ADR-0282, 2026-09-29; **SQL en producción (comprobado por efectos el 2026-10-22)**) →
  **Inicio** `page.tsx` (`await exigirModulo("conteos")` en el `layout.tsx`; 5 lecturas en paralelo: `getConteosResumen` → RPC `fn_conteos_resumen`, sububicaciones,
  categorías, `getAlcanceConteo` → RPC `fn_conteo_alcance` —dato de apoyo: cuántas variantes trae cada lugar y categoría; si no llega, la tarjeta sale sin cifras— y traslados por atender) → `ConteoVista.tsx` (servidor: subtítulo fijo, sin cifras; con conteo abierto la tarjeta «en curso» con `ResumenConteo` y
  `AccionesEnCurso`; sin abierto, `AbrirConteo.tsx`: dónde/qué/quién en tres preguntas + «Tu conteo» (variantes, resumen y botón; guía de foco `lib/conteo-inicio-guia.ts`), `rpc abrir_conteo`; «Qué» es Todo / Una categoría / **Por prenda** (2026-10-01): `conteo/ElegirPrendas.tsx` busca con el filtro de Existencias sobre `GET /api/conteo/prendas` —se lee al tocar la opción, vía `lib/usePrendasParaContar.ts`; lógica en `lib/conteo-por-prenda.ts`— y las prendas elegidas viajan como `?variantes=`: es una vista, el conteo que abre la base sigue siendo «todo»; ver backlog 2026-10-01) + `ConteosLista.tsx` («Conteos recientes»: Todo correcto /
  N diferencias corregidas / Conteo parcial / Cancelado / En curso). `?variantes=` con abierto redirige a `/inventario/conteo/<id>?variantes=`.
  → `/inventario/conteo/[id]` decide por estado (`getDetalleConteo` → RPC `fn_conteo_detalle`, un solo jsonb con cabecera, resumen y líneas): **abierto** →
  `ContarConteo.tsx` (`ListaConteo` = una tabla con un `tbody` por percha, `FilaConteo` memoizada + `CampoContaste`; el estado de las líneas vive fuera de React en
  `control-conteo.ts`, cada fila se suscribe solo a su variante; guarda agrupado ~600 ms por variante y en serie con `x-espera: no`; escáner y buscador en un campo,
  cámara en ráfaga `EscanerConteo.tsx`, `AltaAlVuelo.tsx` sin costo; RPC `conteo_contar` (jsonb, `p_cantidad_contada` NULL des-cuenta, `p_confirmo_fuera_de_alcance`),
  `anular_conteo` vía `CancelarConteoModal`); **cerrado** → `ResultadoConteo.tsx`; **anulado** (o cerrado sin verificadas) → `CanceladoConteo.tsx`.
  → `/inventario/conteo/[id]/revisar` → `RevisarConteo.tsx` (pendientes por percha, diferencias con «Volver a contar» = RPC `conteo_recontar` y «Confirmar N» = RPC
  `conteo_confirmar_diferencia`; lógica pura en `lib/conteo-revision.ts`) → `/inventario/conteo/[id]/confirmar` → `ConfirmarConteo.tsx` (RPC `cerrar_conteo(p_parcial)`;
  errores del cierre en la barra fija; ADR-0328: en una terminal firma quien abrió el conteo hoy —`firmaDelPaso` con `abierto_hoy` de `fn_conteo_detalle`— o pregunta
  «¿Quién cierra el conteo?» una vez, y `notaDeArranque` dice si el cierre será el de arranque). Reglas puras en `lib/conteo-reglas.ts` (estado de una línea = misma regla que `fn_conteo_lineas_json`, copy, agrupación producto →
  color → tallas por `productoId`, `cantidadEscrita`: vacío = pendiente, nunca 0); `lib/conteo-inicio-reglas.ts`; textos de los hints en `lib/error-escritura.ts`
  (`HINTS_CONTEO`); la exactitud la lee Análisis v4 del último conteo cerrado de `fn_conteos_resumen` (ADR-0357; la del Análisis viejo, `exactitudConteos` en `lib/conteo-varianza.ts`, se borró el 2026-10-06). Kit compartido en `components/conteo/` (`EstadoLinea`,
  `ResumenConteo`, `PasosConteo`). **Sin** prioridad por valor, sin conteo a ciegas y sin costos. `cerrar_conteo` exige, en este orden: permiso, `conteo_vacio` (nada
  verificado), `conteo_pendientes` (salvo cierre parcial) y `diferencias_sin_confirmar`.
  - **Conteo I (ADR-0328, actividad 15, `20261004230000`/`230100`, en producción):** «Abrir un conteo» lee `getArranqueConteo` → RPC `fn_conteo_arranque`
    (dato de apoyo) y `avisoDeArranque` (`lib/conteo-inicio-reglas.ts`) dice si lo elegido será el conteo de arranque de su tramo (el almacén entero; en
    el piso, cada categoría; el cuadre del piso los reinicia), y `notaDeArranque`/`tramoDeArranque` (`lib/conteo-reglas.ts`) lo nombran al contar y al cerrar; «Aplicar todos completos»
    (`AplicarTodosCompletos.tsx`) llama UNA vez a RPC `conteo_aplicar_completos` vía `ControlConteo.aplicarCompletos` (nada se pinta antes de la respuesta)
    y las líneas quedan «Sin contar» (`etiquetaDeLinea`); `textoTerminado`/`textoRevision` dicen «12 contadas · 40 sin contar».
    «Completar todo» de UNA tarjeta (`ContarConteo.completarTodo`) llama UNA vez a RPC `conteo_completar_tarjeta` vía `ControlConteo.completar` (se pinta ya y se
    confirma o se revierte con la respuesta): esas líneas SÍ cuentan, pero quedan con `completada_con_atajo`, y Revisar y Confirmar leen la marca con `getCompletadasConAtajo`
    (`lib/conteos.ts`, un `select` a `conteo_items`) y la dicen con `textoAtajoEnRevision` (`lib/conteo-atajo.ts`; ADR-0328 act. 2026-10-22).
    Movimientos nombra el motivo `conteo_arranque` («Conteo de arranque»).
  - **«Conteos recientes» por día** (ADR-0296, 2026-10-01): `?dia=aaaa-mm-dd` filtra por el día de apertura (Lima). `page.tsx` pide `LIMITE_CONTEOS_FILTRABLES` (300) conteos a `fn_conteos_resumen` (sin SQL nuevo), `vistaDeRecientes` (`lib/conteo-recientes-reglas.ts`) decide qué filas se dibujan, `ConteosLista` las agrupa por día y dibuja cada una con **la misma fila que Movimientos** (`components/ui/lista-actividad.tsx`: hora · punto del resultado · ficha «Conteo N» · resultado · quién · variantes · flecha; el día lo rotula `etiquetaDia`; ADR-0296 act. 2026-10-01 b) y `FiltroConteosRecientes` (Todos · Hoy · Ayer · `CampoFecha` con los días con conteos marcados) cambia la URL.
- `/gestion/plan-del-piso` (**Plan del piso**, ADR-0329 + ADR-0328 actividad 12, 2026-10-05; módulo `plan_piso`, que nace sin rol y delegable;
  `layout.tsx` con `exigirModulo("plan_piso")`; tercera fila del grupo «Gestión» en `lib/menu.ts` desde ADR-0392, 2026-10-13; antes séptima de Inventario, con su tope subido a 8) → `page.tsx` →
  `lib/plan-piso-servidor.ts` (nunca lanza): `getGruposDelMix` = RPC `fn_grupos_mix` + `fn_categorias_grupo_mix` (leídas por `lib/plan-piso-grupos.ts`),
  `getPropuestaDelMix` = `leerLecturaDelPiso` (`fn_piso_plan_lectura`, el motor del piso) + `getCapacidadPiso` (`fn_capacidad_piso`) → `armarPropuesta`
  (`lib/mix-piso.ts`, puro; punto de partida de la industria por sede en `lib/mix-piso-partida.ts`) y `getFotosDelEspacio` = RPC `fn_espacio_piso` →
  `armarHistoria` (`lib/espacio-piso.ts`, puro). Tres pestañas en estado (`PlanDelPisoPestanas.tsx`, cliente; las tres quedan montadas): **Propuesta**
  (`PropuestaDelMix.tsx`, servidor, solo lectura; maqueta A «La percha», ADR-0352 act. 2026-10-11: la tarjeta «78 de 1,800 prendas» con su frase, los dos rieles de perchas «Hoy» y «Cómo quedaría» en `TarjetaDelRiel.tsx` —cliente: el resaltado al señalar o fijar un grupo— con el botón «¿Por qué?» y su panel en `PorQue.tsx` —cliente—,
  las fichas de «Fuera del riel», el aviso de las categorías «por revisar» `AvisoPorRevisar.tsx` (cliente: su botón abre la pestaña Grupos por el contexto de `PlanDelPisoPestanas.tsx`), y «El detalle, grupo por grupo»: la mancuerna `Mancuerna.tsx` (cliente: el cursor enciende una fila y flota una tarjeta con sus cuatro cifras; su lógica pura, en `lib/mancuerna-lectura.ts`) y la tabla; las siluetas se dibujan una vez con `SiluetasDelPlan.tsx` y se usan con `IconoDeGrupo.tsx`.
  **«Color de la tienda»** (ADR-0352 act. 2026-10-12; entre «Hoy» y «Cómo quedaría»): de qué familias de color es lo que cuelga y si se parece a lo que se vende. `armarPropuesta` suma `colorDeLaTienda` (y `repartoDeColor` en cada fila del riel) con `lib/plan-piso-familias.ts` (puro, con su prueba: las 6 familias más relevantes y «Otras», la marca solo con evidencia —residuo de Poisson, 30 ventas—, el desglose por color), sobre las mismas tallas y ventas del riel; sin RPC nuevo. Se dibuja con `ColorDeLaTienda.tsx` (cliente: `<BarraApilada>`, una celda por familia y qué familia está abierta), `DesgloseDeColor.tsx` (la `Tabla` de colores de una familia) y, al señalar un grupo, `DetalleDelGrupo.tsx` (la tarjeta de su reparto por familia, anclada al tramo por `TarjetaDelRiel.tsx`); estilos `pp-col*`, `pp-det*` y `pp-des*` en `app/estilos/plan-piso.css`.
  Las perchas, las unidades (5 a 100 prendas por percha) y todas las frases salen de `lib/plan-piso-percha.ts` y la silueta de cada grupo de `lib/plan-piso-siluetas.ts` (puros, con sus pruebas); el color de cada grupo vive en `app/estilos/plan-piso.css` (`--grupo-0..5`), la lectura en palabras `lecturaDeGrupo` y «Para empezar» de «Fuera del riel» —`referenciaFueraDelRiel`, con sus semanas en `lib/mix-piso-partida.ts`— en `lib/mix-piso.ts`; ADR-0352 act. 2026-10-11 (b)), **Grupos** (`GruposDelMix.tsx`, cliente: el líder prepara cambios en las filas y los guarda juntos con «Revisar y guardar» →
  RPC `fijar_grupos_de_categorias`, todo o nada, con el combo Responsable y PT409; un cambio preparado caduca si otra persona cambió la categoría) e
  **Historia** (`HistoriaDelEspacio.tsx`, servidor). Se degrada por pestaña: sin la lectura del piso o de las fotos se apaga solo esa pestaña.
   **«Configurar piso»** (ADR-0329, act. 2026-11-14): el botón de la cabecera (`acciones` de `<EncabezadoPagina>`), solo para el líder de una tienda; `page.tsx` lee la capacidad con su versión (`getCapacidadPisoConEstado`) y `components/plan-piso/ConfigurarPiso.tsx` la guarda con `fijar_capacidad_piso` (combo Responsable, choque de versión PT409, `router.refresh()`); reglas puras en `lib/capacidad-piso-config.ts`. Sin migración; si la base no responde, el botón sale apagado y dice por qué.
- `/gestion/frescura` (**Frescura del piso**, ADR-0208 paso 4, 2026-09-28; módulo `frescura`, que nace sin rol y
  `layout.tsx` con `exigirModulo("frescura")`; segunda fila del grupo «Gestión» en `lib/menu.ts` desde ADR-0392, 2026-10-13; antes sexta de Inventario) → `page.tsx` →
  `lib/frescura.ts:getFrescuraPantalla` (el líder: `armarFrescuraLider` = RPC `fn_frescura_sede` por cada tienda en
  paralelo + `fn_confianza_registro` una vez, y con eso la referencia de CAYLA y «Las N tiendas»; quien tiene el módulo
  sin ser líder: `armarFrescuraSede` = solo `fn_frescura_sede` de su sede; más `fn_temporadas` para los nombres, tolerante)
  → `analizarSede` (`lib/frescura-reglas.ts`, puro) → `components/frescura/FrescuraPanel.tsx` (cliente): lo que se DICE
  (colores A y frases C, elegidos por Felipe en `docs/maquetas/frescura-3c-2026-09/`), los filtros, el pie y la hoja de
  detalle salen de `lib/frescura-pantalla.ts` (puro, `frescura-pantalla.test.ts`). Filtros y prenda abierta en la URL
  (`?cat=&estado=&pordecidir=1&todas=1&q=&prenda=`) con `history.replaceState`: cambiar un filtro no vuelve al servidor.
  **Desde el 2026-10-05 (Formidable, ADR-0350 y la «Actualización 2026-10-05» de ADR-0208)** la pantalla se abre con lo por
  decidir primero (`vistaDeEntrada`), `getFrescuraPantalla` suma la miniatura de cada prenda con `getAparienciaVariantes` y la
  tabla `categorias` (tolerante, sin SQL nuevo) y la metodología vive en `FrescuraComoSeLee`. Piezas:
  `FrescuraFila` (fila en la computadora, tarjeta en el celular), `FrescuraDetalle` (`<Modal variante="hoja">` con la
  regla de la categoría), `piezas.tsx` (`FrescuraTiendas`, «Las N tiendas», se retiró el 2026-10-10 (c): comparar tiendas es CAYLA Global). Desde el paso 4b (2026-09-29,
  ADR-0208, migraciones `20261001100000`–`…200`, **sin pegar**) sí escribe, y solo una cosa: «Ya decidí» →
  `FrescuraDecidir.tsx` (hoja con guía de foco; `ComboResponsable`) → RPC `anotar_decision_frescura` /
  `anular_decision_frescura` sobre `retail.frescura_decisiones` (de solo agregar); `getFrescuraPantalla` suma en paralelo
  `fn_frescura_decisiones` (tolerada: si falla, la pantalla se pinta sin decisiones y lo avisa). Las cuentas —si sigue
  vigente, si sirvió, qué se sugiere después, y «Por decidir» como «quieta y sin decisión vigente»— son puras en
  `lib/frescura-decisiones-reglas.ts` (`aplicarDecisiones` es el único lugar que decide `porDecidir`) y las palabras en
  `lib/frescura-decisiones-pantalla.ts`; el filtro «Decididas» va en la URL (`?decididas=1`). Fuera de eso, los botones del
  detalle llevan a Existencias (`?variante=`), Historial (`?q=`), Traslados (`/inventario/mover?lineas=`) o Conteo, cada
  uno solo si el rol ve esa pantalla.
  **Desde el 2026-10-08 (ADR-0208, actualización 2026-10-07: cuatro decisiones de Felipe)** la pantalla tiene dos niveles y
  una segunda vara. (1) `rapidezParaDecidir` (`frescura-reglas.ts`, antes de `estaQuieta`) exige 2 ventas esperadas para
  condenar una prenda como lenta: con poca evidencia el índice protege (pilar) pero no condena. (2) **La vara de CAYLA de
  respaldo:** la ruta cron `GET /api/inventario/frescura-vara-cayla` (`lib/rutas-cron.ts`, `vercel.json` a las 8:20 UTC =
  3:20 de Lima; `cronAutorizado` + `crearClienteAdmin`) pide `fn_frescura_sede` por cada tienda activa con la llave de
  servicio (parche anclado del candado, migración `20261008120000`, pegada en producción el 2026-10-09), arma UNA curva por categoría con las
  unidades de todas las tiendas (`lib/frescura-vara-cayla.ts:calcularVaraCayla`, la receta de `referenciaCayla`) y la guarda
  en `retail.frescura_vara_cayla` por `guardar_frescura_vara_cayla` (solo `service_role`; se reemplaza entera: es un
  snapshot derivado del libro). `getFrescuraPantalla` la lee por `fn_frescura_vara_cayla` (`leerRespaldoCayla`, vigencia 3
  días, tolerada) y `analizarSede(lectura, respaldo)` decide por categoría contra qué juzgar: la tienda si tiene ≥ 10
  ventas; si no, CAYLA si CAYLA tiene ≥ 10 (`VENTAS_PARA_JUZGAR_SOLA`; la prenda se resta de la curva como la vio el cron);
  si no, la tienda y «aproximado». Cada prenda dice `juzgadaContra` y cada categoría lleva `respaldo` (con `enUso`). (3)
  **Nivel 1, el tablero «Cómo está el piso»** (`FrescuraTablero.tsx`; lógica pura `tableroVista` en `frescura-pantalla.ts`;
  la barra apilada por estado es `ui/BarraApilada.tsx`, la misma forma que «Deuda por vencimiento»): una fila por categoría,
  ordenada por lo que se queda o hay que mover; tocar una filtra la lista (`?cat=`). (4) **Nivel 2, la fila ejecuta:**
  `accionDeFila` vuelve la primera sugerencia un botón con su verbo («La cambié de lugar» anota a un toque; «Armar traslado»,
  «Retirar del piso» y «Ver sus ventas» abren la pantalla que lo hace con la prenda cargada; «Decidir» abre la hoja con la
  opción marcada), y hay UN solo camino para anotar, `components/frescura/useAnotarDecision.ts` (marca de reintento por
  prenda, firma, aviso con Deshacer 10 s), que usan la hoja y la fila. Sobre la tabla queda un solo aviso (pocas ventas); «sin
  temporada» y de cuándo es la vara de CAYLA viven en `FrescuraComoSeLee`. Pruebas: `frescura-vara-cayla.test.ts`,
  `frescura-respaldo-cayla.test.ts` y los 12 casos SQL de `scripts/pruebas/frescura_vara_cayla.mjs`
  (`pnpm pruebas:frescura-vara-cayla`, paso del CI). **Desde el 2026-10-10 (Formidable, 3 cambios con el OK de Felipe):** con algo por
  decidir el tablero se dibuja compacto (prop `compacto`; una línea por categoría, columnas de la grilla madre heredadas con `subgrid`) y
  completo si no hay nada por decidir; la vara solo habla en la excepción (`varaTablero` devuelve `null` para sólido y aceptable); el pie
  son dos frases plegadas (`resumenPie`); bajo el botón de la fila va `textoConsecuenciaFila` (qué pasa al tocarlo); la hoja dice «Anotar
  lo que hice» y la silueta de `loading.tsx` dibuja el tablero.
  **Desde el 2026-10-10 (b) (ADR-0208, «la tienda de un vistazo», 7 decisiones de Felipe; sin SQL nuevo):** la cabecera responde
  «¿Tu piso está fresco?» (`respuestaDelPiso`) y arriba va la barra por familia de categorías (`FrescuraPiso.tsx`; puro en
  `lib/frescura-piso.ts`: `pisoPorFamilia`, Fresca · Vigente · Envejeciendo · Aún no se sabe, en unidades y soles a precio de venta de la sede
  —`preciosDelPiso`, RPC `fn_precios_en_sede`—; «hace 4 semanas» con `pisoAnterior`, que reconstruye la sede del mismo libro con `lecturaAl`). La frase solo
  afirma si la tienda pasa la puerta de Análisis (`puertaDelPiso` = RPC `fn_motor_demanda_preparacion` + `preparacionDeSede`).
  Debajo, «Lo que mueve la aguja» (`FrescuraAguja.tsx`; puro en `lib/frescura-aguja.ts`: `loQueMueveLaAguja` con la acogida
  Gamma-Poisson por categoría, `ritmoPorCategoria` de `analizarSede`, la acción completa tallas → cambia de lugar → cuelga más; sin
  piso cuadrado, `loQueSeLlevan` con lo anotado en caja de `prendas_por_regularizar` —`anotadasDeLaSede`— y `sinEstrenar` con su enlace
  a Bajar al piso). En `analizarSede`: la vara del mes (`inicioDelMesLima`, 90 días congelados al día 1), dos relojes
  (`tramoDosRelojes`: Fresca por el modelo, Vigente y Envejeciendo por la unidad más vieja colgada) y la cola de la curva
  (`cortesConCola`). **En CAYLA Global** (`frescura` está en `MODULOS_DE_LA_VISTA_GLOBAL` y la ruta en `RUTAS_DE_LA_VISTA_GLOBAL`)
  `page.tsx` dibuja `FrescuraRed.tsx` con `lib/frescura.ts:getFrescuraRed` (`armarFrescuraLider` + las puertas de todas las tiendas +
  `familiasDeCategorias`) → `lib/frescura-red.ts` (puro: `resumenDeTienda`, `resumenCayla`, `cuadricula`); hoy solo para el líder
  (`fn_frescura_sede` exige operar la sede). El selector (`UbicacionSwitcher`) deja en su pantalla a quien elige CAYLA Global parado
  en una ruta de esa vista.
  **Desde el 2026-10-10 (c) (Formidable, ADR-0208):** toda la tienda arriba (`pisoDeLaTienda`, `conteoDeTodo`) y cada familia debajo; la
  puerta trae `falta` y `sinPrenda`, y su botón sale de `pasoParaHablar` (`lib/analisis-aviso.ts`, compartido con «Todavía no» de Análisis,
  `components/analisis/TodaviaNo.tsx`); «Aún no se sabe» con sus causas (`sinSaberPor`); `analizarSede(…, { dudas })` aparta la unidad que
  puede ser la vendida sin registrar (`cargarDudasCon` lee `prendas_por_regularizar` pendientes con `tallas ( valor )`); la aguja mide la
  edad contra su vara (`varaQueJuzgo`, `parteViejaEsperada`, `envejeceDeMas`) y suma lo anotado como venta. En CAYLA Global, cada tienda y
  cada celda llevan a `/gestion/frescura/tienda?tienda=&cat=` (`route.ts`: cambia la tienda con `cambiarUbicacionActiva` y vuelve a
  Frescura con la categoría elegida; enlazada con `<a>`, sin prefetch).
- `/gestion/analisis` (**Análisis**, ADR-0357, 2026-10-06; ruta `/inventario/resumen` hasta ADR-0392, 2026-10-13, primera fila del grupo «Gestión»: cinco pestañas —Hoy · Se acaba · No se vende · Sin salir · Qué pedir— (nombres cortos desde la cara B, ADR-0357 act. 2026-11-21; «Sin salir»
  nació el 2026-10-07, decisión 11);
  reemplaza Desempeño y Comparar períodos de ADR-0138, ADR-0245 y ADR-0277). La ve quien tiene el módulo `analisis`, y la encargada ve lo mismo
  que el líder: el dinero y el costo por prenda (ADR-0328, enmienda del 2026-10-06). Todo es de la tienda elegida arriba: la comparación de
  las tres tiendas vive en CAYLA Global (ADR-0357, decisión 3, act.). → `page.tsx` (`exigirModulo("analisis")` y
  `puede("analizar")`; la sede es SIEMPRE la del selector global; arma `AccesoAnalisis` —qué pantallas ve la cuenta— para no dibujar un botón
  que termina en «Sin acceso»; `?vista=` elige la pestaña con `leerVista`; mientras la tienda no cumple ADR-0346 abre con los datos de hoy y un aviso fijo, y `?ver=falta`
  abre «Todavía no» (`leerQueFalta`, `modoAnalisis` en `lib/analisis-aviso.ts`)).
  · **Lectura** → `lib/analisis-datos.ts:getDatosAnalisis` (servidor, una vez por visita, todo en paralelo; cada parte que falla va a
  `fallas`, se dice en una línea y su sección se calla): RPC `fn_motor_demanda_preparacion()` sin sede (ADR-0346; con `20261006213000`, las
  tres tiendas para quien analiza) → `leerPreparacion` / `preparacionDeSede` (`lib/motor-demanda-reglas.ts`) → `puedeHablar` de mi tienda
  (`ANALISIS_SIN_CANDADO=1` lo salta fuera de producción); `lib/analisis-sede.ts:getPrendasPorSede` → RPC `fn_analisis_sede` una vez por
  tienda (las prendas de cada una, en un jsonb; pide Análisis, no operar la sede; migración `20261006214000`, y `20261007120000` le suma
  `salio_al_piso` y `llego` y cuenta los días desde el piso; se lee con `lib/analisis-sede-lectura.ts`, que marca `sabePiso` si la base ya
  trae los campos nuevos); `lib/analisis-por-llegar.ts:getPorLlegar` → RPC `fn_analisis_por_llegar` (lo que viene en camino, por
  prenda, `20261006215000`); `lib/analisis-liquidar.ts:getLiquidarDesde` → RPC `fn_liquidar_desde` («Liquidar desde», uno para todos: tabla
  `parametros_analisis`, `20261006216000`); `lib/analisis-rinde.ts:getRindePorCategoria` → RPC `fn_resumen_comparacion_json` con A = B = los
  últimos 90 días de mi tienda (lo que más rinde por tipo, sin migración; la cuenta es `rindePorCategoria`, `lib/analisis-pedir.ts`);
  `getConteosResumen` (`fn_conteos_resumen`: el último conteo cerrado) y `getPedidosNoAtendidos` («Te pidieron y no había»). Los días de
  ventas de la tienda en el ERP (`diasDeVentas`, desde la primera venta de `fn_motor_demanda_preparacion`, hasta 30) van en `DatosAnalisis`; desde
  el 2026-10-14 cada prenda mide su ritmo en los días que estuvo colgada, de 7 a los de la tienda (`ventanaDeRitmo`/`conVentanaDeRitmo`,
  `lib/analisis-reglas.ts`). Desde el 2026-10-14 (ADR-0357, act.) también lee **lo vendido sin registrar** de mi tienda
  (`lib/vendido-sin-registrar.ts`: `leerVendidoSinRegistrar` → tabla `prendas_por_regularizar`, 30 días, por tipo para «Qué pedir»;
  `contarPendientes` para «Registrar N»; la misma lectura usa Frescura) y, si la cuenta ve `frescura`, **la lectura de Frescura de su tienda**
  (`getLecturaFrescuraDeTienda`, `lib/frescura.ts`): `dudadas` por talla (el grupo «Aún no se sabe») y la vara de cada categoría
  (`lib/analisis-vara.ts`: p75 y p90 de `varaQueJuzgo` como umbrales de «Vigílalas» y «Liquidar»). El cruce es puro:
  `lib/analisis-armado.ts` (`armarPrendas`: cada prenda de mi tienda con lo que tienen y venden las otras y lo que viene en camino).
  · **Contrato y reglas:** `lib/analisis-tipos.ts` (`DatosAnalisis`; `PrendaAnalisis` es una talla de un color) y `lib/analisis-reglas.ts`
  (puro: `grupoDe` decide comprar · enviar · liquidar · vigila · duda, una prenda en un solo grupo, con los umbrales de su tipo o «Liquidar
  desde» de respaldo; `diasQueQuedan` —al ritmo de su ventana, `diasDeVentas`—, `seEstaAcabando`, `nuncaSalio`, `porLlegar`, `otraSedeQueLaTiene`, `sedeQueMasVende`,
  `coincideBusqueda`; las cifras de la maqueta como constantes: 2 semanas para «se acaba», 30 días para vigilar, 90 en rojo, «Liquidar desde»
  de 1 a 999 con 60 de fábrica —sin tope desde el 2026-10-07, `20261007100000`—). «Sin salir»: `lib/analisis-piso.ts` (tipos, orden, vacíos); «¿Para cuánto te alcanza?» contra Navidad: por modelo, `modelosQueNoLlegan` y
  `alcanceDelModelo`; el tipo entero, con un solo tipo en el filtro, `alcancePorTipo` y `alcanceConFiltros` (talla por talla si hay talla o color en los
  filtros), todo en `lib/analisis-pedir.ts`. Filtros y orden (cara B): `lib/analisis-filtros.ts` y `lib/analisis-orden.ts`. A dónde lleva cada
  botón: `lib/analisis-acciones.ts` (`hrefComprar` → `/produccion/ordenes?nueva=<producto>` o `/compras/mi-plata` (desde 2026-10-23, ADR-0480 act.); `hrefEnviar` →
  `/inventario/traslados/nuevo?lineas=&destino=&desde=analisis`; `hrefReponerPiso` →
  `/inventario/bajar?lineas=`; `hrefExistencias`, `hrefMovimientos`; `lineasParaPedir` → `PedirAOtraSedeModal` → RPC `pedir_a_otra_sede`,
  ADR-0242 D-7). Cada una devuelve null si la cuenta no ve el destino, y el botón no se dibuja. Análisis no escribe nada, salvo «Sin venderse desde» (antes «Liquidar desde»; la cara B ya no propone liquidar):
  `HojaLiquidarDesde.tsx` (un `<Modal>` con `ComboResponsable`; reglas en `lib/analisis-liquidar-reglas.ts`) → RPC `guardar_liquidar_desde`.
  · **Pantalla** → `components/analisis/AnalisisPantalla.tsx` (cliente): `EncabezadoPagina` → la barra de filtros (`FiltrosAnalisis.tsx`: buscador, píldoras y «Ordenar por»; filtra en el navegador, sin URL ni
  loader) → las cinco pestañas (estado del cliente: `?vista=` se cambia con `history.replaceState`, sin loader) con el chip «Datos confiables
  / incompletos» (`HojaConfianza.tsx`) → la pestaña: `PestanaHoy`, `PestanaAcaba`, `PestanaQuieta`, `PestanaPiso` o `PestanaPedir`; si la tienda no puede
  hablar, `TodaviaNo.tsx` (`HoyTodaviaNo`, `VistaTodaviaNo`, `AnillosCondiciones`). Todo les llega por `contexto.tsx` (`useAnalisis`: datos,
  acceso, prendas filtradas, `diasDeVentas`, «Liquidar desde» en vivo, filtros, `abrirFicha`, `irA(vista, { foco })`, `pedir`). Piezas:
  `Tarjetas.tsx` (la cara B: `Respuesta`, la cifra grande de cada pestaña, y `TarjetaPrenda`, la misma tarjeta en todas), `piezas.tsx` (chips, «?», anillo, racha, `TilePrenda` sobre `MosaicoPrenda`, ADR-0333) e
  `iconos.tsx`. La ficha de la prenda es `FichaPrenda.tsx` (un `<Modal>` en tres bloques: `veredictoDe` y `cifrasDe` de `lib/analisis-ficha.ts`, `BarrasTiempo`, la
  tabla de talla y color). Un tooltip para la ficha (`data-tip`).
  · **Estilos y movimiento:** `app/estilos/analisis.css` (las clases de la maqueta bajo `.analisis`, con consultas de ancho del contenedor) + `analisis-b.css` (la cara B: respuesta, tarjetas,
  veredicto, «Hoy»), `analisis-quieta.css`, `analisis-pedir.css` y `analisis-ficha.css`, todas cargadas por `por-pantalla/analisis-pestanas.css`. Movimiento con excepción en ADR-0136 (act. 2026-10-06 (b)), vigilado por `lib/analisis-movimiento.test.ts`. Esqueleto:
  `loading.tsx`. Guía de foco: `no-aplica` (se lee, no se llena).
  · **Lo que quedó del Análisis viejo se borró** (2026-10-06, la limpieza aparte que anotaba ADR-0357; rama `claude/happy-zhukovsky-325b9f`):
  `lib/analisis-que-hacer.ts`, `resumen-desempeno.ts`, `resumen-comparacion.ts`, `resumen-lectura.ts`, `rotacion.ts`, `resumen-armado.ts`,
  `resumen-filtros.ts`, `resumen-busqueda.ts`, `resumen-acciones.ts`, `inventario-calidad.ts`, `conteo-varianza.ts` y `curva-variantes.ts`, con
  sus pruebas, y lo que solo ellos usaban de las libs compartidas: en `resumen-inventario.ts`, `getDesempenoInventario`, `getComparacionInventario` y sus ayudantes;
  en `resumen-reglas.ts`, el motor de reposición, las curvas rotas, el capital y la exactitud; en `resumen-formato.ts`, `resumen-periodo.ts`,
  `inventario-exposicion.ts` e `inventario-reglas.ts`, los textos, los períodos, el sell-through de exposición y los umbrales de esas
  pantallas; y `PrendaCelda`/`ProductoVarianteCelda` de `ui/PrendaCelda.tsx`. La RPC `fn_resumen_comparacion(_json)` se queda: la lee «Lo
  que más rinde». Siguen, porque los usan otras pantallas: `resumen-inventario.ts` (`getFilasRecientesDeSede`, `getFilasSemanaDeSede`,
  `getVentasDelMesDeSede`: Existencias, el Observatorio y Producción), `resumen-mapeo.ts`, `resumen-periodo.ts` (fechas de Lima),
  `resumen-reglas.ts` (velocidad y bandas de cobertura) y `resumen-formato.ts`. Qué borrar lo decidió un grafo de imports por declaración,
  sin contar pruebas (`docs/bitacora/2026-10-06-happy-zhukovsky-325b9f.md`).
  · **Miniatura + color** (`ui/PrendaCelda.tsx:SinFoto`, `ui/MuestraColor.tsx`, el mismo lenguaje que Existencias)
  en toda fila «Producto/variante» que sea una tabla real: Movimientos, Traslados › detalle y Conteo › detalle. Sin miniatura ni cápsula en
  Mover/Recibir (son `<select>` nativos: un `<option>` no admite marcado) ni donde el hex de color no viaja hasta la fila (Movimientos muestra el
  color como texto; Traslados › detalle (`ReversoPase`) y Conteo dibujan la prenda con `MiniaturaPrenda`, con la foto principal del producto). Análisis dibuja la suya con
  `TilePrenda` (`MosaicoPrenda` con el ícono de la categoría, ADR-0333).
  · **Existencias** (`/inventario`) tiene su propio ritmo y cobertura: `getRitmoRecientePorVariante`
  (`lib/existencias-ritmo-servidor.ts`, RPC `fn_ritmo_reciente_json`), dato secundario que degrada a «N/D» (nunca tumba la
  pantalla). Desde el 2026-11-14 arranca con las cantidades delgadas de la sede (`getCantidadesDeSede` + `pisoDeCadaTalla`,
  `lib/stock-de-sede-reglas.ts`), que la lista reutiliza (`getExistencias(…, { cantidades })`): ya no espera a la lista entera. Y la lista
  tampoco lo espera a él (ADR-0662, act. b): la página le pasa al panel su promesa (`lib/existencias-ritmo-panel.ts:ritmoDelPanel`) y el
  panel lo pone en cada fila al llegar (`components/existencias/useRitmoReciente.ts` → `aplicarRitmo`, que calcula ahí la cobertura con el
  piso de la fila); mientras tanto, sus dos columnas y «¿Cómo se vende?» dicen «calculando».
  El `getCoberturaPorVariante` de `resumen-inventario.ts` ya no lo llamaba nadie y se borró el 2026-10-06.
- `/inventario/recibir` (sin factura) **ya no existe como pantalla** (ADR-0330, 2026-10-04): se fundió en la puerta «Llegó
  mercadería» de `/recibir` y la ruta es un redirect de `next.config.ts`.
- **«Agregar proveedor» desde `/recibir`** (2026-10-10): `LlegoMercaderia.tsx` abre el mismo `ProveedorModal` de Compras ▸
  Proveedores (RPC `registrar_proveedor`, que la base ya exige a `fn_puede_gestionar_proveedores`) y deja elegido al recién
  guardado; la página pasa `puedeAgregarProveedor` (`puede(persona, "editarCuentasProveedor")`) y los rubros en uso
  (`getRubrosEnUso`, `lib/proveedores.ts`). Quien no tiene el módulo ve a quién pedírselo.
  **Solo a quien se le recibe mercadería** (ADR-0452 act. 2026-10-21): `getProveedoresActivos` trae `rubros` y `LlegoMercaderia` y
  `recepcion-conteo/LlegoSinAviso.tsx` filtran con `lib/proveedores-reglas.ts:proveedoresParaPedir` (sin los «solo de gastos»: luz, agua,
  internet); `LlegoSinAviso` suma su «¿No está? + Agregar proveedor» con `components/useAltaDeProveedor.tsx` (el modal fuera del `<form>`).
  **Lo del Taller no entra por Recibir** (ADR-0734, actividad 6): el disparador `trg_lotes_no_del_taller` rechaza todo lote nuevo con el
  proveedor del Taller (`fn_proveedor_es_del_taller`, que lee `taller_parametros.proveedor_alias_id`), venga de `recibir_lote`, `recibir_envio`,
  `fn_recepcion_entrar`, el alta con llegada o la que se escriba después; el alias («CAYLA SAC») está archivado, así que no sale en estas
  listas, y las tres puertas dicen «Lo del Taller llega por Traslados».
  **El Taller ofrece y la tienda pide** (ADR-0738, 7a): en la página de la orden, `RepartoDelTaller` lee `fn_reparto_del_taller` (lo libre en el
  almacén, lo que vende cada tienda de la categoría, la última oferta) y `OfrecerALasSedesModal` manda la propuesta de
  `lib/reparto-taller-reglas.ts:propuestaDeReparto` a `ofrecer_a_las_sedes` (tablas `ofertas_taller` y `oferta_taller_lineas`). La tienda la ve
  en `/inventario/traslados/ofertas` (`fn_ofertas_taller_de_la_sede`, también el aviso «Lo que ofrece el Taller» del Inicio) y responde en
  `ResponderOfertaModal` → `responder_oferta_taller`, que crea el pedido de siempre con `pedir_a_otra_sede` (ahora acepta al Taller como origen).
- **Recibir, la carga (ADR-0764, 2026-12-22):** `recibir/page.tsx` pide sus datos en `lib/recibir-carga.ts` (`cargarLlegada`, `cargarRecibidas`,
  `cargarContraFactura`): dos rondas en vez de ocho, y el envío de cada lote viaja con el lote.
- **Recibir y el cambio de sede** (ADR-0330 act. 2026-10-11): `recibir/page.tsx` monta `LlegoMercaderia` y `RecepcionEnvio` con
  `key={claveDeLaRecepcion(<sede>)}` dentro de `components/ui/TrabajoPorSede.tsx` (uno por vista, sin la sede en su key), que
  guarda lo contado en la sede que se deja y se lo devuelve a la pantalla al volver (`useTrabajoPorSede`). Lógica pura:
  `lib/recibir-cambio-de-sede.ts`. Las dos puertas usan `useSalidaSinGuardar`, que también avisa lo guardado en otra sede.
- **Ventas sin registrar = `/inventario/por-regularizar`** (ADR-0330, 2026-10-04; antes la pestaña `/recibir?vista=por-regularizar`,
  que redirige aquí) → `app/(app)/inventario/por-regularizar/page.tsx` (puerta del módulo `existencias` en su `layout.tsx`) →
  `lib/por-regularizar.ts` + `lib/por-regularizar-stock.ts` (`fn_existencias` por tienda) + `PorRegularizarLista.tsx` → la mesa **«Una a la vez»** (2026-11-30, en los cuatro filtros; reemplazó a la de talones · puente · prendas de ADR-0360): `components/por-regularizar/` (`MesaRegularizar`, `VentaDeTurno`, `PuenteUnion`, `PanelPrendas`, `TarjetaCandidata`, `FichaCandidata`, `ResumenResuelta` con `lib/por-regularizar-resuelta.ts`, `FranjaAvance`), lógica pura en `lib/por-regularizar-mesa.ts`, estilos en `app/estilos/ventas-sin-registrar.css`; el modal «Regularizar» ya no existe (es el puente) → RPC `regularizar_prenda` (detalle en «Recibir mercadería»,
  más abajo). **«¿Cómo estaba?» sugerido por el libro (ADR-0328 act. 5, rescatado de #788 el 2026-10-12):** `lib/por-regularizar-libro.ts` (`getLibroPorVenta`, nunca lanza) → RPC de lectura `fn_candidatas_por_regularizar` (saldo de cada prenda a la hora de la venta y lo primero que llegó o se ajustó después) → lógica pura `lib/por-regularizar-deduccion.ts` (`deducirForma`, `avisoDeRespuesta`) → `MesaRegularizar` → `PuenteUnion` marca «Sugerida» (sin elegirla) y avisa en ámbar si se elige la contraria. **Lo que `regularizar_prenda` va a rechazar, dicho antes del botón (revisión de #975):** una prenda sin unidades libres pregunta desde el navegador si entró alguna vez a la tienda (`components/por-regularizar/usePrendaSinCargar.ts` → RPC de lectura `fn_prenda_cargada_en_sede` + `fn_carga_inicial_sedes`, `x-espera: no`) y, si no, la nota dice la misma frase que la base (`prendaSinCargar`/`notaSinUnidades` en `lib/por-regularizar-reglas.ts`); y bajo el «Responsable», que nadie regulariza su propia venta (`motivoPropiaVenta`, con `FilaPorRegularizar.vendidoPorId`). Solo avisan: el botón y la guía de foco no cambian. **«Una a la vez» (2026-11-30):** con «Pendientes», `MesaRegularizar turno` muestra una venta por vez (`VentaDeTurno` + `PuenteUnion sinVenta` + `PanelPrendas`), «Ver ficha» abre `FichaCandidata`, los filtros viven en la URL (`lib/por-regularizar-filtros.ts` + `FiltrosCola`), la sugerida se reparte para toda la cola en `PorRegularizarLista` (`repartirSugeridas`) y el libro de la prenda elegida con 0 libres se pide aparte (`useLibroDeLaElegida` → RPC de lectura `fn_libro_de_prenda_en_venta`, 20261130165000). Existencias tiene el acceso con su número (`lib/por-regularizar-cuenta.ts`, `contarPorRegularizar`: solo cuenta,
  con el mismo alcance que la lista); los avisos del Inicio y del Observatorio apuntan aquí. **Corregir lo anotado (ADR-0369, 2026-10-09):** «Corregir lo anotado» bajo la venta (`VentaDeTurno`, pendientes y cerradas) → `CorregirPrendaSinRegistrarModal` (la hoja de Vender, `PrendaSinRegistrarModal` en modo `corregir`; listas de `lib/prenda-sin-registrar-listas.ts`, reglas en `lib/corregir-prenda-sin-registrar-reglas.ts`) → RPC `corregir_prenda_sin_registrar`; la línea «Corregido por …» sale de `fn_correcciones_prenda_sin_registrar` (leída en `getPorRegularizar`). **Desde el detalle de una venta (2026-10-06):** Ventas ▸ Historial ofrece «Regularizar prenda» (`accionesDeVenta`, clave `regularizar`) si la línea tiene su fila de la cola `pendiente` (`FilaHistorial.itemsPorRegularizar`, embebida desde `venta_items`) y lleva a `/inventario/por-regularizar?ubicacion=&item=`, que abre la hoja de esa prenda (`PorRegularizarLista`, prop `abrirItemId`). **Cierre de arranque (ADR-0334, 2026-10-04):**
  un líder da por hechas, en bloque y dentro del plazo de su tienda, las ventas que ya no se pueden identificar → botón en la lista →
  `CerrarColaArranqueModal.tsx` (reglas puras en `lib/cola-arranque-reglas.ts`; plazos por `getPlazosColaArranque`) → RPC `cerrar_cola_arranque`
  (tablas `cierres_cola_arranque` y `cola_arranque_plazo`; estado `cerrada_sin_prenda`, sin prenda y sin movimiento de stock). Cambios y
  devoluciones de una prenda cerrada siguen bloqueados (`fn_exige_prenda_regularizada`); un líder la «reabre» (`ReabrirPrendaModal.tsx` →
  RPC `reabrir_prenda_cerrada`) para regularizarla y devolverla. Antes de cerrar, «Identificar con sugerencias» (`SugerenciasColaModal.tsx`
  → RPC de lectura `fn_cola_arranque_candidatas`, que se apoya en la base común `fn_candidatas_de_venta` (todas las parejas posibles de una tienda, para
  quien la opera), + `regularizar_prendas_sugeridas`, todo o nada) une las ventas que tienen UNA sola prenda posible; la base propone y un líder
  confirma fila por fila.
- **«Nuevo traslado» = `/inventario/traslados/nuevo`** (ADR-0242 D-4, 2026-10-03; antes `/inventario/mover`) →
  `app/(app)/inventario/traslados/nuevo/page.tsx` → `MoverMercaderiaFormV2.tsx` → RPC `iniciar_traslado`; acepta
  prellenado por URL (`origen`, `destino`, `variante`, `cantidad`, `lineas`), validado en la página. Cuelga de la
  carpeta de Traslados, así que el menú lo marca bajo Traslados y su layout pone la puerta del módulo. `?desde=existencias`
  hace que «← Existencias» sea la vuelta (`volverDeNuevoTraslado`). **`/inventario/mover` solo redirige** aquí con todos
  sus parámetros (`urlNuevoTrasladoDesdeMover`, `lib/traslados-reglas.ts`), para los enlaces de Producción, Cambios
  y Frescura, que no se tocaron (Análisis v4 ya abre `/inventario/traslados/nuevo` directo, ADR-0357).
  **Tras enviar (ADR-0242 D-3, 2026-10-03):** el formulario guarda el id que devuelve `iniciar_traslado`, lee el número
  (`transferencias.numero`, GET con tope de 2 s: si no llega, la pantalla sale sin número) y pinta `TrasladoEnviado.tsx`:
  «Traslado N», la lista de lo que va en la caja (con cantidades: quien envía las sabe) y un mensaje para la otra sede que
  **no dice cuántas prendas van** (`mensajeParaLaOtraSede`, `lib/traslados-reglas.ts`, solo recibe nombres). El WhatsApp de
  la sede destino sale de `getWhatsappDeSedes` (`lib/traslados.ts`, tolerante; es `ubicaciones.whatsapp_numero`, el de las
  tiendas, que nació para el QR del club); sin él, WhatsApp abre sin destinatario. El formulario sigue bloqueado hasta
  que sale esta pantalla (el token ya se renovó: un clic de más duplicaría el traslado).
  **Lo que sale del Taller lleva su precio (ADR-0733, actividad 2):** desde un Taller, la página pide
  `lib/precio-taller.ts:getPreciosParaEnviar` → `fn_taller_precios_para_enviar` (los modelos que cosió y tiene en el almacén, con su precio y
  la orden desde la cual ponérselo). `MoverMercaderiaFormV2` dice en la línea «a S/ X cada una» o, si falta, lo avisa con «Poner precio», que
  abre `PrecioDelTallerModal` (la hoja de la actividad 1) fuera del `<form>`; sin precio no envía (`primeraLineaSinPrecio`). En la base, el
  disparador `trg_traslado_precio_del_taller` (AFTER INSERT en `transferencia_items`, dentro de `iniciar_traslado`) frena la caja entera con la
  pista `traslado_sin_precio_taller`, o guarda en `transferencia_items_taller` la fila vigente de `precios_taller` y el costo real
  (`fn_costo_real_taller`: el costo de la prenda en el Taller, `fn_costo_taller` de ADR-0734, si el Taller cosió esa talla y color; si no,
  nulo). Lo guardado no se cambia ni se borra.
  El reverso del pase (`EscenarioPase` → `getPreciosDelTraslado` → `fn_traslado_precios_taller` → `ReversoPase`) dice cuánto vale la caja al
  precio del Taller y, a quien ve los costos del Taller, cuánto le costó; no durante el conteo a ciegas. Reglas puras en
  `lib/precio-taller-reglas.ts`.
  **Dos costos (ADR-0734, actividad 3a; solo base, la web no cambia):** lo que está en el Taller vale lo que le costaron sus órdenes, y lo que
  está en una tienda, `variantes.costo`. El del Taller vive en `costo_taller_historial` (solo agrega filas; el de hoy, la vista
  `costo_taller_hoy`; una prenda, `fn_costo_taller`/`fn_costo_en`; a una fecha, `fn_costo_en_al`). `fn_recalcular_costo_variante` promedia lo
  que entra con el costo de la sede donde entra. Al recibir, `trg_costo_cruza_al_entrar` (AFTER INSERT en `movimientos`, entradas de traslado)
  promedia en el costo del destino la caja que cruza entre el Taller y una tienda, con lo que costaba al salir. `trg_costo_taller_se_separa`
  (AFTER UPDATE OF costo en `variantes`) abre el costo del Taller, con el de antes, cuando cambia el de tienda de una prenda con libro. Existencias,
  el balance, el conteo, las pérdidas, el diario y el estado de resultados valen cada sede a su costo.
  **La venta interna (ADR-0734, actividad 3b):** una línea que salió del Taller con precio entra a la tienda a ese precio (`fn_precio_del_taller`,
  leído por `trg_costo_cruza_al_entrar`). El diario lo asienta el día en que la tienda recibe (`fn_asientos_venta_interna`, unida a `fn_asientos`):
  en el Taller, 1699/7019 al precio y 691/201 al costo de salida (`fn_costo_al_salir`); en la tienda, 201/1699 al precio. `fn_estado_resultados`
  suma la columna `venta_interna` («Venta interna»: resta esa venta en CAYLA), `fn_cuadre_ventas_finanzas` deja fuera la 7019 y
  `fn_presupuesto_vs_real_de` no le da topes a esa columna. En la web, `esLugar` (`lib/resultados-reglas.ts`) separa las columnas que son un
  lugar de CAYLA y de «Venta interna». Qué es una venta interna y cuánto vale lo dice una sola función, `fn_venta_interna_de` (la usan el
  asiento de la 3b y la vuelta de la 3c).
  **Una falla vuelve al Taller (ADR-0734, actividad 3c; migración `20261205003000`, sin pegar):** desde Dañadas, «Devolver al Taller»
  (`devolver_danada_al_taller`) manda la prenda en una caja propia, cuya nota empieza con «Falla: ». `vueltas_al_taller` guarda qué ventas
  internas deshace, de la más nueva a la más vieja y con tope por caja (`fn_vuelta_reparto`, `fn_ventas_internas_por_devolver`; la red,
  `trg vuelta_al_taller_valida`, con el candado de la variante). Al recibirla, `trg_costo_cruza_al_entrar` la devuelve al costo del Taller con
  que salió (`fn_vuelta_recibida`) y el diario asienta la regla `vuelta_al_taller`: en el Taller 7019/1699 al precio y 201/691 al costo; en la
  tienda 1699 al precio, 201 a lo que valía en ella (`vueltas_al_taller.costo_tienda`, congelado al salir) y la diferencia en 691. Anular la
  caja devuelve la prenda a Dañadas (`trg falla_vuelve_a_danadas_si_se_anula`). En la web: el grupo «Lo que las tiendas le devolvieron al Taller» (desde la 7c, también lo que no se vendió)
  (`TEXTO_REGLA.vuelta_al_taller`, `lib/resultados-reglas.ts`).
  **Las líneas del Balance (ADR-0734, decisiones 29 y 30; migración `20261205151000`, sin pegar; solo base):** la mercadería de CAYLA al
  corte, por prenda y sede, sale de `fn_bal_stock_lineas(fecha, prendas)`, y lo que viaja, por prenda y sede de origen, de
  `fn_bal_transito_lineas`. `fn_bal_stock` y `fn_bal_transito` solo las valorizan, cada sede a su costo. Las dos son internas (sin `execute`
  para las cuentas); las lee también el margen del Taller sin vender (actividad 4), con la lista de prendas (`p_variantes`), que pregunta el
  dueño de cada movimiento solo para esas prendas: 86 ms en vez de 8.7 s a una fecha de octubre.
  **El margen del Taller sin vender (ADR-0734, actividad 4, decisiones 31 a 34; migración `20261205152000`, sin pegar):** cada fila de
  `costo_historial` tiene en `margen_en_costo_tienda` el margen del Taller que hay en ese costo de tienda, promediado como el costo. Lo anota
  `trg anota_margen` (AFTER INSERT en `costo_historial`: `fn_costo_historial_anota_margen` → `fn_margen_anotar`) en la misma transacción, y
  `trg margen_inmutable` no deja cambiarlo ni borrarlo. `fn_margen_sin_vender_al(fecha)` suma el margen de lo que está en las tiendas y de lo que
  viaja desde ellas (con `fn_bal_stock_lineas` y `fn_bal_transito_lineas`). `fn_estado_resultados` lo resta en la columna `venta_interna` (su
  costo es −precio + el cambio del margen en el período), `fn_balance_general` en la línea `margen_taller` del activo, y `fn_patrimonio_cambios`
  y `fn_patrimonio_en_fechas` en la ganancia. La tabla y las funciones no tienen `execute` para las cuentas, y el diario no cambia. En la web:
  `margenSinVenderDe` y el grupo del margen en «De dónde sale» (`lib/resultados-reglas.ts`); la fila «Venta interna» al final de «Lo que dejó
  cada sede» (`filasDeSedes` con `interna` y `queHizoVentaInterna`, `lib/ganamos-reglas.ts`), que no entra a `porSede` («ninguna sede
  pierde»); las frases de «Te quedó» (`lib/estados-ganancias.ts`) y de «Ganaste» (`lib/estados-patrimonio.ts`); `MARGEN_TALLER` dentro de
  «Mercadería y telas» del Balance (`lib/balance-reglas.ts`, `lib/vale-reglas.ts`); y Escenarios, que mueve «Venta interna» con la palanca de
  ventas, como al Taller (`lib/flujo-caja-reglas.ts`).
  **Lo que el Taller cobra contra el pedido (ADR-0738, 7b-1; migración `20261208184000`, sin pegar):** `fn_a_prueba_de(movimiento)` dice cuánto
  de una entrada de una caja del Taller llegó de más que lo que la tienda pidió en esa caja (`separacion_pedidos.transferencia_id`; la prenda de
  más, al final). `fn_asientos_venta_interna` parte la venta: lo pedido a la 7019 y la 691; lo de más a la 4697 (pasivo) y la 2097 (activo).
  `fn_margen_a_prueba_al(fecha)` es el margen de lo que sigue a prueba (la 4697 menos la 2097, al céntimo) y `fn_margen_sin_vender_al` lo
  resta, sin piso en cero. `fn_balance_general` de CAYLA no muestra la 4697 ni la 2097 y suma su diferencia a la línea `margen_taller`. Las dos
  funciones nuevas no tienen `execute` para las cuentas; la web no cambia.
  **Lo a prueba se cobra al venderse (ADR-0738, 7b-2; migración `20261208195000`, sin pegar):** `fn_a_prueba_cobrado(hasta)` recorre los
  movimientos de cada talla y color que llegó a prueba a una tienda y devuelve, por salida y por caja, lo que el Taller cobra (lo pagado primero:
  el mayor faltante de stock contra lo recibido a prueba, que nunca baja). `fn_asientos_venta_interna` lo asienta como `venta_a_prueba` (4697
  contra 7019 y 691 contra 2097) y `fn_margen_a_prueba_al` lo descuenta. Sin `execute` para las cuentas; la web no cambia.
  **La devolución al Taller (ADR-0738, 7c-1; migración `20261208205000`, sin pegar; solo base):** `devolver_al_taller` (RPC, con sesión: Traslados,
  operar la tienda y quién lo hace) arma con `iniciar_traslado` una caja «Devolución: …» desde el almacén y escribe en `vueltas_al_taller`
  (ahora con `motivo` y `a_prueba`) qué entradas deshace: `fn_vuelta_reparto` toma primero lo a prueba sin cobrar y después lo pagado, y la
  devolución solo lo que llegó en los últimos 90 días. `fn_por_devolver_al_taller` (RPC de lectura) dice qué puede devolver la tienda. Al
  recibir, `fn_asientos_venta_interna` libera lo a prueba (4697 y 2097) y deshace lo pagado (7019 y 691); `fn_a_prueba_cobrado` no cobra lo
  que sale en una caja de vuelta. `caja_al_taller_con_su_vuelta` (diferida) frena la caja común de una tienda al Taller. La pantalla, en la 7c-2.
- `/inventario/cuadrar` (**Cuadrar el piso**, ADR-0328 decisión técnica 4 / actividad 3, 2026-10-04; **web y SQL en la rama
  `claude/inventario-cuadrar-el-piso`, sin pegar en producción**: `20261004200000` tablas → `20261004200050` Frescura →
  `20261004200070` Eliminar con historia → `20261004200100` funciones, antes de publicar la web; las funciones van al final y
  su guarda exige lo anterior). Es una función de Existencias (ADR-0306), no un módulo: se llega por
  «Cuadrar el piso» en la segunda fila de la cabecera de Existencias, que ve quien ve Existencias en su sede activa si separa
  piso y almacén (escanea la cuenta Almacén; confirmar es solo de un líder, en el mismo equipo y con esa sede elegida) → `layout.tsx` y `page.tsx` con `exigirModulo("existencias")` → `lib/sububicaciones.ts` (sin piso y almacén, solo
  una nota) → en paralelo `lib/conteos.ts:getCatalogoConteo` (el catálogo ENTERO: lo guardado que la sede no tiene es una
  «no cargada»), `lib/inventario-v2.ts:getStockPorUbicacion` (lo libre, solo para el aviso «no cargada» al escanear) y
  `lib/cuadre-piso.ts:getCuadrePisoEstado` = RPC `fn_cuadre_piso_estado` (la fecha del último cuadre; la usará la portada de
  Existencias) → `components/cuadre-piso/CuadrarPisoForm.tsx` (pasos con `PasosConteo`: Escanear lo guardado → Revisar →
  Confirmar; pistola con búfer, cámara en ráfaga con `EscanerConteo`, sonido de `lib/sonido-conteo.ts`, borrador por SEDE en
  el aparato —escanea la cuenta Almacén y confirma un líder en el mismo navegador—, guía de foco, combo Responsable y
  `firmar`) → RPC `previsualizar_cuadre_piso` (lectura: resumen y líneas con la cuenta de la base, `RevisarCuadre.tsx`) y RPC
  `cuadrar_piso` (todo o nada, solo líder, marca de reintento; si el almacén se movió después del escaneo devuelve qué prendas
  volver a escanear) → `ResultadoCuadre.tsx`. Lógica pura y probada en `lib/cuadre-piso-reglas.ts`.
- `/inventario/bajar` (**Bajar prendas al piso**, 2026-09-25, ADR-0208 bloque 1; **web publicada; en producción,
  `bajar_al_piso` pegada y el módulo `bajada_piso` sin confirmar**; sin
  pestaña ni hoja en el lateral, que no cambia: se llega solo por el botón «Bajar al piso» de la cabecera de
  Existencias, porque «+ Nuevo» ya no existe, ADR-0204; quien tiene el módulo sin Existencias solo llega por la URL) →
  `layout.tsx` y `page.tsx` con `exigirModulo("bajada_piso")` (el layout de `/inventario` no protege nada; «← Volver a
  Existencias» solo si el rol ve `existencias`) → `lib/sububicaciones.ts` (`getSububicaciones` + `encontrarPorTipo`: si
  la tienda no separa piso y almacén, solo una nota) → `lib/inventario-v2.ts:getStockPorUbicacion` →
  `lib/bajada-reglas.ts` (puro y probado: lectura del código con `resolverCodigoV2`, topes por lo disponible en el
  almacén, textos, borrador por tienda versión 2 con `enviadoEn`, `interpretarErrorDeBajada` —todo error sin código de
  Postgres es «red»; en `bajada_token_reusado` lee del `details` las líneas ya guardadas—, `resolverTokenReusado`,
  `loQueFalta`, `conTopeDeLaBase` y el búfer de la pistola `teclaDeLaPistola`/`alBufer`) → `BajarAlPisoForm.tsx`
  (escaneo con pistola, lista en el navegador, combo Responsable, `firmar`; tras un corte de red la lista se congela y
  solo ofrece «Confirmar de nuevo», o «Comprobar» si el borrador ya se había enviado; mientras se guarda o el loader
  está a la vista, lo que manda la pistola va a un búfer, `esperaOcupada()` de `lib/espera-estado.ts`) → RPC
  `bajar_al_piso`. La base se toca una sola vez, al confirmar.
  **«La tengo en la mano»** (2026-10-04, ADR-0328 actividad 9; **SQL `20261004223000` + `20261004223100` sin pegar en
  producción**): cada lectura suena (`sonidoDeLecturaBajada` → `lib/sonido-conteo.ts:avisarLectura`, el bip de Conteo); si la
  etiqueta no se lee, el mismo campo busca por nombre (`buscarPorNombre`/`accionDelEnterBajada`, sobre `filtrarConteo` de
  `lib/conteo-reglas.ts`) y ella toca la prenda (`leerPrenda`); el botón «Cámara» abre la ráfaga de Conteo (`EscanerConteo.tsx`
  con `textos` propios). Si el sistema dice 0 en el almacén, la tarjeta de `lib/bajada-en-mano.ts` (`ofertaEnMano`) ofrece «Ya
  estaba colgada» (no escribe nada) o «Corregir y colgar» → `BajarEnManoModal.tsx` (guía de foco, mismo Responsable de la
  pantalla) → RPC `bajar_en_mano` (+1 «Encontré prendas» en el almacén y la MISMA bajada de `bajar_al_piso`, todo o nada,
  unidas en `retail.bajadas_en_mano`).
- `/productos/[id]/editar` también (ADR-0281, decisión 5): la matriz de stock de la ficha (`ficha-producto/MatrizStockFicha.tsx`, y
  el stepper de `PanelDelTaller.tsx`) pide el ajuste con `onAbrirModal` y `ProductoForm` abre `AjustarInventarioModal` → RPC
  `ajustar_inventario` (la de Existencias: motivo, responsable, piso o
  almacén; solo la sede activa y solo con `puede(persona, "ajustarStock")`). La página del editor pasa `ajusteStock`
  (sububicaciones de la sede) a `ProductoForm` → `ContextoFicha`. Es inmediato y aparte de «Revisar y guarda».
- `/productos/[id]/editar` ▸ Costos (ADR-0631, 2026-11-07): la página lee `getCostoEnLaFicha` (`lib/catalogo-v2.ts`) → RPC
  `fn_costo_de_la_prenda` (la misma del Historial ▸ Costo: la cifra «Cada prenda te cuesta hoy…») y `fn_costo_de_las_tallas`
  (`20261107232000`: la última compra de cada talla gris, para su «?», y en `igualar` las tallas sin compra ni stock que toman el costo de
  la última compra, según `fn_tallas_para_igualar_costo`, la misma regla del script de una sola vez del 2026-11-09), y la pasa a
  `ProductoForm` → `ContextoFicha.costo`. La lógica pura es `lib/costo-tallas-reglas.ts`; `MatrizStockFicha` dibuja la línea y el «?», y
  `CambiarEnBloque` ofrece «Usar S/ … de la última compra» solo en esas tallas (`aplicarCostoEn`). «Ver la historia del costo» lleva a `/productos/[id]/historial?ver=costo` (`HistorialPrenda abrirEnCosto`).
- `/rotulos?productos=…&origen=existencias|almacen` o `&desde=<vista de Productos>` (ADR-0366; sin módulo propio, como
  Etiquetas de precio: la salida de Productos —cabecera, lo marcado y la vista rápida—, Existencias e Inicio de Almacén) → `lib/rotulos.ts` (`getRotulos`: los modelos
  pedidos y el catálogo activo para el buscador, todos con su marca y sus tallas activas —las prendas se suman y se quitan en el
  navegador, que reescribe la URL sin navegar—; solo lectura, SIN RPC ni tabla nueva) +
  `lib/rotulos-reglas.ts` (uno por modelo o todos juntos, tamaño del nombre, enlaces de ida y vuelta, papel y recorrido de la tira) →
  `components/ImprimirRotulos.tsx` (prendas, «Quitar todas» con «Deshacer», cómo salen) + `components/rotulos/TiraBrother.tsx` (la
  Brother y la tira con las copias; CSS en `app/estilos/rotulos-brother.css`) + `components/RotuloAnaquel.tsx` (62 × 40,1 mm
  acostado, el papel de la etiqueta; nombre —tamaño de `medidaNombre`—, «Marca: …» y tallas; CSS en `app/estilos/rotulo.css`). Imprime con
  `components/impresion/useImpresionBrother.tsx`, el mismo camino y la misma forma A/B (`cayla.etiquetas.modo`) que Etiquetas de precio.
- `/etiquetas-de-precio?lotes=…|?produccion=…|?campana=…|?producto=…|?variantes=…` (ADR-0180; `?producto=` también desde el éxito de Nuevo producto; `?variantes=` desde Existencias, ADR-0237; sin módulo propio, la salida de otras
  pantallas) → `lib/etiquetas-precio.ts` (`getEtiquetasDePrecio`: las `movimientos` de entrada del ingreso por `lote_id` o
  `produccion_id`, o el `stock` de la tienda de la sesión para una campaña o un producto; el alcance de una campaña y la
  campaña de HOY de cada prenda con `fn_campanas_por_variante`; todo con `leerTodas`; SIN RPC ni tabla nueva) +
  `lib/etiqueta-precio-reglas.ts` (puro: sumar por prenda, tallas del modelo, respaldo de SKU, mejor campaña, fecha de
  alcance, textos de la pantalla, cantidades, URL) → `ImprimirEtiquetasPrecio.tsx` (cantidades, vista previa, `window.print()`; la
  hoja `#etiquetas-precio-print` va por portal a `<body>`; en una Mac con el ayudante local, ADR-0304, la misma hoja va por `POST http://127.0.0.1:9631/imprimir` armada con `lib/mac-etiquetas.ts`, y el ayudante `public/mac-etiquetas/servidor.sh` la pasa a PDF con Chrome sin ventana y la imprime con `lp -o media=Custom.62x40.1mm`; en Windows, el ayudante de ADR-0750, ver «Ventas / caja») → `EtiquetaPrecio.tsx` (el diseño, en mm: `.etiqueta-precio`,
  una etiqueta de 44 × 62 mm para el cartón de 5 × 8 cm, impresa girada en `@page etiqueta-precio` de 62 × 44 mm (`.etq-hoja`,
  con `contain`) en `globals.css`; QR con `CodigoQR` a 22 mm, 20 con campaña). Se llega desde `EnvioRecibido.tsx`
  (Recibir: los `lotes` que devuelve `recibir_envio`), `RecepcionFormV2.tsx` (Ingreso sin comprobante: el id que devuelve
  `recibir_lote`), la página de la orden (orden del Taller cerrada, no muestra), la tarjeta de
  cada campaña en `EtiquetasLista.tsx` («Imprimir etiquetas de precio» / «Volver al precio normal») y Productos
  (`ProductosTabla.tsx`, acciones de la fila y de la ficha; `ProductosGrilla.tsx`, la vista rápida; y lo marcado en la
  Tabla, con `?variantes=`).

**Productos (catálogo V2, integración final 2026-09-15)**
- `/productos` → `lib/catalogo-v2.ts` (`leerListaYConteos` + `completarProductos`; la lectura en un viaje y su respaldo en
  `lib/productos-pagina.ts` y `lib/productos-pagina-reglas.ts`; filtros en la URL + Postgres; desde ADR-0756, RPC `fn_productos_pagina`
  (`20261223005000`), con `fn_productos_listado`/`fn_productos_facetas` (ADR-0308 tanda 2, `20261002200000`, `20261002200100`) como
  respaldo, sobre `fn_productos_filtro`; antes `fn_productos`/`fn_productos_resumen`,
  `20260915160000_productos_listado_filtros.sql`) → cabecera `EncabezadoPagina` + `ResumenSede` (ADR-0254) →
  `FiltrosProductos.tsx` (ADR-0308: buscador con atajo «/», panel abierto en la computadora —cookie `lib/panel-filtros.ts`— en
  filas «Prenda / Gestión» de `FiltrosPildora.tsx`, hoja `<Modal>` en el celular, cajas de precio con límites reales de
  `getPreciosExtremos` + `lib/productos-filtro-precio.ts`, chips, «N productos», un solo «Ordenar por» —`lib/productos-orden.ts`,
  «Más recientes» por defecto— y «Copiar enlace»; estado de la URL en `lib/productos-filtros.ts`, «Activos» por defecto) →
  `ProductosGrilla.tsx` (`?vista=grilla`, default; al tocar una tarjeta abre `components/vista-rapida/VistaRapidaProducto.tsx` —
  maqueta A «Matriz», 2026-10-05, ADR-0136 act. 2026-10-05—: matriz color × talla `MatrizUnidades.tsx` con las unidades de la sede por
  `useStockEnSede`, foto que sigue al color `FotoVistaRapida.tsx`, y pie fijo con Editar, Etiquetas —una celda, un color, una talla o toda la
  prenda, `lib/vista-rapida-producto-reglas.ts`—, Existencias y Eliminar; lo de las otras sedes sale de `existencias`, ADR-0270)
  o `ProductosTabla.tsx` (`?vista=tabla`, ADR-0254: una fila por modelo con foto, colores, tallas, precio, costo, margen,
  stock y estado; debajo de 768 px de tabla, una tarjeta por prenda; clic → ficha de variantes). Las dos usan
  `ProductoPiezas.tsx` y `lib/productos-vista.ts` (colores, tallas en curva, margen con `UMBRAL_MARGEN_BAJO`). La Tabla abre
  `AjustarInventarioModal.tsx` (RPC `registrar_movimiento`) y `EliminarProductoModal.tsx` desde su nivel (no desde la fila,
  ADR-0128); «Historial» navega a `/productos/[id]/historial`. Lo marcado se descontinúa o reactiva con la RPC
  `cambiar_estado_productos` (`20260928235000`: todo o nada, al reactivar revisa marca y proveedor) y cae al `update`
  directo si la migración no está en la base.
- Historial de la prenda (ADR-0354, maqueta A «Hilo del tiempo»): solo los CAMBIOS de la prenda y quién los hizo, sin ventas
  ni stock (esos viven en Movimientos, `?q=<código>`). Tres puertas, un mismo componente `components/historial-prenda/HistorialPrenda.tsx`
  (lógica pura en `lib/historial-prenda-reglas.ts`: filas → eventos, un guardado = una tarjeta): (1) el botón «Historial» de la
  vista rápida de la Grilla, que da vuelta la página dentro de la misma hoja y lee desde el navegador (`useHistorialPrenda`);
  (2) la ruta interceptada `@modal/(.)[id]/historial` desde la Tabla (`ui/ModalRuta.tsx`); (3) la página completa
  `[id]/historial/page.tsx`. Las dos rutas leen en el servidor con `lib/historial-prenda.ts`. RPC `fn_historial_prenda`
  (`20261006180000`): el ledger append-only `historial_producto_cambios` con nombres, color, quién y dónde ya resueltos, más el
  nacimiento de `producto_origen`; solo a quien tiene acceso a Retail, como la ficha (`20261223030000`), y el costo solo a quien ve el
  dinero de compras. Lo llenan disparadores: `fn_registrar_cambio_producto`
  (precio, costo, categoría, estado, marca, proveedor, color/talla/código corregidos), `fn_historial_nombre_producto`, la temporada y,
  desde ADR-0354, etiquetas (`variante_etiquetas`), variantes nuevas, fotos (`producto_fotos`), tejido y patrón; cada fila lleva su
  sede (`ubicacion_id`). `HistorialProductoPanel` se borró, y `fn_historial_producto_cambios` también (20261012213000).
- Eliminar un producto (solo Admin y Líder, ADR-0218): la opción vive en la vista rápida de `ProductosGrilla.tsx` y en la ficha
  de la prenda en `ProductosTabla.tsx` (`page.tsx` la enciende con `persona.rol === "lider"`, un Admin es un Líder) y abre
  `EliminarProductoModal.tsx`, que PRIMERO pregunta a la RPC `fn_producto_se_puede_eliminar` (`20260926220000`) y solo
  entonces ofrece borrar (`eliminar_producto`, con el combo «Responsable»). La regla de qué es «historia» vive UNA vez, en la
  base; `lib/eliminar-producto-reglas.ts` solo redacta los textos. Se puede si el producto nunca se movió; con historia se
  rechaza y la salida es descontinuarlo desde Editar. La pieza «Monto manual» del POS no se elimina nunca.
  **Desde ADR-0252 (`20260928230000`)** la ventana pregunta a `fn_producto_como_eliminar` (nivel libre / con_historia /
  con_documentos / sistema, si esta cuenta puede, prendas, movimientos y quién lo cargó), que lee `fn_producto_historia` (la
  única definición, cada renglón `borrable` o no; `fn_producto_se_puede_eliminar` también la lee). Con historia SOLO de stock
  y cuenta Admin llama a `eliminar_producto_con_historia` (respaldo en `respaldo_purgas.filas`, que devuelve
  `scripts/purga/restaurar-purga.sql`).
- **Fusionar productos duplicados (ADR-0650, 2026-11-12):** `components/fusionar-productos/FusionarProductosHoja.tsx` (se abre con «Fusionar» de la
  vista rápida, `ProductosGrilla.tsx`, y de la barra de marcadas de `ProductosTabla.tsx`) lee `previsualizar_fusion_productos` y guarda con
  `fusionar_productos` (con «Responsable»); los dos usan el mismo cálculo, `fn_fusion_productos_plan`. Lógica pura en `lib/fusionar-productos-reglas.ts`.
  El aviso «N posibles fichas repetidas» de `/productos` (`PosiblesDuplicados.tsx`) lee `fn_productos_posibles_duplicados` (`lib/posibles-duplicados.ts`).
  Un enlace viejo a la ficha o al historial de una fusionada lleva al que quedó (`lib/producto-fusionado.ts`).
- `/productos` (ADR-0281, 2026-09-29): 20 por página (`PRODUCTOS_POR_PAGINA`); `?orden=` acepta `recientes | antiguos |
  vendidos_desc | vendidos_asc | precio_asc | precio_desc` (`lib/productos-orden.ts`; las cuatro nuevas viven en `fn_productos`,
  `20260929180000`, parche por ancla; «vendidos» = unidades de `movimientos` salida/venta de 30 días, como `demanda`); el tamaño
  de las tarjetas (`grande | mediano | pequeno`) va en la cookie `cayla_grilla_tam` (`lib/tamano-grilla.ts`, la lee la página
  y la escribe `SelectorTamanoGrilla.tsx`; columnas `auto-fill` por ancho disponible); la cabecera lleva una frase y `<Ayuda>`.
- **Vocabularios guardados (ADR-0765, 2026-12-22):** `lib/vocabularios.ts` (`leerCategorias`, `leerSedes`, `leerColores`, `leerFamilias`, `leerMarcas`, `leerProveedores`, `leerTallas`, `leerTejidos`, `leerPatrones`, `leerSububicaciones`, `leerTallasDeCategorias`) → `lib/vocabularios-copia.ts` (`conCopiaPorVersion`; llave: versión del catálogo más columnas y orden) → `fn_catalogo_version`, que suben los disparadores `catalogo_version_cambio` (20260923184300 y 20261223035000). Cada lector pasa la puerta (`requirePersonaActualV2`) antes de la copia y, fuera del dibujo de una pantalla, lee en vivo. Lo que cada pantalla saca de la lista está en `lib/vocabularios-reglas.ts`. Los usan el marco (`getSedesActivas`, `getUbicaciones`), la sede elegida de un líder (`lib/persona-actual.ts`), Vender, «Prenda sin registrar» (`lib/prenda-sin-registrar-listas.ts`) y Existencias (`getSububicaciones`, `getLugarDeDanadas`, `getColoresParaExistencias`).
- **Precios en vivo (2026-10-08, firma de campañas 2026-10-30):** `components/PreciosEnVivo.tsx` (montado en `app/(app)/layout.tsx`) sondea cada 10 s `fn_catalogo_version` y `campanas_firma(tienda)` (`20261030223000`: el md5 de la lista de `campanas_vigentes`; si la función no existe vuelve a la lista, `lib/campanas-vigentes.ts`) y compara con `lib/precios-en-vivo-firma.ts`; si cambió, `router.refresh()`. Vender con caja abierta (`lib/usePreciosEnVivo.ts`) relee la lista de campañas y `fn_precios_en_sede` para corregir su ticket. Desde ADR-0758 las dos señales llegan en el pulso de la pestaña (`retail.fn_pulso`; el reloj en `lib/pulso-de-pestana.ts`, las reglas en `-reglas.ts`, lo real en `-navegador.ts`), que comparten el marco, Vender, Apartar, los tickets del piso, Caja, el combo «Responsable» (`lib/turno-compartido.ts`) y las dos estaciones. Sin pulso, cada pieza sondea como antes.
- **Precio propio por sede (ADR-0370):** `/productos/[id]/editar` dibuja «Precio por tienda» (`ficha-producto/PreciosPorSede.tsx` + `PrecioSedeModal.tsx`; RPC `fn_precios_sede_producto`, `poner_precio_sede`, `quitar_precio_sede`; reglas `lib/precio-sede-reglas.ts`, ejemplo `lib/sugerencias-precio-sede.ts`). La regla del precio es `fn_precio_en_sede` y la usan `registrar_venta`, `separar_prendas`, `editar_separacion`, `registrar_cambio`, `crear_proforma` y `regularizar_prenda`. Las pantallas leen `fn_precios_en_sede`: Vender en su página y en `lib/usePreciosEnVivo.ts`; Apartados, Cambios, Proformas, Ventas sin registrar, Etiquetas (`lib/etiquetas-precio.ts`), Existencias (`getStockPorUbicacion`) y Traslados (`EscenarioPase.tsx`) con `lib/precios-sede-datos.ts`; Productos marca «2 precios» (`ficha-producto/InsigniaPrecios.tsx`). **Desde el 2026-10-10 el precio de una tienda es de la PRENDA** (`precios_sede_prenda`, uno por prenda y tienda; `precios_sede` por variante quedó como historia, `20261011100000`): `fn_precio_en_sede` lo busca por la prenda de la variante, un disparador diferido en `variantes` (`fn_precio_sede_depurar`) quita el que queda igual al precio de la prenda, y `registrar_cambio` cobra con `fn_precio_para_cambio` (la misma prenda, al precio de la tienda donde se compró; `20261011100200`, que además hace que `fn_productos_filtro` filtre y ordene con el precio de la tienda; la segunda lectura de `separar_prendas` la arregla `20261011100100`). **Desde el 2026-10-11 también lo leen, con `getPreciosPorSede`/`getPreciosDeLasTiendas`:** Inicio de Almacén (`lib/inicio-almacen.ts`, la tarjeta «Nuevo en el catálogo»), Análisis (`lib/analisis-datos.ts` → `conPreciosDeMiTienda`), Dañadas (`getPrendasDanadasPendientes` → `precioEnLaSede`) y el aviso de costo de Catálogo ▸ Insignias (`lib/etiquetas-pantalla-datos.ts` → `precioMasBajoEnTiendas`); y Producción (`produccion/ordenes/page.tsx` → `conPreciosMasBajos` de `lib/produccion-reglas.ts`, solo para el líder) mide el margen con el precio propio MÁS BAJO de cualquier tienda (`precioPropioMasBajo`, `precioParaMargen`). La ficha lee los precios con `ficha-producto/usePreciosDeTienda.ts` (los comparten el bloque y la hoja «Revisa y guarda», `ConfirmarCambios.tsx`, que pregunta por cada tienda al cambiar el precio de la prenda); Productos, `/buscar` y la cabecera de la ficha muestran el precio de la tienda elegida arriba. **Desde el 2026-10-28 una COMBINACIÓN puede valer distinto en una tienda** (ADR-0370 act.): `precios_sede_variante` (excepciones, una vigente por combinación y tienda) manda sobre el precio de la prenda en esa tienda en `fn_precio_en_sede` (excepción → prenda → general; obsequio primero); `poner_precio_sede_variantes` / `quitar_precio_sede_variante` las escriben, un precio nuevo de la prenda en esa tienda las archiva y las depura el mismo disparador diferido; `fn_precios_sede_variantes_producto` las lista para la ficha (`ficha-producto/PreciosPorSede.tsx`, `usePreciosDeTienda.excepciones`) y Productos arma «N precios» talla por talla (`preciosDeTiendaPorProducto`). **Desde el 2026-12-24 una terminal elige en la tabla de «Precios» si lo que escribe cambia toda la prenda, un color o una talla** (selector en `ficha-producto/MatrizStockFicha.tsx`; plan y pasos en `lib/precio-aqui-reglas.ts`; `ProductoForm.guardarPrecioAqui` llama a las cuatro RPC de escribir según el paso). **Desde el 2026-10-15 la talla de obsequio sigue en S/ 0 y la ropa vale el precio de la tienda** (`20261015121000`, Felipe: «el precio de la prenda siempre debe ser el mismo de la tienda»): la talla que vale 0 en la grilla de una categoría que admite el 0 (`fn_categoria_admite_precio_cero`, Empaque: la bolsa de obsequio) vale 0 en toda tienda aunque la bolsa tenga precio propio ahí; la ropa con una talla en 0 en su ficha vale el precio de la tienda donde lo tiene (se vende, se aparta y se cambia a ese precio, y la web la ofrece ahí y, con «Todas», al mayor) y sigue sin precio en las demás. La regla está en `fn_precio_en_sede`; `fn_precios_en_sede` la aplica en una sola consulta desde el 2026-10-30 (`20261030222000`: llamarla por fila costaba ~130 ms por tienda; `pruebas:precio-sede-variante` caso 21 exige que digan lo mismo en toda combinación y tienda) (Vender y su «Agregar bolsa» muestran la de obsequio en 0 y la de ropa al precio de la tienda), `fn_productos_filtro` la escribe igual (`pruebas:precio-sede` exige que coincidan en cada variante), y `poner_precio_sede`/`quitar_precio_sede`/`fn_precio_sede_depurar`/`fn_precios_sede_producto` miran las tallas que ese precio alcanza, todas menos la de obsequio (también el piso del costo de la hoja, `costoMaximoGuardado(filas, admitePrecioCero)`, con la categoría guardada).
- **Lo que cobra la caja hoy, en Catálogo (ADR-0472, 2026-10-21):** el descuento de una campaña no se guarda en `variantes.precio`. `/productos` lee `fn_campanas_por_variante` con `campanasQueCobra` (`lib/etiquetas-precio.ts`, la misma función de la etiqueta de papel) para las variantes de la página y lo pasa como `campanasHoy` a `ProductosGrilla`, `ProductosTabla` y `vista-rapida/VistaRapidaProducto.tsx`, que dibujan `ficha-producto/PrecioConCampana.tsx` (lista tachada, precio de caja, «−20 %»). `/productos/[id]/editar` lee las etiquetas con `etiqueta_categorias` y las tiendas de cada campaña (`campanas_sedes()`, ADR-0486) y `ProductoForm` calcula con `lib/precio-de-hoy.ts` (`campanasDeLaFicha`, `precioDeHoy`, `fraseCajaCobra`) la frase de «Precio de la prenda» (`ficha-producto/PanelDelTaller.tsx`) y, al guardar, qué variantes cambiaron de precio en caja en cada tienda (`cambianEnCajaAlGuardar`, con las campañas que rigen en ella y su precio propio) para ofrecer reimprimir; `PrendasDeEtiquetaModal` hace lo mismo con `prendasQueCambianAlEtiquetar` (`lib/etiquetar-prendas.ts`). Las tres (con la hoja «Configurar») dicen el aviso con `cambioEnLasTiendas` y `avisoReimprimir`/`destinoReimprimir` (`lib/etiqueta-campana.ts`): nombra las tiendas donde el papel quedó viejo y ofrece imprimir solo si la sede de la cabecera es una de ellas.
- **El envío sigue a su contenido (ADR-0398, /chaos 2026-10-13):** las pantallas de Ventas y Caja que guardan con token (Vender, `GastoRapidoModal`, `IngresoRapidoModal`, `MovimientoCajaModal`, `apartados/ApartarVista`, `EntregarVista`, `ModalesApartado` —abonar, editar, enviar pedido— y `CambiosFlujo`) mandan con `lib/useIntento.ts` (reglas puras en `lib/intento-reglas.ts`): la marca sigue a la huella de lo que se manda, una ráfaga no manda dos veces y, si la respuesta no trae veredicto, la pantalla se congela (`fieldset.campos-congelables`, `components/ui/AvisoIntentoIncierto.tsx`; en Vender, `punto-de-venta/CobroEnDuda.tsx`) hasta reenviar lo mismo o preguntar con la RPC `fn_resolver_intento(op, token)`. Vender anota el cobro en curso en `claveLocal(sede, "cobro-en-curso")` y lo resuelve al volver. En la base, `intentos_con_token` + `fn_intento_con_huella` (interna) en las once funciones con token; el efectivo de una caja abierta no baja de cero (`fn_exigir_efectivo_en_caja`, disparadores diferidos `*_efectivo_no_negativo`); montos `*_montos_finitos` y `fn_monto_valido`; documento del comprobante (`fn_problema_documento_comprobante`, disparador `comprobantes_documento_valido`). La hoja de cobro ofrece solo los comprobantes con serie (`tiposDeComprobanteDeLaSede`, `vender/page.tsx` lee `series_comprobantes`).
- **El envío sigue a su contenido en Inventario (ADR-0401, /chaos 2026-10-14):** Nuevo traslado (`MoverMercaderiaFormV2`) y el pase de un pedido (`traslados-pases/PasePedido.tsx`) mandan con `useIntento` (`iniciar_traslado`, `enviar_pedido_a_otra_sede` o `enviar_pedido_para_apartar`). `fn_resolver_intento` también revisa un traslado (`hecho` con `transferencia_id`, `numero` y `prendas`). El envío que queda en el aire al recargar se resuelve al volver con `lib/useEnviosEnCurso.ts` (lo usan Vender, con `cobro-en-curso`, y Nuevo traslado, con `claveLocal(origen, "traslado-en-curso")`; reintenta a los 5 s si la pregunta falla, `proximaRevision`). En la base, `fn_intento_con_huella` también en `iniciar_traslado`, `enviar_pedido_a_otra_sede`, `recibir_lote`, `pedir_a_otra_sede`, `pedir_prenda_para_apartar`, `apartar_prenda`, `bajar_al_piso_desde_vender` y `arreglar_prenda_danada`; topes de nota y fecha en `iniciar_traslado`, `pedir_a_otra_sede` y `ajustar_inventario` (`20261014163000`).
- **La prenda de más de un traslado (ADR-0404):** `cerrar_traslado_con_diferencia` mete al stock hasta lo enviado; lo de más queda en `retail.traslado_sobrantes` (por revisar, fuera del stock). El pase lo lee con `fn_sobrantes_de_traslado` (`getTrasladoDetalle` → `TrasladoDetalle.sobrantes`) y la lista con `fn_sobrantes_por_revisar` (`getTrasladosDeLaSede` y el número del menú, `getTrasladosPorAtender`); la situación es `sobrante_por_revisar` / `con_sobrante` (`lib/traslados-reglas.ts`). La revisión es `components/traslados-pases/SobrantesPase.tsx` → `resolver_sobrante_traslado` (reglas puras en `lib/traslados-sobrantes-reglas.ts`). `fn_perdidas_de_traslados` cuenta como enviada la salida de una prenda que no venía en la caja.
- **Vender en el celular (ADR-0773, 2026-12-23):** bajo 640 px `PuntoDeVenta.tsx` monta `punto-de-venta/MostradorCelular.tsx` (la venta; arriba, la lupa, Catálogo y Sin registrar; abajo, Escanear, Cobrar y la
  barra Cliente/Descuento/Apartar/Más, con el resto en «Más») en vez del catálogo y el ticket de la computadora; el cobro se abre en `HojaDelTicketEnCelular.tsx`. Mismas RPC.
- **Tickets compartidos, del piso a la caja (ADR-0701, 2026-11-24):** «Mandar a la caja» del ticket (`PuntoDeVentaTicket.tsx`, `mandarACaja` de `PuntoDeVenta.tsx`) llama a `enviar_ticket_a_caja`; la caja lee `fn_tickets_compartidos` cada 5 s (`lib/useTicketsDelPiso.ts`) y dibuja «Del piso» dentro del ticket vacío o en una hoja desde el chip de la cabecera (`punto-de-venta/DesdeElPiso.tsx`); «Abrir» llama a `tomar_ticket_compartido` y entra por `retomarDe` como un ticket en espera; el basurero, a `descartar_ticket_compartido`; al cobrar, `ventaRegistrada` llama a `marcar_ticket_compartido_cobrado`. Llamadas en `lib/tickets-compartidos.ts`, reglas puras en `lib/tickets-compartidos-reglas.ts`. `vender/page.tsx` dibuja la opción solo si `fn_tickets_compartidos` responde. La hoja de cierre (`punto-de-venta/Esperas.tsx`, `TicketsSinCobrarModal`) muestra aparte los del piso.
- **Bolsas de despacho / familias fuera de los motores (ADR-0377, 2026-10-10):** Catálogo ▸ Familias (`/productos/familias`, `FamiliasLista` + `api/productos/familias`) trae el interruptor «Cuenta en Análisis, Frescura y el plan del piso» (`familias.entra_a_motores`, por defecto sí). La pregunta es `retail.fn_categoria_entra_a_motores(categoria_id)` (sin dato: sí) y la hacen `fn_piso_plan_lectura`, `fn_demanda_sede`, `fn_plan_compra`, `fn_analisis_sede` y `fn_frescura_sede`; la web lo hace en las dos lecturas directas de la cola de `lib/frescura.ts` (`lib/familias-motores.ts`). Vender: `vender/page.tsx` lee `familias` con la marca apagada y pone `fueraDeMotores` en cada prenda; `lib/bolsas-reglas.ts` elige las bolsas y `punto-de-venta/BolsaDelTicket.tsx` dibuja la fila «Bolsas · + Agregar bolsa» (en el `arriba` del ticket, junto a `ClientaDelTicket`) y su hoja, que agrega por `agregar()`. Un ticket de S/ 0.00 no se cobra (`motivoBloqueoCobro`) y `itemsParaLucode` no declara una línea de precio de etiqueta 0. Dinero, comprobante, Ventas, Finanzas y Resumen siguen contando la bolsa. **El precio 0 solo vale en esas familias (ADR-0384, 2026-10-12):** la regla es `retail.fn_categoria_admite_precio_cero` y la preguntan `registrar_venta` (`venta_sin_precio`), `revisar_producto_censo`, `crear_producto_con_variantes` y `catalogo_actualizar_producto` (`sin_precio`); en la web, `precioValido` (`lib/variantes-ficha-reglas.ts`), que usan Editar producto, la celda de precios de Nuevo producto (`celdaSinPrecio`, `lib/tabla-alta-reglas.ts`) y la caja (`sinPrecioParaVender` en `agregar()`, `lib/vender-reglas.ts`).
- `/productos/[id]/editar` → `ProductoForm.tsx` guarda en dos tiempos (ADR-0257): un `useState(capturar)` guarda la foto de «al
  abrir» y `lib/producto-cambios-reglas.ts:resumenDeCambios` la compara contra el estado actual en cada render (función pura,
  `CAMPOS_CUBIERTOS` obliga a decidir cómo se compara cada campo nuevo de la ficha). Mientras `resumen.total > 0`, sube
  `BarraDeCambios.tsx` (sobre `ui/BarraFija.tsx`) — el ÚNICO camino para guardar, sin panel a la derecha — y cada variante o
  campo tocado se marca en ámbar con «↺ Deshacer». «Revisar y guardar» valida y abre `ConfirmarCambios.tsx`
  (`<Modal variante="hoja">`): lista lo que cambia agrupado y pide el «Responsable» (`useResponsable`/`ComboResponsable`,
  ADR-0161/0162) ahí mismo. Guarda con `catalogo_actualizar_producto` y, en el mismo gesto si corresponde,
  `actualizar_variantes_etiquetas` y `asignar_temporadas` (por color, ADR-0246); un `PT409` (versión vieja, ADR-0193) deja lo
  escrito a la vista y cambia la barra a «Recargar la prenda». Salir con cambios sin guardar pregunta
  (`components/ui/useSalidaSinGuardar.tsx`: enlaces del menú, «← Productos», Atrás, cerrar la pestaña) y al guardar, el aviso
  dice qué cambió y quién firmó (`avisar.exito` con `detalle`) antes de volver a `/productos`.
  **Fotos por color (ADR-0279, 2026-09-29):** la sección «Fotos» de la ficha es `components/ficha-producto/FotosPorColor.tsx`
  (reemplazó a `components/FotosProducto.tsx`, la galería suelta con un combo de los 71 colores): un rectángulo por cada color
  que la prenda vende (`coloresFicha`, las variantes activas), con su portada o «Agregar foto de Beige», más «Todos los colores»
  y un bloque para las fotos de un color sin variantes activas. Las reglas —qué ve cada color, la principal, el orden, pasar de
  color— son de `lib/fotos-por-color-reglas.ts` (pura, con `.test.ts`); elegir → subir tal cual (ADR-0442; antes pasaba por `RevisarFotosModal`, ADR-0228)
  es el hook `components/ficha-producto/useSubirFotos.ts`, que también usa `AgregarColoresModal` (casilla «Foto de cada
  color»; sus fotos suben a la ficha por `ProductoForm.agregarColores` → `sumarFotosDeColores`). Recibe las
  fotos como se ven (`fotosComoSeVen`) y devuelve la lista; el anclaje al color de origen (`anclarFotos`) y `p_fotos` de
  `catalogo_actualizar_producto` siguen en `ProductoForm`. Sin migración.
  **Maqueta B (ADR-0313 y su actualización, 2026-10-02):** la ficha son cuatro secciones plegables (`ficha-producto/SeccionFicha.tsx`)
  y, en «Variantes y precios», la matriz color × talla (`ficha-producto/MatrizStockFicha.tsx`, reglas en `lib/matriz-ficha-reglas.ts`)
  con un stepper por celda. Cada toque es un ajuste de inventario por `ajustar_inventario` (`ficha-producto/useStockFicha.ts`: lotes de
  900 ms, `x-espera: no`, motivo/lugar/responsable de la visita), leyendo el stock con `leerVariantesParaAjuste` de
  `AjustarInventarioModal.tsx` (la única lectura de `stock` para ajustar, ADR-0270). A la derecha, `ficha-producto/PanelDelTaller.tsx`
  (foto por color con subida directa, colores, barras de stock con stepper, precio, «Falta …»). Desde el 2026-10-03 todo se hace en la
  matriz (pestañas Unidades · Precios · Costos con margen · Etiquetas; «⋯» por color para corregirlo o quitarlo; lápiz en cada talla;
  «+ Agregar talla»): `VariantesFicha` y «Más de cada variante» ya no existen (ADR-0313, act. 2026-10-03). Lo que subió de stock va al
  `RecordatorioEtiquetasProvider` (`app/(app)/productos/layout.tsx`) al salir de la ficha.
- Acciones masivas (activar/desactivar sobre la selección): UPDATE directo
  de `productos.estado` desde el cliente — sin RPC propia, ya alcanza con la
  RLS `productos_write_lider` (0004_rls.sql, solo líderes) y el trigger de
  arriba lo audita solo.
- `/productos/atributos?tipo=tejidos|patrones` → `page.tsx` lee `tejidos`/`patrones` (con `imagen_muestra_url`) y cuenta
  `productos` por `tejido_id`/`patron_id` → `TejidosLista`/`PatronesLista`; clic en la tarjeta → `DetalleMuestraModal`
  (lee `productos` + `producto_fotos` del tejido al abrir; sube la foto con `lib/muestra-atributo.ts` al bucket
  `retail-colores-muestras` y la guarda con PATCH `/api/productos/{tejidos,patrones}` → `imagenMuestraUrl`, validada por
  `lib/muestra-atributo-reglas.ts:leerUrlMuestra`). ADR-0256.
- Las cinco pestañas de `/productos/atributos` (`AtributosHub`: Colores, Tallas, Tejidos, Patrones y Temporadas; Sellos salió el 2026-10-22, ADR-0481) se arman con las mismas piezas de
  `components/atributos/kit.tsx` (barra de píldoras + buscador + «+ Agregar», título de grupo, tarjeta, estados vacíos):
  cada `*Lista.tsx` conserva su lógica y solo comparte cómo se ve. Los filtros son puros: `lib/atributos-buscar.ts`
  (`filtrarColores`, `filtrarPorNombre`, `usoDe`) y, para Temporadas, `lib/temporadas-pantalla.ts` (`estacionesDe`,
  `grupoDeTemporada`, `tonoDeTemporada`; dibujo en `MuestraTemporada`, molde `MuestraIcono` de `MuestraEtiqueta`).
  Temporadas abre en `?vista=lista` (la grilla) desde el 2026-09-28. ADR-0261.
- **Colores combinados** («Hueso con azul», ADR-0643): `POST /api/productos/colores` con `{ componentes }` llama a la RPC
  `retail.color_combinado` (busca o crea la mezcla; nombre y código los arma la base). La pantalla la arma con `ArmarMezcla`
  («+ Mezclar con…» de `ElegirColores`, antes «+ acompañante»; prop `conMezclas`: Nuevo producto y `recepcion-envio/HojaPrenda`); la lógica pura vive en
  `lib/color-combinado.ts` (nombre, componentes, punto partido). La carta y Atributos agrupan las mezclas en «Combinados» con `familiaEnCarta`.
- `/productos/campanas` (Catálogo ▸ Campañas y ofertas, ADR-0655; lo abren los módulos `campanas` o `etiquetas`) → la misma `SellosPantalla` con `modo="campanas"` y la misma lectura de abajo (`cargarEtiquetasPantalla({ modo: "campanas" })`); desde ADR-0677 (actividad 6) cada campaña es una fila de la lista (`campanas/FilaDeLista`, como un descuento) y, al tocarla, se abre al costado `campanas/PanelDeCampana`: el nombre, tres chips (`chipsDeCampana`), «Editar» y «Más» (repetir, imprimir, web, desactivar), sus ofertas como carteles (`cartelesDeCampana`, reglas en `lib/campana-panel-reglas.ts`) y sus prendas; tocar un cartel abre `OfertasHoja` editando esa oferta (`ofertaInicial`, 7c). El «?» abre `MapaCampanas`.
  Desde ADR-0677 (2026-11-18), arriba de las campañas van los **descuentos** (los cajones de ADR-0669): la lectura suma `campanas_descuentos(sede)`
  (`etiquetas-pantalla-datos.ts`, `descuentos`) y la lista es `DescuentosDeLaTienda` (`components/rebajas/RebajasDeTienda.tsx`, filas `campanas/FilaDeLista`).
  Tocar uno abre `campanas/PanelDeDescuento` (sus prendas, quitar con Deshacer, «Más»: cambiar el %, imprimir, desactivar) con
  `campanas/AgregarAlDescuento` (pistola, nombre o cámara → `buscar_prenda_para_rebaja`, `campanas_rebaja_de_prenda`, `poner_rebaja` /
  `poner_rebaja_varias`; `campanas_rebaja_de_variantes` dice de dónde venía cada talla para deshacer). «Nuevo descuento» y «Cambiar el %» son
  `campanas/HojaDeDescuento` (`crear_descuento`, `cambiar_pct_de_descuento`); desactivar, `desactivar_descuento`. Las reglas puras, en
  `lib/rebaja-rapida-reglas.ts`.
- `/productos/insignias` (Catálogo ▸ Insignias —se llamó «Sellos» hasta el 2026-10-23—, ADR-0481; desde ADR-0655 solo Rotación, Artesanal y General y solo con el módulo `etiquetas`; `?vista=campanas` y quien solo tiene `campanas` van a `/productos/campanas`; en el código sigue llamándose `sellos`) → `page.tsx` lee con
  `lib/etiquetas-pantalla-datos.ts` (`cargarEtiquetasPantalla({ modo: "todas", conVitrina: true })`: todas las filas de `etiquetas`, las
  prendas a la venta con su modelo, color, categoría y foto —`colores`, `categorias`, `producto_fotos`— y, para quien puede analizar, la
  lectura de Rotación de `lib/etiqueta-rotacion-datos.ts`: `fn_analisis_sede` por tienda, unidades y vendidas en 30 días por talla) →
  `components/sellos/SellosPantalla.tsx`, una billetera de pases: las pestañas Campañas (la primera), Rotación, Artesanal y General
  (`?vista=`, se cambian sin navegar), las pilas y lo que dice cada pase en `lib/sellos-pases.ts` (`pilasDeLaVista`, `marcaDelPase`,
  `prendasDelSello`, `loQueTiene`), el sello de tinta en `components/sellos/SelloTinta.tsx` y el movimiento en
  `app/estilos/sellos.css`. Guarda por las mismas puertas de antes: crear (`POST /api/productos/etiquetas` con el estilo de la vista),
  aprobar, rechazar, desactivar y reactivar (`PATCH`), configurar o repetir (`CampanaModal` → `actualizar_campana_etiqueta`) y
  prendas (`PrendasDeEtiquetaModal`); **desde el 2026-10-23 «Configurar» de una campaña abre `components/sellos/OfertasHoja.tsx` («Tres preguntas», ADR-0496): las ofertas de la campaña (`campana_reglas()` leídas en `cargarEtiquetasPantalla`; guardar, activar y retirar por `/api/productos/campana-reglas` → `guardar_campana_regla` (o `guardar_oferta` si la oferta elige modelos sueltos, `campana_regla_productos`, ADR-0655; o `guardar_oferta_y_ceder` si otra oferta le cede, `campana_regla_cesiones`), con los choques de «una prenda, una oferta por tienda y por día» leídos en la hoja por `fn_choques_de_oferta` (`components/sellos/ChoquesDeOferta.tsx`; desde ADR-0682, donde la base ya guarda tallas y colores sueltos de una oferta —`campana_regla_variantes`, `p_forma.variantes` de `guardar_oferta_completa`—, por `fn_choques_de_oferta_por_variante`; la lógica de las tallas vive en `lib/oferta-variantes.ts`) y frenados en la base por el disparador diferido `campana_reglas_sin_choques`, `activar_campana_regla`, `retirar_campana_regla`; lógica en `lib/campana-reglas.ts`, estilos `app/estilos/ofertas.css`; desde ADR-0677 (actividades 7 y 8) es la hoja de UNA oferta, sin pasos: ¿Qué le das? (las cinco formas con su ejemplo, `lib/oferta-que-le-das.ts`) y, debajo, ¿En qué prendas? (por categoría, prenda o insignia, con `CategoriasDeCampana.tsx`), ¿Cuándo y dónde? y Revisa (con el historial de la oferta abierta, `resumenAntes`); a la derecha, «En caja»: una compra de ejemplo con prendas de verdad cobrada con la cuenta de la caja (`lib/compra-de-ejemplo.ts`, sobre `descuentoDeCampana` y `ejemploDeGrupo`/`ejemploDeMonto`, con la foto de `prendasVitrina`); guardar, activar o retirar la cierran; de la franja de antes solo queda «Quitar el límite» de tiendas de una campaña vieja (`PATCH /api/productos/etiquetas`); cada oferta puede limitarse a algunas tiendas de su campaña (`campana_regla_sedes`); la caja las lee por `fn_campanas_en_sede`; `CampanaModal` solo se abre si la base no tiene las ofertas y desde la ficha de Tienda web**; imprime sus etiquetas de precio y enlaza al diseño (`/tienda-web/campanas/[id]`, para quien ve
  `campanas_web`). `/productos/campanas`, `/productos/etiquetas` y `/productos/atributos?tipo=etiquetas` redirigen aquí
  (`next.config.ts`). La tarjeta de UNA campaña (`TarjetaDeCampana`, en `components/EtiquetasLista.tsx`) sigue en la pestaña «Datos y
  prendas» de `/tienda-web/campanas/[id]`. Una campaña es una fila de `retail.etiquetas` con estilo `campana`; un sello, todo lo demás.
- ~~`/productos/liquidacion` (Catálogo ▸ Liquidación, ADR-0379)~~ — **retirada el 2026-11-13 (ADR-0653)**: sin pantalla ni módulo,
  y Vender ya no lee una etiqueta `LQ`. Las tablas y funciones quedan en la base, sin permiso para la web.
- **Tienda web** (ADR-0430, Felipe 2026-10-16): el grupo del lateral que junta lo de la tienda online. `/tienda-web/layout.tsx` deja
  entrar a quien ve alguno de sus módulos (`pedidos_web`, `vitrina_web`, `recomendaciones`, `configuracion`) y cada pantalla repite la
  puerta del suyo. Las direcciones de antes (`/vender/pedidos-web`, `/productos/vitrina…`, `/clientas/recomendaciones`,
  `/configuracion?tab=tienda-web`) redirigen en `next.config.ts` con su query. Las pantallas se describen abajo, cada una en su ruta.
- `/tienda-web` (Tienda web ▸ Resumen, módulo `tienda_web`, ADR-0430; sin él, redirige a la primera pantalla del grupo que se ve) →
  `page.tsx` lee, en paralelo y SOLO las de los módulos que la cuenta ve, `fn_pedidos_web_tablero` (de la tienda donde está parada),
  `fn_vitrina_modelos`, `fn_vitrina_looks`, `fn_vitrina_esperan`, `fn_recomendaciones` y `getConfiguracionTiendaWeb` → las cifras de
  cada pantalla (`cifrasDe` de cada una, `cifrasEsperan`, `cifrasLooks`, `estadoSedeWeb`) → `lib/tienda-web-resumen.ts` (puro: lo que
  pide acción, de lo urgente a lo que informa; las prendas de la ventana; lo que no se pudo leer) → `components/tienda-web/
  ResumenTiendaWeb.tsx` (desde 2026-10-26, en este orden: la bandeja de lo que pide acción, el camino de los pedidos —una línea si
  no hay ninguno abierto, `sinPedidosAbiertos`—, la ventana `MarcoWeb.tsx` con el mosaico y, a su lado, la tarjeta de tiendas;
  lo que no tiene nada que decir baja debajo de la ventana —«Todo al día» solo si se leyó todo, `vacioDePendientes`—; silueta propia en
  `tienda-web/loading.tsx`). Sin funciones propias en la base. Estilos y movimiento: `app/estilos/tienda-web.css` (vigilado por `lib/tienda-web-movimiento.test.ts`).
- `/tienda-web/vitrina` (Tienda web ▸ Vitrina, módulo `vitrina_web`, ADR-0408 act. 3) → `page.tsx` lee `fn_vitrina_modelos` →
  `VitrinaPantalla.tsx` (la regla del precio tras «¿Qué precio ve el cliente?», cifras compactas, buscador, el botón «Filtros» con su panel flotante `components/ui/FiltrosFlotantes.tsx`,
  la lista de 40 en 40 —ropa; el empaque, en Estado ▸ Empaque— en cartas o en «Lista», que según el ancho y las tiendas dibuja una
  columna por tienda o las filas de siempre, `modoDeLista`; barra fija de los elegidos) + `VitrinaModeloHoja.tsx`
  (`vitrina_guardar_modelo`: mostrar, Lo nuevo y descripción; y, solo de lectura, «Precio en la web» por tienda con `fn_vitrina_precios_modelo` →
  `lib/vitrina-precios-reglas.ts`: la cuenta la hace `fn_tienda_precios`, la regla que lee la tienda, `20261026191000`) + `VitrinaLoteHoja.tsx` (`vitrina_mostrar`: mostrar u ocultar uno o
  varios; las dos hojas cargan bajo demanda con `next/dynamic`; la llamada vive en `lib/vitrina-escritura.ts` y el interruptor de UN modelo la usa
  sin hoja, con «Deshacer», cuando `responsable.listo`: `aplicaSinHoja`); reglas en `lib/vitrina-reglas.ts`, guía de foco en `lib/vitrina-guia.ts`. Sin precio web (Felipe, 2026-10-14): en la web
  vale el de cada tienda (`fn_precio_en_sede`). Solo ropa en la web (Felipe, 2026-10-15, `20261015122000`): la regla es
  `fn_vitrina_por_que_no` (empaque, sin precio, no se vende; `fn_vitrina_publicable` = «no hay porqué»), lo de una familia fuera de los
  motores (bolsas, cajas) no se muestra ni se guarda y la tienda no lo ve aunque haya quedado publicado; la fila dice «Solo en la caja»
  con el interruptor apagado (`razonNoSeMuestra`, `interruptorEncendido`). «Sin precio» es que ninguna tienda que se ve en la web lo
  ofrece, con la regla del precio de la tienda (`fn_tienda_precio_talla` con «Todas»; Felipe 2026-10-15: la ropa en S/ 0 en su ficha con
  precio propio en una tienda de la web SÍ se muestra): la fila dice «Sin precio» y la hoja, que se le pone en su ficha.
  La cifra «Esperan una talla» (ADR-0408 act. 12) la lee el mismo `page.tsx` con `fn_vitrina_esperan` y lleva a
  `/tienda-web/vitrina/esperan` (Vitrina ▸ Esperan una talla, mismo módulo, sin menú propio) → `page.tsx` lee `fn_vitrina_esperan` →
  `components/vitrina/EsperanPantalla.tsx` (cifras que filtran, buscador, píldoras de tienda, la lista por prenda y tienda); reglas en
  `lib/vitrina-esperan-reglas.ts`. Solo lee y sin datos personales: lo que los clientes pidieron con «Avísame» (`esperas_web`); «ya
  llegó» y «dónde hay» con la regla de «hay» de la ficha de la tienda (`fn_tienda_disponible` en las tiendas de la web). Una espera
  anotada en una tienda que después se escondió de la web cuenta como «cualquier tienda» (`fn_tienda_sede_elegida`, la regla con que se
  anota).
- `/tienda-web/vitrina/looks` (Vitrina ▸ Looks, el mismo módulo `vitrina_web`, ADR-0408 act. 11; las vistas van en
  `components/vitrina/VitrinaPestanas.tsx`) → `page.tsx` lee `fn_vitrina_looks` (los looks con sus prendas, si se ven y por qué no, el
  total con «Todas» —cada prenda, lo que vale en SU color: `fn_tienda_precios` por color, el mismo total de «Arma tu look»—, y los
  modelos que se ven en la web) → `LooksPantalla.tsx` (cifras, la lista en su orden con su interruptor) +
  `fn_vitrina_looks_por_tienda` (en qué tiendas sale cada look y qué prenda le falta a cada una: chips en la tarjeta y el contador «Salen en alguna tienda»; ADR-0539, misma regla que la tienda online) +
  `LookHoja.tsx` (`vitrina_guardar_look`: nombre, frase, 2 a 4 prendas con su color, si se ve y su lugar; al armarlo, `fn_vitrina_prendas_por_tienda` filtra la grilla por tienda y avisa en qué tiendas saldría, vía `lib/useQueHayPorTienda.ts`; las prendas se eligen en `ElegirPrendasLook.tsx`, una grilla de fotos por categoría, y el nombre y la frase traen ideas de `lib/vitrina-looks-ideas.ts`) + `LookMostrarHoja.tsx`
  (`vitrina_mostrar_look`); reglas en `lib/vitrina-looks-reglas.ts`, guía de foco en `lib/vitrina-looks-guia.ts`. Qué se ve en la web
  lo decide `tienda_catalogo(null)` (la misma regla del cliente). Prueba en la base: `pnpm pruebas:vitrina-looks`.
- `/tienda-web/campanas` (Tienda web ▸ Campañas, módulo `campanas_web`, nace solo para el líder, ADR-0471) → `page.tsx` lee `fn_campanas_web` (las campañas vigentes, por empezar o terminadas hace menos de 120 días, con su estado, modelos que toca y el resumen de su diseño) → `CampanasPantalla.tsx` (cifras, filtros, lista y los próximos 3 meses; reglas en `lib/campanas-web-reglas.ts`).
  `/tienda-web/campanas/[id]` (Diseñar la campaña, el mismo módulo) → `page.tsx` lee `fn_campana_diseno` → `EditorCampana.tsx` (los dos modos —ambiente del catálogo o imagen propia—, colores con el candado de lectura de `packages/shared`, movimiento, textos, dónde se ve y la vista previa viva `PreviewCampana.tsx`) con `guardar_campana_diseno` (parche con versión), `programar_campana_diseno` / `desprogramar_campana_diseno` y la hoja `VistaPreviaCampana.tsx` (`crear_campana_vista_previa`); lógica pura en `lib/campanas-web-editor.ts`, guía en `lib/campanas-web-guia.ts`, ejemplos en `lib/sugerencias-campanas-web.ts`, imagen en `lib/imagen-de-campana*.ts` (bucket `retail-campanas`). En la tienda: `lib/diseno-campana.ts` (lee `tienda_diseno_campana()`, solo el diseño PROGRAMADO y que se lea) viste la franja, `HeroeDelInicio`, la banda del catálogo, el sello y la bolsa; `app/vista-previa/[llave]` muestra el diseño con la llave de `tienda_diseno_campana_previa`. Migraciones `20261021161000`, `20261021181000`, `20261021194000`, `20261021195000` (en producción desde el 2026-10-21). Prueba: `pnpm pruebas:campanas-web`.
- `/tienda-web/vitrina/probador` (Vitrina ▸ Probador, el mismo módulo `vitrina_web`, ADR-0434 act. 1 y 3: lo que necesita «Arma el
  tuyo», el probador de looks de la tienda online) → `page.tsx` lee `fn_vitrina_probador` (la lista viva: cada prenda publicada, de lo que
  más vendió en 90 días a lo que menos, con su largo propio y el típico, sus colores con o sin foto propia y cuánto hay, y cómo van sus
  recortes; y los largos típicos) y `fn_vitrina_recortes` (cada foto con su original y su recorte) → `ProbadorPantalla.tsx` (cifras, la
  lista de prendas y la hoja de contactos de recortes) + `ProbadorPrendaHoja.tsx` (`vitrina_guardar_largo`; reglas en
  `lib/vitrina-probador-reglas.ts`, ejemplo del largo en `lib/sugerencias-largo-probador.ts`) + `LargosTipicosHoja.tsx`
  (`vitrina_guardar_largos_tipicos`; `vitrina_productos.largo_cm` y `retail.vitrina_largos_tipicos`, `20261017015000`) + `PrepararRecortesHoja.tsx` (saca EN EL NAVEGADOR el recorte de la propia foto, `lib/recorte-probador.ts`:
  el color y la transparencia del PNG sin fondo que entrega la IA, limpiados con `limpiarAlfa` (ADR-0442; antes MODNet); una foto sin transparencia queda sin recorte; sube `recortes/<id>-<sello>.png`
  con `subirRecorteDeFoto` y anota con `registrar_recorte`) + `RevisarRecorteHoja.tsx` (`revisar_recorte`: usar o descartar; el «Deshacer»
  de un descarte es `deshacer_descarte_recorte`, solo si sigue descartado, `20261017183000`). Ninguna
  foto se modifica. Reglas puras en `lib/recorte-probador-reglas.ts`, guía de foco en `lib/vitrina-probador-guia.ts`; tabla
  `retail.foto_recortes` (`20261017003000`). Desde la actividad 2, cada foto que sube `subirFotoProducto` (`lib/producto-fotos.ts`: Editar
  producto, Nuevo producto y la cola sin conexión) pide por detrás su recorte (`recortarAlSubir`, carga perezosa de `lib/recorte-probador.ts`),
  sin el combo «Responsable» (`recorte_foto` en `acciones_sin_responsable`, `20261017013000`, Felipe 2026-10-16). Prueba en la base:
  `pnpm pruebas:vitrina-probador`. Desde `/formidable` (2026-10-17): la página deja solo lo que el probador usa (`soloLoQueEntra`, con
  `zonaDelProbador` de `packages/shared/src/categorias-de-la-tienda.ts`, la misma tabla de grupos de la tienda), la pantalla dibuja su
  cabecera con el paso que toca (`siguientePaso`) y cada fila dice «Lista» o lo primero que le falta (`veredictoDelProbador`).
- `/productos/marcas` (Catálogo ▸ Marcas, módulo `atributos`) → `page.tsx` lee `marcas`, `proveedores` (con rubros: «¿Quién la trae?» no
  ofrece a los solo de gastos, salvo a quien ya trae una marca; los nombres de lo ya vinculado salen de todos),
  `marca_proveedores` y `productos` (cuenta por pareja los activos y el TOTAL, también descontinuados) →
  `MarcasLista.tsx` (ADR-0373, 2026-10-10: cabecera de Productos con «!», resumen colapsado `components/marcas/ResumenMarcas.tsx` +
  píldoras `FiltrosMarcas.tsx`, tarjeta `TarjetaMarca.tsx` con el estado en el monograma y lo peligroso en `MenuAcciones`, 24 por
  página con `IndiceLetras.tsx` y `PaginacionLocal grande`, buscador con predicción: `<Buscador sombra>` + `lib/marcas.ts:ordenarPorPrediccion`
  y `prediccionDe`; estado y conteos `estadoDeMarca`/`resumenDeMarcas`; CSS `app/estilos/marcas.css`) + `EditarMarcaModal.tsx`
  (RPC `editar_marca`, `20260926150000`: nombre + sumar/quitar proveedores + registrar uno nuevo, todo o nada;
  reglas puras `problemaEdicionMarca`/`borradorCambia`). Crear: `NuevaMarcaForm` → `crear_marca`. Desactivar: UPDATE
  directo a `marcas` (policy + trigger `fn_marcas_desactivar_candado`). Eliminar: RPC `eliminar_marca`
  (`20260926213000`, ADR-0217; solo si ningún producto, de cualquier estado, la tiene; regla pura
  `sePuedeEliminarMarca` decide si `MarcasLista.tsx` ofrece el botón).

- `/productos/revisar-precios` → `RevisarPreciosLista.tsx` + `AplicarPrecioHoja.tsx` (ADR-0641, 2026-11-10; migración en producción desde ese día). Las prendas
  cuyo precio conviene mirar, con una cuenta fija (`fn_precios_a_revisar`, `lib/revisar-precios-datos.ts` + `lib/revisar-precios-reglas.ts`); «Proponer» llama a
  `POST /api/precio/proponer` (Claude Opus 5.5, `lib/precio-propuesto-ia.ts` + `lib/precio-propuesto-reglas.ts`) y «Cambiar a S/ …» a `aplicar_precio_propuesto`
  con el responsable. La misma ruta sirve a «Proponer precio» de Nuevo producto (`components/alta-producto/PropuestaDePrecio.tsx`). Pide editar el catálogo y ver
  el dinero de Compras. **ADR-0700 (2026-11-24, en producción):** la ruta recibe `rasgos` (o en una revisión los lee con `fn_rasgos_de_producto`) y lee
  `fn_reglas_de_precio`; el piso de la propuesta es el margen objetivo de la prenda (`revisarPrecioDeLaIA(propuesto, costo, objetivo)`), ya no el ×2.27.
- `/productos/por-revisar` → `PorRevisarLista.tsx` + `RevisarProductoHoja.tsx` (ADR-0371, 2026-10-10; **la base ya está en producción**). La cola de las
  prendas `estado_alta = 'pendiente'` (alta al vuelo del conteo y «Modelo nuevo» del Taller): quién, desde qué sede (`producto_origen`), variantes, precio, stock
  y órdenes en proceso. Lee con `fn_productos_por_revisar` (`lib/revisar-productos-datos.ts`; solo quien edita el catálogo) y guarda con
  `revisar_producto_censo` firmada con el combo «Responsable». Rechazar se niega en la base con una orden `en_proceso` o con stock (`con_ordenes_abiertas`,
  `con_stock`); la web lo adelanta con `bloqueoDeRechazo` (`lib/revisar-productos-reglas.ts`, con una prueba que lee la migración). Aprobar se niega con
  una variante activa en S/ 0 fuera de Empaque (`sin_precio`, ADR-0384): `bloqueoDeAprobacion`, con las familias apagadas que lee
  `getProductosPorRevisar`, y la hoja lleva a la ficha («Ponerle precio»). Se entra por el aviso
  «N prendas por revisar» de `/productos` y la insignia «Pendiente de revisión» de `/productos/[id]/editar`; no es un módulo (ADR-0306).

- `/productos/nuevo` → `NuevoProductoForm.tsx` en 5 pasos (reglas puras en `lib/alta-producto.ts`, contexto en
  `lib/alta-producto-datos.ts`; la tienda del stock sale de la sede activa y `lib/sububicaciones.ts`). Guarda con UNA
  RPC, `crear_producto_con_stock_inicial` (ADR-0212, `20260926130000`), que llama a `crear_producto_con_variantes` sin
  copiar su cuerpo y, si el paso 5 trae cantidades, a `fn_cargar_stock_inicial` (entradas `carga_inicial` al almacén) y
  a `bajar_al_piso` («colgadas en el piso»). El paso 5 es `components/alta-producto/MatrizCantidades.tsx`.
  **Con la carga inicial de la sede cerrada (ADR-0328 act. 2026-10-28)** la tabla pasa a «Cuántas llegaron» y, si hay unidades, el alta va por
  `crear_producto_con_llegada` (`20261028221000`): el alta de siempre sin cantidades + `recibir_lote` del proveedor elegido, en una transacción
  (reglas `faltaProveedorLlegada` / `textoFaltaStock` en `lib/alta-producto.ts`).
  **Estándar de nombres (ADR-0556, 2026-10-28):** el paso 2 va marca → «¿Ya existe?» (`components/alta-producto/YaExiste.tsx`, las prendas de la
  categoría que trae `useParecidasAlta().existentes`; cada una abre la hoja «Ver y comparar») → tejido → patrón → detalle → nombre. El nombre es
  «<Tipo> <Nombre propio>» (`components/alta-producto/NombreDePrenda.tsx`, reglas puras en `lib/nombre-de-prenda.ts`): el tipo sale de la categoría,
  se sugiere primero el nombre del proveedor si sirve y luego las flores libres (`contexto.nombresPorCategoria`). «Cómo lo llama el proveedor» se
  guarda aparte, después de crear, con `fijar_nombre_proveedor` (`20261028184000`); en `/productos/[id]/editar` es la fila
  `components/ficha-producto/NombreDelProveedor.tsx`, que guarda sola con la misma función.
  Con `?desde=produccion&tipo=…` (ADR-0361) la persona viene de una orden: la flecha de vuelta lleva a `/produccion/ordenes` y la pantalla de éxito
  (`ProductoCreado.tsx`) ofrece «Abrir la orden» → `/produccion/ordenes?nueva=<producto>&tipo=…`. Los enlaces de ida y vuelta son puros: `lib/modelo-nuevo-orden-reglas.ts`.
  Es el camino de la **alta completa** (con fotos, tejido y patrón); el modelo que el Taller necesita de inmediato se crea dentro de «Nueva orden ▸ Modelo nuevo»
  (`abrir_produccion_con_modelo_nuevo`, ADR-0361 segunda parte) y nace `pendiente` si quien lo crea no edita el catálogo.
  **«Nueva orden» abre con el modelo (ADR-0396, A1, 2026-10-13):** `components/orden-produccion/ElegirModelo.tsx` (buscador con `Buscador`, la prenda de cada modelo, «Se están acabando»
  para el líder y «Crear un modelo nuevo» fija al pie) y su tarjeta; las reglas puras —lista, tipo deducido, «se acaba en N días» con la MISMA regla del Resumen
  (`filasPorModelo`) y órdenes abiertas/recientes— viven en `lib/orden-modelo-reglas.ts`. `OrdenesLista` le pasa a la hoja las órdenes abiertas y recientes; `getModelosProducibles`
  trae ahora el prefijo y la familia de la categoría para la prenda sin foto (ADR-0333).
  **Quién firma (ADR-0285):** un solo combo «Responsable», el recuadro `QuienRegistra` arriba de los pasos
  (`components/alta-producto/IdentidadAlta.tsx`); esa identidad firma la prenda y los guardados de mitad de formulario (marca,
  talla, tejido, color, etiqueta, muestra, valor, categoría) vía `useFirmaDeMitad` (reglas puras en `lib/identidad-alta-reglas.ts`).
  Se acaba al salir de la pantalla; «Crear otro parecido» la conserva.
  **Prendas parecidas (ADR-0294, 2026-09-30; Fase 1, solo web y sin migración):** antes de crear, el resumen de la derecha avisa qué ya existe de la
  marca elegida (sin marca, de la categoría) y una hoja «Ver y comparar» deja mirar foto, colores, tallas, cantidades por sede y cuándo y dónde se cargó.
  En el paso 2 «Marca y proveedor» va ARRIBA del Nombre (sigue opcional y la guía no la señala: `camposDelAlta` en `lib/alta-producto-guia.ts`).
  Ruta ↔ lib ↔ base, de la base hacia la pantalla:
  (1) el candado que frena «Crear» sigue saliendo de la RPC `buscar_productos_parecidos(p_referencia, p_excluir_id)` ← `lib/use-parecidos.ts`
  (`useParecidos`; Editar producto, `ProductoForm.tsx`, lo sigue usando con `AvisoParecidos`);
  (2) la lectura de lo que ya existe: `lib/useCandidatasAlta.ts` → `lib/candidatas-alta-lector.ts` (`crearLectorDeLaBase` y el control de carrera, plazo
  y memoria) lee `fn_productos` (por marca o, sin marca, por categoría), la tabla `productos`, `fn_existencias_productos` (sin sede: cantidades de todas
  las tiendas), `fn_producto_origen` (ADR-0292), `fn_temporadas`, `ubicaciones` y, si hace falta, `variantes` y `producto_fotos`;
  `lib/candidatas-alta-datos.ts` (`construirCandidatas`) las junta en `CandidataAlta[]` (`lib/parecidas-alta-tipos.ts`) **sin precio ni costo**;
  (3) `lib/parecidas-alta-reglas.ts` (+ `lib/parecidas-lexico.ts`) las ordena y da el nivel (idéntico, una letra, parecida, contexto);
  (4) `lib/parecidas-alta-vista.ts` arma lo que se dibuja (`armarAlerta`, `armarTarjeta`, `armarHoja`, todos los textos en `TEXTO` y `FRASE`);
  (5) `lib/parecidas-alta-estado.ts` (`armarParecidasDelAlta`: qué frena, revisadas, respaldo) y `lib/useParecidasAlta.ts` (el hook que conecta; pausa de 0,6 s
  para la alerta) sustituyen a `useParecidos` dentro de `NuevoProductoForm.tsx` y devuelven sus mismos nombres más lo nuevo;
  (6) pantalla: `FichaPrevia.tsx` (prop opcional `parecidas`: `AlertaParecidas` entre la ficha y «Avance», `TiraParecidas` como primer hijo de la barra
  `data-barra-ficha` en celular y tablet, y `HojaParecidas` como portal) y `components/alta-producto/ParecidasDelAlta.tsx` en el paso 2 (avisos bajo
  Nombre —rojo para el idéntico o el nombre reservado «Prenda sin Registrar», ámbar para «casi igual»—, «Revisa: N parecidas · Ver» y, solo de respaldo, la casilla de siempre); estilos en `app/estilos/alta-parecidas.css`.
  «Es el mismo diseño» lleva a `/productos/<id>/editar` (no suma unidades; eso es una fase posterior). Solo frena el idéntico y, mientras la base lo exija,
  «una letra» hasta que se responda «No, es otro diseño» (`CASI_IGUAL_FRENA_EN_BASE`). Las lecturas son GET o RPC `fn_*` (el loader global no bloquea).
  Su pantalla de éxito (`components/alta-producto/ProductoCreado.tsx`) ofrece «Imprimir etiquetas» —en otra pestaña,
  `/etiquetas-de-precio?producto=`— solo si el producto entró con stock (`etiquetasDelAlta`, ADR-0180 act. 2026-09-29).
  Las **etiquetas** (ADR-0109, act. 2026-09-27 c) son una fila del paso 3 «Cómo se hace» (después de Colores, antes de
  Fotos — no del paso 2, que es puro texto): `components/alta-producto/ElegirEtiquetas.tsx`, con el mismo molde que
  Tejido, Patrón y Temporada (uniformidad 2026-09-29, `components/alta-producto/GrillaMuestras.tsx`): una grilla chica
  (lo marcado y lo que «ya aplica» nunca se esconden, `etiquetasALaVista`) + una tarjeta punteada «Ver todos», que abre
  una hoja con el buscador/crear y el vocabulario completo agrupado (`lib/etiqueta-grupos.ts`, `lib/etiquetas-alta-reglas.ts`).
  Cada tarjeta lleva su dibujo real (`MuestraEtiqueta`, el mismo ícono por concepto de Atributos ▸ Etiquetas) y un globo
  de ayuda (`lib/etiqueta-ayuda.ts`). **Tejido** y **Patrón**, en el mismo paso, usan la misma grilla con `MuestraTejido`/
  `MuestraPatron` (`components/alta-producto/ElegirMuestra.tsx`); **Temporada** la usa con `MuestraTemporada`
  (`components/alta-producto/ElegirTemporada.tsx`, reemplaza el `<select>` de antes) — a diferencia de las otras tres,
  es una lista plana de 9 sin «de la categoría» ni «proponer», así que su hoja no tiene buscador. Elegir etiquetas va en
  `p_etiqueta_ids` de la RPC del alta; **crear** una nueva es una escritura aparte, `POST /api/productos/etiquetas` vía
  `proponerEtiqueta` (`lib/alta-producto-ejes.ts`), con su combo «Responsable»: un líder (o un rol con el módulo
  Etiquetas) la deja aprobada, otro rol la deja pendiente. La página pasa `esLider` (qué etiquetas con descuento se
  ofrecen) y `puedeAprobarEtiquetas` (qué dice el panel de crear).

**Producción (módulo propio, ADR-0133 — F1 aplicada 2026-09-19)**
- Producción y Compras son **dos módulos distintos** con su propio grupo en el lateral (Compras: sus 4
  pantallas, sin cambios). Producción arranca con `/produccion/ordenes` y suma pantallas con sus fases.
  Qué ve cada perfil: el menú es un ÁRBOL DE DATOS en `lib/menu.ts` (`menuPara`, puro, con la fotografía `menu-hoy.golden.json`; ADR-0144); `lib/produccion-menu.ts` (`hijosMenuProduccion` / `hijosMenuCompras`) es ahora una vista fina sobre él. Para agregar una fila se edita `menu.ts`, no `AppShell.tsx`. `/produccion` redirige a `/produccion/ordenes`
  hasta que exista el Resumen (F6). Plan por fases: `docs/PLAN-PRODUCCION.md`.

**Producción (Taller)**
- `/produccion/ordenes/[numero]` (ADR-0400, 2026-10-14; `OP-000012` en pantalla) → `lib/orden-pagina.ts:getOrdenProduccionPagina` (resuelve `producciones.numero`, que lleva su
  `grant select (numero)` por el candado de columnas del dinero; lee la RPC `fn_orden_produccion`: orden, líneas, fases con su estado derivado y `por_variante`, tela, costos,
  línea de tiempo y permisos, todo en una lectura) + `lib/orden-pagina-reglas.ts` y `lib/orden-pagina-guia.ts` (puros) → `components/orden-pagina/` (`FichaDeLaOrden`,
  `RutaViva` (la ruta con un color por paso, el paso que toca abierto y las dos columnas; ADR-0570), `TelaDeLaOrdenVista`, `CostoDeLaOrden`, `LineaDeTiempo`, `AccionesDeLaOrden`; hojas `AnotarAvanceModal` → RPC `registrar_avance`, `CambiarQuienModal` →
  `cambiar_quien_fase`, `QuitarPasoModal` → `quitar_paso_orden` (saca de una orden abierta un paso opcional que no tiene nada anotado; ADR-0551 act. 1b), `DeshacerAvanceModal` → `deshacer_avance`). **Desde R1 (ADR-0400 act. k y l, 2026-10-19) la ruta de fases es Ploteo · Corte · Habilitado · Costura · Ojales y botones (opcional) · Limpiar hilos y revisar · Planchado · Etiquetar y embolsar** (la base acepta también la ruta anterior, Corte · Costura · Acabado, `fn_produccion_fases_normalizar`); **Ploteo es una fase que se marca en vez de contarse** (`MarcarFaseModal` → `marcar_fase_hecha`, tabla `produccion_fase_marcas`, solo se agrega; quitar la marca es solo de un líder y con motivo: «Quitar la marca» del paso o el lápiz de la historia → `CambioConMotivoModal` → `eliminar_anotacion_orden`, y «Restaurar» → `restaurar_anotacion_orden`, las dos con `marca_solo_lider`; `deshacer_marca_fase` se borró en `20261031160000`, ADR-0586 act. 2; `fn_fase_es_hito` y `lib/orden-fases-reglas.ts:FASES`), no entra a la cadena de cantidades (`fn_produccion_fase_anterior` la salta, así que Corte sigue siendo la primera que cuenta) y su servicio cobra por orden (el fijo). Las fases (`produccion_fases`) y lo anotado (`produccion_avances`, `produccion_salidas`,
  `produccion_vueltas`; solo se agrega, nunca se edita ni se borra: lo corregido es una fila contraria) las escriben solo funciones `security definer` (RLS sin políticas); `registrar_salida` y `registrar_vuelta` (hojas `AnotarSalidaModal` y
  `AnotarVueltaModal`: una sola tabla talla × color; la Vuelta elige con un segmento «Volvieron buenas · Segundas · Faltaron» y pide «qué pasó» si hay segundas o faltantes;
  reglas puras en `lib/orden-pagina-reglas.ts`, guía de foco en `lib/orden-pagina-guia.ts`). Una Salida o una Vuelta mal anotada se **anula** con su motivo desde la línea de tiempo (`AnularSalidaOVueltaModal` → `anular_salida` / `anular_vuelta`, ADR-0400 actividad 4b): la base escribe una fila contraria (`anula_id`, cantidades en negativo; nada se borra) y la lectura marca cada salida y vuelta con `anulada` y `anulable`. **La tela usada (ADR-0400, actividad 7):** `TelaDeLaOrdenVista` ofrece «Anotar lo que usaste» y «Devolver lo que sobró» (`TelaUsadaModal` → `registrar_consumo_insumo` / `devolver_insumo_de_produccion`, reglas puras en `lib/orden-tela-usada-reglas.ts`), «Terminé» del corte pregunta la tela, y «¿alcanza?» cuenta lo que otras órdenes reservan y muestra lo pedido (`fn_tela_pendiente_de_la_orden`, también dentro de `fn_ordenes_produccion_lista`; sin «Pedir» desde ADR-0702). **«Terminé» con falla y con fecha (ADR-0570, actividad 2):** `AnotarAvanceModal` → `anotar_termine` (buenas, fallas en `produccion_fallas` —segunda y perdida cierran la fase sin pasar a la siguiente, arreglo solo se cuenta— y el día real en `produccion_avances.hecho_en`; `registrar_avance` la llama con su misma firma); el «Deshacer» del aviso → `deshacer_avance` / `deshacer_falla`; reglas puras en `lib/orden-pagina-reglas.ts` (`buenasConFallas`, `problemasDeFallas`, `lineasDeFallas`, `problemaDeDia`); las filas de falla son una pieza (`FilasDeFalla`). **Corregir, eliminar y restaurar con historia (ADR-0570, actividad 3):** cada anotación viva de `LineaDeTiempo` lleva su lápiz: un «Terminé» abre `CorregirAnotacionModal` → `corregir_anotacion_orden` / `eliminar_anotacion_orden`; la marca de Ploteo y «Restaurar» abren `CambioConMotivoModal` → `eliminar_anotacion_orden` / `restaurar_anotacion_orden`; una salida o vuelta, `AnularSalidaOVueltaModal`; «Escribir una nota» → `NotaDeLaOrdenModal` → `comentar_orden`. Las mismas hojas se abren desde el paso abierto de `RutaViva`, en «Lo anotado aquí» (ADR-0586 act. 3: `anotadoDelPaso` y `filaDelPaso` en `lib/orden-pagina-reglas.ts` filtran las entradas de la historia por `faseClave`; solo pantalla). Todo queda en `produccion_cambios` (de solo agregar), y `fn_orden_produccion` lo devuelve en `cambios` y `deshechos`; la regla de «Terminé» vive en `fn_produccion_escribir_termine`, que comparten `anotar_termine`, corregir y restaurar. **La tela al cortar (ADR-0570, actividad 4):** «¿Cuánto quedó en el estante?» (`AnotarLoUsadoModal`, todos los colores en una hoja; también desde «Terminé» del corte) y la tela que sale con un corte de afuera (`AnotarSalidaModal`) → `anotar_insumos_de_la_orden` (quedó o usado por línea, PEPS en la base con `fn_insumo_consumir_peps`, todo o nada); «Encontré tela» (`EncontreTelaModal`) → `encontre_tela` (lote con origen `encontrada`, al último precio); `PasarAlStockModal` muestra el candado y, a un líder, «¿La dejas pasar sin tela?» con su porqué → `permitir_pasar_sin_tela` (fila `sin_tela` en `produccion_cambios`); `cerrar_produccion` lo exige con `fn_produccion_exigir_tela` (solo si la orden declaró tela; una muestra no). **Desde ADR-0734 (5a), si el Taller ya cerró órdenes con su costo completo, la hoja pide el estimado** (`fn_costo_estimado_de_la_orden`: del modelo, la categoría o el Taller; reglas puras en `lib/orden-costo-estimado-reglas.ts`) y en lugar del freno ofrece «Guardar con costo estimado» → `cerrar_produccion_con_costo_estimado`, que lo recalcula, frena si cambió desde que se mostró (`costo_estimado_cambio`), deja su fila en `produccion_costo_estimado` (la orden queda «costo por completar») y cierra por `cerrar_produccion_con_motivo` a esa cifra. **Completar el costo (5a-2):** la página lee `fn_costo_por_completar_de_la_orden` (`lib/orden-costo-por-completar.ts`) y muestra `CostoPorCompletar`; su hoja `CompletarCostoModal` valora la tela con `fn_completar_costo_vista_previa` y la anota con `completar_costo_de_la_orden` (declara, descuenta con `fn_produccion_anotar_tela`, cierra el estimado); la diferencia va al diario con `fn_asientos_costo_estimado` (6919 contra 231) y Estados financieros la separa dentro de «Mercadería» con `fn_ajuste_costo_estimado_por_sede` (`lib/resultados.ts`, `conAjusteCostoEstimado`). **El corte con su tela, todo o nada (ADR-0587):** «Terminé» y su tela (`AnotarAvanceModal` → `anotar_termine_con_tela`) y la Salida con la tela que sale (`AnotarSalidaModal` → `registrar_salida_con_tela`) van en una transacción con token (un reintento responde `repetido`); `anotar_termine` es su puerta sin tela; el «Deshacer» del aviso → `deshacer_termine` (prendas, fallas y la tela de vuelta a su lote, con `movimientos_insumo.deshace_id`); las tres puertas de la tela usan `fn_produccion_anotar_tela`, con el candado del estante (tela, sede) antes de leer cuánto había (reglas en `lib/orden-pagina-reglas.ts`: `leerEnvioConTela`, `argsDeshacerTermine`, `fraseDelEnvioConToken`). **«Terminé» de un toque (ADR-0734, 5b):** el botón del paso abierto es `TermineDeUnToque` (`components/orden-pagina/`): anota lo que falta con la misma `anotar_termine_con_tela` (regla pura `termineDeUnToque` en `lib/termine-de-un-toque-reglas.ts`; si el corte pregunta la tela, o el responsable no vino puesto, abre la hoja) y «Por talla» abre `AnotarAvanceModal`; las dos avisan con `avisarElTermine` (`avisoDelTermine.ts`), dueño del «Deshacer» → `deshacer_termine`. En el teléfono, la tabla de tallas de las hojas de la orden pierde «Total» y, con 4 tallas o más, pasa a una tarjeta por color (`matriz-por-color`), y `AccionesDeLaOrden` junta sus cuatro acciones en «Más». **El catálogo de procesos (ADR-0570, actividad 5):** los pasos salen de `procesos_produccion` (`fn_procesos_produccion` → `leerProcesos` en `lib/orden-fases-reglas.ts`, con `FASES` como respaldo; lo cargan `lib/produccion.ts`, `lib/orden-pagina.ts` y `lib/tarifas-servicios.ts`); el líder los administra en Proveedores ▸ Servicios y tarifas (`ProcesosDelTaller` → `ProcesoModal` → `guardar_proceso_produccion`; reglas en `lib/procesos-reglas.ts`) o con «Otro proceso…» en `AgregarPasoModal`, las dos con «Existe también» (`existentesParecidos`, vocablo `proceso`; ADR-0730 decisión 3); lo que lleva cada modelo vive en `producto_procesos` (`fn_procesos_de_modelos`, `guardar_proceso_modelo`; «Recordar en la ficha» en Nueva orden y en Agregar un paso). **Agregar un paso a una orden abierta (ADR-0566):** «+ Agregar un paso» en la cabecera de «Ruta de la orden» (`RutaViva`, regla `pasosAgregables` en `lib/orden-pagina-reglas.ts`; un Ploteo sin marcar con un paso posterior empezado dice «Sin marcar» y no se abre solo: `hitoQuedoAtras`, `faseAbiertaDeLaRuta`, ADR-0730 decisión 4) abre `AgregarPasoModal` (la fila `FilaFase` de «Cambiar quién») → `agregar_paso_orden` (hermana de `quitar_paso_orden`: valida la ruta con `fn_produccion_fases_normalizar`, rechaza si un paso posterior ya empezó, toma el candado por orden; no mueve dinero); si el modelo no tenía respuesta, la web llama además a `guardar_ojales_botones_modelo`. Si un paso posterior ya avanzó, **solo el líder** lo agrega ya hecho con `agregar_paso_tarde` (ADR-0586: motivo y día obligatorios; en la misma transacción anota las prendas que el paso siguiente ya usó —«Terminé» en el Taller, salida y vuelta afuera, que devengan su costo— y deja `produccion_cambios.accion = 'paso_tarde'`, que la web lee para el chip «Agregado tarde» y la historia). **Forro y otros materiales (ADR-0563):** el bloque `TelaDeLaOrden` ofrece «+ Agregar material» (cualquier tela o avío); una tela agregada ahí es un complemento (`TelaBorrador.complemento` → `p_insumos[].complemento` → `produccion_insumos.es_complemento`, leído por `fn_produccion_insumos_marcar_complementos` desde `abrir_orden_produccion` y `guardar_insumos_orden`): no declara el consumo del modelo ni suma a lo medido de `cerrar_produccion`, y `fn_orden_produccion` lo devuelve en `insumos[].es_complemento` (`esComplemento` en `lib/orden-pagina-reglas.ts`). **Editar la tela y los avíos de una orden abierta (ADR-0510):** «Editar» / «Declarar tela y avíos» en `TelaDeLaOrdenVista` abre `EditarTelaModal` (el bloque `TelaDeLaOrden` de Nueva orden sobre lo declarado; datos de `getEdicionDeTela` en `lib/orden-pagina.ts`, reglas puras en `lib/orden-tela-editar-reglas.ts`) → `guardar_insumos_orden` (reemplaza la lista con la validación de abrir; no quita lo que ya tiene consumo; avíos por color con «Para»); los avisos «no declaró qué tela lleva» de «Terminé» en Corte y de «Guardar en el almacén del Taller» (`lib/orden-tela-sin-anotar-reglas.ts`) ofrecen declararla. **La ficha de consumo del modelo (ADR-0513):** `components/orden-produccion/FichaDeConsumoHoja.tsx` es la única hoja que escribe cuánta tela lleva cada talla de un MODELO y qué avíos lleva, con tres puertas: Nueva orden (`NuevaOrdenProduccionForm`, propone tela por talla y avíos solos), la página de la orden abierta («Ficha del modelo» en `TelaDeLaOrdenVista`) y Editar producto (tarjeta en `ficha-producto/PanelDelTaller.tsx`, datos de `lib/ficha-consumo-datos.ts`). Lee con `fn_ficha_consumo`, guarda con `guardar_ficha_consumo` (todo o nada, candado por modelo; reglas puras en `lib/ficha-consumo-reglas.ts`) y «Volver a Audaces» llama a `reiniciar_consumo_medido`. Lo medido vive aparte (`producto_consumo_medido`, una fila por orden cerrada; `fn_consumo_efectivo` dice qué manda: lo medido solo con 3 órdenes cerradas después de la última declaración) y `cerrar_produccion` ya no toca `producto_consumos`. Los avíos del modelo viven en `producto_avios`; `fn_nueva_orden_opciones` los entrega como `avios_modelo`. **El Resumen (`/produccion`, ADR-0400 actividad 8d)** cuenta lo que piden las órdenes con UNA cuenta (`demandaDelTaller` sobre `fn_tela_del_taller`: la tela declarada de cada orden y, donde no hay, el rendimiento medido), nombra los pedidos de cada tela (se muestran, no se suman), dice dónde está cada orden («Hoy en el Taller», la lectura de la lista) y, cuando falta, manda a Insumos (sin «Pedir» desde ADR-0702); quien no es líder ve `ProduccionSoloLider` en las cinco pantallas de dinero. **Guardar en el almacén del Taller (antes «Pasar al stock»; ADR-0400, actividad 6, renombrado por ADR-0730), anular y revertir** se hacen en la página de la orden (`AccionesDeLaOrden` y, al terminar el último paso, el paso abierto de `RutaViva` —`ofreceGuardarEnElPaso`—, los dos con `GuardarEnElAlmacen` → `PasarAlStockModal`; `AnularLaOrdenModal` / `RevertirLaOrdenModal` → `cerrar_produccion`, `anular_produccion`, `revertir_produccion`; reglas puras en `lib/orden-pagina-reglas.ts`): `cerrar_produccion` no deja entrar más buenas que las terminadas en la última fase ni cierra con prendas afuera, toma el costo de servicios de lo devengado (`fn_costo_servicios_orden`) y escribe lo medido en `producto_consumos`; solo las buenas entran al stock; los costos del Taller (`fn_costos_producciones`, `fn_costos_insumos_taller`) los ve el líder o quien ve Producción en ese Taller (`fn_ve_costos_del_taller`). **El precio del Taller (ADR-0733, actividad 1):** en una orden de lote terminada, quien ve los costos del Taller ve la tarjeta `PrecioDelTaller` bajo «Costo» (datos de `lib/precio-taller.ts:getPrecioDelTaller` → `fn_precio_taller_contexto`). La hoja `PrecioDelTallerModal` se abre desde ahí o sola al guardar un lote en el almacén (`GuardarEnElAlmacen` le pasa `alGuardarLote` a `PasarAlStockModal`, y la página se refresca al cerrar la hoja); lee el mismo contexto, calcula el sugerido con `lib/precio-taller-reglas.ts:calcularSugerido` y guarda con `fijar_precio_taller` en `precios_taller` (de solo agregar: el vigente es la última fila del modelo; un cambio lleva motivo). `taller_parametros` guarda el mes normal, el margen y el alias del Taller en Recibir. **Cambiar el tipo de una orden abierta (ADR-0581):** mientras está en proceso, `AccionesDeLaOrden` ofrece «Pasar a lote de producción» o «Pasar a muestra» (`CambiarTipoModal` → `cambiar_tipo_orden_produccion`, reglas puras en `lib/orden-tipo-reglas.ts`): quien opera la orden lo hace (no solo el líder); de muestra a lote exige precio a tienda en cada talla y color (salvo empaque); queda en `produccion_cambios` (acción `tipo`, con `antes`/`despues`) y en la Actividad, y pedir el tipo que ya tiene no hace nada. Una muestra, al cerrarse, no entra al stock ni toca el costo, y Análisis no cuenta sus prendas «en camino»: por eso el tipo importa. La hoja «Nueva orden» abre por `abrir_orden_produccion` (envuelve a `abrir_produccion` y `abrir_produccion_con_modelo_nuevo`) y
  lee `fn_nueva_orden_opciones` (servicios con su lista de precios, consumo por modelo, tela comprometida) por `lib/produccion.ts:getOpcionesNuevaOrden`.
- `/produccion/insumos` → `lib/insumos.ts:getInsumosDelTaller` (saldo derivado del ledger `movimientos_insumo`; el costo de cada lote llega a quien ve Producción en el Taller —`veCostos`, de `fn_costos_insumos_taller`— y el capital solo al líder) +
  `lib/insumos-reglas.ts` (puro) + `lib/telas-vocabulario.ts` (tejidos y colores de la prenda) → `InsumosPanel.tsx`, `InsumoModales.tsx` (RPC `recibir_insumo`), y `insumos-taller/FichaDeLaTelaModal.tsx` (UPDATE de `tejido_id` y `color_codigo`, política `insumos_update_lider`; reglas en `lib/insumos-ficha-reglas.ts` y `lib/insumos-guia.ts`): la ficha es de donde «Nueva orden» saca su sugerencia de tela. **La tela con sus colores (ADR-0554, actividades 1 y 2):** `lib/insumos.ts` también lee `materiales` (la tela: código, tejido, compra por metro, kilo o rollo, ancho, gramaje, metros por rollo; sin la migración cae a la lista plana) y `InsumosPanel` junta los colores bajo cada tela (`agruparPorTela`); `insumos-taller/NuevaTelaModal.tsx` crea la tela con sus colores en una hoja (`crear_material`) o le suma colores (`agregar_colores_a_material`), con las reglas puras de `lib/tela-nueva-reglas.ts`; **El avío, con su clase, su medida y sus colores (ADR-0580):** `insumos-taller/NuevoAvioModal.tsx` reemplazó a `NuevoInsumoModal` (retirada) y crea el avío por las MISMAS funciones de la tela (`crear_material` / `agregar_colores_a_material`); la CLASE (`retail.avio_clases`: botón, cierre, hilo, etiqueta, elástico, pretina, otro) decide qué unidad se propone, si lleva color y qué medida se pide, y el prefijo del código (`HIL-01`); la medida vive en `materiales.medida_valor` + `medida_unidad` y el nombre que se lee lo compone la base (`fn_medida_texto` en `fn_insumos_copias_de_la_tela`: «Botón nácar 18 L · Negro»), con `lib/avio-clases-reglas.ts` diciendo lo mismo en la web; las reglas de la hoja, en `lib/avio-nuevo-reglas.ts` (puro) y sus ejemplos en `sugerirAvio`. Las clases se leen con `getClasesDeAvio` (`lib/telas-vocabulario.ts`) y se administran en **Catálogo ▸ Atributos ▸ Avíos** (`components/AvioClasesLista.tsx` → `app/api/produccion/avio-clases/route.ts`: crear con sesión, corregir solo el líder). Un avío lo crea quien opera el Taller, igual que una tela; el saldo inicial con su costo y editar la ficha siguen siendo del líder. **Actividad 3 (y la revisión del 28-oct):** `insumos-taller/EditarTelaModal.tsx` (el lápiz del encabezado de cada tela; solo el líder) llama a `editar_material` —nombre, tejido, composición, merma y cómo se compra— y los colores la siguen en la misma transacción (`materiales_propaga_a_colores`); sus reglas puras están en `lib/editar-tela-reglas.ts` y las piezas que comparte con «Nueva tela» (tejido y composición, cómo se compra con sus avisos), en `insumos-taller/PiezasDeLaTela.tsx`. `editar_material` recibe la `version` que la hoja leyó (`MaterialVista.version`, el `updated_at` de la tela como texto): si otra persona guardó antes responde PT409 y la hoja ofrece «Recargar» (`esVersionCambiada`); y `coloresConNombreDesfasado` (`lib/editar-tela-reglas.ts`) detecta los colores cuyo nombre ya no sigue al de Catálogo, con lo que el botón pasa a «Poner al día los nombres». **«Retirar color» (29-oct):** `insumos-taller/RetirarColorModal.tsx` (el botón rojo de la fila abierta de un color de tela, solo el líder; reglas puras en `lib/retirar-color-reglas.ts`) llama a `retirar_color_de_material`, que esconde el color con `archivado_at` (nada se borra) y se niega si tiene saldo, está en una orden en proceso, tiene tela por recibir o es parte de una receta (`fn_color_compromisos`); el disparador `insumo_lotes_color_activo` impide ingresar tela a un color retirado. `fn_materializar_insumos_sueltos(aplicar)` convierte lo suelto sin abortar (ensaya por defecto y guarda su respaldo). El camino de vuelta, ensayado, vive en `supabase/migrations/pegar-en-produccion-deshacer-materiales-2026-10-28.sql`. Una tela solo se lleva en metros (`insumos_tela_en_metros`) y un código no se repite (`insumos_codigo_clave_unico`). Desde la orden,
  la página de la orden llama `registrar_consumo_insumo`. Devolver: RPC `devolver_insumo_de_produccion` (vuelve al último lote del que salió la orden, F3b); `anular_produccion` devuelve lo descontado; el costo de tela/avíos de la orden es neto (`fn_recalcular_costo_insumos_produccion`). Corregir o eliminar un ingreso (ADR-0570, act. 6a; solo el líder): el lápiz de cada lote abre `insumos-taller/CorregirIngresoModal.tsx` (RPC `corregir_ingreso_insumo` y `eliminar_ingreso_insumo`; reglas en `lib/ingreso-insumo-reglas.ts`) y bajo el color, «N ingresos eliminados» con `RestaurarIngresoModal.tsx` (RPC `restaurar_ingreso_insumo`; la lista sale de `fn_ingresos_eliminados`). El lote eliminado queda en cero con `insumo_lotes.anulado_at` y su historia en `insumo_lote_cambios`. **Aviso de tela cortada sin anotar (ADR-0570, act. 4, 31-oct):** `InsumosPanel` dibuja un `<Aviso>` por orden que ya cortó con una tela que hay en el estante y cuyo libro no la descontó («La OP-000003 ya cortó y no tiene su tela anotada» → enlace a la orden). Lee `fn_telas_cortadas_sin_anotar` (solo lectura, `getTelasCortadasSinAnotar` en `lib/insumos.ts`; sin la función o sin permiso de Producción devuelve `[]` y la pantalla sigue igual) y las reglas puras están en `lib/telas-cortadas-sin-anotar-reglas.ts`. No descuenta nada: anotar sigue siendo medir «cuánto quedó».
- **Cierre del Taller (ADR-0614):** `/produccion/por-pagar` → `getServiciosPorPagar` (RPC `fn_servicios_por_pagar`) + `PagarServicioModal.tsx` (RPC `pagar_servicio_de_orden`). `/produccion/insumos` → `LlegoUnaCompraModal.tsx` (RPC `registrar_compra_de_insumos`), `AjustarLoteModal.tsx` (`ajustar_lote_usado`), `ProveedorDelLoteModal.tsx` (`asignar_proveedor_a_lote`); `ReemplazarPapelModal.tsx` (`reemplazar_papel_provisional`). Página de la orden → `AnularLaOrdenModal.tsx` (`anular_orden_con_tela_cortada`), `CambiarPlanYDatosModal.tsx` (`cambiar_plan_de_orden`, `cambiar_datos_de_orden`). Vender, Apartados, Cambios y Buscar → `getCatalogoParaOfrecer` (RPC `fn_productos_aun_no_en_tienda`). Reglas que no se rompen: `docs/pantallas/taller-reglas-para-el-rediseno.md`.
- **El Taller sin huecos (ADR-0732, 2026-12-03):** «Terminé» de Habilitado (`AnotarAvanceModal` → `anotar_termine_con_tela`) saca los avíos con
  `fn_produccion_avios_meta` y `fn_produccion_avios_al_dia`; deshacer o corregir los devuelve con `fn_produccion_deshacer_avance` (`lib/avios-al-habilitar-reglas.ts`).
  La Vuelta ya no llama a `registrar_vuelta`: `AnotarVueltaModal` → `registrar_vuelta_con_cobro`, con dos decisiones (faltantes y segundas) que quedan en
  `produccion_vuelta_cobros` con el monto de `fn_valor_material_por_prenda`, y el segmento «Vuelven a arreglo» (`lib/cobro-de-faltantes-reglas.ts`). Destino de
  las segundas: `AccionesDeLaOrden` («Segundas por decidir») → `DestinoDeSegundasModal` → `anotar_destino_de_segundas` / `deshacer_destino_de_segundas` sobre
  `produccion_segundas_destinos`; lee `lib/destino-segundas.ts:getSegundasDeOrden` (RPC `fn_segundas_de_orden`, y `fn_segundas_cuenta` dentro de la base),
  reglas en `lib/destino-segundas-reglas.ts`. «Con el Taller»: `lib/costo-con-taller.ts:getTasaDelTaller` (misma carga que Eficiencia) + `lib/costo-con-taller-reglas.ts`
  → `CostoDeLaOrden` (vía `textoCosto`) y la ficha de «Nueva orden» (`OrdenesLista` → `NuevaOrdenProduccionForm` → `FichaOrden`).
- **Servicios en Finanzas (ADR-0614, act. 2026-11-06):** `/finanzas/dinero/por-pagar` → `getPorPagarConsolidado` (RPC `fn_por_pagar_consolidado`, rama `origen = 'servicio'`, solo el líder); `?pagar=<fase>` → `getServiciosPorPagar` + `PagoServicioDesdeUrl` (`PagarServicioModal.tsx`), o a la orden si falta el nombre.
- `/produccion/proveedores` (solo líder) → `lib/proveedores-produccion.ts:getProveedoresProduccion` (RPC `fn_proveedores_produccion`) + `lib/proveedores-produccion-reglas.ts` (puro) →
  `ProveedoresProduccionPanel.tsx`, `ProveedorProduccionModal.tsx` (RPC `guardar_proveedor_produccion`, `cambiar_estado_proveedor_produccion`). **Segunda pestaña «Servicios y tarifas» (ADR-0400, actividad 8c):**
  `lib/tarifas-servicios.ts:getTarifasDeServicios` (RPC `fn_tarifas_de_servicios`, solo líder) + `lib/tarifas-servicios-reglas.ts` y `lib/tarifas-servicios-guia.ts` (puros) → `proveedores-produccion/ServiciosYTarifas.tsx` y la hoja `TarifaServicioModal.tsx` (RPC `guardar_tarifa_servicio`: una renovación es una fila nueva en `proveedor_tarifas`, vigente desde hoy; «Nueva orden» y «Cambiar quién» la sugieren vía `fn_nueva_orden_opciones`); `?vista=tarifas` abre esa pestaña. Tabla `proveedores_produccion`
  (RLS solo-líder, sin grants de escritura); `insumos.proveedor_id` e `insumo_lotes.proveedor_id` apuntan a ella, no a `proveedores` de Compras.
- **Del Taller a las tiendas (F8):** la página de la orden (orden terminada) → `lib/produccion-reglas.ts:urlLlevarATiendas` → `/inventario/mover?origen=<Taller>&lineas=…` →
  (redirige a `/inventario/traslados/nuevo`, mismos parámetros) `app/(app)/inventario/traslados/nuevo/page.tsx` (`parsearLineasPrellenadas`, valida contra el stock movible) → `MoverMercaderiaFormV2.tsx` (`lineasIniciales`). El traslado sigue siendo `iniciar_traslado`, en dos fases.
- `/produccion/eficiencia` (solo líder; F7) → `app/(app)/produccion/eficiencia/page.tsx` junta órdenes cerradas (`getOrdenesProduccion`), la planilla del Taller (`lib/eficiencia.ts:getPlanillaDelTaller` → vista puente
  `retail.planilla_por_sede`, security_invoker sobre `public.v_planilla_pagada` de Dynamic: solo importes agregados, D-33) y los gastos del Taller (`gastos`, Finanzas ADR-0117) y calcula con `lib/eficiencia-reglas.ts`
  (puro: ventanas de período 29–28, costo por prenda, reparto del gasto) → `EficienciaTallerPanel.tsx`.
- `/produccion` (Resumen, solo líder; F6) → `app/(app)/produccion/page.tsx` junta órdenes, insumos, lo por recibir, comprobantes, los modelos que se pueden fabricar (`getModelosProducibles({ soloProducibles: true })`:
  `esProducible` de `lib/produccion-reglas.ts` + `categoriasFueraDeMotores` de `lib/familias-motores.ts`, ADR-0377 act. 2026-10-13), la decisión de la red (`getDecisionProduccion`) y, como dato secundario, las fotos
  (`getCatalogo()` → `lib/produccion-presentacion.ts:presentacionesDeModelos`), y calcula con `lib/produccion-decisiones.ts` (puro: `resumenDeDecisiones` = tarjetas con tope por clase y lo que no cupo, demanda de insumos
  de las órdenes abiertas, filas por modelo con su base de ventas y su detalle por talla y color —lo que falta se reparte en «trasladar» y «producir», `repartirFalta` en `lib/produccion-decision-reglas.ts`—, filas por tela,
  cifras) → `ResumenProduccionPanel.tsx` (componente de servidor: enlaces a `?orden=` de Órdenes; dibuja cada modelo con `components/ui/FotoPrenda.tsx`, ADR-0333; la tabla plegada
  «Los demás modelos», casi todo el catálogo, es la excepción desde el 2026-12-03: `components/produccion-resumen/TablaDeModelos.tsx` es de cliente, recibe filas cortas ya
  resueltas de `lib/produccion-tabla-modelos.ts:datosDeLaTabla` y se dibuja recién al abrir su recuadro, con `usePanelYaAbierto` de `LoDemasEnOrden.tsx`). Cada fila de «¿Qué producir?» es un botón
  (`components/produccion-resumen/FilaQueAbreLaHoja.tsx`) que abre la hoja «Ver el modelo» (`HojaModelo.tsx`, `<Modal variante="hoja">`): su dato lo arma la página con lo que ya leyó
  (`lib/produccion-hoja-modelo.ts:hojaDelModelo` + `lib/produccion-presentacion.ts:coloresDeModelos`) y viaja con ella; desde el 2026-10-13 la hoja es la ficha completa del modelo (ADR-0133, act. (c)): suma la ficha del catálogo (`lib/produccion-ficha-modelo.ts`: marca, proveedor, material, patrón), lo de cada tienda (`lib/produccion-por-tienda.ts`, desde `getDecisionProduccion({ conSedes })`), las órdenes abiertas y la tela del modelo, y dibuja con las piezas de la vista rápida de Catálogo (`components/produccion-resumen/`: `TiendasDelModelo`, `MatrizDelModelo`, `FichaDelModelo`, `OrdenesYTelaDelModelo`, `FichasDeColor`); la orden (`?nueva=<modelo>`, con `&sugerida=1` si hay base: `NuevaOrdenProduccionForm` llega con la matriz llena) y el traslado (`/inventario/mover`) salen de la hoja.
  El análisis y las tareas que siguen: `docs/pantallas/produccion.md`.
- **«¿Alcanza la tela?» cuenta lo que viene en camino (ADR-0400, act. (j), 2026-10-16):** una sola lectura en la base, `fn_tela_en_camino(p_ubicacion_id)` (migración `20261015165000`), da por tela y avío lo que
  FALTA RECIBIR de las órdenes de insumos generadas con destino ese Taller (`fn_orden_insumo_por_recibir_lineas`, ADR-0362, la misma que alimenta Recibir), sin los pedidos atrasados (su fecha estimada de entrega ya pasó:
  salen aparte). La usan `fn_tela_pendiente_de_la_orden` (página de la orden y lista de Órdenes: `lib/orden-pagina-reglas.ts:filasDeTela` + `lib/orden-tela-reglas.ts:veredictoTela`), `fn_tela_del_taller`
  (Resumen: `lib/tela-del-taller.ts:getTelaDelTaller` + `lib/tela-del-taller-reglas.ts`, que también lee `fn_tela_en_camino` sola para Nueva orden por `lib/produccion.ts:getOpcionesNuevaOrden`) y se suma en
  `lib/produccion-decisiones.ts` (`resumenDeDecisiones`, `filasDeTela`). La cuenta de cada asunto de tela va bajo un «¿Por qué?» (`components/produccion-resumen/PorQue.tsx`).
- **Nueva orden con decisión (F5, solo líder):** `app/(app)/produccion/ordenes/page.tsx` → `lib/decision-produccion.ts:getDecisionProduccion` (ritmo y stock de cada sede por `getFilasRecientesDeSede` →
  `fn_resumen_variantes`; consumo real de órdenes cerradas; saldo de Insumos; lo facturado por llegar) + `lib/produccion-decision-reglas.ts` (puro: demanda de la red, curva sugerida, rendimiento medido, ¿alcanza?) →
  `OrdenesLista.tsx` → `NuevaOrdenProduccionForm.tsx`. Sin esquema nuevo. Desde el 2026-12-03 la lectura de la red va aparte, `leerLaRed({ conMotor })`: la página la
  lanza al empezar, en paralelo con sus demás lecturas, y se la pasa a `getDecisionProduccion({ red })`; Órdenes la pide con el motor y el Resumen sin él (no lo muestra).
  **La fecha de entrega propuesta (ADR-0730, paso 2):** `OrdenesLista.tsx` mide lo que tarda el Taller con las órdenes que ya trae (`lib/orden-entrega-reglas.ts:diasQueTardaElTaller`, de la apertura al guardado, mediana de las últimas 10) y `NuevaOrdenProduccionForm.tsx` llena «Fecha de entrega» con hoy más eso (`fechaDeEntregaPropuesta`, `pieDeLaEntrega`); sin lectura nueva ni esquema nuevo.
  **«+ Talla» y «+ Color» (2026-10-31, ADR-0591):** sobre la matriz de un modelo que existe, `NuevaOrdenProduccionForm.tsx` abre `orden-produccion/AgregarTallaModal.tsx` y `AgregarColorAlModeloModal.tsx` (llamada, responsable y refresco en `useAgregarVariantes.ts`; qué se ofrece y qué se dice en `lib/agregar-variantes-orden-reglas.ts`) → RPC `agregar_variantes_a_modelo(taller, modelo, tallas[], colores[])` (migración `20261031172000`, todo o nada, sin stock).
- **Candado del dinero de Producción (F4e, D-G):** `authenticated` no tiene SELECT sobre `insumo_lotes.costo_unitario`, `movimientos_insumo.costo_unitario` ni `producciones.costo_*` (privilegio por columna).
  El líder los lee por `fn_costos_insumos_taller` y `fn_costos_producciones` (`lib/insumos.ts`, `lib/produccion.ts`); las RPC `security definer` los leen por su dueño. `v_insumo_saldos` cerrada.
- `/produccion/recibir` y su sección «Órdenes de insumos» **se retiraron el 2026-11-25 (ADR-0702)**: la tela se compra y se recibe en un paso en
  Insumos ▸ «Llegó una compra» (`registrar_compra_de_insumos`, que llama a `registrar_comprobante_produccion` y `recibir_comprobante_produccion`). Queda
  `lib/recibir-produccion.ts` (`fn_lineas_comprobantes_produccion`), que leen el Resumen y Nueva orden para saber qué está facturado y no llegó.
- `/produccion/por-pagar` (solo líder) → `lib/comprobantes-produccion.ts` + `lib/por-pagar-produccion-reglas.ts` (tramos de vencimiento, resumen) + `lib/deuda-consolidada.ts` (D-I: RPC
  `fn_deuda_consolidada`, `fn_igv_credito_fiscal`, que LEEN `compras`/`compra_notas_credito` sin modificarlas) → `PorPagarProduccionPanel.tsx`, `PagarComprobanteProduccionModal.tsx`
  (RPC `registrar_pago_comprobante_produccion`), `MediosDePago.tsx` + `lib/medios-pago-reglas.ts` (uno o varios medios, reusable).
- `/produccion/comprobantes` (solo líder; desde 2026-11-25 solo lista: las facturas nacen en Insumos ▸ «Llegó una compra» y en Por pagar ▸ «Pagar servicio») →
  `lib/comprobantes-produccion.ts` (RPC `fn_comprobantes_produccion`, que DERIVA pagado/saldo/vencido) +
  `lib/comprobantes-produccion-reglas.ts` (puro: filtros, estado) → `ComprobantesProduccionPanel.tsx`, `ComprobanteProduccionDetalle.tsx` (lee líneas y pagos por RLS; RPC `anular_comprobante_produccion`). Tablas `comprobantes_produccion`,
  `comprobantes_produccion_items`, `comprobantes_produccion_pagos` (RLS solo-líder, sin grants de escritura, líneas y pagos inmutables). No toca `compras`.
- `/produccion/ordenes` → `lib/produccion.ts` (`getTaller`, `getOrdenesProduccion`,
  `getModelosProducibles`; lectura con `exigir()`) + `lib/produccion-reglas.ts`
  (puro: etapas, semáforo de margen, costo unitario) → `components/ordenes-lista/OrdenesLista.tsx` (ADR-0400, actividad 5: **la lista**, ya no el tablero por etapa).
  Las filas salen de `lib/ordenes-lista.ts:getListaDeOrdenes` → RPC de lectura `fn_ordenes_produccion_lista` (migración `20261015005000`: de cada orden, lo MISMO que
  `fn_orden_produccion` para su página, sin costos y con solo el último movimiento, más «al stock este mes» exacto) → `lib/ordenes-lista-reglas.ts` (puro: `filaDeLaLista`
  con las reglas de la página —`estadoDeLaOrden`, `quienDeFase`, `rojoDeLaOrden`—, «Hoy en el Taller» por fase, pestañas En curso · Muestras · Terminadas, píldoras, búsqueda,
  orden por entrega). Cada fila (`FilaDeOrden.tsx`, un enlace que la cubre más un botón «¿Por qué?») lleva a `/produccion/ordenes/OP-000012`, donde se hace todo (`?orden=<id>` redirige ahí; el cajón `OrdenPanel` para las órdenes sin fases se retiró, ADR-0614, actividad 15; RPC
  `cerrar_produccion`, `anular_produccion`, `revertir_produccion`) y
  `NuevaOrdenProduccionForm.tsx` (RPC `abrir_produccion` con `p_token`; con el selector «Ya existe / Modelo nuevo» y la opción «Modelo nuevo» llama en cambio a
  `abrir_produccion_con_modelo_nuevo`, que crea el modelo, sus variantes y la orden en una transacción con el mismo `p_token`, ADR-0361: reglas puras en
  `lib/modelo-nuevo-reglas.ts`, campos en `ModeloNuevoCampos.tsx`, tallas y colores desde `getVocabularioModeloNuevo` en `lib/produccion.ts`; el enlace a
  `/productos/nuevo?desde=produccion` queda como alta completa, y `?nueva=<producto>&tipo=muestra|produccion` abre la orden con ese modelo y ese tipo). **Desde ADR-0396 (A1–A2)
  la hoja abre con el modelo (`components/orden-produccion/ElegirModelo.tsx`, reglas en `lib/orden-modelo-reglas.ts`) y las cantidades se escriben en la MISMA tabla de Nuevo producto
  (`components/alta-producto/MatrizCantidades.tsx` con `soloCantidades`; puente puro `lib/orden-tabla-reglas.ts`; los colores de un modelo nuevo son filas de esa tabla y
  `components/orden-produccion/AgregarColor.tsx` suma una; lo que viaja a las RPC no cambia, lo fija `lib/orden-carga-util.test.ts`). **A3:** la hoja mide 1080 px y su `<form>` es una rejilla de dos paneles; a la derecha, la ficha fija `components/orden-produccion/FichaOrden.tsx` (presentacional; textos en `lib/orden-ficha-reglas.ts`) con lo que cierra la orden debajo.** Entra el
  cualquier persona —líder o integrante— parada en una ubicación con `ubicacionTipo === "taller"` (`puedeVerProduccion`, en `lib/menu.ts` y re-exportada por `lib/produccion-menu.ts`;
  un líder que llega desde otra ubicación ve un aviso, ADR-0133 nota 2026-09-20).
  **Desde ADR-0734 (3d, 2026-12-07) arriba de la lista van las prendas con falla que una tienda devolvió al Taller** (su cuarentena): `produccion/ordenes/page.tsx` →
  `lib/fallas-del-taller.ts:getFallasDelTaller` (RPC de lectura `fn_fallas_del_taller`; si la base todavía no tiene la función, la lista sale vacía) →
  `components/fallas-del-taller/FallasDelTaller.tsx` (el aviso, la hoja «Prendas con falla» y la confirmación «Se arregló» / «Dar de baja» de cada prenda; la baja
  pide a dónde va, con los destinos de las segundas de `lib/destino-segundas-reglas.ts`; RPC `resolver_falla_del_taller` con `p_destino`, `p_costo_visto` (la pérdida que mostró: si cambió, la base frena la baja, decisión 44) y `p_token`) +
  `lib/fallas-del-taller-reglas.ts` (puro: la lectura, el nombre, la caja, la guía, lo que falta, la caja de la nota, lo que se manda, la prenda viva que dice la confirmación y qué hacer tras un error).
  Tabla `fallas_del_taller` (con su `destino`) y candado `movimientos_cuarentena_del_taller_solo_fallas` (migración `20261207171000`).
- `/ordenes-insumos` («Órdenes de insumos», ADR-0362 fase 7) **se retiró el 2026-11-25 (ADR-0702)**: 0 órdenes en producción. Las tablas `ordenes_insumo` y sus
  hijas quedan quietas; la web ya no puede llamar a sus funciones (`20261125231000`). `fn_ordenes_insumo_nos_debe` sigue (el aviso de faltantes de Facturas y Por
  pagar) y pasa a pedir el módulo Producción.

**Ventas / caja**
- **Imprimir sin cuadro y la estación de la caja (ADR-0670, 2026-11-16):** `components/impresion/MarcaDeVentana.tsx` (layout raíz, `?ventana=caja|etiquetas` → `lib/ventana-de-impresion.ts`) y `imprimirEnEstaVentana.ts`, por donde pasa todo `window.print()`. «Imprimir solo al cobrar» y «Imprimir en la caja» (`lib/imprimir-al-cobrar.ts`) viven en la tuerca de Vender (`components/punto-de-venta/ImpresionDelEquipo.tsx`, ADR-0670 act. 2026-11-25 b); al cobrar, Vender imprime con `components/punto-de-venta/ImpresionAlCobrar.tsx` o pide a la caja, y lo dice `AvisoAlCobrar.tsx`; `queHacerEnEsteEquipo` (`VentaRegistradaModal.tsx`) decide si en vez del aviso se abre «Venta registrada»; la cola del equipo, `components/impresion/colaDeLaCaja.ts` (con `usePedidaALaCaja.ts`) → RPC `pedir_impresion`, `fn_impresion_estado`. La estación (`components/impresion/EstacionDeImpresion.tsx`, en `app/(app)/layout.tsx`, `lib/estacion-de-impresion.ts`; en la Mac es la caja si su ayudante ve la ticketera, `lib/ayudante-de-boletas.ts`, que vuelve a preguntar cada 30 s y al volver a la pestaña) → `tomar_impresion`, `marcar_impresion` sobre `retail.impresiones`, escuchando `ventas` (`useCambiosEnVivo`).
- **Etiquetas y rótulos del celular a la Brother del almacén (ADR-0670 act. 2026-12-21):** el celular pide con `components/impresion/colaDelAlmacen.ts` (preferencia «Imprimir en el almacén», `lib/etiquetas-en-el-almacen.ts`) desde `ImprimirEtiquetasPrecio.tsx`, `recepcion-conteo/LlevarAlStock.tsx` y `ImprimirRotulos.tsx` → RPC `pedir_etiquetas`, `pedir_rotulos`, `fn_etiquetas_estado` sobre `retail.impresiones_etiquetas`. La estación (`components/impresion/EstacionDeEtiquetas.tsx` y `EstacionDeEtiquetasActiva.tsx`, en `app/(app)/layout.tsx`; `lib/estacion-de-etiquetas.ts`; en la Mac, `etiquetasPorAyudante` de `lib/ayudante-de-boletas.ts`) → `tomar_etiquetas`, `marcar_etiquetas`; relee con `GET /api/etiquetas-de-precio/tanda` (ahora con `modelos`) y `GET /api/rotulos/tanda` (`getRotulosDeLaTanda`, `lib/rotulos.ts`) e imprime con `imprimirEtiquetasSinCuadro.ts`.
- **El ayudante de etiquetas de Windows (ADR-0750, 2026-12-21):** el de la Mac (ADR-0304) con el mismo contrato (`127.0.0.1:9631`, `GET /estado` con `"sistema":"windows"`, `POST /imprimir` con la hoja que arma `lib/mac-etiquetas.ts`), en PowerShell 5.1: `public/windows-etiquetas/servidor.ps1` pasa la hoja a PDF con Chrome o Edge sin ventana y la imprime en la Brother con `Windows.Data.Pdf` y `System.Drawing`, en el papel calibrado del driver; `instalar.ps1` lo deja en `%LOCALAPPDATA%\CAYLA\ayudante\` con su acceso en la carpeta Inicio. Las líneas de instalar y quitar viven en `lib/windows-etiquetas.ts` (la de instalar, en el paso 3 de Windows de `components/GuiaImpresion.tsx`); `lib/windows-etiquetas.test.ts` cruza puerto, prefijo, dominio y orígenes con `servidor.sh`. No imprime boletas.
- `/vender` → `lib/catalogo-v2.ts:getCatalogoDeLaSede` (el catálogo sin las prendas de una empresa que no opera en la sede —CLAURE
  fuera de Lima— y con su insignia en Lima, `lib/empresas-de-sede-reglas.ts`, ADR-0505; lo mismo leen Apartados, Cambios, Buscar,
  Recibir, Existencias, Contar y Cuadrar) + `lib/caja.ts:getCajaAbierta` +
  `stock` de todas las sedes que RLS deje ver (`lib/stock-por-sede.ts`: aquí + dónde más
  hay; la RPC `fn_stock_por_sede` para colaboradoras está escrita y sin aplicar; «Ventas
  de hoy» firma cada venta con la integrante vía `lib/nombre-integrante.ts`) →
  `PuntoDeVenta.tsx` (padre: TODO el estado, handlers, cabecera con atajos a /caja,
  /cambios y /devoluciones,
  cabecera y modales; ADR-0043) que reparte en `PuntoDeVentaCatalogo.tsx` (escaneo
  primero y dominante, chips, grilla de **una tarjeta por prenda + color** con las tallas
  adentro —`lib/catalogo-grupos.ts`, memo del padre— filtro «Solo con stock», y «Ventas
  de hoy», que llega ya renderizado desde `page.tsx` vía RPC `fn_ventas_del_dia`; el
  escáner recibe el foco al abrir caja, al cerrar cualquier modal —`Modal.alCerrarEnfocar`—
  y ante una tecla suelta, regla en `lib/escaner-tecla-suelta.ts`; shadcn `Tooltip`/
  `Toggle`/`Badge`, ADR-0045 — sin reveal al scroll, por decisión) y `PuntoDeVentaTicket.tsx`
  (tres momentos, ADR-0044: «armar» = líneas + total; «descuento» = % global o por
  prenda, que viaja como `descuento_unitario` por línea; «cobrar» = desde ADR-0307 la
  `punto-de-venta/HojaDeCobro.tsx` entra sobre el catálogo (en el celular, dentro de la hoja del
  ticket): seis medios con QR solo si `page.tsx` lee `fn_acepta_pago_qr` = true, billetes sugeridos
  (`montosSugeridos`), «¿Con qué máquina?» para la tarjeta o el QR solo donde la tienda tiene dos (ADR-0429: `fn_pos_maquinas_de_sede`,
  `maquinasPara`/`pagoNuevo` de `lib/vender-reglas.ts`; lo marcado viaja como `cuenta_id`), comprobante sin valor por defecto y el
  documento (`DocumentoDelComprobante`);
  su botón envía el formulario del ticket (`form="ticket-pos"`) y vive FUERA del cuerpo que scrollea (la hoja se compacta sola por su
  alto, ADR-0307 act. 2026-10-05), Confirmar cobro → RPC `registrar_venta`,
  que emite el comprobante en la misma transacción y, desde ADR-0048, rechaza precios
  distintos a `variantes.precio` y descuentos de Colaboradora sin código válido —
  tabla `codigos_descuento`; guarda `ventas.nota`, que `fn_ventas_del_dia` devuelve).
  **Redondeo del efectivo (ADR-0311):** si `page.tsx` lee `fn_acepta_redondeo_efectivo` = true (la base ya puede recibirlo),
  el efectivo se cobra al múltiplo de S/ 0.10, hacia abajo (la ley): `lib/redondeo-efectivo-reglas.ts` (la regla, en céntimos
  enteros, gemela de `retail.fn_redondeo_efectivo`) → `lib/vender-reglas.ts` (`pagosCobrados`, `cobroEnEfectivo`; `pagosParaRpc`,
  `vueltoDe`, `pasoDelCobro` y `motivoBloqueoCobro` reciben el flag) → `HojaDeCobro` («Cobra S/ 79.80 en efectivo · redondeo −S/ 0.08»,
  billetes y vuelto sobre eso). El estado de pantalla `pagos` sigue EXACTO; `registrar_venta` recibe el efectivo ya redondeado más una
  fila `metodo = 'redondeo'` y la VERIFICA (la de la ley, un efectivo, múltiplos de 0.10); una venta sin la fila (cola sin conexión
  vieja) se acepta como siempre. El comprobante y el QR siguen por el precio exacto; el papel lo dice (`ReciboVenta.redondeo`).
  Desde ADR-0163 el ticket lleva la fila «Atendió» (`VendedorasFila.tsx`): la lee el navegador cada
  minuto (`lib/useVendedorasDeTurno.ts` → `fn_asesoras_de_turno`, la asistencia de Dynamic) y
  `vendedorasDeTurno` deja solo a las presentes (o a todas las de la sede si nadie marcó hoy). Con 2 o
  más hay que tocar quién atendió para cobrar (`motivoBloqueoCobro`, `vendedoraDeLaVenta` en
  `lib/vender-reglas.ts`) y `registrar_venta` recibe `p_asesora_id`.
  **La bajada que se olvidó (ADR-0321):** una prenda que el sistema tiene en el almacén de la tienda (piso en 0, o las del piso ya
  en el ticket) no entra al ticket, pero el aviso (`avisoSinPiso`/`avisoTope`/`avisoQuedaronEnAlmacen` de `lib/vender-stock-local.ts`)
  trae el botón «Agregar y registrar la bajada» → `PuntoDeVenta.pedirBajada` (sin responsable elegido, primero la hoja
  `punto-de-venta/RegistrarBajadaModal.tsx` con el mismo combo) → RPC `bajar_al_piso_desde_vender` (pide Vender, firma el responsable;
  contrato en `lib/bajada-desde-vender.ts`: manda lo que el piso necesita y la base baja solo lo que falta) → la prenda entra con el
  piso y el almacén que devuelve la base. La fila es la de «Reponer» (`mover_interno`) con la nota «Bajada registrada desde Vender».
  `/vender?proforma=<id>` (ADR-0167): `getProformaParaCobrar` + `lib/proforma-al-carrito.ts` arman el carrito
  inicial (precio de hoy + lo prometido como descuento; `precioAlCobrarDeLaProforma`), la franja «Cobrando la
  proforma» y, tras `registrar_venta`, RPC `marcar_proforma_cobrada`.
  Descuento de campaña (ADR-0108; exacto desde ADR-0302, antes el .90 de ADR-0182): la caja lo calcula con
  `descuentoDeCampana` (`lib/vender-reglas.ts`: el % sobre el precio al céntimo, en enteros; es la misma cuenta que el %
  manual, `descuentoUnitarioPorPorcentaje`) y la base lo verifica con `retail.fn_descuento_campana`, la misma regla al
  céntimo, que usan `registrar_venta`, `separar_prendas` y `editar_separacion` (la separación la calcula en `ApartarVista.tsx`). También la
  usa el aviso «quedaría bajo costo» al configurar una campaña (`prendasBajoCosto`). Prueba cruzada: `pnpm pruebas:campana-redondeo`.
  «Prenda sin registrar» (ADR-0179; antes «Monto manual»): el modal del POS (`lib/prenda-sin-registrar-reglas.ts`,
  listas de `categorias`/`tallas`/`colores` que carga `vender/page.tsx`) agrega una línea de la variante centinela
  `ID_CARGO_ESPECIAL` con `descripcion_libre`/`categoria_id`/`talla_id`/`color_codigo` en su ítem de `p_items`;
  `registrar_venta` la exige completa y en cantidad 1, **no mueve stock** por ella y la deja en
  `prendas_por_regularizar` (estado `pendiente`). Si lo escrito nombra otra categoría que la elegida («Jean…» con Pantalones), el
  modal la sugiere bajo la descripción sin aplicarla (`lib/sugerir-categoria-sin-registrar.ts`, ADR-0328 decisión 6; también al
  corregir lo anotado). El comprobante electrónico la nombra con `descripcion_libre`
  (`itemsParaLucode`). `anular_venta` salta la línea pendiente; un trigger en `ventas` pasa la fila a `anulada`, y
  otro en `cambios`/`devolucion_items` rechaza una prenda aún pendiente (`prenda_sin_regularizar`).
  Cabecera y pantallas vecinas (ADR-0221, act. b «el ticket a lo alto»): `lib/vender-accesos.ts` (`accesosDeMas`) →
  `punto-de-venta/AccesosVenta` (`MasDeLaTienda` y `BotonApartados`, que se lleva el ticket), en la fila de arriba del catálogo;
  caja cerrada → `punto-de-venta/CajaCerrada` (persiana y cartel «Cerrado» sobre el área de trabajo, POS `inert` detrás; su único
  botón abre `AbrirCajaFormV2`; textos en `lib/caja-cerrada-reglas.ts` con el último cierre de `getUltimoCierre`, ADR-0301);
  píldora «Hoy» → `punto-de-venta/ResumenDeHoy` con `lib/useVentasDeHoy.ts` (`fn_ventas_del_dia`, leída en el `Promise.all` de la
  página; al cambiar de sede manda la lectura nueva del servidor, regla `alDiaConElServidor` de `lib/vender-hoy-reglas.ts`); clienta → `punto-de-venta/ClientaDelTicket` y, al escribir el DNI en la boleta, `punto-de-venta/useFichaPorDni.ts` (ADR-0718) (RPC `buscar_clienta`; si no está, la registra ahí mismo con `registrar_clienta`, tipo de documento y padrón, y dice si ese documento ya tenía ficha o si se reactivó —`fichaConDocumento` + `lib/alta-clienta-reglas.ts`—; la venta la liga con `p_cliente_id` de `registrar_venta`, ADR-0288 tanda 1a); «no había» → `punto-de-venta/AnotarNoHabia`
  (`lib/pedidos-no-atendidos-acciones.ts` → RPC `registrar_pedido_no_atendido` con `p_motivo = 'no_habia_talla'`, firmada con el responsable; «¿se la probó y no la llevó?» al quitar una prenda → `punto-de-venta/SeProboNoLlevo` (misma RPC con `p_motivo = 'se_probo_no_llevo'` y `p_razon`; la prenda quitada la guarda `PuntoDeVenta` y la pone en el `arriba` del ticket; lógica en `lib/se-probo-reglas.ts`, ADR-0288 tanda 1d); Apartar → `/vender/apartados?prendas=` (`lib/apartar-desde-ticket.ts`);
  buscador → `lib/vender-buscador-reglas.ts`. Bajo `lg` el
  ticket vive en `<Modal variante="ticket">` y se abre con la barra fija de cobro.
  El ticket en espera (Park/Resume, ADR-0049) no toca la base: `lib/almacen-local.ts`
  → `localStorage` `cayla:vender:<ubicacionId>:en-espera`, cargado tras montar, vaciado
  al cerrar caja. La cola de ventas sin conexión es una llave por venta (`lib/cola-ventas.ts`, ADR-0780): la sube `ColasSinConexion`
  desde cualquier pantalla (`lib/useSubirColaVentas.ts` → RPC `registrar_venta`) y Vender y Caja la miran (`lib/useColaVentas.ts`). El ticket es de su sede (ADR-0049, act.
  2026-10-11): `vender/page.tsx` monta `PuntoDeVenta` con `key={claveDelPuntoDeVenta({ ubicacionId, … })}`
  (`lib/vender-cambio-de-sede.ts`) dentro de `punto-de-venta/TicketPorSede.tsx` (sin key: sobrevive al `router.refresh()`
  del selector de sede); `PuntoDeVenta` le reporta su ticket (`useReportarTicket`) y, al cambiar de sede, el de la anterior
  queda en `cayla:vender:<sede anterior>:en-espera` como «Al cambiar de sede». `lib/vender-reglas.ts`:
  `motivoBloqueoCobro` (por qué el botón está apagado, derivado una vez),
  `aplicarDescuento`/`descuentoUnitarioPorPorcentaje`/`porcentajeDeLinea`,
  `restanteDePagos`/`vueltoDe` (pago mixto: `p_pagos` viaja como lista de
  `{ metodo, monto, recibido? }`, una fila por medio en `venta_pagos`; `pagosParaRpc` decide
  qué viaja y el `recibido` del efectivo se guarda en `venta_pagos.recibido`, ADR-0137;
  `pagosTrasEditarMonto` reparte el restante con dos medios y `pasoDelCobro` marca el paso
  que toca), `CampoMonto`, `PasosCobro` y `BilleteRapido`. El reflujo de las líneas es `Flip` de GSAP (`lib/motion-gsap.ts`,
  ADR-0045). Modales del padre:
  `AbrirCajaFormV2` (RPC `abrir_caja`, pide contar el cajón contra el último cierre) y `CerrarCajaModalV2` (RPC
  `fn_esperado_caja` al abrir el modal y `cerrar_caja` con traslado; ADR-0186 retiró el conteo ciego).
- **Caja: «Ver todo», detalle de venta y reimpresión** (ADR-0137). `CajaAbiertaPanel` calcula
  todos los movimientos (`FilaMovimientoCaja`: las ventas son botón) y la tarjeta muestra 8;
  `MovimientosCajaModal` los lista todos con scroll propio. `DetalleVentaModal` lee la venta al
  abrir con `lib/venta-detalle.ts:leerVentaDetalle` (cliente del navegador, la RLS decide quién ve
  qué) y arma el `VentaDetalle` con `lib/venta-detalle-reglas.ts:armarDetalleVenta` (puro; el
  vuelto sale de `venta_pagos.recibido`, NULL en ventas anteriores a 2026-09-19). Imprime con
  `ReciboTermico` (`#comprobante-print`) o `BoletaA4` (`#boleta-a4-print`, `lib/boleta-a4-reglas.ts`,
  `@page a4` en `globals.css`): una sola raíz de impresión pegada a `<body>` a la vez, y solo si
  `puedeImprimir(estado)` lo permite. Los modales van FUERA del `@container` del panel.
- **Cambios y Devoluciones comparten lector y piezas** (ADR-0125/0122): `lib/ventas-v2.ts:
  getVentasRecientes` (actividad = ventas de la sede de los últimos 15 días; búsqueda por
  boleta, DNI/RUC o nombre de la clienta —de `comprobantes`—, nombre o etiqueta de la prenda,
  o `?item=` para una prenda exacta; trae también los cambios y devoluciones ya hechos por
  línea, el descuento y si el comprobante está aceptado), `BuscadorVentas.tsx`,
  `ComprasAgrupadas.tsx` (lista por día y compra) y `FlujoGuiado.tsx` (pasos, botones,
  validaciones, foco/Escape). Reglas puras compartidas —plazo R-38, `unidadesDisponibles`
  (descuenta lo cambiado y lo devuelto), validaciones— en `lib/cambios-reglas.ts`.
- `/cambios` → `getVentasRecientes` + `getCatalogoDeLaSede` + stock del piso + `fn_stock_por_sede` +
  `getCajaAbierta` + `lib/cambios-estadisticas.ts` (hoy / mes / valor cambiado; "tallas que no
  calzan" solo para líderes) → `CambiosPanel.tsx` (bloques "Iniciar un cambio" y "Actividad
  reciente", filas en `CambiosVentas.tsx`) → `CambiosFlujo.tsx` (Venta → Prenda → Reemplazo →
  Confirmación, sin modal; paso 3 en `CambioReemplazo.tsx`, piezas de lectura en
  `CambioResumen.tsx`, el medio de la diferencia en `CambioMedio.tsx` con las fichas de Vender) → RPC `registrar_cambio` (motivo + condición de la prenda que vuelve:
  vendible al piso, no vendible a cuarentena con fila en `prendas_danadas.cambio_id`; rechaza
  ventas anuladas; migración 20260919000100; y desde el ADR-0385 rechaza una prenda nueva cuyo
  precio de cambio es 0 —`cambio_sin_precio`, 20261012201000—, que la pantalla adelanta en
  `validarCambio` con el `precio` de la prenda nueva). **Desde el ADR-0470 (2026-10-21) un cambio
  puede llevarse VARIAS prendas y cobrarse por QR:** el paso 3 suma «Se lleva otra prenda más»
  (`PrendaExtra` en `Seleccion.extras`, `lib/cambio-reemplazo-reglas.ts`: `totalesDelCambio`,
  `validarPrendasExtra`, `salidasParaBase`, `describirSalidas`; la diferencia es la de TODO lo que
  se lleva contra lo que la clienta pagó) y con extras `CambiosFlujo` llama a la RPC
  **Desde el ADR-0747 (2026-12-15) un cliente puede traer VARIAS prendas de la misma boleta y cambiarlas en una tanda con una sola cuenta:**
  en «Prenda» todas las que se pueden cambiar vienen marcadas por defecto (`Casilla`, `marcadasPorDefecto`, `marcadas` en `CambiosFlujo.tsx`) y en
  «Reemplazo» cada una es un turno («Prenda 1 de 2»: `CambioTurnos.tsx`, `turnoIds`/`selecciones`/`turno`) con la misma pantalla de un cambio de una
  prenda (`CambioReemplazo.tsx`, con su motivo propio); `lib/cambio-tanda-reglas.ts` suma la cuenta de las filas (`filasDeLaTanda`,
  `totalesDeLaTanda`, `paramsDeLaTanda`, `validarTanda`) y `CambiosFlujo` llama a la RPC `registrar_cambio_tanda` (un cambio de los de siempre por cada prenda que trae, llamando a
  `registrar_cambio_varias`, todos en una transacción, con `cambios.tanda_id` en los que siguen al primero; UN comprobante nuevo y UNA nota de
  crédito colgados del primero por `fn_documentos_de_la_tanda`; `previsualizar_documentos_tanda` los anuncia; INV-30 mira el conjunto; una prenda puede
  volver SIN reemplazo —«No se lleva otra por esta», `Seleccion.sinReemplazo`, `variante_nueva_id` nulo, `cambios_sin_prenda_en_tanda`, INV-31— y su valor se
  resta de la cuenta; migraciones 20261215211000/212000/213000/214000, sin pegar en producción).
  **Desde el ADR-0753 (2026-12-22) la diferencia se paga con uno o VARIOS medios, como en Vender:** `CambioMedio.tsx` (fichas `<FichasMedioVarias>` y un monto por medio; reglas
  en `lib/cambio-pagos-reglas.ts`), nada viene marcado, y con dos o más `CambiosFlujo` llama a la RPC `registrar_cambio_con_pagos` (compone las de siempre con el medio 'mixto' y anota
  `cambio_pagos`). La web lo ofrece solo si responde `fn_cambio_acepta_varios_medios`. Quien suma plata de cambios por medio lee la vista `cambios_por_medio`; Caja los lee con
  `lib/cambio-pagos.ts` (migraciones 20261222231000/232000/233000, en producción desde el 2026-12-22).
  `registrar_cambio_varias` (una entrada, una salida por prenda, todo o nada; renglones en
  `cambio_salidas`, de solo agregar, con su llave diferida al cambio; operación propia
  `registrar_cambio_varias` en `OPERACIONES_CON_MARCA` y en `fn_resolver_intento`). Sin extras, el
  cambio de una por una sigue por `registrar_cambio`. `cambios.metodo_pago_diferencia` acepta `qr`
  (la pantalla lo ofrece solo si `fn_acepta_qr_en_cambios`). Lo que lee un cambio cuenta todas sus
  prendas: `fn_resumen_comparacion`, `fn_asientos` (costo 691/201), `fn_analisis_sede`,
  `fn_demanda_sede`, `fn_piso_plan_lectura` y `fn_actividad_cambio` leen `cambio_salidas` con un
  `left join` (20261021193000); `getVentasRecientes` trae `salidas` y las listas dicen
  `descripcionEntregadaTodas`; /chaos vigila `INV-22`. Migraciones 20261021183000 a 20261021193000.
- `/devoluciones` (ADR-0122, ADR-0232) → `getVentasRecientes` + `lib/devoluciones.ts`
  (`getDevolucionesPendientes`, `getDevolucionesResueltas`, `getEstadisticasDevoluciones`,
  `contarPrendasEnCuarentena`) + `getCajaAbierta` → `DevolucionesPanel.tsx` (avisos de cuarentena →
  `/inventario?danados=1` y de caja cerrada → `/caja`; "Iniciar una devolución"; pestañas Compras /
  Por aprobar / Resueltas —`DevolucionesResueltas.tsx`, NC → Comprobantes ▸ Emitidos—; en celular,
  "Escanear prenda" fijo abajo; la cifra "Por aprobar" de `ResumenSede` es un enlace `#por-aprobar`;
  tarjetas en `DevolucionesVentas.tsx` con "Devolver", "Cambiar" → `/cambios?item=` y "Ver venta" →
  `DetalleVentaModal`; "Anular venta" en el encabezado de cada compra, solo líder) → `DevolucionesFlujo.tsx` (Venta → Prendas → Detalle → Confirmación: VARIAS
  prendas en una sola devolución) → RPC `crear_devolucion` (queda `pendiente`; no mueve nada) →
  `DevolucionesPendientes.tsx` (solo un líder) → RPCs `aprobar_devolucion` (mueve el stock, emite
  la Nota de Crédito si el comprobante está aceptado —ADR-0100— y el reembolso opcional; lo
  dañado entra a cuarentena) y `rechazar_devolucion`. Reglas puras en
  `lib/devoluciones-reglas.ts`. `?item=` abre el flujo sobre una prenda (desde y hacia Cambios).
- `/clientas` (2026-09-22, ADR-0154, D-76/D-77; paso 2 del acta CONSTRUIDO 2026-09-27,
  ADR-0249, **migraciones `20260928140000` a `180000` sin pegar en producción** — el nodo
  `clientas` del menú pasó de `futura` a `viva`) → `lib/clientas.ts:getListaClientas`
  (lectura server; la ficha la lee el navegador, `cargarFichaClienta`) → `ClientasPanel.tsx` (lista + buscador + alta) +
  `ClientaFichaModal.tsx` (ver/editar/archivar, `<Modal variante="hoja">`) +
  `NuevaClientaModal.tsx` (si el documento ya tiene ficha lo dice con su nombre, `buscar_clienta`, y la abre en vez de crear otra) →
  `lib/clientas-acciones.ts` → RPC `buscar_clienta`,
  `registrar_clienta`, `editar_clienta` (documento con tipo: `p_documento_tipo` + `p_documento_numero`, ADR-0288; al fijar el documento ligan sus compras anteriores con `fn_ligar_ventas_por_documento`; candado optimista `version`, ADR-0193 reusado; el documento de otra ficha dice de cuál es;
  desde `20261015123000`, **sin pegar en producción**, también el **correo de contacto**: `p_correo` al final —nulo = no se toca, vacío =
  se borra—, mal escrito → `correo_invalido`, de otra ficha o con el que entra a la tienda online la cuenta de otra → `correo_de_otra_ficha`
  con el nombre de esa ficha; la hoja lo dice bajo la caja del correo con `lib/correo-clienta-reglas.ts`, que también lo muestra a medias a
  quien no es líder. Nunca cambia el correo de entrada de la tienda, `cuentas_web.correo`),
  `archivar_clienta`/`reactivar_clienta`, `exportar_clientas`. **Sin «Unir fichas» desde el 2026-10-14** (Felipe: el documento y el
  correo son de una sola persona): `unir_clientas` (D-99) se borró en `20261015054000`, que además hace único el correo
  (`clientas_correo_unico` y el disparador `fn_correo_de_una_persona`, que también mira `cuentas_web`); `clientas_fusiones` queda como
  historia. `cargarFichaClienta` lee además `fn_clienta_tienda_online` (`20261015123000`: si tiene cuenta abierta en la tienda online
  —sin su correo— y sus pedidos web en curso; `lib/clienta-tienda-online-reglas.ts`): la hoja de archivar AVISA si hay un pedido en
  curso (no lo frena) y dice qué pasa al archivar o al anonimizar, y «Editar» dice que el correo de entrada no cambia desde ahí. Desde
  `20261015131000` (**sin pegar en producción**) anonimizar ESPERA si hay un pedido web pagado sin entregar (la base:
  `anonimizar_pedido_web_pagado`; la hoja apaga el interruptor y dice por qué, `frenaAnonimizar`). Y desde `20261015132000` la ficha muestra
  su cuenta de la tienda online con «Restablecer acceso» (`components/clientas/TiendaOnlineDeLaFicha.tsx`: `fn_clienta_acceso_web` y la ruta
  `/api/clientas/acceso-web`). Las dos
  altas (`NuevaClientaModal` y el ticket de Vender) leen la ficha con ese documento justo antes de `registrar_clienta`
  (`fichaConDocumento`) y dicen lo que hizo la base: «Cliente registrado», «Ya tenía ficha» o «Ficha reactivada»
  (`lib/alta-clienta-reglas.ts`). **El nombre de una ficha con DNI o RUC sale del padrón y no se escribe** (Felipe 2026-10-15,
  `20261015133000`, **sin pegar en producción**): las dos altas y «Editar» dibujan `components/clientas/NombreDelPadron.tsx` (la caja
  llena y bloqueada, «Del padrón», o el aviso con «Volver a intentar»; «Actualizar desde el padrón» en «Editar»), con la lógica en
  `lib/nombre-del-padron-reglas.ts`; la consulta es `GET /api/padron?…&para=ficha`, que además anota la lectura en la base
  (`lib/padron-lecturas.ts` → `retail.fn_anotar_lectura_padron`, con la llave de servicio). La base lo exige: los disparadores
  `clientas_nombre_del_padron_alta`/`_cambio` (`fn_nombre_de_ficha_del_padron`) rechazan (`nombre_sin_padron`) un nombre con DNI/RUC
  sin una lectura del padrón de la última hora (`padron_lecturas`, solo huellas) y uno con números en carné o pasaporte
  (`nombre_con_numeros`); una sesión de dueño de la base (pruebas, SQL Editor) queda fuera. La tienda anota la suya con
  `tienda_anotar_lectura_padron` (el cartel del Club también anotaba la suya hasta que su registro se retiró, 2026-10-16). Prueba: `pnpm pruebas:nombre-del-padron`. **El nombre
  de un DNI va con los nombres primero en todo el sistema** («María Pérez García», Felipe 2026-10-15): una sola regla en
  `packages/shared/src/nombre-del-padron.ts` (por partes si la fuente las trae; con coma, la coma decide; junto, los apellidos primero),
  que la consulta al padrón (`DatosPadron`: `nombre`, `nombres`, `apellidos`) aplica antes de devolverlo; `/api/padron` lo anota así, la
  ficha lo guarda así y el saludo (`fn_club_nombre_de_pila`, la primera palabra) dice «¡Listo, María!». Las fichas de antes no se
  reescriben: cambian con «Actualizar desde el padrón». Las reglas de formato del documento viven en
  `packages/shared/src/documento-clienta.ts` (el ERP las re-exporta en `lib/documento-clienta-reglas.ts`): las usa también «Crear
  cuenta» de la tienda, que acepta DNI, carné de extranjería y pasaporte (`tienda_consultar_documento`, `tienda_revisar_registro` y
  `tienda_registrar_cuenta` llevan el tipo al final). Y `exportar_clientas`
  (solo Admin, D-109/G.4), `fn_clienta_compras/cambios/devoluciones/separaciones`
  (`security definer`, cruzan sede a propósito). Talla deducida (D-101) y «te falta N
  para frecuente» (D-103) calculadas al leer en `lib/clienta-actividad-reglas.ts`
  (nunca guardadas). Reglas puras en `lib/clientas-reglas.ts`, mismo criterio de
  separación server/cliente que `ventas-historial.ts`/`ventas-historial-reglas.ts`.
  **Club (ADR-0288, tanda 1b, migración `20260930200000`/`200100`):**
  - la ficha lee `club_desde`, `publicidad_desde` y `codigo_club`;
  - las acciones viven en `lib/club-acciones.ts`: `registrar_baja_whatsapp` («Registrar su BAJA», en la ficha) y
    `resumen_clienta_caja`. Desde la tanda 1g (ADR-0288 act. g) ella se une sola desde el cartel: la web ya no llama
    `unirse_al_club`, `registrar_mensaje_publicidad`, `registrar_desde_whatsapp` ni `crear_invitacion_club`, y se retiró
    «Llegó un mensaje de WhatsApp» (G-7). El alta (`NuevaClientaModal`) pide solo el documento (`camposDeRegistrar`,
    `lib/club-caja-reglas.ts`, la misma regla que Cobrar);
  - cartel imprimible → `/clientas/cartel` (`components/clientas/CartelClub.tsx`);
  - reglas puras en `lib/club-reglas.ts` y `lib/club-clientas-reglas.ts`.
  **Tanda 1f del club (ADR-0288 act. (f), `20260930210000`, sin pegar):** la lista ya no es
  `getClientas` (las últimas 50) sino `lib/clientas.ts:getListaClientas` → RPC `fn_clientas_lista`
  (filtro, término como `buscar_clienta`, 50 por página; su sede, última compra, frecuente con
  compra neta y `baja_en`) + `getCifrasClientas` → RPC `fn_cifras_clientas`; `?q=&filtro=&pagina=`
  en la URL (`lib/clientas-lista-reglas.ts`, puro; `components/clientas/BuscadorClientas.tsx` con
  `useBusquedaEnUrl`). «Más» de la cabecera = `MenuAcciones` con `texto`. La ficha suma su sede y
  frecuente de `fn_clienta_su_sede` (en `cargarFichaClienta`), `components/clientas/PreferenciasClienta.tsx`
  (RPC `fn_club_etiquetas`, `guardar_preferencias_clienta`; `lib/preferencias-clienta-reglas.ts`) y
  `components/clientas/HistoriaPermisos.tsx` (RPC `fn_clienta_permisos`; `lib/historia-permisos-reglas.ts`),
  vía `lib/club-ficha-acciones.ts`. Ayudantes internos: `fn_venta_devuelta_entera`,
  `fn_club_compras_netas`, `fn_club_resumen_compras`.
  **Programa de puntos (ADR-0459, `20261019201000…222000`, sin pegar):** la caja lee `resumen_puntos_caja` y canjea con
  `canjear_puntos` / valida un código con `validar_cupon` (`lib/club-acciones.ts`, `components/punto-de-venta/useCuponDelClub.ts`,
  `PuntosYCuponModales.tsx`; reglas puras en `lib/club-puntos-reglas.ts`); el cupón viaja a `registrar_venta` en `p_codigo_descuento`,
  repartido con `lib/club-cupon-reparto-reglas.ts`. La ficha dibuja `components/clientas/PuntosDeLaFicha.tsx`
  (`lib/club-puntos-ficha-reglas.ts`). Clientes ▸ Avisos suma «Puntos por vencer» (`fn_club_avisos_pendientes`, tipo `puntos`).
- `/clientas/beneficios` (módulo `beneficios_club`, ADR-0459) → `lib/club-puntos-config.ts` → RPC `resumen_beneficios_puntos`;
  guarda con `guardar_beneficios_puntos` (`lib/club-puntos-acciones.ts`, `components/clientas/BeneficiosPuntosPanel.tsx`;
  reglas en `lib/club-puntos-config-reglas.ts`, guía de foco en `lib/club-puntos-config-guia.ts`).
- `/club/[tienda]`, `/club/privacidad`, `/club/terminos` (PÚBLICAS, sin sesión; `proxy.ts` deja pasar solo `/club/<uuid>` y
  esos dos nombres, `lib/rutas-publicas.ts`; ADR-0288 act. g). **Desde el 2026-10-16 el Club empieza al crear la cuenta en la tienda
  online** (Felipe; `20261016154000`, ADR-0288 act. p): `/club/<uuid>`, la dirección de los carteles ya impresos, solo redirige (307) a
  `DIRECCION_TIENDA_ONLINE` (https://cayla.pe desde ADR-0595, `lib/club-qr-reglas.ts`); su registro, sus acciones de servidor y
  `/api/club/nombre` se retiraron, y `registrarse_en_el_club` quedó sin llamador en la web (la usan las pruebas del Club). La política
  y los términos siguen: `lib/club-pagina.ts` → `fn_club_pagina` (como `anon`) → `PaginaLegalClub.tsx`, con las reglas que quedan en
  `lib/club-registro-reglas.ts` (lectura de la página, marcadores, fechas, bloques del texto legal).
- QR del club (ADR-0288 act. g, G-1; act. p): uno por tienda, solo en el cartel `/clientas/cartel` (`CartelClub.tsx`), y desde el
  2026-10-16 todos abren la tienda online (`cartelesDelClub`, `DIRECCION_TIENDA_ONLINE`); el ticket impreso ya no lleva QR del club (act. j). El cartel es el
  diseño C «Invitación» (2026-10-01, `app/estilos/cartel-club.css`): sus cifras (% del cumpleaños, vale menor y mayor de la
  escala, compras y monto del año) salen de `lib/clientas.ts:getTextosDelCartel` → RPC `fn_club_textos_legales` (una lectura
  para todas las tiendas) → `lib/club-cartel-reglas.ts`; sin ellas no se dibuja.
- `/clientas/avisos` ▸ «Cuentas de Google unidas a un miembro» (ADR-0469, `20261021170000`, **sin pegar en producción**): quien entró a la tienda online
  con Google y ya tenía una ficha con ese correo queda unido a ella (`tienda_vincular_cuenta_google`, que llama `apps/tienda/lib/google-servidor.ts`).
  `lib/vinculos-google.ts` (server) → RPC `fn_vinculos_google_recientes` → `components/clientas/VinculosGoogleAvisos.tsx` (dentro de `AvisosClubPanel`):
  «Avisar» abre `web.whatsapp.com/send` y anota con `registrar_vinculo_google_avisado`; «Deshacer la unión» (solo líder) llama `desvincular_cuenta_google`
  (`lib/vinculos-google-acciones.ts`). Mismo módulo `avisos_club`: no hay módulo nuevo.
- `/clientas/avisos` (ADR-0288 act. g, G-8; tanda 1g, módulo **`avisos_club`**, sin pegar): Clientas pasa a GRUPO del menú
  (Fichas · Avisos). `app/(app)/clientas/layout.tsx` es la puerta del grupo (`clientas` o `avisos_club`); las fichas
  (`page.tsx`) piden `clientas` y `avisos/layout.tsx` pide `avisos_club`. En CAYLA Global no se abre (manda desde UNA
  tienda: `RUTAS_DE_SEDE_DENTRO_DE_LA_VISTA_GLOBAL`). `lib/club-avisos.ts` (server) → RPC `fn_club_avisos_pendientes`
  (sede activa) y, solo al líder, `fn_club_pagina` como `anon` (beneficios vigentes) → `components/clientas/AvisosClubPanel.tsx`
  («Enviar» abre `web.whatsapp.com/send` y anota con `registrar_aviso_enviado`; «Deshacer» 10 min con
  `deshacer_aviso_enviado`; «Pidió BAJA» con `registrar_baja_whatsapp`) + `BeneficiosClubModal.tsx` (líder,
  `guardar_beneficios_club`), vía `lib/club-avisos-acciones.ts`. Reglas puras en `lib/club-avisos-reglas.ts`,
  `lib/club-beneficios-reglas.ts` y la guía en `lib/club-beneficios-guia.ts`.
  **Desde el 2026-10-20 (diseño «Uno a la vez», migraciones `20261020144000` y `20261020151000`, las dos en producción desde el 2026-10-20):** la pantalla muestra
  UN miembro a la vez con su mensaje en burbuja (`components/clientas/BurbujaAviso.tsx`) y la fila de hoy al lado; «Editar mensajes»
  (quien tiene el módulo, los mensajes de SU tienda) abre `EditarMensajesAvisos.tsx`, que lee `fn_club_avisos_textos(tienda)` (por
  `lib/club-avisos.ts:getTextosDeAvisos`) y guarda con `guardar_mensajes_avisos(tienda, …)` (`lib/club-avisos-acciones.ts`) en
  `club_avisos_textos_sede`. Armar, separar y validar un mensaje: `lib/club-avisos-mensajes.ts`
  (la misma regla que `fn_club_aviso_problema` y `fn_club_aviso_componer`).
- `/tienda-web/trafico` (ADR-0495, Felipe 2026-10-23; «Observatorio» ADR-0568, 2026-10-29; módulo **`trafico`**, nace solo para el líder;
  migraciones `20261023230000` y `20261023231000`, y las siete del Observatorio `20261029015000`…`20261029132000`, **en producción desde el
  2026-10-29**, verificado por la huella de las funciones):
  cuánta gente entra a la tienda online, qué mira, dónde se va y qué conviene hacer, contado por persona anónima (maqueta
  `docs/maquetas/trafico-decisiones-2026-10/`). Séptima hija de Tienda web (excepción `tiendaWeb: 7` en `menu.test.ts`), `soloConModulo`.
  `layout.tsx` y `page.tsx` piden `trafico` → RPC `resumen_trafico_web(desde, hasta, camino, ciudad, ant_desde, ant_hasta, ant_corte)` (personas
  por su paso más lejano y su departamento, `fn_trafico_web_personas`; la ciudad de cada departamento, `fn_trafico_web_ciudad`; cada prenda,
  `fn_trafico_web_prendas`; más `serie`, `calor`, `regiones`, `caminos_separan`, `tallas`, `quienes`, `atencion` y `calendario`) →
  `lib/trafico-reglas.ts` (puro: períodos y contra qué se comparan, el gráfico, dónde se atora y si va peor que de costumbre, el mapa de calor,
  cuánto rinde cada camino, la tabla de prendas, las tallas que faltan, qué reponer y empujar, el calendario; las franjas de color,
  `lib/trafico-mosaico.ts`; el Perú por departamento, `lib/peru-departamentos.ts`) → `components/trafico/` (`ControlesTrafico` con
  `AtajosPeriodo`, `PulsoTrafico`, `CalorTrafico`, `DeDondeVienen`, `RecorridoTrafico` con `PorQue`, `PrendasTrafico` y su `CajonPrendaTrafico`
  —abierto con `usePrendaAbierta`, también desde la tabla—, `TallasTrafico`, `AtencionTrafico` → `/tienda-web/pedidos?pestana=entregar`,
  `CalendarioTrafico` y `TablasTrafico`). El período, los filtros y la vista van en la dirección (`leerFiltros`/`hrefTrafico`); la campaña se lee
  de `etiquetas` (estilo «campaña», `campanaDelPeriodo`). Lo escribe la TIENDA (`apps/tienda`): `POST /api/visita` y las acciones de la bolsa →
  `retail.tienda_anotar_pasos` → `retail.trafico_web` (solo se agrega). Pruebas en la base: `pnpm pruebas:tienda-trafico` y
  `pnpm pruebas:tienda-trafico-resumen`.
- `/tienda-web/libro-de-reclamaciones` (ADR-0679, Felipe 2026-11-18; módulo **`libro_reclamaciones`**, nace solo para el líder; migraciones
  `20261118145000` a `20261118170000`, **sin pegar en producción**): las hojas del Libro de Reclamaciones virtual de la tienda online, con su
  plazo de 15 días hábiles. Hija de Tienda web, justo después de Pedidos; `layout.tsx` pide el módulo. `page.tsx` → RPC `fn_libro_reclamaciones`
  (las 1000 más nuevas, cada una completa con `vence_el` y `dias_restantes`) → `lib/libro-reclamaciones-reglas.ts` (puro: lectura, estado según
  el plazo, cifras, filtro) → `components/libro-reclamaciones/LibroPantalla.tsx` (cifras que filtran, buscador, píldora de estado, `?h=<id>`
  abre la hoja) + `HojaCajon.tsx`: «Enviar respuesta» confirmado (`responder_hoja_reclamacion`, de 10 a 3000 letras, una sola vez, firmada con
  el responsable y anotada en la Actividad). La tienda (`apps/tienda`): `/libro-de-reclamaciones` (pública) → `tienda_registrar_hoja_reclamacion`;
  la constancia `/libro-de-reclamaciones/hoja/[id]?m=` → `tienda_ver_hoja_reclamacion`; `/api/libro-copias` (cron, 5 min) →
  `tienda_libro_copias_reclamar` / `tienda_libro_copia_enviada` y `tienda_libro_respuestas_reclamar` / `tienda_libro_respuesta_enviada`.
- `/tienda-web/recomendaciones` (ADR-0408, Felipe 2026-10-15; módulo **`recomendaciones`**, nace solo para el líder; migraciones
  `20261015134000` y `20261015135000`, **sin pegar en producción**): lo que los clientes le recomiendan a CAYLA desde la tienda online,
  siempre con su nombre. Tercera hija del grupo Clientes (después de Avisos); `app/(app)/clientas/layout.tsx` también la deja pasar y
  `recomendaciones/layout.tsx` pide `recomendaciones`. Son de todas las tiendas: en CAYLA Global pide elegir una sede, como Avisos.
  `page.tsx` → RPC `fn_recomendaciones` (todas, con el nombre y el enlace a la ficha; sin nombre si la ficha se anonimizó) →
  `lib/recomendaciones-reglas.ts` (puro: lectura, estados, filtros, cifras, lo que la base dice) → `components/recomendaciones/
  RecomendacionesPantalla.tsx` (cifras que filtran, buscador, píldoras de estado y tienda, `?r=<id>` abre la hoja) +
  `RecomendacionHoja.tsx`: «Marcar como leída» (`marcar_recomendacion_leida`), «Responder» (`responder_recomendacion`, de 2 a 400 letras,
  una sola vez: la misma respuesta otra vez no hace nada; otra encima, `recomendacion_ya_respondida`) y «Archivar»/«Sacar del archivo»
  (`archivar_recomendacion`, con «Deshacer»). Las tres firman con el responsable (`fn_actor_persona_id(true)`) y anotan su línea en
  Actividad (sin el texto ni el nombre). La guía de la respuesta, en `lib/recomendaciones-guia.ts`. Prueba en la base:
  `pnpm pruebas:recomendaciones-web` (con mutantes).
- `GET /api/inventario/espacio-piso` (cron semanal, lunes 08:00 UTC = 03:00 Lima, `vercel.json`; ADR-0329) → `crearClienteAdmin()` → RPC `fn_registrar_espacio_piso`
  (solo el servidor: toma la foto de hoy del espacio del piso de cada tienda con piso de venta; todo o nada e idempotente por día). Registrada en `RUTAS_DE_CRON`
  (`lib/rutas-cron.ts`); sin `CRON_SECRET` o con otra clave, 401. Si falla, esa semana queda como hueco y la pestaña Historia lo muestra como hueco, no como cero.
- `GET /api/club/conservacion` (cron diario 08:00 UTC = 03:00 Lima, `vercel.json`; ADR-0288 G-15) → `crearClienteAdmin()` →
  `fn_club_anonimizar_inactivas()`. `CRON_SECRET` lo comprueban la ruta y `proxy.ts` (`lib/rutas-cron.ts`, que también
  sirve al cron de SUNAT). Desde `20261015055000` (**sin pegar en producción**) cuenta los 3 años desde la última compra **o la última
  entrada a la cuenta web** (`cuentas_web.ultima_entrada_en`, o su creación), no toca a quien tiene un pedido web en curso, y al
  anonimizar cierra su cuenta web en la misma escritura (disparador `clientas_cuenta_web_al_anonimizar`; ver «La tienda online»).
- `GET /api/pedidos-web/avisar` (cron cada minuto, `vercel.json`; ADR-0582; **migración sin pegar en producción**) → `crearClienteAdmin()` →
  `fn_pedidos_web_push_reclamar(20)` (solo `service_role`: las fichas de la cola `pedidos_web_push_envios` que anota el disparador
  `pedidos_web_push_nuevo` de `pedidos_web`, con los teléfonos de la sede del pedido cuya cuenta todavía ve «Pedidos web» y opera esa sede)
  → `lib/push-pedidos-web.ts` (`paqueteDelPedido`, el texto «A · Directo») → `web-push` con `ERP_VAPID_*` →
  `fn_pedidos_web_push_marcar_enviado` / `fn_pedidos_web_push_quitar_aparato` (404/410). Sin las claves, 503 y la cola espera. El teléfono
  lo muestra `public/sw.js` (al tocarlo abre `/tienda-web/pedidos?pedido=<id>`); se activa en la hoja «Avisos de pedidos»
  (`components/pedidos-web/AvisosCelularHoja.tsx` → `pedidos_web_push_activar` / `pedidos_web_push_apagar` / `fn_pedidos_web_push_estado`).
- `GET /api/pedidos-web/cerrar-vencidos` (cron cada 15 minutos, `vercel.json`; ADR-0408 DECIDÍ 8, tienda online actividad 7; **sin
  pegar en producción**) → `crearClienteAdmin()` → `fn_cerrar_pedidos_web_sin_confirmar()` (solo `service_role`): lee el plazo de
  Tienda web ▸ Ajustes y cierra con él lo que nadie confirmó (`fn_cerrar_pedidos_web_vencidos` del motor). Devuelve
  `{cerrados, horas_para_confirmar}`; sin `CRON_SECRET` o con otra clave, 401. Si no corre, nada se rompe: lo vencido ya se LEE vencido.
  Desde `20261016001000` (ADR-0426, en producción) también anula lo CONFIRMADO sin ningún pago pasadas las horas de «Si no paga»
  (`fn_anular_pedidos_web_sin_pagar`, sus prendas vuelven) y devuelve además `{anulados_sin_pagar, horas_sin_pagar}`. Desde `20261224193000`
  (ADR-0776, sin pegar en producción) cada prenda que vuelve sola se declara en `retail.movimientos_automaticos` (`pedido_web_sin_pagar`).
- `GET /api/apartados/vencer` (cron diario 08:40 UTC = 03:40 Lima, `vercel.json`; ADR-0426 D4, `20261016003000`, en producción) →
  `crearClienteAdmin()` → `fn_vencer_apartados_de_todas()` (solo `service_role`): libera en todas las tiendas los apartados vencidos hace
  más de 2 días (`fn_vencer_separaciones_de`, la misma pieza que llama `fn_vencer_separaciones` al abrir la pantalla) y los apartados
  simples de Existencias con su fecha pasada; no los pedidos entre tiendas ni los web. Devuelve `{apartados_con_adelanto, apartados_simples}`.
  Desde `20261128162000` (auditoría 2026-11-28, N.º 45; sin pegar en producción) cada apartado va aislado
  (`fn_vencer_separaciones_resumen`): uno trabado no deshace la corrida; suma `{fallidas, fallidas_ids, simples_fallidos_ids}` y la ruta
  los manda a Sentry (`fallidosDelBarrido` en `lib/apartados-reglas.ts`), con respuesta 200. Desde `20261224193000` (ADR-0776, sin pegar en
  producción) cada liberación se declara en `retail.movimientos_automaticos` (`apartado_vencido`): así INV-10 no la toma por un movimiento sin autor.
- `/club/[token]` (PÚBLICA, sin sesión; `proxy.ts` deja pasar solo el prefijo `/club/`; ADR-0288 act. c) → la clienta
  confirma su publicidad desde su celular: `fn_invitacion_club` (lectura) y `confirmar_invitacion_club` (EXECUTE para
  `anon`, token de un uso que vence a los 7 días). Reglas en `lib/club-pagina-reglas.ts`.
- Cobrar ▸ club: `components/punto-de-venta/ClientaDelTicket.tsx` (caja de la clienta con el club adentro, plegada) +
  `InvitarAlClub.tsx` + `useClubDeLaClienta.ts` → `resumen_clienta_caja` (lectura, sin loader), `unirse_al_club`,
  `crear_invitacion_club`. La página de `/vender` lee `fn_club_textos_vigentes` y `ubicaciones.whatsapp_numero`. El
  ticket impreso lleva el QR del club (desde la tanda 1g, el registro de la tienda: `lib/club-qr-reglas.ts`). Reglas en
  `lib/club-caja-reglas.ts`.
- `/club/[token]` (PÚBLICA, sin sesión; `proxy.ts` deja pasar solo el prefijo `/club/`; ADR-0288 act. c) → la clienta
  confirma su publicidad desde su celular: `fn_invitacion_club` (lectura) y `confirmar_invitacion_club` (EXECUTE para
  `anon`, token de un uso que vence a los 7 días). Reglas en `lib/club-pagina-reglas.ts`.
- Cobrar ▸ club: `components/punto-de-venta/ClientaDelTicket.tsx` (caja de la clienta con el club adentro, plegada; alta
  solo con el documento) + `useClubDeLaClienta.ts` → `resumen_clienta_caja` (lectura, sin loader) + `useEsperaDelCartel.ts`
  (tanda 1g: si no es socia, «Pídele que escanee el cartel» y relee `resumen_clienta_caja` cada 3 s hasta 10 min). El
  cumpleaños (`lib/club-cumple-canje-reglas.ts`, `p_canjear_cumpleanos`) y el vale de aniversario
  (`lib/club-aniversario-canje-reglas.ts`, `p_canjear_aniversario`, tanda 1g) van a `registrar_venta`, uno por compra. La
  página de `/vender` lee `fn_club_textos_vigentes` y `ubicaciones.whatsapp_numero` para el QR del ticket impreso. Reglas
  en `lib/club-caja-reglas.ts`.
- Configuración ▸ Tiendas y caja ▸ «WhatsApp de cada tienda» → RPC `guardar_whatsapp_tienda`.

**Compras (V2, ADR-0035 — la factura del proveedor es el eje)**
- `/compras/proveedores` → `lib/proveedores.ts:getProveedores` (RPC
  `fn_proveedores`: directorio + facturas vigentes + saldo + última compra) →
  `ProveedoresPanel.tsx` → RPCs `registrar_proveedor`, `actualizar_proveedor`,
  `desactivar_proveedor`, `reactivar_proveedor`
  (`20260914150000_proveedores_administrables.sql`). Es la puerta del módulo:
  `compras.proveedor_id` es FK dura, sin proveedor no hay factura. El alta
  consulta `GET /api/padron?tipo=ruc` para traer la razón social de SUNAT;
  si el padrón no responde, se escribe a mano y se guarda igual. Nunca borra:
  `activo=false`. Candados: `proveedores_ruc_unico` y
  `proveedores_nombre_clave_unica` (sobre `fn_clave_texto`, el mismo
  normalizador de `colores`/`categorias`).
  ADR-0128: la lista abre una vista rápida (`ProveedorVistaRapida.tsx`), dibuja sus cifras en
  `ProveedoresIndicadores.tsx` y lee la serie mensual de `lib/proveedores.ts:getProveedoresSerie` (RPC
  `fn_proveedores_serie_12m`, `20260919150000_proveedores_serie_mensual.sql`; opcional: sin ella la lista
  se pinta sin tendencias). Reglas puras (siguiente paso, reparto de deuda, serie de 12 meses, resaltado)
  en `lib/proveedores-reglas.ts`; movimiento en `lib/useFlip.ts`, `lib/useContar.ts` y las clases
  `anim-cajon*`/`anim-destello-fila`/`anim-crece-*`/`trazo-*` de `globals.css`.
  ADR-0134 (datos de pago): `proveedores` suma `cci` (20 dígitos), `celular_billetera` (9 dígitos, empieza con 9,
  sin +51), `billeteras text[]` (`yape`/`plin`, 1–2; hay celular si y solo si hay app) y `titular_cuenta` (2–120), con 5
  CHECK (`proveedores_cci_formato`, `_celular_billetera_formato`, `_billeteras_validas`, `_billetera_coherente`,
  `_titular_largo`). Se escriben por **una** RPC solo-líder, `guardar_cuentas_proveedor(uuid,text,text,text[],text)`
  (reemplazo completo; `registrar_proveedor`/`actualizar_proveedor` no cambiaron de firma) y se leen por `fn_proveedores()`
  (28 columnas; las 4 al final) y `getProveedor` (ficha). `cuenta_bancaria` pasa a ser la «cuenta local»; `telefono` es el
  WhatsApp. Migración `20260919170000_proveedores_cci_y_billetera.sql` (en producción como `20260919173940`). Pantallas:
  la tarjeta compartida `CuentasProveedor.tsx` («Paga por», «Ver completos», «Copiar») la usan la ficha
  (`/compras/proveedores/[id]`, «Datos para pagar»), `PagoJuntosModal` y el pago individual; `ProveedorModal` («Cómo
  pagarle»), la lista (chip/filtro «Sin datos de pago»), `LineasPago` y `CompraFormV2` (avisos de destino). Reglas puras en
  `lib/proveedores-reglas.ts` (normalizar/enmascarar/validar, `bancoDeCci`, `sinDatosDePago`, `cuentaLocalVisible`).
  **Quién ve los datos para pagar (2026-10-13, auditoría punto 18, migración `20261013161000`; desde el 2026-10-21, migración
  `20261021200000`, también Órdenes de compra):** solo quien ve Proveedores, Por pagar, Cuentas y dinero u Órdenes de compra, o puede
  editar un proveedor (`fn_puede_ver_datos_bancarios()`). La tabla ya no entrega las seis
  columnas bancarias en una lectura directa (permiso por columna); `fn_proveedores()` las devuelve en NULL a los demás y
  `getProveedor` (ficha) las lee por la RPC `fn_proveedor_datos_bancarios(uuid)` (si la RPC no existe todavía, PGRST202, de la
  tabla como antes). Cada cambio queda en `proveedores_cambios_bancarios` (disparador): la ficha lo muestra con
  `fn_proveedor_cambios_bancarios(uuid)` → `CambiosCuentaProveedor.tsx`, y el aviso «Cuentas de proveedor que cambiaron» del
  Inicio (`lib/inicio.ts`, `lib/inicio-avisos.ts`) y del Observatorio (`lib/observatorio.ts`) lee `fn_cuentas_bancarias_cambiadas(int)`
  por `lib/proveedores.ts:getCuentasBancariasCambiadas`. Un candado estático (`lib/proveedores-columnas-bancarias.test.ts`)
  impide volver a leerlas de la tabla.
  **Varios rubros por proveedor (ADR-0213, 2026-09-25; sin pegar en producción):** `proveedores.rubro text` pasa a
  `rubros text[] not null default '{}'` con el CHECK `proveedores_rubros_limpios` (= `fn_rubros_limpios(rubros)`: sin vacíos,
  recortado, uno por `fn_clave_texto`). `registrar_proveedor`/`actualizar_proveedor` cambian `p_rubro text` por
  `p_rubros text[]` (mismo lugar, una sola firma) y `fn_proveedores()` devuelve `rubros text[]`; `registrar_proveedor_de_gasto`
  escribe `{Gastos}`. Migración `20260926110000_proveedores_varios_rubros.sql` (parche sobre la definición viva). Reglas puras
  en `lib/proveedores-reglas.ts` (`limpiarRubros`, `alternarRubro`, `agregarRubro`, `opcionesDeRubro`, `tieneRubro`,
  `rubrosConConteo`); pruebas SQL en `scripts/pruebas/proveedores_rubros.mjs`.
  **Marcas del proveedor (ADR-0142):** `lib/proveedores.ts:getMarcasPorProveedor` lee las tablas `marcas` y `marca_proveedores`
  (sin RPC ni migración) para que la lista, el detalle rápido, la ficha y el combo de `/compras/nueva` busquen y muestren al
  proveedor por su marca; es una lectura **opcional** (si falla llega `null` y todo se pinta sin marcas). Reglas puras:
  `marcasPorProveedor`, `textoBuscableProveedor`, `detalleProveedorCombo`, `marcasParaMostrar`. **No cubre** los buscadores de
  Comprobantes y Recepciones, que filtran el proveedor dentro de sus RPC (`listar_compras_operativo` y la de recepciones).
- **Registrar factura (`/compras/nueva`) se retiró el 2026-10-23** (ADR-0480 act.): la compra nace en «Mis compras». `getCatalogoMarcas`
  (`lib/marcas-datos.ts`: alta y edición de producto, conteo) sigue filtrando con `proveedoresParaPedir`.
- `/compras` (Todas las compras desde ADR-0704; antes Historial de compras), `/compras/factura/[compraId]`,
  `/compras/recibir`, `/compras/por-pagar` → `lib/compras.ts` →
  `CompraDetalle` + `CompraDetallePanel`, `RecepcionCompraFormV2` → RPCs
  `registrar_compra`, `recibir_compras`, `registrar_pagos_compra` (varios medios, todo o nada; `registrar_pago_compra` es el atajo de un medio),
  `anular_compra`, `listar_compras`, `resumen_compras`. Sub-navegación en
  `ComprasNav.tsx` (layout de `/compras`).
- **La marca primero (ADR-0644, 2026-11-11):** `/compras`, `/compras/por-pagar` y `/compras/mi-plata` suman las marcas de cada fila con
  `lib/marcas-de-compras.ts:getMarcasDeCompras` → RPC `fn_marcas_de_compras(p_compras, p_papeles)` (solo lectura; sin ella, las filas se ven como
  antes). «Compré ropa» (`components/mi-plata/RegistrarCompra.tsx`) arma la lista por marca con `marcas` + `marca_proveedores`
  (`lib/compra-rapida.ts`, `marcasConProveedores`).
- **Compras reestructurado (ADR-0704, 2026-11-26):** el menú queda en Compradores, Todas las compras, Mis compras, Plan de campaña y Proveedores,
  sin pestañas. `/compras/compradores` (módulo `fondos`) → `lib/compradores.ts:getCompradores` → RPC `fn_compradores()` (y `getCompradoresSinRonda` → `fn_compradores_sin_ronda()`, quien tiene plata sin ronda abierta) + `lib/compradores-reglas.ts`
  (puro: lectura, quién va en la lista, su frase y sus etiquetas, y las líneas del estado de cuenta por fechas) → `components/compras/CompradoresVista.tsx` + `ListaCompradores.tsx`; las rendiciones
  por aprobar, `RendicionesPorAprobar.tsx`. `/compras/compradores/[personaId]` → la misma lectura + `getRevisarCompras`, `getPlataPorConfirmar`
  y `getDatosFondos` filtrados a la persona, más el período de la URL (`tramoDeUrl`) → `DetalleComprador.tsx` con `EstadoDeCuenta.tsx` (el control de fechas de Rendimiento), `BandejaRevisar` y `CerrarRonda.tsx`
  (`lib/compradores-acciones.ts` → `cerrar_ronda_sin_movimiento`). `/compras` («Todas las compras», módulo `facturas_compra`) →
  `getTodasLasCompras` → RPC `fn_todas_las_compras(desde, hasta, persona, busqueda, limite)` → `TodasLasComprasVista.tsx` + `BuscadorCompras.tsx`.
  Arriba, si falta (ADR-0752, 2026-12-22): lo recibido sin saberse de quién → `lib/llegadas-por-confirmar.ts` → RPC `fn_llegadas_por_confirmar` →
  `LlegadasPorConfirmar.tsx` (aviso y hoja), que guarda con `corregir_proveedor_de_marca`.
  `/compras/fondos` redirige a Compradores; `/compras/por-pagar` sigue, fuera del menú, con su vuelta a Todas las compras.
- **Compras simple (ADR-0480, 2026-10-22, en construcción):** el menú de Compras queda en cuatro entradas (ADR-0504; eran seis): Plan de campaña,
  `/compras/mi-plata` («Mis compras», antes «Mi plata para compras»; módulo `ordenes_compra` reusado: sus ~40 funciones de permiso no cambian), Proveedores e Historial
  de compras (con `/compras/fondos`, «Revisar compras», módulo `fondos`, y Por pagar como pestañas). `/compras/ordenes` sigue en el código sin entrada en el menú.
  Actividad 2: `/compras/mi-plata` → `lib/mi-plata.ts` (`fn_mi_plata_compras`) + `lib/mi-plata-reglas.ts` (puro: lectura, cifras, qué falta,
  la cuenta sugerida) + `components/mi-plata/AnotarPlata.tsx` (`anotar_plata_compras`, la foto al depósito `retail-gastos-viaje/plata/`);
  `/compras/fondos` suma `getPlataPorConfirmar` (`fn_plata_por_confirmar`, vouchers firmados) + `components/mi-plata/PlataPorConfirmar.tsx`
  (`confirmar_plata_compras`). Tabla `fondo_plata_anotada`.
  Actividad 3: `/compras/mi-plata/compra` → `lib/compra-rapida.ts` (`fn_proveedores_para_comprar`, categorías, `getDestinosOrden`,
  `getMiPlata`) + `lib/compra-rapida-reglas.ts` (puro) + `components/mi-plata/RegistrarCompra.tsx` (`fn_habituales_proveedor` al elegir el
  proveedor; `registrar_compra_rapida`, la foto a `retail-gastos-viaje/papeles/`). Tabla `compra_papeles`; columnas `ordenes_compra.papel_id`
  y `orden_compra_items.producto_id`.
  Actividad 4 (sin migración): la misma pantalla suma «Algo nuevo de este proveedor» (categorías con `prefijo`/`familia` y `marcas` leídas
  en `lib/compra-rapida.ts`; la línea va sin `producto_id`) y «Nuevo proveedor», que reusa `components/ordenes-compra/RegistrarProveedorOrden.tsx`
  (`registrar_proveedor_de_orden`).
  Actividad 5 (migración `20261023114000`): `/compras/mi-plata` suma tres hojas en `components/mi-plata/`: «Gasté en otra cosa»
  (`AnotarGasto.tsx` → `registrar_gasto_rapido`, foto en `gastos/`), «Mandar a la tienda» (`MandarATienda.tsx` → `mandar_compras_a_tienda`,
  que arma las líneas pendientes de esa tienda y llama a `crear_envio`; `despachos.bultos`) y «Terminé de comprar hoy» (`TerminarDia.tsx` →
  `terminar_dia_compras`). `fn_mi_plata_compras` lee también `gastos`, `por_mandar` y `hoy`; `fn_mi_plata_tiene` es la única cuenta de lo
  que tiene. `?mandar=1` (desde «Listo» de la compra) abre «Mandar a la tienda».
  **Compras por bolsa (ADR-0721, 2026-11-28; migraciones `20261128171000`, `20261128172000` y `20261128173000`, en producción desde el 2026-11-28):**
  `/compras/mi-plata/bolsa` (reemplaza a `/compras/mi-plata/compra` en la mesa de la ronda) → `lib/compra-rapida.ts` (mismas lecturas) +
  `lib/compra-bolsas-reglas.ts` (puro: reparto entre tiendas y lo que va a la base) + `lib/compra-bolsas-acciones.ts` + **la mesa de Mis compras**
  (ADR-0782, 2026-12-29): `components/mi-plata/mesa/MesaDeCompras.tsx` (`apuntar_bolsas`: el papel de siempre y una bolsa por tienda con su sticker), con
  lo anotado en la ronda al lado (`ListaDeLaMesa`), la compra a medias guardada en la pestaña (`useBorrador.ts`), la recién anotada (`CompraHecha`) y una ya
  anotada (`VerCompra`, `?compra=<id>`); sus reglas, en `lib/mis-compras-mesa-reglas.ts`. Tabla `compra_bolsas`
  (solo por funciones; `fn_bolsas_del_papel`, que `fn_mi_plata_compras` suma a cada compra). «Mandar a la tienda» lleva las bolsas por salir
  (`mandar_compras_a_tienda`: un fardo de solo bolsas nace en `despachos_sin_aviso`), y `fn_mi_plata_compras.por_mandar`, `fn_envio_resultado`,
  `fn_mis_envios` y `fn_envios_por_recibir` (Recibir: `bolsas`, `stickers`, prendas, marcas y proveedores del fardo) las cuentan.
  **El día de la compra (2026-12-14, migración `20261215000000`):** `registrar_compra_rapida` y `apuntar_bolsas` aceptan `p_fecha date`
  (sin él, hoy; nunca futura, de más de un año, en un mes cerrado ni antes de la fecha desde la que se cuenta el fondo). De ahí salen la
  `fecha` del papel, la `fecha_emision` de su compra, el IGV y la fecha del pago; después solo se cambia al corregir una compra por bolsa. Lo preguntan las dos pantallas con
  `components/mi-plata/DiaDelPapel.tsx` + `lib/fecha-del-papel-reglas.ts`, y la lista dice «Del dd/mm» si no es el día en que se anotó.
  ADR-0559 (2026-10-28, sin migración): con la ronda abierta, `/compras/mi-plata` se coloca en `components/mi-plata/MesaDeLaRonda.tsx` (camino · plata y
  acciones · `TablaDeLaRonda`/`ListaDelDia` y `ParaMandar` · `TerminarDia` como franja · `RondasAnteriores` en tarjetas); `lib/mi-plata-reglas.ts` suma
  `usoDeLaPlata` y `totalesDeLaLista`, y `lib/mis-envios-reglas.ts`, `avanceDeEnvios`. La hoja «Mandar a la tienda» se abre con `EVENTO_MANDAR`.
  Actividad 6 (migración `20261023121000`): `/recibir/envio/[id]` muestra los papeles de lo comprado desde el celular
  (`components/recepcion-conteo/PapelesDeLaCompra.tsx`; `fn_envio_detalle` → `papeles`, foto firmada en `lib/recepcion-envio.ts`) y
  la prenda que eligió la compradora viaja en cada línea (`lineas[].producto`), pero el atajo «Son estas» de `SepararPrendas` se retiró el 2026-10-26 (ADR-0480): quien cuenta separa buscando la prenda.
  Actividad 7 (migración `20261023143000`): `/compras/fondos` suma `lib/revisar-compras.ts` (`fn_revisar_compras`, fotos de `papeles/`
  firmadas) + `lib/revisar-compras-reglas.ts` (puro: lectura, si cuadra, qué falta) + `components/mi-plata/PapelesPorCompletar.tsx`
  (`completar_papel_compra`: el comprobante pagado desde el fondo de quien compró; tabla `compra_item_recibido_antes`) y
  `CierresPorRecibir.tsx` (`recibir_cierre_compras` → `devolver_fondo` o `entregar_fondo`) y `GastosPorRevisar.tsx`
  (`revisar_gasto_compra` → `registrar_gasto_viaje`, fotos de `gastos/` firmadas).
  Corregir una compra (ADR-0561, migración `20261029012000`): el detalle de una compra pendiente (`ListaDelDia.tsx`) abre
  `components/mi-plata/HojaCorregirCompra.tsx` (prendas → formulario → «Papel y pago» → «Revisa lo que cambias») →
  `lib/corregir-compra-acciones.ts` (`fn_compra_para_corregir`, `corregir_compra_rapida`, firma `compra_corregir`) + `lib/corregir-compra-reglas.ts`
  (puro). El rastro (`compra_correcciones`, `fn_compra_correcciones`) se ve en `CorreccionesDeCompra.tsx`, en ese detalle y en el de `PapelesPorCompletar.tsx`.
  **Corregir una compra por bolsa (ADR-0782, migración `20261230022000`, en producción desde el 2026-12-30):** `VerCompra.tsx` abre el mismo `FormularioDeCompra.tsx`
  con `corrige` → `lib/corregir-bolsas-acciones.ts` (`fn_compra_para_corregir` suma `bolsas` y `huella`; `corregir_compra_por_bolsas`, firma `compra_corregir`) +
  `lib/corregir-bolsas-reglas.ts` (puro). El rastro, en `mesa/QueSeCorrigio.tsx`. `fn_mi_plata_compras` avisa con `corrige_bolsas` si la base ya lo sabe hacer (sin
  eso, el botón no sale) y entrega la ronda abierta completa. Anular un envío devuelve sus bolsas a «Falta mandar» (`trg_despacho_anulado_suelta_bolsas`,
  `compra_bolsas.despachos_anulados`).
  Corregir un gasto de «otra cosa» (ADR-0572, migración `20261029171000`): el detalle de una fila de gasto pendiente (`DetalleDeFila.tsx`) abre
  `components/mi-plata/HojaCorregirGasto.tsx` (los campos de «Gasté en otra cosa», que son la pieza `CamposDelGasto.tsx`, con lo anotado puesto) →
  `lib/corregir-gasto-acciones.ts` (`fn_gasto_para_corregir`, `corregir_gasto_rapido`, firma `gasto_corregir`) + `lib/corregir-gasto-reglas.ts` (puro). Solo con el gasto `por_completar`
  y su ronda abierta (una cerrada se reabre antes, ADR-0569). El rastro (`compra_gasto_correcciones`, `fn_gasto_correcciones`) se ve con `CorreccionesDeCompra gastoId`.
  «Por definir» (ADR-0660, migración `20261113211000`): «Algo nuevo» (`HojaPrenda.tsx`) anota la categoría «Por definir» y el precio «A la espera de precio
  sugerido» (`lineasParaBase` manda `categoria_por_definir` / `precio_por_definir` a `registrar_compra_rapida`). La sección y la hoja «Definir»
  (`components/mi-plata/PorDefinir.tsx`, en `/compras/fondos` y `/compras/mi-plata`) leen `fn_compras_por_definir` (`lib/por-definir.ts`) y guardan con
  `definir_prenda_de_compra` (firma `compra_definir`); reglas puras en `lib/por-definir-reglas.ts`. «Te toca» suma `porDefinir` (`lib/inicio.ts` →
  `lib/inicio-avisos.ts`). En Recibir la línea llega con `CATEGORIA_POR_DEFINIR` (`lib/recepcion-envio-reglas.ts`) y se define con `corregir_linea_al_contar`.
  **Anotar por otra persona (ADR-0741, migración `20261213182000`, todavía NO en producción):** un Propietario elige a alguien en el encabezado de
  `/compras/mi-plata` (`components/mi-plata/PorOtra.tsx`; `lib/por-otra-persona.ts` → `fn_por_quien_anotar`, `fn_anotaciones_por_otra_persona`; cookie de 2 h,
  `lib/por-otra-persona-reglas.ts`) y las cinco pantallas de Mis compras leen y guardan con el encabezado `x-por-cuenta-de` (`firmaOmitida(clave, personaId)`).
  La base lo honra solo en `retail.funciones_por_otra_persona` (`fn_por_cuenta_de`); la plata entra ya confirmada con `anotar_plata_por_otra_persona`. La lista
  de Propietarios: `components/colaboradores/Propietarios.tsx` → `lib/propietarios.ts` (`fn_propietarios`, `agregar_propietario`, `quitar_propietario`).
- ~~**Notas de crédito**~~ (retirada el 2026-10-22, ADR-0480: la pantalla, sus modales y `lib/notas-credito*.ts` se borraron;
  `/compras/notas-credito` redirige a `/compras`; las tablas y RPC de abajo siguen en la base). Lo que era (2026-09-19, ADR-0142): `/compras/notas-credito` (quien tiene Notas de crédito: ADR-0161 y ADR-0387; nació solo del líder) → `lib/notas-credito.ts`
  (lectura) + `lib/notas-credito-reglas.ts` (puro: urgencia a 14 días, FIFO para deducir «Aplicada», las tres
  partes del dinero, filtros y buscador) → `NotasCreditoPanel` (+ `NotaCreditoVistaRapida`, `NotaCreditoDetalle`,
  `RegistrarNotaCreditoModal`) → RPC `notas_credito_tablero()` (notas + notas pendientes en una llamada),
  `fn_facturas_para_nota_credito()` (busca la factura de origen por documento, proveedor y **monto**; `listar_compras`
  no busca por monto) y `registrar_nota_credito_compra` con `p_destino`: `'a_favor'` (por defecto) o `'reembolso'`,
  que escribe la nota y la devolución del sobrante en UNA transacción. Tablas: `compra_notas_credito`,
  `compra_item_cierres`, `proveedor_creditos` (libro del saldo a favor, append-only) y `compra_adjuntos.nota_credito_id`.
  **Recepción ya no registra notas** (ADR-0142): solo avisa con un chip al módulo; `recibir_envio` sigue aceptando
  `p_notas_credito` pero la pantalla lo manda vacío.
  Rediseño (2026-10-23, sin migración; maqueta `docs/maquetas/compras-formidable-2026-10/`): `/compras/mi-plata` suma `Billetera.tsx`,
  `AccionDelDia.tsx` y `ListaDelDia.tsx` (`movimientosDeLaCompradora`); «Compré ropa» abre `HojaPrenda.tsx` por prenda (`camposPrenda`,
  `lineaDeBorrador` en `lib/compra-rapida-reglas.ts`) y comparte `TarjetaFoto.tsx` con las hojas de Mi plata; `/compras/fondos` es una bandeja
  (`BandejaRevisar.tsx` + `PanelDetalle.tsx`; filas en `lib/revisar-compras-reglas.ts`) y sus cuatro detalles (`DetallePlata`, `DetallePapel`,
  `DetalleGasto`, `DetalleCierre`) son las hojas de antes; `/recibir/envio/[id]` suma la tarjeta «¿Son estas?» (`PreguntaDeLaCompra.tsx`, **quitada el 2026-10-26**: ADR-0480, «Actualización 2026-10-26»; hoy
  `lib/recibir-papel-reglas.ts` solo guarda `siguienteAnotada`) y `PapelesDeLaCompra.tsx` pasa a columna fija con la foto en grande. En el mismo PR, tres migraciones: la foto del papel opcional
  (`20261023180000`); pagar ahora o después y con qué (`20261023181000`: `registrar_compra_rapida` con `p_pagado`/`p_medio`, `compra_papeles.pagado`
  y `medio_pago`, lo que falta queda a crédito al completar); y la **ronda de compras** (`20261023183000`: `compra_rondas`, serie RC; RPC
  `abrir_ronda_compras` desde `AbrirRonda.tsx` vía `lib/mi-plata-acciones.ts`; `terminar_dia_compras` cierra la ronda; `fn_ronda_compras_de` dentro de
  `fn_mi_plata_compras`; `ronda_id` en papeles, gastos, plata anotada y cierres). El 2026-10-29 `reabrir_ronda_compras` (`20261029150000`, ADR-0569; `reabrirRonda` en `lib/mi-plata-acciones.ts`, botón en `AbrirRonda.tsx`, regla
  `puedeReabrirLaRonda`) vuelve a abrir la última ronda cerrada mientras Compras no recibió su cierre; el cierre se archiva en `compra_cierres_reabiertos`.
  El 2026-10-24 «Algo nuevo» también se reparte entre tiendas y su marca se puede escribir con «+» (`HojaPrenda.tsx`); la marca escrita se crea al
  guardar con la RPC `registrar_marca_de_compra` (`20261024214000`, vía `registrarMarcaDeCompra` de `lib/compra-rapida-acciones.ts`), unida al proveedor.
  **Mis envíos, el banco de la plata y la pantalla en tres columnas (2026-10-26/27, sin cambio de módulo):**
  - **Desde ADR-0782 (2026-12-29)** `/envios` y `/rondas` solo redirigen a su pestaña de Mis compras (`?ver=envios`, `?ver=rondas`): la portada es
    `PortadaDeMisCompras.tsx` (dos placas, `PlacasDeMisCompras.tsx`, y una lista con pestañas, `ListaDeMisCompras.tsx`; reglas en
    `lib/mis-compras-portada-reglas.ts` y `lib/mis-compras-lista-reglas.ts`). Lo de abajo cuenta cómo nació cada una.
  - **Mis envíos** (`/compras/mi-plata/envios`, solo lectura): los paquetes que mandó quien compra, con su código (`ENV-000118`) y agrupados por ronda.
  - **Historial de rondas** (`/compras/mi-plata/rondas`, solo lectura; Felipe 2026-11-30): las rondas cerradas y lo anotado sin ronda (`historialDeLaCompradora` → `HistorialDeRondas` de `components/mi-plata/ListaDelDia.tsx`). Desde la cabecera de Mis compras con la ronda abierta, a la izquierda de Mis envíos.
    `lib/mi-plata.ts:getMisEnvios` → RPC `fn_mis_envios()` (`20261026174000`) → `lib/mis-envios-reglas.ts` (puro: lectura, `enviosDeLaRonda`,
    `rondasConEnvios`, `codigosPorCompra`, buscador y filtros «Sin recibir / Recibidos», resumen y estado de cada envío) → `components/mi-plata/MisEnvios.tsx`
    (pestañas «Esta ronda» / «Rondas anteriores», `TablaEnvios.tsx` y `FilaEnvio.tsx`, el detalle en `HojaEnvio.tsx` —hoja en celular, cajón en escritorio— con
    `CodigoDeEnvio.tsx`: copiar el código y compartirlo por WhatsApp). «Mandar a la tienda» (`MandarATienda.tsx`) muestra ese mismo código al salir el envío
    y `ParaMandar.tsx` (la tarjeta «Para mandar», que reemplazó a `EnviosDeLaRonda.tsx`, ADR-0559) lo trae a Mis compras. Si la lectura falla la pantalla lo dice; Mis compras sigue sin los envíos (principio 9).
  - **El banco de la plata anotada:** en una transferencia, «Me dieron plata» pregunta de qué banco salió. `fn_bancos_para_plata_compras()` (`20261026170000`;
    `getBancosParaPlata` en `lib/mi-plata.ts`, `leerBancosDePlata`) llena el combo y la columna `fondo_plata_anotada.cuenta_indicada_id` (`20261026165000`, solo
    con `medio = 'transferencia'`) guarda la indicación; la cuenta de verdad la elige Compras al confirmar (`PlataPorConfirmar.tsx` muestra el banco que indicó; no mueve plata). Sin bancos
    o sin migración, la hoja no pregunta y se anota igual.
  - **La cuenta de la devolución (ADR-0571, `20261029165000` + `20261029170000`, NO en producción):** al cerrar la ronda con «Lo devuelvo», `TerminarDia.tsx` pregunta «¿A qué cuenta de CAYLA lo devuelves?»
    con `fn_cuentas_para_devolver_compras()` (`getCuentasParaDevolver` en `lib/mi-plata.ts`, `leerCuentasParaDevolver`; solo bancos y cajas fuertes). `terminar_dia_compras(p_decision, p_cuenta_indicada_id)` la guarda en
    `compra_cierres.cuenta_indicada_id` (indicación, no mueve plata); `fn_revisar_compras()` la trae y `CierresPorRecibir.tsx` la deja elegida al recibir (Compras la cambia). «Reabrir» vive en `ReabrirRonda.tsx`, dentro de `UltimaRonda.tsx`.
  - **Pantalla de escritorio en tres columnas** (`app/(app)/compras/mi-plata/page.tsx`; maqueta `docs/maquetas/mis-compras-envios-pc-2026-10/`): con la ronda abierta,
    «tu plata y lo que haces» (camino, billetera, acciones, «Cerrar mi ronda» debajo) · «Manda» (falta mandar y los envíos de la ronda) · el registro de la ronda y las
    anteriores. En el celular es una sola columna en el mismo orden del DOM.
  - **«Tu última ronda»** (2026-10-27): sin ronda abierta, la columna del registro abre con cómo terminó la última (`UltimaRonda.tsx`: lo que salió de su plata,
    cómo cerró, sus envíos y «Ver lo que anoté» en una hoja `HojaDeRonda` de `ListaDelDia.tsx`) en vez de un «Antes de abrir tu ronda 0»; el resto del historial
    se ve de una vez. El armado de los datos es `ultimaRondaDelHistorial` de `lib/mi-plata-reglas.ts`.
  - **Principio 9 en la lectura:** `leerMiPlata` devuelve `null` (la pantalla dice «No se pudo leer tu plata») si faltan `saldo` o `por_confirmar`, o —con una base
    que ya manda `ronda`— `compras_por_completar` o `gastos_por_completar`: «tienes» no se arma con ceros inventados. Los topes de la base (venta de una prenda hasta
    S/ 5 000, plata y papel hasta S/ 1 000 000, un gasto hasta S/ 100 000) se dicen en el campo (`leerPrecioVenta`, `problemaDeMonto(…, maximo)`).
- **Recibir mercadería: «Llegó mercadería» (ADR-0330, 2026-10-04)** — `/recibir` abre en la puerta única: `LlegoMercaderia.tsx`
  (lógica pura en `lib/llegada-reglas.ts`, con prueba) → RPC `recibir_lote` sin cambios (entra al almacén de la sede de la
  cabecera, token y cola sin conexión). Lee en el servidor el catálogo, los proveedores con sus marcas (`getMarcasPorProveedor`),
  las facturas que le faltan a la sede (`listarPorRecibir` con la sede: si el proveedor elegido tiene, pregunta «¿Viene con su
  factura?» y lleva a `?vista=factura&compra=`) y lo recibido los últimos 7 días (`getRecepcionesRecientes` con `ubicacionId` y
  `desde`: «Llegó esta semana» y el aviso de la misma caja dos veces). Sin pestañas: `?vista=factura` (también `?compra=` y
  `?prov=`) es la recepción contra factura de abajo, y `?vista=recibidas` el historial (sin factura + contra factura); las dos
  vuelven con «← Llegó mercadería». La sede es la de la cabecera (se quitó «Recibiendo en» / `?ubicacion=`).
- **Recibir contra factura** (2026-09-18, ADR-0113; desde ADR-0330 es `/recibir?vista=factura`): `/recibir` (NO bajo `/compras`, que es solo
  líder; `/compras/recibir` redirige) → `lib/envio.ts` (solo `getEnviosDeLotes`) +
  `lib/envio-reglas.ts` (reglas puras: bloques por comprobante, totales, escaneo, el pedido a la RPC, y `trasladosHaciaAca`) →
  `RecepcionEnvio` + `KpisRecibir` (+ `ResumenPrevioEnvio`, `EnvioRecibido`, `RecepcionesCompraLista` con
  `RecepcionVistaRapida`, y desde ADR-0129 el diseño por ancho del panel) → RPC atómica e idempotente `recibir_envio` (llama a `recibir_compras` una
  vez por proveedor, `cerrar_linea_compra` y `registrar_nota_credito_compra`, esto último ya sin uso desde ADR-0142).
  **Recibir mercadería es de proveedores; los traslados entre sedes se reciben en Traslados** (ADR-0299, 2026-10-01): `recibir_envio` rechaza
  `p_traslados` no vacío antes de escribir nada, y la pantalla solo avisa (`AvisoTrasladosEnCamino`, leyendo `getTrasladosEnCurso` de
  `lib/traslados.ts`, tolerante a fallo) que hay traslados en camino hacia la sede y lleva a `/inventario/traslados`. La tabla
  `envio_traslados` queda como historia (0 filas); nada nuevo escribe en ella.
  **«Por regularizar» / Ventas sin registrar** (ADR-0179; desde ADR-0330 en `/inventario/por-regularizar`, ver Inventario V2) → `lib/por-regularizar.ts` (lectura de
  `prendas_por_regularizar` + `fn_nombres_personas`; el líder ve todas sus sedes) + `lib/por-regularizar-reglas.ts`
  (vencida a los `DIAS_PARA_VENCER` = 2 días, tipo de diferencia, cifras del mes) → `PorRegularizarLista.tsx` → RPC
  `regularizar_prenda(p_id, p_variante_id, p_forma)`: `ya_registrada` = salida 1 de lo DISPONIBLE (ni Cuarentena ni apartadas; piso, si no almacén);
  `llego_nueva` = entrada `ingreso_regularizado` + salida; la salida lleva motivo `venta` y el `venta_item_id`, la
  línea pasa a la variante real y a su costo, y guarda `diferencia` = cobrado − oficial. Desde `20261004204000` (ADR-0328, en
  producción desde el 2026-10-05; en el repo desde el rescate de #788): pide quién firma (`responsable_requerido`), nadie
  regulariza su propia venta salvo el líder firmando él mismo (`regularizar_propia_venta`) y una prenda sin ningún movimiento en
  la sede no se regulariza (`fn_exigir_prenda_cargada_en_sede`, con la salida que siga abierta: cargarla o «Encontré prendas»).
  `contarVencidas` alimenta la
  cola «Prendas por regularizar» del inicio del líder (`avisosInicio`, ADR-0225). Tablas `envios` (una guía; agrupa un lote por proveedor vía
  `lotes.envio_id`), `envio_extras` (fuera de comprobante: proveedor + regalo) y `envio_traslados`. Cuenta
  cualquier colaborador de la sede. **Quien no es líder no recibe montos, y eso lo hace cumplir la base** (ADR-0126):
  `lib/compras.ts` le pide los comprobantes y las líneas a `listar_compras_operativo` / `lineas_compra_operativo`
  (`security definer`, candado de sede, lista de permitidos: ni una columna de dinero) y no a `listar_compras` ni a la
  vista `compra_items_resumen`; las tablas `compras`, `compra_items`, `compra_pagos`, `compra_adjuntos` y
  `compra_notas_credito`, y el bucket `retail-compras-adjuntos`, solo las lee `fn_puede_ver_dinero_de_compras()` (hoy: el
  líder); las cinco funciones de dinero (`resumen_compras`, `resumen_compras_extra`, `deuda_por_vencimiento`,
  `salidas_caja_30d`, `por_pagar_tramos`) abren con `fn_exige_dinero_de_compras` y fallan `42501` para un integrante.
  `fn_aplicar_candado_de_dinero()` se los pone (o se los devuelve tras otra migración). La página además tacha los
  montos en el servidor como segunda línea (`comprobanteSinMontos`). «Recibidas» (`?vista=recibidas`) agrupa las filas
  de un envío de 2+ proveedores bajo una cabecera (`agruparPorEnvio`, `getEnviosDeLotes` lee `lotes.envio_id`).
- **El comprobante de una orden** (ADR-0362, fase 2, 2026-10-12; migraciones `20261012205000`, `20261012210000` y `20261012211000`, **en
  producción desde el 2026-10-12**): `/compras/ordenes/comprobante/[id]` → `components/ordenes-compra/RegistrarComprobanteOrden.tsx` +
  `lib/comprobante-orden-reglas.ts` (puro: precarga, centavos, totales, avisos) → RPC `registrar_comprobante_orden` (solo el módulo
  Órdenes de compra; boleta, nota o factura con IGV; crédito o contado a nombre de la empresa; devuelve los avisos de «de más» y «fuera de
  la orden»). La orden abierta (`DetalleOrdenCompra`, `ComprobantesDeOrden`) lee de `fn_orden_compra_detalle` `facturado`, `pendiente`,
  `comprobantes` y `papel`, y anula con `anular_compra` (también con Órdenes de compra si el comprobante sale de una orden).
  `compra_items` acepta líneas sin prenda (`categoria_id` + `marca_id`, `orden_compra_item_id`, `precio_venta_sugerido`); Recibir no
  las ofrece (`lineas_compra_operativo`, `listar_compras_operativo`, `resumen_recepciones`) y `recibir_compras`, `recibir_envio` y
  `cerrar_linea_compra` las rechazan. El papel es único entre los vigentes por proveedor, tipo, serie y número sin ceros a la izquierda (`compras_comprobante_clave_vigente_unico` y `compra_papeles_comprobante_unico`, con la clave de `fn_numero_comprobante_clave`; auditoría 2026-11-28). **«Sin comprobante»**
  (decisión 50, migración `20261012235000`, **sin pegar**): cuarto tipo, sin serie ni número (la base pone `SC` + la secuencia
  `compras_sin_comprobante_seq`), sin IGV; en la web, `pidePapel`/`palabrasDelTipo` y, a 375 px, el tipo en un desplegable.
- **Nueva orden de compra: prefiltro, registrar proveedor y «Cómo pagarle»** (ADR-0362, actualización 2026-10-21; migraciones `20261021200000`,
  `201000` y `202000`, **sin pegar**): `lib/ordenes-compra.ts` `getDatosNuevaOrden` suma `fn_proveedor_categorias` (lectura; UNA fila por proveedor con sus categorías en un arreglo,
  derivadas de sus productos, las marcas de un solo proveedor, sus órdenes generadas y sus comprobantes vigentes) → `lib/orden-compra-prefiltro.ts` (puro: `afinidadDe`, `prefiltrar`,
  `lineaNoCalza`) → `NuevaOrdenCompra.tsx`, con la fila «Ver todas (N)» (`ampliar`) de `ComboBuscable`. «+ Registrar proveedor» →
  `RegistrarProveedorOrden.tsx` + `lib/proveedor-de-orden-reglas.ts` (puro) → RPC `registrar_proveedor_de_orden` (módulo Órdenes de compra; con la cuenta de una persona firma `proveedor_de_orden`, desde una terminal se elige quién).
  «Cómo pagarle» → `ComoPagarle.tsx` → `ProveedorElegido` → `fn_proveedor_datos_bancarios` (que ahora lee también quien tiene Órdenes de compra).
- **Enviar una orden a una sede** (ADR-0362, fase 3, 2026-10-12; migraciones `20261012225000` y `20261012230000`, **sin pegar**):
  `/compras/ordenes/envio/[id]` → `components/ordenes-compra/EnviarOrdenASede.tsx` + `lib/envio-orden-reglas.ts` (puro: precarga de lo por
  enviar, validación espejo, `p_lineas`) → RPC `crear_envio` (tablas `despachos` y `despacho_items`: una guía, una sede, `ENV-000001`,
  precio neto congelado; tope diferido «≤ máx(pedido, facturado)»; no mueve stock). La orden abierta lista sus envíos
  (`EnviosDeOrden.tsx`, `anular_envio` solo en camino) y su detalle suma `enviado`, `por_enviar`, `envios` y `deuda_de`
  (`fn_orden_compra_gestora`, decisión 46: la deuda es de la sede de quien hizo la orden). La lista gana la píldora «Por enviar»
  (`fn_ordenes_compra_por_enviar`). Para la recepción (fase 4): `fn_envios_por_abrir(sede)` y `fn_envio_detalle(id)`.
- **Recibir un envío de orden de compra en la sede** (ADR-0362, fase 4, 2026-10-12; migraciones `20261013001000` y `20261013002000`,
  **sin pegar**): `/recibir` suma la tarjeta `components/recepcion-envio/EnviosParaRecibir.tsx` (`fn_envios_por_recibir`,
  `fn_ordenes_directas_por_recibir`; «Recibir sin guía» → `recibir_orden_sin_envio`). `/recibir/envio/[id]` → `lib/recepcion-envio.ts`
  (`fn_envio_detalle`) → `components/recepcion-envio/RecibirEnvio.tsx` (estados) + `FormularioRecepcion`, `HojaPrenda` y
  `ElegirPrendaExistente` (`fn_prendas_para_recibir`) → `lib/recepcion-envio-acciones.ts`: `abrir_despacho`,
  `preparar_prenda_al_recibir` (alta al recibir: `crear_producto_con_variantes` con `retail.alta_al_recibir`) y `recibir_despacho`
  (lote por proveedor con `lotes.despacho_id`, `despacho_recibidos`, `despacho_diferencias`, cuarentena + `prendas_danadas`). Lógica
  pura en `lib/recepcion-envio-reglas.ts`. El precio (ADR-0700, act. 2026-11-29): la prenda nueva mide con las casillas de su línea
  (`fn_envio_detalle` trae `rasgos` y `precio_visto_afuera`); la que ya existe, con las suyas, que `lib/rasgos-de-prendas-cliente.ts` lee
  en tandas con `fn_rasgos_de_productos` (`useRasgosDePrendas`, en `PrecioDePrenda`, `PrendaConCombinaciones` y `CerrarEnvio`).
- **Recibir contando primero** (ADR-0393, 2026-10-13; migraciones `20261013170000`–`183000`, **sin pegar**): con esas funciones en la
  base, `/recibir/envio/[id]` cambia de cara (si faltan, sigue la de la fase 4): `lib/recepcion-conteo.ts` (`fn_envio_conteos`) →
  `components/recepcion-conteo/RecibirContando.tsx` (¿Qué llegó? → Contar → Cerrar → cerrado) + `ContarEnvio`, `SepararPrendas`,
  `HojaTallas`, `AgregarFueraDeGuia`, `CerrarEnvio`, `EnvioCerrado`, `HacerAhora` y `ReabrirEnvio` → `lib/recepcion-conteo-acciones.ts`:
  `cambiar_linea_de_pendiente` (lo contado como nuevo pasa a su categoría y su marca de verdad, con el envío cerrado; `cambiar_categoria_de_pendiente` queda solo para la web anterior), `corregir_linea_al_contar` (lo mismo mientras se cuenta: el lápiz de la tarjeta de un modelo «por crear» de la compra corrige la categoría y la marca de su línea, `CorregirCategoriaModelo.tsx`, 20261112162000), `mover_modelo_al_contar` (el lápiz de un modelo agregado al contar cambia su categoría o su marca: la base lo pasa, con lo contado, a la línea de esa categoría y esa marca en UNA transacción, y pedirlo dos veces no lo mueve dos veces; `EditarModelo.tsx`, `lib/recepcion-conteo-acciones.ts`, 20261221224000), `guardar_conteo_envio` (con `x-espera: no`; la pestaña recuerda lo que guardó en `lib/recepcion-conteo-memoria.ts`: al volver con «atrás» la pantalla arranca de ahí y, si lo que dibuja es una copia guardada por el router —la página manda un `carga` nuevo en cada lectura—, la pide de nuevo sin loader, ADR-0393 act. 2026-11-11), `fn_costos_de_hoy` (lo que cuesta hoy cada combinación; quien ve el dinero de Compras o quien recibe, 20261107194000), `poner_proveedor_de_marca` (sin aviso: el proveedor de todo lo de una marca, «De quién llegó»), `registrar_proveedor_de_recepcion` y `registrar_marca_de_recepcion` (ADR-0635: el proveedor y la marca que no están, con solo el módulo Recibir; `lib/recepcion-altas-acciones.ts`, hojas `ProveedorNuevoRecepcion.tsx` y `MarcaNuevaRecepcion.tsx`), `fn_combinaciones_quitables` y `quitar_combinaciones_al_recibir` (la talla o el color agregado por error en el envío), `llevar_al_stock_ahora` y `corregir_salida` (una tanda sin cerrar el envío, ADR-0608; `components/recepcion-conteo/LlevarAlStock.tsx`), `fn_salidas_del_envio`, `fn_envios_a_medias` (Te toca y Recibir), `fn_parecidas_para_recibir`, `corregir_proveedor_envio`, `cerrar_conteo_envio`, `resolver_pendiente_envio`, `reabrir_envio` y
  `abrir_envio_sin_aviso`. `/recibir` cambia «Llegó mercadería» por `LlegoSinAviso.tsx` y suma `PendientesDeRecibir.tsx`
  (`fn_recepcion_pendientes`, el mismo número que el aviso «Recibido por terminar» del Inicio y el de Catálogo ▸ Productos). Lógica pura
  en `lib/recepcion-conteo-reglas.ts`; reusa la matriz, `HojaPrenda` y `ElegirPrendaExistente` de la fase 4.
  **2026-12-22 (ADR-0752, migración `20261222195000`, en producción):** `fn_envio_conteos` trae `sugeridos` (`fn_proveedor_sugerido_en_envio`): al cerrar un envío sin aviso, el
  proveedor de cada marca viene puesto y `CerrarEnvio.tsx` lo guarda al tocar «Cerrar»; lo sin marca cierra «Por confirmar».
  **ADR-0737 (2026-12-07; migraciones `20261207224000` y `20261207225000`, sin pegar):** el costo escrito al crear la prenda va al envío con
  `anotar_costo_al_recibir` (`anotarCosto`, `lib/recepcion-conteo-acciones.ts`; lo llama `RecibirContando`), y sus fotos con
  `anotar_fotos_al_recibir` (`anotarFotosAlRecibir`, `lib/recepcion-envio-acciones.ts`, desde `HojaPrenda`); quién puede guardarlas lo dice
  `fn_puede_guardar_fotos_al_recibir`. Sin las funciones en la base, la web hace lo de antes (`esFuncionAusente`). La foto que se toma al contar
  vive en `components/recepcion-conteo/useFotosDelConteo.ts`, guardada en el aparato hasta crear la prenda (`lib/fotos-del-conteo-aparato.ts`,
  IndexedDB), y en «Crear la prenda» se ve en grande arriba de «Cómo es» (`components/recepcion-envio/FotoContada.tsx`). Las filas de «Ya en
  stock» traen la foto principal de su prenda (`lib/fotos-principales.ts`, `leerFotosPrincipales`).
- **«Nos debe»** (ADR-0362, fase 5a, 2026-10-12; migración `20261013015000`, en producción desde el 2026-10-13): la ficha del proveedor
  (`/compras/proveedores/[id]`) suma `components/nos-debe/NosDebeProveedor.tsx` (`lib/nos-debe.ts` → `fn_proveedor_nos_debe`) y la hoja
  `HojaReposicion.tsx` (`lib/nos-debe-acciones.ts` → `resolver_deuda_proveedor`); la orden nueva/editar lee `fn_nos_debe_resumen`
  (`getDatosNuevaOrden`, aviso); la recepción ofrece la causa `reposicion_faltante` con `deudas_del_proveedor` de `fn_envio_detalle`, y
  `recibir_despacho` reparte la reposición entre las deudas (`proveedor_deuda_resoluciones`). Lógica pura en `lib/nos-debe-reglas.ts`.
- **La plata de «Nos debe»** (ADR-0362, fase 5b, 2026-10-15; migraciones `20261015145000` y `20261015150000`, en producción desde el
  2026-10-15).
  - **La ficha del proveedor:**
    - `HojaSaldoAFavor.tsx` y `HojaDeposito.tsx` → `lib/nos-debe-acciones.ts`: `resolver_deuda_proveedor` (forma `saldo_a_favor`),
      `registrar_deposito_deuda` y la lectura `fn_deuda_valor`.
    - El saldo a favor se lee con `fn_saldo_favor_visible` (`lib/saldo-favor.ts`).
  - **Notas de crédito:** `NotaDelProveedorModal.tsx` → `lib/nota-proveedor-acciones.ts` → `adjuntar_nota_proveedor`; el tablero lee
    `fn_notas_proveedor_tablero`.
  - **Existencias ▸ Dañadas:** `ResolverDanadosModal.tsx` → `devolver_danada_al_proveedor`; lee `fn_danadas_devolvibles` en
    `getPrendasDanadasPendientes`.
  - **Inicio y Observatorio:** `fn_igv_en_espera` (`lib/igv-en-espera.ts`).
  - **Lógica pura:** `lib/nos-debe-reglas.ts`, `lib/nota-proveedor-reglas.ts`, `lib/igv-en-espera-reglas.ts` y `lib/danadas-reglas.ts`.
  - **Contrato:** `docs/compras/ordenes-de-compra-2026-10/contrato-nos-debe.md`, sección «Fase 5b».
- **Compras por tienda** (ADR-0184, 2026-09-23; migraciones `20260923180000`–`180400`, **no en producción todavía**). QUIÉN usa Compras
  lo dice el rol (ADR-0161, `fn_capacidad_por_modulos`); DE QUÉ TIENDAS, `fn_compras_ubicaciones()` → `uuid[]`: el líder todas; con módulo,
  su tienda (`fn_ubicacion_actual_persona`) más las extra de `compradores_de_tienda` (R-10; la tabla sola no da acceso). Cada factura tiene
  **tienda gestora** (`compras.ubicacion_gestion_id`, candado diferido: tiene parte en el reparto). Se ve ENTERA si eres líder o la gestora
  es tuya: `fn_compras_visibles()` (arreglo, una vez por consulta) en las políticas de `compras`, `compra_items`, `compra_pagos`,
  `compra_adjuntos`, `compra_notas_credito` y el bucket; `fn_compra_es_de_mis_tiendas(compra)` en indicadores, proveedores, notas de
  crédito y en las escrituras sobre una factura (anular, adjuntar, reasignar, nota). La vista `compra_parte_por_tienda` parte la cabecera
  al centavo. `compra_pagos.ubicacion_id` + `fn_saldo_de_tienda` + candado diferido: cada tienda paga su parte; las tres RPC de pago ganan
  `p_ubicacion_id` (obligatorio para quien no es líder). **F3-b:** la tienda con parte en una factura ajena no ve la tabla: lee su parte con
  `fn_mis_partes_de_compras()` / `fn_mi_parte_de_compra(compra)` (`lib/compras-mi-parte.ts`, `components/MisPartesDeCompras.tsx`,
  ruta `/compras/parte/[compraId]`). `cambiar_tienda_gestora_compra`: quien tiene Facturas de proveedor (ADR-0387; antes, solo líder).
  **ADR-0187 (`20260924100000`):** «cuánto debo» sale de `fn_deuda_visible(p_ids)` (líder: saldo de la factura; tienda: suma de
  `fn_saldo_de_tienda` de sus tiendas, gestione quien gestione). La usan `resumen_compras`, `resumen_compras_extra`,
  `deuda_por_vencimiento`, `salidas_caja_30d`, `por_pagar_tramos` (solo `gestionada`) y el saldo de `fn_proveedores`; la página
  `/compras/por-pagar` reemplaza los montos de sus filas con `porPagarConMiParte` (`lib/compras-mi-parte.ts`).
  **DESHECHO en Compras por ADR-0387 (actividad 2, `20261012204000`, en producción desde el 2026-10-12):** quien tiene un módulo de plata de
  Compras ve y maneja las facturas de TODAS las tiendas, como el líder: las políticas preguntan `(select fn_puede_ver_dinero_de_compras())`
  (ya no `fn_compras_visibles`), `fn_compra_es_de_mis_tiendas` = `fn_puede_ver_dinero_de_compras()`, `fn_puede_comprar_en` = cualquier
  tienda activa, `fn_deuda_visible` da la factura entera y `fn_mis_partes_de_compras` sale vacía. Se paga a nombre de la empresa: las
  tres RPC de pago ya no exigen `p_ubicacion_id` (si llega, se valida como antes) y el contado de `registrar_compra` va sin tienda. La web
  de Compras no muestra «Pagas desde» ni «Tu parte…» (Finanzas ▸ Por pagar tampoco). Proveedores ve los montos de la empresa con su
  módulo (`fn_ve_plata_de_proveedores`). Decisión 45: la deuda es de la tienda que hizo el pedido (la gestora): `fn_por_pagar_consolidado`
  mirando una tienda y `fn_bal_facturas_de_tienda` suman por gestora, sin partes. `compradores_de_tienda`, `fn_compras_ubicaciones`,
  `fn_compras_visibles`, `fn_mi_parte_de_compra`, `MisPartesDeCompras` y `/compras/parte/[compraId]` quedan sin efecto (se retiran).
- **Un comprobante se reparte entre tiendas y cada tienda recibe lo suyo** (2026-09-19, ADR-0139; migraciones `20260919172000`
  + `20260919173000`, **en producción desde el 2026-09-20**). La factura ya no tiene un destino (`compras.ubicacion_destino_id` se
  elimina): tiene un **reparto por línea y tienda**, `compra_item_destinos` (siempre existe, aunque sea de una sola tienda; su
  suma por línea = la cantidad lo exige un constraint trigger diferido). Lo recibido por tienda no se guarda: sale de
  `movimientos` (`compra_item_id` + `ubicacion_id`) y lo cruza la vista `compra_item_reparto_resumen`
  (`pendiente = asignado − recibido − cerrado`). `recibir_compras` topa **por tienda**; `cerrar_linea_compra` lleva
  `p_ubicacion_id`; `reasignar_reparto_compra` (quien tiene Facturas de proveedor, de cualquier tienda: ADR-0387) mueve lo que aún no llegó y deja rastro en `compra_reasignaciones`;
  `fn_puede_ver_compra` reemplaza al candado por el destino de la cabecera; `compras_resumen.ubicaciones_destino` trae las
  tiendas. Web: `lib/reparto-reglas.ts` (reglas puras: validar y explicar un reparto, «Te toca 12 de 24»), `lib/compras-reparto.ts`
  (lee el reparto y las reasignaciones de un comprobante, tolerante), `lib/compras.ts` (`listarCompras`/`getLineasCompra` reciben la
  tienda y usan las RPC operativas). Pantallas: **Registrar** `CompraFormV2` + `RepartoEnRegistro` («Una tienda | Repartir entre
  tiendas»; `requisitosDeCompra` dice qué línea no cuadra), **`/recibir`** por tienda (perspectiva = tienda activa; `recibir/page.tsx`,
  `RecepcionEnvio`), **detalle** `CompraDetalle` + `RepartoPorTienda` (matriz línea × tienda) + `ReasignarReparto` (modal) +
  `CerrarFaltanteModal` (pide la tienda si la línea está repartida) y la **lista** («Repartida: …»). Comprobantes y Por pagar
  **no** se parten por tienda (R-04, R-10, R-12): siguen mostrando todo, y solo dicen a qué tiendas va cada comprobante.
- Detalle de factura como modal (2026-09-14): el layout de `/compras` tiene
  un slot paralelo `@modal/` con la ruta interceptada
  `@modal/(.)factura/[compraId]`. Al hacer clic en una fila (Facturas, Por
  pagar) la URL pasa a `/compras/factura/<id>` pero la lista queda montada
  detrás y el detalle se dibuja en `ui/ModalRuta.tsx` (cierra con
  `router.back()`); recarga o enlace directo → página completa
  `factura/[compraId]/page.tsx`. Ambas usan `components/CompraDetalle.tsx`.
  `@modal/default.tsx` (vacío) y `@modal/[...catchAll]` (limpia el modal al
  cambiar de pestaña) son parte del mecanismo. El prefijo `factura/` es
  obligatorio: un `(.)[compraId]` directo bajo `/compras` interceptaba
  también `/compras/por-pagar`, `/compras/nueva`, etc.
- Avisos globales (ADR-0047): `components/ui/Avisos.tsx`, montado en
  `app/layout.tsx`. Toda validación/error/éxito/proceso pasa por `avisar.*`
  (arriba a la derecha) y `enfocar` lleva el cursor al campo. Sin `useState`
  de error en componentes.
- Adjuntos de factura (ADR-0046, `20260914180000_compras_adjuntos.sql`):
  tabla `compra_adjuntos` + bucket privado `retail-compras-adjuntos`.
  `AdjuntosCompra.tsx` (lista en el detalle; el selector del alta se fue con `/compras/nueva`) →
  `lib/adjuntos-compra.ts` sube del navegador al bucket y registra la fila
  con `registrar_adjunto_compra`; `archivar_adjunto_compra` quita de la
  vista (nunca borra). URL firmada de 1 h en `lib/compras.ts`.

**Producción (Taller)**
- `/produccion` → `OrdenesProduccion.tsx` → RPCs `registrar_produccion`,
  `set_etapa_produccion`, `cerrar_produccion`, `revertir_produccion_inventario`,
  `eliminar_produccion`. Modelo unificado en tabla `producciones` (el par
  viejo `ordenes_produccion`/`bom_items` de Fase 1 es legado sin RPC activo).

**Finanzas / contabilidad** (todas Líder-only)
- `/finanzas` → `lib/finanzas-nucleo.ts:getEERRMensual`.
- `/finanzas/balances` → `lib/contabilidad.ts:getEstadosContables` (los 4
  estados financieros, derivados por lectura — no hay tabla de asientos
  detrás de este cálculo, Activo=Pasivo+Patrimonio "por construcción").
- `/finanzas/efectivo` → `lib/finanzas-nucleo.ts:getCuadreEfectivo` →
  `EfectivoPanel.tsx` → RPC `registrar_deposito`.
- `/finanzas/registrar` → `RegistroContableForm.tsx`, que arma las líneas
  con las funciones **puras** de `lib/registro-contable.ts`
  (`opcionesPrincipal`, `construirLineas`, `sumaDebe/Haber` — garantizan
  Σdebe=Σhaber antes de enviar) y envía a RPC `registrar_asiento`, el
  único camino de escritura al libro diario.
- `/finanzas/activos`, `/finanzas/patrimonio`, `/finanzas/comparativo` →
  lectura + edición directa (`PatrimonioEditor`, `HistoricosEditor`).
- `GastoRapidoModal.tsx` (Caja ▸ Registrar gasto, ADR-0368) → `lib/gasto-rapido-reglas.ts` (conceptos, orden por frecuencia; el orden lo calcula `caja/page.tsx` con `getGastosDeCaja` → `fn_gastos_de_caja`) → `validarGasto` → RPC `registrar_gasto` (su permiso es `fn_puede_registrar_gasto`: el módulo Gastos, o Caja con el gasto de hoy al contado, ADR-0491); su enlace «formulario completo» abre `RegistrarGastoModal` (solo con el módulo Gastos).
- `IngresoRapidoModal.tsx` (Caja ▸ Registrar ingreso, ADR-0375) → `lib/ingreso-rapido-reglas.ts` (conceptos → motivo de la base, nota con quién/qué sede/qué fue, de qué plata es lo del líder) → RPC `registrar_ingreso_caja` (el ingreso + su contraparte en `movimientos_dinero.caja_ingreso_id`: caja fuerte, por rendir, aporte o el cajón de la otra sede); su enlace «Retiro o depósito» (también en el gasto rápido) abre `MovimientoCajaModal soloSalida`.
- `RegistrarGastoModal.tsx` (accesible desde varias pantallas) → RPC
  `registrar_gasto`.
- `/vender/comprobantes/**` (se llamó `/vender/facturacion` hasta 2026-09-22, que redirige; ADR-0124,
  ADR-0165 y ADR-0167): `layout.tsx` lee la cola de SUNAT (`fn_comprobantes_cola_reintento`) y los
  contadores, y los pasa a `FacturacionShell.tsx` (cabecera con la pastilla «Pruebas» si `LUCODE_ENTORNO` no
  es producción, aviso rojo si algo pasa 1 hora en cola, pestañas y buscador; ya no dibuja modales: «Emitir
  comprobante» se quitó el 2026-09-22). Monta `BarridoColaSunat`, que al abrir llama a
  `POST /api/lucode/reintentar`. Cada `page.tsx` pide `exigirPermiso("facturar")` primero (lo fija
  `lib/facturacion-puerta.test.ts`). **Desde 2026-09-26 (ADR-0238) las pestañas son Hoy · Series · Por enviar ·
  Proformas:** Hoy (`page.tsx`, el día; «Este mes» es `emitidos/`) → `PeriodoComprobantes` + `ComprobantesTarjetas`
  (gráficos de `ComprobantesGraficos` ← `lib/comprobantes-graficos-reglas`) + `ComprobantesPanel` ← `getComprobantesMes`
  + `getExtrasDeComprobantes` (WhatsApp de la clienta, NC ↔ devolución); cada fila abre `OpcionesComprobante` (Ver la
  venta = `DetalleVentaModal`, Cambio/Devolución = `/cambios?q=`, `/devoluciones?q=`). En celular las pestañas van abajo
  (`PestanasComprobantesMovil`). «Por enviar» (`por-reintentar/`) lee `getPorEnviar` = cola + `pendiente` + `rechazado`.
  Series vive en `series/page.tsx` → `SeriesPanel` ← `getSeriesComprobantes`
  (solo activas) + `getSeriesArchivadas` → RPCs `registrar_serie_comprobante` (ya no reemplaza: exige
  archivar antes y no reusa nombres) y `archivar_serie_comprobante`; `emitidos/` → `ComprobantesTarjetas`
  + `ComprobantesPanel` ← `getComprobantesMes` (anular, liberar y «Reintentar»; reglas
  `facturacion-comprobantes-reglas`); `por-reintentar/` → `ColaSunatPanel` ← `getColaReintento`
  («Reintentar ahora» con `useTransmitir`); `proformas/` (lee también `getCatalogo`) → `ProformasTarjetas` + `ProformasPanel`
  → `NuevaProformaModal` (RPC `crear_proforma` v2, la base calcula el total) y `ProformaA4` (hoja A4 con foto
  por prenda, raíz de impresión `#boleta-a4-print`); «Cobrar» lleva a `/vender?proforma=<id>`.
  `convertir_proforma_a_comprobante` queda sin permiso (ADR-0167).
  **Envío a SUNAT (D-60):** nadie lo dispara a mano. Vender (`PuntoDeVenta.tsx`, vía `lib/envio-sunat.ts`)
  llama a `POST /api/lucode/emitir { venta_id }` al cobrar y a `/api/lucode/reintentar` para su sede. Las
  dos rutas usan `lib/transmitir-comprobante.ts` (guardas de `lib/transmision-reglas.ts`, ítems de la venta
  con `itemsParaLucode`) → `lib/lucode.ts` (el tipo de documento sale del catálogo 06 de
  `lib/documento-comprobante-reglas.ts`, la misma tabla del QR, el papel y el registro de ventas) → `actualizar_transmision_comprobante`
  (solo con la llave de servicio, ADR-0675: la ruta crea `crearClienteAdmin()` ANTES de llamar a Lucode y lo pasa como `servidor`), o
  `fn_marcar_reintento_transmision` si Lucode no responde. Si Lucode contesta que el número «fue emitido anteriormente»,
  `lib/resolver-ya-emitido.ts` (reglas en `lib/ya-emitido-reglas.ts`, ADR-0378) pregunta su estado, baja el XML firmado,
  lo compara con el comprobante y solo entonces guarda lo que dice SUNAT; si es otro documento, queda en la cola como
  «número ocupado». Comprobantes, al abrirse, barre en varias pasadas (`vaciarColaSunat`). `/api/lucode/reintentar` toma lo vencido con
  `fn_tomar_comprobantes_para_reintento` (reserva de 5 min, `for update skip locked`), y en la misma pasada
  pregunta por lo que quedó esperando a SUNAT —un envío que respondió PENDIENTE, una baja sin confirmar— con
  `fn_tomar_comprobantes_para_consultar` → `lib/consultar-comprobante.ts` (reglas en `lib/consulta-sunat-reglas.ts`)
  → `actualizar_transmision_comprobante` o `fn_confirmar_baja_sunat` (`20261007200000`; esta, solo con la llave de servicio vía
  `lib/confirmar-baja-sunat.ts`, ADR-0673). El trabajo programado
  (`GET`, cada 5 min, `cronNoAutorizado` solo mira `CRON_SECRET`) transmite y consulta también en producción desde
  el 2026-10-12 (ADR-0165, «Actualización 2026-10-12»). La numeración sale
  de `fn_reservar_numero_serie` (solo la serie activa; en las notas, la de la letra del original: BC.. corrige
  boletas, FC.. facturas, ADR-0278), que llaman `emitir_comprobante` y `emitir_nota` (esta última desde
  `aprobar_devolucion`). El modal de emisión usa `ConsultaDocumento.tsx` → `GET /api/padron` →
  `lib/padron.ts` → padrón externo (RENIEC/SUNAT); formato y dígito verificador en
  `packages/shared/src/documento.ts`. ADR-0008.
- `/vender/historial` → `lib/ventas-historial.ts` (lectura; reglas puras en
  `ventas-historial-reglas.ts`) → `HistorialVentasLista.tsx`, `FiltrosHistorialVentas.tsx`
  y `HistorialVentasPulso.tsx` (el trazo del período). Solo lectura: la lista es PostgREST sobre
  `ventas` + `venta_items` + `venta_pagos` + `comprobantes`, con la RLS acotando por tienda (líder: todas);
  los totales del rango (cifras, trazo por día, reparto por pago) los suma `fn_totales_historial_ventas`
  con los mismos filtros y la misma regla, sin tope de filas (ADR-0191). El nombre de quien
  vendió sale de `fn_nombres_personas`; el filtro por vendedor, de `fn_colaboradores`. Quien «vendió» es
  `ventas.asesora_id` y, si no se eligió a nadie (ventas anteriores), `usuario_id` —la sesión que
  cobró—: `quienVendio` en `ventas-historial-reglas.ts` (ADR-0163).
  Filtros y cursor `(created_at, id)` viven en la URL. Al tocar una fila abre
  `DetalleVentaModal` (`leerVentaDetalle`, en el navegador). No usa `fn_ventas_del_dia`
  (fija a hoy y sin `ventas.estado`). ADR-0147.
  **Corregir el pago (ADR-0365):** con la caja de la venta abierta, el detalle ofrece «Corregir pago» →
  `CorregirPagoModal.tsx` (reglas en `lib/corregir-pago-reglas.ts`) → RPC `corregir_pagos_venta` (reemplaza las filas de
  `venta_pagos` sin el adelanto, con la misma suma; foto en `venta_pagos_correcciones`, solo se agrega; Actividad «Historial»).
  **Conectado (ADR-0230):** `?q=` busca con `idsDeVentasBuscadas` (`lib/ventas-v2.ts`, la de Cambios/Devoluciones, más
  `venta_pagos.referencia`) en todas las fechas; `idsDeHistorial` resuelve también «con cambio o devolución». Atajos y
  acciones: `lib/historial-acciones-reglas.ts` (puro) → `FiltrosHistorialVentas.tsx`, `BuscadorHistorial.tsx`,
  `AvisosHistorial.tsx` (`getResumenPorEnviar`, `resumen_separaciones`) y `AccionesVentaHistorial.tsx` (recorrido + «Qué
  hacer con esta venta», dentro de `DetalleVentaModal` por sus props `recorrido`/`pie`). Con filtros que
  `fn_totales_historial_ventas` no conoce, los totales van fila por fila (`totalesEnLaBase`). `GET
  /vender/historial/exportar` (route handler, solo líder) → `lib/historial-exportar-reglas.ts` (CSV). «Volver a vender»:
  `/vender?repetir=<id>` → `lib/repetir-venta.ts` → prop `repeticion` de `PuntoDeVenta`.

- `/vender/reportes`, `/vender/reportes/ranking` y `/vender/reportes/empresas` (módulo `reportes_ventas`, ADR-0606, solo lectura) → `lib/reportes-ventas.ts` y `lib/reportes-ranking.ts`
  (cargadores de servidor, `rpc("fn_reporte_ventas_*")`) con sus reglas puras en `lib/reportes-ventas-reglas.ts` y `lib/reportes-ranking-reglas.ts` →
  `components/reportes-ventas/*`. Cuatro funciones INVOKER de la base: `fn_reporte_ventas_mes` (las cinco cifras contra los mismos días del mes anterior),
  `fn_reporte_ventas_series` (por día, mes a mes, cómo se pagó), `fn_reporte_ventas_cortes` (por tienda y por categoría) y `fn_reporte_ventas_ranking`
  (con filtros, página y panel de tallas y colores); todas preguntan `fn_ve_modulo('reportes_ventas')`. Todo vive en la URL.
  **Empresa (ADR-0665, 2026-11-14):** donde la tienda tiene dos empresas (Lima) las cuatro funciones aceptan `p_empresa` (último parámetro; la web lo manda solo
  si hay una elegida) y cuentan solo las líneas de esa empresa, con `fn_empresa_de_la_linea` (la regla de `fn_dueno_de_la_linea`, INVOKER) y
  `fn_reembolso_de_la_empresa`; la píldora «Empresa» sale de `lib/reportes-empresa-reglas.ts` + `alcanceDeReportes` y vive en `?emp=`. «Cómo se pagó» con
  empresa (act. 2026-11-15) sale de una quinta lectura, `fn_reporte_ventas_pagos` (`getPagosDeEmpresa`), que reparte cada pago con `fn_pago_de_la_empresa`
  y dice cuánto es reparto (`repartido`); la serie sigue sin partir los pagos. **«CAYLA y CLAURE» (ADR-0667, 2026-11-15):** `/vender/reportes/empresas`, tercera
  pestaña que solo sale donde la cuenta ve una tienda con dos empresas (`tiendasConDosEmpresas`, `lib/reportes-por-empresa.ts`); UNA lectura
  `security definer`, `fn_reporte_ventas_por_empresa(desde, hasta, tienda)`, trae las ventas fila por fila (comprobante, prendas con su empresa, pagos con
  su cuenta, el banco al que abona su máquina y la parte de cada empresa) y la comisión estimada del POS de la empresa que no es la casa; las cifras, «¿Dónde
  está la plata?», lado a lado y venta por venta se suman en `lib/reportes-por-empresa-reglas.ts` → `components/reportes-ventas/{FiltrosPorEmpresa,
  CifrasPorEmpresa,PlataPorCuenta,LadoALado,DetallePorEmpresa}.tsx`. El período vive en la URL (`?m=`, `?desde-inicio=1`, `?desde=&hasta=`). La descarga son dos
  `route.ts` (`/vender/reportes/descargar`, `/vender/reportes/ranking/descargar`) que repiten el permiso y comparten `lib/reportes-ventas-alcance.ts`
  (qué tienda puede mirar la cuenta) con las pantallas; el CSV lo arma `lib/reportes-ventas-exportar-reglas.ts`.

- **Apartados** (2026-09-23, ADR-0166; módulo propio `apartados` desde ADR-0196): `/vender/apartados` → `lib/separaciones.ts` (`fn_vencer_separaciones`, `buscar_separaciones`;
  desde ADR-0720 ya no `resumen_separaciones`: sus cifras se fueron con el Historial viejo) + `lib/separaciones-reglas.ts` → `components/apartados/*` (tres pestañas desde ADR-0720: «Apartar» `ApartarVista` —el aviso de sede «¿Estás en …?» si la tienda elegida no es la de quien aparta (`lib/apartar-sede.ts` + `useSiDeSede`; la página lee la RPC `fn_mi_sede_de_partida`, ADR-0720 act. 2026-11-28); el cliente, «buscar primero», con `lib/apartar-cliente.ts`; el adelanto y «Si no viene a recoger» plegados al seguir, con `lib/apartar-adelanto.ts`; el panel de cobro queda quieto con `useTopeDelCobro`, igual que el de Entregar; las hojas finales, «Apartado registrado» y «Apartado entregado» (`ModalesApartado.tsx`), dicen sus cifras con `lib/apartados-hojas.ts`—, «Pendientes»
  `PendientesVista` —lo vivo, lo urgente primero, con `lib/apartados-pendientes.ts` y `lib/apartados-pestanas.ts`; tocar una fila abierta abre su cobro,
  `EntregarVista`, con «Reimprimir» a la vista y «Más acciones» (`MenuAcciones`: Escribirle, Aplazar, Marcar enviado, Ver el detalle,
  Editar prendas y Cancelar apartado; aplazar, marcar y ver abren `DetalleApartadoModal` en su modo)— e «Historial» `HistorialVista` —lo terminado, con `lib/apartados-historial.ts`; «Todo el historial» relee
  `buscar_separaciones` sin fechas—; las piezas de las dos listas, en `components/apartados/filas.tsx`) → RPC `separar_prendas`,
  `entregar_separacion`, `extender_separacion`, `liberar_separacion`, `registrar_devolucion_separacion`.
  Buscador de Apartar (ADR-0168): `resultadosDelBuscador` + `fn_stock_por_sede` (dónde más hay, secundario); `FotoPrenda`
  sale optimizada solo si `fotoOptimizable` (`lib/foto-prenda-reglas.ts`) y `next.config.ts` → `images.remotePatterns` lo permiten.
  **Ventas online por canal (ADR-0607, 2026-11-03):** el apartado (`separaciones`) y su venta llevan `canal` (`canales_venta`: `tienda`, `tiktok`…); un rol
  opera sus canales (`rol_canales`; `fn_canales_de_la_cuenta`, `fn_puede_canal`; el Líder, todos) y lo cambia el líder en Colaboradores ▸ Roles y accesos
  (`components/RolesCanales.tsx` → RPC `guardar_canales_rol`, leído por `fn_canales_de_roles`). `page.tsx` lee `lib/canales-venta.ts`
  (`getCanalesDeLaCuenta`) → `ApartadosPanel` (`CanalesDeApartados`) → `ApartarVista` (`CanalDelApartado`: «¿Por dónde se vende?» y «Cómo se entrega», solo si la
  cuenta opera más que la tienda; reglas puras en `lib/canales-venta-reglas.ts`): la tienda sigue por `separar_prendas`; un canal online, por `separar_prendas_online`.
  `buscar_separaciones` y `resumen_separaciones` solo traen los canales de la cuenta; `CanalChip` los marca en Pendientes, el cobro y el Historial (columna «Canal», que filtra); el detalle gana «Entrega»
  y «Marcar enviado» (`marcar_separacion_enviada`). Un candado en la tabla (`fn_separacion_exige_su_canal`) cuida entregar/abonar/aplazar/liberar/devolver por id. Los motores del piso (`fn_piso_plan_lectura`, `fn_demanda_sede`, `fn_motor_demanda_preparacion`) solo cuentan `ventas.canal = 'tienda'` (`20261104032000`); Análisis y el plan de compra cuentan todo.
  **Redondeo del efectivo al entregar (ADR-0311, actividad 6):** `page.tsx` lee `fn_acepta_redondeo_efectivo` (la misma bandera de Vender) →
  `ApartadosPanel` → `EntregarVista`: con la bandera, el efectivo del SALDO se cobra al múltiplo de S/ 0.10, hacia abajo
  (`cobroDelSaldo(pagos, saldo, redondear)` y `pagosParaRpcApartado(pagos, redondear)` en `lib/separaciones-reglas.ts`, sobre
  `lib/redondeo-efectivo-reglas.ts`) y `entregar_separacion` recibe el efectivo en monedas más una fila `metodo = 'redondeo'` que VERIFICA
  (20261003135000). El adelanto y los abonos NO se redondean (`separar_prendas` y `abonar_separacion` rechazan la fila). La boleta final
  sale por el saldo exacto; el modal «Apartado entregado» y `ReciboApartado` dicen el redondeo.

- **Pedidos web** (2026-10-14, ADR-0408 actividad 8; módulo propio `pedidos_web`, en Tienda web desde ADR-0430, nace solo del líder): `/tienda-web/pedidos`
  (`layout.tsx` con `exigirModulo`) → `page.tsx` lee `fn_pedidos_web_tablero` (la lista de la tienda activa, sus prendas en miniatura, lo
  cobrado hoy y «Para enviar a otra tienda») y, con `?pedido=<id>`, `fn_pedido_web_detalle` → `lib/pedidos-web-reglas.ts` (lectura,
  pestañas, cifras, decisiones de cada prenda, WhatsApp) → `components/pedidos-web/PedidosWebPantalla.tsx` (`TarjetaCifra`, `Pestanas`,
  `Tabla`) + `PedidoWebHoja.tsx` (confirmar prenda por prenda → `confirmar_pedido_web`; «No se puede confirmar» →
  `no_confirmar_pedido_web`; «Anular» → `anular_pedido_web`; «Reservarla», la prenda por conseguir que ya llegó a la tienda →
  `reservar_linea_pedido_web`; si la base dice «ya no está libre», la hoja relee el pedido y esa prenda se decide de nuevo) +
  `EnviarPedidoWebHoja.tsx` (lo reservado en otra tienda viaja en un traslado → `enviar_pedido_web_desde`; al llegar
  se reserva solo, disparador `pedido_web_llega_en_traslado`). Guía de foco: `lib/pedidos-web-guia.ts`. Todo firma con el Responsable;
  candado de la base `fn_pedido_web_exigir`. Los plazos (24 h, 48 h, 7 días) salen de `configuracion_tienda_web` (`fn_pedido_web_plazos`).
  **Dar más tiempo y volver a abrir** (ADR-0724, `20261130142000`): «Dar más tiempo» en la ruta del pedido (`RutaDelPedido.tsx`) abre
  su paso en `PedidoWebHoja.tsx` → `aplazar_pedido_web` (1 a 168 h al reloj que corre: confirmar, pagar o recoger); un vencido tiene
  «Volver a abrir» → `reabrir_pedido_web`. Cada vez queda en `pedido_web_prorrogas`; el extra vive en `pedidos_web.prorroga` y lo suman
  todos los relojes (`fn_pedido_web_extra`). La base devuelve cada plazo ya calculado (`vence_en`, `pagar_hasta`, `recoger_hasta`) y
  `lib/pedidos-web-mas-tiempo-reglas.ts` lo dice en palabras de tienda.
  El número del menú: `lib/pedidos-web.ts` → `fn_pedidos_web_por_confirmar` (desde `app/(app)/layout.tsx`, contador
  `pedidosWebPorConfirmar`). Existencias rotula la reserva de un pedido web en «Apartados» (`fn_apartados_de_pedidos_web` en
  `lib/apartados.ts`; sin «Liberar»); igual la prenda de un apartado con adelanto (`fn_apartados_de_separaciones`, `20261128162000`: enlace «Liberar en Apartados» y `liberar_apartado` la rechaza) y Catálogo dice «tiene pedidos web» (renglón 25 de `fn_producto_historia`). Migraciones
  `20261015010000_pedidos_web_erp.sql` y `20261015011000_pedidos_web_en_catalogo_y_existencias.sql` (sin aplicar en producción).
  **Cobrar** (actividad 9): en la hoja de un pedido confirmado, «Registrar pago» abre encima `RegistrarPagoHoja.tsx` (monto —el
  adelanto de lo que se consigue no viene puesto—, `components/ui/FichasMedio.tsx` para el medio, n.º de operación si es digital,
  Responsable; `useIntento("registrar_pago_pedido_web")` → `registrar_pago_pedido_web`, que anota la huella del token y la revisa
  `fn_resolver_intento`); cada pago vivo tiene «Anular pago» (o «Devolver», en un pedido anulado con plata) → `AnularPagoHoja.tsx` →
  `anular_pago_pedido_web` (el efectivo sale de la caja abierta del día). La lógica pura: `lib/pedidos-web-cobro-reglas.ts`; la guía de
  foco: `camposPago` y `camposAnularPago` en `lib/pedidos-web-guia.ts`. El detalle trae `caja_abierta` y quién anuló cada pago, y la lista
  conserva lo anulado con plata por devolver (`20261015041000_pedidos_web_cobrar.sql`; el token, `20261015042000_pedidos_web_cobrar_token.sql`;
  sin aplicar en producción).
  **La boleta y entregar** (actividad 10): con el pago que completa el total, `registrar_pago_pedido_web` hace nacer en la MISMA
  transacción la venta del pedido (`fn_pedido_web_vender`: completada, en la caja abierta de su tienda, una línea de venta por prenda
  —`pedido_web_lineas.venta_item_id`— y UN pago `anticipo` por lo pagado) y su boleta por el total con `emitir_comprobante`, PENDIENTE; la
  hoja la manda a SUNAT con `enviarVentaASunat` (`lib/envio-sunat.ts`, el camino de Vender) y, si Lucode no responde, queda en la cola
  (`pendiente_reintento`). Ese pago pide la caja abierta aunque sea digital (`problemaDeCaja` en `lib/pedidos-web-cobro-reglas.ts`). En
  «Por entregar», `PedidoWebHoja.tsx` muestra la boleta (`fn_pedido_web_detalle` → `boleta`, `venta_id`, `entregado_por`; nunca el código)
  y, con todo en la tienda, el código de 4 cifras que el cliente muestra + Responsable → `useIntento("entregar_pedido_web")` →
  `entregar_pedido_web` (cada prenda deja su reserva —apartado cerrado «entregada»— y sale del stock con la salida de su línea de venta;
  `fn_resolver_intento` revisa una entrega en duda). Mientras no se entrega, su venta no se anula, cambia ni devuelve (`anular_venta`,
  `fn_exigir_linea_venta_disponible` y los disparadores de `cambios`/`devolucion_items`). La guía de foco: `camposEntregar`. En
  Finanzas, cada pago sella su cuenta (`pedido_web_pagos.cuenta_dinero_id`, `fn_pedido_web_pagos_sellar`); su efectivo es «efectivo de
  clientes» en el flujo (`fn_flujo_lineas`); lo digital entra a Cuentas y dinero (`fn_dinero_libro`); el diario lo entra contra
  «Adelantos de clientes» (122) con `fn_asientos_pedidos_web` y la venta lo aplica; y el Balance lo cuenta en sus dos caminos
  (`fn_bal_anticipos`: lo pagado que todavía no es venta; `fn_bal_stock`: lo vendido sin entregar ya no es mercadería; `fn_bal_causas_dinero`). Migraciones
  `20261015051000_pedidos_web_venta_al_pagar.sql`, `20261015052000_pedidos_web_entregar.sql` y `20261015053000_pedidos_web_en_finanzas.sql`
  (sin aplicar en producción); prueba `pnpm pruebas:pedidos-web-entregar`.
  **Anular un pedido pagado** (2026-10-15, Felipe: «cualquier persona con el módulo»): en la hoja de un pedido pagado sin entregar,
  «Anular pedido» (`btn-peligro`, a la izquierda del pie) abre encima `AnularPedidoPagadoHoja.tsx` con el pedido releído: qué pasa con sus
  prendas (vuelven a estar libres; nada entra al stock, nunca salió), con su plata (cada pago se devuelve por su medio: el efectivo, de la
  caja abierta HOY en su tienda, aunque se haya cobrado otro día) y con su boleta, según `fn_pedido_web_camino_boleta` (en el detalle,
  `anulacion_boleta`): nunca intentada → se libera sin enviarla (`no_emitido`, ADR-0386); aceptada → nace su nota de crédito por el total
  con `emitir_nota` (tipo `01`) y sale por la cola de siempre; rechazada o ya anulada → nada; enviándose, con respuesta pendiente, con baja
  en trámite o sin serie de nota de crédito → todavía no (la frase dice qué hacer y adónde ir). Motivo (el cliente desistió · error en el
  pedido · no se puede entregar) + Responsable → `useIntento("anular_pedido_web_pagado")` → `anular_pedido_web_pagado` (una transacción:
  suelta las reservas, anula cada pago como «se le devolvió» con el egreso de caja del efectivo y `fn_exigir_efectivo_en_caja`, anula la
  venta —`venta_anulacion_items` vendible, sin movimiento— y libera la boleta o emite su nota; `pedidos_web.anulacion_token` sigue al
  contenido y `fn_resolver_intento` revisa una anulación en duda). Un cobro de la pasarela no se anula desde aquí. La base lo vigila en
  `fn_pedido_web_verificar` (venta anulada línea por línea, un anticipo por el total, la boleta liberada o con su nota) y el chaos en
  INV-18; el Balance cuenta lo que vuelve a ser mercadería (`fn_bal_stock`, `anulado_web`) y el diario revierte la venta contra «Adelantos
  de clientes» (122). La lógica pura: `lib/pedidos-web-anular-reglas.ts`; la guía de foco: `camposAnularPagado` en
  `lib/pedidos-web-guia.ts`; en la tienda, «Mis pedidos» dice lo devuelto y la nota de crédito (`devuelto`, `nota_credito` en
  `fn_pedidos_web_de_clienta`; `textoDeDevolucion` de `apps/tienda/lib/pedidos.ts`). Migraciones `20261015114000_pedidos_web_anular_pagado.sql`
  y `20261015115000_pedidos_web_anular_pagado_lecturas.sql` (sin aplicar en producción); prueba `pnpm pruebas:pedidos-web-anular`
  (con `--carreras` en una pila propia).

- **Configuración** (2026-09-24, ADR-0195 F1; módulo `configuracion`, solo líder por ahora; se entra desde el perfil, como
  Colaboradores): `/configuracion` → `lib/configuracion.ts` (`fn_configuracion_tiendas`) + `lib/configuracion-reglas.ts` (lógica
  pura) → `ConfiguracionTiendas.tsx` → RPC `guardar_metas_tienda`, `guardar_efecto_campana` (firmadas con el responsable).
  **Precios** (`?tab=precios`, ADR-0700, 2026-11-24, en producción; solo Admin escribe): `components/vistas-config/VistaPrecios.tsx` ← `lib/reglas-de-precio-datos.ts`
  (`fn_reglas_de_precio`, `fn_listas_de_precio`) → `guardar_reglas_de_precio`, `marcar_tejido_que_se_nota`, `marcar_marca_conocida`, y la hoja de una casilla
  (`CasillaDePrecioModal.tsx`) → `guardar_casilla_de_precio` (desde `20261124201000` las casillas son una lista que edita el Admin). La regla llega a toda hoja por
  `app/(app)/layout.tsx` (`getReglasParaLasHojas` → `ReglasDePrecioProveedor`, hooks `useReglasDePrecio`, `useListasDeRasgos`, `useMargenObjetivo`); la cuenta vive en
  `lib/margen-por-rasgos.ts`.
  **Desde el 2026-11-04 «Tiendas y caja» son dos pestañas: `?tab=metas` (`ConfiguracionMetas.tsx`) y `?tab=empresa` («Las vitrinas», `components/vitrinas-sedes/`, reglas en `lib/vitrinas-sedes-reglas.ts`; el fondo de caja vive aquí; la hora de cierre solo se LEE aquí —sale del horario por días de Tienda web ▸ Conf. Tienda, ADR-0642— y la tarjeta lleva a cambiarla—, y la hoja de la carga inicial sigue en `ConfiguracionCargaInicial.tsx`); ADR-0195, actualizaciones de ese día. Lo que sigue la nombra como era.**
  Desde ADR-0328 (actividad 4) la pestaña «Tiendas y caja» trae además «Carga inicial de cada sede» (`ConfiguracionCargaInicial.tsx`
  ← `lib/carga-inicial.ts` → `fn_carga_inicial_sedes`; la hoja guarda con `fijar_cierre_carga_inicial`).
  **Dinero** (`components/vistas-config/VistaDinero.tsx`, antes Caja y avisos) también fija «Desde cuándo cuenta Finanzas» (ADR-0332): RPC `guardar_inicio_finanzas` →
  `parametros_finanzas.inicio_finanzas`; lo leen `fn_asientos`/`fn_estado_resultados` (cortan lo anterior) y, vía `fn_parametros_finanzas`,
  el Resumen, el Cierre y Reportes (`lib/finanzas-arranque-reglas.ts` pone el corte en palabras). La proyección de caja y los impuestos no se cortan.
  **Metas por mes y por fecha** (2026-10-17, ADR-0435, `20261017020000`): «Tiendas y caja» suma «Meta mes por mes» y «Fechas especiales»
  (`ConfiguracionMetasMes.tsx` ← `lib/configuracion.ts` `getConfiguracionMetas` → `fn_configuracion_metas`; RPC `guardar_metas_mes`,
  `guardar_meta_fecha`; tablas `ubicacion_metas_mes` y `ubicacion_metas_fecha`; `ConfiguracionCasilla.tsx` es la casilla compartida).
  `fn_parametros_caja` pasó a ser un ENVOLTORIO de `fn_parametros_caja_normal` (el cuerpo de siempre, renombrado): fecha (final) > semana del
  mes > semana tipo > `meta_venta_diaria`. Una migración que vuelva a hacer `create or replace` de `fn_parametros_caja` pisa el envoltorio.
  La meta del día y el fondo de caja los decide `fn_parametros_caja` (lo normal de la tienda + las campañas de estilo
  «campaña»; si se cruzan, gana la mayor) y los leen Caja (`CajaAbiertaPanel`, `CerrarCajaModalV2`: «Deja S/ X», confirmación
  que no bloquea) e Inicio (`lib/inicio.ts`). El cierre anota `cajas.fondo_requerido` con un disparador, sin tocar `cerrar_caja`.
  Desde el ajuste al spike (2026-09-24) es UNA pantalla con pestañas por URL (`?tab=tiendas|fijos`): «Tiendas y caja» guarda
  cada casilla al salir de ella, y «Gastos fijos» (`TablaGastosFijos` en `GastosFijosYActivos.tsx`, `fn_gastos_fijos_mes` +
  `guardar_gasto_fijo` / `archivar_gasto_fijo`) es donde se editan los fijos; cada fijo trae su ficha de pago (ADR-0452:
  `components/gasto-fijo/*`, `lib/gasto-fijo-ficha-reglas.ts`, `fn_gasto_fijo_ficha` / `fn_gastos_fijos_fichas`; la cuenta es solo de líder y admin). Caja suma «Al cerrar» con el `esperado` de
  `getTableroCaja` (`lib/caja.ts` → `fn_resumen_caja`, solo a quien puede gestionar la caja; desde ADR-0226 no llama aparte
  a `fn_esperado_caja`). Desde ADR-0226 Caja es pantalla de trabajo: `lib/caja-tablero.ts` (apartados, gastos del turno —`getGastosDeCaja`, que lee
  también quien maneja la caja sin el módulo Gastos, ADR-0491—, posventa y pendientes, solo lectura) + `components/CajaTablero.tsx` + `lib/caja-tablero-reglas.ts`.
  Los cambios y devoluciones de la caja se leen una vez (`leerPosventaDeCaja`, 2026-12-21) para «Movimientos del turno» y para su tarjeta; el
  combo «Ver» de esa lista (y el del detalle de un cierre) filtra por clase con `opcionesDeVista` / `pasaFiltroMovimiento`.
  Las ventas de esa lista salen de la caja (`leerVentasDeCaja`, por `caja_id`); `fn_ventas_del_dia` queda para lo pendiente con SUNAT
  y como respaldo si esa lectura falla. Desde ADR-0764 (2026-12-22) la página pide todo en `lib/caja-carga.ts` (`cargarCajaAbierta` /
  `cargarCajaCerrada`): tres rondas en vez de siete, los nombres de todas las listas en UNA pregunta (`lib/nombres-de-personas.ts`,
  `conLosMismosNombres`), los gastos de hoy sacados de la lista de 90 días y cada cierre con su fondo y sus traslados en una lectura
  (`pnpm pruebas:caja-lecturas-compartidas`). Las pantallas de Finanzas se arman con
  `components/finanzas/kit.tsx` + `app/estilos/finanzas.css`.

- **Finanzas en camino A, «El Pulso», y la Fase 1 de datos** (2026-10-15, ADR-0417): cada pantalla de Finanzas abre con una pregunta y
  su respuesta grande, y debajo sigue lo de siempre. La lógica es pura y probada, una por pantalla: `lib/pulso-reglas.ts` (Resumen: la
  respuesta, la cascada que siempre cuadra, el ritmo, qué deja cada lugar; `respuestaDeFila`/`cascadaDeFila` las comparte Reportes),
  `lib/dinero-pulso-reglas.ts`, `lib/impuestos-pulso-reglas.ts`, `lib/gastos-pulso-reglas.ts`, `lib/cierre-pulso-reglas.ts`; las piezas
  en `components/finanzas/{CascadaPulso,Confianza,DineroPulso,ImpuestosPulso,GastosPulso,ResultadoPulso,CierrePulso}.tsx` y los estilos
  `fin-pulso-*` en `app/estilos/finanzas.css`. Lo nuevo en la base (sin pegar al 2026-10-15): `fn_costo_estimado_prenda` + los disparadores
  `prendas_por_regularizar_costo_estimado` y `venta_items_costo_real` + `fn_costo_estimado_resumen` (20261015233000; `venta_items.costo_estimado`);
  `fn_finanzas_confianza` (20261015235000) → `lib/finanzas-confianza.ts` (los pesos) → `<Confianza>` en `/finanzas/resumen` (desde 2026-10-24, una franja bajo la respuesta); y los tipos
  `pago_planilla` y `pago_sunat` de `movimientos_dinero` (20261016002000; `registrar_movimiento_dinero`, `fn_asientos_dinero_y_caja` 41 | 104 y
  4011 | 104), que ofrece el modal de `/finanzas/dinero` (`OPCIONES_QUE_PASO`) y enlaza Impuestos.
  **Tanda 4 de «Las 36» (2026-11-05):** cada pago a SUNAT lleva su mes y concepto (`registrar_pago_sunat`, `impuestos_pagos`, `fn_impuestos_pagos`; la renta va a la 4017); lo que no son sueldos, `registrar_pago_de_planilla` (`planilla_pagos_concepto`, `fn_liquidaciones_por_registrar`); la comisión de la máquina se devenga en su día (6392 | 4691, `fn_pos_comision_lote`) y «Cuadrar depósitos» es `fn_cuadrar_depositos_vista`, `cuadrar_deposito_maquina` y `reemplazar_deposito_estimado` (`components/finanzas/CuadrarDepositos.tsx`).
  **La planilla estimada por sede (ADR-0453, pegada en producción el 2026-10-17):** `fn_planilla_provision` (20261018040000; la interna
  `fn_planilla_provision_calc` pide a Dynamic `public.fn_proyeccion_periodo` y agrega por sede lo devengado hasta hoy y lo que costaría el
  período entero) → `lib/planilla-provision.ts` (lectura; tolera que falte) → `lib/planilla-provision-reglas.ts` (`aplicarProvision` la suma,
  marcada «estimado» y fuera del libro, a las filas de `fn_estado_resultados`) en `getEstadoResultados` (`lib/resultados.ts`, Reportes y
  Escenarios), `getResumenFinanzas` y `getConfianzaFinanzas` (`lib/resumen-finanzas.ts`); `lib/pulso-reglas.ts` ya no cuenta dos veces los
  sueldos ni el desgaste (los gastos de operación de la base los incluyen). El Flujo de caja sigue repitiendo el último período (pendiente).
  **Lo de hoy y «Provisionado» (ADR-0453, act. 2026-10-22):** `fn_planilla_hoy_por_sede` (20261022081000; interna) estima lo que llevan hoy quienes están en su jornada
  (marcaciones de `public.marcajes` × tasas de la boleta; sin feriado, sin jornada rara, se reemplaza al cerrar) y sale en la columna `hoy_estimado` de las dos funciones;
  `leerProvision` la suma al devengado y las pantallas dicen «provisionado».
  **El costo de planilla es el costo real (ADR-0474, 20261022164000):** `planilla_por_sede.costo_total` y `fn_planilla_provision_calc` cuentan `total + AFP + renta de 4ª + EsSalud del
  empleador + provisiones` (antes, `total + provisiones`: 12,5 % corto en septiembre); en un período abierto el EsSalud corre por días corridos. `pagado` (el neto) no cambia: el Flujo de caja lo lee.
  **El IGV de las ventas, «regla pareja» (ADR-0624, 20261107174000; reemplaza la capa del IGV dicho de ADR-0620):** el resultado de Ganancias es el del libro (más los sueldos estimados):
  todo el IGV de las ventas se resta siempre, porque es de SUNAT. `fn_igv_de_las_ventas` → `lib/igv-ventas.ts` (`conIgvDeLasVentasDe`) → `lib/igv-ventas-reglas.ts` (`conIgvDeLasVentas`, `FilaER.igvCobrado`)
  solo PRESENTAN lo cobrado en `/finanzas/reportes`: «Cobraste» → «IGV de tus ventas · es de SUNAT» → «Lo que vendiste» en el informe (`lib/estados-ganancias.ts`) y en la cascada (`lib/ganamos-reglas.ts`,
  tramo `subtotal` de `filasDeTramos`). Sin la lectura no se dibujan esas filas. `decir_igv_del_mes`, `fn_igv_de_gestion` y (vacía) `retail.igv_del_mes` se retiraron; `lib/igv-ventas-uso.test.ts`
  falla si la renta, el contador, el Balance, Patrimonio o las cifras del Flujo leen esta capa; la página del Flujo la lee solo para el último mes de «¿Y si…?», que dice
  «cuánto hay que vender» con IGV (act. 2026-12-07).
  **El arranque resta el crédito (ADR-0620, 20261107035000, en producción):** dos filas en `saldos_iniciales` (4011 = 41,878.00 a favor, 50 = 201,758.78) y ninguna función cambia; el Balance pone la 4011 a favor en su grupo «Saldo a favor de IGV», fuera de plata y cobros. Pruebas: `pnpm pruebas:igv-ventas`, `pnpm pruebas:arranque-igv`.
- **Finanzas F3–F10** (2026-09-25, ADR-0195, PR #396; detalle por fase en `docs/finanzas/fases/`). Todas las pantallas se
  arman con `components/finanzas/kit.tsx` + `app/estilos/finanzas.css`; permisos en la base con `fn_es_lider()` o
  `fn_capacidad_por_modulos(array['<clave>'])` y la tienda de la cuenta.
  - `/finanzas/dinero` (Cuentas, `efectivo`, `por-pagar`, `conciliacion`; cabecera `CabeceraDinero`) → `lib/cuentas-dinero.ts`,
    `lib/por-pagar-consolidado.ts` → `fn_cuentas_dinero_saldos`, `registrar_movimiento_dinero`, `anular_movimiento_dinero`,
    `fn_por_pagar_consolidado`; «Plata del dueño» lee además `fn_quien_se_la_llevo` (`getQuienSeLaLlevo`, ADR-0713: quién se llevó cada retiro
    o devolución, que la hoja manda en `x-se-la-lleva` y `registrar_movimiento_dinero` exige con `fn_quien_se_la_lleva`). Tablas `cuentas_dinero`, `medios_de_cobro`, `movimientos_dinero`, `conciliaciones`,
    `dinero_revisados`. La cuenta sellada (F3b): `cuenta_dinero_id` en los pagos de venta, separación, cambio,
    devolución, traslado de caja y compra, llenada por disparador (cobros) o elegida con la cuenta propuesta (pagos).
  - **Cuadrar con el banco sin las puentes (ADR-0629, Fase B, 2026-11-07):** `conciliacion` lista solo las cuentas con extracto
    (`tieneExtracto`, `lib/cuadrar-reglas.ts`, aplicado en `getConciliacionCuentas`); la puente «Por depositar» va en «Lo que te deben las
    máquinas» (`getDeudaDeMaquinas` → `fn_pos_alertas` + `fn_pos_pendientes` por máquina → `deudaDeMaquinas` →
    `components/finanzas/dinero/DeudaDeMaquinas.tsx`). En el banco al que depositan las máquinas, «Subir extracto»
    (`components/finanzas/dinero/CuadrarConExtracto.tsx`) lee el .txt (`lib/extracto-interbank.ts`), empareja
    (`lib/emparejar-maquinas.ts`: Vendemás por lote con `registrar_abono_pos`; Izipay pago por pago con `fn_pos_pagos_por_depositar` y
    `registrar_abono_pos_pagos`, tabla `pos_abonos_pagos`, migración `20261108023000`). Esa lista de pagos se lee COMPLETA, por páginas
    (`lib/pagos-de-maquina.ts`), aquí y en la hoja «Registrar movimiento»: PostgREST corta en 1.000 filas sin avisar.
  - **«El banco manda», actividad 1 (ADR-0637, 2026-11-09; migración `20261109232000`, todavía no en producción):** el extracto de ese banco se
    GUARDA, línea por línea y tal como lo dijo el banco. En la hoja de «Subir extracto», «Guardar este extracto»
    (`CuadrarConExtracto.tsx` → `lib/banco-lineas.ts`: `paraCargar`, `fuenteDe`, `huellaDeArchivo`, `cuentaDelArchivo`) llama a
    `cargar_lineas_banco` (solo el líder, con Responsable y token; decide qué es nuevo, qué ya estaba y qué se confirmó). El .txt dice de
    qué cuenta es: la hoja muestra en qué termina antes de guardar y la base rechaza el de otra cuenta (`p_cuenta_archivo`, contra las
    cargas anteriores y contra `cuentas_dinero.numero`). La tabla pegada solo agrega o repite: si viene cortada, no entra. Tablas
    `banco_cargas`, `banco_lineas` y `banco_cortes` (solo agregan, ni con TRUNCATE; RLS sin políticas). En `conciliacion`, el bloque «El banco dice»
    (`getCuadreBanco` en `lib/cuentas-dinero.ts` → `fn_banco_cuadre` → `leerCuadreBanco` y los textos de `lib/banco-lineas.ts` →
    `components/finanzas/dinero/BancoDice.tsx`) pone el saldo de la última línea guardada al lado de lo que suma el ERP al mismo día, con
    la diferencia, lo que trajo por tipo (`grupoDeLinea`, `lib/extracto-interbank.ts`), lo que sigue por confirmar y si a la cadena le
    falta alguna línea. No escribe plata ni toca `fn_dinero_libro`. Si la base no tiene `fn_banco_cuadre`, el bloque no se dibuja y la hoja
    no ofrece guardar. Pruebas: `lib/banco-lineas.test.ts`, `pnpm pruebas:banco-lineas`.
  - **La cuenta con CLAURE (ADR-0560, 2026-10-29; actividad 1, solo lectura):** `/finanzas/dinero/claure` (la cuarta cara de Cuentas y dinero, «CLAURE») →
    `lib/cuenta-claure.ts` → `fn_claure_cuenta()` y `fn_claure_cuenta_desde()` (20261029004000) → `lib/cuenta-claure-reglas.ts` (`resumenClaure`) →
    `components/finanzas/dinero/CuentaClaure.tsx`. Lo que CLAURE (Claudia) cobró en **cuentas de CAYLA** (tarjeta, QR, Yape…; el efectivo no, lo tiene ella), por día, medio y
    cuenta, desde `empresas.cuenta_corriente_desde`. Cada cuenta dice de quién es (`cuentas_dinero.empresa_id`); cada pago de una venta se reparte por el valor de las líneas
    de cada empresa (`fn_dueno_de_la_linea`, ADR-0542); la comisión del POS sale de `pos_tarifas`; una devolución pagada desde una cuenta de CAYLA resta; un cambio se
    lista sin contar. El saldo no se guarda: se suma de las filas. Prueba: `pnpm pruebas:claure-cuenta`.
    **Pagar a CLAURE (actividad 2, 20261029011000):** tipo `pago_claure` de `movimientos_dinero` (como `pago_sunat`: sale de un banco, sin destino ni comisión, de la empresa; solo el
    líder) registrado con `registrar_movimiento_dinero` desde el mismo modal «Registrar movimiento» (`QuePaso = pago_claure`; `BotonPagarClaure` lo abre con el saldo escrito vía
    `useAbrirMovimiento`) y anulado con `anular_movimiento_dinero`. El Diario lo asienta 479 (provisional) | banco, el Flujo real lo cuenta como salida «Pago a CLAURE» (actividad 5) y `fn_claure_pagos()` lo lista:
    saldo = `resumenClaure(filas, pagos)`. Prueba: `pnpm pruebas:claure-pago`.
    **El cierre de caja de Lima (actividad 3, 20261029013000):** `fn_claure_cierre(caja)` (candado de `fn_esperado_caja`: quien cierra esa caja o el líder, sin pedir el módulo
    Finanzas) → `components/CuentasConClaudia.tsx` (`useCierreClaure`) montado en `CerrarCajaModalV2`: en el paso de contar dice cuánto del efectivo es de CLAURE (informativo; CAYLA + CLAURE =
    `ventas_efectivo` exacto) y, tras cerrar, el bloque «Cuentas con Claudia» (neto, lo de hoy, detalle plegado, «Copiar resumen» para WhatsApp y, para el líder, «Pagar a CLAURE» →
    `/finanzas/dinero/claure?pagar=1`, que abre la hoja de pago con el saldo escrito: `AbrirPagoDesdeUrl`). El cálculo es `fn_claure_filas(sedes)`, interno, que también lee `fn_claure_cuenta`.
    Prueba: `pnpm pruebas:claure-cierre`.
    **El disponible real (actividad 4, sin migración):** `chipsDisponible(total, saldo)` (`cuenta-claure-reglas.ts`) parte lo que hay en las cuentas de CAYLA en «De eso, S/ X es de Claudia» y «Disponible real S/ Y». Sale
    bajo «¿Cuánta plata tienes hoy?» de Dónde está (`/finanzas/dinero`, solo el líder y solo con «Todas» o «Empresa»: una sede no lleva los bancos) y en «¿Cuánto tienes?» del Resumen
    (`tresRespuestas({ claure })`), donde además una tarjeta aparte, «¿Cuánto le debes a CLAURE?» (`respuestaDeClaure`), lleva a `/finanzas/dinero/claure`. Lee `getCuentaClaure()`, que distingue
    «no tienes acceso» (`42501`, la tarjeta no se dibuja) de «se cayó» (la tarjeta lo dice). El saldo de los bancos no se toca: sigue cuadrando con el estado de cuenta.
    **CLAURE fuera de las cifras de CAYLA (actividad 5, 20261029020000):** lo vendido de CLAURE en sus sedes (`empresa_sedes`; hoy solo Tienda LIM), desde `empresas.cuenta_corriente_desde`, deja de
    contar como ingreso, costo y mercadería de CAYLA **en el Diario**: `fn_claure_ventas` (interna: por documento —venta, anulación, devolución—, valorada como el Diario y repartida por línea según su
    dueño real, `fn_dueno_de_la_linea`) alimenta `fn_asientos_claure` (interna), una RECLASIFICACIÓN con un asiento por documento que cuadra solo (venta: D 7011 base / H 479 base; D 201 costo / H 691 costo;
    anulación y devolución la deshacen en su día), que `fn_asientos` suma al final con UN reemplazo anclado. Como el Estado de resultados, el Resumen, el Balance y el Cierre de mes leen el Diario, ninguno
    cambió. El IGV (4011) y los cobros NO se tocan —la boleta sale con el RUC de CAYLA— y los meses ya cerrados conservan su foto. `fn_claure_ventas_en(desde, hasta, sede)` (candado del Diario) dice lo vendido de
    CLAURE neto de anulaciones y devoluciones (`getVentasClaure()` → `VentasClaure`): Impuestos muestra el aviso «De ese IGV, S/ X es de ventas de CLAURE» (`lineaImpuestosClaure`, `ImpuestosPanel`; el IGV de
    SUNAT queda entero) y el Estado de resultados la nota «No incluye lo vendido de CLAURE» (`notaResultadosClaure`, `EstadoResultadosPanel`). `fn_flujo_lineas` cuenta el pago a CLAURE como salida
    (`pago_claure`, `TEXTO_CATEGORIA`). La 479 acumula la parte sin IGV de TODO lo vendido de CLAURE (también el efectivo, que tiene Claudia): es provisional hasta el contador. Prueba:
    `pnpm pruebas:claure-fuera-de-las-cifras`.
    **La renta del año (ADR-0598, 20261102055000 y 20261102060000):** `/finanzas/impuestos` lee además `getRentaDelAno(hoy)` (`lib/renta-anual.ts`):
    `fn_sustento_costos(desde, hasta)` (solo el líder; lo gastado por origen, proveedor y papel), el Estado de resultados (`getEstadoResultados`, consolidado),
    `fn_impuestos_igv_meses` (lo vendido sin IGV, para el 1 % a cuenta), `fn_parametros_tributarios_lista` (la escala `renta_*`/`boletas_*` y lo de antes del
    sistema `renta_utilidad_previa`/`renta_sin_papel_previo`/`renta_pagada_previa`) y el inicio de Finanzas. La regla vive en `lib/renta-anual-reglas.ts`
    (`clasePapel`, `proyectarRenta`, `armarRentaDelAno`, `proveedoresSinFactura`) y se dibuja en `components/finanzas/ImpuestosRenta.tsx` (tarjeta «Renta de
    2026») e `ImpuestosProveedores.tsx` (cajón «A quién pedirle factura»). Lo de antes del sistema se escribe en Configuración ▸ Impuestos
    (`vistas-config/VistaImpuestos`, `guardar_parametro_tributario`). Prueba: `pnpm pruebas:sustento-costos`.
    **CLAURE fuera del Inicio y del Observatorio (actividad 6a, 20261029023000):** `fn_item_es_de_claure(línea, sede, fecha)` (interna) es la regla de «esta línea de venta es de CLAURE» —la misma de
    `fn_claure_ventas`: sede donde opera CLAURE, venta desde `empresas.cuenta_corriente_desde`, dueño real de la línea (`fn_dueno_de_la_linea`)— y la reusan 6b, 6c y 6d. `fn_observatorio` (todas las tiendas) y
    `fn_observatorio_tienda` (una tienda) suman solo lo de CAYLA (reemplazos anclados: una venta solo de CLAURE no cuenta ni como ticket, la mixta cuenta por sus líneas de CAYLA, y las prendas «quietas» miden solo
    las unidades de CAYLA, restando `stock_dueno`). El Inicio de la líder (`getHoyDeLaSede`, bloque «Hoy») NO cambia `fn_ventas_del_dia` —Caja y Vender necesitan el día completo—: lee además
    `fn_claure_de_hoy(sede)` (cuánto de cada venta de hoy es de CLAURE y cuántas líneas de CAYLA le quedan; y lo de CLAURE de hace una semana a esta hora) y `sinClaure` / `semanaSinClaure`
    (`lib/inicio-reglas.ts`) lo restan; una línea `nota-cayla` dice cuánto se dejó fuera (`notaClaureDeHoy`). Si esa lectura falla, «Hoy» sale como antes. Prueba: `pnpm pruebas:claure-inicio-y-observatorio`;
    la huella de `fn_observatorio_tienda` de `pruebas:arreglos-en-vivo-roles-observatorio` pasa a la de esta migración.
    **CLAURE fuera de Rendimiento, metas y Comercial (actividad 6b, 20261029030000):** once reemplazos anclados filtran la línea con `fn_item_es_de_claure` (el patrón es siempre `and not retail.fn_item_es_de_claure(vi.id, <sede>, <fecha de la venta>)`
    antes del `group by`): Rendimiento (`fn_rendimiento_equipo`, `_detalle`, `_serie`), Metas (`fn_metas_equipo`), Comercial (`fn_comercial_sedes` —también lo devuelto—, `fn_comercial_colaboradoras`, `fn_comercial_horas`) y el «Tu día»
    de cada integrante (`fn_mis_ventas_del_dia`: una venta solo de CLAURE no sale y la mixta trae su parte; `fn_mis_ventas_por_dia`). Las pantallas no cambian: su «Ayuda» dice que lo de CLAURE no cuenta (`rendimiento/page.tsx`,
    `PanelComercialVista.tsx`). Las metas (`fn_metas_por_dia`, `fn_parametros_caja`) NO se tocan. Desde 20261107164000 (ADR-0622) el panel pide la meta de cada día del mes de todas las tiendas en una llamada, `fn_metas_de_los_dias` (es `fn_parametros_caja` por cada tienda y día; `lib/comercial.ts` vuelve a la forma día por día si falta). Prueba: `pnpm pruebas:claure-rendimiento-y-metas`.
    **CLAURE fuera del Club y de la ficha de la cliente (actividad 6c, 20261029035000):** cinco reemplazos anclados con la misma regla. `fn_club_monto_neto_venta` calcula los PUNTOS solo sobre las líneas de CAYLA (la usan
    `fn_club_puntos_por_venta`, la conciliación de una devolución o anulación `fn_club_puntos_conciliar_venta`, el resumen del club y el aniversario); `fn_club_compras_netas` no cuenta una compra solo de CLAURE (la mixta sí);
    la ficha (`fn_clienta_compras`, `fn_clienta_cambios`, `fn_clienta_devoluciones`) no lista las líneas de CLAURE ni lo que es solo de CLAURE. NO cambian `fn_club_conservacion_hasta` (plazo legal) ni `fn_club_avisos_pendientes`
    (deduce la talla de lo que compró). Las pruebas viejas que fijan el md5 de esas funciones (`club_lista_y_ficha`, `club_registro_cartel`, `clientas_por_modulo_y_anonimizar`) deshacen el reemplazo dentro de su transacción
    con `scripts/pruebas/_deshacer_claure.mjs`. Prueba: `pnpm pruebas:claure-club-y-clientes`.
    **CLAURE fuera de Análisis y de los motores de decisión (actividad 6d, 20261029041000):** veinte reemplazos anclados sobre trece funciones, siempre `and not retail.fn_item_es_de_claure(vi.id, <sede>, <fecha>)` en la lectura de líneas
    vendidas: Análisis (`fn_analisis_sede`), lo que leen el plan de compra, su propuesta y sus resultados (`fn_unidades_vendidas`, `fn_plan_compra` con sus seis lecturas, `fn_historial_ventas`), los motores del piso
    (`fn_piso_plan_lectura`, `fn_demanda_sede`, `fn_motor_demanda_preparacion`, `fn_frescura_decisiones`), `fn_rentabilidad`, `fn_calidad`, `fn_costo_estimado_resumen` (el costo que estima el Resumen de Finanzas: la actividad 5 lo había dejado
    pasar) y lo más vendido de la tienda web (`fn_vitrina_probador`, `fn_vitrina_recortes`). NO cambian los que miran el libro de movimientos o el stock por dueño (Frescura del piso, `fn_resumen_*`, Pérdidas, calidad de dañadas,
    reparto por proveedor, capacidad del Plan del piso): quedan como pendiente de Felipe. Prueba: `pnpm pruebas:claure-analisis-y-motores`.
    **De una pasada (ADR-0658, 20261113201000):** `fn_piso_plan_lectura` y las seis lecturas de `fn_plan_compra` ya no preguntan línea por línea: hacen
    `vi.id not in (select … retail.fn_lineas_de_claure(<ventana>[, sede]))`. El ayudante junta las líneas de las sedes de CLAURE desde su arranque y solo a esas
    les pide el dueño (`fn_dueno_de_la_linea`). Prueba de que marca lo mismo que `fn_item_es_de_claure`: `pnpm pruebas:lineas-de-claure`.
    **Apartados y pedidos web con prendas de CLAURE (actividad 7, 20261029043000):** al entregar un apartado (`entregar_separacion`) o despachar un pedido web (`fn_pedido_web_vender`), el adelanto queda en la venta como un
    pago de medio `anticipo` SIN cuenta, así que `fn_claure_filas` (A1) no lo veía. Ahora suma también, por la parte de CLAURE de la venta, los abonos de `separacion_pagos` (no efectivo) y los pagos `aprobado` y no anulados de
    `pedido_web_pagos`, en la cuenta donde cayó cada uno y fechados el día de la venta: se le debe a Claudia desde que la prenda sale, no desde el abono. Mientras no hay venta no se debe nada. Lo leen la pantalla CLAURE,
    `fn_claure_cuenta` y el aviso del cierre de caja sin cambiar. Prueba: `pnpm pruebas:claure-apartados-y-pedidos-web`.
    **Gastos por empresa (actividad 8, 20261029044000):** `gasto_reparto_claure(categoria, pct_claure)` (tabla con RLS y sin políticas: se lee por funciones) dice qué parte de cada categoría de gasto de una sede donde opera CLAURE es de
    CLAURE; de fábrica alquileres, luz, servicios básicos y mantenimiento 50 %, y las categorías nuevas `limpieza` y `bolsas` 100 %. `fn_claure_gastos_base` (interna) saca la parte de cada gasto vigente desde el arranque de la
    cuenta; `fn_claure_gastos()` (candado de `fn_claure_cuenta`) la lista para la web (`getCuentaClaure` → `GastoClaure`, `resumenClaure(filas, pagos, gastos)`: la suma BAJA el saldo; tarjeta «Gastos suyos» y tabla en la pantalla
    CLAURE). El Diario (`fn_asientos_claure`, redefinida) reclasifica la parte sin IGV del gasto de CAYLA a la 479 al debe, así que el Estado de resultados la deja fuera; el aviso del cierre (`fn_claure_cierre`, parchada) la resta y la dice
    en `hoy.gastos` (`cierre-claure-reglas.ts`, `CuentasConClaudia`). Gasto rápido: «Bolsas» y «Limpieza» van a sus categorías propias (`categoriasDeAntes: ["suministros"]` reconoce los de antes). Prueba:
    `pnpm pruebas:claure-gastos-por-empresa`.
    **El IGV se le descuenta a Claudia (actividad 10, 20261029142000; Felipe 2026-10-29):** la boleta sale con el RUC de CAYLA, que declara y paga ese IGV, así que lo que se le debe es
    cobrado − devuelto − **IGV** − comisión − pagado − gastos suyos. En la web, `resumenClaure` y `seLeDebeDeFila` (`cuenta-claure-reglas.ts`) restan el IGV neto (el de una devolución viene en
    negativo); en la base, `fn_claure_cierre` (cinco reemplazos anclados) lo resta del saldo y del saldo anterior y trae `hoy.igv`. Cuadra con el Diario: la 479 ya era la parte sin IGV.
    `pnpm pruebas:claure-igv`.
    **Servicios al 100 % (actividad 12, 20261029153000):** solo datos de `gasto_reparto_claure`: `servicios_basicos` pasa de 50 a 100 (si sigue en 50) y `agua` e `internet` nacen en 100; `luz`, `alquileres` y `mantenimiento` siguen en 50. Gasto rápido manda «Luz»
    a la categoría `luz` (`categoriasDeAntes: ["servicios_basicos"]` reconoce los de antes) y agua, internet y baño a `servicios_basicos`. `pnpm pruebas:claure-servicios-100`.
    **Pérdidas y dañadas por dueño (actividad 14, 20261029154000):** `fn_movimiento_es_de_claure(empresa_id, sede, cuándo)` (interna; la regla de `fn_item_es_de_claure` pero para el libro: dueño `movimientos.empresa_id` = CLAURE, sede de CLAURE y desde el
    arranque de su cuenta). Pérdidas (`fn_perdidas_hechos`: el movimiento y la anulación), la calidad de dañadas (`fn_calidad_danadas`: devoluciones y anulaciones), el Diario (`fn_asientos`, 6951 de mermas) y las mermas sin costo del Estado de resultados
    (`fn_estado_resultados`) apartan lo de CLAURE. NO cambian las pérdidas en traslados (`fn_perdidas_de_traslados`), Frescura del piso, el Resumen por variante ni el piso. `pnpm pruebas:claure-perdidas-y-danadas`.
    **El Balance sin el stock de CLAURE (actividad 15, RETIRADA):** lo hace el ADR-0558 (`20261028212000`, ya en producción: `fn_bal_stock` resta las unidades de otro dueño y `fn_bal_causas_mercaderia` no cuenta sus movimientos). La cadena de CLAURE va después y solo cambia la deuda: `fn_asientos_claure` reclasifica a la 479 (lo cobrado sin IGV) y la 4699 queda sin movimiento. `balance_claure.mjs` prueba que el Balance y la 201 del Diario se mueven igual.
    **El Yape de Claudia, fuera de los números de CAYLA (ADR-0638, 20261110001000 a 003000):** la cuenta «Yape de Claudia · LIM» (`cuentas_dinero.empresa_id` = CLAURE) no suma: `fn_cuenta_es_de_casa(cuenta)` es la pregunta única; `fn_dinero_libro` no devuelve sus líneas; `fn_asientos_claure` asienta `claure_fuera` con `fn_claure_fuera` (interna). `fn_cuentas_de_otras_empresas()` → `getCuentasDeOtrasEmpresas` (`lib/cuenta-claure.ts`) la muestra aparte: nota en Dónde está, «Su Yape» en `CuentaClaure` y fila de solo lectura en `VistaDinero`. Prueba: `pnpm pruebas:fuera-de-cayla`.
    **«¿Me alcanza?» sin la plata de Claudia (actividad 16, 20261029160000):** `fn_claure_saldo_a(corte)` (interna: lo que se le debe a esa fecha en todas las sedes donde opera, la misma cuenta que la pestaña CLAURE) y `fn_flujo_caja_proyeccion` parte de
    `fn_flujo_disponible − max(saldo, 0)` y trae `de_claudia`. NO cambia `fn_flujo_disponible` (lo usa el flujo real, que debe cuadrar con las cuentas) ni los cobros futuros. Web: `Proyeccion.deClaudia`, la nota de «¿Me alcanza?» (`alcanzaPulso`) y
    la tarjeta «Hoy tienes» de la caja próxima. `pnpm pruebas:claure-proyeccion`.
    **La pantalla del reparto (actividad 17, 20261029161000):** Configuración ▸ «Gastos con CLAURE» (`/configuracion?tab=claure`, solo el líder; módulo `configuracion`, sin módulo nuevo): `fn_reparto_claure()` lista las categorías de gasto activas con su parte y `guardar_reparto_claure(categoria, pct)` la fija (0 a 100),
    firma al responsable, guarda `actualizado_por` y deja el antes y el después en `configuracion_historial` (`que = 'reparto_claure'`). Web: `lib/reparto-claure.ts` (carga), `lib/reparto-claure-reglas.ts` (lee, valida, dice en palabras de tienda) y `components/ConfiguracionRepartoClaure.tsx`
    (cada casilla se guarda sola al salir de ella, como «Caja y avisos»). Un cambio de porcentaje vale también para los gastos de antes (la parte se calcula al leer). `pnpm pruebas:claure-reparto-pantalla`.
    **Los cambios con prendas de CLAURE (actividad 13, 20261029162000; Felipe 2026-10-29: «la plata sigue a la prenda que se lleva la clienta», en la deuda y en el Diario):** `fn_claure_cambios(desde, hasta, sedes)` (interna) dice cuánto le suma o resta cada cambio
    a lo que se le debe: la plata de lo que se devolvió (la parte pagada en cuentas de CAYLA, por la proporción de los pagos de la venta original; el efectivo no cuenta) pasa del dueño de ESA prenda a los dueños de lo que se lleva (el dueño de cada movimiento
    de salida, a lo que valga cada una), y la diferencia pagada o devuelta en una cuenta de CAYLA va a los dueños de lo que se lleva. `fn_claure_filas` los lista CONTADOS (antes «por revisar»; `fn_claure_saldo_a`, la proyección y la pestaña los toman solos),
    `fn_claure_cierre` los suma como cobrado (si suben) o devuelto (si bajan) y `fn_asientos_claure` mueve la parte sin IGV entre 7011 y 479 (`claure_cambio`). No toca el costo (el Diario sigue ajustando solo la diferencia de costo). `pnpm pruebas:claure-cambios`.
    **«Se queda con Claudia» (actividad 11, 20261029144000; Felipe 2026-10-29):** un destino más del traslado del cierre de caja (`caja_traslados.destino = 'claudia'`, solo en una tienda donde opera CLAURE; `cerrar_caja` lo exige) para el
    efectivo de CAYLA que ella guarda. Sale del cajón y baja lo que se le debe: `fn_claure_cierre` lo resta del saldo y trae `hoy.efectivo_claudia`, `fn_claure_pagos` lo lista («Efectivo del cajón · tienda»), el Diario lo asienta 479 al debe / 101 al
    haber (`traslado_claudia`, en `fn_asientos_dinero_y_caja`), el libro (`fn_dinero_libro`) lo deja sin cuenta y el flujo (`fn_flujo_lineas`) lo cuenta como `pago_claure`. Web: `destinosDelCierre` (`caja-cierre-reglas.ts`) y la vista previa
    `vistaPreviaSeQueda` (`cierre-claure-reglas.ts`) en `CerrarCajaModalV2`. `pnpm pruebas:claure-efectivo-claudia`.
  - **Las máquinas de cobro y la comisión real (ADR-0429, 2026-10-16; decisión 3 del ADR-0417):** tablas `pos_maquinas` (Izipay,
    Vendemás, cada una con su cuenta «por depositar» 1 a 1), `pos_maquinas_sedes`, `pos_tarifas` (con vigencia), `pos_abonos_lotes`
    (qué días cubrió cada depósito) y `cobros_resellados` (el rastro de la corrección del histórico). El destino por defecto sigue en
    `medios_de_cobro` (ahora con `qr`); el sello (`fn_cuenta_sellada`) valida la máquina elegida con `fn_pos_cuenta_sirve_en_sede`.
    Vender: `vender/page.tsx` lee `fn_pos_maquinas_de_sede` → `PuntoDeVenta` (`pagoNuevo`, `cuentaPorDefecto` de `lib/vender-reglas.ts`)
    → `HojaDeCobro` pregunta «¿Con qué máquina?» donde hay dos → `p_pagos[].cuenta_id` → `registrar_venta`. Cuentas y dinero: el
    «Depósito de la máquina» del modal de movimientos lee `fn_pos_pendientes` y llama `registrar_abono_pos` (`validarAbonoPos`,
    `resumenAbono`); el aviso de atraso sale de `fn_pos_alertas` (`avisosDeMaquinas`). Configuración ▸ Cuentas y cobros: la tarjeta
    «Máquinas de cobro» (`fn_pos_maquinas`) y `TarifaMaquinaModal.tsx` → `guardar_pos_tarifa`. Migraciones `20261016173000` (con
    `fn_pos_sembrar_maquinas_en_tiendas`, que también llama `seed.sql`), `182000`, `190000`, `191000` y la de datos `193000`
    (`fn_resellar_cobros_a_maquinas`, solo desde una migración).
  - **La salida del banco de la planilla que Dynamic paga (ADR-0567, 2026-10-29; migraciones `20261029052000`, `053000`, `054000`, sin pegar):**
    `fn_planilla_salidas_por_registrar` (lee `public.v_planilla_pagada`, `periodo_grupo_pago` y `datos_personales.entidad_bancaria` con
    `fn_banco_del_colaborador`; líder que ve la planilla en Dynamic) → `lib/cuentas-dinero.ts` (`getPlanillaPorRegistrar`,
    `getPlanillaParaElInicio`, `getPlanillaParaElObservatorio`, una sola lectura) → `lib/planilla-salidas-reglas.ts` (`avisosDePlanilla`,
    `planillaParaElInicio`, la hoja) → el aviso de `CuentasPanel` (`CuentasDinero.tsx`), «Te toca» del Inicio (`lib/inicio-avisos.ts`, clave
    `planillaSalidas`) y «Por revisar» del Observatorio (`avisoPlanillaObs`). La hoja `components/finanzas/dinero/SalidasPlanillaModal.tsx` →
    `registrar_salidas_planilla` (llama a `registrar_movimiento_dinero` y enlaza en `planilla_salidas`) y `fn_planilla_salidas_sueltas`.
    Configuración ▸ Cuentas y cobros ▸ «De qué cuenta sale la planilla» → `guardar_cuenta_planilla` / `fn_planilla_cuentas` (tabla
    `planilla_cuentas`).
  - Configuración ▸ Cuentas y cobros ▸ «Editar» (`components/finanzas/EditarCuentaModal.tsx`, `lib/cuenta-editar-reglas.ts`;
    migración `20260925210100`) → `fn_cuenta_dinero_detalle` (qué se puede cambiar y quién la usa, leído de las llaves
    foráneas con `fn_usos_cuenta_dinero`), `editar_cuenta_dinero`, `eliminar_cuenta_dinero` (borra solo una cuenta que
    nada apunta) y `archivar_cuenta_dinero`. Solo el líder.
  - `/finanzas/reportes` — **Estados financieros** (ADR-0585, 2026-10-30; rediseño en vidrio: ADR-0611, 2026-11-05; la URL y la clave de módulo `reportes_financieros` no
    cambiaron): cuatro pantallas bajo un layout propio (`app/(app)/finanzas/reportes/layout.tsx`: la tela `TelaHilos`, la letra Inter de `lib/letra-estados.ts` y la clase `estados-vidrio`; estilos en
    `app/estilos/vidrio/estados.css`), con la cabecera común `components/finanzas/estados/CabeceraEstados.tsx` (las cuatro pestañas de `ESTADOS`, `lib/estados-financieros-reglas.ts`; las fechas de
    `SelectorPeriodo.tsx`; y `MenuContador.tsx`, «Para el contador»). Cada estado se arma con `EstadoVidrio.tsx` (`HeroeEstado` + un gráfico + `PartesDelEstado` + `LibroDelContador`) y lo demás va en «Ver más» (`MasDelEstado`). Las fechas
    viven en la URL (`?mes=`, `?desde=&hasta=`; `lib/estados-periodo.ts`). Quién ve CAYLA entera: `veEstadosFinancierosDeTodoDe` / `veDiarioDeTodoDe` (`lib/persona-actual.ts`) ↔ `fn_ve_estados_financieros_de_todo`,
    `fn_ve_diario_de_todo` y `fn_exigir_estados_financieros_de_todo` (migración `20261030235000`).
    - `/finanzas/reportes` Ganancias y pérdidas → `lib/estados-ganancias.ts`, `lib/ganamos-reglas.ts` → `lib/resultados.ts` (`fn_estado_resultados`, `fn_campanas_reporte`, `fn_periodos_mes`), `lib/presupuesto.ts` (`fn_presupuesto_vs_real`); la línea de 13 meses,
      `LineaDeGanancias.tsx` + `lib/estados-serie.ts` (`getResultadoPorMes`); en «Ver más» (`MasDeGanancias.tsx`), `EstadoResultadosPanel.tsx` con «De dónde sale» (`fn_diario_entero`, en una lectura: `lib/diario-entero.ts`; si la base no la tiene, `fn_diario` por páginas; ADR-0761). `presupuesto` redirige aquí; `campanas` es una página
      interna con su vuelta (`CampanasPanel.tsx`). El cuadre con Ventas: `CuadreVentas.tsx`, `lib/cuadre-ventas.ts` (`fn_cuadre_ventas_finanzas`, ADR-0609).
    - `/finanzas/reportes/flujo` Flujo de efectivo → `lib/estados-flujo.ts`, `CascadaDeColumnas.tsx`; en «Ver más», `components/finanzas/estados/PlataPanel.tsx` (`MasDelFlujo`), `lib/plata-reglas.ts` →
      `lib/flujo-caja.ts` (`fn_flujo_caja_real`, `fn_flujo_caja_proyeccion`); «¿Y si…?» es `EscenariosPanel.tsx` adentro (`escenarios`
      redirige a `flujo#y-si`), con el último mes de `lib/resultados.ts` y, para decir «cuánto hay que vender» con IGV, `lib/igv-ventas.ts` (`fn_igv_de_las_ventas`,
      `fn_cuadre_ventas_finanzas`; ADR-0624, act. 2026-12-07). Arranca en la tienda de `?sede=` si es una de las suyas (`tiendaInicial`): el
      aviso de una tienda que perdió la lleva (`hrefEscenarios`, ADR-0585). Lo que el Flujo no cubre: `arranques` de `fn_flujo_caja_real` y `loQueNoCubre` (ADR-0609).
    - `/finanzas/reportes/balance` Balance general → `lib/estados-balance.ts`, `TubosDelBalance.tsx`, `EcuacionDelBalance.tsx`; `components/finanzas/BalancePanel.tsx` (la vista cuando no cuadra y «Ver más»),
      `lib/vale-reglas.ts` → `lib/balance.ts` (`fn_balance_general`, `fn_conciliacion_contable`, `fn_balance_por_tienda`,
      `fn_saldos_iniciales`; los registra el líder con `registrar_saldo_inicial`). Tabla `saldos_iniciales`. Desde la 8a de ADR-0739
      (`20261208225000`), `fn_balance_por_tienda` trae `telas`, `en_proceso` y `a_prueba` (solo en un Taller) y el Taller tiene su rinde; lo que
      tiene una sede lo suma una sola función (`tieneLaSede`, `lib/balance-reglas.ts`).
      **Desde 2026-12-24 (ADR-0777, `20261224194000`, aún no está en producción):** `fn_conciliacion_contable` pregunta por conjunto y arma el libro del
      dinero una vez; el cuerpo de `fn_bal_dinero`, `fn_bal_causas_dinero` y `fn_bal_otro_camino` vive en su `…_de`, interna, que lo recibe armado (ahí se
      ancla una migración que los parche). `fn_bal_causas_mercaderia` lleva escritas adentro la regla del costo y la del dueño; `fn_bal_stock_lineas`, la del
      dueño. La página pide primero lo de hoy y después los cierres con los que compara; los sueldos sin provisionar salen de `getSueldosEstimados`
      (`lib/balance.ts`) y si la cuenta ve la planilla lo dice lo de cada tienda (`veLaPlanillaEnElBalance`, `lib/estados-balance.ts`).
    - «¿Y si…?» (Flujo, `EscenariosPanel.tsx`) lee además `fn_entregas_del_taller` (`getEntregasDelTaller`, `lib/flujo-caja.ts`; migración
      `20261208232000`, ADR-0739 8c): una sola tienda le pasa al Taller su parte (`factorDelTaller`, `lib/flujo-caja-reglas.ts`).
    - Producción ▸ Órdenes, «Precio sugerido» (`components/orden-pagina/PrecioSugeridoTaller.tsx`, `lib/parametros-taller-reglas.ts`) →
      `fn_parametros_taller` y `guardar_parametros_taller` (migración `20261208233000`, ADR-0739 8d).
    - `/produccion/ventas` Ventas del Taller → `components/produccion/VentasDelTallerVista.tsx`, `lib/ventas-del-taller-reglas.ts` →
      `lib/ventas-del-taller.ts` (`fn_ventas_del_taller`, migración `20261208234000`, ADR-0739 actividad 9). Sin `verDinero`: la ve quien trabaja en el Taller.
    - `/finanzas/reportes/patrimonio` Cambios en el patrimonio → `lib/estados-patrimonio.ts`, `LineaDePatrimonio.tsx`, `components/finanzas/estados/PatrimonioPanel.tsx`, `lib/patrimonio-reglas.ts`
      → `getPatrimonioCambios` → `fn_patrimonio_cambios` (migración `20261030235100`) y, con otras fechas, `getPatrimonioEnFechas` → `fn_patrimonio_en_fechas` (migración `20261105230000`, en producción desde el 2026-11-05).
    - Las recomendaciones de cada una (`components/finanzas/estados/Recomendaciones.tsx`) salen de su `*-reglas.ts`, sin RPC propia.
    - `/finanzas/reportes/cuentas` (`?cuadro=saldos` → `SaldosPanel`, `fn_saldos_por_cuenta`; `?cuadro=diario` → `DiarioPanel`, `fn_diario_entero`; los dos por
      `saldosDelMes` y `diarioDelMes` de `lib/contador.ts`): los dos cuadros que no son un estado. Se llega desde «Para el contador» (`opcionesDelContador`, `lib/contador-reglas.ts`), que también descarga cada archivo.
    - `GET /finanzas/reportes/periodo?sede=&mes=` (route handler, ADR-0611): lo que el calendario pide al abrirse. Sin `mes`, cuánto se ganó cada mes (`getResultadoPorMes`, para sus barritas); con `mes`, lo vendido por día (`getVentasDelMes` →
      `fn_rendimiento_serie`, para sus puntos). Repite el candado del módulo porque una ruta no hereda el del layout. Es de apoyo: si falla, el calendario funciona igual.
    - `GET /finanzas/reportes/descargar?archivo=&mes=` (route handler) → `lib/contador.ts` + `lib/contador-reglas.ts`: un CSV por
      archivo (los cuatro estados con sus cuentas, los saldos por cuenta y el libro diario), con las mismas lecturas de cada pantalla
      más `fn_saldos_por_cuenta` (migración `20261031120000`) y `fn_diario_entero`. Lo pide el «Descargar Excel» de cada cuadro
      (`DescargarCuadro`, `components/finanzas/estados/DescargarContador.tsx`).
  - Deshacer (tarea 21 de «Las 36», 2026-11-09): `anular_pago_compra` desde `components/AnularPagoModal.tsx` (factura de Compras, `ComprobantePagos`), `quitar_comprobante_de_gasto` desde la hoja del gasto (`GastosPanel`), `fn_anulados_de_compra` → lo anulado de la factura (`getAnuladosCompra`). Lo anulado vive en `documentos_anulados`. La factura tardía (tarea 20): `fn_fecha_contable` → `components/finanzas/gastos/useFechaContable.ts`; `fn_gastos_papeles_tardios` → `lib/gastos.ts`. El IGV cambiado desde el cierre (tarea 19): `fn_igv_cambios_desde_cierre` → `getIgvCambiado` (`lib/impuestos.ts`) → `AvisoIgvCambiado` en Impuestos y Cierre.
  - `/finanzas/impuestos` → `lib/impuestos.ts` → lecturas de IGV y registros (`parametros_tributarios` con vigencia y
    correcciones; se lee con `fn_tasa_igv`/`fn_parametro_tributario`, nunca directo).
  - `/finanzas/impuestos/sire` (ADR-0601, «Comparar con SUNAT»; `?registro=ventas` para el RVIE) → `lib/sire.ts` → `fn_sire_propuesta` (la
    propuesta vigente del SIRE, jsonb) y `fn_impuestos_registro_compras` o `_ventas` (los mismos registros del contador), cruzados por
    `lib/sire-cruce-reglas.ts` (`cruzarCompras`, `cruzarVentas`). Se sube con
    `guardar_propuesta_sire` desde `components/finanzas/SubirPropuestaSireModal.tsx`: el txt (o el .zip, `lib/zip-leer.ts`) lo lee
    `lib/sire-propuesta-reglas.ts` en el navegador. Tablas `sire_propuestas` y `sire_lineas` (migración `20261102202000`; nunca se borra:
    otra subida del mes es otra versión). Cada diferencia se resuelve con `resolver_diferencia_sire` / `deshacer_resolucion_sire`
    (`components/finanzas/ResolverDiferenciaSireModal.tsx`; tabla `sire_resoluciones`, migración `20261102203000`: deshacer no borra).
    El mismo cruce, resumido (`getEstadoSire`, `lib/sire-estado-reglas.ts`), suma líneas a «Antes de declarar» de `/finanzas/impuestos` y
    un aviso que no bloquea a la unidad «empresa» de `/finanzas/cierre` (`conChequeoSire`).
    `GET /api/sire/propuesta` (cron de Vercel, del 2 al 10 a las 8:30 de Lima) trae las dos propuestas del mes anterior de la API del
    SIRE (`lib/sire-api.ts`, solo lectura; credenciales `SIRE_*` en variables de entorno) y las guarda con `guardar_propuesta_sire_api`
    (solo `service_role`, migración `20261102204000`; no repite una versión igual). Sin credenciales responde «omitido».
  - `/finanzas/cierre` → `lib/cierre.ts` → cerrar/reabrir período, `fn_diario` (lo congelado si el mes está cerrado).
    Tablas `periodos`, `periodo_cierres`, `diario_cerrado` (con hash); disparadores de bloqueo por fecha en gastos, compras
    y sus pagos y notas, reembolsos, activos, movimientos de dinero, ventas de prueba y costo de lo vendido.
  - `/finanzas/resumen` → también «Cada sede, junta» (tarea 27 de «Las 36», 2026-11-06): `getEstadoResultados` + `getBalancePorTienda` → `lib/sedes-juntas-reglas.ts` → `components/finanzas/SedesJuntas.tsx`. Los sueldos estimados de un tramo se piden en un solo lugar (`hastaDeLaProvision`, `lib/planilla-provision-reglas.ts`).
  - **Desde 2026-12-30 (ADR-0786, `20261230230000`, aún no está en producción y nace apagado):** las lecturas pesadas de Finanzas piden turno en
    la base (`retail.fn_cupo_de_lectura_pesada`: la llaman `fn_asientos`, `fn_dinero_libro_armar`, `fn_resumen_finanzas_partes`,
    `fn_costo_estimado_resumen` y `fn_finanzas_confianza`); la que no cabe vuelve con `PT429` y el cliente de Supabase del servidor la reintenta en
    orden (`lib/lectura-ocupada.ts`, dentro del `fetch` por petición de `lib/consultas-por-peticion-servidor.ts`); si vence sus 20 s, el panel dice
    «Finanzas está ocupada». «Te toca» se pide al abrir Finanzas y no en cada cambio de ruta (`lib/finanzas-te-toca-reglas.ts`), y `PreciosEnVivo`
    no rehace las pantallas bajo `/finanzas` (`lib/precios-en-vivo-reglas.ts`).
  - `/finanzas/resumen` → **desde 2026-11-13, por bloques (ADR-0661)**: el Resumen se lee en TRES lecturas a la vez de
    `fn_resumen_finanzas_partes` (`lectorDelResumen`, `lib/resumen-finanzas.ts`; los grupos y cómo se juntan en `lib/resumen-finanzas-partes.ts`;
    `fn_resumen_finanzas` es su envoltorio con todas las partes, migración `20261113235000`). La página espera solo la rápida (`rapido`) y le pasa
    lo demás al panel como promesas (`LecturasDelResumen`); cada bloque de `components/finanzas/ResumenFinanzas.tsx` hace `use()` de lo suyo dentro
    de su `Suspense`, con `EsperaBloque` (`components/finanzas/bolsillos/EsperaBloque.tsx`) en su lugar. Las cuentas que cada bloque arma con lo que
    le llegó viven en `lib/resumen-bloques.ts` (`armarCaja`, `armarMes`). Una «puerta» deja correr primero la rápida y el mes. Los logs:
    `finanzas_resumen_ms` (las 13 partes) y `finanzas_resumen_bloque` (cuándo pudo dibujarse cada bloque). Sin la función por partes, lee la entera
    una vez y la reparte.
    **Desde 2026-11-14 (ADR-0661, actualización):** el grupo del mes trae el presupuesto y, mirando CAYLA entera del 1 a hoy, la parte `balance`, los
    tres con UN estado de resultados (`fn_presupuesto_vs_real_de` / `fn_balance_por_tienda_de` lo aceptan ya armado; migración `20261114005000`;
    `getBalancePorTiendaDeFilas`, `lib/balance.ts`). «Movimientos» pide sus días con `fn_flujo_caja_real_dias` (`getFlujoRealDias`,
    `lib/flujo-caja.ts`; migración `20261114010000`), que lee los saldos una vez por fecha; sin ella, día por día como antes.
    **Desde 2026-12-23 (ADR-0769, `20261223214000`):** el libro del dinero (`fn_dinero_libro`) se arma UNA vez por lectura en «Movimientos», en el
    Flujo, en la proyección y en lo rápido del Resumen. Lo arma `fn_dinero_libro_armar` y se lee solo por `fn_dinero_libro_al`; el cuerpo de los
    saldos, las líneas, lo de antes del arranque, lo que no tiene cuenta y la proyección vive en su `…_de`, interna, que lo recibe ya armado. Una
    migración que parche una de ellas ancla en la `…_de`. La web no cambia.
    **Desde 2026-12-24 (ADR-0774, `20261224171000`):** el diario del mes en curso se arma UNA vez en Balance y en la
    lectura del mes del Resumen. Lo arma `fn_diario_armar`; el cuerpo de `fn_estado_resultados` vive en `fn_estado_resultados_de` y, como
    `fn_balance_por_tienda_de`, lo recibe ya armado (`retail.diario_armado`: las líneas y las fechas que cubren). Si la lectura del mes falla, la
    página ya no pide aparte el balance ni el estado de resultados (`fallaDelGrupo`, `lib/resumen-finanzas-partes.ts`). En la misma migración,
    `fn_cuadre_ventas_finanzas` y `fn_costo_estimado_resumen` hacen menos trabajo por venta, con las mismas cifras.
  - `/finanzas/resumen` → **desde 2026-11-09, camino «A · Bolsillos» (ADR-0493, actualización 2026-11-09)**: las fechas con `SelectorPeriodo`
    (`leerPeriodo`/`periodoAnterior`, `lib/estados-periodo.ts`); «Libre para usar» y sus bolsillos (`lib/bolsillos-reglas.ts` →
    `components/finanzas/bolsillos/SaldoLibre.tsx`); «Noviembre va así» (`lib/te-deja-mes-reglas.ts` + `equilibrioMes` → `TarjetaMes.tsx`);
    «Próximos» (`lib/proximos-reglas.ts` → `Proximos.tsx`); «Movimientos» (`fn_flujo_caja_real` por día, `lib/movimientos-resumen-reglas.ts` →
    `Movimientos.tsx`, Server Component en su `Suspense`); las preguntas (`Preguntas.tsx`) y las hojas de detalle (`lib/hojas-resumen-reglas.ts` →
    `HojasResumen.tsx`, la de la ropa con `getValorInventario`). `TresRespuestas`, `CajaProxima` y `EquilibrioMes` se borraron. Lo de abajo es la historia.
  - `/finanzas/resumen` → el tablero que junta lo anterior (F10). Desde El telar (2026-10-23, ADR-0493) lee, además de
    `fn_resumen_finanzas` (los avisos de hoy) y `fn_finanzas_confianza` (del mes elegido), `fn_estado_resultados` del mes de la barra
    y del tramo con que se compara (`lib/resultados.ts`), y `fn_rendimiento_serie` por tienda si la cuenta ve Rendimiento
    (`lib/resumen-telar.ts`). Lo dibujan `lib/resumen-telar-reglas.ts` (la respuesta y el orillo) y `lib/recorrido-plata-reglas.ts` →
    `components/finanzas/RecorridoPlata.tsx` (el recorrido de la plata). **Desde 2026-10-24 (ADR-0493, actualización)**, cinco piezas más:
    **Desde 2026-10-26 (ADR-0493, actualización c):** abre con `lib/tres-respuestas-reglas.ts` → `TresRespuestas.tsx` (tienes / debes pronto / te deja), va a ancho completo (desde la actualización d de ese ADR, como todo Finanzas: `/finanzas` salió de `CON_TOPE_DE_ANCHO`), y suma la inversión en mercadería tras bandera: `lib/inversion-mercaderia-reglas.ts` (etapas del plan, formas de pagar, la caja con la compra), `lib/inversion-mercaderia.ts` (el lector: hoy `null`, la base aún no lo trae), `InversionMercaderia.tsx`, `AjustesResumen.tsx` (+ `lib/ajustes-resumen-reglas.ts`, `useAjustesResumen`); `cajaProxima` acepta `inversion` y mira seis semanas.
    `lib/caja-proxima-reglas.ts` → `CajaProxima.tsx` («Tu caja en las próximas dos semanas»; su lectura propia es `getFlujoProximo` →
    `fn_flujo_caja_proyeccion`, la de Dinero ▸ Flujo, porque `fn_resumen_finanzas` recorta los cobros y solo trae el flujo mirando CAYLA entera),
    `lib/resumen-cambios-reglas.ts` → `CambiosDelMes.tsx` (lo que más se movió contra el mismo tramo del mes pasado, con `conceptosER`),
    `lib/equilibrio-mes-reglas.ts` → `EquilibrioMes.tsx` («¿Ya pagaste el mes?», que reemplazó a la línea de ventas contra la meta),
    `lib/de-cada-cien-reglas.ts` → `DeCadaCien.tsx` («De cada S/ 100», sobre el recorrido) y `Confianza.tsx`, que pasó de tarjeta al fondo a
    franja bajo la respuesta. Sin migración ni RPC nuevos.
    **Desde 2026-10-29 (ADR-0579, pulido del Resumen):** `RecorridoPlata.tsx`, `DeCadaCien.tsx` y `lib/de-cada-cien-reglas.ts` ya no existen: «A dónde va la plata» es `AdondeVaLaPlata.tsx` (anillo sobre `recorridoPlata`); `VendidoPorSede.tsx` junta el orillo con `Confianza.tsx` (ahora `ConfianzaChip` y `ConfianzaDetalle`, ya no franja); `TresRespuestas` reparte lo que tienes entre CAYLA y CLAURE y lista las deudas con su fecha (`lib/tres-respuestas-reglas.ts`); `Linea` acepta `bajoReferencia` y `minimo`; `InversionMercaderia` va al final y siempre se ve. Sin migración ni RPC.
    «¿Ya pagaste el mes?» (`lib/equilibrio-mes-reglas.ts`) suma lo que falta del mes en curso con `getFaltaDelMes` (`lib/resultados.ts`, `fn_lo_que_falta_del_mes`, 20261105220000).
  - `/configuracion` gana Empresa (solo lectura), Cuentas y cobros, Caja y avisos (`parametros_finanzas`), Presupuesto e
    Impuestos; Tiendas y caja sumó una hora de cierre (`ubicaciones.hora_cierre`) que Caja usa para «al ritmo de hoy»; desde el 2026-11-10 (ADR-0642) esa hora sale del horario por días de Tienda web ▸ Conf. Tienda (`fn_hora_cierre_de` y `fn_horas_de_cierre`, que también miran los cierres por fecha) y la columna queda solo como respaldo de una sede sin horario por días.
  - `/tienda-web/ajustes` (ADR-0408, actividad 6; fue la pestaña `/configuracion?tab=tienda-web` hasta ADR-0430; módulo `ajustes_web` «Datos y plazos de la tienda web» desde 20261016223000, antes `configuracion`) → `lib/configuracion.ts`
    `getConfiguracionTiendaWeb` (`fn_configuracion_tienda_web`) + `lib/tienda-web-reglas.ts` (puro: la regla de qué le falta a una
    tienda para verse en la web, los plazos y la guía de foco) + `lib/sugerencias-tienda-web.ts` → `ConfiguracionTiendaWeb.tsx` →
    RPC `guardar_sede_tienda_web`, `guardar_whatsapp_tienda` (el WhatsApp es el mismo del QR del club) y
    `guardar_parametros_tienda_web`, firmadas con el responsable. Tablas `ubicacion_datos_web` y `configuracion_tienda_web`
    (**sin pegar en producción**). La tienda las lee con `tienda_sedes()` (§3.y).
    **Desde el 2026-10-26 (ADR-0518, «Conf. Tienda»):** la pantalla es una fila de puertas (`components/tienda-web-conf/PuertaDeTienda.tsx`, `Fachada.tsx`) y el taller
    de la tienda abierta con su teléfono en vivo (`TelefonoDeTienda.tsx`); el horario por días (`HorarioSemanal.tsx`, gestos en `lib/horario-edicion-reglas.ts`), los
    cierres (`CierresDeTienda.tsx`) y el reloj del pedido con la escala de stock (`RelojDelPedido.tsx`) son piezas propias. RPC nuevas, todas del módulo `ajustes_web`:
    `guardar_orden_tiendas_web`, `guardar_mapa_tienda_web`, `guardar_foto_tienda_web` (sube antes al almacén `retail-tiendas` con `lib/foto-de-tienda.ts`),
    `guardar_horario_tienda_web` y `guardar_cierres_tienda_web`; tablas `ubicacion_horario_web` y `ubicacion_cierres_web` y columnas `orden`, `mapa_url`,
    `foto_ruta` (migración `20261026162000`, **sin pegar en producción**). Las reglas compartidas con la tienda online viven en
    `packages/shared/src/tienda-web-sede.ts` y `horario-de-tienda.ts`; la tienda las lee en `apps/tienda/lib/tiendas.ts` y dice «Abierta ahora» en
    `apps/tienda/components/EstadoDeTienda.tsx` (calculado en el navegador, hora de Lima).
- **Rendimiento con meta por persona** (ADR-0219, ADR-0325; módulo `rendimiento`, sin módulo nuevo — D-157):
  - `/rendimiento` (`?vista=hoy|semana|mes`, `?sede=`) → `lib/rendimiento.ts` (`leerPantallaRendimiento`: `fn_rendimiento_equipo` para los rankings, y `fn_metas_equipo`, `fn_rendimiento_serie`,
    `fn_metas_historial` para el panel; el panel es una lectura secundaria: si la base no lo tiene la pantalla sigue con los rankings y lo dice) + `lib/rendimiento-meta-reglas.ts` (puro: ventanas Hoy/Semana/Mes,
    cifras, orden, asignado contra la meta de la sede, ritmo del turno, validación de un cambio) + `components/rendimiento/MesaRendimiento.tsx` y sus piezas (desde ADR-0610; la meta se cambia en `FilaAbierta.tsx` → RPC `fijar_meta_persona`, y el detalle de esta pantalla está en la sección de ADR-0610, más abajo). El Admin abre en «Todas» (una tarjeta por tienda).
  - `/` (Inicio) de una integrante con meta → `lib/inicio.ts` (`getMiMeta`: `fn_mi_meta` + `fn_mis_ventas_por_dia`) + `lib/mi-meta-reglas.ts` (puro) + `components/inicio/MiMeta.tsx`
    («Tu meta de hoy», «Tu mes» y el gráfico con solo lo suyo). «Tus ventas» sale de `fn_mis_ventas_del_dia`. Sin meta el Inicio queda como estaba.

- **CAYLA Global** (ADR-0275, módulo `cayla_global`, «módulo del Admin»): la vista de toda la empresa. No es una ruta
  sino una PERSPECTIVA: la cookie `cayla_ubicacion_activa` vale `global` (la escribe `app/actions/ubicacion.ts` tras
  `fn_ve_modulo('cayla_global')`), `lib/persona-actual.ts` pone `vista = "global"` y filtra `modulos` con
  `lib/vista-global.ts` (`MODULOS_DE_LA_VISTA_GLOBAL`: Clientas, las seis de Finanzas —que abren en «todas» con
  `verDeLaVista`—, Configuración y Actividad), y `proxy.ts` manda cualquier otra ruta a `/global/elige-sede`.
  - `/global` («Salud del negocio») → `lib/cayla-global.ts` (`fn_global_cobertura`: con qué datos cuenta, por sede) y
    `lib/cayla-global-tablero.ts` (reglas puras). El tablero completo espera la maqueta `docs/maquetas/cayla-global-2026-09/`.
    Sección «¿El sistema ya puede recomendar?» (ADR-0346, motor de demanda etapa 0) → `lib/motor-demanda.ts`
    (`fn_motor_demanda_preparacion`) + `lib/motor-demanda-reglas.ts` (90 % sostenido 14 días, piso cuadrado, almacén contado) +
    `components/motor-demanda/PreparacionMotor.tsx`.
    Producción ▸ «Nueva orden», bloque «Lo que dice el motor de demanda» (ADR-0347, al lado de la curva de siempre) →
    `lib/decision-produccion.ts:leerLaRed({ conMotor: true })` → `getMotorDeLaRed` (`lib/motor-demanda.ts`: `fn_motor_demanda_preparacion` + `fn_demanda_sede` por
    tienda; solo Órdenes, el Resumen no lo lee) + `lib/demanda-reglas.ts` (ritmo de cada prenda apoyado en su grupo, curva del motor, «se vendió rápido y falta») +
    `components/motor-demanda/MotorEnProduccion.tsx`.
    Venta perdida con la prenda exacta (ADR-0348): `AnotarNoHabia` (Vender) y `CambioSalidas` (Cambios) mandan `p_variante_id` a
    `registrar_pedido_no_atendido` (`lib/se-probo-reglas.ts` → `argsRegistrarPedido`); `fn_demanda_sede` la suma a su grupo.
  - `/compras/plan` («Plan de campaña», ADR-0349 y ADR-0372, módulo `plan_compra`; desde ADR-0387 pide solo su módulo, también para crear, editar, quitar, restaurar y el tope) → `lib/plan-compra.ts`
    (`fn_plan_compra` + la tabla `familias` para el nombre del filtro + `getPreparacionMotor` para el aviso de stock; los tres leen en
    paralelo y solo el plan es obligatorio; después, `fn_plan_compra_propuesta` y, con sus fechas `previa`, `fn_historial_ventas`: el
    multiplicador de cada tienda que el ERP todavía no cubre, `conHistorial` en `lib/plan-compra-propuesta.ts`, ADR-0372 act. 2026-10-13); y `fn_plan_compra_pedido` (lo pedido en órdenes de compra y `por_llegar`, lo que todavía no está en ninguna tienda, que `armarFilas` resta de «Comprar»; `lib/plan-compra-pedido.ts`, ADR-0372 act. 2026-10-13 b) + `lib/plan-compra-reglas.ts` (cuantil crítico, triangular, curva sugerida, validación;
    desde ADR-0372 también filas, las que más venden, filtros, plegado, momento de la campaña, escala de la barra, paso a paso,
    confianza del stock y lista de compra) + `lib/plan-compra-guia.ts`. Pantalla: `components/plan-compra/PlanCampana.tsx` arma
    `AvisoStock`, `CifrasPlan` y `ListaCategorias` (con `FilaCategoria` y `BarraRango`); la hoja de una categoría es
    `PlanCategoriaModal.tsx` y el paso a paso `PasoAPaso.tsx`, los dos con `FormularioCategoria.tsx` (`guardar_plan_compra_linea`);
    `ExportarPlan.tsx` baja la lista en CSV (`lib/exportar-csv.ts`) o la imprime (`app/estilos/lista-compra.css`). Tope de inversión (B2): `TopeModal.tsx` → `guardar_plan_compra_tope` (módulo y líder). Varias campañas (B3): `SelectorCampana.tsx` + `NuevaCampanaModal.tsx` → `fn_planes_compra` (lectura) y `crear_plan_compra` (módulo y líder), con `planes_compra.etiqueta_id` ligando el plan a su etiqueta de Catálogo ▸ Etiquetas. `fn_plan_compra` suma `catalogo`, `stock_sedes`, `vendido_30` y `plan.tope_inversion` (todo opcional para la web: `leerPlan` deja `null` lo que la base no manda). B4 (ADR-0372, act. 2026-10-10 b): cada línea trae su `version` y la lectura `con_version`; `guardar_plan_compra_linea` recibe `p_version_esperada` (0 = la hoja abrió sin plan) y rechaza con PT409 si otra persona guardó otra cosa entre medio. La vista «Paso a paso» vive en `?vista=paso`; una `?plan=` que no existe lee la más reciente (`planPedidoNoExiste`). B5 (act. c): `EditarCampanaModal.tsx` → `editar_plan_compra` y `quitar_plan_compra` (vacía se borra, con algo se archiva); `CampanasArchivadasModal.tsx` → `restaurar_plan_compra`; `fn_planes_compra` dice `archivado` y `con_tope`, y `fn_plan_compra` no abre por defecto una archivada. C1–C6 (act. 2026-10-12): sin `?plan=` se abre la campaña que toca hoy (`campanaQueAbre`); pestañas `PestanasPlan.tsx` (Plan · Resultados · Historial); la propuesta de flojo/normal/bueno sale de `fn_plan_compra_propuesta` + `lib/plan-compra-propuesta.ts` (`FormularioCategoria` «Proponer los tres»); `RecuperoModal.tsx` → `guardar_plan_compra_recupero` (lo que sobra de CAYLA, solo líder). Act. f (2026-10-12): el selector es el calendario (`calendarioDelSelector`); `NuevaCampanaModal.tsx` arma el plan de una campaña del calendario (`crear_plan_compra`) o crea una nueva en Etiquetas con su plan (`crear_campana_con_plan`); un plan por campaña y por año. ADR-0520 (2026-10-26): `guardar_plan_compra_linea` recibe `p_propuesta` (lo que la pantalla propuso al guardar) y deja una fila en `planes_compra_lineas_historial` en la misma transacción (solo se agrega; la web no la lee todavía); la web la arma con `lib/plan-compra-propuesta-guardada.ts` (`propuestaParaGuardar`, y `guardarConPropuesta`, que repite sin ella si la base aún no conoce el parámetro). `lib/plan-compra-periodo.ts` dice «los N días que lleva el ERP» en vez de «90 días» y cuánto creerle a los números (`exactitudDeLosDatos`, una línea en la hoja de cada categoría). ADR-0522 (2026-10-26): el centro de avisos junto a las pestañas (`components/plan-compra/CentroDeAvisos.tsx`, cara en `app/estilos/centro-avisos.css`, «ya lo vi» en `useAvisosVistos`) lo alimenta `lib/plan-compra-avisos.ts` (plazo, stock, las que más venden sin plan, deriva del descuento, tope y exactitud); el cajón de la derecha se llama «Resumen».
  - `/compras/fondos` («Fondos por rendir», ADR-0362 fase 6 · actividad 1, decisiones 26, 29, 30, 34, 35 y 65; módulo `fondos`: basta el
    módulo, 8.ª entrada de Compras) → `lib/fondos.ts:getDatosFondos` (`fn_fondos`, `fn_fondos_movimientos`, `fn_fondos_opciones`, en
    paralelo) + `lib/fondos-reglas.ts` (lectura defensiva, cifras, opciones agrupadas, lo que falta en cada hoja = lo que rechaza la base) +
    `components/fondos/AccionesFondos.tsx` (hojas «Entregar plata», «Lo que devuelve» y «Anular», con guía de foco) →
    `lib/fondos-acciones.ts` (`entregar_fondo`, `devolver_fondo`, `anular_movimiento_fondo`; firmas `fondo_entregar`, `fondo_devolver`,
    `fondo_anular`). Desde /chaos (2026-10-14): la marca de cada envío sigue a lo que se manda (`lib/useIntento.ts`; la base rechaza el
    mismo token con otro contenido, `token_reusado`, y `fn_resolver_intento` revisa las cinco operaciones del fondo, 20261014194000); el
    monto con `lib/monto-plata-reglas.ts:leerMontoPlata` (coma decimal, decisión 78); y la base no acepta un monto NaN ni infinito
    (candados `*_montos_finitos`, 20261014192000), más de 2 decimales, fechas de antes del 13/10/2026 (`fn_fondos_desde`, decisión 77)
    ni textos hechos solo de caracteres invisibles (`fn_sin_invisibles`, 20261014193000). Desde /formidable (2026-10-14, decisión 79): con
    una rendición por aprobar, la devolución no pasa del saldo menos su faltante (`topeDevolucion` en la hoja, `devolver_fondo` en la
    base, 20261014212000). El fondo es una cuenta de dinero de tipo `fondo` con su dueña (`cuentas_dinero.persona_id`, 1413),
    y su saldo sale del mismo libro que «Cuentas y dinero» (`fn_dinero_libro`). Cabecera `EncabezadoPagina`.
    **Pagar desde «Mi fondo»** (actividad 2, `20261013212000`): `useCuentasParaElegir("pago", …, { conMiFondo: true })`
    (`components/finanzas/CampoCuenta.tsx`, con `useMiFondo` → `fn_mi_fondo`) en `RegistrarComprobanteOrden`, `RegistrarPagoModal`
    (`CompraDetallePanel`) y `PagoJuntosModal`; `conMiFondo`/`leerMiFondo` en `lib/fondos-reglas.ts`, y en `lib/cuenta-sellada-reglas.ts`
    el tipo `fondo`, `ayudaDelFondo` («CAYLA te debe») y `usadoDelFondo` (lo pasan `LineasPago` y `MediosDePago`). En la base, el sello de
    los pagos (`fn_compra_pagos_sellar`) deriva el fondo a `fn_fondo_para_pagar` (solo su dueña, con su cuenta) y `fn_asientos` lo saca de
    la 1413.
    **«Tu fondo»** (actividad 4, `20261013231000`): `components/fondos/TarjetaTuFondo.tsx` (la pieza de cifra, con `caraTuFondo`,
    `mostrarTuFondo` y `hrefTuFondo` de `lib/fondos-reglas.ts`) ← `lib/fondos.ts:getResumenMiFondo` (`fn_mi_fondo_resumen`: saldo,
    entregado, devuelto, pagado, gastos, desde y para qué, en una pasada por `fn_dinero_libro`). La dibujan `/compras/ordenes` (en la fila
    de cifras) y el Inicio (`app/(app)/page.tsx`, después de «Tu día»; en el de almacén, `InicioAlmacen` → arriba de la columna derecha).
    **La rendición** (actividad 5, `20261013233000`, `234000` y `235000`): en Órdenes de compra y, desde /formidable (2026-10-14, decisión
    80), también en el Inicio, `components/fondos/TuFondoConRendir.tsx` («Rendir» / «Ver tu rendición», `accionTuFondo`) → `RendirFondo.tsx` (`fn_mi_ciclo_fondo` o `fn_rendicion_fondo_items`; `rendir_fondo`, firma
    `fondo_rendir`; retirar con `devolver_rendicion_fondo`; «Ver tu rendición» lee su explicación con `fn_mi_rendicion_abierta`, 20261014222000); en Fondos por rendir, «Rendiciones por aprobar» (`fn_rendiciones_fondo`, en
    `getDatosFondos`) → `RevisarRendicion.tsx` (`aprobar_rendicion_fondo` / `devolver_rendicion_fondo`). Reglas en `lib/rendicion-reglas.ts`,
    llamadas en `lib/rendicion-acciones.ts`. La tarjeta suma `fn_mi_fondo_rendicion`. Fotos de un gasto del viaje: `FotoDelGasto.tsx` +
    `lib/gastos-viaje-fotos.ts` (bucket `retail-gastos-viaje`, `registrar_foto_gasto_viaje`, `fn_fotos_gasto_viaje`).
    **Lo no deducible** (actividad 6, `20261014002000`): la regla es `fn_pago_no_bancarizado` (y el tope de la planilla, el parámetro
    tributario `tope_planilla_movilidad`); `fn_no_deducibles(claves del libro)` ← `lib/no-deducible.ts:leerNoDeduciblesCon` (servidor o
    navegador) ← `getPagosCompra`/`getPagosDeCompras` (`lib/compras.ts`), `getGastosDeOrden` (`lib/gastos-viaje.ts`) y `leerItems`
    (`lib/rendicion-acciones.ts`); se dibuja con `components/MarcaNoDeducible.tsx` en `ComprobantePagos`, `PorPagarVistaRapida`,
    `GastosDeOrden`, `RendirFondo` y `RevisarRendicion`. El aviso al pagar es `components/AvisoNoDeducible.tsx` con `avisoBancarizacion` /
    `avisoBancarizacionLote` (`lib/no-deducible-reglas.ts`), en `LineasPago`, `MediosDePago` (de `PagoPiezas` y la del Taller),
    `GastoDelViaje`, `RegistrarGastoModal` y `GastoRapidoModal`. El tope se fija en Configuración ▸ Impuestos (`vistas-config/VistaImpuestos`,
    `guardar_parametro_tributario`).
    **Saldar la deuda de un faltante** (actividad 7, `20261014145000`): en Fondos por rendir, «Registrar su pago» (`PagarDeudaFondo`,
    `components/fondos/AccionesFondos.tsx`, con `camposPagarDeuda` de `lib/deuda-fondo-reglas.ts`) → `pagar_deuda_fondo`; «Anular» de
    un pago → `anular_pago_deuda_fondo` (llamadas en `lib/fondos-acciones.ts`). Lo que se debe: `fn_deudas_fondo` (en `getDatosFondos`) y,
    adentro, `fn_deudas_fondo_de`, que también usan `fn_mi_fondo_rendicion` («Tu fondo») y `fn_bal_otro_camino` (la 1419 del Balance);
    `fn_conciliacion_contable` suma las filas de la 1413 y la 1419 (sus nombres, en `lib/balance-reglas.ts`).
    **El IGV** (actividad 8, `20261014153000`): `registrar_gasto_viaje` separa el IGV de una factura con RUC (`gastos.igv`; la hoja lo
    anticipa con `pistaDelPapel`, `lib/gastos-viaje-reglas.ts`). El IGV perdido por pagar sin banco es UNA lectura, `fn_igv_perdido(desde,
    hasta)` (en el mes del pago; usa `fn_pago_no_bancarizado`), que leen `fn_impuestos_compras` (fila negativa `igv_perdido`, y las
    facturas y boletas de los gastos del viaje), `fn_impuestos_panel` (`revisar.igv_perdido` → `PanelImpuestos.revisar.igvPerdido`: la
    tarjeta del crédito y «Para revisar» de `ImpuestosPanel.tsx`, y su línea en `csvResumenIgv`) y `fn_asientos_igv_perdido` (64 contra
    4011, sumada a `fn_asientos`). `fn_impuestos_registro_compras` suma las facturas y boletas de los gastos del viaje
    (`FilaRegistroCompras.origen = 'gasto_viaje'`). Finanzas ▸ Gastos (decisión 76, `20261014174000`) también le pregunta: la interna
    `fn_igv_perdido_de_gastos` une cada pago perdido a su gasto, y la leen `fn_gastos_igv_perdido` (← `lib/gastos.ts:getGastos`, que la une a
    la lista con `conIgvPerdido`; la fila y el detalle con `igvBajoElMonto`, `textoIgvPerdido`, `notaIgvPerdido` —su enlace a Impuestos solo con
    `puedeVerImpuestos`— e `igvEnRiesgo`, `lib/gastos-reglas.ts`) y `fn_gastos_panel` (clave `igv_perdido`, en el mes del pago →
    `PanelGastos.igvPerdido` / `igvDescontable`; la tarjeta con `igvParaLaTarjeta`, que nunca es negativa, y `bajadaIgvDelMes`, que con
    `perdidoEnOtroMes` dice el IGV de la lista que se pierde en otro mes).
  - `/compras/plan/presupuesto` («Presupuesto», ADR-0523, mismo módulo `plan_compra`, **sin RPC propia**: lee lo mismo que el Plan por `getPlanCompra`) → `components/plan-compra/PresupuestoPlan.tsx`
    (cifras, «Dónde se va la plata», tabla de costos), `PlanConTope.tsx` (el deslizador y el plan que cabe), `SupuestosDelPlan.tsx` (lo que sobra, descuento, lo ya pedido, días para llegar y reparto: antes en el
    cajón «Resumen») + `lib/plan-compra-tope.ts` (el precio de la plata λ, la bisección, lo que se espera ganar) y `lib/plan-compra-presupuesto.ts` (lo que se dice). La cabecera, las pestañas y el centro de avisos de
    las pestañas del Plan son `components/plan-compra/MarcoPlan.tsx`; lo derivado de una campaña, `usePlanDerivado.ts`. Guardar el plan con tope y las versiones (ADR-0523; migración `20261026184000`, solo en local):
    `getPlanCompra` lee además `fn_plan_compra_versiones` (el λ de la campaña, su tope, la huella de hoy y la lista de versiones SIN fotos; `lib/plan-compra-versiones.ts`) y lo aplica en `armarFilas`/`calcular`; las que escriben son
    `guardar_plan_compra_version`, `usar_plan_compra_con_tope` y `restaurar_plan_compra_version` (la hoja es `NotaDeVersionModal.tsx`, la lista `VersionesDelPlan.tsx`, que trae una foto con `fn_plan_compra_version` al pedir «qué cambió»).
  - `/compras/plan/calendario` («Calendario», ADR-0525, mismo módulo `plan_compra`; migración `20261026190000`, solo en local) → `getCalendarioPlan` (`lib/plan-compra-calendario-servidor.ts`, `server-only`): lo del plan abierto sale de
    `getPlanCompra` y la lectura propia es `fn_plan_compra_calendario` (las decisiones: `plan_compra_calendario`, una fila por campaña de Insignias o propia) + la **historia** de cada campaña, que mide en el servidor con las
    mismas funciones del Historial (`fn_historial_ventas` en ventanas de ≤ 1200 días unidas en una; `lib/plan-compra-calendario-evidencia.ts`). Pantalla: `CalendarioPlan.tsx` (las dos vistas), `ListaDelCalendario.tsx`,
    `LineaDelAnio.tsx`, `RangoDeVentas.tsx` y la hoja `HojaDeCampanaCalendario.tsx` (reglas de lo que impide guardar: `lib/plan-compra-calendario-hoja.ts`; los cuatro grupos y la línea del año: `-vista.ts`; qué vale hoy: `lib/plan-compra-calendario.ts`).
    Las que escriben (todas piden el módulo y firman con el responsable): `cambiar_uso_plan_compra_calendario` (el interruptor), `guardar_plan_compra_calendario` (la hoja), `quitar_plan_compra_calendario` /
    `restaurar_plan_compra_calendario` y `crear_plan_compra_propio` (el plan de una campaña propia, `planes_compra.calendario_id`). El campo `calendario` viaja dentro de `CampanasLeidas` (`conCalendario`), así que el selector,
    las ranuras «por armar» (`ranurasSinPlan`, `ranurasPorArmar`), los avisos y Resultados respetan la decisión; sin la función en la base la pestaña se esconde y todo se comporta como antes. `?hoja=nueva|<clave>` abre una hoja al llegar.
  - **El paso 2 de una categoría** (ADR-0526; migración `20261026204000`, solo en local; dentro de `/compras/plan`, mismo módulo `plan_compra`): la hoja de la categoría (`PlanCategoriaModal.tsx`) tiene dos pestañas, y la segunda es
    `PasoModelos.tsx` (+ `FilaDeModelo.tsx`, `CantidadEditable.tsx`). Lee bajo demanda, al abrir el paso 2, por el navegador: `fn_plan_compra_modelos` (`useModelosDeLaCategoria.ts`: los modelos con ventas en 90 días o stock, con marca,
    colores y tallas, y lo último guardado, con las mismas reglas de venta y stock de `fn_plan_compra`) y guarda con `guardar_plan_compra_paso_2` (firma al responsable; fotos que solo se agregan en `planes_compra_paso_2`; versión
    por categoría: `PT409` si otra persona guardó antes). La cuenta es `lib/plan-compra-modelos.ts` (`calcularReparto`, las ediciones y `itemsDelReparto`; `edicionesDeLoGuardado` restaura exacto). `getPlanCompra` lee además
    `fn_plan_compra_pasos_2` (qué categorías ya lo tienen → `FilaPlan.paso2`: el marcador de `FilaCategoria` y la cifra «Paso 2 hecho» de `CifrasPlan`). Sin la migración, la hoja no ofrece el paso 2.
  - `/compras/plan/presupuesto/pagos` («Cuándo se paga», ADR-0527, mismo módulo `plan_compra`; migración `20261026212000`, solo en local; segunda parte del Presupuesto, con el selector `PartesDelPresupuesto.tsx`) →
    `getPlanCompra(plan, { conPagos: true })` lee además `fn_plan_compra_pagos` (la última lista de pagos —fecha, %—, las tandas con que se armó, las categorías con IGV incluido y la **visibilidad en Finanzas** con su firma)
    y `fn_plan_compra_pagado` (lo facturado y lo ya pagado SIN IGV de las órdenes de la campaña). Pantalla: `PagosPlan.tsx` → `CuandoSePaga.tsx` (+ `TandaDePago.tsx`, `CostoEIgv.tsx`, `VisibilidadEnFinanzas.tsx`). La cuenta
    es `lib/plan-compra-inversion.ts` (tandas → pagos que suman EXACTO 100, IGV por categoría, mes a mes y **`campanaParaFinanzas`**: el contrato con Finanzas, cada sol en una sola etapa). Escriben, firmando al responsable:
    `guardar_plan_compra_pagos` (fotos que solo se agregan en `planes_compra_pagos`; `PT409` si otra persona guardó antes; lo idéntico no crea otra) y `cambiar_visibilidad_plan_compra` (`planes_compra.visibilidad_finanzas`:
    `todo` / `escenarios` / `nada`). **Finanzas ▸ Resumen lee la inversión de aquí:** `getInversionMercaderia` (`lib/inversion-mercaderia.ts`) → `leerInversionDeLasCampanas` (`lib/plan-compra-inversion-lectura.ts`, la política: cuáles
    campañas, qué se dice cuando algo cae) con el cliente de `plan-compra-inversion-servidor.ts`; pasa por `leerInversion` (`lib/inversion-mercaderia-reglas.ts`). Sin la migración, la pantalla no ofrece «Cuándo se paga» y el
    Resumen no dibuja el bloque; una lectura que se cae se dice, nunca un 0. El flujo de caja de Reportes y Escenarios todavía no leen la compra. **La caja y «Cómo pagarla»** (ADR-0527, actualización; sin migración nueva): `getPlanCompra`
    lee también `fn_flujo_caja_proyeccion(12)` (`FlujoDelPlan`: `ok`, `sin_permiso` si no es líder o `falla`); `CajaConLaCompra.tsx` la dibuja con `cajaConCompra` y `Linea` (la misma cuenta y gráfica de «Pagar la compra» del Resumen) y
    `ComoPagarLaCampana.tsx` compara cinco formas de pago contra ella; la cuenta es `lib/plan-compra-pagar.ts` (`conMenosCobros`, `evaluarFormas`, `veredictoDeLaForma`, `alertaDeLaCaja`).
  - **El paso 3 de una categoría: Enviar a Compras** (ADR-0530; migración `20261026222000`, solo en local; dentro de `/compras/plan`, mismo módulo `plan_compra`): la hoja de la categoría (`PlanCategoriaModal.tsx`) gana la pestaña
    «3 · Enviar a Compras» (`EnviarACompras.tsx`; solo con el paso 2 guardado). Lee bajo demanda, por el navegador, `fn_plan_compra_envio` (`useEnvioDeLaCategoria.ts`: el paso 2 GUARDADO agrupado por `productos.proveedor_id`,
    lo que no se envía —sin proveedor, sin marca, modelos nuevos, el Taller `CAYLA SAC`— y los pedidos de la categoría con su estado) y envía con `enviar_plan_compra_a_compras` (versión del paso 2 que se vio: `PT409` si otra
    persona guardó otro; lo idéntico no se duplica; todo-o-nada por lote). La cuenta es `lib/plan-compra-envio.ts` (lectura defensiva, `estadoDeLosGrupos`, `llegaTarde`, `paso2PorRevisar`). `getPlanCompra` lee además
    `fn_plan_compra_envios` (resumen por categoría → `FilaPlan.envio`: «N pendientes en Compras» / «N pedidos» en `FilaCategoria`). «Rectificar» es `RectificarPedidos.tsx` (`rectificar_pedido_campana`), la misma hoja del Plan y de
    Compras. Las tablas son `retail.pedidos_campana` (un pedido PENDIENTE por campaña, categoría y proveedor y uno ya pedido por versión del paso 2: una segunda tanda nace de un paso 2 nuevo; estados `pendiente → pedido | rectificado`, la guardia y los CHECK hacen imposibles los demás) y
    `retail.pedidos_campana_lineas` (la foto de lo enviado, inmutable); sin políticas, solo por funciones `security definer`. Sin la migración la pestaña no se ofrece.
  - `/compras/ordenes` ▸ **Pendientes de campaña** (ADR-0530, mismo módulo `ordenes_compra`): `getPedidosDeCampana` (`lib/pedidos-campana.ts`, `server-only`; `fn_pedidos_campana`: todos los pendientes y lo pedido o rectificado
    hace poco; una lectura que falla se dice, nunca «no hay nada pendiente») → `PendientesDeCampana.tsx` (el aviso, una tarjeta por pedido, «Ver las líneas» con `fn_pedido_campana_lineas` al abrir, y las hojas «Confirmar y pedir»
    = `confirmar_pedido_campana`, que crea la orden con `crear_orden_compra` —una línea por modelo, al costo del plan, entrega para el inicio de la campaña, sin destino— y la deja ligada al pedido en la misma transacción, y
    «Cambiar fecha» = `cambiar_fecha_pedido_campana`). La lógica pura es `lib/pedidos-campana-reglas.ts` (`avisoDePlazo`, `pendientesPorCampana`, `agruparLineas`).
  - `/compras/plan/resultados` (ADR-0372 C6) → `getResultadosPlan` → `fn_plan_compra_resultados` + `lib/plan-compra-resultados.ts`; pantalla `components/plan-compra/ResultadosCampana.tsx`. Cuando la campaña terminó
    (ADR-0525, actualización b) `getResultadosPlan` también trae `historia` (`HistoriaDelPlan`, de `lib/plan-compra-veredicto.ts`): lee la historia con `leerYMedirLaHistoria` (`lib/plan-compra-historia-servidor.ts`, la misma
    lectura del Calendario) y la tarjeta «¿Subió la venta?» (`VeredictoDeLaCampana.tsx`) compara esta vez con los otros años (`veredictoAlCerrar`, `frasesDelVeredicto`). Sin RPC ni migración nueva.
  - `/compras/plan/historial` (ADR-0372 C3) → `getHistorialPlan` → `fn_historial_ventas` (Sinatra en `retail.ventas_historicas` antes del ERP) + `lib/plan-compra-historial.ts`; pantalla `components/plan-compra/HistorialCampanas.tsx`.
  - `/compras/ordenes` («Órdenes de compra», ADR-0362 fase 1, módulo `ordenes_compra`: basta el módulo, no pide `verDineroCompras`;
    ve las de todas las sedes) → `lib/ordenes-compra.ts` (`fn_ordenes_compra`, `fn_ordenes_compra_resumen`, `getDestinosOrden`) +
    `lib/ordenes-compra-reglas.ts` (número `OC-000001`, destino, estados, lectura defensiva; filtros en la URL `?destino=&estado=&q=&cursor=`
    que arrancan en la sede donde se trabaja, píldoras, vacío, página de 50 pidiendo 51) + `components/ordenes-compra/BuscadorOrdenes.tsx`
    (número o proveedor, sin loader) + `PaginacionCursor`. Cabecera `EncabezadoPagina`; cifras que no cambian con los filtros (total,
    la sede donde se trabaja, por repartir); columnas por el ancho de la tabla (`@container`). 7.ª entrada temporal de Compras hasta que
    Recibir pase a Inventario (la sesión de Recepción; ver ADR-0362, «Contrato con»).
  - `/compras/ordenes/ver/[id]` (una orden; página completa al recargar) y `/compras/@modal/(.)ordenes/ver/[id]` (la misma, como ventana
    sobre la lista) → `lib/ordenes-compra.ts:getDetalleOrden` (`fn_orden_compra_detalle`) + `components/ordenes-compra/DetalleOrdenCompra.tsx`.
    **Gastos del viaje** (ADR-0362 fase 6 · actividad 3, `20261013221000`/`222000`): «+ Gasto del viaje» en la cabecera de la lista y en
    `AccionesOrden` → `components/ordenes-compra/GastoDelViaje.tsx` (hoja con guía de foco; a la vista solo las órdenes elegidas, y las
    demás con «+ Agregar otra orden» → `ComboBuscable` con `ordenesParaAgregar`, decisión 74; al menos una, decisión 75, que también frena `registrar_gasto_viaje` —20261014170000—; órdenes por `fn_gastos_viaje_ordenes`, «Sale de»
    con `conMiFondo` y de la tienda del gasto: `fn_gasto_viaje_sede`, 20261014200000, la misma regla que la base) → `lib/gastos-viaje-acciones.ts`
    (`registrar_gasto_viaje`, firma `gasto_viaje_registrar`, con la marca de `useIntento`: si la respuesta se pierde, la hoja se congela y
    pregunta a `fn_resolver_intento`, 20261014194000); el monto con `lib/monto-plata-reglas.ts:leerMontoPlata` (coma decimal, decisión 78);
    reglas y reparto en `lib/gastos-viaje-reglas.ts`, ejemplos en `lib/sugerencias-gasto-viaje.ts`. «Traerla costó» en el detalle: `lib/gastos-viaje.ts:getGastosDeOrden`
    (`fn_gastos_viaje_de_orden`) + `components/ordenes-compra/GastosDeOrden.tsx`.
    «ver» va delante del id a propósito: una interceptada `ordenes/[id]` se tragaba `/compras/ordenes/nueva` (Next la modela como
    reescritura `beforeFiles`). Con la orden «generada», `components/ordenes-compra/AccionesOrden.tsx` en el pie de la ventana y en la
    cabecera de la página: «Anular orden» (hoja con el motivo → `lib/ordenes-compra-acciones.ts:anularOrdenCompra`, `anular_orden_compra`,
    firma `orden_compra_anular`, versión esperada), «Imprimir o guardar PDF» y «Editar» (`BotonEditarOrden.tsx`). El papel A4
    (`HojaOrdenCompra.tsx` + `app/estilos/orden-compra-papel.css`, `#orden-compra-print` pegado a <body>) lleva quién emite
    (`getEmpresaParaOrden`, `configuracion_empresa`) y el documento se llama como la orden (`useTituloDeImpresion`: «OC-000129.pdf»).
  - `/compras/ordenes/editar/[id]` («Editar OC-000129», actividad 4) → `lib/ordenes-compra.ts:getDatosEditarOrden` (lo de «Nueva orden»
    más la orden, con lo inactivo que ya tenía sumado a las listas) + `NuevaOrdenCompra` con `editar` (montado con `key` = versión) →
    `lib/ordenes-compra-acciones.ts:editarOrdenCompra` (`editar_orden_compra`, firma `orden_compra_editar`, versión esperada: PT409 si otra
    persona guardó antes) + `lib/orden-compra-alta.ts` (`borradorDeDetalle`, `argsEditarOrden`). Lo de antes queda en
    `orden_compra_versiones`; crear y editar anotan en Actividad (módulo `ordenes_compra`, sin montos).
  - `/compras/ordenes/nueva` («Nueva orden de compra») → `lib/ordenes-compra.ts:getDatosNuevaOrden` (proveedores, marcas, vínculos,
    categorías, destinos y `fn_ordenes_compra_siguiente`; con sus rubros, para que el combo no ofrezca a los proveedores solo de gastos:
    `lib/proveedores-reglas.ts:proveedoresParaPedir`, ADR-0452 act. 2026-10-21) + `components/ordenes-compra/NuevaOrdenCompra.tsx`
    (su «+ Registrar proveedor» es `RegistrarProveedorOrden`, por el módulo Órdenes de compra: abajo; el filtro de arriba no lo toca, y a esa hoja
    le pasa TODOS los proveedores para avisar de un repetido) →
    `lib/ordenes-compra-acciones.ts:crearOrdenCompra` (`crear_orden_compra`, firma `orden_compra_crear`: persona sin combo, terminal
    con combo) + `lib/orden-compra-alta.ts` (números como se tipean, cálculo de línea en céntimos, guía de foco, argumentos).
  - `/global/elige-sede` → `components/EligeSede.tsx` (la misma acción del selector). `/global/entrar` (route handler):
    entrar a la vista por un enlace.

### 3.x Rutas de API (`app/api/**/route.ts`)

Son la excepción al patrón "Server Component lee, RPC escribe": existen solo
cuando hace falta hablar con algo que no es Postgres, o devolver un archivo.

- `/api/export/inventario` → CSV del catálogo (`lib/catalogo.ts`).
- `/api/lucode/anular` y `/api/lucode/consultar-anulacion` → piden a Lucode la baja de un comprobante aceptado y preguntan si
  SUNAT la confirmó. El pedido se guarda con la sesión de quien lo pide (`anular_comprobante`, firmado, solo en la sede del
  comprobante); «anulado» lo escribe el servidor con la llave de servicio cuando SUNAT confirma (`fn_confirmar_baja_sunat` vía
  `lib/confirmar-baja-sunat.ts`). Si eso falla, la baja queda en trámite y la confirma el barrido de `/api/lucode/reintentar`.
  ADR-0016, ADR-0673.
- `/api/lucode/emitir` → transmite a SUNAT, vía Lucode (PSE), un comprobante
  que `emitir_comprobante`/`emitir_nota` ya reservó. Traduce el formato propio
  a la forma del proveedor en `lib/lucode.ts` — cambiar de PSE es cambiar ese
  archivo, no el esquema. Si Lucode no responde, el comprobante se queda en su
  estado real (`pendiente`/`rechazado`) y el botón sigue a la vista: nunca se
  le inventa un estado ni se reintenta solo. ADR-0009. Lo que responde SUNAT lo
  guarda el servidor con su llave (ADR-0675); sin llave responde 503 sin transmitir.
- `/api/fotos/catalogo` → `POST` multipart (`frente`, y opcionales `espalda`, `detalle`, `molde`): la foto de catálogo con IA de una prenda
  (ADR-0659). Pide sesión y el módulo Productos, 12 por persona por minuto; llama a OpenAI (`lib/openai-imagen-reglas.ts`, llave en
  `lib/foto-catalogo.ts`, solo servidor) y devuelve el PNG transparente 1024×1280 con `x-costo-usd`. Sin llave, 503. No guarda nada: la
  pantalla sube el par (`subirParDeCatalogo`, `lib/producto-fotos.ts`: la real en `fotos/<id>.<ext>`, la de IA en `….ia.png`). La llaman
  `components/ficha-producto/useCatalogoIA.tsx` (Editar) y `components/alta-producto/useCatalogoIAAlta.tsx` (Nuevo) vía
  `lib/foto-catalogo-cliente.ts`, que achica las fotos a 1.600 px. `/api/fotos/laboratorio` es su banco de pruebas, solo fuera de producción.
- `/api/fotos/medir-recortes` → `GET` del cron (cada 10 min, `CRON_SECRET`, ADR-0705): la IA mide los recortes del probador sin medida (`recortes_sin_medida_ia` →
  OpenAI → `anotar_medida_ia`, `lib/medida-ia-reglas.ts`); `tienda_probador` entrega esa medida (`ia`) y la tienda dimensiona la prenda de arriba por su pecho.
  **`GET`** (2026-11-13) responde `{ fotos, ia }`: si la cuenta puede guardar fotos de la prenda que recibe (`fn_puede_guardar_fotos_al_recibir`,
  ADR-0737; sin esa función en la base, `fn_puede_editar_catalogo`, la regla de `producto_fotos`) y pedir la de IA; lo pregunta Recibir ▸ «Crear la prenda que llegó» (`recepcion-envio/HojaPrenda.tsx`, vía
  `leerPermisoDeFotos`) para mostrar sus fotos por color (`alta-producto/FotosDeColores.tsx`, la misma pieza de la tabla de Nuevo producto).
- `/api/conteo/prendas` → `GET`, solo lectura: las prendas con stock en la sede de quien pregunta (la sede sale de la
  sesión) para el buscador «Por prenda» de «Abrir un conteo». Una fila por variante con nombre, códigos, foto y *dónde*
  hay stock (piso/almacén/ubicación), **sin cantidades**. Se llama al tocar la opción, no al abrir el inicio. Si la base
  no responde devuelve 500 y el buscador ofrece «Reintentar»; «Todo» y «Una categoría» no dependen de ella.
- `/api/finanzas/te-toca` → `GET ?sede=`, solo lectura: los pendientes de Finanzas de la sede elegida para «Te toca» de la mesa de mando del
  telar (ADR-0493; `components/finanzas/telar/TeToca.tsx`, reglas en `lib/finanzas-te-toca-reglas.ts`). Cada submódulo que la cuenta ve aporta
  los suyos desde las lecturas que ya tiene (hoy Gastos: `fn_gastos_panel`); si uno falla, `incompleto`; si ninguno responde, 503. La sede y el
  mes de Finanzas viven en la URL (`?sede=`, `?mes=`, `lib/finanzas-telar-reglas.ts`), los lee cada página con `sedeDeLaUrl`.
- `/api/caja/recordatorio` → `GET`, solo lectura: la hora de cierre de la sede de quien pregunta —la del día en que se abrió su caja, de `fn_horas_de_cierre` vía `getUbicaciones()` o de `fn_hora_cierre_de` (`horaCierreDeLaCaja`), ADR-0642— y
  su caja abierta; con `?cifras=1`, además el efectivo esperado (`fn_esperado_caja`) y las ventas del turno. La sondea cada
  minuto el «Marcador» —la cápsula del centro de la cabecera, ADR-0359; antes la «Isla»— (`components/RecordatorioCierreCaja.tsx`, montada una vez en `app/(app)/layout.tsx`; reglas puras en
  `lib/recordatorio-cierre-reglas.ts`, lecturas en `lib/recordatorio-cierre.ts`), porque el layout no se vuelve a pintar al
  navegar y una caja cerrada desde otra terminal no le llegaría. Si la base no responde devuelve 503 y la cápsula conserva lo
  que sabía: «no pude preguntar» nunca se lee como «ya cerraron». «Cerrar caja» lleva a `/caja?cerrar=1` (o, ya en Caja,
  dispara el evento `cayla:cerrar-caja`) y `CajaAbiertaPanel` abre `CerrarCajaModalV2`. ADR-0305.
- `/api/padron` → consulta de DNI/RUC. El token del proveedor nunca sale del
  servidor. Devuelve siempre 200 con `fuente` (`padron` | `historial` | `ninguna`)
  y, si vino del padrón, `via` (`sunat_publico` | `proveedor`) — "no pude
  averiguarlo" es una respuesta normal, no un error. Orden de fuentes (en
  `consultarPadron`, `lib/padron.ts`; ADR-0008 «Actualización 2026-09-29»):
  caché en memoria por instancia → **SUNAT público** (gratis, sin contrato, tope
  3 s, con interruptor de circuito) → proveedor de pago. Si las dos fallan, la
  ruta usa el nombre de un comprobante anterior de ese documento (`comprobantes`,
  memoria durable propia). Para RUC, SUNAT público no informa estado ni condición.
  Con `para=ficha` (el nombre de una ficha, 2026-10-15) no usa ese historial —solo vale el padrón— y anota la lectura en la base
  (`anotada`); `sinNombre` dice si no lo encontró o no respondió.

- `/api/asistente` → `POST { pregunta, ruta }`, solo lectura: «Pregúntale a CAYLA» (ADR-0536). Arma el menú de la cuenta con sus módulos
  (`menuPara`, como `AppShell`), busca sin IA las 5 guías más parecidas (`lib/asistente/preseleccion.ts`) y le pide a Claude Haiku 5.5 que elija una
  guía y un paso DE ESA LISTA (`lib/asistente/respuesta.ts`: instrucciones, salida estructurada, `revisarRespuesta`, `costoEnDolares`). La clave
  (`ANTHROPIC_API_KEY`) nunca sale del servidor y la pregunta pasa por `limpiarDatosPersonales`. Siempre 200: si la IA no está, no responde en 8 s,
  declina o contesta algo fuera de la lista, `resultado.tipo = "basico"` y el cajón (`components/asistente/Asistente.tsx`, botón de la cabecera)
  muestra la búsqueda sin IA. Tope de 20 preguntas por minuto y cuenta, por instancia. La respuesta es un recorrido de 1 a 3 tramos
  (`lib/asistente/recorrido.ts`): «Muéstrame» lleva a `?demo=1&paso=…&vez=…` y `MotorGuias` corre la guía corta que arranca en ese paso;
  los tramos que faltan viven en `sessionStorage` (`components/guias/recorrido.ts`) mientras se pasa de pantalla. Solo en una sede con el
  asistente encendido (`retail.fn_asistente_encendido`, `lib/asistente/sedes-servidor.ts`; si no, 403): el mismo dato decide si `AppShell`
  dibuja el botón (lo lee `app/(app)/layout.tsx`). El interruptor vive en Configuración ▸ Tiendas y caja
  (`components/asistente/ConfiguracionAsistente.tsx`, `fn_asistente_sedes` y `guardar_asistente_sede`, con `fn_puede_configurar()`).
- `/gestion/preguntas` → Gestión ▸ Preguntas del equipo (ADR-0536, act. 9; módulo `preguntas_equipo`, solo personas): `page.tsx` lee el mes
  (`?m=`) con `getPreguntasEquipo` (`lib/asistente/equipo-servidor.ts` → `retail.fn_asistente_preguntas_equipo`, que pide el módulo y, sin ser
  líder, solo la propia sede; en CAYLA Global, todas). `lib/asistente/equipo.ts` traduce cada respuesta a su caja («Resuelta», «Sin
  respuesta»…) y `components/asistente/PreguntasEquipo.tsx` dibuja cifras, resúmenes y la lista, que filtra en el navegador. Arriba,
  `components/asistente/InformeSemanal.tsx` con el último informe del lunes (`getInformesAsistente` → `fn_asistente_informes`).
- `/api/asistente/informe` → el informe del lunes (ADR-0536, act. 10). `GET` es el cron de Vercel (los lunes 12:00 UTC, `Bearer $CRON_SECRET`,
  llave de servicio); `POST` es el botón del líder (su sesión). Las dos llaman a `armarInforme` (`lib/asistente/informe-servidor.ts`):
  `fn_asistente_informes` (¿ya está?) → tope del mes → `fn_asistente_datos_informe` → Claude Sonnet 5.5 (`lib/asistente/informe.ts`:
  instrucciones, salida estructurada, `revisarInforme`) → `guardar_informe_asistente`, que rechaza una cita que no sea de esa semana.
- `/api/observatorio` y `/api/observatorio/tienda?u=<id>` → `GET`, solo lectura y solo Admin (403 si no): lo que el Observatorio vuelve a leer
  cada 30 s (`getDatosObservatorio`) y el panel de una tienda (`getDatosTienda`; la tienda se valida contra `getUbicaciones`). Si la base no responde,
  500 y la pantalla conserva lo que tenía. ADR-0322.
- `/api/aterrizaje` → `GET`, solo lectura: `{ destino }`, la pantalla a la que entra quien acaba de iniciar sesión (`aterrizajeDe` de `lib/menu.ts`
  con `requirePersonaActualV2`, la misma regla del Inicio). La llama el login antes de navegar, para ir directo sin pintar `/` (Felipe 2026-10-13,
  «se ve el inicio»). Sin sesión o sin acceso responde con la redirección de `requirePersonaActualV2`; el login no la sigue y, como con cualquier
  fallo o una espera de más de 5 s, entra por `/`, el camino de siempre. `Cache-Control: private, no-store`. ADR-0136 act. 2026-10-13 (e).
  Se llama a la par de la Server Action `marcarCambioDeCuenta` (`app/actions/entrada.ts`, sin datos: vacía la caché de rutas del navegador al
  entrar; ADR-0136 act. 2026-11-16).
- `/api/salud` → `GET`, **pública** (`lib/rutas-publicas.ts`, exacta): `{ ok: true }` (200) o `{ ok: false, motivo }` (503), ¿responde la base AHORA? Llama a
  `retail.fn_salud()` (`select true`, migración 20261017225000) por la llave pública con tope de 4 s y la respuesta guardada 10 s por instancia
  (`lib/salud-reglas.ts`); el motivo es de una lista fija, nunca un mensaje de la base. La repite `/sin-base` y el vigía de GitHub. La tienda tiene la suya
  (`apps/tienda/app/api/salud`, `select 1` por `base()`). ADR-0450.
- `/api/salud/invariantes` → `GET`, solo el cron, cada madrugada a las 3:30 de Lima: abre una ronda (`fn_invariantes_abrir_ronda`), mira una invariante por
  llamada (`fn_correr_invariante`; INV-29, un mes por llamada) y cierra (`fn_invariantes_cerrar_ronda`), con 240 s de presupuesto (`lib/vigia-invariantes-ronda.ts`,
  `maxDuration = 300`). Lo que se corta queda `error` y en `invariantes_rondas.sin_mirar`. Avisa a Sentry lo nuevo, lo no mirado y si la última ronda completa
  tiene más de 26 h. Sin la migración 20261223010000 corre como antes (`fn_correr_invariantes`). ADR-0632, ADR-0757.
- `/api/salud/rendimiento` → `GET`, solo el cron (`CRON_SECRET`, `lib/rutas-cron.ts`), cada hora a los 7 minutos: llama a `retail.fn_foto_rendimiento()` con la llave
  de servicio, que guarda en `retail.rendimiento_fotos` lo que costó cada función o tabla de retail en esa hora (diferencias contra la foto anterior de
  `pg_stat_statements`; nunca la reinicia). La respuesta la lee `lib/vigia-rendimiento-reglas.ts`; si la base falla, 500 y Sentry. El antes y el después de
  un pegado: `retail.fn_rendimiento_antes_despues(desde, nombre, ventana)`, desde el SQL Editor. ADR-0656. De paso pregunta `fn_invariantes_estado`
  y avisa a Sentry si el vigía de invariantes lleva más de 26 h sin una ronda completa (ADR-0757). La foto pone al día su memoria en el lugar,
  compacta lo de más de 30 días (`fn_rendimiento_compactar`) y mide `realtime_<función>`.
- `/sin-base?desde=<ruta>` → pantalla pública (`app/sin-base/page.tsx`, `components/SinBase.tsx`): «No logramos conectar con el sistema. Tu sesión sigue abierta».
  A ella va, en vez de al login, quien tiene la sesión abierta cuando la base no responde: `requirePersonaActualV2` (`esFalloDeLaBase`, `lib/base-caida-reglas.ts`) y
  `proxy.ts` (`noSePudoComprobar`: Auth sin responder al renovar la sesión; una API recibe 503, una acción de servidor sigue de largo). El proxy anota la pantalla
  pedida en la cabecera `x-cayla-ruta` para volver a ella cuando `/api/salud` responde. ADR-0450.
- `/api/version` → `GET`, con sesión: `{ id }`, la versión (el commit de Vercel) con la que se armó la compilación que atiende, grabada en
  `NEXT_PUBLIC_BUILD_ID` por `next.config.ts` (fuera de Vercel, «desarrollo»). La pregunta `<VersionNueva />` (`components/VersionNueva.tsx`,
  montado una vez en `app/(app)/layout.tsx`, reglas en `lib/version-nueva-reglas.ts`) cada 5 min con la pestaña a la vista: si la de producción es
  otra que la de la pestaña, sale «Hay una versión nueva de CAYLA» con «Actualizar» / «Más tarde». No es pública y su `fetch` no lleva `?dpl=` (la
  protección de versiones de Vercel, 12 h, lo atendería en la versión vieja). `Cache-Control: no-store`. ADR-0422.
- `/api/tiempos` → `POST`, con sesión, 204 siempre: el cronómetro del clic (ADR-0654). `onRouterTransitionStart` (`instrumentation-client.ts`,
  con `experimental.instrumentationClientRouterTransitionEvents`) arranca la medición en `lib/tiempos-de-pantalla-cliente.ts`; termina en el
  primer cuadro sin `[data-esqueleto-pantalla]` con la ruta nueva ya anotada por `<CronometroDelClic sedeId>` (`components/CronometroDelClic.tsx`,
  montado una vez en `app/(app)/layout.tsx`: ruta, `useParams()`, envío cada 30 s y al ocultar la pestaña por `sendBeacon`). La ruta valida el
  lote (`leerLote`, `lib/tiempos-de-pantalla-reglas.ts`) y escribe una línea `tiempo_de_pantalla` por medición (patrón de ruta, ms, sede,
  `sin_esqueleto`, versión). Sin base. Se lee con `vercel logs --query tiempo_de_pantalla` (p75 por módulo y sede: el ADR).

- `/api/clientas/acceso-web` → `POST` desde la ficha de un cliente, «Restablecer acceso» a la tienda online (2026-10-15,
  `20261015132000`): `restablecer_acceso_tienda_web` (con la firma del Responsable) deja pedido el cambio del correo de entrada y
  devuelve una ficha de un solo uso, que la ruta le pasa a la tienda (`POST ${TIENDA_URL}/api/restablecer-acceso`) para que mande el
  código; la ficha nunca llega al navegador. Reglas puras en `lib/acceso-web-reglas.ts`. Sin `TIENDA_URL` o sin respuesta de la tienda,
  el pedido queda y el cliente pide su código desde la tienda.

Sin sesión, `middleware.ts` devuelve `401` JSON a `/api/*` en vez de redirigir
a `/login` — un `fetch()` seguiría el redirect y recibiría HTML.

**Responsable en las rutas que guardan (ADR-0161/0162):** el navegador manda `x-responsable`, `x-ubicacion` y, en la
venta sin conexión, `x-momento` en el `fetch`; la ruta los reenvía a Supabase con
`createClient({ firma: firmaDeEncabezados(request.headers) })`. `/api/lucode/emitir` valida al responsable con
`fn_actor_persona_id` **antes** de llamar a Lucode, para no transmitir a SUNAT algo que la base rechazaría.

### 3.y La tienda online (`apps/tienda`, ADR-0408)

Una app aparte del ERP, para los clientes, con su propio dominio y su propio inicio de sesión. No importa nada de
`apps/web` ni usa sus llaves: habla con la base **solo** por funciones `retail.tienda_*`, con un usuario que hereda el rol
`tienda_web` (sin permiso sobre ninguna tabla). La conexión vive en `apps/tienda/lib/base.ts` y cada tema la usa desde su
`lib/<tema>-servidor.ts`; lo vigila `lib/candados.test.ts` y, en la base, `pnpm pruebas:tienda-puerta`.

- `/` (portada sin cuenta) → `lib/portada-servidor.ts` `leerPortada()` → `retail.tienda_portada()`: la campaña vigente que
  termina primero. Si la base no responde, la portada sale sin campaña.
- `/` («Nuestras tiendas», después del Club) y `/tiendas` (actividad 6) → `lib/tiendas-servidor.ts` `leerSedes()` →
  `retail.tienda_sedes()`: las tiendas encendidas en Tienda web ▸ Ajustes, abiertas y con nombre web, dirección y WhatsApp
  (el del QR del club, `ubicaciones.whatsapp_numero`), por nombre web; el enlace abre un chat sin mensaje. Sin base, la portada sale
  sin la sección y `/tiendas` lo dice en una línea. Con sesión, `/tiendas` usa la cabecera con cuenta (`MarcoCuenta conCuenta`) y cada
  tienda lleva «Ver solo lo que hay aquí» (`/inicio?sede=…`, `hrefDelInicio` de `lib/inicio.ts`); por eso se arma en cada visita. Prueba
  en la base: `pnpm pruebas:tienda-web-configuracion`.
- Cuentas de clientes (actividad 2): `/crear-cuenta`, `/entrar`, `/olvide-mi-contrasena`, `/nueva-contrasena`, `/cuenta`,
  `/privacidad` y `/terminos-del-club`. El inicio de sesión es el de un proyecto de autenticación PROPIO de los clientes (en local,
  la pila de `apps/tienda/supabase/`), nunca el del ERP: `lib/sesion-servidor.ts` valida a la persona con `getUser()` y la cookie se
  llama `tienda-sesion`; `proxy.ts` refresca la sesión. La base: `lib/cuentas-servidor.ts` → `retail.tienda_consultar_correo`,
  `tienda_consultar_documento`, `tienda_revisar_registro`, `tienda_registrar_cuenta` (une la cuenta a su ficha del Club o la crea con
  origen `web`), `tienda_mi_cuenta` y `tienda_club_beneficios`; los topes, con `club_intento` (`lib/intentos-servidor.ts`). El nombre por
  DNI sale de `packages/shared` (`padron.ts`), el mismo que usa el ERP. Prueba en la base: `pnpm pruebas:tienda-cuentas`.
- Crear la cuenta pide un código de 6 cifras al correo (actividad 2b, ADR-0408 act. b): el proyecto de clientes lo manda con su invitación
  (`apps/tienda/supabase/plantillas/codigo.html`) y lo verifica; la base lleva los topes y lo que queda a medias: `tienda_reservar_envio`
  (cada envío y reenvío), `tienda_anotar_invitado`, `tienda_intento_de_codigo` (cada intento se cuenta ANTES de probarse; al quinto, 15
  minutos de bloqueo) y `cuentas_web_pendientes` (sin datos de la persona). Desde el 2026-10-15 el código va **bajo el correo** (Felipe):
  `FormularioRegistro` → `app/acciones/cuenta.ts` `obtenerCodigo` (al lado del correo, y «Reenviar»: `tienda_consultar_correo`, que cuenta
  el tope por ip, → `tienda_reservar_envio` → invitar → `tienda_anotar_invitado`) y `confirmarCodigo` (la caja de debajo, con sus 6
  números: `tienda_intento_de_codigo` → verificar → la prueba firmada del aparato, una cookie httpOnly de 30 minutos,
  `lib/correo-confirmado.ts` y `-servidor.ts`). `crearCuenta` («Crear mi cuenta») vuelve a exigir esa prueba y el usuario confirmado →
  `tienda_revisar_registro` → nombre del padrón → contraseña → `tienda_registrar_cuenta`; si la base dice que no, la confirmación se queda
  para corregir y reintentar (`lib/usuarios-servidor.ts` limpia lo abandonado). La casilla «Soy mayor de 18 años» la exige la base; las dos
  de WhatsApp al unirse al Club (ADR-0680) quedan cada una en `club_permisos` con medio `tienda_web`: «Novedades y promociones»
  (`tienda_casilla_whatsapp`, finalidad `publicidad_whatsapp`) y «Avisos de mi Club» (`tienda_casilla_avisos_club`, finalidad
  `avisos_club_whatsapp`), las dos por `tienda_unirse_al_club`. Con Google, `BotonGoogle casilla` manda `?acepto=` y `terminarConGoogle`
  no crea una cuenta nueva sin la versión vigente aceptada (`lib/google.ts`, `aceptoLosTextos`).
  Un correo es de una sola persona (`20261015054000`/`055000`): con el correo de contacto de OTRA ficha, `tienda_revisar_registro` dice
  `correo_de_otra_persona` al crear la cuenta (se sabe recién con el DNI) y `FormularioRegistro` lo pone bajo el campo, sin decir de quién es.
- Entrar cuenta para el Club y la cuenta que se cierra (`20261015055000`, **sin pegar en producción**): `app/acciones/entrada.ts`
  `anotarEntrada` → `lib/entrada-servidor.ts` → `retail.tienda_anotar_entrada` (al iniciar sesión en `FormularioEntrar`, al crear la
  cuenta y, como mucho una vez al día por sesión, desde `components/cuenta/EntradaDelDia.tsx` en `MarcoCuenta`/`MarcoCatalogo`, con la
  marca `tienda-entrada` de `lib/entrada.ts`). Si responde `cerrada` (la ficha se anonimizó), el servidor borra el usuario del proyecto
  de clientes (`borrarUsuarioDeCuentaCerrada`), cierra la sesión y «Entrar» lo explica. `GET /api/cuentas-cerradas` (cron de
  `apps/tienda/vercel.json`, 08:30 UTC = 03:30 Lima; `pasaComoCron` de `lib/cron.ts` con `CRON_SECRET`) → `barrerCuentasCerradas` →
  `tienda_usuarios_por_borrar` + `deleteUser` + `tienda_usuario_borrado`. Prueba en la base: `pnpm pruebas:clientas-correo`.
- «Mi cuenta» (Felipe 2026-10-15, `20261015131000` y `20261015132000`, **sin pegar en producción**): `app/acciones/mi-cuenta.ts` →
  `lib/mi-cuenta-servidor.ts` (reglas puras en `lib/mi-cuenta.ts`). `/cuenta/correo` («Cambiar mi correo»: su contraseña con
  `tienda_intento_de_clave`/`tienda_clave_correcta`, `tienda_pedir_cambio_correo`, el código SOLO al correo nuevo con el «cambio de correo»
  del proyecto de clientes y su plantilla `correo-nuevo.html`, `tienda_intento_cambio_correo`, y `tienda_correo_confirmado` con el correo
  que el PROYECTO dice que quedó; `/cuenta` lo concilia si la base no contestó). `/restablecer-acceso` (pública: el código que pidió una
  tienda desde la ficha del ERP, `tienda_restablecer_reenviar`/`tienda_restablecer_intento`, y la contraseña nueva, todo junto) y
  `POST /api/restablecer-acceso` (el primer código, con la ficha de un solo uso del ERP: `tienda_restablecer_enviar`). `/cuenta/eliminar`
  (`tienda_antes_de_eliminar` y `tienda_eliminar_mi_cuenta`: frena con un pedido web en curso o un apartado abierto; si no, la
  anonimización de siempre, `fn_clienta_anonimizar(…, 'tienda_web')`, y se borra su usuario del proyecto de clientes). La forma del correo
  con código es la de «Crear cuenta» (`components/cuenta/CorreoConCodigo.tsx`). Prueba en la base: `pnpm pruebas:tienda-mi-cuenta`.
- `/catalogo` (grupo `(catalogo)`, con cuenta: el proxy y el layout) → `lib/tiendas-servidor.ts` `leerSedes()` (las píldoras «Ver lo
  que hay en», `?sede=` con el nombre web de la tienda: `lib/sede-elegida.ts`) y `lib/catalogo-servidor.ts` `leerCatalogo(sede)` →
  `retail.tienda_catalogo(p_sede)`: lo publicado en la Vitrina web al precio de esa tienda (`fn_precio_en_sede`) o, con «Todas», al
  mayor entre las tiendas de la web, con la campaña encima (la regla de la caja, ADR-0403), sus colores y hasta dos fotos del almacén
  público; `lib/catalogo.ts` filtra por categoría y ordena, y `components/TarjetaPrenda.tsx` dibuja la tarjeta. La tarjeta suma las insignias de Catálogo ▸ Insignias (`prenda.insignias`, `fn_tienda_insignias_de` por lote, `20261023205000`, ADR-0489 act. c): hasta 3 EN TOTAL con lo que la foto ya dice (descuento, «Nuevo», puesto; la empresa no cuenta) y un «+N»; todo en UNA fila (`components/FilaDeInsignias.tsx`: muestra las que caben enteras en el ancho de la tarjeta y cuenta el resto en el «+N») y la empresa sola debajo; la lógica pura es `lib/insignias.ts` (`cuantasCaben`) + `insigniasAsignadasDeTarjeta` (`lib/catalogo.ts`). Si la base no
  responde, la página dice que no se pudo cargar. Desde la actividad 4 (`20261015012000`) cada prenda trae también su NIVEL en cada
  tienda de la web y en todas (`stock`: «hay», 3, 2, 1 o 0, nunca la cifra de 4 o más; `fn_tienda_nivel` con el umbral de
  `configuracion_tienda_web`): con una tienda elegida, la lista deja solo lo que hay en ella («N más en otras tiendas») y cada tarjeta
  dice su nota (`lib/stock.ts` `notaDeStock`: «Quedan 2 en Lima», «Solo en Trujillo», «Quedan pocas»). Desde ADR-0760 (2026-12-23) el catálogo y el probador
  se guardan por `tienda_huella_estable()`, que una venta no mueve, y su stock lo pone `lib/niveles.ts` desde `tienda_niveles(sede)`;
  los filtros, los looks y la ficha se guardan por las dos huellas (`tienda_huella_estable` y `tienda_huella_stock`), en
  `lib/compartido-servidor.ts`.
- Los filtros de COLOR y TALLA de `/catalogo` (ADR-0512, 2026-10-26): `?color=negro,blanco&talla=M` en la dirección → `app/(catalogo)/catalogo/page.tsx` los lee
  (`lib/filtros-color-talla.ts` `leerElegido`: la regla pura, la misma en el servidor y el navegador) y, solo si se pidieron, pide `lib/filtros-servidor.ts` `leerFiltros(sede)` →
  `retail.tienda_filtros(p_sede)` (`20261026145000`, sin pegar en producción: las variantes `[prenda, color, talla]` que la tienda ofrece, `fn_tienda_precios`, con unidades libres,
  `fn_tienda_disponible`, más `colores{código: familia_color}`; sin cifras ni niveles; solo `tienda_web`; 30 s por tienda como el catálogo; la base la corta a los 2 s y la lista no
  espera más: si falla, la lista se ve entera y lo dice). `lib/filtros-lista.ts` filtra POR VARIANTE (`prendasQuePasan`), rehace los números de grupos y categorías sin moverlos,
  lleva lo elegido al grupo o categoría de cada enlace (`elegidoEnElDestino`, con su frase `data-quita`) y corrige una dirección que no está escrita como la escribe la tienda
  (`esLaDireccionCanonica` → redirección estable). Las 13 familias de color para quien compra: `packages/shared/src/colores-de-la-tienda.ts`. En el navegador, `components/filtros/`:
  `ProveedorFiltros` (lo elegido, `GET /api/filtros` con las variantes —50,8 kB, 7,8 kB con gzip—, la lista nueva 300 ms después del último toque con `router.replace`),
  `PalabrasDeFiltros` + `PanelDeFiltro` (computadora), `BotonDeFiltros` + `HojaDeFiltros` (celular, sobre `components/instalar/HojaNativa.tsx`), `ZonaDeFiltro` (las opciones, de los dos),
  `FichasDeFiltros` (lo elegido y el aviso con «Deshacer», `lib/filtros-aviso.ts`); estilos en `app/estilos/filtros.css`. La tarjeta (`lib/filtros-lista.ts` `coincidenciaDe`) dice «En Negro · talla M»
  y su enlace lleva `?color=&talla=`, que la ficha lee (`lib/ficha.ts` `tallaInicial`). Pruebas: `pnpm pruebas:tienda-filtros` (la función, con mutantes) y los `lib/filtros-*.test.ts`.
- `/catalogo/[id]` (la ficha, actividad 4) → `lib/ficha-servidor.ts` `leerFicha(id, sede)` → `retail.tienda_ficha(p_producto, p_sede)`:
  el modelo publicado con su precio y campaña, colores, tallas en el orden de la tienda, sus fotos del almacén público y, por talla, su
  precio en la tienda elegida y su nivel en cada tienda (lo libre de `fn_existencias_base`: piso + almacén, sin Cuarentena ni lo apartado,
  que incluye las reservas de los pedidos web; sin el Taller ni las tiendas escondidas). `null` si el modelo no se ve en la web (la página
  responde «Esta prenda ya no está»). `lib/ficha.ts` decide qué se ve al elegir color y talla, y `components/FichaPrenda.tsx` dibuja las
  fotos, los colores, las tallas y la tabla «Cuánto hay por tienda». Debajo, «También te puede gustar» sale de `leerCatalogo`. Las insignias de Catálogo ▸ Insignias que alcanzan al modelo (a mano o por categoría, aprobadas, vigentes hoy y de esa tienda; sin descuento: ese es el chip rojo) llegan en `prenda.insignias` (`fn_tienda_insignias`, `20261023182000`, ADR-0489) y `chipsDelCatalogo` las pone entre «Nuevo» y «N.º … en más vendidos». Cada chip lleva el dibujo de su insignia (la calabaza de Halloween…): los dibujos y el reconocimiento por nombre viven en `packages/shared/src/insignias-visual.ts` (datos; el ERP los pinta en `components/MuestraEtiqueta.tsx` y la tienda en `components/IconoInsignia.tsx`). El dibujo se puede elegir al crear la insignia o cambiar desde su pase, y también se puede subir una imagen propia (`etiquetas.icono` o `etiquetas.icono_imagen`, excluyentes; `fijar_icono_etiqueta`; `components/sellos/ElegirDibujoDeInsignia.tsx`; la imagen se reduce en el navegador con `lib/imagen-de-insignia.ts` y va al almacén público `retail-insignias`; ADR-0490): manda la imagen, luego el dibujo elegido y luego el nombre (`dibujoResuelto`, `packages/shared/src/insignia-imagen.ts`), y la tienda lo recibe en `{id, nombre, icono, imagen, silueta, descuento}` de cada insignia. La imagen puede pintarse como **silueta** (`etiquetas.icono_imagen_silueta`, `20261023221000`, ADR-0490 act. b): el navegador la convierte en un molde blanco (`lib/silueta-de-imagen.ts`) y cada lugar la pinta con su color (`.silueta-insignia` en el ERP, un `<mask>` en el sello, `.t-ins-silueta` en la tienda). Las piezas
  internas de las dos lecturas (`fn_tienda_nivel`, `fn_tienda_umbral`, `fn_tienda_sedes_web`, `fn_tienda_sede_elegida`,
  `fn_tienda_disponible`, `fn_tienda_libre`, `fn_tienda_precio_talla`, `fn_tienda_precios`, `fn_tienda_insignias`) no las llama nadie de afuera. Prueba en la base: `pnpm pruebas:tienda-ficha` (con `--mutantes`, contra versiones
  rotas a propósito).
- La ficha y las tarjetas conectadas (integración de las actividades 4, 5, 7, 11 y 12): en la ficha, `lib/ficha.ts` `botonDeLaFicha` decide
  el botón principal («Elige tu talla»; `components/bolsa/AgregarALaBolsa.tsx` si esa talla hay en alguna tienda de la web;
  `components/club/BotonAvisame.tsx` si no hay en ninguna, con lo ya pedido de `leerGuardadosEnBase`) y a su derecha va el corazón
  (`BotonFavorito forma="ficha"`); «Ver mi bolsa (N)» lee la cookie (`lib/bolsa-servidor.ts` `cuantasEnLaBolsa`); en el celular, el botón y
  el corazón van en la barra de abajo (`.t-pdp-barra`, pegada mientras se ve la prenda y lo de abajo). La propuesta k («Otra persona ya
  separó la última en Trujillo…», `avisoOtrosSepararon`) sale de `lib/ficha-servidor.ts` `leerSeparadasPorOtros` →
  `retail.tienda_separadas_por_otros(usuario, modelo, tienda)` (`20261015044000`): por talla, solo sí o no según si los pedidos web por
  confirmar de OTROS clientes que recogen ahí (sin vencer) cubren lo libre de `fn_tienda_disponible`; prueba: `pnpm pruebas:tienda-separadas`.
  «Combínalo con» es el primer look que la lleva (`leerLooks` → `combinaCon`). La tarjeta (`components/TarjetaPrenda.tsx`) lleva el corazón
  y, desde 960 px, «Agregar» con la talla (`components/RapidoDeTarjeta.tsx`: pide las tallas al quedarse el mouse, `GET /api/tallas` →
  `lib/tarjeta-servidor.ts` `leerTallasParaAgregar` → la ficha de ese modelo; una ruta y no una acción, desde el 2026-10-17: las acciones van
  de a una y las de varias tarjetas, y «Agregar a la bolsa», se hacían esperar; el catálogo no trae tallas y no cambia de forma). Al tocar una tarjeta, `components/PrendaTocada.tsx`
  guarda lo que ya mostraba (sus `data-*` y su foto, `lib/prenda-tocada.ts`): el esqueleto de la ficha y la ficha lo usan mientras llega.
  Los esqueletos (`components/FormaDelEsqueleto.tsx`, una forma por página, `lib/esqueleto.ts`) y el fundido entre vistas
  (`components/Vistas.tsx`, `app/estilos/vistas.css`) están en ADR-0445; de una lista a otra (misma página, otra dirección) el esqueleto lo
  pone la página de antes (`components/EnCamino.tsx`). Lo guardado lo lee el marco del catálogo
  (`app/(catalogo)/layout.tsx`, una vez por petición) y lo reparte a toda tarjeta (`components/club/Guardados.tsx` `ProveedorGuardados`):
  los corazones del mismo modelo cambian juntos. «Tus favoritos» es `/catalogo?lista=favoritos` (`lib/catalogo.ts` `deFavoritos`; no se
  filtra por la tienda elegida); «Mi cuenta» usa la misma tarjeta, con `guardado` dicho por la página.
- `/inicio` (el Inicio con cuenta, actividad 5; adonde lleva el proxy a quien tiene sesión, `INICIO_CON_CUENTA`) → `leerPortada()`
  (la campaña del héroe), `leerSedes()` y `leerCatalogo(sede)`: desde `20261015013000`, cada prenda de `retail.tienda_catalogo` trae
  también `nuevo` ({dias} si su PRIMER ingreso a una tienda, `fn_es_llegada`, fue hace 30 días o menos, o si está fijada en la Vitrina;
  nunca si está quitada) y `vendidos` (su puesto, 1 a 20, por unidades vendidas en 30 días en toda la red, la definición de Catálogo ▸
  Productos; nunca las unidades), sin las familias fuera de los motores (`fn_categoria_entra_a_motores`). Piezas internas:
  `fn_tienda_lo_nuevo`, `fn_tienda_mas_vendidos`. `lib/inicio.ts` arma el héroe (la campaña o Lo nuevo), los círculos de categorías y la
  cabecera con cuenta (`components/CabeceraConCuenta.tsx`: «Lo nuevo», el menú «Ropa», «Arma tu look», «Más vendidos» y «Ofertas»; el
  buscador que filtra mientras se escribe sobre el índice que manda el servidor, `lib/buscador.ts`; el corazón de los favoritos con su
  globo, solo en la computadora, a `/catalogo?lista=favoritos`; «Mi cuenta» y la bolsa). La cabecera es del navegador: el marco le pasa la
  bolsa ya dibujada (`components/bolsa/BotonBolsa.tsx`, de servidor, lee la cookie) y cuántos favoritos hay (`lib/cabecera-servidor.ts`
  `cuantosFavoritos()` → `leerGuardadosEnBase`, una lectura por petición con `cache`). `components/MarcoCatalogo.tsx` es el marco de las
  páginas con cuenta (también de «Arma tu look») y `components/cuenta/MarcoCuenta.tsx` el de la cuenta y la ayuda; el pie con cuenta
  (`components/Pie.tsx`) lleva las listas, «Arma tu look» y la tienda elegida. En el Inicio, entre Lo nuevo y las ofertas, «Arma tu
  look» (`leerLooks(sede)`: hasta tres láminas y «Ver todos»; sin looks, no sale). Las listas de la maqueta son
  `/catalogo?lista=nuevo|ofertas|vendidos` (las ofertas, con `&campana=<id>`; `lib/catalogo.ts`). Prueba en la base:
  `pnpm pruebas:tienda-inicio`.
- El aviso al entrar (Felipe, 2026-10-14: «si no le llegan los avisos por WhatsApp, cuando inicie sesión igual le debe salir algún
  mensaje»; **sin pegar en producción**): arriba del `/inicio`, lo que la persona tiene a su favor en el Club → `lib/inicio-aviso-servidor.ts`
  `leerAvisosDelClub()` → `retail.tienda_mis_avisos_del_club(usuario)` (`20261015045000`, `stable`: no escribe nada, tampoco la visita de
  «Mi cuenta»): el cumpleaños disponible, el vale disponible y cada talla que esperaba y llegó, con las reglas de `tienda_mi_club`.
  `lib/inicio-aviso.ts` (puro) lo dice con los textos de «Mi cuenta» y decide qué sale; `components/AvisoAlEntrar.tsx` lo dibuja y
  «Entendido» → `app/acciones/inicio.ts` `entendiElAviso` lo recuerda en ese aparato con una cookie por aviso (`tienda-aviso-<clave>`,
  con dueño). Prueba en la base: `pnpm pruebas:tienda-avisos` (compara ficha por ficha con `tienda_mi_club`).
- `/como-separar` y `/cambios-y-devoluciones` (la ayuda, con y sin cuenta, actividad 5) → `lib/ayuda-servidor.ts` `leerAyuda()` →
  `retail.tienda_ayuda()`: las horas para que la tienda confirme y los días para recoger (`configuracion_tienda_web`) y los días para
  cambiar una prenda (`fn_dias_plazo_cambio`, el número que imprime la boleta). Sin base, la página los dice sin número. «Cómo separar»
  nombra las tiendas con `leerSedes()`.
- La bolsa y «Separar» (actividad 7; **sin pegar en producción**): la bolsa vive en la cookie `tienda-bolsa` (solo qué prendas y
  cuántas, la tienda de recojo y la marca del próximo «Separar»; nunca un precio), la leen y escriben `lib/bolsa.ts` (formato, reglas y
  lo que muestra la página) y `lib/bolsa-servidor.ts`, y la cambian SOLO las acciones de `app/acciones/bolsa.ts`: `agregarALaBolsa`
  (pregunta antes a la base si se puede), `agregarLookALaBolsa` (un look: todas sus prendas con la misma regla, `revisarParaAgregar`),
  `quitarDeLaBolsa`, `elegirTiendaDeRecojo`, `separar` y `volverASeparar`. `/bolsa` →
  `retail.tienda_bolsa(lineas, sede)`: cada prenda al precio de la tienda elegida (sin tienda, o si ahí no se vende, el mayor de la web)
  con la campaña, y por tienda solo «alcanza / hay / se vende» (nunca la cifra; «se vende» = sin etiqueta que la limite y con precio en
  esa tienda). «Separar» → `retail.tienda_separar(usuario_web_id, ubicacion_id, lineas,
  token)`: vuelve a calcular cada precio (`fn_tienda_precio_talla`, la regla única del precio de la tienda, la misma de la bolsa, la
  ficha, el catálogo y el look) contra el que el cliente vio (una talla sin precio en la tienda de recojo y con precio en otra de la web
  es `tienda_separar_no_se_vende`; `tienda_separar_no_publicada` queda para lo que no está en la tienda online), llama a
  `crear_pedido_web` (no toca el stock) y, en la misma transacción, cierra las esperas de «Avísame» de esa cuenta por las prendas que
  separó (`esperas_web.pedido_web_id`); la marca de la cookie hace que dos toques den el mismo pedido. Un cliente tiene a lo sumo 3
  separaciones «por confirmar» vigentes a la vez (Felipe, 2026-10-14; la constante `c_tope_por_confirmar`, mirada después de la marca;
  hint `tienda_separar_tope` con el tope en `detail`). Cada negativa de la base (su hint) se dice con `respuestaDeSeparar` de
  `lib/bolsa.ts`; la del tope lleva el camino a «Mis pedidos». `/bolsa/separado/[numero]`
  («¡Listo, lo separaste!», el WhatsApp con el mensaje armado al número de la tienda), `/cuenta/pedidos` y `/cuenta/pedidos/[numero]`
  → `lib/pedidos-servidor.ts` → `retail.tienda_mis_pedidos` / `retail.tienda_pedido` (envuelven `fn_pedidos_web_de_clienta` con los
  plazos de `configuracion_tienda_web`; solo los de esa cuenta). Un pedido que la tienda no confirmó o anuló dice por qué con una frase
  para el cliente (`porQueSeCerro` de `lib/pedidos.ts`), nunca con la etiqueta del ERP. Las piezas que pone la integración en la ficha y
  las tarjetas: `components/bolsa/AgregarALaBolsa.tsx` (`AgregarALaBolsa`, `AgregarRapido`); `components/bolsa/BotonBolsa.tsx` ya está en
  la cabecera con cuenta.
  Migraciones `20261015021000`, `20261015022000` y `20261015023000`; prueba en la base: `pnpm pruebas:tienda-bolsa`. Desde la actividad 10,
  cada pedido trae el número de su boleta (`boleta` en `fn_pedidos_web_de_clienta`, `20261015052000`): pagado y listo, el código para
  recoger y la boleta; entregado, la boleta, cuándo lo recogió y el plazo de cambio (7 días, en cualquier tienda).
  Un pedido pagado que la tienda anuló (`20261015115000`) dice por qué con la frase de su motivo (también «No pudimos tener lista una de
  tus prendas para entregártela.»), cuánto se le devuelve y por qué medio (`textoDeDevolucion`), lo devuelto (`devuelto`) y su nota de
  crédito si su boleta ya estaba aceptada (`nota_credito`).
- «Mi cuenta» abre con «Mis pedidos» (`components/cuenta/MisPedidosEnLaCuenta.tsx` → `leerMisPedidos`: los tres últimos y el camino a
  `/cuenta/pedidos`), antes de los bloques del Club.
- El Club en la cuenta (actividad 12): `/cuenta` → `lib/club-servidor.ts` `leerMiClubEnBase()` → `retail.tienda_mi_club(usuario)`: sus
  beneficios con las reglas que cobra la caja (`fn_club_beneficios`, `fn_club_aniversario_calculo`, `club_canjes`), «Novedades para ti»
  (lo de «Lo nuevo» —`fn_tienda_lo_nuevo`, la misma regla del catálogo— que llegó desde su visita ANTERIOR: `cuentas_web_visitas`,
  `fn_tienda_novedades(desde)`), sus favoritos y sus esperas (con «llegó» y «dónde hay» según la regla de «hay» de la ficha); las prendas
  las dibuja `TarjetaPrenda` con el catálogo (`leerCatalogo(null)`). Textos en `lib/club.ts`, bloques en
  `components/club/BloquesDelClub.tsx`. Los botones (en la ficha y en cada tarjeta): `components/club/BotonFavorito.tsx` →
  `app/acciones/club.ts` `guardarFavorito` → `tienda_favorito` (tabla `favoritos_web`) y `components/club/BotonAvisame.tsx` →
  `pedirAviso` → `tienda_avisame` (tabla `esperas_web`, por prenda y tienda; si hay —`fn_tienda_libre`, la regla de la ficha—, no
  anota); «Quitar» → `tienda_quitar_avisame`; «Separar» la cierra sola (con su pedido); lo ya guardado, `leerGuardadosEnBase()` →
  `tienda_mis_favoritos_y_esperas` (solo los favoritos de modelos que hoy se ven en la web: el globo del corazón cuenta lo mismo que
  «Tus favoritos»; `tienda_mi_club` sí los trae todos, y «Mi cuenta» dice cuántos ya no están en la tienda online). Una espera anotada
  en una tienda que después se escondió de la web se lee como «cualquier tienda» en «Mi cuenta», en el aviso al entrar, en lo guardado
  y en el ERP (`fn_tienda_sede_elegida`). Prueba en la base: `pnpm pruebas:tienda-club` (secciones F y T).
- `/recomendaciones` (ADR-0408, Felipe 2026-10-15; con cuenta: `lib/sesion.ts`; `20261015134000`, **sin pegar en producción**): el
  cliente le escribe a CAYLA lo que quiera recomendar, sobre una tienda de la web o «CAYLA en general», y ve lo que ya mandó con la
  respuesta. El enlace va en el pie con cuenta (`components/Pie.tsx`) y en el menú de la cabecera (`CabeceraConCuenta.tsx`). `page.tsx` →
  `lib/recomendaciones-servidor.ts` `leerMisRecomendaciones` → `retail.tienda_mis_recomendaciones(usuario)` (las suyas, su estado para
  el cliente —recibida, leída o respondida— y cuántas lleva hoy), `leerMiCuentaEnBase` (su nombre, que va con la recomendación) y
  `leerSedes()`; «Enviar» →
  `components/recomendaciones/FormularioRecomendacion.tsx` → `app/acciones/recomendaciones.ts` `enviarRecomendacion` →
  `recomendarEnBase` → `retail.tienda_recomendar(usuario, texto, tienda, marca)`: limpia el texto (de 10 a 1000 letras, contadas como
  el contador de la página, `lib/recomendaciones.ts`), pone el tope (3 por día de Lima, `fn_recomendaciones_tope`) y no duplica (la
  marca del borrador: dos toques o un reintento devuelven la misma). Responde `{estado}`, nunca un error de negocio. Lo que ya mandó lo
  dibuja `components/recomendaciones/MisRecomendaciones.tsx`. Tabla `recomendaciones_web` (cuenta y ficha; sin políticas: solo sus
  funciones). Al anonimizar la ficha (disparador `clientas_recomendaciones_al_anonimizar`), sus recomendaciones se quedan, pero el ERP
  ya no la nombra y del texto y la respuesta se quitan su nombre, DNI, celular y correo (`[…]`). Prueba en la base:
  `pnpm pruebas:recomendaciones-web`.
- `/looks` y `/looks/[id]` («Arma tu look», actividad 11; grupo `(catalogo)`, con cuenta) → `lib/looks-servidor.ts` `leerLooks(sede)` y
  `leerLook(id, sede)` → `retail.tienda_looks(p_sede)` y `retail.tienda_look(p_id, p_sede)`: los looks encendidos con TODAS sus prendas a
  la vista, en su orden, con la lámina (x, y, ancho y giro de cada prenda), lo que vale cada prenda en SU color en la tienda del catálogo
  (`fn_tienda_precios` por color, la regla única del precio: el mismo de la ficha y de la bolsa; una campaña solo en el negro no le
  pone «Desde» a la prenda negra ni se le pega a la beige), el total y, en el look abierto, las tallas que la ficha ofrece de cada prenda
  en esa tienda (ninguna a S/ 0) con «hay» (la regla de la ficha, `fn_tienda_disponible` en las tiendas de la web; nunca la cifra). `lib/looks.ts` valida y prepara; `components/looks/Lamina.tsx` dibuja la lámina y
  `components/looks/AgregarLook.tsx` la hoja de tallas, que entrega las líneas a `components/looks/AgregarLookALaBolsa.tsx` →
  `app/acciones/bolsa.ts` `agregarLookALaBolsa` (sin precios: la bolsa los pide a la base con la tienda de recojo); al terminar, el aviso
  de abajo y el salto del globo de la bolsa. Las dos páginas llevan el marco de la tienda (`MarcoCatalogo`, con «Arma tu look» marcado) y
  piden cuenta en el proxy (`lib/sesion.ts`). Estilos en `app/estilos/looks.css`.
- `/looks/arma` («Arma el tuyo», el probador de looks, ADR-0434 actividad 4; grupo `(catalogo)`, con cuenta; se llega desde
  el Inicio y «Outfits listos» —la cabecera ya no lo enlaza desde ADR-0455, y desde ADR-0760 tampoco lo pregunta—, la tarjeta de arriba
  de «Arma tu look» —`components/probador/EntradaProbador.tsx`, con el probador quieto en lo primero que hay— y la ficha —«Arma un look
  con esta prenda», `FichaPrenda` prop `probador`, solo si `armarProbador` la acepta en esa tienda: abre con ella en el color elegido—;
  actividad 10) → `lib/catalogo-servidor.ts` `leerCatalogo(sede)` (qué se ve, su nombre y sus colores; con una tienda
  elegida, solo lo que hay ahí) + `lib/probador-servidor.ts` `leerProbador(sede)` → `retail.tienda_probador(p_sede)` (`20261017025000`: por
  prenda publicada con largo —propio o típico— y algún recorte LISTO, su largo, sus recortes con el color de su foto, y por COLOR su precio
  —`fn_tienda_precios` por color, el de la bolsa— y su nivel por tienda —`fn_tienda_disponible`—; y `combina`, de `colores.combina_con`),
  guardada medio minuto como el catálogo. `lib/probador.ts` (pura, con su prueba) junta las dos (`armarProbador`: la zona de cada
  categoría sale de `zonaDelProbador`, en `packages/shared/src/categorias-de-la-tienda.ts` desde 2026-10-17, la misma tabla que leen
  `lib/grupos.ts` y el ERP; el bolso es Bolsos y Carteras), arma el look (`poner`, `quitar`, `sorprender`, `completarLook`), lo
  pone en la dirección (`?p=CÓDIGO.COLOR~…`, `codificarLook`/`lookDeLaUrl`) y dibuja la figura a 2,5 px por cm (`cajaDe`). Lo dibujan
  `components/probador/Probador.tsx` (el estado), `Figura.tsx` (la escena: prendas, las que asoman, números, flechas, deslizar, teclado,
  «Sorpréndeme»), `Colores.tsx`, `TiraDeOpciones.tsx` y `TuLook.tsx`; la franja de tiendas es `FiltroDelProbador.tsx` (conserva el look,
  por la prop `franja` de `MarcoCatalogo`). «Ver todas» y «Buscar otra» (actividad 5) abren `Buscador.tsx`, una hoja a pantalla
  completa (`<dialog>`) que vive en la dirección (`?buscar=<zona>`: «atrás» la cierra) y busca en lo que la página ya trajo, con
  `lib/probador-buscar.ts` (pura, con su prueba: zonas, coincidencias sin tildes, el color de cada tarjeta, conteo y sugerencias que salen
  de lo que hay); «Probar» pone la prenda en ese color. «Agregar a mi bolsa» (actividad 6, `AgregarTuLook.tsx`) pide las tallas de cada
  prenda en su color con `app/acciones/probador.ts` `tallasDeTuLook` (la ficha que la tienda ya guarda, `leerFicha` + `tallasDelColor`;
  «hay» en alguna tienda de la web), arma el look para la hoja (`lookParaLaHoja`) y abre la MISMA hoja de tallas de los looks
  (`components/looks/AgregarLook.tsx`, con `conBoton={false}` y `abiertaAlMontar`) y la MISMA acción `agregarLookALaBolsa`; el aviso es
  `avisoDelLook(null, …)` («de tu look»). En la computadora (actividad 7) es la misma pieza reacomodada con una grilla de áreas en
  `probador.css` (`@container tienda (min-width: 960px)`): la figura a la izquierda, fija al bajar, y a la derecha «Tu look», los colores,
  las opciones en grilla, el total y las promesas. Su esqueleto de carga es la forma `probador` de `FormaDelEsqueleto`. Estilos en
  `app/estilos/probador.css`. Prueba en la base: `pnpm pruebas:tienda-probador`.
  **Guardar el look** (actividad 8): el corazón de la cabecera del probador (`components/probador/CorazonDelLook.tsx`) llama a
  `app/acciones/probador.ts` `guardarTuLook` / `quitarTuLook` → `lib/looks-guardados-servidor.ts` → `retail.tienda_guardar_look` /
  `tienda_quitar_look` (`20261017044000`: tablas `looks_web` + `look_web_piezas`, de 2 a 4 prendas por modelo y color, una vez por look
  —la huella, sin importar el orden—, hasta 30 vivos por cuenta, quitar marca `quitado_en` y no borra; cerrar o eliminar la cuenta los
  quita en `fn_cuentas_web_cerrar_al_anonimizar`). Va lleno si el look de la figura es uno guardado (`lib/looks-guardados.ts`
  `buscarGuardado`, con los de `tienda_mis_looks` que la página lee junto con lo demás).
- `/looks/guardado/[id]` (un look guardado, actividad 8; grupo `(catalogo)`, con cuenta) → `leerMisLooksEnBase(cuenta)` →
  `retail.tienda_mis_looks` (solo los de la cuenta que pregunta: otro, con el enlace, ve «Este look ya no está») + `leerCatalogo` y
  `leerProbador` (las prendas de TODAS las tiendas, como los favoritos: cada color dice dónde hay). `lookDelGuardado` lo pone en su lugar
  y aparta lo que ya no está; el precio y el stock son los de hoy (no se guarda ninguno). Lo dibujan `FiguraQuieta.tsx` (la misma figura
  del probador, quieta, con sus números), `NombreDelLook.tsx` (`renombrarTuLook` → `tienda_renombrar_look`), `AgregarLookGuardado.tsx`
  (el `AgregarTuLook` del probador, a lo ancho) y `QuitarLookGuardado.tsx`; «Editar en el probador» abre `/looks/arma?p=…`. Su
  esqueleto es el de la ficha. En `/catalogo?lista=favoritos`, «Tus looks» (`components/probador/TusLooks.tsx`) va arriba de las
  prendas, solo con la lista entera. Prueba en la base: `pnpm pruebas:tienda-looks-guardados`. «Compartir» (actividad 9,
  `components/probador/CompartirLook.tsx`) abre una hoja (`HojaNativa`) con la imagen para estados, que arma
  `app/(catalogo)/looks/guardado/[id]/historia/route.tsx` (1080×1920, `next/og`, solo para la cuenta dueña: lleva el nombre del look), y
  comparte el archivo con el enlace público por la hoja del celular (`navigator.share`), o lo descarga, o copia el enlace.
- `/tu-look?p=…` (un look compartido, actividad 9; **público**, fuera del grupo `(catalogo)`, con `MarcoCuenta segunSesion`) →
  `lib/compartir-servidor.ts` `prendasParaCompartir()` (el catálogo y el probador de todas las tiendas, las mismas lecturas guardadas) +
  `lookDeLaUrl`: la figura y cada prenda con su color, SIN precio ni cuánto hay; sin cuenta, «Crea tu cuenta y arma el tuyo» (vuelve
  al probador con este look, `hrefConVolver`) y, con cuenta, «Pruébatelo en el probador». Su vista previa para WhatsApp (`og:image`) es
  `app/tu-look/vista/route.tsx` (1200×630, `next/og`, pública y guardada un día en la red; una dirección escrita de otra forma va a la
  del probador, 308). Las dos imágenes salen de `lib/imagenes-del-look.tsx` (plantillas de satori), `lib/compartir-look.ts` (pura, con
  su prueba: el enlace, dónde va cada tarjeta, el título) y `lib/fuentes-og.ts` (EB Garamond y Heebo en TTF desde Google Fonts, en
  memoria; si Google no contesta, la letra de `next/og`). El logo y el colibrí salen de `lib/marca.ts` (ADR-0446), sin pedir nada a la
  red. Ninguna imagen pública lleva un texto que venga en la dirección.
- **Un solo precio y una sola tienda elegida** (integración de la tienda, 2026-10-15). El precio de una prenda (talla y color) en la web
  lo dice `fn_tienda_precio_talla(prendas, tienda)` (`20261015012000`): el de la tienda elegida (`fn_precio_en_sede`) o, con «Todas», el
  mayor entre las de la web (sin ninguna, el de la grilla), con la campaña de la caja encima (la de mayor %, `fn_descuento_campana`,
  ADR-0403), y si se OFRECE (activa y con precio en esa tienda: una talla a S/ 0 es de empaque, ADR-0384). La leen la bolsa y
  «Separar» directo, y la ficha, el catálogo, «Arma tu look» y el total del look en el ERP por `fn_tienda_precios(modelos, tienda,
  por_color)`, que suma el resumen de la tarjeta (del modelo, o del modelo en un color para una prenda de un look). La tienda elegida es
  `fn_tienda_sede_elegida(tienda, tiendas_de_la_web)`: una escondida o un id cualquiera es «Todas» (precio y stock) o «cualquier
  tienda» (una espera de «Avísame», al anotarla y al leerla). `fn_bolsa_web_precios` queda como nombre viejo, sin regla propia. Lo
  vigila `pnpm pruebas:tienda-ficha` (secciones 9 y 10: las cuatro dicen el mismo precio con y sin precio propio, con campaña del modelo,
  de la categoría y las dos, con «Todas» y sin tiendas en la web; lo que se ofrece es lo mismo en la ficha, el look y la bolsa; romper
  la pieza común las cambia a todas juntas).
- **Una sola regla de «hay» y de «nuevo»** (integración de la tienda, 2026-10-15). «Hay» —si una prenda o talla se puede llevar— lo
  dice `fn_tienda_disponible(productos, tiendas)` (`20261015012000`: lo libre de `fn_existencias_base`, sin Cuarentena ni lo apartado
  —que incluye las reservas de los pedidos web confirmados—, solo tallas activas) con las tiendas de `fn_tienda_sedes_web()` (sin el
  Taller ni las escondidas; sin ninguna, ninguna), y `fn_tienda_libre(prenda, tiendas)` es su suma para una sola talla. La leen la
  ficha y el catálogo, la bolsa y «Separar», los looks, «Avísame», las esperas de «Mi cuenta» y «Esperan una talla» del ERP; ninguna
  suma `stock` por su cuenta (`fn_tienda_sedes_ids` queda como nombre viejo de `fn_tienda_sedes_web`). «Nuevo» lo dice
  `fn_tienda_lo_nuevo` (`20261015013000`, que también devuelve cuándo llegó), y «Novedades para ti» la llama. Lo vigila
  `pnpm pruebas:tienda-club` (secciones R, N y S: Cuarentena y pedido web confirmado dicen «no hay» en todas a la vez, y romper esas
  piezas a propósito rompe a todas juntas). Al CONFIRMAR, el motor del pedido web (`fn_pedido_web_reservar`, `20261014235000`) reserva
  fila por fila del piso, el almacén o lo sin lugar de cualquier tienda abierta: coincide con la ficha salvo en una sububicación de una
  tienda de otro tipo (un «rack»), que la ficha cuenta y el motor no.
- **La medición de la tienda** (ADR-0447): `components/Medicion.tsx` (en `app/layout.tsx`) sortea 1 de cada 2 visitas
  (`lib/medicion-muestra.ts`) y solo en esas carga aparte `components/MedicionActiva.tsx` (`useReportWebVitals` y el toque → esqueleto →
  página, que reconoce el esqueleto por `data-esqueleto` en `EsqueletoDePagina`). Un envío al ocultarse la pestaña a `POST /api/medicion`
  (`app/api/medicion/route.ts`), que valida con `lib/medicion.ts` (`leerEnvio`, páginas de `RUTAS_MEDIDAS`) y escribe una línea
  `medicion_tienda {…}` en el registro de Vercel; sin base ni sesión (el proxy no la mira). Se lee con `pnpm --filter tienda medicion:leer`
  (`scripts/medicion-leer.mjs` + `scripts/medicion-resumen.mjs`), que guarda lo bajado en `apps/tienda/.medicion/` (fuera de git).

---

## 4. Modelo de datos (schema `retail`)

### 4.1 Tablas por dominio

- **Catálogo**: `categorias` (familia fija + nombre editable),
  `productos` (SKU padre), `variantes` (SKU vendible: talla+color, `costo`,
  `precio`, `precio_taller`, `stock_minimo`).
- **Inventario**: `stock` (snapshot `variante_id+sede_id`, `cantidad >= 0`),
  `movimientos` (**append-only**, fuente de verdad — `stock` es un derivado
  que nunca se edita a mano), `contenedores` (ubicaciones fijas por sede),
  `lotes` (recepción/fardo), `stock_almacen` (bolsa de almacén interno,
  separada del piso de venta pero dentro de la misma sede). (V1; hoy: no hay `contenedores` ni `stock_almacen`;
  piso, almacén y cuarentena son `sububicaciones` de cada ubicación, con `tipo` `piso_venta`/`almacen_tienda`/
  `cuarentena`, y `stock` es una fila por variante, ubicación y sububicación.)
- **Bajadas al piso** (2026-09-25, ADR-0208 bloque 1; su migración, `0100`, no se confirmó aparte en producción, pero
  las tablas existen si `fn_verificar_bajadas()` respondió 0 filas, como dijo Felipe el 2026-09-25): `bajadas_piso` (el documento de
  una sesión de escaneo: `token_cliente` único, tienda, `persona_id` del responsable, `huella` md5 de la lista) y
  `bajada_piso_items` (una fila por prenda; su llave es el `movimiento_id` que escribió `mover_interno`, así que un
  movimiento pertenece a una sola bajada; única por bajada y prenda; nunca la «Prenda sin registrar»). No guardan
  líneas ni unidades en el encabezado: se cuentan desde los ítems. Cuatro disparadores, creados con `create or replace
  trigger`: uno por tabla impide editar o borrar (`fn_bajada_piso_es_inmutable`) y otro impide vaciarla con TRUNCATE
  (`fn_historial_sin_truncate`, el mismo de `movimientos`). RLS encendido sin políticas y `revoke` a todos: solo las
  leen las funciones. `movimientos` y `stock` no cambian.
- **Apartados** (2026-09-20, ADR-0141): `stock.cantidad_apartada` (segundo contador sobre la misma fila; `disponible = cantidad - cantidad_apartada`) y `apartados` (una fila por reserva: clienta, contacto, fecha límite, quién y qué movimientos la abrieron y cerraron). Sin policy de escritura: solo las RPC.
- **Separaciones** (2026-09-23, ADR-0166; **sin pegar en producción**): `separaciones` (el documento: clienta, total, adelanto, vence_el, cómo devolver, estado `abierta → entregada | liberada → devuelta`), `separacion_items` (precio congelado; cada fila apunta a su `apartado`), `separacion_pagos` (cómo dejó el adelanto; el efectivo lleva su ingreso en `caja_movimientos`) y `separacion_correlativos` (SEP-TRU-0001…). Columnas nuevas: `apartados.separacion_id`, `caja_movimientos.separacion_id`, `comprobantes.separacion_id`/`es_anticipo`/`anticipo_deducido`/`anticipo_comprobante_id`; `venta_pagos.metodo` acepta `anticipo`. Sin policy de escritura: solo las RPC.
- **Sedes/personas**: `sedes`, `personas` (`auth_user_id` único).
- **Terminales** (2026-09-22, ADR-0162; **migración `20260923010000`, sin pegar en producción**): `terminales` — un
  aparato compartido por fila, con cuenta de Auth propia y **sin persona** (`ubicacion_id` solo tiendas, `nombre`,
  `tipo` `ventas` | `administrativa`, `auth_user_id` único, `activo`, `creada_*`, `desactivada_*`). Nunca se borra: se
  desactiva. RLS: el líder lee todas, una terminal solo la suya; sin política de escritura (solo RPC y el script con la
  llave de servicio). Es propia de retail, **separada** de `public.terminales` de Dynamic (asistencia).
  **`terminal_id`** (admite vacío, referencia `terminales`) en 10 tablas: `ventas`, `movimientos`, `caja_movimientos`,
  `cajas`, `cambios`, `devoluciones`, `comprobantes`, `conteos`, `transferencias`, `transferencia_recepciones`. Lo sella
  el disparador `trg_sellar_terminal` (`fn_sellar_terminal`) al insertar, así ninguna función de escritura cambió para
  llenarlo. En lo que se abre y se cierra después (cajas, conteos, traslados) queda el aparato que lo ABRIÓ; quién lo
  cerró sigue en su columna `*_por`. Con terminales, `usuario_id` = el **responsable** (persona real) y `terminal_id` =
  el aparato: por eso no existe una columna `responsable_id`.
- **Ventas**: `cajas` (una sola caja abierta por sede — índice único
  parcial), `ventas` (1 fila por checkout; `usuario_id` = la sesión que cobró, `asesora_id` = quién atendió, ADR-0153/0161).
- **Clientas** (2026-09-22, ADR-0154, D-76/D-77; **migración `20260922140000`, sin
  pegar en producción**): `clientas` (DNI opcional en un solo campo, único cuando no
  es nulo; `whatsapp_consentimiento_en` — NULL = sin permiso, aparte del teléfono,
  Ley 29733; `cumple_dia`/`cumple_mes`; `tallas` jsonb libre). Sustituye a la tabla
  vieja `retail.clientes` (retirada en la misma migración — ver ADR-0154 «El
  hallazgo»). `ventas.cliente_id` (ya existía) ahora referencia `clientas` vía
  `ventas_clienta_fk`. RLS: cualquier colaborador con sesión, sin noción de «mi
  clienta»; sin política de DELETE.
  **Paso 2 del acta (2026-09-27, ADR-0249, migraciones `20260928140000` a `180000`,
  sin pegar):** `version` (candado optimista, reusa `fn_subir_version()` de
  ADR-0193 — no un `updated_at` nuevo), `archivada_en`/`archivada_por`/
  `motivo_archivo`/`anonimizada`/`fusionada_en_id` (archivar/anonimizar/fusionar,
  nunca `delete`), tabla nueva `clientas_fusiones` (append-only, snapshot completo
  de la ficha perdedora antes de anonimizarla). FK real
  `pedidos_no_atendidos.clienta_id → clientas.id` (la migración `20260922190000`
  ya había dejado el SQL exacto escrito, `not valid` + `validate`).
- **Compras**: `proveedores`, `ordenes_compra` / `ordenes_compra_items`.
- **Producción** (V2 desde 2026-09-15, ADR-0052): `producciones` (por
  `ubicacion_id` del Taller —`ubicaciones.tipo = 'taller'`—; `cantidad_plan` vs
  `cantidad_buenas`; `costo_unitario` es **columna generada** sobre las buenas,
  no se puede desincronizar; `etapas` jsonb: patronaje → muestra → escalado
  (muestra) · corte → confección → acabado (producción); `inventariado_at`
  evita doble conteo; `token_cliente` unique = idempotencia), `produccion_lineas`
  (plan y buenas por variante), `movimientos.produccion_id`. Sin policy de
  escritura: solo RPC.
- **Finanzas**: `gastos`, `depositos_bancarios`, `ajustes_efectivo`,
  `patrimonio_items`, `activos_fijos`, `ventas_historicas_mensuales`,
  `comprobantes` / `series_comprobantes` (facturación electrónica, parte 1 —
  ver ADR-0005; `estado` nace en `pendiente`, el envío a SUNAT es aparte). Desde ADR-0164 hay
  `tipo = nota_venta` (serie NV01/NV02/NV03 por tienda, IGV 0): nace `interna` y el candado
  `comprobantes_nota_venta_es_interna` impide que llegue a `pendiente` — nunca se transmite;
  Facturación no la lista, Vender/Historial/Cambios/Devoluciones sí.
- **Contabilidad**: `cuentas_contables` (35 cuentas semilla, PCGE/NIIF),
  `asientos` / `asiento_lineas` (libro diario, **inmutable para clientes**:
  sin política INSERT/UPDATE/DELETE, solo entra vía RPC).

### 4.2 Funciones RPC (`security definer`)

| Función | Qué resuelve |
|---|---|
| `fn_observatorio` / `fn_observatorio_tienda` / `fn_observatorio_turno` (2026-10-03, ADR-0322, `20261004020000`; **en producción** desde el 2026-10-03, versión registrada `20261003220357`) | Las lecturas del Observatorio, solo para el Admin (42501): ventas por tienda y día con su meta, las de hoy con su minuto y las del mismo día de la semana pasada, caja abierta y turno; el panel de una tienda (categorías, prendas y equipo en hoy/7/30 días, horas pico de 4 semanas, prendas quietas; una prenda sin registrar cuenta en la categoría que se declaró en caja, `20261022201000`, ya en producción). Sin ventas de prueba ni no completadas. `fn_observatorio_turno` devuelve `null` si Dynamic no responde |
| `registrar_movimiento` → `fn_aplicar_movimiento` | Motor de stock: entrada/salida/ajuste/traslado (y, desde 2026-09-20, `apartado`/`liberacion_apartado`, que solo entran por las RPC de apartar — ADR-0141), con `for update` (lock de fila) contra condición de carrera; valida sede. `salida`/`traslado`/`ajuste` validan contra lo **disponible** (`cantidad - cantidad_apartada`). Desde `20260926000400` (ADR-0208, **pegada en producción** según Felipe, 2026-09-25) un `ajuste` con motivo «reposicion» sobre una sububicación `piso_venta` se rechaza, suba o baje (P0001, hint `reposicion_piso_cerrada`), después de los candados de permiso y de ubicación; el bloque se inserta en la definición viva, así que volver a pegar `20260921120000` lo borraría. En el almacén sigue permitido |
| `mover_entre_piso_y_almacen` / `apartar_prenda` / `ajustar_inventario` (2026-09-26, ADR-0240; **sin pegar en producción**) | Las puertas de Existencias con el candado de su módulo («Bajada al piso», «Apartados») sobre `mover_interno` y `apartar_stock`, que desde la parte 2 (`20260927180200`) ya no se llaman desde el navegador; y «Ajustar inventario» de una vez, todo o nada, con marca (`ajustes_inventario_intentos`). |
| `fn_faltantes_de_conteo` / `registrar_hallazgo_de_conteo` / `ajustar_inventario` con `conteo_item_id` (2026-10-01, ADR-0291; **sin pegar en producción**) | La prenda que faltó en un conteo cerrado y apareció: «Ajustar inventario» pregunta «¿es la que faltó en el Conteo N?» y, con «sí», el ajuste queda enlazado a esa línea (motivo `hallazgo_conteo`); el resultado del conteo lo muestra leyendo el libro. Solo `fn_faltantes_de_conteo` la llama la web; `registrar_hallazgo_de_conteo` solo la llama `ajustar_inventario`. |
| `apartar_stock` / `liberar_apartado` / `listar_apartados` / `fn_verificar_apartados` (2026-09-20, ADR-0141; **sin pegar en producción**) | Apartar una prenda para una clienta sin restarla del conteo físico: `apartar_stock` crea la reserva (clienta, contacto, fecha límite) y sube `stock.cantidad_apartada` en una transacción; `liberar_apartado` la cierra (solo quien apartó o una líder); `listar_apartados` es la lectura de la pantalla, con `puede_liberar` ya calculado; `fn_verificar_apartados` (solo SQL Editor) devuelve las filas donde el contador no cuadra con la suma de sus apartados abiertos — debe dar 0 filas |
| `separar_prendas` / `entregar_separacion` / `extender_separacion` / `liberar_separacion` / `registrar_devolucion_separacion` / `fn_vencer_separaciones` / `buscar_separaciones` / `resumen_separaciones` / `fn_verificar_separaciones` (2026-09-23, ADR-0166; **sin pegar en producción**) | Separar con adelanto: `separar_prendas` aparta cada prenda (reusa `apartar_stock`) y registra el adelanto (efectivo → ingreso de caja); **desde ADR-0399 (2026-10-14, sin pegar en producción) no emite comprobante: la clienta se lleva una constancia (el código APT-…)** — antes emitía la boleta/factura de ANTICIPO; `entregar_separacion` cierra los apartados, crea la venta por el total con el precio congelado (pago `anticipo` + saldo) y emite **una sola boleta o factura por el total, sin nombrar el adelanto** (un apartado viejo con su anticipo conserva el camino de antes: la boleta por el saldo que lo DEDUCE), todo en una transacción; `extender_separacion` (+7, una vez; desde ADR-0414 es «aplazar 7 días» y se puede 2 veces) y `liberar_separacion` solo líder/terminal de ventas; `fn_vencer_separaciones` libera sola lo vencido hace más de 2 días (se llama al abrir la pantalla, sin pg_cron); `registrar_devolucion_separacion` cierra devolviendo el 100% (efectivo → egreso) e intenta la nota de crédito; `fn_verificar_separaciones` (solo SQL Editor) debe dar 0 filas |
| `registrar_aviso_separacion` / `fn_avisos_separaciones` (2026-09-26, ADR-0227; migración `20260926233000`) | Recordar en lote: `registrar_aviso_separacion` anota que se le escribió a la clienta por WhatsApp (tabla append-only `separacion_avisos`, firma el responsable, exige el módulo Apartados); `fn_avisos_separaciones` da por apartado abierto cuántos avisos, el último y quién. La lee `lib/separaciones.ts`; la escribe `RecordarModal` (`components/apartados/ModalesApartado.tsx`) desde «Todos» |
| `abonar_separacion` / `editar_separacion` / `guardar_opciones_apartados` / `fn_opciones_apartados` (2026-09-26, ADR-0236; migraciones `20260927100000`–`130000`) | Abonos (pago más del apartado; desde ADR-0399 sin comprobante propio — antes cada abono emitía su anticipo y `comprobante_anticipos` listaba lo que descontaba la boleta final), editar prendas (todo o nada; lo quitado va a `separacion_items_retirados`), opciones de pantalla por tienda (solo el líder). `buscar_separaciones` suma `estante` y el id de cada prenda. Desde `20261010180000` (2026-10-10) recibe `p_desde`/`p_hasta` opcionales: acotan solo lo cerrado por el día en que se hizo; lo abierto o por devolver sale siempre (Historial: `lib/historial-apartados-reglas.ts`). Actividad: disparadores sobre `separaciones`, `separacion_abonos`, `separacion_avisos` y `separacion_ediciones`. Web: `AbonarModal`, `EditarApartadoModal`, `OpcionesApartadosModal` (`components/apartados/ModalesApartado.tsx`) |
| `aplazar_separacion` / `fn_detalle_separacion` (2026-10-15, ADR-0414; migración `20261015151000`, en producción desde el 2026-10-15) | El detalle de un apartado: tocar una fila del Historial abre `DetalleApartadoModal` (`components/apartados/DetalleApartado.tsx`), una hoja con tres modos (ver, registrar abono con `AbonarFormulario`, aplazar). `fn_detalle_separacion` (lectura) trae cada pago con su hora y quién lo cobró, los aplazamientos (`separacion_aplazamientos`), los avisos, la entrega, liberación y devolución; si no responde, el historial se arma con `buscar_separaciones` sin nombres (`lib/apartado-detalle-reglas.ts`). `aplazar_separacion(id, fecha)`: +3, +7 u otra fecha, hasta 2 veces y nunca más de 30 días desde que se apartó; la misma fecha dos veces no cuenta dos. Solo líder/terminal de ventas |
| `pedir_prenda_para_apartar` / `enviar_pedido_para_apartar` / `cancelar_pedido_para_apartar` / `separar_pedido_para_apartar` / ~~`fn_pedidos_para_apartar`~~ (2026-09-26, ADR-0233; migración `20260927140000`; la lectura vieja se retira en `20261005170000`: la reemplazó `fn_pedidos_con_cliente`) | Apartar de otra sede: la tienda de la clienta pide, la otra envía con `iniciar_traslado`, el disparador `pedidos_para_apartar_al_llegar` (sobre `transferencias`, al cerrar) la guarda con `apartar_stock`, y con el adelanto se suelta, pasa al piso (`mover_interno`) y se aparta con `separar_prendas`, todo junto. Desde ADR-0328 act. 17 (anclas en `20261005130100`): pedir lo acepta también Vender y APARTA la prenda en la sede que la tiene (`fn_reservar_pedido_en_origen`), enviar suelta esa reserva (la vuelve a apartar si la liberaron a mano, y se niega si está colgada), cancelar también (y exige Traslados, Apartados o Vender), y `anular_traslado` la vuelve a apartar; la reserva se cierra con su propia nota (`fn_cerrar_reserva_de_pedido`). Apartados lee `fn_pedidos_con_cliente` (con `reserva_en`). Web: `PedirYApartarModal` (Vender ▸ «Dónde más hay» y Apartados), `EnviarPedidoModal`, `CancelarPedidoModal`; «Pedidos entre tiendas» en Todos |
| `subir_pedido_al_almacen` / `marcar_pedido_avisado` / `confirmar_pedido_sigue_en_pie` / `fn_pedidos_por_atender` / `fn_pedidos_con_cliente` (2026-10-05, ADR-0328 act. 17; migración `20261005130100`) | El primer paso para enviar un pedido colgado (suelta la reserva del piso, sube y la vuelve a apartar en el almacén, todo o nada; Traslados, Apartados o Existencias); la constancia de que se le avisó al cliente; el «Sí, sigue en pie» de la tienda que pidió (a los 7 días: la reserva allá no vence sola, `sigue_en_pie_en`); lo que espera respuesta entre sedes (el número de Traslados en el menú y el aviso de 48 h: en el Inicio de los líderes de las DOS sedes del pedido, cada uno en el de su sede de partida —`leAvisaSinRespuesta`, `PersonaActualV2.sedePropiaId`—, y en el Observatorio del Admin); y los pedidos para un cliente (sin nombre ni celular para la sede que envía) con dónde está apartada la prenda, de qué lado se cerró sin ella (`cancelado_desde`, que anotan `cancelar_pedido_para_apartar` con `fn_lado_del_pedido` y el disparador de llegada) y si se avisó (Traslados, la franja de Vender `PedidosParaClientes.tsx` —llegó / no llegó— y el aviso «Pedidos para clientes» del Inicio, `leerPedidosConCliente` + `resumenParaElInicio`) |
| `subir_para_enviar` / `cancelar_para_enviar` / `fn_para_enviar` + disparador `para_enviar_al_salir` (2026-10-05, ADR-0328 act. 17; migración `20261005130200`) | La lista «Para enviar»: subir del piso al almacén PARA mandarlo a otra sede (`retirar_del_piso` + la fila, todo o nada, con marca); sale de la lista cuando sale un traslado a ese destino (las salidas de un traslado anulado dejan de contar solas); «Ya no la envío» con motivo; la lectura por sede con lo libre hoy en el almacén. Eliminar un producto la conoce (`fn_producto_historia`, renglón 21) |
| `recibir_lote` | Recepción de mercadería: crea lote + producto/variante si faltan + N movimientos. Ver §6, es la función con historial de drift. Desde ADR-0298 pide confirmar un costo atípico (`"confirma_costo": true` en la línea; solo un líder) |
| `crear_proforma` | Proforma con prendas (ADR-0167): valida cada línea (prenda activa, cantidad entera, precio de catálogo, descuento ≤ 20 % con motivo), copia descripción y código, calcula subtotal/IGV/total. **Una sola firma** (la vieja con subtotal/igv/total se borró) |
| `marcar_proforma_cobrada` | Enlaza la proforma a la venta con que se cobró (`estado = convertida`, `venta_id`); idempotente; exige vigente, venta completada y misma tienda. La llama `PuntoDeVenta` después de `registrar_venta` |
| `registrar_venta` | Venta + N movimientos de salida; guarda `venta_pagos.recibido` (efectivo entregado) desde 2026-09-19 (ADR-0137); desde 2026-09-22 recibe `p_asesora_id` y 4 más (16 parámetros, **una sola firma**, ADR-0153) y guarda `ventas.asesora_id` sin validarla contra la sede (la llena la fila «Atendió», ADR-0163) |
| `fn_asesoras_de_turno` (2026-09-22, ADR-0153) | Quién está de turno hoy en una ubicación según la asistencia de Dynamic (`marcajes`/`jornadas`): `presente`, `en_pausa`, `salio` o `programada`, sin exponer el tipo de pausa. Vacío, nunca error, si la sede no está enlazada o Dynamic no responde. La lee la fila «Atendió» del Punto de venta (ADR-0163) |
| `reasignar_reparto_compra` / `cerrar_linea_compra` (con `p_ubicacion_id`) (2026-09-19, ADR-0139; **en producción desde el 2026-09-20**) | Reparto de un comprobante entre tiendas: solo un líder mueve, de una tienda a otra, lo que ésta aún no recibió ni cerró (con motivo y rastro en `compra_reasignaciones`); el faltante de una línea repartida se cierra en una tienda concreta. Ambas con `for update` sobre la línea, el mismo orden de candados que `recibir_compras` |
| `abrir_caja` / `cerrar_caja` | Apertura comparada con el fondo del último cierre (motivo si no coincide) / cierre con un traslado opcional a `caja_traslados` y `cajas.monto_fondo` (ADR-0186) |
| `fn_esperado_caja` / `revisar_apertura_caja` | Esperado del cuadre, mismo cálculo que `cerrar_caja` (`fn_calcular_esperado_caja`) / el líder da por revisada una apertura con diferencia (ADR-0186) |
| `fn_cobros_de_caja` / `anotar_cuadre_pos` + `caja_cuadres_pos` (2026-12-12, ADR-0740; en producción desde el 2026-12-12, `20261212163000`) | Los cobros de una caja por medio y máquina (ventas, adelantos de apartados y diferencias de cambios), para ponerlos al lado del papel del POS: `components/caja/DetalleDeCobros.tsx` (Cerrar caja, Caja ▸ «Comparar con el POS» y el detalle de un cierre) y su ticket `TicketCobros.tsx` / el total del papel, opcional, anotado después de `cerrar_caja`. Reglas: `lib/cobros-caja-reglas.ts` |
| `fn_resumen_caja` / `fn_sello_caja` | Tablero de Caja en una fila (montos de `fn_calcular_esperado_caja` + reparto por método y serie por hora de Lima; esperado solo con `fn_puede_gestionar_caja`) / sello «ventas:anuladas:movimientos:devoluciones:cambios» que sondea la Caja en vivo (ADR-0191) |
| `gastos_fijos_ficha` + `gastos_fijos_ficha_cambios` / `guardar_gasto_fijo(…, p_ficha jsonb)` / `fn_gasto_fijo_ficha` / `fn_gastos_fijos_fichas` / `fn_gasto_fijo_ficha_cambios` (2026-10-18, ADR-0452; **sin pegar en producción**, `20261018003000`) | Configuración ▸ Gastos fijos y la hoja de Registrar gasto de un fijo. Una ficha 1:1 por fijo, todo opcional: a quién y cómo se paga, código del recibo, contrato, notas; banco/cuenta/CCI/Yape/titular solo para `fn_es_lider()`; cada cambio de a quién y cómo se paga queda en el historial (disparador). `p_ficha` manda solo las llaves que cambiaron. `20261018004000` siembra 9 proveedores de servicios con rubro «Gastos» |
| `gastos_fijos.dias_antes` / `guardar_gasto_fijo(…, p_dias_antes)` / `fn_gastos_fijos_mes` (+ `dias_antes`, `fecha_pago`, `toca_pagar`) / Flujo en la fecha de pago (2026-10-23, ADR-0487; en producción desde el 2026-10-23, `20261023173000`) | Configuración ▸ Gastos fijos y Finanzas ▸ Gastos ▸ Fijos del mes. La fecha del fijo se lee como su **vencimiento** (`momento` + `dia_del_mes`, ADR-0440) y `dias_antes` (0 a 30) dice cuántos días antes se paga: `fecha_pago = fecha_esperada - dias_antes`. `toca_pagar` = sin registrar, sin vencer y ya llegó su fecha de pago (una pista aparte: el `estado` no cambia). `fn_flujo_caja_proyeccion` proyecta la salida en `fecha_pago` (reemplazo anclado) y pide también el mes siguiente si su fecha de pago cae en el horizonte. Con 0 todo igual que antes |
| `registrar_activo` / `anular_activo` / `dar_de_baja_activo` / `fn_activos_lista` / `fn_depreciacion_mes` / `fn_tipos_activo` / `guardar_gasto_fijo` / `archivar_gasto_fijo` / `fn_gastos_fijos_mes` / `fn_gastos_fijos_sugeridos` (2026-09-24, ADR-0195 F2b; **sin pegar en producción**) | Finanzas ▸ Gastos, pestañas Activos fijos y Fijos del mes. `activos_fijos` (costo sin IGV, línea recta desde el mes siguiente, baja o anulación; con comprobante, `compras.naturaleza = 'activo'`) y `gastos_fijos` (día y monto de siempre; `gastos.gasto_fijo_id`, uno por mes). Gasto y activo pagan por `fn_comprobante_y_pago`; un egreso de caja respalda una sola cosa (`fn_egreso_ya_usado`). `registrar_gasto` gana `p_gasto_fijo_id` |
| `cargar_activo_inicial` + `fn_activos_carga_inicial_validar` (disparador) + `fn_activos_lista` con la columna `carga_inicial` (2026-10-04, ADR-0335; **en producción**) | Finanzas ▸ Gastos ▸ Activos fijos: lo que CAYLA ya tenía antes del sistema (marca «Ya lo teníamos»). Solo del líder; sin comprobante, medio de pago, egreso ni cuenta, así que no mueve plata (0 líneas en `fn_dinero_libro`); costo histórico y fecha real, se deprecia con `fn_meses_depreciados` y la propuesta de saldos de arranque lo toma (333 y 391). La fecha tiene que ser anterior al arranque del Balance. Corregir = `anular_activo` y volver a cargar con otro token. Con «Todas las tiendas», la pestaña muestra una tarjeta por sede y el total (`ResumenActivosPorSede` ← `resumenActivosPorSede`, en `lib/gastos-reglas.ts`). Prueba: `pnpm pruebas:activos-carga-inicial`. |
| `registrar_gasto` / `anular_gasto` / `marcar_egreso_no_gasto` / `revertir_egreso_no_gasto` / `registrar_proveedor_de_gasto` + lecturas `fn_gastos_panel` / `fn_gastos_lista` / `fn_egresos_sin_clasificar` / `fn_egresos_no_gasto_lista` / `fn_categorias_gasto` / `fn_gastos_ubicaciones` (2026-09-24, ADR-0195 F2a; **sin pegar en producción**) | Finanzas ▸ Gastos (`/finanzas/gastos`). `gastos` es la única fuente de los gastos: sin comprobante dice cómo se pagó (efectivo ⇔ su egreso de caja); con comprobante cuelga de `compras` (`naturaleza = 'gasto'`, misma cabecera que la mercadería: un solo IGV, un solo candado contra la factura doble, y la deuda en Por pagar). `egresos_no_gasto` marca depósitos, retiros y ajustes. Líder: todas y «la empresa»; con el módulo `gastos`: su tienda. `compra_parte_por_tienda` trata la factura de un gasto como entera de su tienda; `listar_compras(p_naturaleza)` separa la lista de mercadería de Por pagar |
| `corregir_gasto` + `fn_correcciones_de_gasto` · `agregar_comprobante_a_gasto` · `marcar_gasto_no_emite` + `fn_gastos_no_emiten` (2026-10-31, ADR-0588; en producción desde ese día) | Finanzas ▸ Gastos, en la hoja de un gasto (`HojaCorregirGasto`, `HojaComprobanteDeGasto`, `HojaNoEmiteGasto`; el QR en `LeerQrComprobante`, también en «Registrar gasto»; la foto en `FotoDelComprobante`, sobre `compra_adjuntos`). Corregir cambia solo la categoría y el «qué fue» (rastro en `gasto_correcciones`); el comprobante que llega crea su `compras` y le pasa el pago que el gasto ya tenía (misma fecha, cuenta y egreso del cajón: no mueve plata); `gastos_no_emiten` saca lo marcado de `pideComprobante`. `getGastos` lee `fn_gastos_no_emiten` en la misma vuelta que la lista |
| `fn_parametros_caja(sede, fecha)` / `fn_meta_mes(sede, mes)` / `fn_configuracion_tiendas()` / `guardar_metas_tienda` / `guardar_efecto_campana` (2026-09-24, ADR-0195 F1; **sin pegar en producción**) | La meta del día (con IGV) y el fondo de caja que rigen: meta del día de la semana (`ubicacion_metas_dia`, respaldo `ubicaciones.meta_venta_diaria`) y `ubicaciones.fondo_caja`, más las campañas (`campana_efecto_caja`); si dos campañas rigen el mismo día gana la mayor. La meta del mes es la suma de las del día. Las dos de guardar son solo del líder, firman con el responsable y dejan el antes/después en `configuracion_historial`. Un disparador en `cajas` anota `fondo_requerido` al cerrar |
| `fn_actividad` / `fn_actividad_personas` (2026-09-25, ADR-0207; **en producción desde el 2026-09-25**) | El historial de cada módulo: lee `retail.actividad` (solo agregar, la llenan disparadores en `ventas`, `cajas`, `caja_movimientos`, `caja_traslados` y `cambios`; cada evento lo arma una `fn_actividad_<evento>`). Líder: todas las sedes o la pedida; con el módulo `actividad`: solo su sede (también un traslado que llega a ella); terminal: nunca. Cursor por (`ocurrio_at`, `id`). La leen el botón «Actividad» de la cabecera y `/actividad` |
| `fn_totales_historial_ventas` | Totales del Historial de ventas con los filtros de la pantalla, sin tope de 1.000 filas (ADR-0191) |
| `fn_dueno_de_la_linea` / `fn_stock_por_dueno` / disparador `trg_movimientos_libro_por_dueno` | De quién son las unidades en una sede con dos empresas (ADR-0542, reemplaza la regla por marca de ADR-0532): lo marca la persona que opera (encabezado `x-dueno` / `x-dueno-lineas`, `lib/dueno-reglas.ts`), se guarda en `movimientos.empresa_id` y `stock_dueno` (solo lo de CLAURE; CAYLA es el resto). Caja, Historial y Movimientos leen el dueño de cada línea vendida con `fn_dueno_de_la_linea`. |
| `fn_vendido_por_empresa` / `fn_vendido_por_empresa_de_cajas` / `fn_empresa_de_ventas` | Lo vendido de CAYLA y de CLAURE, prenda por prenda (ADR-0532): la primera con los filtros de `fn_totales_historial_ventas` (Historial), la segunda por turno de caja (Caja y el detalle de un cierre), la tercera por venta (la marca «CLAURE» de la lista). `lib/vendido-por-empresa.ts`; se dibuja con `<RepartoEmpresas>` solo donde conviven dos empresas. `fn_movimientos` y su resumen filtran por empresa con `p_empresa_id` (`?emp=` en Movimientos) |
| `registrar_gasto`, `registrar_deposito`, `fijar_stock_minimo`, `recalcular_stock` | Operación de caja y stock; `recalcular_stock` reconstruye `stock` completo desde `movimientos` como red de seguridad |
| `registrar_asiento` | Único camino de escritura al libro diario; valida cuadre antes de insertar |
| `emitir_comprobante` / `emitir_nota` / `registrar_serie_comprobante` | Reserva boleta/factura/nota con su correlativo oficial (`for update` por serie); factura sin RUC es imposible por constraint. Documento: DNI, RUC, carné de extranjería o pasaporte (estos dos, limpios y con su formato vía `fn_documento_clienta`, ADR-0288 D-3). No transmite a SUNAT: eso es `/api/lucode/emitir` — ADR-0005, ADR-0009 |
| `actualizar_transmision_comprobante` | Único camino para escribir el resultado real de SUNAT (`enviado`/`aceptado`/`rechazado` + respuesta cruda); nunca se edita `estado` a mano. Solo `service_role` (ADR-0675): la web la llama con `crearClienteAdmin()` después de la respuesta de Lucode |
| `abrir_produccion_con_modelo_nuevo` | (ADR-0361, 2026-10-09; migración `20261010210000`, aditiva) Crea un modelo —producto + variantes con código y precio, costo 0— y abre su orden llamando a `abrir_produccion`, **en una transacción y con un token** (el mismo `p_token` va a `productos.token_cliente` y a `producciones.token_cliente`). Sin el candado del líder: lo puede llamar quien opera el Taller (`fn_puede_operar_ubicacion` + `tipo='taller'`); el producto nace `pendiente` o `aprobado` según `productos_estado_alta_biut`. Tallas habilitadas para la categoría y colores activos, validados por conjuntos (y una línea sin talla se rechaza en una categoría con tallas, `talla_obligatoria`); precio obligatorio en una producción, **redondeado a céntimos y desde S/ 0.01, hasta S/ 99,999.99, sin `NaN`**; costos de tela, avíos y maquila sin `NaN` ni negativos y hasta S/ 999,999.99 (`costo_invalido`); nombre ≤ 80 y nota ≤ 200 (`nombre_largo`, `nota_larga`); nombre idéntico → `nombre_duplicado` (con el id del existente), casi igual → `nombre_casi_igual` salvo `p_confirmo_distinto`. No toca ninguna función existente ni los CHECK de las tablas (admiten `NaN`: del núcleo) |
| `abrir_produccion`, `set_etapa_produccion`, `cerrar_produccion`, `anular_produccion`, `revertir_produccion` | Ciclo de una corrida del Taller (ADR-0052): abrir solo en `tipo='taller'`; cerrar mete la entrada (`motivo='produccion'`) y pega el costo real a `variantes.costo`; revertir registra la salida (`reversion_produccion`) — nunca se borra un hecho que ya movió stock (y **no** deshace el costo de la prenda). Desde ADR-0298 `cerrar_produccion` pide confirmar un costo atípico (`p_confirma_costo_atipico`; solo un líder) |
| `mover_interno(p_ubicacion_id, p_variante_id, p_cantidad, p_sububicacion_origen_id, p_sububicacion_destino_id, p_nota, p_token)` (`p_token` desde 2026-09-26, en producción; V1: `bajar_a_piso` / `devolver_a_almacen`, que ya no existen) | Mueve UNA prenda entre dos sububicaciones de la misma ubicación, en los dos sentidos (bajar = almacén → piso; retirar = al revés). Escribe una fila `traslado` con motivo `movimiento_interno` y `fn_aplicar_movimiento` mueve el saldo. Movimientos la nombra por el par de sububicaciones: «Bajada al piso» (almacén → piso) o «Retiro del piso» (piso → almacén); otro par, «Movimiento interno», que es también el nombre del filtro (`etiquetaMovimiento`, decidido por la categoría `interno`, no por el motivo; ADR-0208). Firma con `fn_actor_persona_id(true)`; solo pregunta `fn_puede_operar_ubicacion`, sin módulo. `p_token` opcional (ADR-0208, «la marca de `mover_interno`»): la misma marca con los mismos datos devuelve el mismo movimiento sin mover; con otros datos, `hint` `mover_interno_token_reusado`; se mira antes del responsable y se anota en `movimientos_internos_intentos`. La usan «Reponer» y «Retirar del piso» (`ReponerPisoModal.tsx`, con `sentido` y una marca por modal) y `bajar_al_piso` (sin marca: tiene la suya por bajada) |
| `bajar_al_piso(p_ubicacion_id, p_items jsonb, p_token uuid) → jsonb` (2026-09-25, ADR-0208 bloque 1; **`0200` pegada en producción** según Felipe, 2026-09-25) | La pantalla `/inventario/bajar`: baja del almacén al piso de ESA tienda una lista de 1 a 300 prendas, todo o nada. Token obligatorio + huella md5 de la lista (mismo token y misma lista = `ya_registrada`, sin mover; otra lista = error `bajada_token_reusado`, «Esa bajada ya se guardó a las HH:MM con N prendas…», con `detail` = arreglo JSON `[{cantidad, variante_id}]` de lo ya guardado, que la pantalla resta). Candado de módulo dentro (`fn_ve_modulo('bajada_piso')`, sin que Existencias lo implique), `fn_bloquear_en_orden`, valida todo con las prendas bloqueadas y llama a `mover_interno` por prenda (la misma fila que «Reponer»). Si una prenda no alcanza, no baja ninguna y las nombra todas (`hint` `bajada_sin_alcance`, `detail` JSON). Errores P0001 con `hint` estable. Escribe `bajadas_piso` y `bajada_piso_items` |
| `fn_variantes_con_historia(p_ids uuid[]) → uuid[]` y el disparador `variantes_identidad_sin_historia` (2026-09-28, ADR-0258, `20260928235500`; **pegada en producción**; **la supera ADR-0263**) | Historia: la ficha del 0258 preguntaba qué variantes tenían historia y solo a esas les negaba corregir color y talla (renombrando su código de barras). `20260929045000` (fila siguiente de `fn_corregir_identidad_variante`) borra `fn_variantes_con_historia` y `fn_identidad_variante_sin_historia`, renombra el disparador a `variantes_identidad_solo_por_funcion` con la regla nueva y reescribe `fn_corregir_identidad_variante` con la misma firma. La ficha ya no tiene combos de color y talla por fila ni `conHistoria`: corrige desde `components/ficha-producto/CorregirVarianteModal.tsx` |
| `fn_temporadas()`, `fn_calendario_estaciones()`, `fn_temporada_efectiva(p_producto_id?)`, `fn_ocurrencia_temporada(p_temporada, p_fecha)` (2026-09-26, ADR-0246; **por pegar**) | Lecturas `security definer` de las temporadas: la lista cerrada de 9, el calendario de SENAMHI (con el fin de cada estación y si el líder puede correrla), la temporada de cada modelo+color con su origen (color → producto → categoría; la única definición de la regla) y a qué aparición pertenece una prenda por su fecha de llegada (la más cercana). Las tablas (`temporadas`, `temporada_fechas`, `producto_color_temporadas`) no se leen directo. Las usan `app/(app)/productos/atributos` (pestaña «Temporadas», `components/TemporadasLista.tsx`, en cuatro vistas por `?vista=completar|categorias|calendario|lista` desde el 2026-09-28; abre en `lista`, la grilla, por ADR-0261), la ficha y el alta (`lib/catalogo-v2.ts` → `getTemporadasCatalogo`, `getProducto`) y el aviso de `/productos` |
| `fijar_fechas_temporada(p_fechas jsonb) → integer`, `asignar_temporadas(p_items jsonb, p_solo_sin_temporada?) → integer`, `asignar_temporada_categoria(p_categoria_id, p_temporada)` (2026-09-26, ADR-0246; **por pegar**) | Escrituras de temporadas, firmadas con el responsable. `fijar_fechas_temporada`: todo o nada, solo líder, solo este año o el siguiente, el orden se revisa con todas las fechas escritas. `asignar_temporadas`: todo o nada, permiso de catálogo; con `p_solo_sin_temporada` salta lo que ya tiene temporada. Las llama `PATCH /api/productos/temporadas` (acciones `fecha`, `categoria`, `asignar`); la ficha llama `asignar_temporadas` directo para la temporada por color. El alta manda `p_temporada` a `crear_producto_con_stock_inicial` y la ficha a `catalogo_actualizar_producto` |
| `fn_precio_contexto(p_categoria_id, p_tejido_id?, p_producto_id?)`, `registrar_precio_propuesta(…)`, `fn_precio_gasto_del_mes()`, `fn_precios_a_revisar(p_motivo?, p_limite = 25, p_desde = 0)` y `aplicar_precio_propuesto(p_propuesta_id)` (2026-11-10, ADR-0641, `20261110203000`; **en producción desde el 2026-11-10**) | Precio propuesto con IA. **Act. 2026-11-11 (`20261111151000`, en producción desde el 2026-11-11):** contexto, anotar y gasto del mes piden ver Recibir o Productos (terminales incluidas, sin el dinero de Compras) y `precio_propuestas` suma el origen `recepcion`; la ruta `POST /api/precio/proponer` lo usa desde la hoja de la prenda nueva de Recibir (`HojaPrenda`) y desde «Cambiar por talla» del cierre (`PrendaConCombinaciones`). Antes: todas pedían ver Productos y el dinero de Compras (42501 si no); `fn_precios_a_revisar` y aplicar lo siguen pidiendo; `aplicar_precio_propuesto` además editar el catálogo y firma con el responsable. `precio_propuestas` guarda cada intento (sin DELETE) y exige el piso `precio × 0,70 ≥ costo`. `fn_precios_a_revisar` marca pierde dinero / margen bajo (solo con costo real), caro / barato (±35 % del medio de la categoría) y sin costo. Aplicar se niega con `ya_aplicada`, `propuesta_vieja`, `precio_cambio` y `bajo_el_piso`; cambia las tallas en el precio base y deja las de precio propio y los precios por sede |
| `fn_reglas_de_precio()`, `fn_listas_de_precio()`, `guardar_reglas_de_precio(p_margen_base, p_puntos)`, `marcar_tejido_que_se_nota(…)`, `marcar_marca_conocida(…)`, `fn_rasgos_de_linea(jsonb)`, `fn_precio_visto_de_linea(jsonb)`, `fn_rasgos_de_producto(uuid)`, `fn_rasgos_de_productos(uuid[])`, `fn_producto_rasgos(uuid)`, `guardar_rasgos_de_producto(uuid, text[], text[])` y `guardar_casilla_de_precio(…)` (2026-11-24, ADR-0700, `20261124170000` → `20261124190000` en producción desde el 2026-11-24; `20261124201000`, la lista de casillas, y `20261126211000`, en producción desde el 2026-11-26) | El margen objetivo de cada prenda: base del Admin (`reglas_de_precio`, filas que se agregan) más lo que suma cada casilla de la lista `rasgos_de_precio` (el Admin agrega, renombra o apaga; nunca se borra). Las casillas nacen en `orden_compra_items.rasgos` / `precio_visto_afuera` (parche anclado de `fn_registrar_compra_rapida_base`), pasan a `producto_rasgos` al recibir (parches anclados de `fn_envio_detalle` y `preparar_prenda_al_recibir`), sobreviven a «Editar orden» (parches de `fn_orden_compra_detalle` y `fn_orden_compra_escribir_lineas`) y se cambian en Catálogo (`guardar_rasgos_de_producto`, quien ve Productos, firma el responsable). En la prenda, `producto_rasgos.marcados`/`quitados`: la tela sigue a `tejidos.se_nota` salvo que esté en `quitados`; la marca sale siempre de `marcas.conocida`. Escribir las reglas y las listas: solo Admin (`fn_es_admin`) |
| `fn_productos_por_revisar(p_limite = 50, p_desde = 0)` y `revisar_producto_censo(p_producto_id, p_aprobar)` (la de 20260918020000, misma firma, endurecida) (2026-10-10, ADR-0371, `20261010170000`; **en producción**) | La cola «Por revisar» (`/productos/por-revisar`): la primera lee las prendas pendientes con quién/dónde/variantes/precio/stock/órdenes (solo quien edita el catálogo, 42501 si no; sin costos; `total` para paginar); la segunda aprueba o rechaza: idempotente, con `sin_permiso`/`ya_revisada`/`no_existe`/`datos_incompletos`, y **rechazar se niega con una orden `en_proceso` (`con_ordenes_abiertas`) o con stock (`con_stock`)**, bloqueando antes el producto y sus variantes. Nada se borra: rechazar es `estado = 'descontinuado'`, permanente |
| `fn_corregir_identidad_variante(p_variante_id, p_producto_id, p_categoria_id, p_variante jsonb)` (la del ADR-0258, misma firma, reescrita y ahora `security definer`) y `fn_variantes_estado(p_producto_id) → jsonb` (2026-09-28, ADR-0263, `20260929045000`; **sin pegar en producción**; reemplaza la regla de la fila del ADR-0258 y borra `fn_variantes_con_historia`) | Corregir el color y/o la talla de una variante que ya existe desde su ficha: la llama `catalogo_actualizar_producto` cuando una variante existente trae `color_codigo` o `talla_id` en `p_variantes` (la ficha los manda SOLO en las corregidas; "" = sin color / sin talla), todo o nada con el guardado. Conserva id, stock e historia; recalcula el código (-2, -3… si otra lo usa) y deja el viejo en `codigos_barras`; mueve fotos y temporada si el color viejo se queda sin variantes; sube la versión. Vendida, separada o entregada en un cambio: solo líder (`correccion_solo_lider`); choque con otra variante (activa o no): `variante_ya_existe`. `fn_variantes_estado`: por variante, stock total y por sede, apartado y si ya se vendió; la lee `/productos/[id]/editar` (servidor) para la ficha (`lib/variantes-ficha-reglas.ts`, `components/ficha-producto/`). El candado `variantes_identidad_solo_por_funcion` (el del 0258, renombrado) frena el update directo de color, talla, código o prenda por la API. Y el disparador de restricción `variantes_sin_mezcla_de_color` (`fn_variantes_sin_mezcla_de_color`, diferible, inmediato de entrada; `catalogo_actualizar_producto` lo difiere a su final con `set constraints`) rechaza con `mezcla_sin_color` la variante que una escritura crea, recolorea o activa si queda activa junto a otra «del otro lado» (con color / «Sin color») en CUALQUIER camino: la ficha, el censo del Conteo (`censo_crear_variante`; `ConteoPanel` lo dice con `mensajeMezclaEnCenso`), el alta, una corrección suelta. «No empeora»: una prenda que ya venía mezclada se sigue guardando |
| `fn_bajadas_del_piso(p_ubicacion_id, p_desde, p_hasta, p_minutos = 10)` (2026-09-25, ADR-0208; `0300` en producción desde el 2026-09-26; **desde el paso 2 de Frescura 3c, `20260928120100` y `20260928120200`, pegadas en producción el 2026-09-27**; sin pantalla) | Solo lectura: es la PUERTA del cálculo (candado desde el paso 4, `20260929100000`, **sin pegar**: el líder, o el módulo `frescura` en su rol, en una sede que opera; `persona_id` sale solo para el líder; antes, `fn_es_lider()`), que vive en `fn_bajadas_del_piso_nucleo` (interno, sin `EXECUTE` para nadie; lo usarán `fn_frescura_sede` y `fn_confianza_registro` con su propio candado). Una fila por movimiento de bajada (almacén → piso de la tienda según `fn_es_traslado_interno`, venga de `bajar_al_piso` o de «Reponer»). Descansa en UNA llamada a `fn_ledger_puntos` (ADR-0202) con las prendas de las bajadas: `piso_antes` = el nivel justo antes + lo retirado del piso (piso → almacén de la misma tienda) en [t − ventana, t) (negativo justo antes = `dudosa`, sin sumar retiros); `vendidas_en_ventana` = puntos de piso con `es_venta` (`fn_es_venta_de_stock`) y delta negativo, sin `prendas_por_regularizar`, a la hora de la venta; `retiradas_en_ventana` = los retiros que le tocaron: cada retiro va a UNA sola bajada de la prenda (la más cercana a una ventana o menos; empate, la de antes del retiro; luego la de menor id); `cantidad_efectiva` = máx(0, cantidad − retiradas); `unidades_tardias = min(efectiva, max(0, vendidas − piso_antes))`, `cerrada`, `estado` (`normal`/`tardia`/`en_curso`/`dudosa`/`corregida`) y `es_carga_inicial`. Rango máximo 120 días; Taller y tienda inactiva, 0 filas. Depende de `20260924030000`. Unos 315 ms a 120 días con carga sintética (20.001 bajadas; 355 ms con 4.000 retiros). Desde el paso 3, `fn_frescura_sede` y `fn_confianza_registro` leen el núcleo |
| `fn_frescura_sede(p_ubicacion_id, p_dias = 120) → jsonb` (2026-09-27, ADR-0208 paso 3 del 3c, `20260928120300`, su corrección `20260928120310`, las decisiones de la revisión 7 `20260928120320` y los hallazgos de la revisión 9 `20260928120330` (se pegan en ese orden); **en producción desde el 2026-09-28**; pantalla `/gestion/frescura` —`/inventario/frescura` hasta el 2026-10-13— desde el paso 4) | La lectura de una tienda para Frescura del piso, en un solo jsonb: `prendas` (stock ≠ 0 hoy fuera de la cuarentena o algún movimiento en la ventana; sin la «Prenda sin registrar» ni `es_prueba`) con temporada efectiva, si es clásica, fin de la estación de la llegada de su modelo+color A CAYLA que manda (`ultima_llegada_cayla`: la última por lote o producción —de una orden que sigue inventariada— en cualquier sede y, sin ninguna, la primera carga inicial; la recepción de un traslado no; decisiones de Felipe del 2026-09-27), primera exhibición de su modelo+color (lo que entra al piso y se aparta entero en el mismo instante —el pedido de otra sede— no cuenta; su liberación sin entrega sí) y última llegada en esa tienda, piso y almacén LIBRES de hoy (sin lo apartado para clientas) y `apartadas_hoy`; `eventos` del piso por prenda `[ts, delta, marcas, oid]` (1 venta, 2 interno, 4 edad desconocida; en un mismo instante, las entradas primero) para `historiaDeCohortes`; `apartados` del piso por prenda `[ts, delta]` (apartar resta, liberar suma; el saldo al empezar la ventana primero): el reloj de novedad los resta de lo libre, y la vara, la rapidez y las ventas recientes los leen como venta desde que se apartó o como pausa (`eventosConApartados`, revisión 8); `tardias`: las del núcleo de bajadas con lo apartado en el piso en los 10 minutos de la bajada contado como vendido contra el piso LIBRE de antes, sin restar lo liberado sin entrega de una separación de antes (revisión 9); **no son las de `fn_confianza_registro`**, que no cuenta lo apartado: no se muestran como «el registro del equipo»; `dudosas` del núcleo. Una llamada a `fn_ledger_puntos` y una a `fn_bajadas_del_piso_nucleo`. Candado: desde el paso 4 (`20260929100000`, **sin pegar**) el líder, o el módulo `frescura` en su rol, y en los dos casos `fn_puede_operar_ubicacion` (pista `frescura_sin_permiso`); antes, `fn_es_lider()` + operar la sede. Taller o tienda sin piso y almacén: `{"separa_piso": false}`. La lee `lib/frescura.ts` → `armarFrescuraLider` y `analizarSede` de `lib/frescura-reglas.ts` (puro); el contrato se vigila con la salida real en `apps/web/lib/__fixtures__/frescura-sede.json` (`frescura-contrato.test.ts` y el caso T13 de `pruebas:frescura-lectura`). ~850 ms a 120 días con carga sintética (2.000 prendas, 20.000 bajadas; medido el 2026-09-28 con `20260928120330`); la lógica de la web, ~150 ms por sede |
| `fn_confianza_registro(p_ubicacion_id = null, p_meses = 2)` (2026-09-27, ADR-0208 paso 3 del 3c, `20260928120300` y su corrección `20260928120310`; **en producción desde el 2026-09-28**) | El registro al colgar por tienda y mes de Lima: `filas`, `unidades` (Σ `cantidad_efectiva`), `tardias`, `confianza = 1 − tardías ÷ unidades` y `nivel` (`pocos_datos` 1-9, `aceptable` 10-19, `solido` 20+). Fuera: no cerradas, `dudosa`, `corregida`, carga inicial y las de hace menos de 20 minutos (la cifra no se mueve después de mostrarse). Sin `persona_id`. Candado: desde el paso 4 (`20260929100000`, **sin pegar**) el líder o el módulo `frescura` en su rol; con tienda, además operarla; sin tienda, solo las tiendas que opera (antes: `fn_es_lider()`). La lee `armarFrescuraLider` (una llamada para todas las tiendas; solo el líder). ~126 ms con carga sintética |
| `anotar_decision_frescura(token, sede, producto, color, anterior, acción, plazo, traslado?, nota?) → jsonb {id, creado_en, repetida}` (2026-09-29, ADR-0208 paso 4b, `20261001100100`; **sin pegar**; la escribe `FrescuraDecidir.tsx`) | Agrega un renglón a `retail.frescura_decisiones` (de solo agregar; `cambie_lugar`, `hasta_agotar`, `traslade`, `rebaje`; «la rebajé» solo del líder). Candado `fn_puede_decidir_frescura`; firma con `fn_actor_persona_id(true)` (el responsable del combo). Idempotente por `token`; si `anterior` ya no es la cabeza, `PT409 version_cambiada` (lo decide el índice único, no la función). Exige que la prenda tenga stock en el piso de esa sede |
| `anular_decision_frescura(token, decisión, nota?)` (ídem) | Agrega una `anulacion` sobre la cabeza de la libreta; no borra. Es el «Quitar lo anotado» y el «Deshacer» de 10 s. El permiso sale de la acción guardada (quitar una rebaja es solo del líder) |
| `fn_grupos_mix()`, `fn_categorias_grupo_mix()` (2026-10-05, ADR-0329, `20261006100000`, **en producción desde el 2026-10-05**; su puerta del módulo, `20261010171845`, **sin pegar**) | Lecturas de los 8 grupos del mix (rol, de qué lado del riel) y de la pertenencia de cada categoría activa (`grupo_clave` nulo = «Sin grupo», `confirmada`, `version`). Para quien ve el módulo `plan_piso` (`fn_ve_modulo`, ADR-0161); una cuenta de afuera recibe 42501 «No tienes acceso a retail» y una de retail sin el módulo, 42501 con la pista `plan_piso_sin_modulo`. Las lee `lib/plan-piso-servidor.ts`. |
| `fijar_grupos_de_categorias(p_cambios jsonb) → {cambiadas, confirmadas, sin_cambios}` (ídem) | Asigna categorías a grupos y las deja confirmadas, TODO O NADA. `p_cambios = [{categoria_id, grupo_clave, version}]`. Solo el líder, firma el responsable, antes y después en `configuracion_historial` (`que = grupo_mix`). PT409 si otra persona cambió una (no se guarda ninguna). Lo escribe `GruposDelMix.tsx`. |
| `fn_registrar_espacio_piso() → {fecha, sedes, filas, ya_registradas}` (2026-10-05, ADR-0329, `20261006110000`; **sin pegar**) | La foto de hoy del espacio del piso: por tienda con piso y categoría activa, prendas libres (`fn_existencias_base.piso_libre`), modelos distintos y si la sede ya cuadró su piso. Solo el servidor (`service_role`); idempotente por día. La llama el cron `/api/inventario/espacio-piso`. |
| `fn_espacio_piso(p_ubicacion_id, p_desde = null)` (ídem; la puerta del módulo, `20261010171845`) | Las fotos de UNA sede (por defecto 26 semanas), de la más reciente a la más antigua. Para quien ve el módulo `plan_piso` y opera esa sede (el líder, todas); si no, 42501. Alimenta la pestaña Historia. |
| `fn_frescura_decisiones(p_ubicacion_id, p_dias = 120) → jsonb {ahora, decisiones[], traslados_recientes[]}` (ídem; solo lectura) | Las libretas de la sede con el traslado enlazado y las ventas desde una rebaja, más los traslados de 14 días elegibles para «La trasladé». La lee `leerDecisionesDeSede` (`lib/frescura-reglas.ts`); contrato vigilado con la salida real en `apps/web/lib/__fixtures__/frescura-decisiones.json` (`frescura-contrato.test.ts` y T7 de `pruebas:frescura-decisiones`) |
| `fn_es_llegada(tipo, motivo, lote, producción, recepción)` (2026-09-27, `20260928120300`; **sin pegar**; interna, sin `EXECUTE` para nadie) | El predicado de «llegada» de `fn_resumen_comparacion`, con nombre propio y la misma lógica (la prueba lo compara con el cuerpo vivo de esa función). Lo usa `fn_frescura_sede` para la última llegada a la tienda |
| `fn_es_llegada_a_cayla(tipo, motivo, lote, producción, recepción)` (2026-09-27, ADR-0208 revisión 5 del paso 3, `20260928120310`; **sin pegar**; interna, sin `EXECUTE` para nadie) | La llegada A CAYLA: `fn_es_llegada` sin la recepción de un traslado (lote, producción o carga inicial). De ella sale el fin de estación en `fn_frescura_sede` (la temporada cuenta desde que la prenda llegó a la empresa, no a la tienda) |
| `fn_verificar_bajadas()` (2026-09-25, ADR-0208; `0200`, en producción: 0 filas según Felipe, 2026-09-25; solo SQL Editor) | Bajadas sin ítems y ítems cuyo movimiento no sea almacén → piso de la misma tienda, misma prenda y cantidad. Debe dar 0 filas |
| `fn_prenda_corta(p_variante_id)` (2026-09-25, ADR-0208; `0200`, **pegada en producción** según Felipe) | El nombre legible de una prenda en los mensajes de `bajar_al_piso` («referencia · talla · color», omitiendo las partes vacías). Solo la usan otras funciones: `revoke` a `public`, `anon` y `authenticated` |
| `fn_conteos_resumen` (2026-09-16; **reescrita 2026-09-29, ADR-0282, `20260930010100`, en producción**) | Lista de conteos de una ubicación con `lineas`/`sistema`/`contado`/`diferencia` de las líneas VERIFICADAS (`cantidad_contada` no nula), más `pendientes` y `parcial`; ya no trae `soles_diferencia`; `security invoker` (RLS de conteos decide). Alimenta Inicio de Conteo y la exactitud de Análisis (lee `lineas`, `lineas_con_diferencia`, `estado`, `cerrado_en`, que no cambian de sentido). ADR-0071 |
| `abrir_conteo` / `conteo_contar` / `conteo_recontar` / `conteo_confirmar_diferencia` / `cerrar_conteo(p_conteo, p_parcial)` (2026-09-29, ADR-0282, `20260930010100`; **en producción**) | El ciclo del conteo. `abrir_conteo` congela la foto (una fila por variante con stock > 0 de la sububicación, `contada` NULL) y exige sububicación en tiendas con piso y almacén; `conteo_contar` lee el stock bajo `for share` y guarda el «debe haber» de ese instante (devuelve la línea como jsonb); `conteo_recontar` y `conteo_confirmar_diferencia` mueven una línea con diferencia; `cerrar_conteo` aplica cada diferencia como delta `ajuste/conteo` sobre el stock actual (todo o nada) y deja intactas las pendientes de un cierre parcial. `reabrir_conteo(p_conteo)` (2026-09-29, `20260930020100`, en producción desde el 2026-09-29) devuelve un conteo cerrado a abierto para editarlo (solo líder; el cierre siguiente ajusta solo lo re-contado). Firman con `fn_actor_persona_id(true)` (salvo `reabrir_conteo`, que no mueve stock) |
| `conteo_aplicar_completos(p_conteo, p_variantes uuid[]) → jsonb {aplicadas, lineas}` (2026-10-04, ADR-0328, `20261004230100`; **en producción**) | «Aplicar todos completos»: en UNA transacción anota en las pedidas que siguen sin cifra lo que hay ahora (stock bajo `for share`, mismo orden de candados que `conteo_contar`) y las marca `conteo_items.aplicada_sin_contar` (CHECK: cifra = lo esperado; un disparador la apaga al volver a contar). Idempotente por su estado. Firma con `fn_actor_persona_id(true)` |
| `conteo_completar_tarjeta(p_conteo_id, p_lineas jsonb [{variante_id, cantidad}]) → jsonb {completadas, lineas}` (2026-10-05, ADR-0328 act. 2026-10-22, `20261022145000`; en producción) | «Completar todo» de UNA tarjeta (un modelo y color): lo que eran N llamadas a `conteo_contar` en fila es una, en una transacción. Solo toca las líneas que siguen sin cifra y LLAMA a `conteo_contar` (no la reescribe: lleva parches vivos); cada una queda con `conteo_items.completada_con_atajo` = true. **Cuenta** para la exactitud y el arranque (a diferencia de `aplicada_sin_contar`) y solo informa: Revisar y Confirmar dicen «N de M variantes contadas se completaron con «Completar todo», con lo que CAYLA esperaba» (`lib/conteo-atajo.ts`, `getCompletadasConAtajo` en `lib/conteos.ts`). CHECK `conteo_items_atajo_coherente`: sin cifra no hay marca y no puede ser a la vez `aplicada_sin_contar`; un disparador apaga la marca en cada nueva verificación de la línea en la base (teclear el mismo número no llega a la base: la marca sigue). Un solo camino en la web (`ContarConteo.enviarCompletar`), sin respaldo talla por talla. Firma con `fn_actor_persona_id(true)` y exige `fn_puede_operar_ubicacion` |
| `fn_conteo_arranque(p_ubicacion_id) → (sububicacion_id, categoria_id, arranque_pendiente)` (ídem; lectura) | Por lugar de conteo de la sede (`categoria_id` NULL), si un conteo de todo el lugar sería de arranque; en el piso, además, por categoría activa. El tramo del arranque es el almacén entero y, en el piso, cada categoría (`fn_arranque_por_categoria`); el último cuadre del piso de la sede (`fn_ultimo_cuadre_piso`, lee `cuadres_piso` si existe) lo reinicia. Reglas únicas en los ayudantes internos `fn_conteo_puede_ser_arranque` → `fn_conteo_vale_como_arranque` → `fn_conteo_arranque_pendiente(lugar, categoría)` → `fn_conteo_variantes_de_arranque` (las usan `cerrar_conteo`, que decide el motivo línea por línea, y `fn_conteo_detalle.arranque_posible`/`arranque_por_categoria`) |
| `fn_traslado_firma_recepcion(p_transferencia_id) → jsonb` (ídem; lectura) | La firma vigente de la recepción (`persona_id`, `nombre`, `firmada_en`, `de_hoy`). NULL si no se opera ninguna de las dos sedes |
| `fn_firma_heredada(actor, heredable, heredable_en)` / `fn_firma_de_recepcion(traslado, actor)` (ídem; internas, sin `EXECUTE` para la web) | La firma una vez por operación: un paso sin nombre desde una terminal hereda la firma de la operación del mismo día (Lima) o corta con `responsable_requerido`. `cerrar_conteo` hereda de `abierto_por`; las tres funciones de recibir, de `transferencias.recepcion_firmada_*` (que renuevan). `cerrar_conteo` además marca `conteos.es_arranque` y ajusta con motivo `conteo_arranque` (no es merma: `fn_es_merma` no lo lista); `fn_conteos_resumen` suma `sin_contar` y `es_arranque` al final |
| `fn_conteo_detalle(p_conteo)` (2026-09-29, ADR-0282; **en producción**; lectura) | Un conteo completo en UN jsonb (`conteo`, `resumen`, `lineas[]` con `debe_haber`, `foto`, `contada`, `anterior`, `actual`, `estado`): un solo renglón, no lo alcanza el tope de 1.000 filas de PostgREST. La regla de estados vive en el ayudante interno `fn_conteo_lineas_json` |
| ~~`previsualizar_cierre_conteo`~~ / ~~`fn_prioridad_conteo`~~ / ~~`fn_soles_diferencia_conteo`~~ (**eliminadas** en `20260930010100`, ya en producción) | Retiradas con el rediseño (ADR-0282): ninguna otra función las llamaba |
| `fn_resumen_variantes` (2026-09-17 en producción; **v2 aplicada en producción el 2026-09-19**, firma `(p_ubicacion_id, p_ventana_dias, p_desde, p_hasta, p_cmp_desde, p_cmp_hasta)`, la `(uuid, integer)` se elimina) | Agregados por variante para UNA ubicación: stock por sububicación **siempre actual** (cuarentena excluida), primer ingreso, **días con stock del período** (reconstruidos del ledger: saldo(t) = stock hoy − Σ movimientos posteriores, con las reglas de `fn_aplicar_movimiento`; `ledger_consistente = false` si el saldo da negativo), stock al inicio, demanda neta del período **y del período comparado** clasificada por FK (venta completada + cambio salida − devolución vendible − cambio entrada, atribuida a la sede de la venta; las salidas `venta` sin `venta_item_id` también cuentan), entradas/mermas, en camino hacia esa sede (enviado, `en_transito`/`recibido_con_diferencia`, atrasado, próxima llegada y su traslado), origen de abastecimiento, códigos de barras, categoría, precio, y `costo` + `estado_costo` (`oficial`/`declarado`/`alterado`/`sin_costo`) **solo si `fn_es_lider()`**; jsonb `en_red` con lo mismo (utilizable, piso, días con stock) de las otras sedes activas. `security definer` con baranda `fn_puede_operar_ubicacion` (0 filas si no puede), `revoke … from public, anon` y `grant execute … to authenticated`. NO decide nada: las reglas viven en `lib/resumen-reglas.ts`. ADR-0101, ADR-0113 |
| `fn_resumen_comparacion(p_ubicacion_id, p_a_desde, p_a_hasta, p_b_desde, p_b_hasta)` (2026-09-19, **solo local: no aplicada en producción**; la usaban Desempeño —con el período partido en dos mitades— y Comparar períodos; desde Análisis v4 (ADR-0357) solo la lee «Lo que más rinde», con A = B = los últimos 90 días, `lib/analisis-rinde.ts`) | Por variante de UNA sede y para cada período A/B: unidades vendidas y devueltas (misma clasificación por FK que `fn_resumen_variantes`), importe cobrado, costo de lo vendido y de lo devuelto EN COMPONENTES (COGS: `venta_items.costo_unitario`, el costo de ese día) y unidades sin costo, entradas (lo que llegó de afuera), stock utilizable al inicio y al cierre reconstruido del ledger (saldo(t) = saldo de hoy − Σ movimientos posteriores) y días con stock; `ledger_consistente`. Solo `fn_es_lider()` con `fn_puede_operar_ubicacion` (0 filas para un colaborador). `security definer`, `revoke … from public, anon`. NO decide nada: la cuenta de «Lo que más rinde» vive en `lib/analisis-pedir.ts` (`rindePorCategoria`). ADR-0138, ADR-0357 |
| `fn_movimientos_variantes` / `fn_busqueda_singulares` / `fn_busqueda_formas_color` (2026-09-21, ADR-0071; **en `main` y en local, pendiente en producción**) | El Filtro de búsqueda especial en SQL: `fn_movimientos_variantes(text) returns uuid[]` (misma firma y permisos que antes; NULL si no hay nada escrito) parte lo escrito en términos y exige todos, sobre nombre, SKU, códigos, color y talla; las dos ayudas llevan las reglas de plural, género y alias de color. Espejo de `lib/filtro-busqueda-especial.ts`, atado por `filtro-busqueda-especial.casos.json` y `pnpm pruebas:fn-movimientos-busqueda-especial`. La usa `fn_movimientos_busqueda`. |
| `fn_movimientos` / `fn_movimientos_resumen` (2026-09-15; **la búsqueda por proceso y los números de traslado/conteo, 2026-09-19, ADR-0127: en producción desde el 2026-09-19**) | Lectura del ledger para la pantalla de Movimientos: una fila plana por movimiento con su proceso resuelto (comprobante, guía, factura, conteo, devolución, cambio), categoría y signo calculados en SQL, filtros y cursor server-side. `p_ubicacion_id` obligatorio; excluye la variante centinela «Cargo especial». Desde ADR-0127 la fila trae además `transferencia_numero` y `conteo_numero` (las dos últimas columnas) y `p_busqueda` entiende «traslado 24», «conteo 12», «boleta 184», «B001-000184», guía y factura de compra (`fn_movimientos_busqueda` + `fn_movimientos_de_comprobante`; la lista y las tarjetas usan la misma). `es_sistema`: desde `20261224193000` (ADR-0776, sin pegar en producción), que el sistema lo hizo solo y lo declaró; antes, que faltaba la persona. La web lo dice con `autorDe` (`lib/movimientos-reglas.ts`). ADR-0050, ADR-0127 |
| `fn_movimientos_resumen_procesos` (2026-09-26, ADR-0234; **en producción desde el 2026-09-26**) + parche «Entradas/Salidas desde la tienda» en `fn_movimientos` (`20260927153000`) | Las cifras de Movimientos por grupo de filtro (todos/entrada/salida/transferencia/ajuste/interno) y proceso: operaciones (misma transacción, persona, proceso y documento), filas, unidades que entraron, salieron o se movieron. Una fila cuenta en cada filtro que la muestra |
| `fn_movimientos_saldos` (2026-09-26, ADR-0234 «saldo»; **en producción desde el 2026-09-26**, `20260927173000`) | Por cada movimiento de la página, cuántas unidades de esa prenda quedaron en la sede (sin cuarentena) al terminar su operación. Lee `fn_ledger_puntos` (bucket `total`, ADR-0202); no calcula por su cuenta. La llama `getSaldosDeMovimientos`; sin la función, la lista sigue sin el saldo |
| `cargar_stock_inicial` (2026-09-26, ADR-0235; **en producción desde el 2026-09-26**, `20260927153100`) + candado `ajuste_sin_historia` en `registrar_movimiento` (`20260927153200`) | La primera carga de prendas que ya existen, en una tienda donde no tienen historia: entrada `carga_inicial` (vía `fn_cargar_stock_inicial`) y, colgadas, su bajada al piso. La llama Ajustar stock; la base ya no deja que un ajuste sea la primera carga |
| `fn_carga_inicial_sedes()` / `fijar_cierre_carga_inicial(p_ubicacion_id, p_fecha)` + candado `carga_inicial_cerrada` en `fn_cargar_stock_inicial` (2026-10-04, ADR-0328 actividad 4; **sin pegar en producción**: `20261004210000`, `…210100`, `…210200`, en ese orden) | La carga inicial se cierra POR SEDE en `ubicaciones.carga_inicial_hasta` (último día abierto; vacía = sin fecha; TRU, AQP y LIM sembradas al 15-oct, Felipe 2026-10-04; el Taller, sin fecha). `fn_cargar_stock_inicial` —la única que escribe `carga_inicial`; `registrar_movimiento` ya no lo acepta— rechaza pasada la fecha, así que se cierran a la vez Nuevo producto, `cargar_stock_inicial` y Ajustar. La lectura la usan Configuración (`lib/carga-inicial.ts`), Nuevo producto y, desde el navegador, Ajustar y la ficha (`lib/useCargaInicial.ts`); la lógica pura y las frases, `lib/carga-inicial-reglas.ts`. La fecha la cambia solo `fijar_cierre_carga_inicial` (Configuración ▸ Tiendas y caja, `ConfiguracionCargaInicial.tsx`): el líder aprieta, el Admin afloja; un disparador no deja escribirla desde la API. «Encontré prendas» (motivo `reposicion` de `registrar_movimiento`) pide nota, solo suma y, con la carga cerrada, es la entrada de una prenda que nunca estuvo en la sede |

| `fn_terminal_actual` (2026-09-22, ADR-0162; **sin pegar en producción**) | La terminal activa de la sesión (id, tienda, tipo, nombre) o nada. Equivale a `fn_sede_actual_terminal()` de Dynamic. De ella leen ahora `fn_es_terminal`, `fn_mi_terminal`, `fn_ubicacion_actual_persona` y `fn_persona_actual_resumen` (cambian de fuente, no de firma; las cinco `fn_puede_*` no se tocan) |
| `fn_persona_presente(p_persona_id, p_ubicacion_id, p_momento)` (ADR-0162) | ¿Esa persona estaba `presente` en esa tienda a esa hora? Misma lectura de `marcajes`/`jornadas` que `fn_asesoras_de_turno`, para que el combo y el candado nunca discrepen. En pausa NO cuenta. SQL dinámico: en una base sin `marcajes` (el Postgres local) devuelve falso, falla cerrada |
| `fn_actor_persona_id(p_de_tienda)` (ADR-0162, F2; aplicada en 65 funciones por la F3 `20260923100000`) | **Quién firma.** Terminal: el `x-responsable` presente en su tienda, siempre. Persona: ella misma, o el responsable enviado en operaciones de tienda. No decide permisos. Detalle en §3.1 «Quién firma vs. quién tiene permiso» |
| `fn_exige_responsable()` (ADR-0161/0162) | Interruptor, hoy `false`: si una persona debe mandar `x-responsable` en toda operación de tienda. Se enciende con `create or replace` después de publicar la web |
| `fn_terminales` / `desactivar_terminal` / `reactivar_terminal` (ADR-0162, solo líder) | La pestaña Colaboradores ▸ Terminales: lista con tienda, tipo, estado y último acceso (`auth.users.last_sign_in_at`); desactivar (corta la sesión en el acto) y reactivar (respeta «una activa de cada tipo por tienda»). Crear no es RPC: `pnpm terminales:crear`. `agregar_terminal` (ADR-0160) queda retirada y explica el camino nuevo |
| `buscar_clienta` / `registrar_clienta` (2026-09-22, ADR-0154; **sin pegar en producción**) | Ficha de clienta v1: `buscar_clienta` por DNI/WhatsApp exactos o nombre ILIKE (término vacío no devuelve filas); `registrar_clienta` alta o upsert por DNI — el consentimiento de WhatsApp solo se marca con `p_acepta_whatsapp=true` en ESA llamada, y un upsert con `false` (el default) nunca revoca uno ya dado. `security definer`, `revoke … from public, anon` (Postgres da EXECUTE a PUBLIC por defecto — sin el revoke, `anon` podía llamarlas). Sin candado de rol: cualquier colaborador con sesión. |
| `fn_mis_ventas_del_dia(p_ubicacion_id default null)` (2026-09-30, **en producción desde el 2026-10-03 (md5 verificado)**; `20260930040100`) | Las ventas de HOY (día de Lima) cuya asesora (`ventas.asesora_id`, quien atendió) es QUIEN PREGUNTA: completadas y no de prueba, como en Rendimiento (ADR-0219); una fila por venta con `total` y `prendas`. Nunca las de otra persona, tampoco para un líder: el total de la tienda sigue siendo `fn_ventas_del_dia`, que NO cambia (Caja, Vender y Comprobantes lo necesitan). Una terminal recibe 0 filas. `security definer`, `stable`, `revoke … from public, anon`. La lee el Inicio de una integrante (`lib/inicio.ts`, `fuenteVentasDeHoy` en `lib/inicio-reglas.ts`) para «Tus ventas» y «Tu ticket»; antes veía el día de toda su tienda. Prueba: `pnpm pruebas:mis-ventas` |
| `fn_reparto_meta` / `fn_horas_programadas` / `fn_asistencia_por_dia` / `fn_metas_por_dia` (2026-09-30, **en producción desde el 2026-10-03 (md5 verificado)**; `20260930050200`) | Las CUATRO internas de la meta por persona (ADR-0325, sin `grant`: nadie las llama desde la web). `fn_horas_programadas` es la única puerta a `public.horarios_asignados` (y `turnos` como excepción de un día) de Dynamic y degrada a «sin horarios» si la tabla falta o un horario es ilegible; `fn_reparto_meta` reparte la meta de la sede de cada día por horas (mayor resto, S/ 10 o S/ 1: **las partes suman EXACTO** la meta; sin horas, partes iguales entre quienes marcaron asistencia; sin meta de la sede, sin filas); `fn_metas_por_dia` le aplica el ajuste del mes de la líder en la misma proporción |
| `fn_metas_equipo(p_mes)` / `fn_mi_meta()` / `fn_mis_ventas_por_dia(desde, hasta)` / `fn_rendimiento_serie(ubicacion, desde, hasta)` / `fn_metas_historial(ubicacion, mes)` (2026-09-30, **en producción desde el 2026-10-03 (md5 verificado)**; `20260930050200`) | Las cinco lecturas de la meta por persona, `security definer`, `stable`. `fn_metas_equipo`: una fila por persona de las tiendas de `fn_rendimiento_ubicaciones()` (líder de la sede o Admin), aunque no haya vendido, con su turno de hoy, su meta automática, ajustada, del mes, de hoy y de 7 días, **y lo que vendió hoy, en 7 días y en el mes** (soles y nº de ventas: `asesora_id`, completadas, no de prueba, con IGV, en esa tienda). `fn_mi_meta`: SOLO mi meta (nunca lo de otra persona; terminal y sin meta: 0 filas). `fn_mis_ventas_por_dia` (mías) y `fn_rendimiento_serie` (de la tienda, **con la meta de la sede de cada día —`fn_parametros_caja`— y lo ya asignado a las personas**): un día por fila aunque sea 0. `fn_metas_historial`: los cambios de meta del mes (la tabla no se lee directo). Las lee `lib/rendimiento.ts`, `lib/inicio.ts` |
| `fn_rendimiento_detalle(p_ubicacion_id, p_desde, p_hasta)` (2026-10-03, **en producción desde el 2026-10-03 (md5 verificado)**; `20261003180000`) | Lo que vendió LA TIENDA por día y por hora de Lima: nº de ventas, soles con IGV y prendas (completadas y no de prueba, como `fn_rendimiento_serie`; una fila por día y hora con ventas). Solo tiendas de `fn_rendimiento_ubicaciones()` de quien pregunta (otra: 42501); rango de hasta 92 días. `security definer`, `stable`. La lee `lib/rendimiento.ts` para «ventas por hora» y «prendas por venta» del panel. Prueba: `pnpm pruebas:rendimiento-detalle` |
| `fn_pulso(p_ubicacion_id, p_senales, p_caja_id)` (2026-12-23, ADR-0758; `20261223014000`) | En una petición, las señales que el navegador sondeaba una por una: versión del catálogo, llave de campañas, tickets del piso, impresiones y etiquetas por tomar, huella de quién está de turno y sello de caja. Solo lee; cada una se protege como la función que reemplaza y viene en `null` si la cuenta no puede leerla o si esa función ya no es la que se comparó (`fn_pulso_funciones_cambiadas`). |
| `fijar_meta_persona(persona, tienda, mes, meta, motivo, detalle, meta_esperada)` + tabla `metas_persona_ajustes` (2026-09-30; **la tabla SÍ está en producción desde el 2026-09-29 (parte 1); la función NO**; `20260930050200`; ADR-0325, D-147/D-157/D-160) | La líder de la sede (quien ve el módulo `rendimiento`) o un Admin cambian la meta DEL MES de una persona con motivo obligatorio; nadie cambia la suya salvo un Admin; nunca mayor que la meta de la tienda, ni en meses pasados, ni de otra tienda. UNA transacción con candado por (persona, tienda, mes) y `p_meta_esperada` para no pisar a otra persona. Agrega una fila al historial (tabla solo-agregar, RLS sin políticas, `revoke` de escritura) y una línea a `retail.actividad` (si anotar falla, el cambio se guarda). `p_meta` null o igual a la automática = volver a la automática. Prueba: `pnpm pruebas:metas-persona` |

### 4.3 RLS sin `tenant_id`

Helpers `security definer` (`fn_es_lider`, `fn_sede_actual_persona`,
`fn_persona_actual`) leen `personas` por `auth.uid()` **sin** pasar por
RLS — necesario desde la migración `0023` para romper una recursión
infinita (policy de `personas` → llama `fn_es_lider()` → vuelve a
consultar `personas` → evalúa la policy de nuevo → *stack depth limit
exceeded*). La sede reemplaza la dimensión de aislamiento: Líder ve todo,
Integrante solo su sede (o su almacén asociado).

### 4.4 Estados imposibles por diseño (no por código)

- `stock.cantidad >= 0` — nunca stock negativo.
- Índice único parcial en `cajas` (`where estado='abierta'`) — una sede no
  puede tener dos cajas abiertas a la vez.
- `asiento_lineas`: `check(debe>0 xor haber>0)` + trigger *deferred* que
  exige Σdebe=Σhaber al confirmar — un asiento descuadrado es literalmente
  imposible en la base de datos, no solo validado en el formulario.
- `personas.auth_user_id` único — una cuenta de auth = una sola persona
  (ver ADR-0002).
- `terminales` (ADR-0162): `check (not activo or auth_user_id is not null)` — una terminal activa sin cuenta es
  imposible (lección de la migración 0202 de Dynamic); índice único parcial — una sola terminal **activa** de cada tipo
  por tienda. Y una operación de tienda hecha desde una terminal no puede quedar firmada por nadie ni por el aparato:
  `fn_actor_persona_id` lanza antes de insertar si no llega un responsable presente.
- Índice único parcial en `contenedores` (`where tipo='almacen'`) — un solo
  almacén por sede.
- `produccion_lineas`: `unique(produccion_id, variante_id)` +
  `producciones.inventariado_at` — idempotencia contra doble conteo de
  stock si alguien hace doble clic en "cerrar producción".
- Bajadas al piso (ADR-0208): `bajadas_piso.token_cliente` único — la misma bajada no se aplica dos veces;
  `bajada_piso_items` con llave = `movimiento_id` y `unique(bajada_id, variante_id)` — un movimiento no pertenece a dos
  bajadas y una prenda no se repite en una bajada; `check` contra la «Prenda sin registrar»; disparadores que impiden
  editar, borrar o vaciar con TRUNCATE. Lo que el esquema no puede impedir (un documento sin ítems) lo vigila
  `fn_verificar_bajadas()`. Y, con `20260926000400`, un ajuste «Reposición» ya no puede subir ni bajar el piso (candado
  dentro de `registrar_movimiento`).
- `compra_item_destinos` (ADR-0139): la suma de lo repartido a las tiendas de una línea es igual a su cantidad — constraint
  trigger *deferred* en la línea y en su reparto —; una tienda no recibe más de lo que le tocó (dentro de `recibir_compras`, con
  el `for update` sobre la línea) ni se le reasigna lo que ya recibió. Sin políticas de escritura: solo RPC.
- `comprobantes`: `check(tipo <> 'factura' or (cliente_tipo_doc = 'ruc' and
  cliente_num_doc is not null))` — una factura sin RUC no puede existir en la
  base, ni siquiera si alguien escribe directo saltándose la RPC. `unique(tipo,
  serie, numero)` — dos comprobantes del mismo tipo nunca comparten número.

---

## 5. Decisiones estructurales ya documentadas (ADRs)

- **ADR-0001** (jul-17) — los traslados no aparecían en el historial de la
  sede que *recibe* porque la policy RLS solo miraba `sede_id` (origen). Se
  agregó una policy nueva en vez de tocar la existente, para no arriesgar
  comportamiento ya verificado.
- **ADR-0002** (jul-17) — 5 filas duplicadas en `personas` para el mismo
  login rompían `.single()`. Se agregó `unique(auth_user_id)` para volver
  ese estado imposible.
- **ADR-0003** (sep-3) — 5 categorías nuevas agregadas *antes* de capturar
  el catálogo físico, basadas en historial real de compras — reclasificar
  después habría costado hacerlo prenda por prenda.
- **ADR-0052** (sep-15) — Producción vuelve sobre V2; el Taller es
  `ubicaciones.tipo = 'taller'`; la migración se reconstruyó desde la base
  local porque el archivo se había perdido.
- **ADR-0004** (sep-3, el más relevante hoy) — `retail.recibir_lote` en
  producción divergió de la versión local durante la unificación con
  Dynamic (jul-2026): el script copió una versión vieja de la función.
  Ver §6.

---

## 6. Hallazgo de seguridad y deuda técnica activa

- **`recibir_lote` sin validar sede** (hallazgo real, ya corregido en
  `0031_recibir_lote_completo.sql` / `14_recibir_lote_produccion.sql`):
  la copia que quedó viva en producción no validaba sede, no guardaba
  `categoria_id`, y no aceptaba `p_orden_compra_id`. Cualquier persona
  autenticada podía recibir mercadería en una sede que no era la suya.
- **Dos versiones de `recibir_lote` convivieron en producción** un tiempo
  corto: `CREATE OR REPLACE` con una firma de parámetros distinta no
  reemplaza la función vieja en Postgres, crea una función nueva. Se
  detectó al regenerar tipos TypeScript (unión de dos firmas) y se corrigió
  con `DROP FUNCTION` explícito de la firma vieja.
- **`packages/database/src/types.ts` desactualizado**: no incluye
  `recibir_lote` ni `recalcular_stock` — señal de que los tipos generados
  no están sincronizados con el schema real de producción.
- **Reconciliación pendiente**: `ordenes_produccion`/`bom_items` (Fase 1,
  legado) vs `producciones`/`produccion_lineas` (modelo actual) — decisión
  aparte, deliberadamente fuera de alcance de ADR-0004.
- **`retail.puede_operar_sede`** sigue sin la cláusula `tienda_asociada_id`
  que sí tenía la versión local.
- Cobertura de tests: tres archivos (`lib/registro-contable.test.ts`,
  `lib/documento.test.ts`, `lib/padron.test.ts`, 43 pruebas). Sigue sin haber
  ninguna sobre stock/movimientos, que es el núcleo con más consecuencia.
- El entorno local ya corre la app completa (ADR-0010, 2026-09-05):
  `supabase/seed.sql` renombra `public` → `retail` después de migrar, así el
  local tiene la misma forma que producción. Storage queda apagado en local
  (subir fotos no funciona ahí); el resto sí. Instrucciones en el README.
- `middleware.ts` usa convención deprecada de Next.js 16.

---

## 7. Dónde vive esto en producción (crítico para tocar SQL)

Producción **no** vive en su propio proyecto Supabase: vive dentro del
proyecto de **cayla-dynamic**, en un schema llamado `retail` (45 tablas y 2 vistas ahí
hoy). `NEXT_PUBLIC_SUPABASE_URL` de producción apunta al proyecto Dynamic,
no al proyecto original de retail. Toda migración pegada en el SQL Editor
de producción necesita el prefijo `retail.` en cada tabla (o
`set search_path to retail, public;` al inicio) — sin eso, el editor busca
en `public`, que en el proyecto Dynamic es el schema de *Dynamic*, no el de
retail. Las migraciones en `supabase/migrations/*.sql` se escriben **sin**
el prefijo (corren limpias contra Postgres local); el prefijo se agrega
solo al pegar en producción, nunca en el archivo del repo.

---

## 8. Estado del proyecto (2026-09-04)

**Construido y verificado en producción**: Vender (caja, conteo ciego),
Inventario (catálogo agrupado, recepción, almacén interno con ubicaciones,
etiquetas, compras, proveedores), Producción del Taller (6 etapas, costeo
por margen de contribución), Comercial (rotación, sugerencias de traslado),
Finanzas (4 estados financieros, motor de partida doble PCGE), identidad
visual CAYLA v3.

**En progreso**: captura del catálogo real (0 → ~900 SKUs físicos, recién
arrancado el 2026-09-03; era el bloqueador #1 y dependía de que el almacén
interno quedara cerrado, lo cual pasó el mismo día).

**Planeado, no empezado**: comprobante electrónico SUNAT (Nubefact),
inventario real de materia prima del Taller, fases avanzadas de
contabilidad (cuentas por pagar, IGV real, cumplimiento SUNAT — relevante
porque CAYLA proyecta ~72% del umbral de 300 UIT en 2026).

---

## 9. Vocabulario y convenciones del código

Español en tablas/dominio de negocio; inglés estándar en nombres de
variables/funciones. Nunca "empleado/jefe/sucursal": se usa
"colaborador/integrante", "líder de equipo/encargado de sede",
"sede/tienda/boutique", "clienta" (compradora final) — ya reflejado en
`personas.rol` (`lider`/`integrante`) y en la tabla `sedes`.

---

*Este documento es una fotografía del código al 2026-09-04. Para el estado
vivo día a día ver `docs/BACKLOG.md` y `docs/BITACORA.md`; para el porqué
de cada decisión estructural, `docs/adr/`.*

## Proveedores: lo que le compré y «Lo que quizá no ves» (2026-10-24, ADR-0502)

- `/compras/proveedores/[id]` (ficha) → `getProveedorPrendas` (`lib/proveedores.ts`, RPC `fn_proveedor_prendas`) → `components/ProveedorPrendas.tsx` (reglas `lib/proveedor-prendas-reglas.ts`) y `components/LoQueQuizaNoVes.tsx` (reglas `lib/proveedor-analisis-reglas.ts:hallazgosDeProveedor`).
- `/compras/proveedores` (lista) → `getProveedoresRendimiento` (RPC `fn_proveedores_rendimiento`) → `ProveedoresPanel` → `lib/proveedores-ranking-reglas.ts` (`filasDelRanking`) → `components/ProveedoresRanking.tsx` (la pestaña Mercadería es el ranking desde 2026-10-26; reemplaza a `ProveedoresRendimiento.tsx`), con la línea de ventas de cada fila (`getProveedoresVentasDiarias`, RPC `fn_proveedores_ventas_diarias` de 20261026172000 → `seriesDeVentas` → `<Sparkline>`) y su columna derecha `components/ProveedoresLoQueNoSeVe.tsx` (`paraHoy`, `concentracion` y los avisos de `hallazgosDeCartera` en `LoQueQuizaNoVes enColumna`), que al marcar hasta 3 filas (`alternarComparar`) pone `components/ProveedoresComparar.tsx` arriba con «Para hoy» debajo (`soloHoy`); la vista rápida dice «Cómo se vende» (`porqueDelRitmo`) y «Tallas y sedes» (RPC `fn_proveedor_tallas_sedes` desde el navegador → `resumenTallasYSedes`); las tres lecturas de proveedor (`fn_proveedor_prendas_base`, `fn_proveedores_ventas_diarias`, `fn_proveedor_tallas_sedes`) reparten ventas y stock entre proveedores con `fn_proveedor_reparto` (20261026194000), que desde 20261107202000 (ADR-0622) llama a la interna `fn_proveedor_reparto_de(proveedor, ventas_desde)`: directo para la prenda de un solo proveedor y filtrada por proveedor o por fecha; `getProveedoresPrendas` (RPC `fn_proveedores_prendas`) → `hallazgosDeCartera` → `LoQueQuizaNoVes`.
- Las tres RPC leen `fn_proveedor_prendas_base` (migración `20261024221000`, sin permiso para nadie) y exigen `fn_ve_plata_de_proveedores()`.
- `/compras/proveedores/[id]` (ficha, tallas y sedes, 2026-10-26) → `getProveedorTallasSedes` (RPC `fn_proveedor_tallas_sedes`, migración `20261026193000`, misma llave) → `components/ProveedorTallasSedes.tsx` (reglas `lib/proveedor-tallas-sedes-reglas.ts`: curva, ritmo por sede, traslado sugerido; sus avisos se suman a `LoQueQuizaNoVes` con `juntarHallazgos`).

### Gestión ▸ Rendimiento (ADR-0610, 2026-11-04)

`app/(app)/rendimiento/page.tsx` lee todo una vez (`lib/rendimiento.ts`: `fn_metas_equipo`, `fn_rendimiento_equipo`, `fn_rendimiento_serie`, `fn_metas_historial`, `fn_rendimiento_detalle` y `fn_rendimiento_persona_dias`) y dibuja `components/rendimiento/MesaRendimiento.tsx`, que guarda el estado único (tienda, días, filtros, orden, modo) y lo reparte a `SedesConAnillo`, `CifrasRendimiento`, `GraficoRendimiento`, `TablaRendimiento` (sobre `TablaViva`), `FilaAbierta` (escribe con `fijar_meta_persona`) y `DetalleRendimiento`. Reglas puras: `lib/rendimiento-vista-reglas.ts` y `lib/rendimiento-meta-reglas.ts`. Estilos: `app/estilos/vidrio/rendimiento.css`.
