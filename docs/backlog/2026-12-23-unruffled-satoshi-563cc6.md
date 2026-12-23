## ⏱️ «Depósito de la máquina»: la consulta, lejos del corte de 8 s (2026-12-23, ADR-0629) — rama `claude/unruffled-satoshi-563cc6`

El aviso con «Volver a intentar» (y no dejar registrar a medias) ya entró con la rama `claude/deposito-sin-medias`; aquí queda la base.

- [x] `fn_pos_comision_pago` en plpgsql y los días «sin detalle» calculados una vez (`20261223210000_pagos_por_depositar_rapido.sql`).
      Medido en producción sobre lo que ya está pegado (20261223194000), con copias que se deshacen: Izipay 1.7–2.2 s → 0.37–0.50 s y
      Vendemás 0.27–0.36 s → 0.09–0.11 s, mismas filas (2,204 y 474; `except all` 0 y 0).
- [x] `pnpm pruebas:pagos-por-depositar`: compara fila por fila con la versión de hoy, con su control `--mutante`; `pos_pagos.mjs` pega
      también esta migración.
- [x] `20261223210000` **pegada en producción el 23/12** con el OK de Felipe y comprobada: las dos funciones quedaron como se probaron,
      con los mismos permisos; Izipay 1.65 s → 0.37–0.40 s (2,208 filas) y Vendemás 0.25 s → 0.09–0.10 s (474), sin una fila distinta.
- [ ] Refrescar el diccionario de datos en el siguiente volcado.
