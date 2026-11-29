# 2026-11-29 — Recibir mide el precio con las casillas (ADR-0700, act. 2026-11-29)

- [x] **Prenda nueva en Recibir:** casillas de la compra a la vista, sugerido de un toque, «Te quedan» y la IA con las casillas.
- [x] **Prenda que ya existe:** Contar, «Cambiar por talla» y Cerrar miden contra su objetivo (`fn_rasgos_de_productos` en tandas).
- [ ] **PR:** abrirlo con `/abrir-pr` cuando Felipe lo pida. Sin migración: la web llega a producción al fusionar.
- [ ] **`/chaos`:** sin correr. El cambio no agrega nada que guarde (el sugerido solo llena el campo; crear la prenda sigue igual), pero
  la hoja guarda y la regla lo pide al tocarla.
- [ ] **Listas vacías en producción** (heredado de ADR-0700): sin tejidos ni marcas marcados, «Tela que se nota» y «Marca que el cliente
  conoce» no suman solas en ninguna prenda.
- [ ] **El pie «Lo sugirió quien compró»** bajo el precio de la prenda nueva se queda aunque la persona cambie el precio (de antes; menor).
