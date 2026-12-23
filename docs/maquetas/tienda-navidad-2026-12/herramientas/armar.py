import json,glob,os,re,hashlib,subprocess,sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin
from PIL import Image
import io
D='/home/user/cayla-retail/docs/maquetas/tienda-navidad-2026-12/'
cache='baja/';os.makedirs(cache,exist_ok=True)
h=lambda s:hashlib.sha1(s.encode()).hexdigest()[:10]
def baja(u):
    p=cache+h(u)
    if not os.path.exists(p):
        subprocess.run(['curl','-sfL','-m','40','--retry','2','-H','Accept: image/webp,*/*','-o',p,u])
    return open(p,'rb').read() if os.path.exists(p) else b''
pag={}
for d in ['caploc','cap']:
    for f in glob.glob(d+'/*.json'): pag[os.path.basename(f)[:-5]]=json.load(open(f))
imgs={}
for n,p in pag.items():
    for u,w in p['imgs'].items(): imgs[u]=max(imgs.get(u,0),w)
css=sorted({c for p in pag.values() for c in p['css']})
with ThreadPoolExecutor(12) as e: list(e.map(baja,list(imgs)+css))
# hojas y letras
fu={}
def letra(m,base):
    u=urljoin(base,m.group(1).strip('"\''))
    if u.startswith('data:'):return m.group(0)
    ext=os.path.splitext(u.split('?')[0])[1];b=baja(u)
    if not b: print('falta',u);return m.group(0)
    k=hashlib.sha1(b).hexdigest()[:10]
    if ext in('.woff2','.woff'):
        open(D+'letras/'+k+ext,'wb').write(b);return f'url(../letras/{k}{ext})'
    im=Image.open(io.BytesIO(b));im.thumbnail((900,900));im.save(D+'fotos/'+k+'.webp',quality=78);return f'url(../fotos/{k}.webp)'
mc={}
for c in css:
    t=re.sub(r'url\(((?!data:)[^)]+)\)',lambda m:letra(m,c),baja(c).decode());t=re.sub(r'/\*# sourceMapp.*?\*/','',t)
    k=hashlib.sha1(t.encode()).hexdigest()[:10];mc[c]=t
os.system(f'rm -f {D}css/*.css {D}paginas/*.html')
# imágenes
mi={}
for u,w in imgs.items():
    b=baja(u)
    if not b: print('sin foto',u[:120]);continue
    if u.split('?')[0].endswith('.svg') or b[:5]==b'<svg ':
        k=h(u)+'.svg';open(D+'fotos/'+k,'wb').write(b);mi[u]=k;continue
    k=hashlib.sha1(b).hexdigest()[:10]+'.webp'
    im=Image.open(io.BytesIO(b));m=1100 if w>700 else max(160,min(620,int(max(w,60)*1.6)));im=im.convert('RGBA') if im.mode in('P','LA','RGBA') else im.convert('RGB');im.thumbnail((m,m*2))
    if os.path.exists(D+'fotos/'+k) and Image.open(D+'fotos/'+k).size[0]>=im.size[0]: mi[u]=k;continue
    im.save(D+'fotos/'+k,quality=76,method=5);mi[u]=k
# una hoja por juego de css
juegos={}
for n,p in pag.items():
    hojas=[]
    for c in p['css']:
        k=hashlib.sha1(mc[c].encode()).hexdigest()[:8];juegos[k]=1;open(D+f'css/{k}.css','w').write(mc[c]);hojas.append(f'<link rel="stylesheet" href="../css/{k}.css">')
    html=p['cuerpo']
    for u in sorted(p['imgs'],key=len,reverse=True):
        if u in mi: html=html.replace('src="'+u.replace('&','&amp;')+'"',f'src="../fotos/{mi[u]}"')
    html=re.sub(r' (data-original|action|data-uid)="[^"]*"','',html)
    html=html.replace('No pudimos cargar tus puntos ahora. Vuelve a intentarlo en unos minutos.','Tus puntos se ven aquí. En esta prueba la cuenta es nueva y todavía no tiene.').replace('No se pudo cargar','Sin puntos todavía')
    html=re.sub(r'<img[^>]*8cd44f15[^>]*>','',html)
    html=re.sub(r'<nextjs-portal.*?</nextjs-portal>','',html,flags=re.S)
    html=re.sub(r'<(input|textarea)\b',r'<\1 readonly',html)
    at=' '.join(f'{a}="{v}"' for a,v in p['html'] if a not in('style',))
    open(D+f'paginas/{n}.html','w').write(f'''<!DOCTYPE html>
<html {at}>
<head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{p['titulo']}</title>
{chr(10).join(hojas)}
<link rel="stylesheet" href="../navidad.css">
</head>
<body class="{p['clase']}" data-pagina="{n}">
{html}
<script src="../navidad.js"></script>
</body></html>''')
print(len(pag),'páginas',len(set(mi.values())),'fotos',len(juegos),'juegos css')
os.system(f'du -sh {D}*')
