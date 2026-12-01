## 🩺 Vigía de capacidad de la base (2026-11-30, ADR-0727) — sin migración, sin web; rama `claude/supabase-database-state-2e2b3e`

- [x] Diagnóstico de «Memory commitment: PROBLEMATIC» con cifras de producción (solo lectura): memoria libre 2,7 GB de 4, comprometida 94 %
      de su tope, conexiones 58 de 120, CPU 3 % de promedio en 18 días, disco `/data` 73 % libre, cero «out of memory». Detalle en el ADR.
- [x] `scripts/ci/vigia-capacidad.mjs` + `.github/workflows/vigia-capacidad.yml`: cada 15 min, cinco cifras con alarma y calma, un aviso por
      episodio que se cierra solo (la comprometida solo informa: estuvo en 105 % con la base sana); 27 pruebas en el CI («Qué construye Vercel»).
- [x] Medido contra producción desde la Mac con `--solo-medir` (sin tocar GitHub): las cinco cifras salen con número; esa prueba hizo sonar la alarma de la comprometida con la base sana y se pasó a «solo informa».
- [ ] **De Felipe, para encenderlo:** crear la llave `metricas` (Supabase ▸ API Keys ▸ Secret keys), la variable `SUPABASE_REF` y el secreto
      `SUPABASE_LLAVE_METRICAS` en GitHub, y correr «Vigía de capacidad» a mano con «ensayo».
- [ ] **Después, lo que hace la base más rápida** (orden recomendado el 2026-11-30, cada uno su PR):
  - [ ] El catálogo de la tienda web se rearma con cada venta física (su huella mira `movimientos`): ~21 % de todo el trabajo de la base y
        el único riesgo real con 200 visitantes a la vez (varias copias de la tienda en Vercel rearmando a la vez, sobre los 2 núcleos que
        comparten las cajas). Separar el stock del resto del catálogo.
  - [ ] `campanas_firma` (29 ms × ~190 mil) y `campanas_vigentes` (36 ms × ~106 mil), que las cajas preguntan cada pocos segundos: una
        firma debería costar ~1 ms (un número de versión, como `fn_catalogo_version`).
  - [ ] `fn_productos_facetas` + `fn_productos_listado`: ~1,9 s cada vez que se abre Productos/Existencias.
  - [ ] Avisar a Dynamic: `public.fn_liquidaciones_vencidas_bandeja` tarda 0,84 s y se llama ~4 mil veces en la misma base.
- [ ] **Sin explicar:** 10 consultas cortadas por `statement timeout` el 2026-11-30 (los registros no dicen de quién).
