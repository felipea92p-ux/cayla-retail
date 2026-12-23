// `react` como lo ve el código de la web al medir una pantalla (ADR-0767). Lo que se carga NO es este texto: `cargador.mjs` arma el
// módulo en el momento (el React de verdad, con `cache()` de `react-cache.mjs`), para exportar exactamente lo que trae el React
// instalado. Este archivo existe para que el módulo tenga una dirección de verdad.
throw new Error("scripts/rendimiento/consultas/react.mjs se cargó sin el cargador: se usa solo desde consultas/medir.mjs.");
