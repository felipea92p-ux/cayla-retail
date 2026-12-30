// Maqueta navegable de Mis compras con el estilo de Recibir: estado y pantallas. Las listas, menús, hojas y acciones viven en `funciones.js`.
// Nada se guarda: al recargar vuelve a empezar.
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n).toLocaleString('en-US'), dos = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), sol = n => 'S/\u00a0' + dos(n);
const pl = (n, uno, varios) => num(n) + ' ' + (n === 1 ? uno : varios), prendas = n => pl(n, 'prenda', 'prendas');
const dicha = l => new Intl.ListFormat('es').format(l), llano = t => String(t ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const suma = (l, f) => l.reduce((a, x) => a + f(x), 0), red = n => Math.round(n * 100) / 100, st4 = n => String(n).padStart(4, '0');
Object.assign(ICONOS, {
  store: '<path d="M3 9l1.5-6h15L21 9"/><path d="M4 9v11a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M9 21v-6h6v6"/>',
  compass: '<circle cx="12" cy="12" r="10"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/>', bag: '<path d="M5 7h14l1 14H4z"/><path d="M8 7a4 4 0 0 1 8 0"/>', globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20"/>',
  boxes: '<path d="M7 12 3 14.2v4.6L7 21l4-2.2v-4.6zM17 12l-4 2.2v4.6l4 2.2 4-2.2v-4.6zM12 3 8 5.2v4.6L12 12l4-2.2V5.2z"/>', book: '<path d="M12 7v14M3 5h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6v14h-6a3 3 0 0 0-3 2 3 3 0 0 0-3-2H3z"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L22 7H6"/>', users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/>', taxi: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><path d="M9 17h6M3 12h18M10 7V4h4v3"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/>',
  cargador: '<path d="M4 3v15a2 2 0 0 0 2 2h14"/><rect x="8" y="9" width="10" height="8" rx="1"/><path d="M8 5h7v4"/>', comida: '<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M19 14V3c-3 1-4 4-4 7v4zm0 0v7"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  whats: '<path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.300z"/><path d="M9 9.500c0 3 2.500 5.500 5.500 5.500l1-1.500-2-1-1 .8a5 5 0 0 1-2-2l.8-1-1-2z"/>', help: '<path d="M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400"/><path d="M12 18h.01"/>', hand: '<path d="M12 5v14M6 13l6 6 6-6"/>',
});
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ''}</svg>`;

// ---------- estado ----------
let S, idm = 0, MUCHO = false;
const nuevaF = x => ({ id: null, ya: null, foto: false, marca: '', prov: '', total: '', prendas: '', medio: null, pagado: null, bolsas: [{ t: S?.ult || 'Trujillo', st: '' }], papel: null, dia: 'Hoy', nro: '', mas: false, ...x });
const conId = l => l.map(m => ({ id: 'm' + ++idm, ...m }));
function nacer(quien = 'Lucía', caso = '') {
  const base = quien === 'Lucía' ? RONDA_11() : quien === 'Rosa' ? RONDA_ROSA() : { ronda: null, movs: [] };
  S = { ruta: 'portada', quien, tab: base.ronda ? 'ronda' : 'envios', q: '', fil: [], pag: 12, tiendas: TIENDAS.slice(), marcas: MARCAS.slice(), ronda: base.ronda, movs: conId(base.movs), envios: quien === 'Lucía' ? ENVIOS() : [], rondas: quien === 'Lucía' ? RONDAS() : [], def: quien === 'Lucía' ? POR_DEFINIR() : [], queda: 0, entre: [], atras: [], ultSt: 0, pleg: [], junta: [], primera: false, ver: { q: '', f: [], ab: [], tope: 20 }, cara: 'anotar', sel: null, f: null, hoja: null, tras: null, ult: 'Trujillo' };
  if (MUCHO && quien === 'Lucía') muchas();
  if (caso === 'sin') { [['Trujillo', 2], ['Arequipa', 1], ['Lima', 1]].forEach(([t, fardos], i) => { const b = S.movs.flatMap(m => m.bolsas || []).filter(x => x.t === t && !x.env); b.forEach(x => x.env = 121 + i); S.envios.unshift({ num: 121 + i, t, pr: suma(b, x => x.pr), fardos, sale: 'hoy', hora: '18:20', est: 'camino', ronda: 11, st: b.map(x => x.st) }); }); S.rondas.unshift({ num: 11, dias: 'Del 28 al 29 de diciembre', compras: 8, pr: 119, tenia: 200, dieron: 3500, gastos: 55, compro: 3068, cierre: ['queda', 577], rev: true, envs: [118, 119, 120, 121, 122, 123], hoy: true, movs: S.movs, ronda: S.ronda }); S.queda = 577; S.ronda = null; S.movs = []; S.tab = 'envios'; }
  if (caso === 'primera') Object.assign(S, { ronda: null, movs: [], envios: [], rondas: [], def: [], queda: 0, primera: true, tab: 'envios' });
}
/** «Mucho volumen»: los mismos dibujos con 9 tiendas, 68 marcas, 96 compras en 5 días, 64 envíos y 40 rondas. */
function muchas() {
  S.tiendas.push(...OTRAS_TIENDAS); S.marcas.push(...MAS_MARCAS.map((n, i) => ({ n, pr: [MARCAS[i % 14].pr[0]] })));
  const l = [], ds = ['vie 25', 'sáb 26', 'dom 27']; [...S.envios, ...S.movs.flatMap(m => m.bolsas || [])].forEach(x => { if (x.num > 117) x.num += 9; if (x.env > 117) x.env += 9; });
  for (let i = 0; i < 88; i++) { const m = S.marcas[(i * 7) % S.marcas.length], pr = 6 + i * 5 % 22, t = pr * (24 + i % 13), a = S.tiendas[i * 5 % 9]; l.push(compra(`${String(9 + (i % 29) / 3 | 0).padStart(2, '0')}:${String(i * 17 % 60).padStart(2, '0')}`, ds[i / 30 | 0], m.n, m.pr[0], t, pr, ['yape', 'efectivo', 'transferencia'][i % 3], t, ['nota', 'boleta', 'factura', 'sin'][i % 4], [[a, 300 + i, pr, t, i < 64 ? 118 + i * 5 % 9 : null]], { rev: i < 40 })); }
  for (let i = 0; i < 5; i++) l.push({ tipo: 'plata', hora: `0${8 + (i / 3 | 0)}:${15 + i * 9}`, dia: 'sáb 26', forma: 'transferencia', banco: 'BCP', monto: 14000, ok: true, foto: true });
  l.sort((a, b) => ds.indexOf(a.dia) - ds.indexOf(b.dia) || a.hora.localeCompare(b.hora)); S.movs = [...conId(l), ...S.movs]; S.pleg = ds.slice();
  const de = S.envios.findIndex(e => e.num < 118); S.envios.splice(de < 0 ? S.envios.length : de, 0, ...S.tiendas.map((t, k) => { const b = l.filter(m => m.tipo === 'compra').flatMap(c => c.bolsas).filter(x => x.env === 118 + k), pr = suma(b, x => x.pr); return { num: 118 + k, t, pr, fardos: 1 + k % 4, sale: '27 dic', hora: '18:00', est: 'recibido', cont: pr, ronda: 11, llega: '28 dic', st: b.map(x => x.st) }; }).reverse());
  for (let i = 0; i < 57; i++) S.envios.push({ num: 100 - i, t: S.tiendas[i * 4 % 9], pr: 12 + i * 7 % 60, fardos: 1 + i % 4, sale: `${27 - i % 26} nov`, hora: '17:00', est: 'recibido', cont: 12 + i * 7 % 60, ronda: 8 - (i / 9 | 0), llega: `${28 - i % 26} nov`, st: [200 - i] });
  for (let i = 0; i < 36; i++) S.rondas.push({ num: 60 - i, dias: `Del ${1 + i % 24} al ${3 + i % 24} de ${['noviembre', 'octubre', 'setiembre'][i / 12 | 0]}`, compras: 6 + i % 9, pr: 40 + i * 11 % 90, tenia: 0, dieron: 2800, gastos: 30, compro: 2700, cierre: ['queda', 70], envs: [] });
  S.ronda.abrio = 'viernes 25 de diciembre'; S.ronda.num += 40; S.rondas.forEach((r, i) => r.num = 50 - i); S.envios.forEach(e => e.ronda += 40);
}
const cod = n => 'ENV-' + String(n).padStart(6, '0'), rc = n => 'RC-' + String(n).padStart(6, '0'), envio = n => S.envios.find(e => e.num === n);
const compras = () => S.movs.filter(m => m.tipo === 'compra'), mov = id => S.movs.find(m => m.id === id);
/** Las bolsas que lleva un envío, con su compra. `S.atras`: las de una ronda ya cerrada cuyo envío se anuló y que hay que mandar otra vez. */
const deAntes = () => S.rondas.flatMap(r => r.movs || []).filter(m => m.tipo === 'compra'), bolsasDe = e => { const l = [...[...compras(), ...deAntes()].flatMap(c => c.bolsas.map(b => ({ ...b, c }))), ...S.atras].filter(b => b.env === e.num); return l.length ? l : (e.l || []).map(([marca, prov, st, pr]) => ({ t: e.t, st, pr, c: { marca, prov } })); };
const ORDEN = ['vie 25', 'sáb 26', 'dom 27', LUN, MAR], DIA_ES = { 'vie 25': 'Viernes 25', 'sáb 26': 'Sábado 26', 'dom 27': 'Domingo 27', [LUN]: 'Ayer, lunes 28', [MAR]: 'Hoy' }, diaDe = t => ORDEN.find(d => DIA_ES[d] === t) || MAR;
const ordenar = () => S.movs.sort((a, b) => ORDEN.indexOf(a.dia) - ORDEN.indexOf(b.dia) || a.hora.localeCompare(b.hora));
const faltaBolsa = c => c.bolsas.filter(b => !b.env), porMandar = () => [...[...compras(), ...deAntes()].flatMap(c => faltaBolsa(c).map(b => ({ ...b, c }))), ...S.atras.filter(b => !b.env)].sort((a, b) => a.st - b.st), pend = l => suma(l, b => b.pr);
const plata = () => { const de = t => (S.ronda ? S.movs : S.entre).filter(m => m.tipo === t), antes = suma(de('plata').filter(m => m.forma === 'antes'), m => m.monto), dieron = suma(de('plata'), m => m.monto) - antes, compro = suma(de('compra'), m => m.pagado), otros = suma(de('gasto'), m => m.monto), tenia = (S.ronda ? S.ronda.tenia : S.queda) + antes; return { tenia, dieron, compro, otros, hay: red(tenia + dieron - compro - otros), conf: suma(de('plata').filter(m => !m.ok), m => m.monto) }; };
const porTienda = l => S.tiendas.map(t => [t, l.filter(b => b.t === t)]).filter(([, x]) => x.length);
const mia = () => S.quien === 'Lucía';
/** Al anotar por otra persona la pantalla habla de ella («Le queda»), no de ti («Te queda»). */
const vos = (tuya, suya) => mia() ? tuya : suya;

// ---------- piezas ----------
const elige = (id, val, ph, cls = '') => `<button class="caja elige ${cls}" data-a="lista" data-v="${esc(id)}" data-lista="${esc(id)}" aria-haspopup="listbox"><span class="v ${val ? '' : 'ph'}">${val || ph}</span>${ic('chevron-down')}</button>`;
const puntos = (v, t = 'Más acciones') => `<button class="mas3" data-a="menu" data-v="${v}" data-lista="${v}" aria-haspopup="menu" aria-label="${t}" title="${t}">${ic('ellipsis')}</button>`;
const lab = (t, sg = true) => `<span>${t}${sg ? '<em>Sigue</em>' : ''}</span>`;
const seg = (a, ops, val, t, cls = '') => `<div class="seg ancho ${cls}" role="group" aria-label="${t}">${ops.map(([k, n]) => `<button data-a="${a}" data-v="${k}" aria-pressed="${val === k}">${n}</button>`).join('')}</div>`;
const vBotonFiltros = (id, n) => `<button class="red filtra" data-a="lista" data-v="${id}" data-lista="${id}" aria-haspopup="listbox" aria-label="Filtros${n ? `, ${n} puestos` : ''}" title="Filtros">${ic('sliders-horizontal')}${n ? `<u>${n}</u>` : ''}</button>`;
/** La etiqueta que va pegada en la bolsa, con su número: es lo que la compradora tiene en la mano y lo que la tienda busca. */
const etq = (b, marca, cls = '') => `<span class="etq ${cls}"><em>${cls.includes('gra') ? 'Bolsa a ' + b.t : SIGLA[b.t]}</em><b>${st4(b.st)}</b><small>${esc(marca)}${cls.includes('gra') ? `, ${prendas(b.pr)}` : ''}</small></span>`;
/** El papel de la compra en chico: con foto se ve el papel; sin foto, el hueco. */
const ticket = (c, cls = '') => c.foto ? `<span class="tk ${cls}" aria-hidden="true"><s></s><s></s><s></s><s></s><s></s></span>` : `<span class="tk no ${cls}" title="Sin foto del papel">${ic('file-text')}</span>`;

// ---------- marco ----------
function armarMarco() {
  const men = [['store', 'Inicio'], ['compass', 'Gestión'], ['bag', 'Ventas'], ['globe', 'Web'], ['boxes', 'Inventario'], ['book', 'Catálogo'], ['cart', 'Compras'], ['users', 'Clientes']];
  $('#marco').innerHTML = `<aside class="menu" aria-hidden="true"><img src="${window.ISOTIPO || 'isotipo.png'}" alt="">${men.map(([i, t]) => `<span ${t === 'Compras' ? 'aria-current="page"' : ''}>${ic(i)}${t}</span>`).join('')}</aside>
  <div class="dentro"><div class="arriba"><img class="iso" src="${window.ISOTIPO || 'isotipo.png'}" alt="CAYLA"><div class="falso-busca">${ic('search')}Buscar…</div><div class="der"><span class="btn" style="min-height:40px">Todas las tiendas ${ic('chevron-down')}</span></div></div><div class="vista" id="vista"></div></div><div id="capa"></div><div id="lf"></div><div id="aviso" role="status"></div>`;
}
let rutaAntes = '';
function pintar() {
  const v = $('#vista'), r = S.ruta, sc = $$('[data-sc]').map(x => [x.dataset.sc, x.scrollTop]), y = v.scrollTop;
  v.className = 'vista' + (r === 'mesa' ? ' mesa' : ''); v.innerHTML = r === 'mesa' ? vMesa() : vPortada();
  if (r !== rutaAntes) { v.scrollTop = 0; v.classList.add('entra'); setTimeout(() => v.classList.remove('entra'), 400); } else { v.scrollTop = y; sc.forEach(([k, t]) => { const x = $(`[data-sc="${k}"]`); if (x) x.scrollTop = t; }); }
  rutaAntes = r; const g = $('.herr .seg'), t = g && $('[aria-pressed=true]', g); if (t) g.scrollLeft = t.offsetLeft - (g.clientWidth - t.offsetWidth) / 2; // la pestaña elegida, a la vista en el teléfono
}

// ---------- portada ----------
const vQuien = () => `<button class="quien" data-a="lista" data-v="quien" data-lista="quien" aria-haspopup="listbox" aria-label="Las compras de ${S.quien}. Ver las de otra persona" title="Ver las de otra persona"><u>${S.quien[0]}</u><span>${S.quien}</span>${ic('chevron-down')}</button>`;
const vPorOtra = () => mia() ? '' : `<div class="por-otra"><u>${S.quien[0]}</u><p><b>Anotando por ${S.quien}.</b> Entra en su plata, con tu nombre.</p><button class="btn" data-a="persona" data-v="Lucía">Salir</button></div>`;
function vPortada() {
  const pm = porMandar(), ab = S.ronda, tabs = [ab && ['ronda', 'Esta ronda', S.movs.length], ['envios', vos('Mis envíos', 'Sus envíos'), S.envios.length], ['rondas', 'Rondas anteriores', S.rondas.length], S.def.length && ['definir', 'Prendas por completar', S.def.length]].filter(Boolean);
  const boton = ab ? `<button class="btn pri gra" data-a="otra">${sucia(S.f) ? ic('pencil') + 'Seguir la compra' : ic('plus') + 'Anotar compra'}</button>` : `<button class="btn pri gra" data-a="abrir-ronda">Abrir ${mia() ? 'mi ronda' : 'su ronda'}</button>`;
  return `<div class="cab"><div><div class="linea"><span>${ab ? 'Ronda ' + rc(S.ronda.num) : 'Sin ronda abierta'}</span><span>${ab ? 'desde el ' + S.ronda.abrio : 'martes 29 de diciembre'}</span></div><h1 class="serif">${vos('Mis compras', 'Compras de ' + S.quien)}<button class="ayuda" data-a="hoja" data-v="ronda" aria-label="Qué es una ronda" title="Qué es una ronda">${ic('help')}</button></h1></div><div class="accs">${vQuien()}<span class="no-cel">${boton}</span></div></div>
  ${vPorOtra()}<div class="dos">${vPlata()}${ab || pm.length ? vSigue(pm) : vSinRonda()}</div>
  ${!S.rondas.length && !S.envios.length && !ab ? '' : `<section class="placa lista-env" id="lista-env"><div class="herr"><div class="seg" role="group" aria-label="Qué ver">${tabs.map(([k, t, n]) => `<button data-a="tab" data-v="${k}" aria-pressed="${S.tab === k}">${t}<small>${num(n)}</small></button>`).join('')}</div>
    ${S.tab === 'definir' ? '' : `<div class="busca-f"><label class="busca">${ic('search')}<span class="sr">Buscar</span><input id="q-env" placeholder="${{ ronda: 'Marca, proveedor o sticker', envios: 'Código, tienda o sticker', rondas: 'Número o fecha' }[S.tab]}" value="${esc(S.q)}" autocomplete="off"></label>${vBotonFiltros('filtros', S.fil.length)}</div>`}</div>
    ${S.fil.length ? `<div class="puestos">${S.fil.map(f => `<span class="ficha">${nombreFiltro(f)}<button data-a="quita-fil" data-v="${esc(f)}" aria-label="Quitar ${nombreFiltro(f)}">${ic('x')}</button></span>`).join('')}<button class="enlace" data-a="limpia-fil">Limpiar todo</button></div>` : ''}
    <div id="filas">${vFilas()}</div></section>`}
  <div class="flota solo-cel">${boton}</div>`;
}
/** Sin ronda abierta: de dónde sale lo que hay para la próxima. */
function vDeDonde() {
  const p = plata(), u = S.rondas[0]?.cierre, d = p.dieron, t = p.tenia; if (!u && !d && !t) return vos('Cuando te den plata para comprar, anótala aquí.', 'Cuando le den plata para comprar, anótala aquí.');
  if (d) return t ? `${sol(t)} ${u ? vos('de tu última ronda', 'de su última ronda') : vos('que ya tenías', 'que ya tenía')} y ${sol(d)} ${vos('que te dieron', 'que le dieron')}.` : vos('Es lo que te dieron. Entra en tu próxima ronda.', 'Es lo que le dieron. Entra en su próxima ronda.');
  if (!u) return vos('Es la que ya tenías. Entra en tu primera ronda.', 'Es la que ya tenía. Entra en su primera ronda.');
  const de = vos('tu última ronda', 'su última ronda'); return S.queda ? `${vos('Te la quedaste', 'Se la quedó')} al cerrar ${de}.` : u[0] === 'debe' ? `CAYLA ${vos('te', 'le')} debe ${sol(u[1])} de ${de}.` : u[1] ? `${vos('Devolviste', 'Devolvió')} ${sol(u[1])} al cerrar ${de}.` : `No ${vos('te', 'le')} quedó plata de ${de}.`;
}
/** La única pregunta que la compradora hace doce veces al día: cuánto le queda. Debajo, la cuenta que lo explica; cada parte filtra la lista. */
function vPlata() {
  const p = plata(), n = Math.abs(p.hay), [e, c] = dos(n).split('.'), entro = p.tenia + p.dieron, uso = entro > 0 ? Math.min(100, (p.compro + p.otros) / entro * 100) : 0, ab = S.ronda;
  const parte = (t, v, f) => `<button class="parte" ${f ? `data-a="solo" data-v="${f}"` : 'disabled'}><small>${t}</small><b>${v}</b></button>`;
  return `<section class="placa plata"><div><span class="ojo">${p.hay < 0 ? vos('CAYLA te debe', 'CAYLA le debe') : ab ? vos('Te queda para comprar', 'Le queda para comprar') : vos('Tienes para la próxima', 'Tiene para la próxima')}</span><p class="cifra ${e.length > 6 ? 'larga' : ''}"><i>S/</i><b class="serif">${e}</b><i>.${c}</i></p></div>
    ${ab ? `<div class="cuentas-p"><div class="tubo ${uso > 99 ? 'amb' : ''}" title="Usaste ${Math.round(uso)} %"><i style="width:${uso}%"></i></div><div class="partes">${p.tenia ? parte(vos('Ya tenías', 'Ya tenía'), dos(p.tenia)) : ''}${parte(vos('Te dieron', 'Le dieron'), dos(p.dieron), 'plata')}${parte(vos('Pagaste', 'Pagó'), dos(p.compro), 'compra')}${parte('Otros gastos', dos(p.otros), 'gasto')}</div></div>` : `<p class="sub">${vDeDonde()}</p>`}
    <div class="pie"><button class="btn" data-a="hoja" data-v="plata">${ic('plus')}${vos('Me dieron plata', 'Le dieron plata')}</button>${ab ? `<button class="btn" data-a="hoja" data-v="gasto">${ic('minus')}Otro gasto</button>` : ''}</div>${p.hay < 0 ? `<p class="sub nota-p">${vos('Pusiste de tu bolsillo. Pide más plata o cierra tu ronda para que te la devuelvan.', 'Puso de su bolsillo. Se le devuelve al cerrar su ronda.')}</p>` : ab && p.hay === 0 ? `<p class="sub nota-p">${vos('Usaste todo: pide más plata.', 'Usó todo.')}</p>` : p.conf ? `<p class="sub nota-p">Falta que el área de Compras confirme ${sol(p.conf)}. Ya la puedes usar.</p>` : ''}</section>`;
}
const PASOS = ['Abre', 'Anota', 'Manda', 'Cierra'];
const vPasos = n => `<ol class="pasos-r" aria-label="Tu ronda">${PASOS.map((t, i) => `<li class="${i < n && !(n === 2 && i === 1) ? 'ya' : i === n || n === 2 && i === 1 ? 'va' : ''}" ${i === n ? 'aria-current="step"' : ''}>${i < n && !(n === 2 && i === 1) ? ic('check') : ''}${t}</li>`).join('')}</ol>`;
function vSigue(pm) {
  const n = pend(pm), ya = suma(compras().flatMap(c => c.bolsas).filter(b => b.env), b => b.pr), tot = suma(compras(), c => c.prendas), por = porTienda(pm), aqui = new Set(compras().map(c => c.id));
  if (!compras().length && !n) return `<section class="placa sigue-env">${vPasos(1)}<div><h2 class="serif">${vos('Anota lo primero que compres', 'Anota lo primero que compró')}</h2><p class="sub">La marca, el total, cuántas prendas y a qué tienda va.</p></div><div class="pie"><button class="btn gra" data-a="otra">${ic('plus')}Anotar compra</button></div></section>`;
  if (!n) return `<section class="placa sigue-env">${vPasos(3)}<div><h2 class="serif">Todo está mandado</h2><p class="sub">${prendas(tot)} de ${pl(compras().length, 'compra', 'compras')}. ${vos('Si ya no vas a comprar, cierra tu ronda.', 'Si ya no va a comprar, cierra su ronda.')}</p></div><div class="pie"><button class="btn gra" data-a="hoja" data-v="cerrar">${vos('Cerrar mi ronda', 'Cerrar su ronda')} ${ic('arrow-right', 'va')}</button></div></section>`;
  return `<section class="placa sigue-env">${S.ronda ? vPasos(2) : ''}<div><h2 class="serif">${`Falta mandar ${prendas(n)}`}</h2><p class="sub">${pl(pm.length, 'bolsa', 'bolsas')}${por.length === 1 ? ' a ' + por[0][0] : por.length > 4 ? ` a ${por.length} tiendas` : ': ' + dicha(por.map(([t, l]) => `${l.length} a ${t}`))}</p></div>
    <div class="perchero bolsas">${pm.slice(0, pm.length > 7 ? 5 : 7).map(b => `<button ${aqui.has(b.c.id) ? `data-a="ver" data-v="${b.c.id}"` : 'data-a="hoja" data-v="mandar"'} aria-label="Sticker ${st4(b.st)}, ${esc(b.c.marca)}, a ${b.t}">${etq(b, b.c.marca)}</button>`).join('')}${pm.length > 7 ? `<span class="mas">y ${pm.length - 5} más</span>` : ''}</div>
    <div class="pie"><button class="btn gra" data-a="hoja" data-v="mandar">${por.length === 1 ? 'Mandar a ' + por[0][0] : 'Mandar a las tiendas'} ${ic('arrow-right', 'va')}</button>${ya ? `<span class="sub">${num(ya)} de ${num(ya + n)} ya salieron</span>` : ''}</div></section>`;
}
function vSinRonda() {
  const u = S.rondas[0];
  if (!u && !mia()) return `<section class="placa sigue-env">${vPasos(0)}<div><h2 class="serif">${S.quien} no tiene una ronda abierta</h2><p class="sub">Para anotar sus compras, primero ábrele una.</p></div></section>`;
  if (!u) return `<section class="placa sigue-env">${vPasos(0)}<div><h2 class="serif">Abre tu primera ronda</h2><p class="sub">Una ronda es una salida a comprar. La abres, anotas lo que compras, lo mandas a las tiendas y la cierras.</p></div></section>`;
  return `<section class="placa sigue-env">${vPasos(0)}<div><h2 class="serif">${vos('¿Sales a comprar?', `¿${S.quien} sale a comprar?`)}</h2><p class="sub">${vos('Tu ronda', 'Su ronda')} ${rc(u.num)} cerró ${u.hoy ? 'hoy' : 'el ' + u.dias.match(/\d+ de \p{L}+$/u)[0]}: ${pl(u.compras, 'compra', 'compras')} y ${prendas(u.pr)}.</p></div><div class="pie"><button class="btn" data-a="hoja-de" data-v="ronda1|${u.num}">Ver ${rc(u.num)}</button><button class="btn" data-a="reabrir" data-v="${u.num}">${ic('rotate-ccw')}Reabrirla</button></div></section>`;
}

// ---------- la lista de la portada ----------
const F_QUE = { compra: 'Compras', plata: 'Plata', gasto: 'Otros gastos' }, F_COMO = { mandar: 'Falta mandar', salio: 'Ya salió', rev: 'Compras la confirma', debe: 'Con saldo por pagar', sinfoto: 'Sin foto del papel' }, F_ENV = { sin: 'Sin recibir', recibido: 'Recibidos', aviso: 'Con aviso', esta: 'De esta ronda' };
const nombreFiltro = f => f.startsWith('t:') || f.startsWith('m:') ? f.slice(2) : F_QUE[f] || F_COMO[f] || F_ENV[f] || (f === 'revision' ? 'En revisión' : f);
const COMO = { mandar: m => m.tipo === 'compra' && faltaBolsa(m).length > 0, salio: m => m.tipo === 'compra' && !faltaBolsa(m).length, rev: m => m.tipo === 'plata' && !m.ok, debe: m => m.tipo === 'compra' && m.total > m.pagado, sinfoto: m => m.tipo === 'compra' && !m.foto };
const grupo = (f, l) => { const x = S.fil.filter(l); return !x.length || x.some(f); };
const textoMov = m => llano(m.tipo === 'compra' ? [m.marca, m.prov, ...m.bolsas.flatMap(b => [st4(b.st), b.t]), m.nro].join(' ') : m.tipo === 'gasto' ? `${GASTOS[m.que][0]} ${m.nota || ''}` : `te dieron ${MEDIOS[m.forma]} ${m.banco || ''}`);
const pasaMov = m => (!S.q || textoMov(m).includes(llano(S.q))) && grupo(f => m.tipo === f, f => F_QUE[f]) && grupo(f => COMO[f](m), f => F_COMO[f]) && grupo(f => m.bolsas?.some(b => b.t === f.slice(2)), f => f.startsWith('t:')) && grupo(f => m.marca === f.slice(2), f => f.startsWith('m:'));
const avisoEnv = e => e.sin >= 2 && e.est === 'camino' ? `Salió hace ${e.sin} días y nadie lo abrió` : e.est === 'recibido' && e.cont < e.pr ? `Contaron ${e.cont} de ${e.pr}` : '';
const pasaEnv = e => (!S.q || llano([cod(e.num), e.t, rc(e.ronda), ...e.st.map(st4)].join(' ')).includes(llano(S.q))) && grupo(f => f === 'sin' ? e.est !== 'recibido' && e.est !== 'anulado' : f === 'recibido' ? e.est === f : f === 'esta' ? S.ronda && e.ronda === S.ronda.num : !!avisoEnv(e), f => F_ENV[f]) && grupo(f => e.t === f.slice(2), f => f.startsWith('t:'));
const nada = t => `<div class="vacio">${ic(S.q || S.fil.length ? 'search' : 'check')}<span>${S.q ? 'Nada con «' + esc(S.q) + '»' : S.fil.length ? 'Nada con esos filtros' : t}</span></div>`;
function vFilas() {
  if (S.tab === 'envios') { const l = S.envios.filter(pasaEnv); return l.length ? cortar(l, vFilaEnvio) : nada('Aquí salen los envíos que mandes a las tiendas'); }
  if (S.tab === 'rondas') { const l = S.rondas.filter(r => (!S.q || llano(`${rc(r.num)} ${r.dias}`).includes(llano(S.q))) && (!S.fil.length || r.rev)); return l.length ? cortar(l, vFilaRonda) : nada('' + vos('Tus', 'Sus') + ' rondas cerradas quedan aquí'); }
  if (S.tab === 'definir') return `<p class="sub intro">Falta decir qué es o a cuánto se vende. Si no lo sabes, lo completa Compras o la tienda.</p>` + S.def.map(d => `<div class="env def" data-a="hoja-de" data-v="definir|${d.id}"><span class="trio"><span class="tk no">${ic('tag')}</span></span><span class="q"><b>${d.n}</b><small>${d.marca}</small></span><span class="lleg"><span>${prendas(d.pr)}</span></span><span class="chips">${d.cat ? '' : '<span class="chip amb">Sin categoría</span>'}${d.p ? '' : '<span class="chip amb">Sin precio</span>'}</span><button class="btn ac" data-a="hoja-de" data-v="definir|${d.id}">Completar</button></div>`).join('');
  const l = S.movs.filter(pasaMov); if (!l.length) return nada('Lo que anotes sale aquí');
  const busca = S.q || S.fil.length, dias = [...new Set(l.map(m => m.dia))].reverse();
  return dias.map(d => { const x = l.filter(m => m.dia === d).reverse(), cs = x.filter(m => m.tipo === 'compra'), cierra = !busca && S.pleg.includes(d), sale = suma(cs, m => m.pagado) + suma(x.filter(m => m.tipo === 'gasto'), m => m.monto);
    return `<div class="dia"><button class="dia-t" data-a="pliega" data-v="${d}" aria-expanded="${!cierra}">${ic('chevron-down')}<b>${DIAS[d]}</b><span>${cs.length ? `${pl(cs.length, 'compra', 'compras')}, ${prendas(suma(cs, c => c.prendas))}` : ''}</span><u>${sale ? '−' + dos(sale) : ''}</u></button>${cierra ? '' : (l => l.slice(0, S.pag + 12).join('') + (l.length > S.pag + 12 ? `<div class="mas-abajo"><button class="enlace" data-a="mas-env">Ver ${Math.min(l.length - S.pag - 12, 12)} más de ${l.length - S.pag - 12}</button></div>` : ''))(juntar(x, d))}</div>`; }).join('');
}
const cortar = (l, f) => l.slice(0, S.pag).map(f).join('') + (l.length > S.pag ? `<div class="mas-abajo"><button class="enlace" data-a="mas-env">Ver ${Math.min(l.length - S.pag, 12)} más de ${l.length - S.pag}</button></div>` : '');
/** Más de dos transferencias el mismo día van en una sola fila que se abre. */
function juntar(x, d) {
  const p = x.filter(m => m.tipo === 'plata'); if (p.length < 3) return x.map(vFilaMov);
  const ab = S.junta.includes(d), r = x.filter(m => m.tipo !== 'plata').map(vFilaMov);
  return [`<div tabindex="0" role="button" class="env mv" data-a="junta" data-v="${d}"><span class="trio"><span class="red-i">${ic('banknote')}</span></span><span class="q"><b>${vos('Te', 'Le')} dieron plata ${p.length} veces</b><small>${ab ? 'Toca para juntarlas' : 'Toca para verlas'}</small></span><span class="lleg"></span><span class="av"></span><span class="mto mas"><b>+${dos(suma(p, m => m.monto))}</b></span></div>`, ...(ab ? p.map(vFilaMov) : []), ...r];
}
const nPlata = m => m.forma === 'antes' ? vos('La que ya tenías', 'La que ya tenía') : vos('Te dieron plata', 'Le dieron plata');
const aDonde = c => dicha(c.bolsas.map(b => b.t));
function vFilaMov(m) {
  const luz = m.id === S.tras ? 'nuevo' : '';
  if (m.tipo === 'compra') { const f = faltaBolsa(m), debe = red(m.total - m.pagado);
    return `<div tabindex="0" role="button" class="env mv ${luz}" data-a="ver" data-v="${m.id}"><span class="trio">${ticket(m)}</span><span class="q"><b>${esc(m.marca)}</b><small>${esc(m.prov)}</small></span><span class="lleg"><span>${prendas(m.prendas)}</span><small>${m.bolsas.length > 2 ? `a ${m.bolsas.length} tiendas` : 'a ' + aDonde(m)}</small></span>
      <span class="av"><span class="sts">${m.bolsas.slice(0, 3).map(b => `<i class="${b.env ? 'ya' : ''}">${st4(b.st)}</i>`).join('')}</span>${f.length ? '<span class="chip amb">Falta mandar</span>' : ''}</span><span class="mto"><b>${m.pagado ? '−' + dos(m.pagado) : 'Sin pagar'}</b>${debe ? `<small>Compras paga ${dos(debe)}</small>` : ''}</span></div>`; }
  const g = m.tipo === 'gasto', t = g ? GASTOS[m.que] : null;
  return `<div tabindex="0" role="button" class="env mv ${luz}" data-a="hoja-de" data-v="mov|${m.id}"><span class="trio"><span class="red-i">${ic(g ? t[2] : 'banknote')}</span></span><span class="q"><b>${g ? m.que === 'otro' ? esc(m.nota) : t[0] : nPlata(m)}</b><small>${g ? m.papel === 'sin' ? 'Sin papel' : PAPELES[m.papel][0] : (MEDIOS[m.forma] || 'De antes') + (m.banco ? ' desde ' + m.banco : '')}</small></span><span class="lleg"></span><span class="av">${!g && !m.ok ? '<span class="chip piz">Compras la confirma</span>' : ''}</span><span class="mto ${g ? '' : 'mas'}"><b>${g ? '−' : '+'}${dos(m.monto)}</b></span></div>`;
}
const EST_E = { camino: ['En camino', 'piz'], abierto: ['La tienda lo cuenta', 'amb'], recibido: ['Recibido', 'ver'], anulado: ['Anulado', ''] };
function vFilaEnvio(e) {
  const a = avisoEnv(e), [t, c] = EST_E[e.est];
  return `<div class="env" data-a="hoja-de" data-v="envio|${e.num}"><span class="trio"><span class="etq mini"><em>${SIGLA[e.t]}</em><b>${e.pr}</b></span></span><span class="q"><b>${e.t}</b><small>${cod(e.num)}</small></span><span class="lleg"><span>${e.sale}</span><small>${pl(e.fardos, 'fardo', 'fardos')}</small></span><span class="av">${a ? `<span class="con-av">${ic('triangle-alert')}${a}</span>` : e.est === 'abierto' ? `<span class="tubo amb"><i style="width:${e.cont / e.pr * 100}%"></i></span><span>Contando, van ${e.cont} de ${e.pr}</span>` : `<span class="chip ${c}">${e.est === 'recibido' ? ic('check') : ''}${t}</span>`}</span><button class="btn ac sut" data-a="hoja-de" data-v="envio|${e.num}" aria-label="Ver ${cod(e.num)}">Ver</button></div>`;
}
const cierreDe = ([k, n, c]) => k === 'debe' ? `CAYLA ${vos('te', 'le')} debía ${sol(n)}` : n === 0 ? `No ${vos('te', 'le')} quedó plata` : k === 'queda' ? `${vos('Te quedaste', 'Se quedó')} con ${sol(n)}` : `${vos('Devolviste', 'Devolvió')} ${sol(n)}${c ? ' a ' + c : ''}`;
const vFilaRonda = r => `<div class="env" data-a="hoja-de" data-v="ronda1|${r.num}"><span class="trio"><span class="tk no">${ic('history')}</span></span><span class="q"><b>${r.dias}</b><small>${rc(r.num)}</small></span><span class="lleg"><span>${pl(r.compras, 'compra', 'compras')}</span><small>${prendas(r.pr)}</small></span><span class="av">${r.rev ? '<span class="chip piz">Compras la revisa</span>' : `<span>${cierreDe(r.cierre)}</span>`}</span><span class="mto"><b>−${dos(r.compro + r.gastos)}</b></span></div>`;

// ---------- la mesa: anotar una compra ----------
/** Ningún monto pasa de un millón: el mismo tope del ERP (`MONTO_MAXIMO_PLATA`). */
const TOPE = 1e6;
/** «1,500» son mil quinientos y «7,5» son siete con cincuenta: la coma con tres cifras detrás separa miles. */
const n$ = v => { const t = String(v ?? '').trim(), x = parseFloat(/^\d{1,3}(,\d{3})+(\.|$)/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.')); return Number.isFinite(x) ? red(x) : 0; };
const pagadoDe = f => f.medio === 'no' ? 0 : f.pagado === null ? n$(f.total) : n$(f.pagado);
/** Lo que se ve en cada bolsa: lo escrito y, donde nadie escribió, lo que se reparte solo (la misma regla de `repartoVigente`, ADR-0721). */
function reparto(f) {
  const tp = Math.floor(n$(f.prendas)), tc = Math.round(n$(f.total) * 100);
  const libre = f.bolsas.filter(b => b.pr === undefined).length, resto = Math.max(0, tp - suma(f.bolsas, b => b.pr === undefined ? 0 : Math.floor(n$(b.pr)))), prim = f.bolsas.findIndex(b => b.pr === undefined);
  const pr = f.bolsas.map((b, i) => b.pr !== undefined ? Math.floor(n$(b.pr)) : Math.floor(resto / libre) + (i === prim ? resto % libre : 0));
  const quedan = tc - suma(f.bolsas, b => b.m === undefined ? 0 : Math.round(n$(b.m) * 100)), base = suma(f.bolsas.map((b, i) => b.m === undefined ? pr[i] : 0), x => x), ult = f.bolsas.findLastIndex(b => b.m === undefined); let dado = 0;
  return f.bolsas.map((b, i) => { let m = b.m; if (m === undefined) { if (!base || quedan <= 0) m = ''; else { const p = i === ult ? quedan - dado : Math.round(quedan * pr[i] / base); dado += p; m = (p / 100).toFixed(2); } } return { ...b, prV: pr[i] || '', mV: m }; });
}
const usados = f => new Map([...S.envios.flatMap(e => e.st.filter(s => !(f.id && mov(f.id).bolsas.some(b => b.st === s))).map(s => [s, null])), ...compras().filter(c => c.id !== f.id).flatMap(c => c.bolsas.map(b => [b.st, { ...b, marca: c.marca }]))]);
/** El que sigue en el rollo: uno más que el último que se pegó, saltando los usados. Sin ninguno antes, no se adivina. */
const proximo = (f, i) => { const u = usados(f), otros = f.bolsas.map((b, j) => j === i ? 0 : +b.st || 0), ult = Math.max(0, ...otros) || S.ultSt || Math.max(0, ...u.keys()); if (!ult) return 0; let n = ult + 1 + f.bolsas.slice(0, i).filter(b => !+b.st).length; while (u.has(n) || otros.includes(n)) n++; return n > 999999 ? 0 : n; };
const repetido = (f, i) => { const s = +f.bolsas[i].st; return s ? f.bolsas.some((b, j) => j !== i && +b.st === s) ? 'Cada bolsa lleva su propio sticker' : usados(f).has(s) ? (u => u ? `El ${st4(s)} ya está en la bolsa de ${u.marca}, a ${u.t}` : `El ${st4(s)} ya salió en otro envío`)(usados(f).get(s)) : '' : ''; };
/** Lo que falta para guardarla, en el orden de la pantalla. Vacío: lista. */
function faltaF(f) {
  if (!f.marca || !f.prov) return f.marca ? 'prov' : 'marca'; if (!(n$(f.total) > 0) || n$(f.total) > TOPE) return 'total'; if (!(n$(f.prendas) >= 1) || n$(f.prendas) > 2000) return 'prendas'; if (!f.medio) return 'medio';
  if (f.medio !== 'no' && (pagadoDe(f) <= 0 || pagadoDe(f) > n$(f.total))) return 'pagado'; if (f.bolsas.some((b, i) => !+b.st || repetido(f, i))) return 'sticker';
  if (f.bolsas.length > 1) { const r = reparto(f); if (r.some(b => !(b.prV > 0) || !(n$(b.mV) > 0)) || suma(r, b => b.prV) !== n$(f.prendas) || red(suma(r, b => n$(b.mV))) !== n$(f.total)) return 'suma'; }
  return f.papel ? '' : 'papel';
}
const DICE = { marca: 'Falta la marca', prov: 'Falta quién la vendió', total: 'Falta el total', prendas: 'Falta cuántas prendas', medio: 'Falta cómo se pagó', pagado: 'Revisa lo pagado', sticker: 'Falta el sticker', suma: 'Las bolsas no suman', papel: 'Falta qué papel dieron' };
const CAMPO = { prov: 'marca', pagado: 'medio', suma: 'sticker' }, sgDe = f => { const x = faltaF(f); return x === 'marca' && !f.foto && !f.sinFoto && f.papel !== 'sin' && !f.id ? 'foto' : CAMPO[x] || x; };
function vCab() {
  const n = pend(porMandar()), ve = S.sel;
  return `<button class="red" data-a="atras" aria-label="Volver">${ic('arrow-left')}</button><div class="tit"><h1 class="serif">${mia() ? 'Mis compras' : 'Compras de ' + S.quien}</h1><div class="dat"><span>Ronda ${rc(S.ronda.num)}</span></div></div>
    <div class="seg ancho caras solo-cel" role="group" aria-label="Ver">${[['anotar', ve ? 'La compra' : 'Anotar'], ['lista', 'Anotadas']].map(([k, t]) => `<button data-a="cara" data-v="${k}" aria-pressed="${S.cara === k}">${t}${k === 'lista' ? `<small>${compras().length}</small>` : ''}</button>`).join('')}</div>
    <div class="avance" id="avance">${vAvance()}</div>
    <div class="der"><button class="quien" data-a="lista" data-v="quien" data-lista="quien" aria-haspopup="listbox" aria-label="Compra ${S.quien}. Cambiar" title="Compra ${S.quien}"><u>${S.quien[0]}</u><span>${S.quien}</span></button><button class="btn no-cel" data-a="hoja" data-v="mandar" ${n ? '' : 'disabled'}>${ic('truck')}${n ? 'Mandar ' + prendas(n) : 'Todo mandado'}</button></div>`;
}
/** Lo que queda, en vivo: mientras se escribe el total ya se ve cuánto quedará después de esta compra. */
function vAvance() {
  const p = plata(), f = S.sel ? null : S.f, antes = f?.id ? mov(f.id).pagado : 0, sale = f && f.medio !== 'no' ? pagadoDe(f) - antes : f ? -antes : 0, hay = red(p.hay - sale), entro = p.tenia + p.dieron;
  return `<p class="cuenta"><b class="${hay < 0 ? 'mal' : ''}">${sol(Math.abs(hay))}</b> ${hay < 0 ? vos('pondrías de tu bolsillo', 'pondría de su bolsillo') : sale ? vos('te quedarán', 'le quedarán') + ' después de esta compra' : vos('te quedan', 'le quedan') + ' para comprar'}</p><div class="tubo ${hay < 0 ? 'amb' : ''}"><i style="width:${entro ? Math.min(100, Math.max(0, (entro - hay) / entro * 100)) : 0}%"></i></div>`;
}
const vMesa = () => `<div class="mesa-cab" id="mesa-cab">${vCab()}</div><div class="mitades" data-cara="${S.cara === 'lista' ? 'lista' : 'prenda'}"><section class="placa panel p-lista" aria-label="Lo que anotaste en esta ronda">${vLista()}</section><section class="placa panel p-prenda" id="p-prenda" aria-live="polite">${vPanel()}</section></div>`;
function vLista() {
  const cs = compras(), v = S.ver, n = pend(porMandar());
  return `<div class="p-cab"><button class="btn otra no-cel" data-a="otra" ${!S.sel && S.f && !S.f.id ? 'aria-current="true"' : ''}>${ic('plus')}Otra compra</button>${cs.length > 5 ? `<div class="busca-f"><label class="busca chica">${ic('search')}<span class="sr">Buscar en lo anotado</span><input id="q-mod" placeholder="Marca o sticker" value="${esc(v.q)}" autocomplete="off"></label>${vBotonFiltros('ver', v.f.length)}</div>` : ''}</div>
  <div class="corre" data-sc="lista" id="mods">${vMods()}</div>
  <div class="pie-p solo-cel"><button class="btn" data-a="hoja" data-v="mandar" ${n ? '' : 'disabled'}>${ic('truck')}${n ? 'Mandar ' + prendas(n) : 'Todo mandado'}</button><button class="btn pri" data-a="otra">${ic('plus')}Otra compra</button></div>`;
}
function vFilaMod(c) {
  const f = faltaBolsa(c).length;
  return `<div class="mod-f ${c.id === S.tras ? 'nuevo' : ''}" ${S.sel === c.id || S.f?.id === c.id && !S.sel ? 'aria-current="true"' : ''}><button class="mod" data-a="ver" data-v="${c.id}">${ticket(c)}<span class="q"><b>${esc(c.marca)}</b><small>${c.bolsas.length > 1 ? c.bolsas.map(b => SIGLA[b.t]).join(', ') : c.bolsas[0].t}, ${c.bolsas.length > 1 ? c.bolsas.length + ' bolsas' : st4(c.bolsas[0].st)}</small></span><span class="n">${c.prendas}</span><span class="es ${f ? 'p' : ''}" title="${f ? 'Falta mandar' : 'Ya salió'}">${f ? '' : ic('check')}</span></button></div>`;
}
/** Lo que falta mandar, arriba y suelto; lo que ya salió se junta por día: la lista mide lo mismo con 8 compras que con 96. */
function vMods() {
  const v = S.ver, q = llano(v.q), t = v.f.filter(f => f.startsWith('t:')).map(f => f.slice(2)), k = v.f.filter(f => COMO[f]), busca = q || v.f.length;
  const l = compras().filter(c => (!q || textoMov(c).includes(q)) && (!t.length || c.bolsas.some(b => t.includes(b.t))) && (!k.length || k.some(x => COMO[x](c)))).reverse(), fal = l.filter(COMO.mandar), ya = l.filter(COMO.salio), pr = x => prendas(suma(x, c => c.prendas));
  if (!compras().length) return `<div class="vacio"><span>Lo que anotes sale aquí</span></div>`; if (!l.length) return `<div class="vacio">${ic('search')}<span>Nada así</span><button class="enlace" data-a="limpia-ver">Ver todo</button></div>`;
  const varias = x => x.slice(0, v.tope).map(vFilaMod).join('') + (x.length > v.tope ? `<button class="enlace mas-m" data-a="mas-mods">Ver más, quedan ${x.length - v.tope}</button>` : ''), g = (n, x, d) => x.length ? `<p class="sec-t"><b>${n}</b><small>${pr(x)}</small></p>${d}` : '';
  if (busca) return g('Por mandar', fal, varias(fal)) + g('Ya salió', ya, varias(ya));
  return g('Por mandar', fal, varias(fal)) + g('Ya salió', ya, [...new Set(ya.map(c => c.dia))].map(d => { const x = ya.filter(c => c.dia === d), ab = v.ab.includes(d) || x.some(c => c.id === S.sel); return `<div class="cat"><button class="cat-f" data-a="abre-dia" data-v="${d}" aria-expanded="${ab}"><span class="pila">${ticket(x[0])}</span><span class="q"><b>${DIAS[d].split(' de ')[0]}</b><small>${pl(x.length, 'compra', 'compras')}</small></span><span class="n">${num(suma(x, c => c.prendas))}</span>${ic('chevron-down')}</button>${ab ? `<div class="cat-d">${varias(x)}</div>` : ''}</div>`; }).join(''));
}
/** Hay algo escrito que se perdería: una compra a medias se guarda como borrador; una corrección avisa. */
const sucia = f => !!f && !f.id && !f.ya && !!(f.marca || f.total || f.prendas || f.foto || f.medio || f.papel || f.bolsas.some(b => b.st)), huella = f => JSON.stringify([f.marca, f.prov, n$(f.total), f.prendas, f.medio, pagadoDe(f), f.papel, f.nro, f.dia, f.foto, f.bolsas]);
const vPanel = () => S.sel ? vCompra(mov(S.sel)) : S.f?.ya ? vHecha() : vForm();
const cajaN = (k, val, ph, t, pre = '') => `<label class="caja">${pre ? `<span>${pre}</span>` : ''}<input data-f="${k}" value="${esc(val)}" placeholder="${ph}" maxlength="${k === 'prendas' ? 4 : 10}" inputmode="${k === 'prendas' ? 'numeric' : 'decimal'}" enterkeyhint="next" autocomplete="off" aria-label="${t}"></label>`;
function vForm() {
  const f = S.f, sg = sgDe(f), c = k => `class="campo ${sg === k ? 'sg' : ''}" data-c="${k}"`, m = S.marcas.find(x => x.n === f.marca), falta = faltaF(f);
  return `<header class="p-tit"><div class="quees"><h2 class="serif"><span>${f.id ? 'Corregir ' + esc(f.marca) : vos('¿Qué compraste?', `¿Qué compró ${S.quien}?`)}</span></h2></div></header><div class="cuerpo" data-sc="form"><div class="nueva"><div class="izq campo ${sg === 'foto' ? 'sg' : ''}" data-c="foto">${lab('Foto del papel')}${f.foto ? `<button class="de-foto" data-a="foto" aria-label="Tomar otra foto">${papelGrande(f)}<span class="cam">${ic('camera')}<span>Otra foto</span></span></button>` : `<button class="camara" data-a="foto">${ic('camera')}Tomar foto<small>Que se lean las prendas y el total</small></button>${f.sinFoto ? '' : '<button class="enlace" data-a="sin-foto">Seguir sin foto</button>'}`}</div>
  <div class="campos"><div ${c('marca')}>${lab('Marca')}<div class="${m?.pr.length > 1 ? 'par' : ''}">${elige('marca', esc(f.marca), 'Elige la marca')}${m?.pr.length > 1 ? elige('prov', f.prov ? `<small class="pre">La vendió</small>${esc(f.prov)}` : '', '¿Quién la vendió?') : ''}</div>${m?.pr.length > 1 ? '' : `<small class="ult">${f.prov ? 'La vende ' + esc(f.prov) : ''}</small>`}</div>
    <div class="par"><div ${c('total')}>${lab('Total del papel')}${cajaN('total', f.total, '0.00', 'Total del papel', 'S/')}</div><div ${c('prendas')}>${lab('Prendas')}${cajaN('prendas', f.prendas, '0', 'Cuántas prendas')}<small class="ult" id="cu">${vCada(f)}</small></div></div>
    <div ${c('medio')}>${lab(vos('¿Cómo pagaste?', '¿Cómo pagó?'))}${seg('medio', [['yape', 'Yape'], ['efectivo', 'Efectivo'], ['transferencia', '<span class="no-cel">Transferencia</span><span class="solo-cel">Transf.</span>'], ['no', 'Aún no']], f.medio, '¿Cómo pagaste?')}${f.medio && f.medio !== 'no' ? `<div class="pague"><span>${vos('Pagaste', 'Pagó')}</span>${cajaN('pagado', f.pagado ?? (n$(f.total) ? n$(f.total).toFixed(2) : ''), '0.00', 'Cuánto pagaste', 'S/')}<small id="deuda">${vDeuda(f)}</small></div>` : f.medio ? `<small class="ult" id="deuda">${vDeuda(f)}</small>` : ''}</div>
    <div ${c('sticker')}>${lab(f.bolsas.length > 1 ? 'Una bolsa por tienda' : '¿A qué tienda va?')}<div class="reparto ${f.bolsas.length > 1 ? 'varias' : ''}">${vBolsas(f)}</div><div class="bajo-b">${f.bolsas.length < S.tiendas.length ? `<button class="btn chico" data-a="lista" data-v="otra-t" data-lista="otra-t" aria-haspopup="listbox">${ic('plus')}Otra tienda</button>` : ''}<span id="suma">${vSuma(f)}</span></div></div>
    <div ${c('papel')}>${lab(vos('¿Qué papel te dieron?', '¿Qué papel le dieron?'))}${seg('papel', Object.entries(PAPELES).map(([k, [n]]) => [k, n]), f.papel, '¿Qué papel te dieron?', 'cuatro')}</div>
    <button class="plegar" data-a="f-mas" aria-expanded="${f.mas}">Día y número del papel<small>${dicha([f.dia, f.nro].filter(Boolean))}</small>${ic('chevron-down')}</button>${f.mas ? `<div class="par"><div class="campo">${lab('Día de la compra', false)}${elige('dia', f.dia, 'Hoy')}</div><div class="campo">${lab('Serie y número', false)}<label class="caja"><input data-f="nro" value="${esc(f.nro)}" placeholder="Ej. ${f.papel === 'factura' ? 'F001-000123' : 'B001-000123'}" autocomplete="off" aria-label="Serie y número"></label><small class="ult">Si no lo pones, Compras lo saca de la foto</small></div></div>` : ''}</div></div></div>
  <div class="al-stock"><button class="btn sut" data-a="${f.id ? 'no-corregir' : 'descarta'}">${f.id ? 'Dejarla como estaba' : 'Cancelar'}</button><button class="btn pri gra" id="guardar" data-a="guardar" ${falta ? 'disabled' : ''}>${verbo(f)}</button></div>`;
}
const verbo = f => (x => x === 'sticker' && f.bolsas.some((b, i) => repetido(f, i)) ? 'Cambia el sticker' : x === 'total' && n$(f.total) ? 'Revisa el total' : x === 'prendas' && n$(f.prendas) ? 'Revisa las prendas' : DICE[x])(faltaF(f)) || (f.id ? 'Guardar los cambios' : 'Anotar la compra');
const vCada = f => n$(f.total) > 0 && n$(f.prendas) >= 1 ? `${sol(n$(f.total) / n$(f.prendas))} cada una` : '';
const vDeuda = f => { const t = n$(f.total), d = red(t - pagadoDe(f)), a = f.prov ? ` a ${esc(f.prov)}` : ''; return !t ? '' : d < 0 ? '<b class="amb">Es más que el total del papel</b>' : d ? `El área de Compras le paga ${sol(d)}${a}` : `Pagado completo${a}`; };
const vBolsas = f => reparto(f).map((b, i) => { const r = repetido(f, i), sig = proximo(f, i), v = f.bolsas.length > 1; return `<div class="bolsa" data-i="${i}">${b.env ? `<span class="caja fija" title="Ya salió: no cambia de tienda"><span class="v">${b.t}</span><small>Ya salió</small></span>` : elige('t:' + i, b.t, 'Elige la tienda')}<label class="caja st"><span>Sticker</span><input data-b="st|${i}" value="${esc(b.st)}" placeholder=" " inputmode="numeric" maxlength="6" enterkeyhint="next" autocomplete="off" aria-label="Número del sticker de ${b.t}">${sig ? `<button class="igual" data-a="es-el" data-v="${i}|${sig}">Es el ${st4(sig)}</button>` : ''}</label>${v ? `<label class="caja pr"><input data-b="pr|${i}" value="${b.prV}" inputmode="numeric" autocomplete="off" aria-label="Prendas a ${b.t}"><span>prendas</span></label><label class="caja mo"><span>S/</span><input data-b="m|${i}" value="${b.mV}" inputmode="decimal" autocomplete="off" aria-label="Cuánto del papel va a ${b.t}"></label>${b.env ? '<span></span>' : `<button class="red quita-b" data-a="quita-b" data-v="${i}" aria-label="Quitar la bolsa de ${b.t}">${ic('x')}</button>`}` : ''}<small class="mal-s" data-rep="${i}">${r}</small></div>`; }).join('');
function vSuma(f) {
  if (f.bolsas.length < 2 || !n$(f.total) || !n$(f.prendas)) return f.bolsas.length < 2 ? '<small class="ult">Pégalo en la bolsa: la tienda la busca por ese número</small>' : '';
  const r = reparto(f), p = suma(r, b => +b.prV || 0), m = red(suma(r, b => n$(b.mV)));
  return p !== n$(f.prendas) ? `<span class="chip amb">${p === 1 ? 'Suma' : 'Suman'} ${prendas(p)} y el papel dice ${n$(f.prendas)}</span>` : m !== n$(f.total) ? `<span class="chip amb">Suman ${sol(m)} y el papel dice ${sol(n$(f.total))}</span>` : `<span class="chip ver">${ic('check')}Suman lo mismo que el papel</span>`;
}
/** Un papel de mentira con lo que se va escribiendo, para que se note que es la foto de esta compra. */
const papelGrande = f => `<span class="tk gde ${f.flash ? 'flash' : ''}"><b>${esc(f.prov || f.marca || 'Nota de venta')}</b>${[82, 64, 74, 52, 68].map(w => `<s style="width:${w}%"></s>`).join('')}<u>${n$(f.total) ? sol(n$(f.total)) : ''}</u></span>`;
/** Sin volver a dibujar: la persona está escribiendo. */
function refrescar(menos) {
  const f = S.f, sg = sgDe(f), b = $('#guardar'), r = reparto(f), pon = (s, h) => { const x = $(s); if (x) x.innerHTML = h; };
  $$('#p-prenda .campo[data-c]').forEach(c => c.classList.toggle('sg', c.dataset.c === sg)); b.disabled = !!faltaF(f); b.textContent = verbo(f);
  pon('#cu', vCada(f)); pon('#deuda', vDeuda(f)); pon('#suma', vSuma(f)); pon('#avance', vAvance());
  $$('[data-rep]').forEach(x => x.textContent = repetido(f, +x.dataset.rep));
  const pg = $('[data-f=pagado]'); if (pg && pg !== menos && f.pagado === null) pg.value = n$(f.total) ? n$(f.total).toFixed(2) : '';
  $$('[data-b]').forEach(x => { const [k, i] = x.dataset.b.split('|'); if (x !== menos && k !== 'st') x.value = k === 'pr' ? r[i].prV : r[i].mV; });
  const u = $('.tk.gde u'); if (u) u.textContent = n$(f.total) ? sol(n$(f.total)) : '';
}
/** Guardada: el número que va pegado en la bolsa, grande, y lo siguiente a un toque. */
function vHecha() {
  const c = mov(S.f.ya), n = pend(porMandar()), v = c.bolsas.length > 1;
  return `<div class="fin"><div class="etqs">${c.bolsas.map(b => etq(b, c.marca, 'gra')).join('')}</div><h2 class="serif">${v ? 'Pega cada sticker en su bolsa' : 'Pega el sticker en la bolsa'}</h2><p>${v ? 'Cada tienda ya sabe que le va a llegar. Falta mandarlas.' : `${c.bolsas[0].t} ya sabe que le va a llegar. Falta mandarla.`}</p><div class="fil"><button class="btn gra" data-a="hoja" data-v="mandar">${ic('truck')}Mandar ${prendas(n)}</button><button class="btn pri gra" data-a="otra">${ic('plus')}Otra compra</button></div></div>`;
}
function vCompra(c) {
  const debe = red(c.total - c.pagado);
  return `<header class="p-tit"><div class="quees"><h2 class="serif"><span>${esc(c.marca)}</span></h2><p class="ligas"><span>${esc(c.prov)}</span><span>${DIAS[c.dia].split(' de ')[0]}, ${c.hora}</span>${c.corr.length ? `<button class="enlace" data-a="hoja-de" data-v="corr|${c.id}">Corregida ${c.corr.length === 1 ? 'una vez' : c.corr.length + ' veces'}</button>` : ''}</p></div></header>
  <div class="cuerpo" data-sc="ver"><div class="nueva"><div class="izq">${c.foto ? papelGrande({ ...c }) : `<span class="camara quieta">${ic('file-text')}${c.papel === 'sin' ? 'No dieron papel' : 'Sin foto'}</span>`}</div><div class="campos la-compra">
    <div class="total"><strong class="serif">${sol(c.total)}</strong><p>${prendas(c.prendas)}, ${sol(c.total / c.prendas)} cada una</p></div>
    <div class="datos-l"><span>${vos('Pagaste', 'Pagó')}</span><b>${c.pagado ? `${sol(c.pagado)} por ${MEDIOS[c.medio]}` : 'Todavía nada'}</b>${debe ? `<span>Le falta</span><b class="amb">${sol(debe)}, lo paga Compras</b>` : ''}<span>Papel</span><b>${PAPELES[c.papel][0]}${c.nro ? ' ' + c.nro : ''}</b></div>
    <div class="las-b">${c.bolsas.map(b => `<div class="reng">${etq(b, c.marca, 'chi')}<span>${b.t}<small>${prendas(b.pr)}${c.bolsas.length > 1 ? `, ${sol(b.m)}` : ''}</small></span>${b.env ? (e => `<button class="btn chico" data-a="hoja-de" data-v="envio|${b.env}">${e ? EST_E[e.est][0] : 'Ya salió'}</button>`)(envio(b.env)) : '<span class="chip amb">Falta mandar</span>'}</div>`).join('')}</div></div></div></div>
  <div class="al-stock"><span class="sub que-h">${c.rev ? 'Compras ya la revisó: si algo está mal, avísale.' : ['factura', 'boleta'].includes(c.papel) && !c.nro ? 'Compras completa el número del papel con la foto.' : ''}</span>${c.rev ? '' : `<button class="btn" data-a="corregir" data-v="${c.id}">${ic('pencil')}Corregir</button>`}</div>`;
}
