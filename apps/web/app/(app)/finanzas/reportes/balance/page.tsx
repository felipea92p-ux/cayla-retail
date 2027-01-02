import { exigirModulo, veEstadosFinancierosDeTodoDe } from "@/lib/persona-actual";
import { hoyLima } from "@/lib/fechas-lima";
import { seDibuja, situacion, tieneLaSede, type UnidadBalance } from "@/lib/balance-reglas";
import { getBalanceGeneral, getBalancePorTienda, getConciliacion, getSaldosIniciales, getSueldosEstimados } from "@/lib/balance";
import { AvisoDiferencias, BalancePanel, MasDeLaSede, MasDelBalance } from "@/components/finanzas/BalancePanel";
import { hrefTelar, mesDelDia, sedeDeLaUrl } from "@/lib/finanzas-telar-reglas";
import { mesDe, rangoMes } from "@/lib/gastos-reglas";
import { getEstadoResultados } from "@/lib/resultados";
import { getParametrosFinanzas } from "@/lib/configuracion";
import { mesAnterior } from "@/lib/resultados-reglas";
import { solesCentimos } from "@/lib/flujo-caja-reglas";
import { gruposDelBalance, medidores, recomendacionesVale } from "@/lib/vale-reglas";
import {
  avisoSueldosDelBalance,
  cortesAnteriores,
  etiquetaDelCorte,
  informeDeLaSede,
  informeDelBalance,
  lecturaDeLaSede,
  lecturaDelBalance,
  partesDeLaSede,
  partesDelBalance,
  totalesDelBalance,
} from "@/lib/estados-balance";
import { textoDeVerMas } from "@/lib/estados-partes";
import { leerPeriodo } from "@/lib/estados-periodo";
import { Aviso } from "@/components/ui/Aviso";
import { Vacio } from "@/components/ui/Vacio";
import { Store } from "lucide-react";
import { Recomendaciones } from "@/components/finanzas/estados/Recomendaciones";
import { CabeceraEstados } from "@/components/finanzas/estados/CabeceraEstados";
import { EstadoEnInforme } from "@/components/finanzas/estados/EstadoEnInforme";
import { MasDelEstado } from "@/components/finanzas/estados/MasDelEstado";
import { TubosDelBalance } from "@/components/finanzas/estados/TubosDelBalance";
import { paramsDe } from "@/lib/estados-financieros-reglas";
import { sinFallasRepetidas } from "@/lib/lectura-ocupada";

// Finanzas ▸ Estados financieros ▸ Balance general (ADR-0195 F7, ADR-0585, ADR-0611). La fecha es la del calendario de arriba, la misma `hasta` de los otros tres estados (`?corte=`, el
// nombre viejo, se sigue entendiendo). Lee en el servidor, a la vez, la comprobación, el Balance y lo de cada tienda a esa fecha; después, los dos cierres de antes (con los que se compara, solo
// si también cuadraron). Quien ve todo (ADR-0585) ve CAYLA entera o, con `?sede=<tienda>`, lo que es de una tienda; una terminal con el módulo, lo de SU tienda (lo decide la base). El Balance
// se dibuja si cuadra lo de fondo, con un aviso si una cuenta difiere (ADR-0619); si no, la comprobación y la guía de qué falta. Los saldos de arranque los registra el líder.
export default async function BalancePage({ searchParams }: { searchParams: Promise<{ corte?: string; desde?: string; hasta?: string; ver?: string; sede?: string; mes?: string; forma?: string }> }) {
  const persona = await exigirModulo("reportes_financieros");
  const sp = await searchParams;
  const hoy = hoyLima();
  const periodo = leerPeriodo(sp, hoy);
  const { mes, hasta: corte } = periodo;
  const esLider = persona.rol === "lider";
  const veTodo = veEstadosFinancierosDeTodoDe(persona);
  // «Todas las sedes» de la barra del telar es lo que aquí se llama «cayla» (el Balance de CAYLA entera).
  const pedida = sedeDeLaUrl(sp);
  // «Empresa» no tiene un Balance aparte: es el de CAYLA entera.
  const ver = veTodo ? (pedida !== "cayla" && pedida !== "todas" && pedida !== "empresa" ? pedida : "cayla") : persona.ubicacionId;
  const params = paramsDe(sp);
  const cabecera = <CabeceraEstados pantalla="vale" mes={mes} sede={veTodo ? pedida : (persona.ubicacionId ?? "todas")} hoy={hoy} params={params} />;

  const href = (ruta: string, otra?: string) => hrefTelar(ruta, params, otra ? { sede: otra } : {}, { mismaPantalla: false, mesDeHoy: mesDelDia(hoy) });
  const deUnaSede = !veTodo || ver !== "cayla";
  const base = rangoMes(mesAnterior(mesDe(hoy)));
  const parametros = await getParametrosFinanzas();
  const cortes = cortesAnteriores(corte, parametros?.inicioFinanzas ?? null);

  const [chequeos, lineas, unidades, saldos, erBase, sueldosEstimados] = await Promise.all([
    deUnaSede ? Promise.resolve({ datos: [], falla: null }) : getConciliacion(corte),
    deUnaSede ? Promise.resolve({ datos: [], falla: null }) : getBalanceGeneral(corte),
    getBalancePorTienda(corte),
    deUnaSede ? Promise.resolve({ datos: [], falla: null }) : getSaldosIniciales(),
    // Para cuántos meses de venta alcanza la mercadería: lo que costó lo vendido en el último mes completo (CAYLA). Apoyo: sin él, el
    // medidor dice que falta un mes con ventas.
    deUnaSede ? Promise.resolve(null) : getEstadoResultados(base.desde, base.hasta),
    // Los sueldos que Ganancias y pérdidas ya resta y el libro todavía no: la misma provisión y las mismas fechas (del 1 al corte), para que el aviso diga siempre su misma cifra. Si falla, no se afirma nada.
    deUnaSede ? Promise.resolve(0) : getSueldosEstimados(corte),
  ]);
  const costoDelMes = erBase && !erBase.falla ? (erBase.datos.find((f) => f.unidad === "consolidado")?.costo ?? null) : null;
  // Si la comprobación no se pudo leer, no se sabe si cuadra: unos chequeos vacíos no significan «faltan los saldos de arranque» (tarea 87).
  const sinComprobar = !deUnaSede && !!chequeos.falla;
  const sit = deUnaSede || sinComprobar ? null : situacion(chequeos.datos);
  const dibuja = sit ? seDibuja(sit) : null;
  const grupos = dibuja ? gruposDelBalance(lineas.datos) : [];
  const medidas = dibuja ? medidores(grupos, costoDelMes) : null;
  const avisoSueldos = avisoSueldosDelBalance(grupos, sueldosEstimados);
  const recomendaciones = recomendacionesVale({ cuadra: dibuja, sinComprobar, conDiferencias: sit?.tipo === "con_diferencias", medidas, unidades: unidades.datos, sede: deUnaSede ? ver : null, href });
  const unidad = deUnaSede ? (unidades.datos.find((u) => u.ubicacionId === ver) ?? unidades.datos[0] ?? null) : null;
  const fallas = sinFallasRepetidas([chequeos.falla, lineas.falla, unidades.falla, saldos.falla]);
  const etiquetaActual = etiquetaDelCorte(corte);
  const conVidrio = deUnaSede ? !!unidad : !!dibuja;
  // Con qué se compara: un cierre que no cuadró no se usa. Si no se puede leer, la pantalla sale sin comparar. Va después de lo de hoy, y solo si hay algo que dibujar: pedidos a la vez, los cierres
  // le quitaban a la comprobación de hoy los dos núcleos de la base y la dejaban cerca del corte de 8 s (ADR-0777).
  const anteriores = await Promise.all(
    (conVidrio ? cortes : []).map(async (c) => {
      if (deUnaSede) return { etiqueta: c.etiqueta, grupos: null, unidades: (await getBalancePorTienda(c.corte)).datos };
      const [ch, li] = await Promise.all([getConciliacion(c.corte), getBalanceGeneral(c.corte)]);
      const sirve = !ch.falla && !li.falla && li.datos.length > 0 && situacion(ch.datos).tipo === "cuadra";
      return { etiqueta: c.etiqueta, grupos: sirve ? gruposDelBalance(li.datos) : null, unidades: [] as UnidadBalance[] };
    }),
  );

  return (
    <div className="space-y-4">
      {cabecera}
      {fallas.map((f) => (
        <Aviso key={f} tono="error">
          {f}
        </Aviso>
      ))}
      {unidades.sueldosSinLeer && (
        <Aviso tono="atencion" chico>
          No se pudieron leer los sueldos: la utilidad de cada tienda no los resta. Vuelve a cargar en un rato.
        </Aviso>
      )}
      {sit?.tipo === "con_diferencias" && <AvisoDiferencias diferencias={sit.diferencias} esLider={esLider} hoy={hoy} saldos={saldos.datos} />}
      {conVidrio && !deUnaSede && (() => {
        const partes = partesDelBalance({ grupos, comparadas: anteriores, etiquetaActual, corte });
        const t = totalesDelBalance(grupos);
        const delLado = (lado: "tiene" | "debe" | "tuyo") => partes.filter((p) => grupos.find((g) => g.clave === p.clave)?.lado === lado);
        return (
          <EstadoEnInforme
            nombre={`Patrimonio · ${periodo.al}`}
            lectura={lecturaDelBalance(grupos, anteriores.at(-1)?.grupos ?? null, corte)}
            grafico={
              <TubosDelBalance
                guia="fin-vale.tubos"
                arriba={{ rotulo: "Activo", cifra: solesCentimos(t.tiene), partes: delLado("tiene") }}
                abajo={{ rotulo: "Pasivo + Patrimonio", cifra: `${solesCentimos(t.debe)} + ${solesCentimos(t.tuyo)}`, partes: [...delLado("debe"), ...delLado("tuyo")] }}
                huecos={["tuyo"]}
              />
            }
            guiaRespuesta="fin-vale.respuesta"
            guiaInforme="fin-vale.partes"
            guiaContador="fin-vale.libro"
            aviso={
              avisoSueldos ? (
                <Aviso tono="atencion" chico>
                  {avisoSueldos}
                </Aviso>
              ) : undefined
            }
            informe={informeDelBalance({ grupos, partes, comparadas: anteriores, etiquetaActual, avisoResultado: avisoSueldos })}
          />
        );
      })()}
      {conVidrio && deUnaSede && unidad && (() => {
        const comparadas = anteriores.map((c) => ({ etiqueta: c.etiqueta, unidad: c.unidades.find((u) => u.ubicacionId === unidad.ubicacionId) ?? null }));
        const partes = partesDeLaSede({ unidad, comparadas, etiquetaActual, corte });
        const de = (...claves: string[]) => partes.filter((p) => claves.includes(p.clave));
        const tiene = tieneLaSede(unidad);
        return (
          <EstadoEnInforme
            nombre={`${unidad.nombre} · ${periodo.al}`}
            lectura={lecturaDeLaSede(unidad, comparadas.at(-1)?.unidad ?? null, corte)}
            grafico={
              <TubosDelBalance
                arriba={{ rotulo: "Lo que tiene", cifra: solesCentimos(tiene), partes: de("caja", "mercaderia", "tela", "equipos") }}
                abajo={{ rotulo: "Lo que debe y lo invertido", cifra: `Debe ${solesCentimos(unidad.facturasPorPagar)} + invertido ${solesCentimos(unidad.invertido)}`, partes: de("facturas", "invertido") }}
                huecos={["invertido"]}
              />
            }
            guiaRespuesta="fin-balance.tienda-respuesta"
            guiaInforme="fin-balance.tienda-partes"
            guiaContador="fin-balance.tienda-libro"
            informe={informeDeLaSede({ unidad, partes, comparadas, etiquetaActual })}
          />
        );
      })()}
      {deUnaSede && !unidad && (
        <Vacio icono={<Store />} titulo="No hay una tienda que mostrar">
          Lo que es de una tienda se ve desde su sede. Si trabajas en una, elígela arriba.
        </Vacio>
      )}
      {!conVidrio && !deUnaSede && <BalancePanel esLider={esLider} hoy={hoy} chequeos={chequeos.datos} unidades={unidades.datos} saldos={saldos.datos} comprobacionFallo={sinComprobar} />}
      {recomendaciones.length > 0 && <Recomendaciones recomendaciones={recomendaciones} />}
      {conVidrio && !deUnaSede && (
        <MasDelEstado texto={textoDeVerMas(["dos preguntas que importan", "lo de cada sede", "cómo se comprobó"])!} guia="fin-vale.mas">
          <MasDelBalance esLider={esLider} hoy={hoy} chequeos={chequeos.datos} unidades={unidades.datos} saldos={saldos.datos} medidas={medidas} />
        </MasDelEstado>
      )}
      {conVidrio && deUnaSede && unidad && (
        <MasDelEstado texto={textoDeVerMas(["cómo le fue en el mes"])!} guia="fin-balance.tienda-mas">
          <MasDeLaSede unidad={unidad} hoy={hoy} veTodo={veTodo} />
        </MasDelEstado>
      )}
    </div>
  );
}
