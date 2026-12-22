## 🔬 Rendimiento de la base: Retail, tienda web y Dynamic (2026-12-22) — solo análisis, sin migración ni cambios de web; rama `claude/cayla-postgresql-optimization-c4aeb0`

Informe: `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md` (los H de abajo son sus secciones).

- [x] Estudio previo (PostgreSQL, Supabase, PostgREST, Next.js y Vercel; libros de Rogov y de Winand) y medición de producción en solo lectura.
- [x] Las dos correcciones principales, probadas en producción en modo lectura: `jornadas` 528 ms → 5,6 ms; `fn_productos_por_etapa` 223 ms → 2,5 ms.
- [ ] **H9 · `fn_correr_invariantes` se corta por tiempo** (terminó 31 de 40 días; la del 22-dic se cortó): darle su propio tope o correr cada invariante aparte, y que el vigía avise si la corrida no termina. Migración; la pega Felipe.
- [ ] **H1 · Dynamic: 177 políticas de 111 tablas llaman funciones por fila.** Migración en el repo de Dynamic con `alter policy` y `(select fn())`, incluidas las 4 de `marcajes` (corregidas en producción el 2026-10-30 desde este repo y nunca versionadas allá), más un vigía de `pg_policy` en su CI.
- [ ] **H2 · `fn_productos_por_etapa`** reescrita desde las prendas con orden hacia afuera, con candado md5 y comparación de salida (ADR-0622). Después, una sola función para la página de Productos (lista y facetas calculan el mismo filtro dos veces).
- [ ] **H5 · `leerTodas` de a una página de fábrica** (`lib/resultado.ts`): unos 27 lugares piden 3 páginas a la vez, y con una función cada página la recalcula entera (`fn_diario`, `fn_campanas_en_sede`).
- [ ] **H3 · Sondeos del navegador (112 mil peticiones al día):** Vender mira la firma antes de bajar las cuatro listas; un solo reloj de `fn_asesoras_de_turno` por pestaña; los sondeos se detienen sin sesión (113 errores diarios de «permission denied»). Solo web.
- [ ] **H3 · Un pulso por pestaña** (`fn_pulso(sede)`) y una firma de campañas barata (contador por trigger más el día de Lima en la llave; responde a lo que descartó ADR-0363).
- [ ] **H4 · Tiempo real por Broadcast en vez de «Postgres Changes»** (13 % del trabajo de la base para ~7 pestañas). Cambia el transporte de ADR-0603: lo decide Felipe. Mientras tanto, sumar al vigía de rendimiento el rol interno de Realtime.
- [ ] **H6 · Puertas de identidad en PL/pgSQL** (`fn_mi_sesion`, `fn_ve_modulo`, `fn_exigir_modulo`, `fn_puede_operar_ubicacion`, `fn_tiene_acceso_retail`) con una sola consulta: PostgreSQL 17 vuelve a planificar cada función SQL en cada llamada.
- [ ] **H5 · Menos consultas por pantalla** (26 a 42 hoy, en 4 a 8 rondas): vocabularios por `conCopiaPorVersion`, `cache()` en las repetidas de Caja, Recibir, Existencias y Vender, juntar rondas, tope de simultáneas. Experimento reversible: pool de PostgREST en ~12.
- [ ] **H7 · Tienda web:** `tienda_hay_probador` para la cabecera, separar lo estable del stock, «Más vendidos» por día (quita el tope de 10 minutos), looks y ficha por huella, `fetch_types: false`. Cruzar con los registros de Vercel los cortes en fase `PARSE`.
- [ ] **H11 · Dynamic:** ante un aviso, releer solo lo que depende del tema; conteos para el menú; una función «bandeja»; juntar las rondas de Equipo, Planilla y la terminal.
- [ ] **H10 · Trabajos de fondo:** la foto del diario y el vigía de rendimiento escriben el 60 % de todo lo que escribe la base; `rendimiento_fotos` crece sin tope.
- [ ] **H13 · Higiene:** índice de `trafico_web`, índices redundantes y sin uso, autovacuum por tabla, clave primaria de `stock`.
- [ ] **H12 · Medir la red desde las tres sedes** antes de pensar en mover la región: desde Lima, São Paulo y Virginia quedan igual de lejos, y Vercel entra por Washington.
- [ ] **Sin medir:** el tiempo real por pantalla y por sede (el cronómetro del clic no tiene datos en la base), la cola de PostgREST y las funciones de Finanzas por dentro.
