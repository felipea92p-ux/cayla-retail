// Todo es inventado: marcas, proveedores, personas, montos, stickers y códigos. Sirve para ver la pantalla, no describe compras reales.
const TIENDAS = ['Trujillo', 'Arequipa', 'Lima'], OTRAS_TIENDAS = ['Cusco', 'Piura', 'Chiclayo', 'Tacna', 'Huancayo', 'Ica'];
const SIGLA = { Trujillo: 'TRU', Arequipa: 'AQP', Lima: 'LIM', Cusco: 'CUS', Piura: 'PIU', Chiclayo: 'CIX', Tacna: 'TCQ', Huancayo: 'HYO', Ica: 'ICA' };
const EQUIPO = ['Lucía', 'Rosa', 'Diego', 'Mariela'];
/** Cada marca con quien la vende. Una que traen varios pregunta quién la trajo esta vez. */
const MARCAS = [
  ['Vera', ['Julio Mamani']], ['Alba', ['Rosa Quispe', 'Textiles Alba']], ['Sirena', ['Nora Huamán']], ['Lúmina', ['Confecciones Lúmina']],
  ['Nerea', ['Julio Mamani']], ['Marfil', ['Rosa Quispe']], ['Candela', ['Elsa Rojas']], ['Tramonto', ['Inversiones Tramonto']], ['Brisa', ['Nora Huamán']],
  ['Oriana', ['Confecciones Oriana']], ['Kenia', ['Elsa Rojas']], ['Ónix', ['Percy Ccori']], ['Amaranta', ['Percy Ccori']], ['Violeta', ['Textiles Alba']],
].map(([n, pr]) => ({ n, pr }));
const MAS_MARCAS = 'Abril Aitana Almendra Alondra Aurora Azahar Bahía Bruma Cala Carmín Celeste Cobre Coral Dalia Duna Eira Esfera Estela Fauna Flora Gala Gema Iris Jade Julieta Lana Lila Loto Luna Maia Malva Marea Mimosa Miel Mora Nácar Nube Olivia Ondina Palma Paloma Perla Rocío Romero Rubí Salvia Selva Siena Solsticio Tilo Trébol Umbra Valentina Zafiro'.split(' ');
const MEDIOS = { yape: 'Yape', efectivo: 'Efectivo', transferencia: 'Transferencia' };
const PAPELES = { factura: ['Factura', 'Con RUC'], boleta: ['Boleta', 'Con número'], nota: ['Nota de venta', 'Papel simple'], sin: ['Sin papel', 'No me dieron nada'] };
const GASTOS = { taxi: ['Taxi', 'O mototaxi, o colectivo', 'taxi'], cargador: ['Cargador', 'Quien cargó los fardos', 'cargador'], comida: ['Comida', 'Tu almuerzo o un refresco', 'comida'], envio: ['Envío', 'La agencia o la encomienda', 'truck'], bolsas: ['Bolsas', 'Bolsas, cinta o rafia', 'bag'], otro: ['Otro', 'Escribe en qué gastaste', 'ellipsis'] };
const BANCOS = ['BCP', 'Interbank', 'BBVA', 'Scotiabank', 'Banco de la Nación', 'BanBif', 'Pichincha', 'Mibanco'];
const CATEGORIAS = ['Blusas', 'Camisas', 'Carteras', 'Casacas', 'Chalecos', 'Chompas', 'Enterizos', 'Faldas', 'Jeans', 'Pantalones', 'Polos', 'Shorts', 'Tops', 'Vestidos'];
const CUENTAS = [['BCP Empresa', 'La cuenta de compras'], ['Interbank Empresa', ''], ['Efectivo en la tienda', 'Se la entregas a quien está en caja'], ['Yape de CAYLA', '']];
const LUN = 'lun 28', MAR = 'mar 29', DIAS = { [LUN]: 'Lunes 28 de diciembre', [MAR]: 'Hoy, martes 29 de diciembre', 'dom 27': 'Domingo 27 de diciembre', 'sáb 26': 'Sábado 26 de diciembre', 'vie 25': 'Viernes 25 de diciembre' };

const compra = (hora, dia, marca, prov, total, prendas, medio, pagado, tipo, bolsas, x) => ({ tipo: 'compra', hora, dia, marca, prov, total, prendas, medio, pagado, papel: tipo, bolsas: bolsas.map(([t, st, pr, m, env]) => ({ t, st, pr, m, env: env || null })), foto: tipo !== 'sin', corr: [], ...x });
const RONDA_11 = () => ({
  ronda: { num: 11, abrio: 'lunes 28 de diciembre', tenia: 200 },
  movs: [
    { tipo: 'plata', hora: '08:55', dia: LUN, forma: 'transferencia', banco: 'BCP', monto: 2500, ok: true, foto: true },
    compra('09:40', LUN, 'Alba', 'Rosa Quispe', 540, 18, 'yape', 540, 'boleta', [['Trujillo', 401, 18, 540, 118]], { nro: 'B001-004512', corr: [['¿Cómo pagaste?', 'Efectivo', 'Yape', 'Lucía', 'lunes a las 12:10']] }),
    compra('10:15', LUN, 'Nerea', 'Julio Mamani', 384, 12, 'yape', 384, 'nota', [['Arequipa', 402, 12, 384, 119]]),
    compra('11:30', LUN, 'Marfil', 'Rosa Quispe', 720, 24, 'transferencia', 720, 'factura', [['Trujillo', 403, 12, 360, 118], ['Lima', 404, 12, 360, 120]], { nro: 'F001-000871', rev: true }),
    compra('12:50', LUN, 'Candela', 'Elsa Rojas', 296, 8, 'efectivo', 296, 'sin', [['Lima', 405, 8, 296, 120]]),
    { tipo: 'gasto', hora: '13:20', dia: LUN, que: 'comida', monto: 18, papel: 'sin', foto: false },
    { tipo: 'gasto', hora: '18:05', dia: LUN, que: 'cargador', monto: 25, papel: 'sin', foto: false },
    { tipo: 'plata', hora: '09:10', dia: MAR, forma: 'yape', monto: 1000, ok: false, foto: true },
    compra('09:35', MAR, 'Vera', 'Julio Mamani', 450, 15, 'yape', 450, 'nota', [['Trujillo', 406, 15, 450]]),
    compra('10:20', MAR, 'Alba', 'Textiles Alba', 612, 18, 'yape', 300, 'factura', [['Trujillo', 407, 9, 306], ['Arequipa', 408, 9, 306]], { nro: 'F003-001204' }),
    compra('11:05', MAR, 'Sirena', 'Nora Huamán', 260, 10, null, 0, 'nota', [['Trujillo', 409, 10, 260]]),
    { tipo: 'gasto', hora: '11:20', dia: MAR, que: 'taxi', monto: 12, papel: 'sin', foto: false },
    compra('11:50', MAR, 'Lúmina', 'Confecciones Lúmina', 378, 14, 'efectivo', 378, 'nota', [['Lima', 410, 14, 378]]),
  ],
});
const RONDA_ROSA = () => ({
  ronda: { num: 12, abrio: 'martes 29 de diciembre', tenia: 0 },
  movs: [
    { tipo: 'plata', hora: '08:30', dia: MAR, forma: 'efectivo', monto: 800, ok: true, foto: false },
    compra('09:50', MAR, 'Brisa', 'Nora Huamán', 330, 11, 'efectivo', 330, 'nota', [['Arequipa', 502, 11, 330]]),
    { tipo: 'gasto', hora: '10:30', dia: MAR, que: 'taxi', monto: 9, papel: 'sin', foto: false },
  ],
});
/** Los envíos: `cont` es lo que la tienda contó. `sin` = días en camino sin que nadie lo abra. */
const ENVIOS = () => [
  { num: 120, t: 'Lima', pr: 20, fardos: 1, sale: 'lun 28 dic', hora: '18:40', est: 'camino', ronda: 11, st: [404, 405] },
  { num: 119, t: 'Arequipa', pr: 12, fardos: 1, sale: 'lun 28 dic', hora: '18:32', est: 'camino', ronda: 11, st: [402] },
  { num: 118, t: 'Trujillo', pr: 30, fardos: 2, sale: 'lun 28 dic', hora: '18:30', est: 'abierto', cont: 12, ronda: 11, st: [401, 403] },
  { num: 112, t: 'Lima', pr: 26, fardos: 1, sale: 'mié 23 dic', hora: '17:15', est: 'camino', sin: 6, ronda: 10, st: [388, 389], l: [['Kenia', 'Elsa Rojas', 388, 14], ['Brisa', 'Nora Huamán', 389, 12]] },
  { num: 111, t: 'Trujillo', pr: 48, fardos: 3, sale: 'mié 23 dic', hora: '17:10', est: 'recibido', cont: 46, ronda: 10, llega: 'vie 25 dic', st: [381, 382, 385], l: [['Vera', 'Julio Mamani', 381, 20], ['Oriana', 'Confecciones Oriana', 382, 16], ['Alba', 'Rosa Quispe', 385, 12]] },
  { num: 104, t: 'Arequipa', pr: 35, fardos: 2, sale: 'jue 17 dic', hora: '16:50', est: 'recibido', cont: 35, ronda: 9, llega: 'sáb 19 dic', st: [360, 361], l: [['Tramonto', 'Inversiones Tramonto', 360, 20], ['Marfil', 'Rosa Quispe', 361, 15]] },
  { num: 103, t: 'Trujillo', pr: 60, fardos: 3, sale: 'jue 17 dic', hora: '16:45', est: 'recibido', cont: 60, ronda: 9, llega: 'vie 18 dic', st: [352, 355, 358], l: [['Violeta', 'Textiles Alba', 352, 24], ['Nerea', 'Julio Mamani', 355, 18], ['Ónix', 'Percy Ccori', 358, 18]] },
];
const RONDAS = () => [
  { num: 10, dias: 'Del 21 al 23 de diciembre', compras: 11, pr: 74, tenia: 0, dieron: 2600, gastos: 38, compro: 2362, cierre: ['queda', 200], rev: true, envs: [111, 112] },
  { num: 9, dias: 'Del 15 al 17 de diciembre', compras: 9, pr: 95, tenia: 120, dieron: 3000, gastos: 44, compro: 2930, cierre: ['devuelve', 146, 'BCP Empresa'], envs: [103, 104] },
  { num: 8, dias: '10 de diciembre', compras: 5, pr: 41, tenia: 0, dieron: 1400, gastos: 20, compro: 1260, cierre: ['queda', 120], envs: [] },
  { num: 7, dias: 'Del 1 al 3 de diciembre', compras: 12, pr: 108, tenia: 60, dieron: 3300, gastos: 52, compro: 3353, cierre: ['debe', 45], envs: [] },
];
/** Anotadas prenda por prenda (como se hacía antes): les puede faltar decir qué son o a cuánto se venden. */
const POR_DEFINIR = () => [
  { id: 'd1', marca: 'Marfil', n: 'Con lazo en el cuello', pr: 8, c: 30, cat: '', p: '' },
  { id: 'd2', marca: 'Nerea', n: 'Tiro alto, negro', pr: 12, c: 32, cat: 'Pantalones', p: '' },
  { id: 'd3', marca: 'Candela', n: 'Tejido grueso', pr: 8, c: 37, cat: '', p: '89.90' },
];
