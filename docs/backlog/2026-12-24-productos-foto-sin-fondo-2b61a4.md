## 🖼️ La foto sin fondo no carga: el aviso dice la causa correcta (2026-12-24, ADR-0659) — solo web, sin migración; rama `claude/productos-foto-sin-fondo-2b61a4`

- [x] Sin saldo o en el límite de gasto de OpenAI, la tienda lee «Avísale a tu líder» y no «Prueba en un minuto».
- [ ] **Espera a Felipe:** revisar el saldo y el límite de gasto en platform.openai.com, y probar «Quitar fondo» con una foto.
- [ ] Confirmar el código exacto del rechazo en los registros de Vercel (`fotos/catalogo: OpenAI rechazó el pedido`).
- [ ] Menor: el laboratorio de fotos (`mensajeDeErrorOpenAI`) tiene la misma confusión; no se tocó.
