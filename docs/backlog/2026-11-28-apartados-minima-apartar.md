## 🧭 Apartados en tres pestañas, la «Mínima» (2026-11-28, ADR-0720): Apartar — solo web; rama `claude/apartados-minima-apartar` (encima de #2058)

### Hecho

- [x] (5) Apartar: la prenda escaneada, el ticket sin stock ni «%», la nota como enlace, «Recoge hasta el …», «Seguir: datos del cliente»
  y el puente a Pendientes (en el ticket vacío y, en el celular, en el vacío de arriba).
- [x] (6) El cliente, «buscar primero»: el buscador solo; con ficha, una línea con «Editar»; sin ficha, los campos; «¿Necesita factura?»;
  el adelanto y «Si no recoge» plegados hasta llegar; «Lo que aparta» a la izquierda; «Sigue: el cliente y 3 más.» en el pie.
- [x] (7) El adelanto y sus condiciones: «Mínimo», «Deja S/66.00», «Si no viene a recoger» con lo que se le lee y «Se lo leí», cada paso
  hecho en una línea con «Editar», el vuelto junto a «Confirmar y cobrar», el panel quieto y la barra del celular que dice qué sigue.

### Sin hacer (dicho sin adornos)

- [ ] (10) Sin «·»: la fila del ticket dice «Hueso · Talla S» (es la pieza de Vender: cambiarla allá cambia Vender) y el aviso para el lector
  «Agregada: Blusa Emma Hueso · S».
- [ ] (11, /focus) El pie del cobro dice «Sigue: las condiciones» pero no lleva hasta ahí al tocarlo; a 1024 × 768 el paso que sigue puede
  quedar abajo, dentro del panel (se baja con la rueda).
- [ ] (/focus) `/vender/apartados` y `ModalesApartado.tsx` siguen «pendiente» en `lib/guia-de-foco-pantallas.ts` (deuda de antes de la regla):
  el cobro de Apartar ya dice qué sigue con su hilo y su pie, pero no con las piezas estándar (`useGuiaCampos`, `<CampoGuiado>`, `<PieGuia>`).
- [ ] (heredado) `<Casilla>` mide 24 px con el dedo en todo el ERP (no está en `app/estilos/tacto.css`); `<Volver>`, 42 px.
- [ ] (decisión de Felipe, toca dinero; desde 2026-09-22) Tocar un monto del adelanto («Mínimo», «Mitad», «Todo» u «Otro») sin haber elegido el
  medio lo anota como Yape (`atajo` en `ApartarVista.tsx`): si pagó en efectivo, la caja descuadra. Y al elegir un medio, el monto se
  pone solo en «Mitad». ¿El monto espera al medio y el medio no trae monto?
- [ ] (de antes) Recargar justo al tocar «Confirmar y cobrar»: el apartado se guarda pero al volver no se ve ni se marca (Vender sí
  recuerda su cobro en curso). «Atrás» en el escritorio borra lo armado sin preguntar.
- [ ] (de antes) El doble clic en «Confirmar y cobrar» cierra la hoja final con su segundo clic (clic afuera); a 375 px el segundo toque
  imprime. La pistola leyendo la siguiente etiqueta con la hoja abierta imprime con su Enter.
- [ ] (de antes, prueba a ciegas) La hoja final pide pegar «la etiqueta del apartado» aunque se elija «Sin imprimir», y «Envía la
  constancia por WhatsApp» no tiene botón.
