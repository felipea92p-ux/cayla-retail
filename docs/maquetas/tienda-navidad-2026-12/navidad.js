// La capa navideña en las páginas capturadas: pone los huecos de adorno, cambia los textos de temporada y deja navegar.
// Nada de esto habla con la tienda ni con la base.
(() => {
  const d = document, raiz = d.documentElement, pag = d.body.dataset.pagina, q = (s, r = d) => r.querySelector(s), qq = (s, r = d) => [...r.querySelectorAll(s)];
  const hueco = (clase, padre, n = 3, alInicio) => { if (!padre) return; const e = d.createElement("span"); e.className = clase; e.ariaHidden = "true"; e.innerHTML = "<i></i>".repeat(n); alInicio ? padre.prepend(e) : padre.append(e); return e; };
  const SOBRIAS = ["privacidad", "terminos", "libro"]; // lo legal solo lleva la cabecera y el pie

  hueco("nv-cab", q(".t-cab"), 5);
  hueco("nv-pie", q(".t-pie"));
  if (!SOBRIAS.includes(pag) && !["inicio", "ficha", "look", "separado"].includes(pag)) { const h = q("main h1") || q(".t-vacio h3"); if (h) hueco("nv-tit", h, 0); }
  hueco("nv-heroe", q(".dn-escena"));
  qq(".dn-arco, .pb-arco").forEach((a) => hueco("nv-arco", a, 0));
  hueco("nv-podio", q(".dn-podio.alto"), 0);
  hueco("nv-club", q(".t-club-in"), 2);
  hueco("nv-sello", q(".t-separado-cab"), 1);
  hueco("nv-foto", q(".cu-foto") || q(".t-galeria .t-foto-g") || q(".t-look-card .t-lamina") || q("main .t-lamina"));
  qq(".pl-cat").forEach((c) => hueco("nv-cat", c, 2));
  if (pag === "inicio") { const b = hueco("nv-brillos", q(".dn-escena"), 14); [...b.children].forEach((i, k) => { i.style.cssText = `--x:${(k * 37 + 11) % 94}%;--y:${(k * 23 + 6) % 62}%;--s:${10 + (k * 7) % 13}px;--d:${((k * 0.43) % 3).toFixed(2)}s`; }); }
  if (pag === "ficha") {
    const p = d.createElement("p"); p.className = "nv-regalo";
    p.innerHTML = "<i></i><span><b>¿Es para regalo?</b>Tienes 15 días para cambiarlo en cualquier tienda CAYLA, con la boleta y la etiqueta puesta.</span>";
    (q(".t-pdp-info .t-pdp-cta") || qq(".t-pdp-info .t-btn").at(-1)?.closest(".t-bloque, div"))?.after(p);
  }

  // Los textos de temporada: [selector, { momento: { nivel: texto } }]. Se guarda el de hoy para volver a él.
  const T = {
    ".t-anuncio-frase[data-estado] a span": { navidad: ["Esta Navidad, separa sin pagar"], anio: ["Para Año Nuevo, separa sin pagar"] },
    "#dn-lo-nuevo": { navidad: [null, "Navidad en CAYLA"], anio: [null, "Año Nuevo, algo nuevo"] },
    ".dn-heroe-bajada": { navidad: ["Para regalar y para estrenar."], anio: ["Para estrenar en Año Nuevo."] },
    ".cp-bolsa-vacia .t-vacio p": { navidad: ["¿Falta un regalo? Elige una prenda y su talla, o agrega un outfit completo."], anio: ["¿Qué vas a estrenar? Elige una prenda y su talla, o agrega un outfit completo."] },
    ".t-separado-cab .w-texto-sec": { navidad: ["Ahora mándalo por WhatsApp a CAYLA Trujillo para que te confirmen la separación.\n¡Feliz Navidad!"], anio: ["Ahora mándalo por WhatsApp a CAYLA Trujillo para que te confirmen la separación.\n¡Feliz Año Nuevo!"] },
  };
  const textos = Object.entries(T).map(([s, t]) => [q(s), t]).filter(([e]) => e).map(([e, t]) => ({ e, t, hoy: e.textContent }));

  function vestir(v) {
    if (v.nv && v.nv !== "hoy") raiz.dataset.nv = v.nv; else delete raiz.dataset.nv;
    raiz.dataset.nivel = v.nivel || "sutil"; raiz.dataset.momento = v.momento || "navidad"; raiz.dataset.theme = v.tema || "light";
    for (const { e, t, hoy } of textos) { const l = t[raiz.dataset.momento]; e.textContent = (raiz.dataset.nv && ((raiz.dataset.nivel === "festiva" && l[1]) || l[0])) || hoy; }
  }
  // La nieve: del borde de la cabecera al final del título de la página, una vez por carga.
  function nevar() {
    q(".nv-nieve")?.remove();
    const cab = q(".t-cab"), tit = q("main h1") || q("main h3"); if (!cab || !tit) return;
    const caja = q(".tienda"), t0 = caja.getBoundingClientRect().top, arriba = cab.getBoundingClientRect().bottom - t0, alto = Math.max(110, tit.getBoundingClientRect().bottom - t0 - arriba);
    const n = innerWidth < 700 ? 20 : 42, nieve = d.createElement("div"); nieve.className = "nv-nieve"; nieve.ariaHidden = "true"; nieve.style.cssText = `top:${arriba}px;height:${alto}px;--h:${alto + 14}px`;
    const azar = (k, m) => { const x = Math.sin(k * 127.1 + m * 311.7) * 43758.5453; return x - Math.floor(x); };
    nieve.innerHTML = "<b>" + Array.from({ length: n }, (_, k) => { const copo = k % 4 === 0, s = copo ? 10 + azar(k, 1) * 6 : 3 + azar(k, 1) * 4; return `<i class="${copo ? "c" : ""}" style="--x:${((k + azar(k, 2)) / n * 100).toFixed(1)}%;--s:${s.toFixed(1)}px;--t:${(3.4 + azar(k, 3) * 2.4 + alto / 260).toFixed(2)}s;--d:${(azar(k, 4) * 3).toFixed(2)}s;--v:${(azar(k, 5) * 36 - 18).toFixed(0)}px"></i>`; }).join("") + "</b>";
    caja.style.position = "relative"; caja.append(nieve); setTimeout(() => nieve.remove(), 11000);
  }
  let nevo = false;
  const arriba = window.parent !== window, avisar = (m) => window.parent.postMessage({ cayla: 1, ...m }, "*");
  vestir({ nv: "hilo" });
  addEventListener("message", (e) => { if (e.data?.vestir) { vestir(e.data.vestir); if (e.data.vestir.nieve && !nevo) { nevo = true; d.fonts.ready.then(() => requestAnimationFrame(nevar)); } } if (e.data?.nevar) nevar(); if (e.data?.baja) q(".t-pie")?.scrollIntoView(); });
  if (arriba) avisar({ listo: pag });

  // Navegar: cada dirección de la tienda lleva a la página capturada que le toca.
  const RUTAS = [[/^\/catalogo\/[^?]+/, "ficha"], [/lista=nuevo/, "nuevo"], [/lista=ofertas/, "ofertas"], [/lista=vendidos/, "vendidos"], [/^\/catalogo/, "catalogo"], [/^\/looks\/arma/, "arma"], [/^\/looks\/./, "look"], [/^\/looks/, "looks"], [/^\/bolsa\/separado/, "separado"], [/^\/bolsa/, "bolsa"], [/^\/cuenta\/pedidos\/./, "pedido"], [/^\/cuenta\/pedidos/, "pedidos"], [/^\/cuenta/, "cuenta"], [/^\/notificaciones/, "notificaciones"], [/^\/recomendaciones/, "recomendaciones"], [/^\/tiendas/, "tiendas"], [/^\/club/, "club"], [/^\/como-separar/, "como-separar"], [/^\/cambios/, "cambios"], [/^\/preguntas/, "preguntas"], [/^\/nuestra-historia/, "historia"], [/^\/trabaja/, "trabaja"], [/^\/privacidad/, "privacidad"], [/^\/terminos/, "terminos"], [/^\/libro/, "libro"], [/^\/entrar/, "entrar"], [/^\/crear-cuenta/, "crear-cuenta"], [/^\/olvide/, "olvide"], [/^\/(inicio|$|\?)/, "inicio"]];
  const ir = (p) => (arriba ? avisar({ ir: p }) : (location.href = p + ".html"));
  d.addEventListener("click", (e) => {
    const a = e.target.closest("a"), b = e.target.closest("button");
    if (a) { e.preventDefault(); const h = a.getAttribute("href") || ""; const r = RUTAS.find(([x]) => x.test(h)); if (r) ir(r[1]); return; }
    if (!b) return;
    e.preventDefault();
    if (b.classList.contains("t-tema")) return arriba ? avisar({ tema: 1 }) : (raiz.dataset.theme = raiz.dataset.theme === "dark" ? "light" : "dark");
    if (b.hasAttribute("aria-pressed")) { const g = b.closest("[role=group]"); if (g) qq("[aria-pressed]", g).forEach((x) => x.setAttribute("aria-pressed", x === b)); else b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); }
    if (/bolsa/i.test(b.getAttribute("aria-label") || "") || /agregar a la bolsa|elige tu talla/i.test(b.textContent)) ir("bolsa");
    else if (/separar/i.test(b.textContent)) ir("separado");
  });
  d.addEventListener("submit", (e) => e.preventDefault());
})();
