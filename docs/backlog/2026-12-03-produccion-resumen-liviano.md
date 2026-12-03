## ⏱️ El Resumen de Producción, liviano (2026-12-03) — solo web, sin migración; rama `claude/produccion-resumen-liviano`

Medido con el cronómetro del clic en producción (`vercel logs --query tiempo_de_pantalla`). Con #2088 ya publicado, el Resumen marcaba 6,0–6,7 s.
En local (build de producción, 744 modelos inventados, base apagada) solo el navegador tardaba 5,2 s en WebKit y 2,0 s en Chrome.

- [x] **«Los demás modelos» se dibuja al abrirlo:** la tabla plegada (670 modelos) viajaba entera con la página (4,8 MB, ~20 000 nodos).
      Ahora viaja como filas cortas (`lib/produccion-tabla-modelos.ts`, con su prueba) y la dibuja el navegador al abrir su recuadro
      (`usePanelYaAbierto`). Del clic a verlo: 5,2 → 0,6 s en WebKit y 2,0 → 0,5 s en Chrome. Página: 4,8 → 2,9 MB. Nodos: 19 750 → 2 060.
- [x] **Sin animaciones invisibles en modo quieto:** la cascada de `.fila-cayla` y el llenado de `.barra-avance-lleno` se declaran solo con
      las animaciones encendidas. Abrir la tabla bajó de 1,9 s a 1,0 s en WebKit. Vale para toda `<Tabla>` y toda `<BarraAvance>` del ERP,
      y no cambia lo que se ve: las dos son `backwards`.
- [ ] **Medir tras publicar:** el cronómetro de `/produccion` debería quedar cerca de lo que tarda la base (~3,5–4 s). Si no, mirar qué parte
      del tiempo es la base (`edge_logs`, `response.origin_time`) y cuál el navegador.
- [ ] **Lo que todavía viaja con la página:** las hojas «Ver el modelo» de los 670 modelos (~2,2 MB sin comprimir) siguen viajando para que tocar
      una fila abra al instante. Si después de publicar la página aún pesa, se pueden pedir al abrir el recuadro. Hay que medir primero:
      comprimida pesa varias veces menos.
- [ ] **Insumos (1,0–1,2 s en producción):** no tiene nada propio. Su base responde en 0,25 s y el resto es lo que tarda cualquier pantalla del
      ERP (Productos 1,4 s, Caja 1,1 s). Si Felipe nota una espera concreta (un modal, un buscador), medir esa acción.
- [ ] **Órdenes (líder, 2,5–6 s):** calcula el consejo de «Nueva orden» aunque la hoja esté cerrada (ver el backlog de
      `modulos-performance-optimization-d579de`).
