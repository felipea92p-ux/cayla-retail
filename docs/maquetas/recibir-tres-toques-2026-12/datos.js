// Datos de la maqueta. Las CIFRAS de los envíos de Trujillo son la foto de producción del 29 de diciembre de 2026 (solo lectura).
// Marcas, proveedores, personas, costos, precios, códigos y qué prenda vino en cada envío son INVENTADOS. Las fotos ya eran públicas en este repo
// (docs/maquetas/tienda-navidad-2026-12/fotos).
const TALLAS = { Blusas: ['S','M','L'], Tops: ['S','M','L'], Polos: ['S','M','L'], Pantalones: ['28','30','32','34'], Faldas: ['28','30','32'], Shorts: ['28','30','32'], Vestidos: ['S','M','L'], Chalecos: ['S','M','L'], Carteras: ['Única'] };
// La carta de colores del ERP tal como está hoy (solo lisos: una mezcla es de su prenda, ADR-0649). Cada familia se ordena sola de claro a oscuro.
const CARTA = {
  Neutro: 'Blanco|#ffffff;Crudo|#F3ECE0;Perla|#f5f4ef;Nude|#F2D3BC;Gris perla|#C5C5C5;Gris piedra|#C3BDAB;Gris|#848587;Gris antracita|#48464A;Negro|#2D2C2F;Crema|#fff8e7;Neutro|#f5f5f4;Plomo rata|#4d4d4d;Gris melange|#A2A2A1',
  Tierra: 'Beige|#D5BA98;Arena|#ece2c6;Caqui|#A39264;Camel|#B0885B;Moka|#A47864;Tostado|#A47045;Topo|#82776B;Terracota|#B3573F;Coñac|#864C24;Marrón|#694833;Chocolate|#4B342F;Café|#5f473f',
  Rosado: 'Rosado|#F0A1BF;Palo rosa|#D9A6A1;Fucsia|#CF2D71;Rosa chicle|#E96A97;Rosa pálido|#F7D1D1;Rosa sandía|#CF6977',
  Rojo: 'Coral|#EA6759;Rojo|#BD332D;Frambuesa|#A52350;Cereza|#9B1B30;Vino|#6C2831;Marsala|#964F4C;Rojo tomate|#EB3C27;Guinda|#800040',
  Naranja: 'Durazno|#FFBE98;Salmón|#FAA181;Mandarina|#EE9626;Naranja|#E8703A;Albaricoque|#F7B26A;Ámbar|#BB7A2C;Naranja quemado|#C46316;Ocre|#916b0f',
  Amarillo: 'Vainilla|#F2E6B1;Amarillo mantequilla|#FEDF87;Amarillo limón|#EADA4F;Amarillo|#F0C05A;Mostaza|#C89721;Amarillo chartreuse|#B8AF23;Girasol|#FFB000',
  Verde: 'Pistacho|#BED38E;Verde limón|#9FC131;Salvia|#A1AD92;Verde oliva|#6A6F34;Verde militar|#4B5335;Verde agua|#A1D7C9;Esmeralda|#009B74;Verde|#487D49;Verde botella|#264E36;Menta|#D2E8DF;Verde bosque|#8c9571;Verde hoja|#75A14F;Verde jade|#70A38D;Verde olivo|#7a8f4d;Verde pacay|#6b8367;Verde lima|#b2af74',
  Azul: 'Celeste|#A9CADA;Turquesa|#33BECC;Azul petróleo|#2A5C6A;Azul claro|#80A0D4;Azul denim|#5979A2;Azul eléctrico|#2E5BF2;Azul intermedio|#56626e;Azul medio|#4A638D;Cobalto|#00539C;Índigo|#49516D;Azul marino|#2A304E;Acero óxido|#515261;Azul|#4D91C6;Azul acero|#b0c4de;Azul natural|#2a2a6f;Azul zafiro|#203C7F;Celeste medio|#91b9e3;Hielo bleach|#b4d7ff',
  Morado: 'Lavanda|#D2C4D6;Lila|#BCA4CB;Violeta|#7A3FB6;Morado|#563474;Malva|#B88AAC;Orquídea|#AD5E99;Mora|#854C65;Ciruela|#692D5D;Berenjena|#47253C;Glicina|#8B79B1',
  Metálico: 'Champán|#E2D1A6;Plateado|#B8BCC0;Oro rosa|#D6A08C;Dorado|#C8A951;Oro viejo|#A68A45;Plata vieja|#8C8D88;Cobre|#B46A3C;Bronce|#8C6B3B'
};
const FAMILIA = {}, HEX = { Multicolor: '#b98a86' };
for (const [f, l] of Object.entries(CARTA)) for (const c of l.split(';')) { const [n, x] = c.split('|'); HEX[n] = x; FAMILIA[n] = f; }
// [nombre, código, categoría, marca, costo, precio, { color: foto }]
const CATALOGO = [
  ['Blusa Becky','BLU-0112','Blusas','Totora',26,59.9,{Negro:'a0e6c5a81e','Palo rosa':'0517552cad',Chocolate:'4234f6b664',Moka:'0d44124901',Blanco:'1f5f5e0b5c',Celeste:'a5e1036a81','Amarillo mantequilla':'225d70ae5a'}],
  ['Falda Jean','FAL-0021','Faldas','Kantu',34,79.9,{Azul:'a3510127dc',Negro:'',Celeste:''}],
  ['Short Denim','SHO-0014','Shorts','Kantu',29,69.9,{Celeste:'dfc5942603',Azul:''}],
  ['Short Dalia','SHO-0019','Shorts','Quena',31,69.9,{Negro:'f172e30351',Chocolate:''}],
  ['Short Rayas','SHO-0022','Shorts','Totora',22,49.9,{'Rosa pálido':'3c2398109b',Celeste:''}],
  ['Blusa Nudo','BLU-0098','Blusas','Quena',24,54.9,{Moka:'d056f1a9ac',Negro:'',Crema:''}],
  ['Blusa Recta','BLU-0104','Blusas','Nativa',27,59.9,{Celeste:'86f338be8b',Blanco:''}],
  ['Blusa Prim','BLU-0101','Blusas','Quena',25,54.9,{Vino:'5551cb0840',Negro:''}],
  ['Blusa Blonda','BLU-0093','Blusas','Lúcuma',28,64.9,{Salvia:'a2a940c8a4',Crema:''}],
  ['Blusa Satina','BLU-0107','Blusas','Mistura',23,54.9,{Vino:'f5a73f6329',Negro:''}],
  ['Blusa Helena','BLU-0088','Blusas','Arena',26,59.9,{Chocolate:'0bbae2600e',Negro:''}],
  ['Blusa con Pinzas','BLU-0110','Blusas','Retama',29,64.9,{Negro:'646c7bfb9b',Blanco:''}],
  ['Blusa Satinada','BLU-0109','Blusas','Nativa',24,54.9,{'Amarillo mantequilla':'5f9ecc5f64',Blanco:''}],
  ['Blusa Camelia','BLU-0081','Blusas','Ayni',22,49.9,{Amarillo:'1ec96edc78'}],
  ['Blusa Brillo','BLU-0079','Blusas','Cantuta',30,69.9,{Coral:'e5b50dbe0c',Negro:''}],
  ['Blusa Mia','BLU-0075','Blusas','Lúcuma',21,49.9,{Malva:'220a7f9cea'}],
  ['Camisa Dalia','BLU-0116','Blusas','Arena',27,59.9,{'Amarillo mantequilla':'85f91b6070',Blanco:''}],
  ['Top Bruna','TOP-0141','Tops','Mistura',19,44.9,{'Azul marino':'85410b7cd6',Negro:'',Vino:''}],
  ['Top Ivana','TOP-0133','Tops','Totora',18,39.9,{Negro:'5bc4b879e3',Blanco:''}],
  ['Top Kristell','TOP-0129','Tops','Quena',20,44.9,{Gris:'ef6d09504e',Negro:''}],
  ['Top Lera','TOP-0125','Tops','Molle',15,34.9,{Blanco:'7b490c4c85',Negro:''}],
  ['Top Lucía','TOP-0138','Tops','Achira',21,49.9,{Celeste:'133aa5955b'}],
  ['Top Sue','TOP-0136','Tops','Nativa',17,39.9,{'Amarillo mantequilla':'2150a849c9','Rosa pálido':''}],
  ['Top Tachuela','TOP-0140','Tops','Retama',23,54.9,{Chocolate:'04bb20c025',Negro:''}],
  ['Top Girasol','TOP-0122','Tops','Kantu',14,34.9,{Celeste:'397d792e82',Blanco:''}],
  ['Polo Básico','POL-0061','Polos','Arena',13,29.9,{Chocolate:'2ecbbbe60e',Negro:'',Blanco:''}],
  ['Polo Tiras','POL-0066','Polos','Arena',12,29.9,{'Azul marino':'63dc5bc831',Negro:''}],
  ['Polo Corazón','POL-0070','Polos','Tumbo',16,39.9,{'Azul marino':'342aa3642b'}],
  ['Polo Floreado','POL-0072','Polos','Yunza',18,42.9,{Multicolor:'8ca5192b26'}],
  ['Polo Hilo','POL-0058','Polos','Ceibo',20,49.9,{Negro:'02916fdc3d'}],
  ['Polo Maura','POL-0074','Polos','Lúcuma',17,39.9,{'Rosa pálido':'1e56f2b54c'}],
  ['Polo Odaly','POL-0076','Polos','Cantuta',16,39.9,{Vino:'c9da4f7fcf',Negro:''}],
  ['Polo Rayas','POL-0063','Polos','Ceibo',21,49.9,{Crema:'f30dc3d4e6'}],
  ['Polo Relieve','POL-0068','Polos','Ayni',15,34.9,{Malva:'b6f4852ff2'}],
  ['Polo Rib','POL-0077','Polos','Molle',16,39.9,{Celeste:'ce3ad94dd9'}],
  ['Pantalón Clásico','PAN-0018','Pantalones','Nativa',42,99.9,{Arena:'8d1b0f8c39',Negro:'',Blanco:''}],
  ['Pantalón Magnolia','PAN-0030','Pantalones','Nativa',44,99.9,{Lavanda:'5d2c9a79b2',Crema:''}],
  ['Pantalón Nuki','PAN-0036','Pantalones','Achira',39,89.9,{Gris:'4e022148dc',Negro:''}],
  ['Vestido Diva','VES-0044','Vestidos','Yunza',46,109.9,{Multicolor:'7478c601f4'}],
  ['Vestido Floricienta','VES-0047','Vestidos','Cantuta',48,119.9,{Crema:'e6c9f77bf4'}],
  ['Vestido Luciana','VES-0051','Vestidos','Mistura',40,94.9,{Moka:'6b50c55fc8',Negro:''}],
  ['Chaleco Cayla','CHA-0009','Chalecos','Retama',33,79.9,{Negro:'185d4d88d1',Beige:''}],
  ['Cartera Aveline','CAR-0031','Carteras','Tumbo',52,119.9,{Negro:'27af46762f'}],
  ['Cartera Bianca','CAR-0034','Carteras','Tumbo',55,129.9,{Crema:'322dfb3556'}],
  ['Cartera Carla','CAR-0028','Carteras','Tumbo',49,109.9,{Chocolate:'ccccdc126c'}],
].map((a, i) => ({ id: 'p' + i, n: a[0], cod: a[1], cat: a[2], m: a[3], c: a[4], p: a[5], col: Object.entries(a[6]).map(([n, f]) => ({ n, f, x: HEX[n] })), t: TALLAS[a[2]].slice(), foto: Object.values(a[6]).find(Boolean), dia: ['el 3 de diciembre', 'el 14 de noviembre', 'el 28 de octubre', '', 'el 9 de diciembre'][i % 5] }));
// Categorías que hoy no tienen prendas en esta maqueta: están para ver el campo con muchas opciones.
const ROPA = ['S','M','L'], UNICA = ['Única'];
Object.assign(TALLAS, { Abrigos: ROPA, Blazers: ROPA, Buzos: ROPA, Cárdigans: ROPA, Casacas: ROPA, Chompas: ROPA, Conjuntos: ROPA, Enterizos: ROPA, Jeans: ['28','30','32','34'], Aretes: UNICA, Collares: UNICA, Correas: UNICA, Lentes: UNICA, Pañuelos: UNICA });
const CATEGORIAS = Object.keys(TALLAS);
const TODAS_LAS_TALLAS = ['XS','S','M','L','XL','XXL','26','28','30','32','34','36','38','Única'];
const MARCAS = ['Totora','Quena','Kantu','Lúcuma','Nativa','Mistura','Arena','Retama','Ayni','Cantuta','Molle','Achira','Tumbo','Yunza','Ceibo','Amancaes'];
const PROVEEDORES = ['Taller Aurora','Confecciones Puquio','Telares Amaru','Casa Willka','Textil Sisa','Tejidos Inti','Moda Killa','Importadora Qori'];
const EQUIPO = ['Lucía','Rosa','Camila','Diego'];
// num, día, hace, contadas, modelos, marcas, en stock — cifras reales de Tienda Trujillo el 29-12-2026
const ENVIOS = [
  [54,'28 dic','Ayer',270,27,16,270],[53,'24 dic','Hace 5 días',26,1,1,26],[52,'23 dic','Hace 6 días',158,15,11,146],[51,'19 dic','Hace 10 días',248,16,12,248],
  [50,'16 dic','Hace 13 días',12,1,2,12],[49,'16 dic','Hace 13 días',636,21,10,636],[46,'15 dic','Hace 14 días',266,14,12,266],[42,'8 dic','Hace 3 semanas',446,25,16,446],
  [41,'7 dic','Hace 3 semanas',139,9,6,139],[40,'5 dic','Hace 3 semanas',73,11,6,73],[39,'3 dic','Hace 4 semanas',82,6,5,82],[38,'3 dic','Hace 4 semanas',359,27,13,359],
  [37,'1 dic','Hace 4 semanas',12,1,1,12],[36,'30 nov','Hace 4 semanas',94,11,7,94],[34,'28 nov','Hace 1 mes',0,0,0,0],[26,'23 nov','Hace 1 mes',162,14,7,160],
  [17,'10 nov','Hace 7 semanas',29,3,3,12],[16,'10 nov','Hace 7 semanas',0,0,0,0],
  // ya cerrados
  [35,'28 nov','Hace 1 mes',402,15,8,402,'cerrado'],[30,'27 nov','Hace 1 mes',22,1,2,22,'cerrado'],[25,'17 nov','Hace 6 semanas',215,20,15,215,'cerrado'],[23,'14 nov','Hace 6 semanas',227,5,2,227,'cerrado'],
];
