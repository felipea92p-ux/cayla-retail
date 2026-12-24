// captura el DOM ya armado de una página (sin scripts) y anota sus imágenes y hojas
const {chromium}=require('playwright');const fs=require('fs');
const base=process.env.BASE||'https://cayla.pe', out=process.env.OUT||'cap';fs.mkdirSync(out,{recursive:true});
const rutas=JSON.parse(process.argv[2]);const cookies=JSON.parse(process.argv[3]||'[]');
(async()=>{const b=await chromium.launch();
async function una([p,n]){const c=await b.newContext({viewport:{width:1280,height:900},locale:'es-PE',colorScheme:'light'});
 if(cookies.length)await c.addCookies(cookies);
 const g=await c.newPage();
 await g.route(/\/api\/(visita|medicion)|posthog|sentry/,r=>r.abort()); // no ensuciar el tráfico de la tienda
 try{await g.goto(base+p,{waitUntil:'load',timeout:60000});await g.waitForTimeout(1800);
 await g.evaluate(async()=>{for(let y=0;y<document.documentElement.scrollHeight;y+=600){scrollTo(0,y);await new Promise(r=>setTimeout(r,90))}scrollTo(0,0)});await g.waitForTimeout(700);
 const r=await g.evaluate(()=>{
  const css=[...document.querySelectorAll('link[rel=stylesheet]')].map(l=>l.href);
  const estilos=[...document.querySelectorAll('style')].map(s=>s.textContent);
  const imgs={};document.querySelectorAll('img').forEach(i=>{const u=i.currentSrc||i.src;if(!u)return;const w=Math.round(i.getBoundingClientRect().width);imgs[u]=Math.max(imgs[u]||0,w);i.setAttribute('src',u);['srcset','sizes','loading','fetchpriority','decoding'].forEach(a=>i.removeAttribute(a))});
  document.querySelectorAll('source').forEach(s=>s.remove());
  document.querySelectorAll('input').forEach(i=>i.setAttribute('value',i.value));
  document.querySelectorAll('script,template,noscript,link,next-route-announcer,[hidden][id^="S:"]').forEach(e=>e.remove());
  document.querySelectorAll('[data-r]').forEach(e=>e.setAttribute('data-r','quieto'));
  const cm=document.createTreeWalker(document.body,NodeFilter.SHOW_COMMENT);const q=[];while(cm.nextNode())q.push(cm.currentNode);q.forEach(x=>x.remove());
  return{titulo:document.title,html:document.documentElement.getAttributeNames().map(a=>[a,document.documentElement.getAttribute(a)]),clase:document.body.className,cuerpo:document.body.innerHTML,css,estilos,imgs}});
 fs.writeFileSync(`${out}/${n}.json`,JSON.stringify(r));console.log(n,r.cuerpo.length,Object.keys(r.imgs).length,r.titulo)}catch(e){console.log('FALLO',n,String(e).slice(0,160))}await c.close()}
const cola=[...rutas];await Promise.all([1,2,3,4,5].map(async()=>{while(cola.length)await una(cola.shift())}));await b.close()})()
