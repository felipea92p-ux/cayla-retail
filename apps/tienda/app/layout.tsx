import type { Metadata, Viewport } from "next";
import { Playfair_Display, Public_Sans } from "next/font/google";
import { Suspense } from "react";
import { AvisoDeLaUrl } from "@/components/cuenta/AvisoDeLaUrl";
import { ProveedorInstalar } from "@/components/instalar/ProveedorInstalar";
import { Medicion } from "@/components/Medicion";
import { Visita } from "@/components/Visita";
import { RevelaAlBajar } from "@/components/RevelaAlBajar";
import { VigiaDelCamino } from "@/components/EnCamino";
import { VigiaDeFiestas } from "@/components/VigiaDeFiestas";
import { RecordarPrendaTocada } from "@/components/PrendaTocada";
import { SCRIPT_DEL_AVISO } from "@/lib/instalar";
import { OPEN_GRAPH_BASE, ORIGEN_PUBLICO } from "@/lib/seo";
import { SCRIPT_DEL_TEMA } from "@/lib/tema";
import { SCRIPT_DE_FIESTAS } from "@/lib/fiestas";
import "./globals.css";
// Las páginas de la cuenta (crear, entrar, recuperar, «Mi cuenta», privacidad y términos) y el aviso «Listo: …», que también
// sale en la portada al salir de la cuenta.
import "./estilos/cuenta.css";
// La tarjeta de una prenda, su foto o su silueta, y la cabecera de quien tiene cuenta (actividad 5: el menú, el buscador y el menú
// «Ropa», con las fotos de las prendas). Salen en el Inicio, el catálogo, la ficha, «Mi cuenta» y las páginas de ayuda.
import "./estilos/catalogo.css";
import "./estilos/cabecera.css";
// Instalar CAYLA en el celular (ADR-0431): la hoja, la guía, la franja, la tarjeta tras separar y la fila de «Mi perfil».
import "./estilos/instalar.css";
// El paso de una vista a otra: el fundido, lo fijo que no se mueve y la foto que viaja a la ficha (components/Vistas.tsx).
import "./estilos/vistas.css";
// La identidad rosa y rojo CAYLA (ADR-0615): actúa con `<html data-diseno="nuevo">`. Va al final: pisa lo de arriba.
import "./estilos/diseno-nuevo.css";
// Los adornos de fin de año: se prenden y se apagan solos por la fecha (lib/fiestas.ts).
import "./estilos/fiestas.css";

// Las letras de la tienda: Public Sans para todo el texto y Playfair Display para los títulos (ADR-0615; antes DM Serif, ADR-0612).
// La palabra CAYLA no va con ninguna letra: es el dibujo del logo (`components/Marca.tsx`).
const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public", display: "swap" });
const titulos = Playfair_Display({ subsets: ["latin"], weight: ["400", "500"], style: ["normal", "italic"], variable: "--font-titulos", display: "swap" });

// Lo que ven Google y WhatsApp (ADR-0696): las direcciones completas salen de `cayla.pe`, cada página escribe solo su nombre (la plantilla
// le suma «| CAYLA») y la vista previa dice el sitio y el idioma. La dirección canónica la pone cada página, nunca este layout: la
// heredarían todas.
export const metadata: Metadata = {
  metadataBase: new URL(ORIGEN_PUBLICO),
  title: { default: "CAYLA | Tienda online", template: "%s | CAYLA" },
  description: "Separa tus prendas de CAYLA y recógelas en tu tienda.",
  // Sin título ni frase: los heredaría cada página en su vista previa. Sin `og:title`, WhatsApp y Google leen el `<title>` de la página.
  openGraph: OPEN_GRAPH_BASE,
  // Instalada en el iPhone (ADR-0431): abre en pantalla completa, con su nombre y su ícono. El manifiesto (`app/manifest.ts`) es el de Android.
  appleWebApp: { capable: true, title: "CAYLA", statusBarStyle: "default" },
  icons: { apple: "/cayla-apple-180.png" },
};

// El color de la barra del navegador en el celular: el crema del tema claro y el fondo del oscuro (los de globals.css).
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0b" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // `suppressHydrationWarning`: el script del tema marca `<html>` antes de que React lo hidrate, y esa marca no viene del servidor.
    <html lang="es-PE" data-diseno="nuevo" className={`${sans.variable} ${titulos.variable}`} suppressHydrationWarning>
      <head>
        {/* El tema elegido (claro, oscuro o el del aparato) se aplica antes de pintar: sin esto, quien eligió oscuro vería un destello blanco (lib/tema.ts). */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DEL_TEMA }} />
        {/* Guarda el aviso de instalar de Chrome si llega antes de que la página se arme (ADR-0431): llega una sola vez. */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DEL_AVISO }} />
        {/* Los adornos de fin de año, por la fecha de Lima, antes de pintar (lib/fiestas.ts). Fuera de temporada no hace nada. */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DE_FIESTAS }} />
      </head>
      <body>
        <ProveedorInstalar>{children}</ProveedorInstalar>
        {/* Al tocar una prenda, guarda lo que su tarjeta ya mostraba: la ficha llega con eso (lib/prenda-tocada.ts). */}
        <RecordarPrendaTocada />
        {/* De una lista a otra desde la cabecera, la grilla que brilla con el título de la que viene, al instante (components/EnCamino.tsx). */}
        <VigiaDelCamino />
        {/* Lee la dirección en el navegador: en una página guardada en caché (la portada) va dentro de su Suspense. */}
        <Suspense fallback={null}>
          <AvisoDeLaUrl />
        </Suspense>
        {/* Cuánto tarda la tienda en el aparato del cliente, en 1 de cada 2 visitas (ADR-0447). No dibuja nada. */}
        <Medicion />
        {/* «Entró», una vez por visita, para Tienda web ▸ Tráfico (ADR-0495). No dibuja nada; lee la ruta: va en su Suspense. */}
        <Suspense fallback={null}>
          <Visita />
        </Suspense>
        {/* El adorno de cada página al navegar, y el cambio de temporada a la medianoche. No dibuja nada. */}
        <Suspense fallback={null}>
          <VigiaDeFiestas />
        </Suspense>
        {/* Lo que sube y se aclara al bajar la página, una sola vez (components/RevelaAlBajar.tsx). No dibuja nada. */}
        <RevelaAlBajar />
      </body>
    </html>
  );
}
