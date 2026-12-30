// Lo que se abre y lo que se toca: el campo con buscador, los menús «⋯», las hojas y las acciones. Se carga después de `app.js`.

// ---------- el campo con buscador (una sola pieza para categoría, marca, color, talla, persona, motivo y filtros) ----------
let L = null; // lo que está abierto: { id, menu, q, desde }
const op = (v, n, x) => ({ v, n: n ?? v, ...x });
const alfabeto = l => [...l].sort((a, b) => a.localeCompare(b, 'es'));
const cuantasDe = f => todas().filter(f).length;
const punto = c => ({ x: fondoDe(c) }), COMUNES = ['Negro', 'Blanco', 'Crema', 'Beige', 'Azul', 'Moka'];
const gCategorias = () => { const con = CATEGORIAS.filter(c => cuantasDe(x => x.cat === c)); return [{ t: 'Las que más llegan', ops: con.slice(0, 4).map(c => op(c, c, { i: c })) }, { t: 'Todas', ops: alfabeto(CATEGORIAS.filter(c => !con.slice(0, 4).includes(c))).map(c => op(c, c, { i: c })) }]; };
const gMarcas = () => [{ t: 'Las que más llegan', ops: MARCAS.slice(0, 4).map(m => op(m)) }, { t: 'Todas', ops: alfabeto([...S.marcas, ...MARCAS.slice(4)]).map(m => op(m)) }, { t: '', ops: [op('Sin marca')] }];
/** `suyos`: los de esta prenda. Una mezcla solo sale en la prenda que la tiene (ADR-0649), y ya existe si se vuelve a armar igual. */
const gColores = (suyos = []) => { const k = c => op(c, c, punto(c)); return [{ t: 'Combinados', ops: suyos.filter(c => S.mez[c]).map(k) }, { t: 'Los que más llegan', ops: COMUNES.map(k) }, { t: 'Todos', ops: alfabeto([...Object.keys(S.tonos), ...Object.keys(HEX).filter(c => !COMUNES.includes(c))]).map(k) }]; };
const deTono = () => [...Object.keys(HEX), ...Object.keys(S.tonos)];
/** «negro con crema» escrito en el buscador ya es una mezcla: la base primero, de 2 a 4 colores que existan y sin repetir. */
function leerMezcla(q) { const t = llano(q).split(/\s+con\s+|\s+y\s+|\s*[,/+]\s*/).filter(Boolean); if (t.length < 2 || t.length > 4) return null; const l = t.map(x => deTono().find(c => llano(c) === x) || deTono().filter(c => llano(c).startsWith(x)).sort((a, b) => a.length - b.length)[0]); return l.every(Boolean) && new Set(l).size === l.length ? l : null; }
/** Qué tan claro se ve un color (OKLab, como `lib/color-escala.ts`): ordena cada familia y decide el tono del visto. */
const claridad = x => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(x.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .21045 * Math.cbrt(.41222 * r + .53633 * g + .05145 * b) + .79362 * Math.cbrt(.2119 * r + .6807 * g + .1074 * b) - .00407 * Math.cbrt(.0883 * r + .28172 * g + .62998 * b); };
/** La carta: cada familia en una fila, de claro a oscuro. Un color creado aquí cae solo en la familia del que más se le parece. */
function familias(suyos) {
  const f = Object.fromEntries(Object.keys(CARTA).map(k => [k, []])); Object.keys(FAMILIA).forEach(n => f[FAMILIA[n]].push(n)); Object.entries(S.tonos).forEach(([n, x]) => f[FAMILIA[masCerca(x)[0]]].push(n));
  const mz = suyos.filter(c => S.mez[c]);
  return [...(mz.length && !L.mz ? [['Combinados', mz]] : []), ...Object.entries(f).map(([k, l]) => [k, l.sort((a, b) => claridad(hexDe(b)) - claridad(hexDe(a)))]), ['Varios', ['Multicolor']]];
}
const dondeDe = n => S.mez[n] ? 'Combinado' : FAMILIA[n] || (S.tonos[n] ? 'Color nuevo' : 'Varios');
/** El renglón que nombra: el color bajo el mouse o recién tocado; si no hay ninguno, lo ya elegido. */
function vDice(v) { const l = L.d.val(); return v ? `<i style="background:${fondoDe(v)}"></i><b>${esc(v)}</b><small>${dondeDe(v)}</small>` : l.length ? `<b>${dicha(l)}</b>` : '<span>Toca los que llegaron</span>'; }
function vCarta(val) {
  return familias(L.d.val()).map(([k, l]) => `<div class="fam"><p>${k}</p><div>${l.map(n => `<button class="tn" data-a="opcion" data-v="${esc(n)}" aria-pressed="${val.includes(n)}" aria-label="${esc(n)}" ${L.mz && L.mz.length > 3 && !val.includes(n) ? 'disabled' : ''} style="background:${fondoDe(n)};--filo:${hexDe(n)};color:${claridad(hexDe(n)) > .6 ? '#23211f' : '#fbf8f2'}">${val.includes(n) ? ic('check') : ''}</button>`).join('')}</div></div>`).join('');
}
const hslHex = (h, s_, l) => '#' + [0, 8, 4].map(n => { const k = (n + h / 30) % 12, a = s_ * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
const TONOS = [...[.96, .82, .66, .48, .3, .12].map(l => hslHex(34, .1, l)), ...[.8, .6, .38].flatMap(l => [2, 22, 42, 70, 130, 175, 208, 232, 275, 335].map(h => hslHex(h, .42, l)))];
const masCerca = x => { const v = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), a = v(x); return Object.keys(HEX).filter(c => c !== 'Multicolor').map(c => [c, v(HEX[c]).reduce((s_, y, i) => s_ + (y - a[i]) ** 2, 0)]).sort((p, q) => p[1] - q[1])[0]; };
const gTallas = (cat, no = () => '') => { const s = TALLAS[cat] || [], de = TODAS_LAS_TALLAS.filter(t => /^\d/.test(t) === /^\d/.test(s[0] || 'S') && t !== 'Única'), k = t => op(t, t, { s: no(t), dis: !!no(t) }); return [{ t: 'Las de ' + (cat || 'ropa').toLowerCase(), ops: (s[0] === 'Única' ? ['Única'] : de).map(k) }, { t: 'Otras', ops: TODAS_LAS_TALLAS.filter(t => !(s[0] === 'Única' ? ['Única'] : de).includes(t)).map(k) }]; };
const alternar = (l, v) => { const i = l.indexOf(v); i < 0 ? l.push(v) : l.splice(i, 1); };
const enPrenda = () => pintarPrenda(), enHoja = () => pintarHoja(1);
const personas = (id, t) => ({ t, ops: () => [{ t: '', ops: EQUIPO.map(q => op(q, q, { l: q[0] })) }], val: () => S.quien, pon(v) { S.quien = v; S.hoja ? enHoja() : pintar(); } });
const NO_LLEGO = [op('No vino', 'No vino', { s: 'El proveedor lo repone' }), op('Se perdió en el camino', null, { s: 'Lo asume CAYLA' }), op('Llegó a otra sede'), op('Viene después'), op('Otro', 'Otro', { s: 'Lo cuentas en una línea' })];
const DE_MAS = [op('Regalo', 'Regalo', { s: 'El proveedor no lo cobra' }), op('Se cobra aparte', null, { s: 'Manda otro comprobante' }), op('Se arregla en la próxima compra'), op('Otro', 'Otro', { s: 'Lo cuentas en una línea' })];
const OBS = [['Prenda rota o dañada', 'Ej. 2 con la costura abierta en la manga'], ['Prenda faltante', 'Ej. Dijeron 15 y solo hay 13 en la caja'], ['Prenda manchada', 'Ej. 1 con mancha de grasa en el frente'], ['Distinta a lo pedido', 'Ej. Llegaron en negro y se pidieron en beige'], ['Llegó de más', 'Ej. 3 más que no estaban en la guía'], ['Bulto o empaque dañado', 'Ej. La caja llegó mojada en una esquina'], ['Otra cosa', 'Cuéntalo con tus palabras']];
const etiquetas = (de, tras) => ({ t: 'Etiquetas', multi: true, crea: 'Crear la etiqueta', ops: () => [{ t: '', ops: alfabeto([...S.etiquetas, ...ETIQUETAS]).map(e => op(e)) }], val: () => de().etq || [], pon(v, nueva) { if (nueva) S.etiquetas.push(v); alternar(de().etq ||= [], v); tras(); } });
const LISTAS = {
  quien: () => personas('quien', '¿Quién cuenta?'),
  // prenda nueva y editar
  'n-cat': () => ({ t: 'Categoría', ops: gCategorias, val: () => S.p.nueva.cat, pon(v) { const n = S.p.nueva; n.cat = v; n.t = TALLAS[v].slice(); enPrenda(); } }),
  'n-m': () => ({ t: 'Marca', ops: gMarcas, val: () => S.p.nueva.m, crea: 'Agregar la marca', pon(v, nueva) { if (nueva) S.marcas.push(v); S.p.nueva.m = v; enPrenda(); } }),
  'n-col': () => ({ t: 'Colores que llegaron', multi: true, color: true, crea: 'Crear el color', ops: () => gColores(S.p.nueva.cols), val: () => S.p.nueva.cols, pon(v) { alternar(S.p.nueva.cols, v); enPrenda(); } }),
  'n-t': () => ({ t: 'Tallas', multi: true, ops: () => gTallas(S.p.nueva.cat), val: () => S.p.nueva.t, pon(v) { alternar(S.p.nueva.t, v); S.p.nueva.t.sort((a, b) => TODAS_LAS_TALLAS.indexOf(a) - TODAS_LAS_TALLAS.indexOf(b)); enPrenda(); } }),
  'n-tej': () => simple('Tejido', TEJIDOS, () => S.p.nueva, 'tej', enPrenda), 'n-pat': () => simple('Patrón', PATRONES, () => S.p.nueva, 'pat', enPrenda),
  'f-tej': () => simple('Tejido', TEJIDOS, () => S.hoja.f, 'tej', enHoja), 'f-pat': () => simple('Patrón', PATRONES, () => S.hoja.f, 'pat', enHoja),
  'n-tem': () => simple('Temporada', TEMPORADAS, () => S.p.nueva, 'tem', enPrenda), 'f-tem': () => simple('Temporada', TEMPORADAS, () => S.hoja.f, 'tem', enHoja),
  'n-etq': () => etiquetas(() => S.p.nueva, enPrenda), 'f-etq': () => etiquetas(() => S.hoja.f, enHoja),
  'f-cat': () => ({ t: 'Categoría', ops: gCategorias, val: () => S.hoja.f.cat, pon(v) { S.hoja.f.cat = v; enHoja(); } }),
  'f-m': () => ({ t: 'Marca', ops: gMarcas, val: () => S.hoja.f.m, crea: 'Agregar la marca', pon(v, nueva) { if (nueva) S.marcas.push(v); S.hoja.f.m = v; enHoja(); } }),
  // contar
  cat: () => ({ t: 'Categoría', ops: () => { const g = gCategorias(), s = o => ({ ...o, s: pl(cuantasDe(x => x.cat === o.v), 'modelo', 'modelos') }); return [{ t: '', ops: [op('', 'Todas las categorías')] }, { t: 'Con modelos', ops: alfabeto(CATEGORIAS.filter(c => cuantasDe(x => x.cat === c))).map(c => s(op(c, c, { i: c }))) }]; }, val: () => S.p.cat || '', pon(v) { S.p.cat = v || null; S.p.q = ''; enPrenda(); } }),
  colores: () => ({ t: 'Colores que llegaron', multi: true, color: true, crea: 'Crear el color', ops: () => gColores([...new Set([...P(S.p.pid).col.map(c => c.n), ...S.p.cols])]), val: () => S.p.cols, pon: v => S.p.cols.includes(v) ? A['quitar-color'](v) : (S.p.cols.push(v), enPrenda()) }),
  tallas: () => ({ t: 'Tallas que llegaron', multi: true, ops: () => gTallas(P(S.p.pid).cat), val: () => S.p.tallas, pon(v) { if (S.p.tallas.includes(v)) return A['quitar-talla'](v); S.p.tallas.push(v); S.p.tallas.sort((a, b) => TODAS_LAS_TALLAS.indexOf(a) - TODAS_LAS_TALLAS.indexOf(b)); enPrenda(); } }),
  'si-cat': () => ({ t: '¿Qué son?', ops: gCategorias, val: () => S.hoja.cat, pon(v) { S.hoja.cat = v; enHoja(); } }),
  alc: () => ({ t: 'El precio nuevo vale en', ops: () => [{ t: '', ops: [op('sede', 'Solo Trujillo'), op('todas', 'Todas las tiendas')] }], val: () => S.p.alc, pon(v) { S.p.alc = v; $('#pie').innerHTML = vPie(); } }),
  // envío
  prov: () => ({ t: 'Proveedor', ops: () => [{ t: '', ops: alfabeto([...PROVEEDORES, ...S.provs]).map(p => op(p)) }, { t: '', ops: [op('', 'Vienen de varios')] }], val: () => S.hoja.prov, crea: 'Agregar al proveedor', pon(v, nuevo) { if (nuevo) S.provs.push(v); S.hoja.prov = v; enHoja(); } }),
  obs: () => ({ t: '¿Qué pasó?', ops: () => [{ t: '', ops: OBS.map(([n]) => op(n)) }], val: () => S.hoja.tipo, pon(v) { S.hoja.tipo = v; enHoja(); $('#obs-t')?.focus(); } }),
  mot: id => { const e = S.envios.find(x => x.num === S.hoja.v), m = e.mods.find(x => x.id === id); return { t: id === '*' ? 'Todo lo que falta' : '¿Qué pasó?', ops: () => [{ t: '', ops: m && m.n > m.dijeron ? DE_MAS : NO_LLEGO.filter(o => id !== '*' || o.v !== 'Otro') }], val: () => id === '*' ? '' : S.hoja.r[id], pon(v) { if (id === '*') e.mods.filter(x => falta1(x)).forEach(x => S.hoja.r[x.id] = v); else S.hoja.r[id] = v; enHoja(); } }; },
  // filtros
  ver: () => ({ t: 'Filtrar y ordenar', multi: true, ops: () => { const e = E(), c = k => e.mods.filter(ES[k]).length, ms = marcasDe(e); return [{ t: 'Ver solo', ops: Object.entries(ESTADOS_M).filter(([k]) => c(k)).map(([k, n]) => op(k, n, { s: String(c(k)) })) }, { t: 'Ordenar', ops: [op('o:categoria', 'Juntas por categoría'), op('o:reciente', 'Lo último primero'), op('o:nombre', 'Por nombre')] }, { t: 'Marca', ops: alfabeto(ms).map(m => op('m:' + m, m, { s: String(e.mods.filter(x => x.pid && P(x.pid).m === m).length) })) }]; }, val: () => [...S.ver.f, 'o:' + S.ver.o], pon(v) { if (v.startsWith('o:')) S.ver.o = v.slice(2); else alternar(S.ver.f, v); pintarLista(); } }),
  filtros: () => ({ t: 'Filtrar envíos', multi: true, ops: () => [{ t: 'Cuándo llegó', ops: Object.entries(CUANDO).map(([k, n]) => op(k, n)) }, { t: 'Marca', ops: alfabeto(new Set(S.envios.flatMap(marcasDe))).map(m => op('m:' + m, m, { s: String(S.envios.filter(e => marcasDe(e).includes(m)).length) })) }], val: () => S.fil, pon(v) { alternar(S.fil, v); pintar(); } }),
};
function simple(t, l, de, k, tras) { return { t, ops: () => [{ t: '', ops: l.map(x => op(x)) }], val: () => de()[k], pon(v) { de()[k] = de()[k] === v ? '' : v; tras(); } }; }
const lista = id => { const [k, ...r] = id.split(':'); return LISTAS[k](r.join(':')); };

// ---------- los menús «⋯» ----------
const it = (i, n, a, v, x) => ({ i, n, a, v, ...x });
function menuDeFila(m) {
  const p = m?.pid || S.p?.pid, cerrado = E().estado !== 'abierto', ir = m ? m.id : '';
  return [m?.dijeron && !m.en && !m.no && !m.n && it('check', `Llegaron las ${m.dijeron}`, 'llegaron', ir), m?.dijeron && !m.en && !m.no && it('ban', 'No llegó nada', 'no-llego', ir), m && !m.pid && it('search', 'Decir cuál es', 'mod', ir),
    p && it('camera', 'Cambiar foto', 'de-fila', ir + '|foto'), p && it('pencil', 'Editar datos', 'de-fila', ir + '|editar'), it('message-square-plus', 'Anotar algo', 'de-fila', ir + '|nota'), m?.dijeron && it('file-text', 'Lo que anotó Compras', 'de-fila', ir + '|compras'),
    m?.en && it('printer', 'Elegir etiquetas', 'de-fila', ir + '|etqPrenda'), m?.en && it('arrow-down-to-line', 'Bajar al piso', 'al-piso'), m?.en && it('boxes', 'Ajustar stock', 'ajustar', m.pid),
    !m?.en && S.p && (!m || S.p.mod === m.id) && S.p.paso === 'cuantas' && totP() > 0 && it('rotate-ccw', 'Poner en cero', 'en-cero'), !m?.en && S.p && (!m || S.p.mod === m.id) && S.p.paso === 'cuantas' && it('sliders-horizontal', 'Costo distinto por color o talla', 'hoja-precio'), !cerrado && m && !m.en && !m.no && it('clock', 'Dejar para después', 'despues', ir),
    !cerrado && m?.en && it('undo-2', 'Corregir', 'de-fila', ir + '|corregir'), !cerrado && it('trash-2', 'Quitar del envío', 'quitar-prenda', ir, { mal: true })].filter(Boolean);
}
const MENUS = {
  fila: id => menuDeFila(E().mods.find(m => m.id === id)), prenda: () => menuDeFila(actual()),
  envio() {
    const e = E(), n = enSt(e), ab = e.estado === 'abierto';
    return [it('file-text', 'Papeles de la compra', 'hoja', 'papeles', { s: e.papeles.length ? String(e.papeles.length) : '' }), it('truck', 'Proveedor y guía', 'hoja', 'datos'), it('message-square-plus', 'Anotar algo del envío', 'hoja', 'notaEnvio'), n && it('printer', 'Elegir etiquetas', 'hoja', 'etqEnvio'), n && it('arrow-down-to-line', 'Bajar al piso', 'al-piso'), it('history', 'Historial', 'hoja', 'historial'),
      ab ? it('ban', 'Cancelar recepción', 'hoja', 'cancelar', { mal: true, dis: n ? 'Ya tiene prendas en el stock' : '' }) : it('rotate-ccw', 'Reabrir', 'hoja', 'reabrir')].filter(Boolean);
  },
};
function pintarOps() {
  if (L.tono) return `<div class="tonos" role="group" aria-label="Tono">${TONOS.map((x, i) => `<button data-a="tono-x" data-v="${x}" aria-pressed="${L.tono.x === x}" aria-label="Tono ${i + 1}" style="background:${x}"></button>`).join('')}</div><label class="otro-t"><input type="color" value="${L.tono.x || '#c9b59a'}" data-tono="1"><span>Otro tono</span></label>`;
  const d = L.d, q = llano(L.q), mz = L.mz, val = mz || [].concat(d.val?.() ?? []), leida = d.color && !mz && leerMezcla(L.q); if (L.carta && !q) return vCarta(val); let hay = 0, exacta = false;
  const h = (mz ? d.ops().filter(g => g.t !== 'Combinados').map(g => ({ ...g, ops: g.ops.map(o => ({ ...o, dis: mz.length > 3 && !mz.includes(o.v), s: o.v === mz[0] ? 'Base' : '' })) })) : d.ops()).map(g => { const l = g.ops.filter(o => !q || llano(o.n).includes(q)); hay += l.length; exacta ||= l.some(o => llano(o.n) === q); return l.length ? `${g.t && !q ? `<p class="lf-t">${g.t}</p>` : ''}${l.map(o => `<button class="lf-op" role="option" aria-selected="${val.includes(o.v)}" data-a="opcion" data-v="${esc(o.v)}" ${o.dis ? 'disabled' : ''}>${o.x ? `<i style="background:${o.x}"></i>` : o.i ? icCat(o.i) : o.l ? `<u>${o.l}</u>` : ''}<span>${esc(o.n)}</span>${o.s ? `<small>${esc(o.s)}</small>` : ''}${val.includes(o.v) ? ic('check', 'ok') : ''}</button>`).join('')}` : ''; }).join('');
  if (leida) return `<button class="lf-op crea" data-a="mz-leer"><i style="background:${circulo(leida)}"></i><span>${nombreMezcla(leida)}<small>Combinado</small></span>${ic('plus')}</button>`;
  return (hay ? h : `<p class="lf-nada">Nada con «${esc(L.q)}»</p>`) + (d.crea && q && !exacta && !mz ? `<button class="lf-op crea" data-a="opcion-nueva">${ic('plus')}<span>${d.crea} «${esc(L.q.trim())}»</span></button>` : '');
}
/** Arriba de la carta, sin abrir otra hoja (ADR-0649): el círculo grande con la mezcla como se verá, o el tono del color nuevo. */
function vPanelColor() {
  if (L.mz) { const l = L.mz, n = l.length; return `<div class="mez" aria-live="polite"><span class="mez-c ${n ? '' : 'va'}" style="background:${circulo(l)}"></span><div><b>${n ? nombreMezcla(l) : 'Combinar colores'}</b><small>${n === 0 ? '¿Cuál se ve más en la prenda?' : n === 1 ? '¿Cuál lo acompaña?' : n > 3 ? 'Es el máximo' : 'Puedes sumar otro'}</small></div></div>`; }
  if (L.tono) { const x = L.tono.x, c = x && masCerca(x); return `<div class="mez" aria-live="polite"><span class="mez-c ${x ? '' : 'va'}" style="background:${x || 'none'}"></span><div><b>${esc(L.tono.n)}</b><small>${c ? (c[1] < 700 ? `Se parece mucho a ${c[0]}` : 'Color nuevo') : '¿Qué tono es?'}</small></div></div>`; }
  return '';
}
function pintarFlota() {
  const c = $('#lf'); if (!L) { c.innerHTML = ''; return; }
  if (L.menu) c.innerHTML = `<div class="lf-fondo" data-a="cerrar-lista"></div><div class="lf menu-f" role="menu">${L.items.map(o => `<button class="lf-op ${o.mal ? 'mal' : ''}" role="menuitem" data-a="del-menu" data-v="${esc(o.a)}" data-x="${esc(o.v ?? '')}" ${o.dis ? 'disabled' : ''}>${ic(o.i)}<span>${o.n}${o.dis ? `<small>${o.dis}</small>` : ''}</span>${o.s ? `<small>${o.s}</small>` : ''}</button>`).join('')}</div>`;
  else { const n = L.d.ops().reduce((a, g) => a + g.ops.length, 0); c.innerHTML = `<div class="lf-fondo" data-a="cerrar-lista"></div><div class="lf ${L.carta ? 'carta' : ''}" role="dialog" aria-label="${L.d.t}"><header><b>${L.d.t}</b>${L.d.multi ? '' : `<button class="red" data-a="cerrar-lista" aria-label="Cerrar">${ic('x')}</button>`}</header>${vPanelColor()}${n > 6 && !L.tono ? `<div class="b-fila"><label class="busca">${ic('search')}<span class="sr">Buscar</span><input id="lf-q" placeholder="Buscar entre ${n}" autocomplete="off"></label>${L.d.color ? botonTodos(L.id, L.carta) : ''}</div>${L.carta ? `<p class="dice" aria-hidden="true">${vDice(L.vio)}</p>` : ''}` : ''}<div class="lf-c" role="listbox" ${L.d.multi ? 'aria-multiselectable="true"' : ''}>${pintarOps()}</div>${L.mz ? `<footer class="dos-b"><button class="btn sut" data-a="mz-no">Volver</button><button class="btn pri" data-a="mz-ok" ${L.mz.length < 2 ? 'disabled' : ''}>Usar</button></footer>` : L.tono ? `<footer class="dos-b"><button class="btn sut" data-a="mz-no">Volver</button><button class="btn pri" data-a="tono-ok" ${L.tono.x ? '' : 'disabled'}>Crear color</button></footer>` : L.d.multi ? `<footer class="${L.d.color ? 'dos-b' : ''}">${L.d.color ? `<button class="btn" data-a="mz"><i class="mz-i"></i>Combinar</button>` : ''}<button class="btn pri" data-a="cerrar-lista">Listo</button></footer>` : ''}</div>`; }
  ubicar();
}
function ubicar() { // colgada de su campo; si abajo no entra, sube. En el teléfono la hoja sube desde abajo (estilos.css)
  const f = $('#lf .lf'), M = $('#marco').getBoundingClientRect(), t = $(`[data-lista="${CSS.escape(L.id)}"]`) || L.desde; if (!f || M.width <= 760) return;
  const r = t.getBoundingClientRect(), an = L.carta ? Math.min(640, M.width - 20) : Math.min(380, Math.max(L.menu ? 250 : L.d.color ? 330 : 290, r.width)), abajo = M.bottom - r.bottom - 18, arriba = r.top - M.top - 18, sube = abajo < Math.min(340, f.scrollHeight) && arriba > abajo;
  if (L.carta) { // la carta entra entera: se corre lo justo para no salirse y no tapa la foto de la prenda
    f.style.width = an + 'px'; f.style.maxHeight = M.height - 20 + 'px'; const alto = f.offsetHeight, c = t.closest('.campo')?.getBoundingClientRect() || r;
    return Object.assign(f.style, { left: Math.max(10, Math.min(c.left - M.left, M.width - an - 10)) + 'px', top: Math.max(10, Math.min(r.bottom - M.top + 8, M.height - alto - 10)) + 'px', bottom: 'auto' });
  }
  Object.assign(f.style, { width: an + 'px', left: Math.max(10, Math.min(r.left - M.left, M.width - an - 10)) + 'px', maxHeight: Math.min(L.mz || L.tono ? 520 : 430, sube ? arriba : abajo) + 'px', top: sube ? 'auto' : r.bottom - M.top + 8 + 'px', bottom: sube ? M.bottom - r.top + 8 + 'px' : 'auto' });
}
const dedo = () => matchMedia('(pointer:coarse)').matches || $('#marco').clientWidth <= 760;
function cerrarFlota(enfoca = true) { if (!L) return; const id = CSS.escape(L.id), todos = L.desde?.matches?.('.todos-b'); L = null; pintarFlota(); if (enfoca) $(todos ? `#p-prenda .todos-b[data-v="${id}"]` : `[data-lista="${id}"]`)?.focus({ preventScroll: true }); }

// ---------- hojas ----------
const hoja = (t, sub, cuerpo, pie, cls = '') => `<div class="velo" data-a="velo"><section class="hoja ${cls}" role="dialog" tabindex="-1" aria-modal="true" aria-label="${esc(t)}"><header class="h-cab"><div><h2 class="serif">${t}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div><button class="red" data-a="cerrar-hoja" aria-label="Cerrar">${ic('x')}</button></header><div class="h-cuer">${cuerpo}</div>${pie ? `<footer class="h-pie">${pie}</footer>` : ''}</section></div>`;
const campoQuien = t => `<div class="campo">${lab(t, false)}${elige('quien', S.quien, 'Elige quién')}</div>`;
const noBtn = (t = 'Cancelar') => `<button class="btn sut" data-a="cerrar-hoja">${t}</button>`;
const areaT = (id, ph, val) => `<textarea class="caja area" id="${id}" data-h="txt" placeholder="${ph}" rows="3">${esc(val || '')}</textarea>`;
const falta1 = m => m.dijeron && !m.no && (m.en ? m.n < m.dijeron : !m.n), sobra1 = m => m.dijeron && m.en && m.n > m.dijeron;
const deQue = () => { const m = actual(); return S.hoja.pid ? P(S.hoja.pid) : P(m?.pid || S.p?.pid) || null; };
// Un QR de mentira: se ve como uno y no lleva a ningún lado.
const qr = (() => { let r = '', s = 7; const o = (x, y) => (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16); for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) { s = (s * 1103515245 + 12345) % 2147483648; if (!o(x, y) && s / 2147483648 > .52) r += `<rect x="${x}" y="${y}" width="1.03" height="1.03"/>`; } const e = (x, y) => `<path d="M${x} ${y}h7v7h-7z M${x + 1} ${y + 1}v5h5v-5z" fill-rule="evenodd"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3"/>`; return `<svg class="qr" viewBox="-1 -1 27 27" aria-label="Código QR de ejemplo">${r}${e(0, 0)}${e(18, 0)}${e(0, 18)}</svg>`; })();
const papelito = (t, i) => `<button class="papel" data-a="ver-papel" data-v="${i}" aria-label="Ver ${t}"><b>${t === 'guía' ? 'Guía de remisión' : t === 'boleta' ? 'Boleta de venta' : 'Foto del papel'}</b>${[90, 60, 80, 45, 70, 85, 50].map(w => `<i style="width:${w}%"></i>`).join('')}<u></u></button>`;
const HOJAS = {
  llego() { // si Compras mandó algo y viene en camino, se dice aquí: recibirlo «sin aviso» lo metería dos veces al stock (ADR-0636)
    const cam = S.envios.filter(e => sit(e) === 'camino');
    return hoja('¿Llegó algo sin aviso?', '', `${cam.map(e => `<button class="opc amb" data-a="seguir" data-v="${e.num}">${ic('truck')}<span><b>Hay una compra en camino</b><small>${prendas(faltan(e))}, de ${titulo(e)}. Si es esa, ábrela aquí</small></span>${ic('arrow-right')}</button>`).join('')}
      ${campoQuien('¿Quién cuenta?')}`, `${noBtn('Cancelar')}<button class="btn pri" data-a="nuevo-envio">Empezar a contar</button>`);
  },

  cerrar() {
    const e = S.envios.find(x => x.num === S.hoja.v), pen = pend(e).filter(m => !m.dijeron || m.n), no = e.mods.filter(m => falta1(m) || sobra1(m)), dan = e.mods.reduce((a, m) => a + (m.dan || 0), 0), resp = S.hoja.r || (S.hoja.r = {}), nt = S.hoja.nt || (S.hoja.nt = {}), listo = no.every(m => resp[m.id] && (resp[m.id] !== 'Otro' || nt[m.id]?.trim())), ya = e.mods.filter(m => m.en), sin = no.filter(falta1);
    return hoja('¿La caja quedó vacía?', 'Envío del ' + largo(e.dia), `<div class="tres"><div><b>${num(enSt(e))}</b><small>en el stock</small></div>${[[ya.length, 'modelo', 'modelos'], [new Set(ya.map(m => P(m.pid).m)).size, 'marca', 'marcas']].map(([k, u, v]) => `<div><b>${k}</b><small>${k === 1 ? u : v}</small></div>`).join('')}</div>
      ${pen.length ? `<div class="opc amb" style="box-shadow:none">${ic('triangle-alert')}<span><b>${prendas(pen.reduce((a, m) => a + m.n, 0))} sin llevar al stock</b><small>Si cierras, quedan por terminar</small></span></div>` : ''}
      ${dan ? `<div class="aviso" style="margin:0">${ic('triangle-alert')}${dan === 1 ? '1 dañada, aparte del stock' : dan + ' dañadas, aparte del stock'}</div>` : ''}
      ${sin.length > 2 ? `<div class="reng todos"><span>Todo lo que falta</span>${elige('mot:*', '', 'Poner lo mismo', 'corto')}</div>` : ''}
      ${no.map(m => `<div class="reng con-mot">${tela(P(m.pid))}<span>${esc(P(m.pid).n)}<small>${falta1(m) ? `Faltan ${m.dijeron - m.n} de ${m.dijeron}` : `Sobran ${m.n - m.dijeron}`}</small></span>${elige('mot:' + m.id, resp[m.id], '¿Qué pasó?', 'corto')}${resp[m.id] === 'Otro' ? `<label class="caja"><input data-nt="${m.id}" value="${esc(nt[m.id])}" placeholder="${falta1(m) ? 'Ej. La caja llegó abierta' : 'Ej. Vinieron de otro pedido'}" aria-label="Cuéntalo en una línea"></label>` : ''}</div>`).join('')}
      ${campoQuien('¿Quién cierra?')}`, `${noBtn('Todavía no')}<button class="btn pri" data-a="cerrar-envio" data-v="${e.num}" ${listo ? '' : 'disabled'}>${listo ? 'Sí, cerrar envío' : no.every(falta1) ? 'Di qué pasó con lo que falta' : 'Di qué pasó'}</button>`);
  },
  varios() {
    const l = S.envios.filter(e => sit(e) === 'listo' || S.hoja.ya?.has(e.num)), no = S.hoja.no || (S.hoja.no = new Set()), si = l.filter(e => !no.has(e.num)), va = !!S.hoja.ya;
    return hoja(va ? 'Cerrando' : `Cerrar ${si.length === 1 ? '1 envío' : si.length + ' envíos'}`, `${prendas(si.reduce((a, e) => a + enSt(e), 0))}, todas en el stock`, `<div>${l.map(e => `<button class="reng ${S.hoja.ya?.has(e.num) ? 'hecho' : ''}" role="checkbox" aria-checked="${!no.has(e.num)}" data-a="marca" data-v="${e.num}" data-e="${e.num}" ${va ? 'disabled' : ''}><span class="cas">${ic('check')}</span>${tela(P(e.mods.find(m => m.pid).pid))}<span>${titulo(e)}<small>${largo(e.dia)}</small></span><span class="n">${num(enSt(e))}</span></button>`).join('')}</div>${va ? '' : campoQuien('¿Quién cierra?')}`,
      va ? '' : `${noBtn('Ahora no')}<button class="btn pri" data-a="cerrar-varios" ${si.length ? '' : 'disabled'}>${ic('check')}Cerrar ${si.length === 1 ? '1 envío' : si.length + ' envíos'}</button>`, 'ancha');
  },
  foto() { // la de la prenda o la de un color: tomarla, elegirla, con el celular y sin fondo
    const x = deQue(), h = S.hoja, c = h.v || (h.v = (x.col.find(k => k.f === x.foto) || x.col[0]).n), k = x.col.find(o => o.n === c) || { n: c, f: '', x: hexDe(c) }, sf = !!S.fondo[x.id + '|' + c];
    return hoja(h.qr ? 'Con el celular' : 'Foto de ' + esc(x.n), '', h.qr ? `<div class="qr-c">${qr}<div><b>Apunta con la cámara</b><p class="sub">La foto llega sola a esta pantalla.</p><p class="sub">Vence en 10 minutos</p></div></div>`
      : `${x.col.length > 1 ? `<div class="colores-f" role="group" aria-label="De qué color">${x.col.map(o => `<button data-a="foto-color" data-v="${o.n}" aria-pressed="${o.n === c}">${tela({ ...x, col: [o] }, o.n)}<small>${o.n}</small></button>`).join('')}</div>` : ''}
      <div class="foto-e"><span class="grande ${h.flash ? 'flash' : ''}">${tela({ ...x, col: [k] }, c)}</span><div class="foto-a"><button class="btn pri" data-a="foto-toma">${ic('camera')}Tomar foto</button><button class="btn" data-a="foto-toma">${ic('images')}Elegir de la galería</button><button class="btn no-cel" data-a="foto-qr">${ic('qr-code')}Con el celular</button>${k.f ? `<button class="inter" role="switch" aria-checked="${sf}" data-a="foto-fondo"><i></i><span>Quitar fondo</span></button><button class="btn sut mal" data-a="foto-quita">${ic('trash-2')}Quitar la foto</button>` : ''}</div></div>`,
      h.qr ? `<button class="btn" data-a="foto-qr">Volver</button>` : `<button class="btn pri" data-a="cerrar-hoja">Listo</button>`);
  },
  editar() {
    const x = deQue(), f = S.hoja.f || (S.hoja.f = { n: x.n, cat: x.cat, m: x.m, tej: x.tej || '', pat: x.pat || '', det: x.det || '', tem: x.tem || '', etq: [...(x.etq || [])], cod: x.cod }), ya = f.n !== x.n && todas().find(o => o.id !== x.id && llano(o.n) === llano(f.n));
    return hoja('Editar prenda', '', `<div class="ed-p">${tela(x)}<div class="campo">${lab('Nombre', false)}<label class="caja"><input data-f="n" value="${esc(f.n)}" placeholder="Ej. ${EJ[f.cat] || 'Blusa Lucía'}" aria-label="Nombre"></label><p class="sub" id="ed-ya">${ya ? 'Ya hay otra con ese nombre' : f.cod || 'Su código sale solo'}</p></div></div>
      <div class="par"><div class="campo">${lab('Categoría', false)}${elige('f-cat', icCat(f.cat) + f.cat, 'Elige')}</div><div class="campo">${lab('Marca', false)}${elige('f-m', esc(f.m), 'Elige')}</div></div>${vMasDatos(f, 'f', S.hoja.mas)}
      ${x.cod ? `<p class="sub">El cambio se ve en todas las tiendas.</p>` : ''}`, `${noBtn()}<button class="btn pri" data-a="editar-ok" id="ed-ok" ${f.n.trim() ? '' : 'disabled'}>Guardar</button>`);
  },
  nota: () => vNota(esc(deQue()?.n || actual()?.cat || 'La prenda'), [...(actual()?.notas || []), ...(S.p?.mod ? [] : S.p?.notas || [])]),
  notaEnvio: () => vNota('Envío del ' + largo(E().dia), E().notas),
  compras() { const m = actual(), x = P(m.pid), d = [['Prendas', prendas(m.dijeron)], ['Costo', sol(x.c)], ['Precio sugerido', sol(x.p)], ['Categoría', x.cat], ['Marca', x.m], ['Proveedor', E().prov], ['Descripción', 'Según muestra'], ['Orden', 'OC-000118']]; return hoja('Lo que anotó Compras', esc(x.n), `<div class="datos-l">${d.map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('')}</div><button class="enlace" data-a="hoja" data-v="papeles">Ver los papeles</button>`, `<button class="btn pri" data-a="volver-de-hoja">Listo</button>`); },
  precio() { // solo cuando no todas cuestan igual; lo de siempre se escribe en el pie
    const p = S.p, x = P(p.pid), h = S.hoja; if (!h.por) Object.assign(h, { modo: p.modoP || 'color', por: JSON.parse(JSON.stringify(p.por)), alc: p.alc });
    const v = (k, c) => h.por[k]?.[c] ?? (varios(p) ? '' : p[c]), filas = h.modo === 'color' ? p.cols : p.tallas; filas.forEach(k => h.por[k] = { c: v(k, 'c'), p: v(k, 'p') });
    const cab = (c, t, ult, b) => `<span class="cab-p"><b>${t}</b><small>${ult}</small>${x[c] > 0 && !x.nueva ? `<button class="enlace" data-a="por-igual" data-v="${c}">${b}</button>` : ''}</span>`, caja = (k, c, t) => `<label class="caja"><span>S/</span><input data-por="${k}|${c}" inputmode="decimal" autocomplete="off" value="${esc(h.por[k][c])}" aria-label="${t} de ${k}"></label>`;
    return hoja('Distinto por color o talla', esc(x.n), `<div class="seg ancho" role="group" aria-label="Distinto por">${[['color', 'Por color'], ['talla', 'Por talla']].map(([k, t]) => `<button data-a="p-modo" data-v="${k}" aria-pressed="${h.modo === k}">${t}</button>`).join('')}</div>
      <div class="por"><span></span>${cab('c', 'Costo', ultCosto(x), 'Costó igual')}${cab('p', 'Precio de venta', x.nueva ? '' : 'Hoy se vende a ' + sol(x.p), 'Queda igual')}${filas.map(k => `<b>${h.modo === 'color' ? `<i style="background:${fondoDe(k)}"></i>` : ''}${k}</b>${caja(k, 'c', 'Costo')}${caja(k, 'p', 'Precio')}`).join('')}</div>
      <div class="campo" id="alc" ${porCambia() ? '' : 'hidden'}>${lab('El precio nuevo vale en', false)}<div class="seg ancho" role="group" aria-label="El precio nuevo vale en">${[['sede', 'Solo Trujillo'], ['todas', 'Todas las tiendas']].map(([k, t]) => `<button data-a="p-alc" data-v="${k}" aria-pressed="${h.alc === k}">${t}</button>`).join('')}</div></div>
      ${varios(p) ? `<button class="enlace" data-a="por-fuera">Volver a un solo costo y precio</button>` : ''}`,
      `${noBtn()}<button class="btn pri" id="p-ok" data-a="precio-ok" ${porFalta() ? 'disabled' : ''}>${porFalta() || 'Guardar'}</button>`);
  },
  corregir: () => hoja('¿Qué quedó mal?', `${esc(deQue().n)}, ${prendas(actual().n)}`, `<div class="seis">${[['cantidad', 'Cantidad', 'package'], ['talla', 'Talla', 'ruler'], ['color', 'Color', 'palette'], ['precio', 'Precio o costo', 'badge-dollar-sign'], ['otra', 'Era otra prenda', 'repeat'], ['mas', 'Otra cosa', 'ellipsis']].map(([k, t, i]) => `<button class="opc" data-a="corregir" data-v="${k}">${ic(i)}<b>${t}</b></button>`).join('')}</div>`),
  quitar() { const m = E().mods.find(x => x.id === S.hoja.v), n = m.n; return hoja(`¿Quitar ${esc(m.pid ? P(m.pid).n : m.cat)}?`, '', `<div class="opc" style="box-shadow:none">${m.pid ? tela(P(m.pid), null, 'mini') : ic('package')}<span><b>${m.en ? `Sus ${prendas(n)} salen del stock` : `Ya contaste ${prendas(n)}`}</b><small>Queda en el historial del envío</small></span></div>`, `${noBtn('Dejarla')}<button class="btn mal-p" data-a="quitar-si" data-v="${m.id}">${ic('trash-2')}Quitar</button>`); },
  etqPrenda: () => vEtiquetas(esc(deQue().n), Object.entries(actual().cant).map(([k, n]) => ({ k, n, t: k.replace('|', ', talla '), v: tela({ ...deQue(), col: [colorDeX(deQue(), k.split('|')[0])] }, k.split('|')[0]) }))),
  etqEnvio: () => vEtiquetas('Envío del ' + largo(E().dia), E().mods.filter(m => m.en && m.n).map(m => ({ k: m.id, n: m.n, t: P(m.pid).n, v: tela(P(m.pid)) }))),
  papeles() { const e = E(), h = S.hoja, v = h.ve; return v != null ? hoja('Papeles', '', `<div class="papel-g">${papelito(e.papeles[v], v)}</div>`, `<button class="btn" data-a="ver-papel" data-v="">Volver</button>`) : hoja('Papeles de la compra', e.papeles.length ? pl(e.papeles.length, 'papel', 'papeles') : 'Todavía no hay ninguno', `<div class="papeles">${e.papeles.map(papelito).join('')}<button class="papel nuevo" data-a="papel-nuevo">${ic('camera')}<b>Tomar foto</b></button><button class="papel nuevo" data-a="papel-nuevo">${ic('paperclip')}<b>Subir PDF</b></button></div>`, `<button class="btn pri" data-a="cerrar-hoja">Listo</button>`); },
  datos() { const e = E(), h = S.hoja; if (!h.ini) Object.assign(h, { ini: true, prov: e.prov, f: { guia: e.guia }, txt: '' }); const cambia = e.prov && h.prov !== e.prov; return hoja('Proveedor y guía', 'Envío del ' + largo(e.dia), `<div class="campo">${lab('Proveedor', false)}${elige('prov', esc(h.prov), 'Vienen de varios')}</div>${cambia ? `<div class="campo">${lab('¿Por qué cambia?', false)}${areaT('dat-t', 'Ej. La guía dice otro proveedor', h.txt)}</div>` : ''}<div class="campo">${lab('Número de guía', false)}<label class="caja"><input data-f="guia" value="${esc(h.f.guia)}" placeholder="Ej. T001-000342" aria-label="Número de guía"></label></div><button class="enlace" data-a="hoja" data-v="papeles">Papeles de la compra</button>`, `${noBtn()}<button class="btn pri" id="dat-ok" data-a="datos-ok" ${cambia && !h.txt.trim() ? 'disabled' : ''}>Guardar</button>`); },
  historial: () => hoja('Historial', 'Envío del ' + largo(E().dia), `<div class="tiempo">${E().hist.map(([t, q, d]) => `<div><u>${q[0]}</u><span><b>${esc(t)}</b><small>${q}, ${d}</small></span></div>`).join('')}</div>`, `<button class="btn pri" data-a="cerrar-hoja">Listo</button>`),
  cancelar: () => hoja('Cancelar ' + cod(E()), conto(E()) ? `Se descartan ${prendas(conto(E()))} contadas.` : 'No entra nada al stock.', `<div class="campo">${lab('¿Por qué?', false)}${areaT('can-t', 'Ej. Se abrió por error', S.hoja.txt)}</div>`, `${noBtn('Seguir contando')}<button class="btn mal-p" id="can-ok" data-a="cancelar-ok" ${S.hoja.txt?.trim() ? '' : 'disabled'}>Cancelar recepción</button>`),
  reabrir: () => hoja('Reabrir ' + cod(E()), 'Lo que ya entró al stock no se toca.', `<div class="campo">${lab('¿Por qué?', false)}${areaT('rea-t', 'Ej. Encontramos las 2 que faltaban', S.hoja.txt)}</div>${campoQuien('¿Quién reabre?')}`, `${noBtn()}<button class="btn pri" id="rea-ok" data-a="reabrir-ok" ${S.hoja.txt?.trim() ? '' : 'disabled'}>Reabrir</button>`),
  recibido() { const t = {}; S.envios.forEach(e => e.mods.filter(m => m.en && m.pid).forEach(m => { const k = P(m.pid).m; t[k] ||= [0, new Set(), m.pid]; t[k][0] += m.n; t[k][1].add(e.num); })); const l = Object.entries(t).sort((a, b) => b[1][0] - a[1][0]), max = l[0][1][0]; return hoja('Todo lo recibido', prendas(l.reduce((a, x) => a + x[1][0], 0)) + ' desde el 10 de noviembre', `<div>${l.map(([m, [n, e, pid]]) => `<div class="reng">${tela(P(pid))}<span style="flex:1">${m}<small>${pl(e.size, 'envío', 'envíos')}</small><span class="tubo" style="display:block;margin-top:6px"><i style="width:${n / max * 100}%"></i></span></span><b class="n">${num(n)}</b></div>`).join('')}</div>`, '', 'ancha'); },
  sinid: () => hoja('Contar sin decir cuál', 'Queda por terminar en este envío', `<div class="campo">${lab('¿Qué son?', false)}${elige('si-cat', S.hoja.cat ? icCat(S.hoja.cat) + S.hoja.cat : '', 'Elige la categoría')}</div><div class="cuantos"><button class="red" data-a="si-n" data-v="-1" aria-label="Quitar 1">${ic('minus')}</button><strong class="serif">${S.hoja.n}</strong><button class="red" data-a="si-n" data-v="1" aria-label="Sumar 1">${ic('plus')}</button></div>`, `${noBtn()}<button class="btn pri" data-a="si-ok" ${S.hoja.cat ? '' : 'disabled'}>${S.hoja.cat ? 'Guardar' : 'Elige qué son'}</button>`),
  todo: () => hoja('Todo lo que ya hacía', 'Tócalo para verlo en la maqueta', TODO.map(([g, l]) => `<div class="todo-g"><p class="titulin">${g}</p>${l.map(([t, d, a]) => `<button class="reng" data-a="lleva" data-v="${a}" ${a ? '' : 'disabled'}><span>${t}<small>${d}</small></span>${a ? ic('chevron-right') : ''}</button>`).join('')}</div>`).join(''), '', 'ancha'),
  notas: () => hoja('Qué cambia', 'Medido en producción el 29 de diciembre, solo leyendo', `<div class="tres"><div><b>18</b><small>envíos abiertos en Trujillo</small></div><div><b>13</b><small>ya completos en el stock</small></div><div><b>8 min</b><small>por modelo, lo habitual</small></div></div>
    <div class="nota-l">${[['La portada dice qué falta de verdad', 'Solo 3 tienen algo pendiente. Los 13 terminados se cierran aparte y los 2 vacíos se anulan.'], ['Contar y repartir es un solo gesto', 'Sacas la prenda y tocas su talla. Hoy se cuenta el total y después se reparte: se toca dos veces lo mismo.'], ['La foto busca la prenda', 'Muestra las parecidas del catálogo antes de crear una nueva. Así no se crea dos veces la misma.'], ['El costo y el precio se escriben siempre', 'La caja sale vacía y lo último queda al lado. Si no cambió, un toque. Desde que esa caja se escondió, 75 de 108 reposiciones entraron sin costo.'], ['Un campo, tenga 5 opciones o 500', 'Categoría, marca, color, talla y persona se eligen en el mismo campo con buscador. En la pantalla queda solo lo elegido.'], ['La lista no crece', 'Lo que falta va arriba; lo contado se junta por categoría. Mide lo mismo con 14 modelos que con 212. Pruébalo con «Mucho volumen».'], ['Nada de lo de hoy se fue', 'Lo de siempre está a la vista (foto, lápiz, quitar, nota) y lo que se usa poco, en «Más acciones».'], ['Cerrar es una pregunta', '«¿La caja quedó vacía?» Solo se detiene si algo no cuadra. Los atrasados se cierran juntos.']].map(([a, b], i) => `<u>${i + 1}</u><b>${a}</b><p>${b}</p>`).join('')}</div>
    <p class="sub">De ejemplo: las marcas, los proveedores, las personas, los costos, los precios, el envío en camino y qué prenda vino en cada envío. La búsqueda por foto y «Quitar fondo» están simulados.</p>`, `<button class="btn pri" data-a="cerrar-hoja">Entendido</button>`, 'ancha'),
};
const colorDeX = (x, n) => x.col.find(k => k.n === n) || { n, f: '', x: hexDe(n) };
const porFilas = () => S.hoja.modo === 'color' ? S.p.cols : S.p.tallas;
const porFalta = () => { const n = porFilas().reduce((a, k) => a + ['c', 'p'].filter(c => !(+S.hoja.por[k]?.[c] > 0)).length, 0); return n ? 'Falta llenar ' + n : ''; };
const porCambia = () => { const x = P(S.p.pid); return !x.nueva && porFilas().some(k => +S.hoja.por[k]?.p > 0 && +S.hoja.por[k].p !== x.p); };
const vRaro = (c, x) => `<div class="opc amb raro">${ic('triangle-alert')}<span><b>Antes pagabas ${sol(x.c)}</b><small>¿Está bien escrito?</small></span><span class="fil"><button class="btn" data-a="p-si">Sí, pagué ${sol(c)}</button></span></div>`;
const vNota = (de, l) => { const h = S.hoja, o = OBS.find(k => k[0] === h.tipo); return hoja('Anotar algo', de, `<div class="campo ${h.tipo ? '' : 'sg'}">${lab('¿Qué pasó?')}${elige('obs', h.tipo, 'Elige qué pasó')}</div><div class="campo ${h.tipo && !h.txt?.trim() ? 'sg' : ''}" id="obs-c">${lab('Cuéntalo')}${areaT('obs-t', o ? o[1] : 'Primero elige qué pasó', h.txt)}</div>${l.length ? `<div class="tiempo">${l.map(n => `<div><u>${n.q[0]}</u><span><b>${n.t}</b><small>«${esc(n.x)}» ${n.q}, hoy</small></span></div>`).join('')}</div>` : ''}`, `${noBtn()}<button class="btn pri" id="obs-ok" data-a="nota-ok" ${h.tipo && h.txt?.trim() ? '' : 'disabled'}>Guardar nota</button>`); };
const vEtiquetas = (de, l) => { const h = S.hoja, q = h.et || (h.et = Object.fromEntries(l.map(r => [r.k, r.n]))), n = Object.values(q).reduce((a, b) => a + b, 0); return hoja('Elegir etiquetas', de, `<div>${l.map(r => `<div class="reng"><button role="checkbox" class="marca-e" aria-checked="${q[r.k] > 0}" data-a="et-si" data-v="${r.k}" data-n="${r.n}"><span class="cas">${ic('check')}</span>${r.v}<span>${esc(r.t)}<small>${r.n === 1 ? 'Entró 1' : 'Entraron ' + r.n}</small></span></button><span class="paso-n"><button data-a="et-n" data-v="${r.k}" data-n="-1" aria-label="Una menos">${ic('minus')}</button><b>${q[r.k]}</b><button data-a="et-n" data-v="${r.k}" data-n="1" aria-label="Una más">${ic('plus')}</button></span></div>`).join('')}</div>`, `${noBtn()}<button class="btn pri" data-a="imprimir" data-v="${n}" ${n ? '' : 'disabled'}>${ic('printer')}Imprimir ${pl(n, 'etiqueta', 'etiquetas')}</button>`, 'ancha'); };

// ---------- «Todo lo que ya hacía»: cada función de hoy y dónde quedó ----------
const TODO = [
  ['La prenda', [['Eliminar una prenda', '«Quitar», arriba de la prenda, o en su «⋯» de la lista', 'quitar'], ['Cambiar la foto', 'Toca la foto. Tomarla, de la galería o con el celular', 'foto'], ['Foto de cada color', 'Toca la foto del color', 'foto-color'], ['Quitar el fondo de la foto', 'En la misma hoja de la foto', 'foto'], ['Editar nombre, categoría y marca', 'El lápiz junto al nombre', 'editar'], ['Tejido, patrón, temporada, etiquetas y detalle', '«Más datos», al crear y al editar', 'editar-mas'], ['Es otra prenda', 'Debajo del nombre', 'contar'], ['Anotar algo', '«Nota», arriba de la prenda', 'nota'], ['Ver lo que anotó Compras', 'Debajo del nombre, si Compras la anotó', 'compras'], ['Crear una prenda nueva', '«Es nueva», y avisa si ya existe', 'nueva'], ['Crear una marca o un proveedor', 'Se escribe en el buscador del campo', 'marca'], ['Igual que la anterior', 'Arriba de la prenda nueva', 'nueva']]],
  ['Contar', [['Escribir la cantidad', 'Toca el número de la talla y escríbelo', 'escribir'], ['Agregar o quitar colores', '«Color», con buscador, o la «×» de cada uno', 'colores'], ['Combinar colores', '«Color» y ahí «Combinar», o escribe «negro con crema»', 'combinar'], ['Ver todos los colores', '«Todos», al final del campo o junto al buscador', 'carta'], ['Crear un color nuevo', 'Se escribe en el buscador de colores y eliges el tono', 'color-nuevo'], ['Agregar o quitar tallas', '«Tallas», o la «×» de cada una', 'tallas'], ['Llegó dañada, con o sin arreglo', '«Dañada», en las tallas', 'danada'], ['Llegaron todas las avisadas', 'El visto de cada fila', 'aviso'], ['No llegó nada', 'En el «⋯» de la fila', 'menu-aviso'], ['Poner en cero', 'En el «⋯» de la prenda', 'menu'], ['Dejar tallas o prenda para después', 'En el «⋯» de la prenda', 'menu'], ['Contar sin decir cuál es', 'Debajo de las parecidas', 'sinid'], ['Contar entre varias personas', 'La fila dice quién la tiene', 'ocupada'], ['Buscar, filtrar y ordenar', 'Arriba de la lista. También por categoría', 'ver']]],
  ['Costo, precio y etiquetas', [['Escribir el costo y el precio', 'Abajo, siempre a la vista, con el último al lado', 'tocar'], ['Aviso de costo raro', 'Al escribir un costo muy distinto', 'precio-raro'], ['Distinto por color o por talla', 'Junto al precio, o en el «⋯» de la prenda', 'precio-color'], ['Solo esta sede o todas', 'Al escribir un precio distinto', 'precio-sede'], ['Llevar con o sin imprimir', 'El botón «Etiquetas» antes de llevar', 'contar'], ['Elegir cuántas etiquetas', 'En la prenda que ya entró', 'etiquetas'], ['Corregir lo que ya entró', '«Corregir», y dices qué quedó mal', 'corregir'], ['Bajar al piso o ajustar stock', 'En el «⋯» de la prenda que ya entró', 'menu-stock'], ['Dueño de la prenda', 'Igual que hoy: solo sale en sedes compartidas', '']]],
  ['El envío', [['Ver lo registrado y volver', 'A la izquierda; en el celular, «Registradas»', 'registradas'], ['Proveedor y guía, con motivo', '«⋯» del envío', 'datos'], ['Papeles de la compra', '«⋯» del envío', 'papeles'], ['Recibir sin aviso', '«Sin aviso», arriba en la portada', 'llego'], ['Abrir la compra en camino', 'En la portada, «En camino»', 'camino'], ['Etiquetar las prendas de BHKM', '«Prendas de BHKM», arriba en la portada', 'bhkm'], ['Traslado que viene de otra sede', 'Igual que hoy: el aviso sale solo cuando viene uno', ''], ['Cancelar la recepción', '«⋯» del envío, si nada entró al stock', 'cancelar'], ['Qué faltó y qué sobró', 'Al cerrar', 'faltantes'], ['Historial', '«⋯» del envío', 'historial'], ['Lo pendiente de un envío cerrado', '«Hacer ahora», al abrirlo', 'cerrado'], ['Reabrir', 'Al abrir uno cerrado', 'reabrir'], ['Filtrar envíos y ver todo lo recibido', 'En la portada', 'filtros']]],
];

let volverA = null;
function pintarHoja(quieta) {
  const c = $('#capa'); if (!S.hoja) { c.innerHTML = ''; volverA?.isConnected && volverA.focus(); volverA = null; return; }
  const y = $('.h-cuer', c)?.scrollTop || 0, dentro = !!c.firstChild; if (!dentro) volverA = document.activeElement;
  c.innerHTML = HOJAS[S.hoja.t](); if (dentro || quieta) { $$('.velo,.hoja', c).forEach(x => x.style.animation = 'none'); $('.h-cuer', c).scrollTop = y; } else $('.hoja', c).focus({ preventScroll: true });
}
const abrir = (t, v, x) => { cerrarFlota(false); $('#aviso').innerHTML = ''; S.hoja = { t, v, ...x }; pintarHoja(); };
const cerrarHoja = () => { S.hoja = null; pintarHoja(); };
let tAviso;
function avisar(texto, foto_) { clearTimeout(tAviso); const a = $('#aviso'); a.innerHTML = `<div class="tostada"><span>${texto}</span>${foto_ ? '<button data-a="deshacer">Deshacer</button>' : '<button data-a="cerrar-aviso" aria-label="Cerrar">Listo</button>'}</div>`; a.foto = foto_; tAviso = setTimeout(() => a.innerHTML = '', 6000); }
const guardar = () => { const { hoja: _, ...r } = S; return JSON.stringify(r); };
const anotar = (e, t) => e.hist.unshift([t, S.quien, 'hoy']);

// ---------- acciones ----------
/** Antes de soltar la prenda que se está contando, se guarda. */
const pausar = () => { if (aMedias(S.p)) S.pausas.push({ env: S.env, p: S.p }); S.p = null; };
const tomar = p => { S.pausas = S.pausas.filter(x => x.p !== p); return p; };
const enEspera = () => S.pausas.findLast(x => x.env === S.env)?.p;
function abrirEnvio(n, seguir) {
  pausar();
  const e = S.envios.find(x => x.num === n); if (sit(e) === 'camino') { e.estado = 'abierto'; e.hace = 'Hoy'; anotar(e, 'Se abrió el envío'); }
  Object.assign(S, { ruta: 'mesa', env: n, p: null, ver: verDe(e), cara: 'lista', hoja: null, tras: null }); pintarHoja();
  const m = e.estado === 'abierto' && pend(e)[0], van = enEspera(); if (van) { S.p = tomar(van); if (seguir) S.cara = 'prenda'; } else if (m) { abrirMod(m.id); if (!seguir) S.cara = 'lista'; } else if (e.estado === 'abierto' && !e.mods.length) { S.p = nuevaP(); S.cara = 'prenda'; }
  if (e.estado === 'cerrado') S.cara = 'prenda';
  pintar();
}
function abrirMod(id) {
  const m = E().mods.find(x => x.id === id), van = S.pausas.find(x => x.p.mod === id)?.p; S.cara = 'prenda';
  if (van) { S.p = tomar(van); return; }
  if (m.en || m.no) { S.p = nuevaP({ mod: id, paso: 'ver', pid: m.pid }); return; }
  S.p = nuevaP({ mod: id, meta: m.n || m.dijeron, cat: m.cat || null }); if (m.pid) elegir(m.pid);
}
function elegir(pid) { const x = P(pid), p = S.p; if (p.pid !== pid) Object.assign(p, { cant: {}, dan: {}, hist: [], por: {}, modoP: '', si: 0, c: x.nueva ? x.c.toFixed(2) : '', p: x.nueva ? x.p.toFixed(2) : '' }); Object.assign(p, { pid, paso: 'cuantas', cols: x.col.length > 6 ? x.col.slice(0, 4).map(c => c.n) : x.col.map(c => c.n), tallas: x.t.slice(), q: '' }); }
const pintarLista = () => { const l = $('[data-sc=lista]')?.scrollTop || 0; $('#p-lista').innerHTML = vLista(); $('[data-sc=lista]').scrollTop = l; $('#mesa-cab').innerHTML = vCab(); };
const pintarPrenda = () => { const z = $('#p-prenda'), k = [S.p?.paso, S.p?.pid, S.p?.mod].join(); z.innerHTML = vPrenda(); if (z.dataset.k !== k) { z.dataset.k = k; z.scrollTop = 0; } pintarLista(); $('.mitades').dataset.cara = S.cara; };
const celda = k => $(`.celda[data-k="${CSS.escape(k)}"]`);
/** Totales, pie y deshacer: lo que cambia con cada cantidad, tocada o escrita. */
function cuentas(k) {
  const p = S.p, co = k.split('|')[0];
  $(`[data-fila="${CSS.escape(co)}"]`).textContent = p.tallas.reduce((a, x) => a + (p.cant[co + '|' + x] || 0), 0) || '';
  $('#total').innerHTML = vTotal(); $('#tot').classList.add('pop'); $('#pie').innerHTML = vPie(); $('#deshace').disabled = !p.hist.length;
}
function trasToque(k) {
  const c = celda(k), a = document.activeElement, donde = c.contains(a) && (a.dataset.cant ? '.num input' : '.mas'), [co, t] = k.split('|');
  c.outerHTML = vCelda(co, t); if (donde) celda(k).querySelector(donde).focus({ preventScroll: true });
  celda(k).querySelector('.num input,.mas span')?.classList.add('pop'); cuentas(k);
}
function anota(k, n) { const p = S.p; if (n) p.cant[k] = n; else delete p.cant[k]; if ((p.dan[k] || 0) > n) { if (n) p.dan[k] = n; else delete p.dan[k]; } }
function poner(k, n) { const p = S.p, a = p.cant[k] || 0; n = Math.max(0, Math.min(999, n)); if (n === a) return; p.hist.push([k, a, p.dan[k] || 0]); anota(k, n); trasToque(k); }
/** Escrita a mano: la caja no se vuelve a dibujar, para no perder el cursor. Todo lo escrito de una vez se deshace de una vez. */
function escribir(t) {
  delete t.dataset.recien; const p = S.p, k = t.dataset.cant, a = p.cant[k] || 0, limpio = t.value.replace(/\D/g, '').slice(0, 3), n = +limpio; if (t.value !== limpio) t.value = limpio; if (n === a) return;
  if (!t.dataset.abierta) { t.dataset.abierta = 1; p.hist.push([k, a, p.dan[k] || 0]); } anota(k, n);
  const c = celda(k); if (n) c.dataset.n = n; else delete c.dataset.n; const d = p.dan[k], r = c.querySelector('.rot'); if (r) d ? r.textContent = d : r.remove(); cuentas(k);
}
/** De una talla a la de al lado. Al final de todo sigue el costo. */
function moverCelda(k, df, dc, sigue) {
  const p = S.p, [co, t] = k.split('|'); let i = p.cols.indexOf(co) + df, j = p.tallas.indexOf(t) + dc;
  if (sigue && j >= p.tallas.length) { j = 0; i++; } if (sigue && i >= p.cols.length) return void $('#pie [data-d]')?.focus();
  const a = p.cols[i], b = p.tallas[j]; if (a && b) celda(a + '|' + b).querySelector('.num input,.mas').focus();
}
function volar(id) {
  const o = [...$$('.cuantas .izq .tela'), $('.mini-f .tela')].find(x => x?.offsetParent), m = $('#marco'), destino = () => $(`.mod[data-v="${id}"] .tela`) || $('.cat.nuevo .pila .tela:last-child'), t = destino(); if (!o || !t || matchMedia('(prefers-reduced-motion:reduce)').matches || !t.offsetParent) return null;
  const M = m.getBoundingClientRect(), a = o.getBoundingClientRect(), c = o.cloneNode(true); c.className += ' vuela'; Object.assign(c.style, { left: a.left - M.left + 'px', top: a.top - M.top + 'px', width: a.width + 'px', height: a.height + 'px' });
  return () => { const d = destino(); if (!d) return; const b = d.getBoundingClientRect(); m.append(c); c.animate([{ transform: 'none' }, { transform: `translate(${b.left - a.left}px,${b.top - a.top}px) scale(${b.width / a.width})` }], { duration: 440, easing: 'cubic-bezier(.32,.72,.24,1)' }); setTimeout(() => c.remove(), 450); c.style.transformOrigin = '0 0'; };
}
const siguiente = () => { const e = E(), sig = pend(e)[0], van = enEspera(); if (van) S.p = tomar(van); else if (sig) { const c = S.cara; abrirMod(sig.id); S.cara = c; } else S.p = e.aviso ? null : nuevaP(); };
function llevar() {
  const antes = guardar(), p = S.p, e = E(), n = totP(), d = totD(); let m = p.mod && e.mods.find(x => x.id === p.mod);
  if (!m) { m = mod(null, 0, false); e.mods.unshift(m); }
  const resto = m.dijeron ? 0 : (p.corr ? 0 : p.meta - n), cat = m.cat, x = P(p.pid), col = x.col.slice();
  p.cols.forEach(c => { if (!col.some(k => k.n === c)) col.push({ n: c, f: '', x: hexDe(c) }); });
  const pri = Object.values(p.por)[0] || p; cambiar(p.pid, { c: +pri.c, p: +pri.p, dia: 'hoy', t: p.tallas.slice(), col });
  Object.assign(m, { pid: p.pid, n: n - d, dan: d, arreglo: p.arreglo, cant: Object.fromEntries(Object.entries(p.cant).map(([k, v]) => [k, v - (p.dan[k] || 0)]).filter(([, v]) => v)), en: true, con: '', hoy: true, por: S.quien, nuevo: m.nuevo || !!x.nueva, notas: [...m.notas, ...(p.mod ? [] : p.notas)] });
  if (resto > 0) e.mods.unshift(mod(null, resto, false, { cat: cat || x.cat }));
  anotar(e, `${prendas(n - d)} de ${x.n} al stock`);
  S.tras = m.id; pintarLista(); const ir = volar(m.id); siguiente(); pintarPrenda(); ir && ir(); S.tras = null;
  avisar(n === d ? `${pl(d, 'dañada', 'dañadas')} aparte del stock` : `${prendas(n - d)} en el stock${S.etq ? ' y sus etiquetas' : ''}`, antes);
}
let turno = 0; const FOTOS_DEMO = ['p0', 'p17', 'p36', 'p41'];
/** Otra foto del catálogo de la misma categoría: hace de «la foto que acabas de tomar». */
const otraFoto = (cat, f) => { const l = CATALOGO.filter(x => x.cat === cat && x.foto && x.foto !== f), t = l.length ? l : CATALOGO.filter(x => x.foto !== f); return t[turno++ % t.length].foto; };
function ponerFoto(f) { const x = deQue(), c = S.hoja.v, era = x.col.find(k => k.n === c), princ = !x.foto || era?.f === x.foto; cambiar(x.id, { col: x.col.some(k => k.n === c) ? x.col.map(k => k.n === c ? { ...k, f } : k) : [...x.col, { n: c, f, x: hexDe(c) }], ...(princ ? { foto: f || x.col.find(k => k.n !== c && k.f)?.f || '' } : {}) }); }
const repintar = () => { S.ruta === 'mesa' ? pintarPrenda() : pintar(); };
const A = {
  // el campo con buscador y los menús
  lista(v, b) { L = { id: v, d: lista(v), q: '', desde: b }; pintarFlota(); if (!dedo()) $('#lf-q')?.focus(); else $('#lf .lf-op')?.focus({ preventScroll: true }); },
  // todos los colores a la vista: desde el campo la abre, al lado del buscador va y vuelve
  carta(v, b) { const ya = !!L; if (!ya) L = { id: v, d: lista(v), q: '', desde: b }; L.carta = !L.carta; L.vio = ''; L.q = ''; pintarFlota(); $(L.carta ? '#lf .todos-b' : dedo() ? '#lf .todos-b' : '#lf-q')?.focus({ preventScroll: true }); },
  // combinar y crear un color, dentro de la misma lista
  mz() { L.mz = []; L.q = ''; pintarFlota(); if (!dedo()) $('#lf-q')?.focus(); }, 'mz-no'() { L.mz = L.tono = null; L.q = ''; pintarFlota(); if (!dedo()) $('#lf-q')?.focus(); },
  'mz-leer'() { sumarMezcla(leerMezcla(L.q)); }, 'mz-ok'() { sumarMezcla(L.mz); },
  'tono-x'(v) { L.tono.x = v; pintarFlota(); $(`#lf [data-v="${v}"]`)?.focus({ preventScroll: true }); }, 'tono-ok'() { const { n, x } = L.tono; S.tonos[n] = x; L.tono = null; L.q = ''; if (!L.d.val().includes(n)) L.d.pon(n); L.d = lista(L.id); pintarFlota(); $('#lf footer .pri')?.focus({ preventScroll: true }); },
  opcion(v) { L.vio = v; if (L.mz) { alternar(L.mz, v); L.q = ''; const y = $('.lf-c').scrollTop; pintarFlota(); $('.lf-c').scrollTop = y; return L.carta ? $(`#lf .tn[data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }) : dedo() ? 0 : $('#lf-q')?.focus({ preventScroll: true }); } const y = $('.lf-c')?.scrollTop; L.d.pon(v); if (!L) return; if (!L.d.multi) return cerrarFlota(); L.d = lista(L.id); $('.lf-c').innerHTML = pintarOps(); $('.lf-c').scrollTop = y; if (L.carta) $('#lf .dice').innerHTML = vDice(v); $(`#lf [data-a=opcion][data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }); ubicar(); },
  'opcion-nueva'() { const v = L.q.trim(); if (L.d.color) { L.tono = { n: v[0].toUpperCase() + v.slice(1), x: '' }; return pintarFlota(); } L.d.pon(v[0].toUpperCase() + v.slice(1), true); cerrarFlota(); },
  menu(v, b) { const [k, id] = v.split(':'); L = { id: v, menu: true, items: MENUS[k](id), q: '', desde: b }; pintarFlota(); $('#lf .lf-op:not(:disabled)')?.focus({ preventScroll: true }); },
  'del-menu'(v, b) { const x = b.dataset.x; cerrarFlota(); A[v](x); }, 'cerrar-lista': () => cerrarFlota(),
  'de-fila'(v) { const [id, t] = v.split('|'); if (id && S.p?.mod !== id) { const c = S.cara; pausar(); abrirMod(id); if ($('#marco').clientWidth <= 760) S.cara = c; pintarPrenda(); } A.hoja(t); },
  hoja(v) { if (v === 'papeles' && S.hoja) return abrir(v, null, { antes: S.hoja }); abrir(v); }, 'volver-de-hoja': () => cerrarHoja(),
  // portada
  portada() { if (S.ruta === 'mesa') pausar(); Object.assign(S, { ruta: 'portada', p: null }); pintar(); }, llego: () => abrir('llego'), bhkm: () => avisar('Abre la pantalla de etiquetar de BHKM, igual que hoy'),
  tab(v) { S.tab = v; S.q = ''; S.pag = 12; pintar(); }, abrir: v => abrirEnvio(+v), seguir: v => abrirEnvio(+v, true), 'quita-fil'(v) { alternar(S.fil, v); pintar(); }, 'limpia-fil'() { S.fil = []; pintar(); },
  atras() { if ($('#marco').clientWidth <= 760 && S.cara === 'prenda' && (S.p?.paso === 'ver' || E().mods.length && E().estado === 'abierto')) { S.cara = 'lista'; pintarPrenda(); } else A.portada(); },
  'nuevo-envio'() { const n = Math.max(...S.envios.map(e => e.num)) + 1; S.envios.unshift({ num: n, dia: '29 dic', hace: 'Hoy', estado: 'abierto', aviso: false, mods: [], prov: '', guia: '', notas: [], papeles: [], hist: [['Se abrió el envío', S.quien, 'hoy']] }); abrirEnvio(n, true); },
  anular(v) { const a = guardar(), e = S.envios.find(x => x.num === +v); e.estado = 'anulado'; pintar(); avisar(cod(e) + ' anulado', a); },
  // la lista del envío
  otra() { pausar(); S.p = nuevaP(); S.cara = 'prenda'; pintarPrenda(); }, 'otra-de'(v) { pausar(); S.p = nuevaP({ cat: v }); S.cara = 'prenda'; pintarPrenda(); },
  mod(v) { if (S.p?.mod === v && aMedias(S.p)) S.cara = 'prenda'; else { pausar(); abrirMod(v); } pintarPrenda(); },
  retoma(i) { const p = sinLlevar()[+i]; if (p !== S.p) { pausar(); S.p = tomar(p); } S.cara = 'prenda'; pintarPrenda(); },
  /** En el celular: contar, o ver lo registrado. Ir y volver no cambia nada de lo que se cuenta. */
  cara(v) { cerrarFlota(false); if (v === 'prenda' && S.p?.paso === 'ver') { S.p = null; if (E().estado === 'abierto') siguiente(); } S.cara = v; pintarPrenda(); },
  filtro() { const f = S.ver.f; S.ver.f = f.length === 1 && f[0] === 'falta' ? [] : ['falta']; if ($('#marco').clientWidth <= 760) S.cara = 'lista'; pintarPrenda(); }, 'limpia-ver'() { Object.assign(S.ver, { q: '', f: [] }); pintarLista(); },
  'abre-cat'(v) { const x = S.ver.ab, m = actual(); if (!x.includes(v) && m?.en && P(m.pid).cat === v) S.p = pend(E()).length ? (abrirMod(pend(E())[0].id), S.p) : nuevaP(); else alternar(x, v); $('#marco').clientWidth <= 760 && (S.cara = 'lista'); pintarPrenda(); $(`.cat-f[data-v="${CSS.escape(v)}"]`)?.focus({ preventScroll: true }); },
  'mas-mods'() { S.ver.tope += 20; pintarLista(); }, 'mas-env'() { S.pag += 12; $('#filas').innerHTML = vFilas(); },
  llegaron(v) { const a = guardar(), m = E().mods.find(x => x.id === v); m.n = m.dijeron; m.con = ''; if (S.p?.mod === v) { const c = S.cara; abrirMod(v); S.cara = c; } pintarPrenda(); avisar(`Llegaron las ${m.n}. Faltan sus tallas`, a); },
  'no-llego'(v) { const a = guardar(), e = E(), m = e.mods.find(x => x.id === v); m.no = 'No vino'; m.n = 0; anotar(e, `No vino ${P(m.pid).n}`); if (S.p?.mod === v) siguiente(); pintarPrenda(); avisar(`${esc(P(m.pid).n)}: no vino`, a); },
  'si-llego'(v) { const m = E().mods.find(x => x.id === v); m.no = ''; abrirMod(v); pintarPrenda(); },
  despues() { S.cara = 'lista'; S.p = nuevaP(); pintarPrenda(); avisar('Queda por terminar'); }, 'sigo-yo'() { actual().con = ''; pintar(); },
  'en-cero'() { const a = guardar(); Object.assign(S.p, { cant: {}, dan: {}, hist: [] }); pintarPrenda(); avisar('Conteo en cero', a); },
  'quitar-prenda'(v) { const e = E(), m = e.mods.find(x => x.id === (v || S.p?.mod)); if (!m) { const a = guardar(), n = P(S.p.pid)?.n; S.p = nuevaP(); pintarPrenda(); return avisar(`${esc(n || 'La prenda')} quitada`, a); } if (m.en || m.n) return abrir('quitar', m.id); A['quitar-si'](m.id); },
  'quitar-si'(v) { const a = guardar(), e = E(), m = e.mods.find(x => x.id === v), n = m.pid ? P(m.pid).n : m.cat; e.mods = e.mods.filter(x => x.id !== v); S.pausas = S.pausas.filter(x => x.p.mod !== v); anotar(e, `Se quitó ${n}${m.en ? ` y salieron ${prendas(m.n)} del stock` : ''}`); cerrarHoja(); if (S.p?.mod === v || !S.p) siguiente(); pintarPrenda(); avisar(`${esc(n)} quitada${m.en ? ' del stock' : ''}`, a); },
  // cuál es
  'paso-cual'() { S.p.paso = 'cual'; if (!S.p.cat && S.p.pid) S.p.cat = P(S.p.pid).cat; pintarPrenda(); }, 'volver-cual'() { S.p.paso = 'cual'; pintarPrenda(); },
  foto() { const p = S.p; p.foto = p.cat === 'Faldas' ? 'p1' : p.cat === 'Carteras' ? 'p43' : p.nueva?.cat ? (CATALOGO.find(x => x.cat === p.nueva.cat && x.id !== p.foto) || CATALOGO[0]).id : FOTOS_DEMO[turno++ % 4]; if (!p.meta) p.cat = P(p.foto).cat; const n = p.nueva; if (n && !n.cat) { n.cat = p.cat; n.t = TALLAS[n.cat].slice(); } if (n && !n.cols.length) n.cols = [P(p.foto).col[0].n]; p.q = ''; p.flash = true; pintarPrenda(); p.flash = false; },
  elegir(v) { elegir(v); pintarPrenda(); },
  'sin-id'() { const p = S.p; if (p.meta) return A.despues(); abrir('sinid', null, { n: 1, cat: p.cat }); },
  'si-n'(v) { S.hoja.n = Math.max(1, S.hoja.n + +v); pintarHoja(1); },
  'si-ok'() { const a = guardar(), h = S.hoja; E().mods.unshift(mod(null, h.n, false, { cat: h.cat })); cerrarHoja(); S.p = nuevaP(); pintarPrenda(); avisar(`${h.n} de ${h.cat} por terminar`, a); },
  // prenda nueva
  'es-nueva'() { const p = S.p; p.paso = 'nueva'; p.nueva = p.nueva || { n: '', cat: p.cat || '', m: '', c: '', p: '', cols: p.foto ? [P(p.foto).col[0].n] : [], t: (TALLAS[p.cat] || []).slice(), tej: '', pat: '', det: '' }; if (p.q) p.nueva.n = p.q; pintarPrenda(); },
  'n-sinfoto'() { S.p.nueva.sinFoto = true; pintarPrenda(); }, 'n-col'(v) { alternar(S.p.nueva.cols, v); pintarPrenda(); }, 'n-etq-x'(v) { alternar(S.p.nueva.etq, v); pintarPrenda(); }, 'f-etq-x'(v) { alternar(S.hoja.f.etq, v); pintarHoja(1); }, 'n-t'(v) { alternar(S.p.nueva.t, v); pintarPrenda(); }, 'n-sug'() { const n = S.p.nueva; n.p = sugerido(+n.c).toFixed(2); pintarPrenda(); }, 'n-mas'() { S.p.nueva.mas = !S.p.nueva.mas; pintarPrenda(); }, 'f-mas'() { S.hoja.mas = !S.hoja.mas; pintarHoja(1); },
  'n-igual'() { const u = ultima(), n = S.p.nueva; Object.assign(n, { cat: u.cat, m: u.m, t: u.t.slice(), de: u.id }); pintarPrenda(); $('[data-n=n]').focus(); },
  crear() { const n = S.p.nueva, f = S.p.foto ? P(S.p.foto).foto : '', x = { id: 'n' + Date.now(), n: n.n.trim(), cod: '', cat: n.cat, m: n.m, c: +n.c, p: +n.p, t: n.t.slice(), foto: f, tej: n.tej, pat: n.pat, det: n.det, tem: n.tem, etq: n.etq, nueva: true, col: n.cols.map((c, i) => ({ n: c, f: i ? '' : f, x: hexDe(c) })) }; S.nuevas.unshift(x); S.p.nueva = null; elegir(x.id); pintarPrenda(); },
  // cuántas
  de(v) { S.p.de = +v; $('#total').innerHTML = vTotal(); $('#tablero').innerHTML = vTablero(); }, tocar: k => poner(k, (S.p.cant[k] || 0) + S.p.de), quitar: k => poner(k, (S.p.cant[k] || 0) - 1),
  'tocar-dan'(k) { const p = S.p, n = p.cant[k] || 0; if (!n) return; p.hist.push([k, n, p.dan[k] || 0]); p.dan[k] = ((p.dan[k] || 0) + 1) % (n + 1); if (!p.dan[k]) delete p.dan[k]; trasToque(k); },
  dan() { S.p.modoDan = !S.p.modoDan; pintarPrenda(); }, arreglo(v) { S.p.arreglo = !!v; pintarPrenda(); }, 'deshacer-toque'() { const h = S.p.hist.pop(); if (!h) return; const [k, n, d] = h; n ? S.p.cant[k] = n : delete S.p.cant[k]; d ? S.p.dan[k] = d : delete S.p.dan[k]; $(`.celda[data-k="${CSS.escape(k)}"]`) ? trasToque(k) : pintarPrenda(); },
  'suma-color'(v) { S.p.cols.push(v); pintarPrenda(); },
  'quitar-color': v => sacar('cols', v, k => k.split('|')[0] === v), 'quitar-talla': v => sacar('tallas', v, k => k.split('|')[1] === v),
  // foto
  'hoja-foto': v => abrir('foto', v), 'foto-color'(v) { S.hoja.v = v; pintarHoja(1); },
  'foto-toma'() { const x = deQue(), k = x.col.find(o => o.n === S.hoja.v); ponerFoto(otraFoto(x.cat, k?.f)); delete S.fondo[x.id + '|' + S.hoja.v]; S.hoja.flash = true; S.hoja.qr = false; pintarHoja(1); S.hoja.flash = false; repintar(); },
  'foto-qr'() { const h = S.hoja; h.qr = !h.qr; pintarHoja(1); if (h.qr) setTimeout(() => { if (S.hoja === h && h.qr) { A['foto-toma'](); avisar('Llegó la foto del celular'); } }, 2600); },
  'foto-fondo'() { const k = deQue().id + '|' + S.hoja.v; S.fondo[k] ? delete S.fondo[k] : S.fondo[k] = 1; pintarHoja(1); repintar(); }, 'foto-quita'() { const a = guardar(); ponerFoto(''); pintarHoja(1); repintar(); avisar('Foto quitada', a); },
  // editar, notas y corregir
  'hoja-editar': () => abrir('editar'), 'editar-ok'() { const a = guardar(), x = deQue(), { cod: _, ...f } = S.hoja.f; cambiar(x.id, { ...f, n: f.n.trim() }); cerrarHoja(); repintar(); avisar('Cambios guardados', a); },
  'nota-ok'() { const h = S.hoja, a = guardar(), n = { t: h.tipo, x: h.txt.trim(), q: S.quien }; (h.t === 'notaEnvio' ? E().notas : actual()?.notas || S.p.notas).unshift(n); anotar(E(), 'Nota: ' + h.tipo.toLowerCase()); cerrarHoja(); pintar(); avisar('Nota guardada', a); },
  corregir(v) { const m = actual(), c = { ...m.cant }; cerrarHoja(); m.en = false; S.p = nuevaP({ mod: m.id, meta: m.n, corr: true }); elegir(m.pid); Object.assign(S.p, { cant: c, c: P(m.pid).c.toFixed(2), p: P(m.pid).p.toFixed(2) }); Object.keys(c).forEach(k => { const [a, t] = k.split('|'); if (!S.p.cols.includes(a)) S.p.cols.push(a); if (!S.p.tallas.includes(t)) S.p.tallas.push(t); }); if (v === 'otra') { S.p.paso = 'cual'; S.p.cat = P(m.pid).cat; } anotar(E(), 'Se corrigió ' + P(m.pid).n); pintarPrenda(); if (v === 'precio') $('#pie [data-d=p]').focus(); if (v === 'mas') abrir('nota'); },
  // costo, precio y etiquetas
  'hoja-precio': () => abrir('precio'), 'p-modo'(v) { S.hoja.modo = v; pintarHoja(1); }, 'p-alc'(v) { S.hoja.alc = v; pintarHoja(1); }, 'p-si'() { S.p.si = +S.p.c; $('#pie').innerHTML = vPie(); },
  igual(v) { const n = S.p.nueva; if (n) { n[v] = P(n.de)[v].toFixed(2); pintarPrenda(); } else { S.p[v] = P(S.p.pid)[v].toFixed(2); $('#pie').innerHTML = vPie(); } if (!dedo()) $(`[data-${n ? 'n' : 'd'}=${v}]`).focus(); },
  'por-igual'(c) { porFilas().forEach(k => S.hoja.por[k][c] = P(S.p.pid)[c].toFixed(2)); pintarHoja(1); }, 'por-fuera'() { Object.assign(S.p, { por: {}, modoP: '', c: '', p: '' }); cerrarHoja(); $('#pie').innerHTML = vPie(); },
  'precio-ok'() { const h = S.hoja; Object.assign(S.p, { modoP: h.modo, por: Object.fromEntries(porFilas().map(k => [k, h.por[k]])), alc: h.alc }); cerrarHoja(); $('#pie').innerHTML = vPie(); },
  etq() { S.etq = !S.etq; $('#pie .inter').setAttribute('aria-checked', S.etq); }, llevar, imprimir(v) { cerrarHoja(); avisar(`Imprimiendo ${pl(+v, 'etiqueta', 'etiquetas')}`); },
  'et-si'(v, b) { const q = S.hoja.et; q[v] = q[v] ? 0 : +b.dataset.n; pintarHoja(1); }, 'et-n'(v, b) { const q = S.hoja.et; q[v] = Math.max(0, q[v] + +b.dataset.n); pintarHoja(1); },
  'al-piso': () => avisar('Abre Bajar al piso con estas prendas'), ajustar: v => avisar(`Abre Existencias en ${esc(P(v).n)}`),
  // el envío
  'ver-papel'(v) { S.hoja.ve = v === '' ? null : +v; pintarHoja(1); }, 'papel-nuevo'() { E().papeles.push('foto'); anotar(E(), 'Se subió un papel'); pintarHoja(1); },
  'datos-ok'() { const a = guardar(), e = E(), h = S.hoja; if (h.prov !== e.prov) anotar(e, h.prov ? 'Proveedor: ' + h.prov : 'Vienen de varios proveedores'); e.prov = h.prov; e.guia = h.f.guia; cerrarHoja(); pintar(); avisar('Cambios guardados', a); },
  'cancelar-ok'() { const a = guardar(), e = E(); e.estado = 'anulado'; cerrarHoja(); A.portada(); avisar(cod(e) + ' cancelado', a); },
  'reabrir-ok'() { const a = guardar(), e = E(); e.estado = 'abierto'; anotar(e, 'Se reabrió: ' + S.hoja.txt.trim()); cerrarHoja(); abrirEnvio(e.num, true); avisar(cod(e) + ' reabierto', a); },
  'hoja-cerrar'(v) { // nada contado se queda sin llevar: primero eso, después se cierra
    if (S.ruta !== 'mesa' || S.env !== +v) return abrir('cerrar', +v); const p = sinLlevar()[0]; if (!p) return abrir('cerrar', +v);
    A.retoma(0); avisar(`Falta llevar al stock ${esc(nombreDe(p))}`);
  }, 'hoja-varios': () => abrir('varios'), marca(v) { const n = S.hoja.no; n.has(+v) ? n.delete(+v) : n.add(+v); pintarHoja(1); },
  'cerrar-envio'(v) { const a = guardar(), e = S.envios.find(x => x.num === +v), h = S.hoja; e.mods.forEach(m => { if (h.r?.[m.id]) { m.causa = h.r[m.id]; m.causaNota = m.causa === 'Otro' ? h.nt[m.id] : ''; if (!m.en) { m.no = m.causa; m.n = 0; } } }); e.estado = 'cerrado'; anotar(e, 'Se cerró el envío'); cerrarHoja(); if (S.ruta === 'mesa') { S.p = null; S.cara = 'prenda'; } pintar(); avisar(cod(e) + ' cerrado', a); },
  'cerrar-varios'() { const a = guardar(), l = S.envios.filter(e => sit(e) === 'listo' && !S.hoja.no.has(e.num)); S.hoja.ya = new Set(); S.hoja.no = new Set(S.hoja.no); pintarHoja(1); let i = 0;
    const paso = () => { if (i < l.length) { const e = l[i++]; S.hoja?.ya.add(e.num); const r = $(`[data-e="${e.num}"]`); r?.classList.add('hecho'); r?.scrollIntoView({ block: 'nearest' }); setTimeout(paso, 110); } else setTimeout(() => { l.forEach(e => { e.estado = 'cerrado'; anotar(e, 'Se cerró el envío'); }); cerrarHoja(); pintar(); avisar(l.length === 1 ? '1 envío cerrado' : l.length + ' envíos cerrados', a); }, 420); }; paso(); },
  velo() { if (!S.hoja?.ya) A['cerrar-hoja'](); }, 'cerrar-hoja'() { const a = S.hoja?.antes; S.hoja = a || null; pintarHoja(a ? 1 : 0); }, 'cerrar-aviso'() { $('#aviso').innerHTML = ''; },
  deshacer() { const f = $('#aviso').foto; $('#aviso').innerHTML = ''; if (!f) return; const r = S.ruta; S = { ...JSON.parse(f), hoja: null }; pintarHoja(); if (r !== S.ruta) rutaAntes = ''; pintar(); },
  // barra de la maqueta
  tema(v) { $('#marco').dataset.tema = v; marcar('tema', v); }, vista(v) { $('#marco').dataset.vista = v; marcar('vista', v); cerrarFlota(false); }, volumen() { MUCHO = !MUCHO; $('[data-a=volumen]').setAttribute('aria-pressed', MUCHO); $('.barra').classList.remove('abierta'); A.reiniciar(); }, reiniciar() { cerrarFlota(false); nacer(); pintarHoja(); rutaAntes = ''; pintar(); }, 'abre-barra'() { $('.barra').classList.toggle('abierta'); },
  ir(v) { cerrarFlota(false); cerrarHoja(); $('#aviso').innerHTML = ''; $('.barra').classList.remove('abierta'); IR[v]?.(); }, lleva: v => A.ir(v),
};
/** La mezcla es UN color de la prenda. Si ya estaba, solo queda elegida. */
function sumarMezcla(l) { const n = nombreMezcla(l); S.mez[n] = [l[0], ...l.slice(1).sort((a, b) => a.localeCompare(b, 'es'))]; L.mz = null; L.q = ''; if (!L.d.val().includes(n)) L.d.pon(n); cerrarFlota(); }
function sacar(k, v, es) { const a = guardar(), p = S.p, n = Object.entries(p.cant).filter(([c]) => es(c)).reduce((x, [, y]) => x + y, 0); p[k] = p[k].filter(x => x !== v); Object.keys(p.cant).filter(es).forEach(c => { delete p.cant[c]; delete p.dan[c]; }); pintarPrenda(); if (n) avisar(`${v} quitado con ${prendas(n)}`, a); }
const enBlusa = () => { nacer(); abrirEnvio(52); S.p = nuevaP(); elegir('p0'); S.p.cols = ['Negro', 'Palo rosa', 'Celeste', 'Chocolate']; S.cara = 'prenda'; pintar(); [['Negro|S', 2], ['Negro|M', 3], ['Celeste|S', 1], ['Celeste|M', 2], ['Palo rosa|M', 2]].forEach(([k, n]) => poner(k, n)); };
const enStock = () => { nacer(); abrirEnvio(52); const m = E().mods.find(x => x.en); abrirMod(m.id); pintar(); return m; }, enAviso = () => { nacer(); abrirEnvio(55, true); };
const tocarQue = s => $(s)?.click();
const IR = {
  portada: () => A.portada(), contar() { nacer(); abrirEnvio(52, true); A.foto(); }, tocar: enBlusa, nueva() { nacer(); abrirEnvio(52); S.p = nuevaP(); S.cara = 'prenda'; pintar(); A['es-nueva'](); }, aviso: enAviso, varios() { A.portada(); abrir('varios'); },
  quitar() { enStock(); A['quitar-prenda'](); }, foto() { enBlusa(); A['hoja-foto'](); }, 'foto-color'() { enBlusa(); A['hoja-foto']('Celeste'); }, editar() { enBlusa(); A['hoja-editar'](); }, 'editar-mas'() { enBlusa(); abrir('editar', null, { mas: true }); }, nota() { enBlusa(); abrir('nota'); }, compras() { enAviso(); abrir('compras'); }, marca() { IR.nueva(); tocarQue('[data-lista="n-m"]'); },
  carta() { IR.nueva(); S.p.nueva.cols = ['Negro', 'Vino', 'Vainilla']; pintarPrenda(); $('.campo[data-c=col]').scrollIntoView({ block: 'center' }); A.carta('n-col', $('.con-t .todos-b')); },
  combinar() { IR.colores(); A.mz(); ['Negro', 'Crema'].forEach(c => A.opcion(c)); }, 'color-nuevo'() { IR.colores(); L.q = 'Azafrán'; A['opcion-nueva'](); A['tono-x'](TONOS[18]); },
  registradas() { enBlusa(); S.cara = 'lista'; pintar(); }, colores() { enBlusa(); tocarQue('[data-lista=colores]'); }, tallas() { enBlusa(); tocarQue('[data-lista=tallas]'); }, danada() { enBlusa(); A.dan(); }, 'menu-aviso'() { enAviso(); tocarQue('[data-lista=prenda]'); }, menu() { enBlusa(); tocarQue('[data-lista=prenda]'); }, sinid() { nacer(); abrirEnvio(52); A.otra(); A['sin-id'](); }, ocupada() { enAviso(); abrirMod(E().mods[2].id); pintar(); }, ver() { nacer(); abrirEnvio(52); S.cara = 'lista'; pintar(); tocarQue('[data-lista=ver]'); },
  'precio-raro'() { enBlusa(); S.p.c = '14.00'; $('#pie').innerHTML = vPie(); }, 'precio-sede'() { enBlusa(); Object.assign(S.p, { c: '26.00', p: '69.90' }); $('#pie').innerHTML = vPie(); }, 'precio-color'() { enBlusa(); A['hoja-precio'](); }, escribir() { enBlusa(); celda('Celeste|M').querySelector('input').focus(); }, etiquetas() { enStock(); abrir('etqPrenda'); }, corregir() { enStock(); abrir('corregir'); }, 'menu-stock'() { enStock(); tocarQue('[data-lista=prenda]'); },
  datos() { enAviso(); abrir('datos'); }, papeles() { enAviso(); abrir('papeles'); }, llego() { A.portada(); abrir('llego'); }, bhkm() { A.portada(); A.bhkm(); }, camino() { nacer(); S.tab = 'camino'; pintar(); }, cancelar() { enAviso(); abrir('cancelar'); }, faltantes() { nacer(); abrirEnvio(17); abrir('cerrar', 17); }, historial() { nacer(); abrirEnvio(52); abrir('historial'); }, cerrado() { nacer(); const e = S.envios.find(x => x.num === 17); Object.assign(e.mods[0], { no: 'No vino', causa: 'No vino', n: 0 }); Object.assign(e.mods[1], { n: 8 }); e.estado = 'cerrado'; abrirEnvio(17); }, reabrir() { IR.cerrado(); abrir('reabrir'); }, filtros() { nacer(); A.portada(); $('#lista-env').scrollIntoView({ block: 'start' }); tocarQue('[data-lista=filtros]'); },
};
const marcar = (a, v) => $$(`.barra [data-a=${a}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));

document.addEventListener('click', ev => { const b = ev.target.closest('[data-a]'); if (!b || b.disabled) return; if (b.classList.contains('velo') && ev.target !== b) return; const f = A[b.dataset.a]; if (f) f(b.dataset.v, b); });
document.addEventListener('input', ev => { const t = ev.target, d = t.dataset, h = S.hoja, plata = v => v.replace(',', '.');
  if (t.id === 'lf-q') { L.q = t.value; $('.lf-c').innerHTML = pintarOps(); $('.lf-c').scrollTop = 0; }
  else if (t.id === 'q-env') { S.q = t.value; $('#filas').innerHTML = vFilas(); } else if (t.id === 'q-mod') { S.ver.q = t.value; S.ver.tope = 20; $('#mods').innerHTML = vMods(visibles(E())); } else if (t.id === 'q-pren') { S.p.q = t.value; $('#gal').innerHTML = vGal(orden()); }
  else if (d.tono) { L.tono.x = t.value; const f = $('.mez'); f.outerHTML = vPanelColor(); $('#lf [data-a=tono-ok]').disabled = false; }
  else if (d.n) { S.p.nueva[d.n] = 'cp'.includes(d.n) ? plata(t.value) : t.value; if (d.n !== 'det') refrescarNueva(); }
  else if (d.nt) { h.nt[d.nt] = t.value; const e = S.envios.find(x => x.num === h.v), ok = e.mods.filter(m => falta1(m) || sobra1(m)).every(m => h.r[m.id] && (h.r[m.id] !== 'Otro' || h.nt[m.id]?.trim())), b = $('[data-a=cerrar-envio]'); b.disabled = !ok; b.textContent = ok ? 'Sí, cerrar envío' : 'Di qué pasó'; }
  else if (d.cant) escribir(t); else if (d.d) { S.p[d.d] = plata(t.value).replace(/[^\d.]/g, ''); refrescarPie(); }
  else if (d.por) { const [k, c] = d.por.split('|'); h.por[k][c] = plata(t.value); const b = $('#p-ok'), f = porFalta(); b.disabled = !!f; b.textContent = f || 'Guardar'; $('#alc').hidden = !porCambia(); }
  else if (d.f) { h.f[d.f] = 'cp'.includes(d.f) ? plata(t.value) : t.value;
    if (h.t === 'editar') { const x = deQue(), ya = d.f === 'n' && llano(h.f.n) !== llano(x.n) && todas().find(o => o.id !== x.id && llano(o.n) === llano(h.f.n)); $('#ed-ok').disabled = !h.f.n.trim(); $('#ed-ya').textContent = ya ? 'Ya hay otra con ese nombre' : h.f.cod || 'Su código sale solo'; } }
  else if (d.h) { h.txt = t.value; const b = $('#obs-ok,#can-ok,#rea-ok,#dat-ok'); if (b) b.disabled = !h.txt.trim() || (b.id === 'obs-ok' && !h.tipo); $('#obs-c')?.classList.toggle('sg', !!h.tipo && !h.txt.trim()); } });
document.addEventListener('keydown', ev => {
  if (L) { const l = $$('#lf .lf-op:not(:disabled)'), i = l.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.preventDefault(); return cerrarFlota(); }
    const tn = $$('#lf .tn:not(:disabled)'), a = document.activeElement; if (tn.length && /^Arrow/.test(ev.key)) { ev.preventDefault(); const k = tn.indexOf(a); if (k < 0) return tn[0].focus(); if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') return tn.at((k + (ev.key === 'ArrowRight' ? 1 : -1)) % tn.length).focus();
      const p = a.getBoundingClientRect(), s_ = ev.key === 'ArrowDown' ? 1 : -1, l2 = tn.map(e => [e, e.getBoundingClientRect()]).filter(([, q]) => (q.top - p.top) * s_ > 6).sort(([, x], [, y]) => Math.abs(x.top - p.top) - Math.abs(y.top - p.top) || Math.abs(x.left - p.left) - Math.abs(y.left - p.left))[0]; return l2?.[0].focus(); }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); return (i <= 0 && ev.key === 'ArrowUp' && $('#lf-q') || l.at(i < 0 ? 0 : (i + (ev.key === 'ArrowDown' ? 1 : -1)) % l.length))?.focus(); }
    if (ev.key === 'Enter' && ev.target.id === 'lf-q') { ev.preventDefault(); return l[0]?.click(); }
    if (ev.key === 'Tab') { const f = $$('#lf button:not(:disabled),#lf input'), j = f.indexOf(document.activeElement); if (ev.shiftKey ? j <= 0 : j === f.length - 1) { ev.preventDefault(); f.at(ev.shiftKey ? -1 : 0).focus(); } } return; }
  if (ev.key === 'Escape' && S.hoja && !S.hoja.ya) return A['cerrar-hoja']();
  if (S.hoja && ev.key === 'Tab') { const f = $$('.hoja button:not(:disabled),.hoja input,.hoja textarea'), i = f.indexOf(document.activeElement); if (ev.shiftKey ? i <= 0 : i === f.length - 1) { ev.preventDefault(); f.at(ev.shiftKey ? -1 : 0).focus(); } return; }
  if (ev.target.id === 'q-pren' && ev.key === 'Enter') { const l = orden(); if (l.length && S.p.q) A.elegir(l[0].id); return; }
  const plataEn = ev.target.dataset?.d; if (plataEn && ev.key === 'Enter') { ev.preventDefault(); return (plataEn === 'c' ? $('#pie [data-d=p]') : $('#llevar')).focus(); }
  const c = ev.target.closest?.('.celda[data-k]'); if (!c || !S.p || ev.metaKey || ev.ctrlKey) return; const k = c.dataset.k, en = !!ev.target.dataset.cant, f = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[ev.key];
  if (f) { ev.preventDefault(); return moverCelda(k, ...f); } if (S.p.modoDan) return;
  if (en && ev.key === 'Enter') { ev.preventDefault(); return moverCelda(k, 0, 1, true); }
  if (ev.key === '+' || ev.key === '-') { ev.preventDefault(); return poner(k, (S.p.cant[k] || 0) + (ev.key === '+' ? 1 : -1)); }
  if (!en && /^\d$/.test(ev.key)) c.querySelector('.num input').focus(); // tocó y ahora escribe: el número va a la caja
});
const nombrar = ev => { const b = ev.target.closest?.('#lf .tn'), d = L?.carta && $('#lf .dice'); if (d) d.innerHTML = vDice(b ? b.dataset.v : dedo() ? L.vio : ''); };
document.addEventListener('focusin', ev => { const t = ev.target; if (t.dataset?.cant) { delete t.dataset.abierta; t.dataset.recien = 1; t.select(); } });
document.addEventListener('click', ev => { const t = ev.target; if (t.dataset?.recien) { delete t.dataset.recien; t.select(); } });
document.addEventListener('focusout', ev => { const t = ev.target, k = t.dataset?.d; if (k && S.p && +S.p[k] > 0 && t.isConnected) t.value = S.p[k] = (+S.p[k]).toFixed(2); });
document.addEventListener('mouseover', ev => !dedo() && L?.carta && nombrar(ev)); document.addEventListener('focusin', ev => ev.target.matches?.('#lf .tn') && nombrar(ev));
window.addEventListener('resize', () => L && ubicar());
window.addEventListener('popstate', () => { const m = location.hash.match(/envio-(\d+)/); cerrarFlota(false); S.hoja = null; pintarHoja(); m && S.envios.some(e => e.num === +m[1]) ? abrirEnvio(+m[1]) : A.portada(); });
{ const q = new URLSearchParams(location.search); nacer(); armarMarco(); A.tema(q.get('tema') || 'claro'); A.vista(q.get('vista') || 'pantalla'); pintar(); if (q.get('ir')) A.ir(q.get('ir')); }
window.MAQ = { A, IR, get S() { return S; } };
