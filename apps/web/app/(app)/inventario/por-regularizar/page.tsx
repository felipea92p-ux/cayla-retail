import { exigirModulo } from "@/lib/persona-actual";
import { getCatalogo } from "@/lib/catalogo-v2";
import { getPlazosColaArranque, getPorRegularizar, getUltimoCuadrePorSede } from "@/lib/por-regularizar";
import { getDisponiblePorSede } from "@/lib/por-regularizar-stock";
import { getLibroPorVenta } from "@/lib/por-regularizar-libro";
import { getUbicaciones } from "@/lib/ubicaciones";
import { ID_CARGO_ESPECIAL } from "@/lib/cargo-especial";
import { armarListasPrendaLibre, leerListasPrendaLibre } from "@/lib/prenda-sin-registrar-listas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { PorRegularizarLista } from "@/components/PorRegularizarLista";
import { getPreciosPorSede } from "@/lib/precios-sede-datos";

// Ventas sin registrar (ADR-0179), en Existencias desde el 2026-10-04 (ADR-0330): prendas que caja vendió antes de estar en el
// sistema. Hasta hoy eran la tercera pestaña de Recibir mercadería, que es de lo que LLEGA; esto es una diferencia de stock que deja
// Vender, y quien cuida el stock la ve desde Existencias. La lista (`PorRegularizarLista`) y la función (`regularizar_prenda`) no
// cambian: solo cambió dónde viven. `/recibir?vista=por-regularizar` redirige aquí.
export default async function PorRegularizarPage({ searchParams }: { searchParams: Promise<{ ubicacion?: string; item?: string }> }) {
  // Se repite la puerta del layout: un layout no vuelve a correr al navegar entre sus hijas.
  const persona = await exigirModulo("existencias");
  const esLider = persona.rol === "lider";
  const { ubicacion, item } = await searchParams;
  // El líder ve las de todas sus sedes (cada fila dice cuál); los demás, las de la suya (RLS igual lo cuida). Con `?ubicacion=` (ADR-0331;
  // hasta el 2026-11-26 lo traía «Para hoy» de Existencias) ve la cola de ESA sede. Una sede que no existe se ignora y vuelve a «todas».
  // relleno-a-proposito: Si la lista de sedes no responde, la página no se cae: muestra todas, como antes de traer la sede.
  const ubicaciones = esLider && ubicacion ? await getUbicaciones().catch(() => []) : [];
  const unaSede = ubicaciones.find((u) => u.id === ubicacion) ?? null;
  // Los plazos del cierre de arranque (ADR-0334): desde ADR-0534 cierra quien ve Existencias, no solo el líder. RLS deja leer los de las
  // sedes que la persona opera; sin ellos la pantalla sigue entera (sin el botón de cerrar).
  // Las listas de la hoja con que caja anota la prenda: «Corregir lo anotado» (ADR-0369) usa la misma.
  const sedeDeLaCola = esLider ? (unaSede?.id ?? null) : persona.ubicacionId;
  // El libro de cada prenda a la hora de cada venta (de ahí la mesa sugiere «¿Cómo estaba?», ADR-0328 act. 5) no depende de las filas y
  // es lo accesorio: arranca YA y la página NO lo espera; viaja al navegador como promesa y la sugerencia aparece cuando llega (2026-11-30:
  // `fn_candidatas_por_regularizar` se cortaba a los 8 s y la pantalla esperaba esos 8 s antes de mostrarse). Nunca lanza.
  const libroEnCamino = getLibroPorVenta(sedeDeLaCola);
  const [filas, catalogo, plazos, listasLeidas] = await Promise.all([
    getPorRegularizar(sedeDeLaCola),
    getCatalogo(),
    getPlazosColaArranque(),
    leerListasPrendaLibre(),
  ]);
  // Cuántas unidades libres hay de cada prenda en la tienda de cada venta pendiente (para «3 en TRU» y la sugerida). Es lo accesorio:
  // si no se puede leer, la pantalla sigue y se regulariza igual (`getDisponiblePorSede` nunca lanza).
  const sedesPendientes = filas.filter((f) => f.estado === "pendiente").map((f) => f.ubicacionId);
  // A6 (ADR-0334 act. 2026-10-14): cerrar en bloque exige un cuadre del piso después de la última venta; el líder ve qué tiendas lo tienen.
  // En la misma tanda que el stock y los precios (antes era una tanda sola, antes de ellos).
  // El precio OFICIAL de cada venta es el de su tienda (precio propio, Felipe 2026-10-09): así lo guarda `regularizar_prenda`.
  // Y lo que dice el libro de cada prenda a la hora de cada venta: de ahí la mesa sugiere «¿Cómo estaba?» (ADR-0328 act. 5). También es
  // lo accesorio: `getLibroPorVenta` nunca lanza y, si falla, la mesa sigue sin esa sugerencia.
  const [disponibles, preciosPorSede, cuadres] = await Promise.all([
    getDisponiblePorSede(sedesPendientes),
    getPreciosPorSede(sedesPendientes),
    esLider ? getUltimoCuadrePorSede(sedesPendientes) : Promise.resolve({}),
  ]);
  const etiqueta = esLider ? (unaSede?.nombre ?? "tus tiendas") : persona.ubicacionEtiqueta;
  // De vuelta a Existencias en la misma sede que se miraba (la de la cabecera no necesita el parámetro).
  const volverA = unaSede && unaSede.id !== persona.ubicacionId ? `/inventario?ubicacion=${unaSede.id}` : "/inventario";
  // Solo lo que almacén necesita para reconocer la prenda: el costo no sale del servidor.
  const prendas = catalogo
    .filter((v) => v.activo && v.varianteId !== ID_CARGO_ESPECIAL)
    .map((v) => ({
      id: v.varianteId,
      nombre: v.referencia,
      codigo: v.codigo ?? v.sku,
      categoria: v.categoria ?? "",
      talla: v.talla ?? "",
      color: v.color ?? "",
      precio: v.precio,
      // Lo que dibuja la prenda sin foto (ADR-0333): su color y el ícono de su categoría.
      colorHex: v.colorHex,
      categoriaPrefijo: v.categoriaPrefijo ?? null,
      categoriaFamilia: v.categoriaFamilia ?? null,
      // La foto real, para reconocerla y para «Ver ficha» (Felipe 2026-11-30).
      fotoUrl: v.fotoUrl,
    }));

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={esLider && !unaSede ? "Tus tiendas" : etiqueta}
        titulo="Ventas sin registrar"
        subtitulo="Prendas que caja vendió antes de estar en el sistema. Dile al sistema qué prenda era cada una y el stock queda cuadrado."
        volver={<Volver href={volverA} a="Existencias" />}
      />
      <PorRegularizarLista
        filas={filas}
        prendas={prendas}
        disponibles={disponibles}
        preciosPorSede={preciosPorSede}
        libro={libroEnCamino}
        ubicacionEtiqueta={etiqueta}
        variasSedes={esLider && !unaSede}
        plazos={plazos}
        cuadres={cuadres}
        sedeInicial={unaSede?.id ?? null}
        abrirItemId={item ?? null}
        listas={armarListasPrendaLibre(listasLeidas, catalogo)}
      />
    </div>
  );
}
