// Un día inventado de Tienda Lima. Una sola lista de ventas: cada escena la corta en su hora y todo lo demás (cajón, medios, horas) se calcula de aquí.
window.DATOS = {
  // hora, quién, monto, medios, empresa CLAURE (monto suyo), prendas
  ventas: [
    ['10:22', 'Rosa Huamán', [['efectivo', 89.9]], 0, 1], ['10:51', 'Micaela Ríos', [['tarjeta', 209.8]], 149.9, 2], ['11:34', 'Rosa Huamán', [['yape', 169.8]], 0, 2],
    ['12:08', 'Daniela Rojas', [['tarjeta', 149.9]], 0, 1], ['12:46', 'Micaela Ríos', [['efectivo', 100], ['yape', 179.8]], 0, 2], ['13:27', 'Rosa Huamán', [['yape', 249.8]], 0, 2],
    ['14:39', 'Daniela Rojas', [['plin', 139.9]], 0, 1], ['15:12', 'Micaela Ríos', [['tarjeta', 149.9]], 149.9, 1], ['15:41', 'Rosa Huamán', [['tarjeta', 239.8]], 0, 2],
    ['16:04', 'Daniela Rojas', [['efectivo', 99.9]], 0, 1], ['17:08', 'Micaela Ríos', [['tarjeta', 149.9]], 0, 1], ['17:52', 'Rosa Huamán', [['yape', 219.8]], 0, 2],
    ['18:20', 'Daniela Rojas', [['efectivo', 159.9]], 159.9, 1], ['18:47', 'Micaela Ríos', [['tarjeta', 299.8]], 0, 2], ['19:15', 'Rosa Huamán', [['plin', 89.9]], 0, 1],
    ['19:38', 'Daniela Rojas', [['tarjeta', 249.8]], 0, 2], ['20:06', 'Micaela Ríos', [['efectivo', 169.8]], 0, 2], ['20:31', 'Rosa Huamán', [['tarjeta', 329.7]], 0, 3],
  ],
  cajon: [['11:05', 'Sandra Quispe', 'entrada', 'Monedas para dar vuelto', 50], ['14:02', 'Sandra Quispe', 'gasto', 'Bolsas para el mostrador', -18.5]],
  apertura: 200,
  // Ayer: lo que iba sumando a cada hora en punto (de 10 a. m. a 8 p. m.), cuántas ventas y cuánto por medio.
  ayer: { curva: [0, 560, 730, 1280, 1660, 2000, 2370, 2800, 3290, 3750, 4136.6], ventas: [0, 2, 3, 5, 6, 8, 10, 12, 14, 15, 17], a: 2798, n: 11, medios: { efectivo: 1079, yape: 869, tarjeta: 1469, plin: 719 } },
};
