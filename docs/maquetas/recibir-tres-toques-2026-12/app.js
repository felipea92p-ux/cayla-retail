// Maqueta navegable de Recibir mercadería «en tres toques»: estado y pantallas. Las listas, menús, hojas y acciones viven en `funciones.js`.
// Nada se guarda: al recargar vuelve a empezar.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n).toLocaleString('en-US'), sol = n => 'S/\u00a0' + Number(n || 0).toFixed(2);
const pl = (n, uno, varios) => num(n) + ' ' + (n === 1 ? uno : varios), prendas = n => pl(n, 'prenda', 'prendas');
const dicha = l => new Intl.ListFormat('es').format(l), llano = t => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
Object.assign(ICONOS, {
  printer: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3h12v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  store: '<path d="M3 9l1.5-6h15L21 9"/><path d="M4 9v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M9 21v-6h6v6"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>', bag: '<path d="M5 7h14l1 14H4z"/><path d="M8 7a4 4 0 0 1 8 0"/>', globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
  boxes: '<path d="M7 12 3 14.2v4.6L7 21l4-2.2v-4.6zM17 12l-4 2.2v4.6l4 2.2 4-2.2v-4.6zM12 3 8 5.2v4.6L12 12l4-2.2V5.2z"/>', book: '<path d="M12 7v14M3 5h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6v14h-6a3 3 0 0 0-3 2 3 3 0 0 0-3-2H3z"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L22 7H6"/>', users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  shorts: '<path d="M5.5 4h13L21 17h-7.4L12 11l-1.6 6H3z"/><path d="M5.2 7.4h13.6"/>',
});
const IC_CAT = { Blusas: 'camisas', Tops: 'polos', Polos: 'polos', Pantalones: 'pantalones', Faldas: 'faldas', Vestidos: 'vestidos', Chalecos: 'casacas', Carteras: 'bolsos' };
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ICONOS_CAT[n] || ''}</svg>`;
const icCat = c => ic(c === 'Shorts' ? 'shorts' : IC_CAT[c] || 'package');
const foto = f => (window.FOTOS && FOTOS[f]) || `fotos/${f}.webp`;
// Un color puede ser de un tono, uno creado aquí (S.tonos) o una mezcla (S.mez: la base primero, ADR-0643). La mezcla se dibuja partida: la base a la izquierda.
const hexDe = n => HEX[n] || S?.tonos?.[n] || HEX[S?.mez?.[n]?.[0]] || S?.tonos?.[S?.mez?.[n]?.[0]] || '#d9c3a0';
const tramos = l => l.slice(1).map((c, i) => `${hexDe(c)} ${50 + 50 / (l.length - 1) * i}% ${50 + 50 / (l.length - 1) * (i + 1)}%`).join(',');
const circulo = l => l.length > 1 ? `conic-gradient(from 180deg,${hexDe(l[0])} 0% 50%,${tramos(l)})` : l.length ? hexDe(l[0]) : 'none';
// Un metálico y un jaspeado se distinguen del liso del mismo tono, igual que en el ERP (ADR-0312).
const fondoDe = n => S?.mez?.[n] ? circulo(S.mez[n]) : n === 'Multicolor' ? 'conic-gradient(#d9a6a1,#f0c05a,#75a14f,#4d91c6,#7a3fb6,#d9a6a1)' : FAMILIA[n] === 'Metálico' ? `linear-gradient(115deg,#fff9 0%,#fff0 26%,#fff8 42%,#fff0 56%,#0003 78%,#0006 100%),${hexDe(n)}` : n === 'Gris melange' ? `repeating-linear-gradient(60deg,#fff6 0 1px,#fff0 1px 3px),${hexDe(n)}` : hexDe(n);
const nombreMezcla = l => { const [b, ...a] = l, r = a.sort((x, y) => x.localeCompare(y, 'es')).map(x => x[0].toLowerCase() + x.slice(1)); return r.length ? `${b} con ${dicha(r)}` : b; };
const oscuroHex = x => { const n = parseInt(x.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 < 120; };

// ---------- estado ----------
let S, idm = 0;
// Una prenda es la del catálogo con lo que se le cambió aquí encima: así «Deshacer» y «Reiniciar» también devuelven la foto y el nombre.
const P = id => { const b = CATALOGO.find(p => p.id === id) || S?.nuevas?.find(p => p.id === id), d = S?.dat?.[id]; return b && d ? { ...b, ...d } : b; };
const cambiar = (id, d) => { S.dat[id] = { ...S.dat[id], ...d }; };
const todas = () => [...S.nuevas, ...CATALOGO].map(x => P(x.id));
function tela(p, color, cls = '') {
  if (!p) return `<span class="tela hueca sin ${cls}">${icCat('')}</span>`;
  const c = color && p.col.find(k => k.n === color), f = color ? c && c.f : p.foto, sf = S?.fondo?.[p.id + '|' + (color || p.col.find(k => k.f === p.foto)?.n)];
  if (f) return `<span class="tela ${sf ? 'sf' : ''} ${cls}"><img src="${foto(f)}" alt=""></span>`;
  const k = c || p.col[0] || { x: '#d9c3a0' }, x = k.x, l = S?.mez?.[k.n];
  return `<span class="tela sin ${oscuroHex(x) ? 'osc' : ''} ${cls}" style="background:${l ? `linear-gradient(90deg,${hexDe(l[0])} 0% 50%,${tramos(l)})` : x}">${l ? '' : icCat(p.cat)}</span>`;
}
const cod = e => 'ENV-' + String(e.num).padStart(6, '0');
const MES = { dic: 'diciembre', nov: 'noviembre' }, largo = d => d.replace(/ (\w+)$/, (_, m) => ' de ' + MES[m]);
function repartir(total, n) { const o = []; let q = total; for (let i = 0; i < n; i++) { const r = n - i, base = q / r, v = r === 1 ? q : Math.max(1, Math.min(q - r + 1, Math.round(base * (.65 + (i * 37 % 8) / 10)))); o.push(v); q -= v; } return o; }
function llenar(p, n, s = 0) { const k = p.col.slice(0, 3).flatMap(c => p.t.map(t => c.n + '|' + t)), o = {}; for (let i = 0; i < n; i++) { const c = k[(i * 4 + s) % k.length]; o[c] = (o[c] || 0) + 1; } return o; }
const mod = (pid, n, en, extra) => ({ id: 'm' + ++idm, pid, n, en, cant: pid && n && en ? llenar(P(pid), n, idm) : {}, dan: 0, notas: [], ...extra });
let MUCHO = false; // «Con mucho volumen»: los mismos dibujos con 64 envíos abiertos, uno de 212 modelos y una blusa de 18 colores y 10 tallas
function nacer() {
  idm = 0; S = { nuevas: [], dat: {}, fondo: {}, mez: {}, tonos: {} };
  if (MUCHO) { const x = CATALOGO[0]; S.dat.p0 = { col: [...x.col, ...Object.keys(HEX).filter(c => !x.col.some(k => k.n === c)).slice(0, 11).map(c => ({ n: c, f: '', x: HEX[c] }))], t: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '26', '28', '30', '32'] }; }
  const foto_ = MUCHO ? [...ENVIOS.map(e => e[0] === 52 ? [52, '23 dic', 'Hace 6 días', 2130, 212, 40, 2118] : e), ...Array.from({ length: 46 }, (_, i) => { const n = 60 + (i * 53 % 380); return [900 - i, `${28 - i % 27} ${i < 27 ? 'dic' : 'nov'}`, `Hace ${1 + i % 27 + (i < 27 ? 0 : 30)} días`, n, 6 + i % 19, 5, n]; })] : ENVIOS;
  const envios = foto_.map(([n, dia, hace, cont, nm, , st, estado], j) => {
    const e = { num: n, dia, hace, estado: estado || 'abierto', aviso: n === 17, mods: [], prov: n === 17 ? PROVEEDORES[1] : '', guia: '', notas: [], papeles: n === 17 ? ['guía'] : [], hist: [['Se abrió el envío', EQUIPO[j % 4], dia]] };
    const id = i => CATALOGO[(n * 7 + i * 4 + (i / 11 | 0)) % CATALOGO.length].id;
    if (n === 52 && MUCHO) { repartir(cont, nm).forEach((c, i) => e.mods.push(mod(CATALOGO[(i * 7 + 1) % CATALOGO.length].id, c, true))); e.mods.unshift(mod(null, 12, false, { cat: 'Faldas' })); }
    else if (n === 52) { const ids = CATALOGO.filter(p => p.cat !== 'Faldas').map(p => p.id); [12, 8, 10, 14, 6, 9, 12, 15, 7, 11, 12, 10, 8, 12].forEach((c, i) => e.mods.push(mod(ids[(i * 5 + 1) % ids.length], c, true))); e.mods.unshift(mod(null, 12, false, { cat: 'Faldas' })); }
    else if (n === 26) { repartir(160, 13).forEach((c, i) => e.mods.push(mod(id(i), c, true))); e.mods.unshift(mod(null, 2, false, { cat: 'Carteras' })); }
    else if (n === 17) { e.mods.push(mod('p5', 0, false, { dijeron: 9 }), mod('p35', 0, false, { dijeron: 8 }), mod('p17', 12, true, { dijeron: 12 })); }
    else if (cont) repartir(cont, nm).forEach((c, i) => e.mods.push(mod(id(i), c, true)));
    if (MUCHO && n > 860 && n % 3 === 0) { const m = e.mods[0]; Object.assign(m, { en: false, cant: {} }); }
    e.mods.filter(m => m.en).slice(0, 6).reverse().forEach((m, i) => e.hist.unshift([`${prendas(m.n)} de ${P(m.pid).n} al stock`, EQUIPO[(i + n) % 4], dia]));
    if (estado === 'cerrado') e.hist.unshift(['Se cerró el envío', 'Lucía', dia]);
    return e;
  });
  const camino = { num: 55, dia: '28 dic', hace: 'Salió ayer', estado: 'camino', aviso: true, prov: PROVEEDORES[0], guia: 'T001-000342', fardos: 2, notas: [], papeles: ['boleta', 'guía'], hist: [['Compras anotó 48 prendas', 'Diego', '28 dic']], mods: [['p6', 9], ['p36', 8], ['p18', 12], ['p11', 6], ['p39', 7], ['p33', 6]].map(([i, d], k) => mod(i, 0, false, { dijeron: d, con: k === 2 ? 'Rosa' : '' })) };
  Object.assign(S, { ruta: 'portada', env: null, tab: 'falta', q: '', fil: [], quien: 'Lucía', envios: [camino, ...envios], p: null, cara: 'lista', hoja: null, etq: true, tras: null, ver: verDe(), pausas: [], pag: 12, marcas: [], etiquetas: [], provs: [] });
}
const verDe = e => ({ q: '', f: [], o: e && e.mods.filter(m => m.en).length > 8 ? 'categoria' : 'reciente', ab: [], tope: 20 });
const E = () => S.envios.find(e => e.num === S.env);
const conto = e => e.mods.reduce((a, m) => a + m.n, 0), enSt = e => e.mods.reduce((a, m) => a + (m.en ? m.n : 0), 0), pend = e => e.mods.filter(m => !m.en && !m.no);
const sit = e => e.estado !== 'abierto' ? e.estado : S.pausas.some(x => x.env === e.num) ? 'falta' : !e.mods.length ? 'vacio' : pend(e).length ? 'falta' : 'listo';
const marcasDe = e => [...new Set(e.mods.filter(m => m.pid).map(m => P(m.pid).m))];
const titulo = e => { const m = marcasDe(e); return !m.length ? 'Sin prendas' : m.length < 4 ? dicha(m) : `${m[0]}, ${m[1]} y ${m.length - 2} más`; };
const faltan = e => pend(e).reduce((a, m) => a + (m.n || m.dijeron || 0), 0);
const totP = () => Object.values(S.p.cant).reduce((a, b) => a + b, 0), totD = () => Object.values(S.p.dan).reduce((a, b) => a + b, 0);
const nuevaP = extra => ({ mod: null, paso: 'cual', pid: null, cant: {}, dan: {}, foto: null, meta: 0, cat: null, q: '', de: 1, hist: [], modoDan: false, arreglo: true, notas: [], c: '', p: '', si: 0, alc: 'sede', por: {}, cols: [], tallas: [], ...extra });
/** Contada y todavía sin llevar al stock. Si se deja para mirar otra, espera en `S.pausas`: lo contado nunca se pierde. */
const aMedias = p => !!p && !p.corr && (p.paso === 'nueva' ? !!p.nueva?.n : p.paso !== 'ver' && !!p.pid && Object.values(p.cant).some(Boolean));
const sinLlevar = () => [...(aMedias(S.p) ? [S.p] : []), ...S.pausas.filter(x => x.env === S.env).map(x => x.p).reverse()];
const contada = p => Object.values(p.cant).reduce((s, n) => s + n, 0), nombreDe = p => p.pid && p.paso !== 'nueva' ? P(p.pid).n : p.nueva?.n || 'Prenda nueva';
const actual = () => S.p?.mod ? E().mods.find(m => m.id === S.p.mod) : null; // la fila del envío que se tiene en la mano, si ya existe
const difiere = m => m.dijeron && (m.en || m.no) && m.n !== m.dijeron;

// ---------- piezas ----------
/** Un campo que abre su lista con buscador: ocupa siempre una línea, tenga 5 opciones o 500. */
const elige = (id, val, ph, cls = '') => `<button class="caja elige ${cls}" data-a="lista" data-v="${esc(id)}" data-lista="${esc(id)}" aria-haspopup="listbox"><span class="v ${val ? '' : 'ph'}">${val || ph}</span>${ic('chevron-down')}</button>`;
/** Lo mismo para varios valores: se ve solo lo elegido, cada uno con su «×». */
const fichas = (id, vals, ph, quitar) => `<div class="caja fichas ${id === 'n-col' ? 'con-t' : ''}">${id === 'n-col' ? '<div class="f-in">' : ''}${vals.map(v => `<span class="ficha">${id === 'n-col' ? `<i style="background:${fondoDe(v)}"></i>` : ''}${esc(v)}<button data-a="${quitar}" data-v="${esc(v)}" aria-label="Quitar ${esc(v)}">${ic('x')}</button></span>`).join('')}<button class="mas-f" data-a="lista" data-v="${id}" data-lista="${id}" aria-haspopup="listbox">${vals.length ? ic('plus') : ''}${ph}${vals.length || id === 'n-col' ? '' : ic('chevron-down')}</button>${id === 'n-col' ? `</div>${botonTodos(id)}` : ''}</div>`;
/** Despliega la carta completa. Está al final del campo y al lado del buscador, siempre en el mismo sitio. */
const botonTodos = (id, ab) => `<button class="todos-b" data-a="carta" data-v="${id}" aria-expanded="${!!ab}" aria-label="${ab ? 'Volver a la lista' : `Ver los ${Object.keys(HEX).length} colores`}">Todos${ic('chevron-down')}</button>`;
const puntos = (v, t = 'Más acciones') => `<button class="mas3" data-a="menu" data-v="${v}" data-lista="${v}" aria-haspopup="menu" aria-label="${t}" title="${t}">${ic('ellipsis')}</button>`;

// ---------- marco ----------
function armarMarco() {
  const men = [['store', 'Inicio'], ['compass', 'Gestión'], ['bag', 'Ventas'], ['globe', 'Web'], ['boxes', 'Inventario'], ['book', 'Catálogo'], ['cart', 'Compras'], ['users', 'Clientes']];
  $('#marco').innerHTML = `<aside class="menu" aria-hidden="true"><img src="${window.ISOTIPO || 'isotipo.png'}" alt="">${men.map(([i, t]) => `<span ${t === 'Inventario' ? 'aria-current="page"' : ''}>${ic(i)}${t}</span>`).join('')}</aside>
  <div class="dentro"><div class="arriba"><img class="iso" src="${window.ISOTIPO || 'isotipo.png'}" alt="CAYLA"><div class="falso-busca">${ic('search')}Buscar…</div><div class="der"><span class="btn" style="min-height:40px">Tienda Trujillo ${ic('chevron-down')}</span></div></div><div class="vista" id="vista"></div></div><div id="capa"></div><div id="lf"></div><div id="aviso" role="status"></div>`;
}
let rutaAntes = '';
function pintar() {
  const v = $('#vista'), r = S.ruta + S.env, sc = $$('[data-sc]').map(x => [x.dataset.sc, x.scrollTop]), y = v.scrollTop;
  v.className = 'vista' + (S.ruta === 'mesa' ? ' mesa' : ''); v.innerHTML = S.ruta === 'mesa' ? vMesa() : vPortada();
  if (r !== rutaAntes) { v.scrollTop = 0; v.classList.add('entra'); setTimeout(() => v.classList.remove('entra'), 400); } else { v.scrollTop = y; sc.forEach(([k, t]) => { const x = $(`[data-sc="${k}"]`); if (x) x.scrollTop = t; }); }
  rutaAntes = r; const h = S.ruta === 'mesa' ? '#envio-' + S.env : '#recibir'; if (location.hash !== h) try { history.pushState(null, '', h); } catch { /* relleno: en un marco sin historia se queda sin dirección */ }
}

// ---------- portada ----------
const VERBO = { falta: ['Seguir', 'seguir', ''], listo: ['Cerrar', 'hoja-cerrar', ''], vacio: ['Anular', 'anular', 'sut'], camino: ['Abrir', 'seguir', ''], cerrado: ['Ver', 'abrir', 'sut'] };
function vPortada() {
  const de = k => S.envios.filter(e => k.includes(sit(e))), falta = de(['falta']), listos = de(['listo']), h = falta[0];
  const tabs = [['falta', 'Por terminar', de(['falta', 'vacio'])], ['listo', 'Por cerrar', listos], ['camino', 'En camino', de(['camino'])], ['cerrado', 'Cerrados', de(['cerrado'])]];
  const boton = c => `<button class="btn ${h && c ? '' : 'pri'} gra ${c}" data-a="llego">${ic('package-open')}Sin aviso</button>`;
  return `<div class="cab"><div><div class="linea"><span>Tienda Trujillo</span><span>martes 29 de diciembre</span></div><h1 class="serif">Recibir mercadería</h1></div><div class="accs"><button class="btn gra" data-a="bhkm">${ic('tag')}Prendas de BHKM</button>${boton('no-cel')}</div></div>
  <div class="dos">
    <section class="placa sigue-env">${h ? `<div><span class="ojo">Sigue aquí</span><h2 class="serif">${!faltan(h) ? 'Una quedó a medio contar' : faltan(h) === 1 ? 'Falta 1 prenda' : 'Faltan ' + num(faltan(h)) + ' prendas'}</h2></div>
      <div class="perchero">${[...h.mods].sort((a, b) => a.en - b.en).slice(0, 8).map(m => `<span class="tela ${m.en ? '' : 'falta'} ${m.pid ? '' : 'sin'}">${m.pid ? tela(P(m.pid)).replace(/^<span[^>]*>|<\/span>$/g, '') : icCat(m.cat)}</span>`).join('')}${h.mods.length > 8 ? `<span class="mas">y ${h.mods.length - 8} más</span>` : ''}</div>
      <div><div class="tubo amb"><i style="width:${enSt(h) / (enSt(h) + faltan(h) || 1) * 100}%"></i></div></div>
      <div class="pie"><button class="btn pri" data-a="seguir" data-v="${h.num}">Seguir contando ${ic('arrow-right', 'va')}</button><span class="sub">${num(enSt(h))} de ${num(enSt(h) + faltan(h))} en el stock, envío del ${largo(h.dia)}</span></div>`
      : `<div><span class="ojo">Al día</span><h2 class="serif">Nada a medias</h2></div><p class="sub">Todo lo que se contó ya está en el stock.</p><div class="pie"><button class="btn" data-a="llego">${ic('package-open')}Sin aviso</button></div>`}</section>
    <section class="placa cierra">${listos.length ? `<div class="fila-n"><span class="serif num">${listos.length}</span><p>${listos.length === 1 ? 'envío ya está completo. Solo falta cerrarlo.' : 'envíos ya están completos. Solo falta cerrarlos.'}</p></div><div class="perchero hechos">${listos.slice(0, 6).map(e => `<span class="uno">${tela(P(e.mods.find(m => m.pid).pid))}<u>${ic('check')}</u></span>`).join('')}${listos.length > 6 ? `<span class="mas">y ${listos.length - 6} más</span>` : ''}</div><div class="pie"><button class="btn" data-a="hoja-varios">${ic('check')}${listos.length === 1 ? 'Cerrarlo' : 'Cerrar los ' + listos.length}</button><span class="sub">${prendas(listos.reduce((a, e) => a + enSt(e), 0))} en el stock</span></div>`
      : `<div><span class="ojo">Por cerrar</span><h2 class="serif">Ninguno</h2></div><p>Cada envío se cerró al vaciar su caja.</p>`}</section>
  </div>
  <section class="placa lista-env" id="lista-env"><div class="herr"><div class="seg" role="group" aria-label="Ver envíos">${tabs.map(([k, t, l]) => `<button data-a="tab" data-v="${k}" aria-pressed="${S.tab === k}">${t}<small>${l.length}</small></button>`).join('')}</div>
    <div class="busca-f"><label class="busca">${ic('search')}<span class="sr">Buscar envío</span><input id="q-env" placeholder="Marca, prenda o número" value="${esc(S.q)}"></label>${vBotonFiltros('filtros', S.fil.length)}</div></div>
    ${S.fil.length ? `<div class="puestos">${S.fil.map(f => `<span class="ficha">${nombreFiltro(f)}<button data-a="quita-fil" data-v="${esc(f)}" aria-label="Quitar ${nombreFiltro(f)}">${ic('x')}</button></span>`).join('')}<button class="enlace" data-a="limpia-fil">Limpiar todo</button></div>` : ''}
    <div id="filas">${vFilas()}</div>${S.tab === 'cerrado' ? `<div class="mas-abajo"><button class="enlace" data-a="hoja" data-v="recibido">Ver todo lo recibido</button></div>` : ''}</section>
  <div class="flota solo-cel">${boton('')}</div>`;
}
const vBotonFiltros = (id, n) => `<button class="red filtra" data-a="lista" data-v="${id}" data-lista="${id}" aria-haspopup="listbox" aria-label="Filtros${n ? `, ${n} puestos` : ''}" title="Filtros">${ic('sliders-horizontal')}${n ? `<u>${n}</u>` : ''}</button>`;
const CUANDO = { semana: 'Última semana', mes: 'Último mes', antes: 'Hace más de un mes' }, dias = e => { const [d, m] = e.dia.split(' '); return (m === 'dic' ? 29 - d : 59 - d); };
const nombreFiltro = f => f.startsWith('m:') ? f.slice(2) : CUANDO[f] || ESTADOS_M[f] || f;
const pasaEnvio = e => { const c = S.fil.filter(f => CUANDO[f]), m = S.fil.filter(f => f.startsWith('m:')).map(f => f.slice(2)), d = dias(e); return (!c.length || c.some(k => k === 'semana' ? d <= 7 : k === 'mes' ? d <= 30 : d > 30)) && (!m.length || marcasDe(e).some(x => m.includes(x))); };
function vFilas() {
  const g = { falta: ['falta', 'vacio'] }[S.tab] || [S.tab], q = llano(S.q);
  let l = S.envios.filter(e => g.includes(sit(e)));
  if (q) l = S.envios.filter(e => sit(e) !== 'anulado' && llano([cod(e), e.prov, e.guia, ...marcasDe(e), ...e.mods.filter(m => m.pid).map(m => P(m.pid).n)].join(' ')).includes(q));
  l = l.filter(pasaEnvio);
  if (!l.length) return `<div class="vacio">${ic(q || S.fil.length ? 'search' : 'check')}<span>${q ? 'Ningún envío con «' + esc(S.q) + '»' : S.fil.length ? 'Ningún envío con esos filtros' : 'Nada por aquí'}</span></div>`;
  const quedan = l.length - S.pag; l = l.slice(0, S.pag);
  return l.map(e => { const s = sit(e), [t, a, c] = VERBO[s], fs = e.mods.filter(m => m.pid).slice(0, 3);
    return `<div class="env" data-a="${s === 'vacio' ? '' : 'abrir'}" data-v="${e.num}"><span class="trio">${fs.length ? fs.map(m => tela(P(m.pid))).join('') : `<span class="tela hueca sin">${ic('package-open')}</span>`}</span>
    <span class="q"><b>${esc(titulo(e))}</b><small>${cod(e)}</small></span><span class="lleg"><b style="font-weight:500">${e.dia}</b><small>${e.hace}</small></span>
    <span class="av">${s === 'falta' ? `<span class="tubo amb"><i style="width:${enSt(e) / (enSt(e) + faltan(e) || 1) * 100}%"></i></span><span>${faltan(e) ? `Faltan ${num(faltan(e))} de ${num(enSt(e) + faltan(e))}` : 'Una quedó a medio contar'}</span>` : s === 'listo' ? `<span class="tubo"><i style="width:100%"></i></span><span>${prendas(enSt(e))} en el stock</span>` : s === 'vacio' ? 'Nadie contó nada' : s === 'camino' ? `Compras anotó ${prendas(faltan(e))}` : prendas(enSt(e))}</span>
    <button class="btn ac ${c}" data-a="${a}" data-v="${e.num}" aria-label="${t} ${cod(e)}">${t}</button></div>`; }).join('') + (quedan > 0 ? `<div class="mas-abajo"><button class="enlace" data-a="mas-env">Ver ${Math.min(quedan, 12)} más de ${quedan}</button></div>` : '');
}

// ---------- la mesa ----------
function vCab() {
  const e = E(), otra = e.mods.find(m => m.con && m.con !== S.quien && !m.en)?.con, ab = e.estado === 'abierto', n = pend(e).length, tot = enSt(e) + faltan(e), soloF = S.ver.f.length === 1 && S.ver.f[0] === 'falta';
  return `<button class="red" data-a="atras" aria-label="Volver">${ic('arrow-left')}</button><div class="tit"><h1 class="serif">${e.num > 55 && !MUCHO ? 'Envío de hoy' : `Envío del ${largo(e.dia).replace(/(\w{3})(\w+)$/, '$1<span class="resto">$2</span>')}`}</h1><div class="dat"><span>${cod(e)}</span>${e.prov || e.aviso ? `<span>${e.prov || 'De una compra'}</span>` : ''}${e.fardos ? `<span>${pl(e.fardos, 'fardo', 'fardos')}</span>` : ''}${e.notas.length ? `<span>${pl(e.notas.length, 'nota', 'notas')}</span>` : ''}</div></div>
    <div class="seg ancho caras solo-cel" role="group" aria-label="Ver">${[['prenda', ab ? 'Contar' : 'Resumen'], ['lista', 'Registradas']].map(([k, t]) => `<button data-a="cara" data-v="${k}" aria-pressed="${(S.cara === 'lista' || S.p?.paso === 'ver' ? 'lista' : 'prenda') === k}">${t}${k === 'lista' ? `<small>${num(enSt(e))}</small>` : ''}</button>`).join('')}</div>
    <div class="avance"><p class="cuenta"><b id="cta">${num(enSt(e))}</b> ${faltan(e) ? 'de ' + num(tot) + ' en el stock' : 'en el stock'}${n ? `<button class="chip amb" data-a="filtro" aria-pressed="${soloF}">${soloF ? 'Ver todo' : 'Faltan ' + num(faltan(e))}</button>` : e.mods.length ? `<span class="chip ver">${ic('check')}Completo</span>` : ''}</p><div class="tubo ${n ? 'amb' : ''}"><i style="width:${tot ? enSt(e) / tot * 100 : 0}%"></i></div></div>
    <div class="der"><button class="quien" data-a="lista" data-v="quien" data-lista="quien" aria-haspopup="listbox" aria-label="${S.quien} cuenta. Cambiar" title="${otra ? `${S.quien} y ${otra} cuentan` : `${S.quien} cuenta`}"><u>${S.quien[0]}</u>${otra ? `<u class="otra-p">${otra[0]}</u>` : ''}<span>${S.quien}</span></button><button class="red" data-a="menu" data-v="envio" data-lista="envio" aria-haspopup="menu" aria-label="Más acciones de este envío" title="Más acciones">${ic('ellipsis')}</button>${ab ? `<button class="btn no-cel ${n || !e.mods.length ? '' : 'pri'}" data-a="hoja-cerrar" data-v="${e.num}" ${e.mods.length ? '' : 'disabled'}>Cerrar envío</button>` : ''}</div>`;
}
const vMesa = () => `<div class="mesa-cab" id="mesa-cab">${vCab()}</div><div class="mitades" data-cara="${S.cara}"><section class="placa panel p-lista" id="p-lista" aria-label="Lo que trae el envío">${vLista()}</section><section class="placa panel p-prenda" id="p-prenda" aria-live="polite">${vPrenda()}</section></div>`;
const ESTADOS_M = { falta: 'Por terminar', dif: 'Con diferencia', dan: 'Con dañadas', nota: 'Con nota', nuevo: 'Nuevas', repo: 'Reposición' };
const ES = { falta: m => !m.en && !m.no, dif: difiere, dan: m => m.dan > 0, nota: m => m.notas.length > 0, nuevo: m => !!m.nuevo, repo: m => m.pid && !m.nuevo };
function visibles(e) {
  const v = S.ver, q = llano(v.q), est = v.f.filter(f => ES[f]), mar = v.f.filter(f => f.startsWith('m:')).map(f => f.slice(2)), cat = m => m.pid ? P(m.pid).cat : m.cat;
  const l = e.mods.filter(m => (!q || llano(m.pid ? `${P(m.pid).n} ${P(m.pid).m} ${P(m.pid).cat} ${P(m.pid).cod}` : m.cat).includes(q)) && (!est.length || est.some(f => ES[f](m))) && (!mar.length || m.pid && mar.includes(P(m.pid).m)));
  const hecho = m => +(m.en || !!m.no); l.sort((a, b) => hecho(a) - hecho(b));
  if (v.o === 'nombre') l.sort((a, b) => (m => m.pid ? P(m.pid).n : m.cat)(a).localeCompare((m => m.pid ? P(m.pid).n : m.cat)(b), 'es'));
  if (v.o === 'categoria') l.sort((a, b) => CATEGORIAS.indexOf(cat(a)) - CATEGORIAS.indexOf(cat(b)) || hecho(a) - hecho(b));
  return l;
}
function vFilaMod(m) {
  const p = m.pid && P(m.pid), dedo = !m.en && !m.no && m.dijeron && !m.n && E().estado === 'abierto' && !sinLlevar().some(x => x.mod === m.id);
  const van = sinLlevar().find(x => x.mod === m.id), sub = van ? `Contando, van ${contada(van)}` : m.no ? m.no : !p ? 'Falta decir cuál es' : m.con && m.con !== S.quien && !m.en ? `${m.con} la cuenta` : !m.en && m.n ? 'Faltan sus tallas' : p.m;
  return `<div class="mod-f ${m.id === S.tras ? 'nuevo' : ''}" ${S.p && S.p.mod === m.id ? 'aria-current="true"' : ''}><button class="mod" data-a="mod" data-v="${m.id}">${p ? tela(p) : `<span class="tela hueca sin">${icCat(m.cat)}</span>`}<span class="q"><b>${esc(p ? p.n : m.cat)}</b><small>${sub}${m.notas.length ? ic('message-square-plus') : ''}</small></span><span class="n ${difiere(m) ? 'amb' : ''}">${m.en || m.no ? m.n : m.n || m.dijeron}</span>${dedo ? '' : `<span class="es ${m.en ? '' : 'p'}">${m.en ? ic('check') : ''}</span>`}</button>${dedo ? `<button class="llegaron" data-a="llegaron" data-v="${m.id}" aria-label="Llegaron las ${m.dijeron} de ${p.n}" title="Llegaron las ${m.dijeron}">${ic('check')}</button>` : ''}${puntos('fila:' + m.id, `Más acciones de ${p ? p.n : m.cat}`)}</div>`;
}
function vLista() {
  const e = E(), n = pend(e).length, ab = e.estado === 'abierto', v = S.ver, libre = S.p && !S.p.mod && S.p.paso !== 'ver';
  return `<div class="p-cab">${ab ? `<button class="btn otra no-cel" data-a="otra" ${libre ? 'aria-current="true"' : ''}>${ic('plus')}Otra prenda</button>` : ''}
    ${e.mods.length > 5 ? `<div class="busca-f"><label class="busca chica">${ic('search')}<span class="sr">Buscar en este envío</span><input id="q-mod" placeholder="Buscar en este envío" value="${esc(v.q)}"></label>${vBotonFiltros('ver', v.f.length)}</div>` : ''}</div>
  <div class="corre" data-sc="lista" id="mods">${vMods(visibles(e))}</div>
  ${ab ? `<div class="pie-p solo-cel"><button class="btn" data-a="hoja-cerrar" data-v="${e.num}" ${e.mods.length ? '' : 'disabled'}>Cerrar envío</button><button class="btn pri" data-a="otra">${ic('plus')}Otra prenda</button></div>` : ''}`;
}
/** Lo que falta va siempre arriba y suelto; lo que ya entró se junta por categoría: la lista mide lo mismo con 14 modelos que con 200. */
/** Lo que se está contando y aún no tiene su fila en el envío. En la computadora la que se tiene en la mano ya está al lado. */
function vContando() {
  const l = sinLlevar().map((p, i) => [p, i]).filter(([p]) => !p.mod); if (!l.length) return '';
  return `<div class="contando ${l.every(([p]) => p === S.p) ? 'en-mano' : ''}"><p class="sec-t"><b>Contando</b><small>${prendas(l.reduce((s, [p]) => s + contada(p), 0))}</small></p>${l.map(([p, i]) => `<div class="mod-f" ${p === S.p ? 'aria-current="true"' : ''}><button class="mod" data-a="retoma" data-v="${i}">${p.pid && p.paso !== 'nueva' ? tela(P(p.pid)) : `<span class="tela hueca sin">${icCat(p.nueva?.cat || '')}</span>`}<span class="q"><b>${esc(nombreDe(p))}</b><small>Aún no está en el stock</small></span><span class="n">${contada(p) || ''}</span><span class="es p"></span></button></div>`).join('')}</div>`;
}
function vMods(l) {
  const e = E(), v = S.ver, busca = v.q || v.f.length;
  const van = busca ? '' : vContando();
  if (!e.mods.length) return van || `<div class="vacio"><span>Saca la primera prenda de la caja</span></div>`;
  if (!l.length) return `<div class="vacio">${ic('search')}<span>Ninguna prenda así</span><button class="enlace" data-a="limpia-ver">Ver todo</button></div>`;
  const fal = l.filter(ES.falta), ya = l.filter(m => !ES.falta(m) && !m.no), no = l.filter(m => m.no), suma = x => x.reduce((a, m) => a + (m.n || (m.en ? 0 : m.dijeron) || 0), 0), g = (t, x, dentro) => x.length ? `<p class="sec-t"><b>${t}</b><small>${prendas(suma(x))}</small></p>${dentro}` : '';
  const varias = (x, k) => x.slice(0, v.tope).map(vFilaMod).join('') + (x.length > v.tope ? `<button class="enlace mas-m" data-a="mas-mods">Ver más, quedan ${x.length - v.tope}</button>` : '');
  if (busca || v.o !== 'categoria') return van + g('Por terminar', fal, varias(fal)) + g('En el stock', ya, varias(ya)) + g('No llegaron', no, varias(no));
  const cats = CATEGORIAS.map(c => [c, ya.filter(m => P(m.pid).cat === c)]).filter(([, x]) => x.length);
  return van + g('Por terminar', fal, varias(fal)) + g('En el stock', ya, cats.map(([c, x]) => { const abre = v.ab.includes(c) || x.some(m => m.id === S.p?.mod), nueva = x.some(m => m.id === S.tras);
    return `<div class="cat ${nueva ? 'nuevo' : ''}" data-cat="${c}"><button class="cat-f" data-a="abre-cat" data-v="${c}" aria-expanded="${abre}"><span class="pila">${tela(P((x.find(m => m.id === S.tras) || x[0]).pid))}</span><span class="q"><b>${c}</b><small>${pl(x.length, 'modelo', 'modelos')}</small></span><span class="n">${num(suma(x))}</span>${ic('chevron-down')}</button>${abre ? `<div class="cat-d">${varias(x)}${e.estado === 'abierto' ? `<button class="enlace mas-m" data-a="otra-de" data-v="${c}">${ic('plus')}Otra de ${c}</button>` : ''}</div>` : ''}</div>`; }).join('')) + g('No llegaron', no, varias(no));
}
const accionesP = (nota = true) => `<span class="acc-p">${nota ? `<button class="btn sut chico no-cel" data-a="hoja" data-v="nota" aria-label="Anotar algo" title="Anotar algo">${ic('message-square-plus')}<span class="no-cel">Nota</span></button>` : ''}<button class="btn sut chico" data-a="quitar-prenda" aria-label="Quitar esta prenda del envío" title="Quitar del envío">${ic('trash-2')}<span class="no-cel">Quitar</span></button>${puntos('prenda', 'Más acciones de esta prenda')}</span>`;
/** Arriba de la prenda: qué es, con su lápiz, y lo que se puede hacer con ella. */
function vTitulo(x, m, extra = '') {
  const notas = [...(m?.notas || []), ...(S.p.mod ? [] : S.p.notas)], cambia = S.p.paso === 'cuantas';
  return `<header class="p-tit"><button class="mini-f" data-a="hoja-foto" aria-label="Cambiar la foto de ${esc(x.n)}">${tela(x)}</button><div class="quees"><h2 class="serif"><span>${esc(x.n)}</span><button class="lapiz" data-a="hoja-editar" aria-label="Editar ${esc(x.n)}" title="Editar">${ic('pencil')}</button></h2><p class="ligas"><span>${esc(x.m)}</span>${m?.nuevo || x.nueva ? `<span class="chip piz">Nueva</span>` : ''}${cambia ? `<button class="enlace" data-a="paso-cual">Es otra prenda</button>` : ''}${m?.dijeron ? `<button class="enlace" data-a="hoja" data-v="compras">Lo que anotó Compras</button>` : ''}${notas.length ? `<button class="enlace" data-a="hoja" data-v="nota">${pl(notas.length, 'nota', 'notas')}</button>` : ''}${extra}</p></div>${E().estado === 'abierto' ? accionesP() : ''}</header>`;
}
const vFotoGrande = x => `<button class="de-foto" data-a="hoja-foto" aria-label="Cambiar la foto de ${esc(x.n)}">${tela(x)}<span class="cam">${ic('camera')}<span>Cambiar foto</span></span></button>`;
function vPrenda() {
  const e = E(), p = S.p;
  if (!p) return e.estado === 'cerrado' ? vCerrado(e) : `<div class="fin"><span class="sello">${ic('check')}</span><h2 class="serif">Todo está en el stock</h2><p>${prendas(enSt(e))} de ${pl(e.mods.length, 'modelo', 'modelos')}.</p><div class="fil" style="justify-content:center"><button class="btn gra" data-a="otra">${ic('plus')}Queda otra prenda</button><button class="btn pri gra" data-a="hoja-cerrar" data-v="${e.num}">La caja quedó vacía</button></div></div>`;
  if (p.paso === 'ver') return vVer();
  return p.paso === 'cual' ? vCual() : p.paso === 'nueva' ? vNueva() : vCuantas();
}
function vCerrado(e) {
  const no = e.mods.filter(difiere), des = pend(e), dan = e.mods.filter(m => m.dan);
  return `<div class="cuerpo"><div class="fin arr"><span class="sello">${ic('check')}</span><h2 class="serif">Envío cerrado</h2><p>${prendas(enSt(e))} de ${pl(e.mods.filter(m => m.en).length, 'modelo', 'modelos')}.</p>
    <div class="fil" style="justify-content:center"><button class="btn pri gra" data-a="imprimir" data-v="${enSt(e)}">${ic('printer')}Imprimir ${pl(enSt(e), 'etiqueta', 'etiquetas')}</button><button class="btn gra" data-a="al-piso">${ic('arrow-down-to-line')}Bajar al piso</button></div></div>
    ${no.length || des.length || dan.length ? `<div class="pendientes">${no.map(m => `<div class="reng">${tela(P(m.pid))}<span>${P(m.pid).n}<small>${m.causa || m.no || 'No cuadró'}${m.causaNota ? `: «${esc(m.causaNota)}»` : ''}</small></span><b class="n amb">${m.n < m.dijeron ? '−' + (m.dijeron - m.n) : '+' + (m.n - m.dijeron)}</b></div>`).join('')}${dan.map(m => `<div class="reng">${tela(P(m.pid))}<span>${P(m.pid).n}<small>${m.arreglo ? 'Con arreglo' : 'Sin arreglo'}, aparte del stock</small></span><b class="n">${pl(m.dan, 'dañada', 'dañadas')}</b></div>`).join('')}${des.map(m => `<div class="reng">${m.pid ? tela(P(m.pid)) : `<span class="tela hueca sin">${icCat(m.cat)}</span>`}<span>${m.pid ? P(m.pid).n : m.cat}<small>${m.pid ? 'Faltan sus tallas' : 'Falta decir cuál es'}</small></span><button class="btn" style="margin-left:auto" data-a="mod" data-v="${m.id}">Hacer ahora</button></div>`).join('')}</div>` : ''}</div>
  <div class="al-stock"><button class="btn sut" data-a="hoja" data-v="etqEnvio">Elegir etiquetas</button><button class="btn sut" style="margin-left:auto" data-a="hoja" data-v="reabrir">${ic('rotate-ccw')}Reabrir</button></div>`;
}
function orden() {
  const p = S.p, q = llano(p.q), parecida = p.foto && P(p.foto), cerca = { Faldas: 'Shorts', Shorts: 'Faldas', Blusas: 'Tops', Tops: 'Polos', Polos: 'Tops', Pantalones: 'Shorts', Vestidos: 'Tops', Chalecos: 'Blusas', Carteras: '' };
  let l = todas().filter(x => !q || llano(x.n + ' ' + x.cod + ' ' + x.m + ' ' + x.cat + ' ' + x.col.map(c => c.n).join(' ')).includes(q));
  if (p.cat && !q) l = l.filter(x => x.cat === p.cat || (parecida && x.cat === cerca[p.cat]));
  const v = x => (parecida && x.id === parecida.id ? 0 : p.cat && x.cat === p.cat ? 1 : 2);
  return l.sort((a, b) => v(a) - v(b));
}
const fotoTomada = p => `<span class="tela ${p.flash ? 'flash' : ''}"><img src="${foto(P(p.foto).foto)}" alt="La foto que tomaste"></span><button class="btn sut" data-a="foto">${ic('camera')}Otra foto</button>`;
function vCual() {
  const p = S.p, e = E(), l = orden(), duelo = p.foto && !p.q, x = duelo && l[0];
  const t = p.meta ? `${num(p.meta)} ${(p.cat || 'prendas').toLowerCase()}. ¿Cuál es?` : e.mods.length ? '¿Qué más hay en la caja?' : '¿Qué hay en la caja?';
  return `<header class="p-tit"><div class="quees"><h2 class="serif"><span>${t}</span></h2></div>${p.mod ? accionesP() : ''}</header><div class="cuerpo" data-sc="cual">
    <div class="busca-c">${duelo ? '' : `<button class="btn pri" data-a="foto">${ic('camera')}Tomar foto</button>`}<label class="busca">${ic('search')}<span class="sr">Buscar prenda</span><input id="q-pren" placeholder="Nombre, color o escanea la etiqueta" value="${esc(p.q)}" autocomplete="off"></label>${elige('cat', p.cat ? `${icCat(p.cat)}${p.cat}` : '', 'Todas las categorías', 'pildora')}</div>
    ${duelo ? `<div class="duelo"><figure><span class="tela ${p.flash ? 'flash' : ''}"><img src="${foto(P(p.foto).foto)}" alt="La foto que tomaste"></span><figcaption>Tu foto <button class="enlace" data-a="foto">Otra</button></figcaption></figure><figure><span class="tela gana">${tela(x)}</span><figcaption>En el catálogo</figcaption></figure>
      <div class="d-t"><h3 class="serif">${esc(x.n)}</h3><p class="sub">${esc(x.m)}, ${pl(x.col.length, 'color', 'colores')}</p><button class="btn pri gra si" data-a="elegir" data-v="${x.id}">Sí, es esta</button><button class="btn sut" data-a="es-nueva">No, es nueva</button></div></div><p class="tit-g">Otras parecidas</p>` : ''}
    <div class="galeria" id="gal">${vGal(duelo ? l.slice(1) : l)}</div></div>
  <div class="al-stock"><button class="btn sut" data-a="sin-id">${p.meta ? 'Dejar para después' : 'Contar sin decir cuál'}</button>${duelo ? '' : `<button class="btn" style="margin-left:auto" data-a="es-nueva">${ic('plus')}Es nueva</button>`}</div>`;
}
const vGal = l => l.slice(0, 40).map(x => `<button class="pren" data-a="elegir" data-v="${x.id}">${tela(x)}<b>${esc(x.n)}</b><small>${x.m}</small><span class="pts">${x.col.slice(0, 7).map(c => `<i style="background:${S.mez[c.n] ? fondoDe(c.n) : c.x}" title="${c.n}"></i>`).join('')}</span></button>`).join('') || `<p class="sub" style="grid-column:1/-1;padding:18px 0">No está en el catálogo. Créala con «Es nueva».</p>`;
function vCuantas() {
  const p = S.p, x = P(p.pid), m = actual(), otra = m?.con && m.con !== S.quien ? m.con : '';
  return `${vTitulo(x, m)}<div class="cuerpo" data-sc="cuantas">${otra ? `<div class="ocupada"><u>${otra[0]}</u><span>${otra} la está contando ahora</span><button class="btn" data-a="sigo-yo">Seguir yo</button></div>` : ''}<div class="cuantas ${p.tallas.length > 4 ? 'densa' : ''}"><div class="izq">${vFotoGrande(x)}</div>
    <div class="cta-z"><div class="total" id="total">${vTotal()}</div><div class="tablero ${p.modoDan ? 'modo-dan' : ''}" id="tablero" style="--n:${p.tallas.length};--col:${Math.min(p.tallas.length, 4)}">${vTablero()}</div>
    ${p.modoDan ? `<div class="aviso">${ic('triangle-alert')}<span>Toca la talla que llegó dañada. No entra al stock.</span><div class="seg" role="group" aria-label="¿Tiene arreglo?"><button data-a="arreglo" data-v="1" aria-pressed="${p.arreglo}">Tiene arreglo</button><button data-a="arreglo" data-v="" aria-pressed="${!p.arreglo}">No tiene</button></div></div>` : ''}
    <div class="herr-t">${vOtros()}<span class="ht-d"><button class="btn" data-a="lista" data-v="tallas" data-lista="tallas" aria-haspopup="listbox">${ic('ruler')}Tallas</button><button class="btn" data-a="dan" aria-pressed="${p.modoDan}">${ic('triangle-alert')}Dañada</button><button class="btn sut" id="deshace" aria-label="Deshacer el último toque" title="Deshacer" data-a="deshacer-toque" ${p.hist.length ? '' : 'disabled'}>${ic('undo-2')}</button></span></div></div></div></div>
  <div class="al-stock" id="pie">${vPie()}</div>`;
}
/** Los colores del modelo que no salieron de esta caja esperan aquí, chicos: el tablero solo crece con lo que llegó. */
function vOtros() {
  const p = S.p, x = P(p.pid), l = x.col.filter(c => !p.cols.includes(c.n));
  return `<span class="otros-c">${l.slice(0, 5).map(c => `<button data-a="suma-color" data-v="${c.n}" aria-label="Llegó en ${c.n}" title="Llegó en ${c.n}">${tela({ ...x, col: [c] }, c.n)}</button>`).join('')}<button class="btn" data-a="lista" data-v="colores" data-lista="colores" aria-haspopup="listbox">${ic('plus')}${l.length > 5 ? `Color, ${l.length - 5} más` : 'Color'}</button></span>`;
}
function vTotal() {
  const p = S.p, n = totP(), d = n - p.meta;
  return `<strong class="serif" id="tot">${n}</strong><div class="tt"><p>${n === 1 ? 'prenda' : 'prendas'}${p.meta ? ` de ${p.meta}` : ''}</p>${p.meta && n ? (d === 0 ? `<span class="chip ver">${ic('check')}Cuadra</span>` : `<span class="chip amb">${d < 0 ? 'Faltan ' + -d : 'Sobran ' + d}</span>`) : ''}</div>
  <div class="seg" role="group" aria-label="Cada toque suma">${[-1, 1, 6, 12].map(k => `<button ${k < 0 ? 'class="m1"' : ''} data-a="de" data-v="${k}" aria-pressed="${p.de === k}" ${k < 0 ? 'aria-label="Quitar de a 1"' : ''}>${k < 0 ? '−1' : '+' + k}</button>`).join('')}</div>`;
}
const colorDe = (p, n) => P(p.pid).col.find(c => c.n === n) || { n, f: '', x: hexDe(n) };
function vTablero() {
  const p = S.p, x = P(p.pid);
  return `<span class="esq"></span>${p.tallas.map(t => `<span class="th">${t}<button class="fuera" data-a="quitar-talla" data-v="${t}" aria-label="Quitar la talla ${t}" title="Quitar la talla ${t}">${ic('x')}</button></span>`).join('')}<span class="th tt-c">Total</span>` + p.cols.map(c => { const k = colorDe(p, c), n = p.tallas.reduce((a, t) => a + (p.cant[c + '|' + t] || 0), 0);
    return `<div class="fila"><div class="rh"><button class="de-color" data-a="hoja-foto" data-v="${c}" aria-label="Cambiar la foto de ${c}" title="Foto de ${c}">${tela({ ...x, col: [k] }, c)}</button><b>${c}</b><button class="fuera" data-a="quitar-color" data-v="${c}" aria-label="Quitar ${c}" title="Quitar ${c}">${ic('x')}</button></div>${p.tallas.map(t => vCelda(c, t)).join('')}<span class="ft" data-fila="${c}">${n || ''}</span></div>`; }).join('');
}
/** Una talla: el número se escribe y a los lados se quita o se suma. El «+» no se mueve de sitio, así se puede tocar seguido. */
function vCelda(c, t) {
  const p = S.p, k = c + '|' + t, n = p.cant[k] || 0, d = p.dan[k] || 0, rot = d ? `<span class="rot">${d}</span>` : '', de = p.de;
  if (p.modoDan) return `<div class="celda toca" data-k="${k}" ${n ? `data-n="${n}"` : ''}><button class="mas" data-a="tocar-dan" data-v="${k}" aria-label="${c}, talla ${t}: ${n}, dañadas ${d}">${n ? `<span>${n}</span>` : ''}</button><span class="tl">${t}</span>${rot}</div>`;
  return `<div class="celda" data-k="${k}" ${n ? `data-n="${n}"` : ''}><div class="ce"><button class="menos" tabindex="-1" data-a="quitar" data-v="${k}" aria-label="Quitar 1 de ${c} ${t}">${ic('minus')}</button><label class="num"><span class="tl">${t}</span><input data-cant="${k}" value="${n || ''}" placeholder="0" inputmode="numeric" enterkeyhint="next" maxlength="3" autocomplete="off" aria-label="${c}, talla ${t}"></label><button class="mas" tabindex="-1" data-a="tocar" data-v="${k}" aria-label="${de < 0 ? 'Quitar 1' : 'Sumar ' + de}: ${c} ${t}">${de === 1 ? ic('plus') : de < 0 ? ic('minus') : '+' + de}</button></div>${rot}</div>`;
}
// ---------- costo y precio: se escriben siempre ----------
/** Un costo muy lejos del último se pregunta antes de entrar: casi siempre es un dedo de más. */
const costoRaro = (c, x) => x.c > 0 && c > 0 && !x.nueva && (c > x.c * 1.35 || c < x.c * .65);
const varios = p => Object.keys(p.por).length > 0;
/** Lo que falta para llevarlas al stock, en orden. Vacío: listo. */
function faltaPie() { const p = S.p; return !totP() ? 'n' : varios(p) ? '' : !(+p.c > 0) ? 'c' : costoRaro(+p.c, P(p.pid)) && p.si !== +p.c ? 'raro' : !(+p.p > 0) ? 'p' : ''; }
const verboLlevar = () => { const n = totP(), d = totD(), f = faltaPie(); return { n: 'Cuenta las tallas', c: 'Falta el costo', raro: 'Revisa el costo', p: 'Falta el precio' }[f] || (n === d ? `Guardar ${pl(d, 'dañada', 'dañadas')}` : `Llevar ${n - d} al stock`); };
/** Lo último, al lado y nunca ya escrito: 1 de cada 4 modelos que se vuelven a comprar cambia de costo. */
const ultCosto = x => x.nueva || !(x.c > 0) ? '' : x.dia ? `La última vez ${sol(x.c)}<span class="ancho-s">, ${x.dia}</span>` : `En su ficha cuesta ${sol(x.c)}`;
const cambiaPrecio = () => { const p = S.p, x = P(p.pid); return !x.nueva && +p.p > 0 && +p.p !== x.p; };
const ultPrecio = x => x.nueva || !(x.p > 0) ? '' : cambiaPrecio() ? `<span class="ancho-s">Antes ${sol(x.p)}. </span>Vale en <button class="enlace" data-a="lista" data-v="alc" data-lista="alc" aria-haspopup="listbox">${S.p.alc === 'sede' ? 'solo Trujillo' : 'todas las tiendas'}${ic('chevron-down')}</button>` : `Hoy se vende a ${sol(x.p)}`;
const cajaPlata = (k, dato, val, ult, ph = ' ') => `<div class="caja"><span>S/</span><input data-${dato}="${k}" inputmode="decimal" enterkeyhint="next" autocomplete="off" value="${esc(val)}" placeholder="${ph}" aria-label="${k === 'c' ? 'Costo' : 'Precio de venta'}">${ult > 0 ? `<button class="igual" data-a="igual" data-v="${k}">${k === 'c' ? 'Costó igual' : 'Queda igual'}</button>` : ''}</div>`;
const rango = k => { const l = Object.values(S.p.por).map(v => +v[k]), a = Math.min(...l), b = Math.max(...l); return a === b ? sol(a) : `${sol(a)} a ${b.toFixed(2)}`; };
function vPie() {
  const p = S.p, x = P(p.pid), f = faltaPie(), v = varios(p), sg = k => f === k || (k === 'c' && f === 'raro') ? 'sg' : '';
  const campo = (k, t, ult, val) => `<div class="campo ${sg(k)}" data-c="${k}">${lab(t)}${v ? `<button class="caja elige" data-a="hoja-precio"><span class="v">${rango(k)}</span>${ic('pencil')}</button>` : cajaPlata(k, 'd', p[k], x.nueva ? 0 : x[k])}<small class="ult" id="ult-${k}">${v ? `Distinto por ${p.modoP}` : ult}</small></div>`;
  return `<div id="raro">${f === 'raro' ? vRaro(+p.c, x) : ''}</div><div class="dinero">${campo('c', 'Costo', ultCosto(x))}${campo('p', 'Precio de venta', ultPrecio(x))}${v ? '' : `<button class="btn sut chico por-b" data-a="hoja-precio">${ic('sliders-horizontal')}<span>Distinto por<br>color o talla</span></button>`}</div>
  <div class="pie-d"><button class="inter" role="switch" aria-checked="${S.etq}" data-a="etq" aria-label="Imprimir etiquetas"><i></i><span>${ic('printer', 'solo-cel')} Etiquetas</span></button>
  <button class="btn pri gra" id="llevar" data-a="llevar" ${f ? 'disabled' : ''}>${verboLlevar()}</button></div>`;
}
/** Sin volver a dibujar las cajas: la persona está escribiendo. */
function refrescarPie() {
  const p = S.p, x = P(p.pid), f = faltaPie(), b = $('#llevar'); $$('#pie .campo').forEach(c => c.classList.toggle('sg', c.dataset.c === f || (f === 'raro' && c.dataset.c === 'c')));
  b.disabled = !!f; b.textContent = verboLlevar(); $('#ult-p').innerHTML = ultPrecio(x); clearTimeout(refrescarPie.t);
  if (f !== 'raro') $('#raro').innerHTML = ''; else refrescarPie.t = setTimeout(() => { if (S.p === p && faltaPie() === 'raro' && $('#raro')) $('#raro').innerHTML = vRaro(+p.c, x); }, 600);
}
function vVer() {
  const m = actual(), x = P(m.pid), cerrado = E().estado === 'cerrado', cs = [...new Set(Object.keys(m.cant).map(k => k.split('|')[0]))], usa = [...new Set(Object.keys(m.cant).map(k => k.split('|')[1]))], ts = x.t.filter(t => usa.includes(t)).concat(usa.filter(t => !x.t.includes(t)));
  if (m.no) return `${vTitulo(x, m)}<div class="cuerpo"><div class="cuantas"><div class="izq">${vFotoGrande(x)}</div><div class="total"><strong class="serif">0</strong><p>de ${m.dijeron}</p><span class="chip amb">${m.no}</span></div></div></div><div class="al-stock"><button class="btn" style="margin-left:auto" data-a="si-llego" data-v="${m.id}">Sí llegó, contarla</button></div>`;
  return `${vTitulo(x, m)}<div class="cuerpo" data-sc="ver"><div class="cuantas ${ts.length > 6 ? 'densa' : ''}"><div class="izq">${vFotoGrande(x)}</div><div class="cta-z"><div class="total"><strong class="serif">${m.n}</strong><p>${m.n === 1 ? 'prenda' : 'prendas'}</p><span class="chip ver">${ic('check')}En el stock</span>${m.dan ? `<span class="chip roj">${m.dan === 1 ? '1 dañada aparte' : m.dan + ' dañadas aparte'}</span>` : ''}<span class="cuando">${m.hoy ? 'Hoy' : 'El ' + largo(E().dia)}, ${m.por || 'Lucía'}</span></div>
  <div class="tablero leer" style="--n:${ts.length};--col:${Math.min(ts.length, 4)}"><span class="esq"></span>${ts.map(t => `<span class="th">${t}</span>`).join('')}<span class="th tt-c">Total</span>${cs.map(c => `<div class="fila"><div class="rh">${tela({ ...x, col: [x.col.find(k => k.n === c) || { n: c, x: hexDe(c) }] }, c)}<b>${c}</b></div>${ts.map(t => `<div class="celda"><span class="mas">${m.cant[c + '|' + t] || '—'}</span><span class="tl">${t}</span></div>`).join('')}<span class="ft">${ts.reduce((a, t) => a + (m.cant[c + '|' + t] || 0), 0)}</span></div>`).join('')}</div></div></div></div>
  <div class="al-stock vista-p"><button class="btn" data-a="imprimir" data-v="${m.n}">${ic('printer')}Imprimir ${m.n}</button><button class="btn sut" data-a="hoja" data-v="etqPrenda"><span class="no-cel">Elegir etiquetas</span><span class="solo-cel">Etiquetas</span></button>${cerrado ? '' : `<button class="btn" style="margin-left:auto" data-a="hoja" data-v="corregir">Corregir</button>`}</div>`;
}

// ---------- prenda nueva ----------
const EJ = { Blusas: 'Blusa Lucía', Tops: 'Top Alba', Polos: 'Polo Mar', Pantalones: 'Pantalón Inés', Faldas: 'Falda Emma', Shorts: 'Short Playa', Vestidos: 'Vestido Aurora', Chalecos: 'Chaleco Roma', Carteras: 'Cartera Luna' };
const EJ_D = { Carteras: 'Correa larga, con cierre', Pantalones: 'Tiro alto, bota recta', Faldas: 'Midi, con abertura', Shorts: 'Tiro alto, con bolsillos', Vestidos: 'Midi, espalda abierta' };
const TEMPORADAS = ['Verano', 'Otoño', 'Invierno', 'Primavera', 'Primavera-Verano', 'Otoño-Invierno', 'Clásico, todo el año', 'Clásico, invierno', 'Clásico, verano'], ETIQUETAS = ['Nueva colección', 'Básico', 'Oficina', 'Fiesta', 'Día de la madre', 'Navidad', 'Liquidar'];
const TEJIDOS = ['Algodón', 'Denim', 'Drill', 'Gasa', 'Lino', 'Punto', 'Rib', 'Satén', 'Seda', 'Cuerina', 'Poliéster', 'Viscosa'], PATRONES = ['Liso', 'Animal print', 'Bordado', 'Cuadros', 'Estampado', 'Flores', 'Lunares', 'Rayas'];
const sugerido = c => c > 0 ? Math.max(9.9, Math.ceil(c * 2.3 / 5) * 5 - .1) : 0;
const faltaEn = n => !S.p.foto && !n.sinFoto ? 'foto' : !n.cat ? 'cat' : !n.m ? 'm' : !n.n.trim() ? 'n' : !(+n.c > 0) ? 'c' : !(+n.p > 0) ? 'p' : !n.cols.length ? 'col' : !n.t.length ? 't' : '';
const lab = (t, sg = true) => `<span>${t}${sg ? '<em>Sigue</em>' : ''}</span>`;
const parecidaA = n => n.trim().length > 3 && todas().find(x => llano(x.n).startsWith(llano(n)));
/** «Más datos», plegado: lo mismo al crear y al editar. `d` es de dónde se leen. */
const vMasDatos = (d, pre, abierto) => `<button class="plegar" data-a="${pre}-mas" aria-expanded="${!!abierto}">Más datos<small>${dicha([d.tej, d.pat, d.tem, ...(d.etq || []), d.det].filter(Boolean)) || 'Tejido, temporada, etiquetas'}</small>${ic('chevron-down')}</button>
  ${abierto ? `<div class="par"><div class="campo">${lab('Tejido', false)}${elige(pre + '-tej', d.tej, 'De qué tela es')}</div><div class="campo">${lab('Patrón', false)}${elige(pre + '-pat', d.pat, 'Liso')}</div></div><div class="campo">${lab('Temporada', false)}${elige(pre + '-tem', d.tem, 'La de su categoría')}</div><div class="campo">${lab('Etiquetas', false)}${fichas(pre + '-etq', d.etq || [], d.etq?.length ? 'Otra' : 'Agregar etiqueta', pre + '-etq-x')}</div><div class="campo">${lab('Detalle', false)}<label class="caja"><input data-${pre}="det" value="${esc(d.det)}" placeholder="Ej. ${EJ_D[d.cat] || 'Manga corta, cuello en V'}" aria-label="Detalle"></label></div>` : ''}`;
function vNueva() {
  const p = S.p, n = p.nueva, f = faltaEn(n), sg = k => f === k ? 'sg' : '', ya = parecidaA(n.n), s = sugerido(+n.c), ult = ultima(), de = n.de && P(n.de);
  return `<header class="p-tit"><div class="quees"><h2 class="serif"><span>Prenda nueva</span></h2></div>${ult ? `<span class="acc-p"><button class="btn sut chico" data-a="n-igual" title="Copia su categoría, marca y tallas">${ic('repeat')}<span>Igual que ${esc(ult.n)}</span></button></span>` : ''}</header><div class="cuerpo" data-sc="nueva"><div class="nueva"><div class="izq campo ${sg('foto')}" data-c="foto">${lab('Foto')}${p.foto ? fotoTomada(p) : `<button class="camara" data-a="foto">${ic('camera')}Tomar foto</button><button class="enlace" data-a="n-sinfoto">Sin foto por ahora</button>`}</div>
  <div class="campos"><div class="par"><div class="campo ${sg('cat')}" data-c="cat">${lab('Categoría')}${elige('n-cat', n.cat ? icCat(n.cat) + n.cat : '', 'Elige la categoría')}</div><div class="campo ${sg('m')}" data-c="m">${lab('Marca')}${elige('n-m', esc(n.m), 'Elige la marca')}</div></div>
    <div class="campo ${sg('n')}" data-c="n">${lab('Nombre')}<label class="caja"><span class="sr">Nombre</span><input data-n="n" value="${esc(n.n)}" placeholder="Ej. ${EJ[n.cat] || 'Blusa Lucía'}" autocomplete="off"></label><div id="ya-existe">${ya ? vExiste(ya) : ''}</div></div>
    <div class="par"><div class="campo ${sg('c')}" data-c="c">${lab('Costo')}${cajaPlata('c', 'n', n.c, de?.c, '0.00')}${de ? `<small class="ult">${esc(de.n)}, ${sol(de.c)}</small>` : ''}</div><div class="campo ${sg('p')}" data-c="p">${lab('Precio de venta')}${cajaPlata('p', 'n', n.p, de?.p, s ? s.toFixed(2) : '0.00')}${de ? `<small class="ult">${esc(de.n)}, ${sol(de.p)}</small>` : ''}<button class="enlace" id="sug" data-a="n-sug" ${s ? '' : 'hidden'}>Usar el sugerido, ${sol(s)}</button></div></div>
    <div class="campo ${sg('col')}" data-c="col">${lab('Colores que llegaron')}${fichas('n-col', n.cols, n.cols.length ? 'Color' : 'Elige los colores', 'n-col')}</div>
    <div class="campo ${sg('t')}" data-c="t">${lab('Tallas')}${fichas('n-t', n.t, n.t.length ? 'Talla' : 'Elige las tallas', 'n-t')}</div>
    ${vMasDatos(n, 'n', n.mas)}</div></div></div>
  <div class="al-stock"><button class="btn sut" data-a="volver-cual">${ic('arrow-left')}Buscar</button><button class="btn pri gra" id="crear" data-a="crear" ${f ? 'disabled' : ''}>Crear y contar</button></div>`;
}
const ultima = () => { const m = E().mods.find(k => k.en && k.pid && k.id !== S.p?.mod); return m && P(m.pid); };
const vExiste = x => `<button class="existe" data-a="elegir" data-v="${x.id}">${tela(x)}<span>Ya existe <b>${esc(x.n)}</b>. ¿Es esta?</span>${ic('arrow-right')}</button>`;
function refrescarNueva() { // sin volver a dibujar: la persona está escribiendo
  const n = S.p.nueva, f = faltaEn(n); $$('.p-prenda .campo[data-c]').forEach(c => c.classList.toggle('sg', c.dataset.c === f)); $('#crear').disabled = !!f;
  const ya = parecidaA(n.n); $('#ya-existe').innerHTML = ya ? vExiste(ya) : '';
  const s = sugerido(+n.c), b = $('#sug'); b.hidden = !s; b.textContent = 'Usar el sugerido, ' + sol(s);
}
