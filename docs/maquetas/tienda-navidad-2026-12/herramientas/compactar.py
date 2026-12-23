# Deja cada página completa en un solo archivo (fotos, letras y hojas adentro) para publicarla. python3 compactar.py <salida>
import base64,glob,os,re,sys,mimetypes
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/';O=sys.argv[1].rstrip('/')+'/';os.makedirs(O+'paginas',exist_ok=True)
mimetypes.add_type('image/webp','.webp');mimetypes.add_type('font/woff2','.woff2')
dat=lambda p:f"data:{mimetypes.guess_type(p)[0]};base64,"+base64.b64encode(open(p,'rb').read()).decode()
css=lambda t,b:re.sub(r'url\((?!data:|["\']?data:)["\']?([^)"\'#]+)["\']?\)',lambda m:f'url({dat(os.path.normpath(b+m.group(1)))})' if os.path.exists(os.path.normpath(b+m.group(1))) else m.group(0),t)
open(O+'navidad.css','w').write(css(open(R+'navidad.css').read(),R));open(O+'navidad.js','w').write(open(R+'navidad.js').read())
s=open(R+'index.html').read()
for f in set(re.findall(r'"([\w-]+\.(?:webp|svg))"',s)): s=s.replace(f'"{f}"',f'"{dat(R+"adornos/"+f)}"')
open(O+'index.html','w').write(s.replace('src="adornos/${i}"','src="${i}"'))
for f in glob.glob(R+'paginas/*.html'):
    t=open(f).read();t=re.sub(r'<link rel="stylesheet" href="\.\./(css/[^"]+)">',lambda m:'<style>'+css(open(R+m.group(1)).read(),R+'css/')+'</style>',t)
    t=re.sub(r'src="\.\./(fotos/[^"]+)"',lambda m:f'src="{dat(R+m.group(1))}"',t);open(O+'paginas/'+os.path.basename(f),'w').write(t)
