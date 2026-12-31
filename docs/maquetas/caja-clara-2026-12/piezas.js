// Lo que comparte la pantalla: íconos (Lucide, los mismos del ERP), montos y horas en un solo formato.
const nb = String.fromCharCode(160);
const ico = (d, t = 16, c = '') => `<svg class="${c}" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  candado: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>', filtro: '<path d="M2 5h20"/><path d="M6 12h12"/><path d="M9 19h6"/>', abajo: '<path d="m6 9 6 6 6-6"/>',
  cartera: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  bolsa: '<path d="M16 10a4 4 0 0 1-8 0"/><path d="M3.103 6.034h17.794"/><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"/>',
  menos: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>', mas: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>', flecha: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>', visto: '<path d="M20 6 9 17l-5-5"/>',
  recibo: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>', baja: '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
  alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};
const miles = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const s0 = n => `S/${nb}${miles(n)}`;
const s2 = n => { const [a, b] = Math.abs(n).toFixed(2).split('.'); return `S/${nb}${a.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${b}`; };
const min = h => { const [a, b] = h.split(':'); return a * 60 + +b; };
// Un solo formato de hora en toda la pantalla: «4:24 p. m.»
const mitad = m => (Math.floor(m / 60) % 24 < 12 ? `a.${nb}m.` : `p.${nb}m.`);
const h12 = m => (Math.floor(m / 60) % 12) || 12;
const hora = m => `${h12(m)}${m % 60 ? ':' + String(m % 60).padStart(2, '0') : ''}${nb}${mitad(m)}`;
const horaFija = m => `${h12(m)}:${String(m % 60).padStart(2, '0')}${nb}${mitad(m)}`;
const dura = m => (m < 60 ? `${m}${nb}min` : `${Math.floor(m / 60)}${nb}h${m % 60 ? `${nb}${m % 60}${nb}min` : ''}`);
const MEDIO = { efectivo: ['Efectivo', 'en efectivo'], tarjeta: ['Tarjeta', 'con tarjeta'], yape: ['Yape', 'con Yape'], plin: ['Plin', 'con Plin'] };
const color = m => `var(--color-metodo-${m})`;
const ayuda = (t, seccion = 1) => `<button type="button" class="ayuda-cab-q" ${seccion ? 'data-tamano="seccion"' : ''} data-ayuda="${t}" aria-label="Qué es esto"><span aria-hidden="true">?</span></button>`;
