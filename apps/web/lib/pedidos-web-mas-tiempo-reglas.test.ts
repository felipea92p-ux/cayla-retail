import { describe, expect, it } from "vitest";
import {
  OPCIONES_DE_TIEMPO,
  mensajeMasTiempo,
  nuevoVencimiento,
  porQueNoSeReabre,
  reabrir,
  relojQueCorre,
  textoDeProrroga,
  textoDelNuevoPlazo,
  textoDelReloj,
} from "./pedidos-web-mas-tiempo-reglas";
import { leerDetalle, leerTablero, relojDeFila, cifrasDe, type PedidoDeLista } from "./pedidos-web-reglas";

// Lunes 30 nov 2026, 15:00 en Lima (20:00 UTC).
const AHORA = Date.parse("2026-11-30T20:00:00Z");
const EN = (h: number) => new Date(AHORA + h * 3_600_000).toISOString();

describe("relojQueCorre: el reloj al que se le puede dar tiempo (lo mismo que acepta aplazar_pedido_web)", () => {
  const base = { venceEn: null, pagado: 0, pagarHasta: null, recogerHasta: null } as const;

  it("por confirmar vigente: se cierra solo; ya vencido: ninguno (se reabre)", () => {
    expect(relojQueCorre({ ...base, estado: "por_confirmar", venceEn: EN(5) }, AHORA)).toEqual({ etapa: "por_confirmar", hasta: EN(5), quePasa: "se cierra solo", paso: false });
    expect(relojQueCorre({ ...base, estado: "por_confirmar", venceEn: EN(-1) }, AHORA)).toBeNull();
    expect(relojQueCorre({ ...base, estado: "por_confirmar", venceEn: null }, AHORA)).toBeNull();
  });

  it("confirmado: sin pago se anula solo; con un pago parcial solo avisa; sin plazo (espera con adelanto), ninguno; pasado, sigue y lo dice", () => {
    expect(relojQueCorre({ ...base, estado: "confirmado", pagarHasta: EN(10) }, AHORA)?.quePasa).toBe("se anula solo si no paga");
    expect(relojQueCorre({ ...base, estado: "confirmado", pagado: 20, pagarHasta: EN(10) }, AHORA)?.quePasa).toBe("avisa que no termina de pagar");
    expect(relojQueCorre({ ...base, estado: "confirmado", pagado: 20, pagarHasta: null }, AHORA)).toBeNull();
    expect(relojQueCorre({ ...base, estado: "confirmado", pagarHasta: EN(-3) }, AHORA)?.paso).toBe(true);
  });

  it("pagado: solo si está listo para recoger (tiene su plazo); entregado, vencido o anulado: ninguno", () => {
    expect(relojQueCorre({ ...base, estado: "pagado", recogerHasta: EN(48) }, AHORA)?.etapa).toBe("pagado");
    expect(relojQueCorre({ ...base, estado: "pagado", recogerHasta: null }, AHORA)).toBeNull();
    for (const estado of ["entregado", "vencido", "anulado"] as const) expect(relojQueCorre({ ...base, estado, venceEn: EN(5) }, AHORA)).toBeNull();
  });
});

describe("nuevoVencimiento: la misma cuenta que la base", () => {
  it("desde que vence si todavía no llegó; desde ahora si ya pasó", () => {
    expect(nuevoVencimiento(EN(5), 24, AHORA)).toBe(EN(29));
    expect(nuevoVencimiento(EN(-12), 24, AHORA)).toBe(EN(24));
  });
  it("las opciones caben en lo que acepta la base (1 a 168 h)", () => {
    for (const o of OPCIONES_DE_TIEMPO) expect(o.horas >= 1 && o.horas <= 168).toBe(true);
  });
});

describe("los textos", () => {
  it("el reloj de hoy y el nuevo, en palabras de tienda", () => {
    const r = relojQueCorre({ estado: "por_confirmar", venceEn: EN(3), pagado: 0, pagarHasta: null, recogerHasta: null }, AHORA)!;
    expect(textoDelReloj(r, AHORA)).toBe("Se cierra solo hoy a las 18:00");
    expect(textoDelNuevoPlazo(r, 24, AHORA)).toBe("Con 1 día más: se cierra solo mañana a las 18:00");
    const pasado = relojQueCorre({ estado: "pagado", venceEn: null, pagado: 50, pagarHasta: null, recogerHasta: EN(-21) }, AHORA)!;
    expect(textoDelReloj(pasado, AHORA)).toBe("Ya pasó su plazo: avisa que no lo recoge desde ayer a las 18:00");
    expect(textoDelNuevoPlazo(pasado, 72, AHORA)).toBe("Con 3 días más: avisa que no lo recoge el 3 dic a las 15:00");
  });

  it("la historia: quién dio cuánto y cuándo, o quién lo volvió a abrir", () => {
    expect(textoDeProrroga({ que: "aplazar", etapa: "confirmado", horas: 48, venceEn: EN(48), persona: "Micaela", creadoEn: EN(-1) }, AHORA)).toBe("Micaela le dio 2 días más hoy a las 14:00");
    expect(textoDeProrroga({ que: "reabrir", etapa: "por_confirmar", horas: null, venceEn: EN(24), persona: null, creadoEn: EN(0) }, AHORA)).toBe("Alguien lo volvió a abrir hoy a las 15:00");
  });

  it("el mensaje al cliente dice hasta cuándo, según la etapa, sin hablarle en femenino", () => {
    const p = { codigo: "W-0012", cliente: { nombre: "Ana Pérez", celular: "999888777" }, tiendaWeb: { nombre: "Trujillo" } } as never;
    expect(mensajeMasTiempo(p, { etapa: "reabierto", hasta: EN(24) }, AHORA)).toContain("Volvimos a abrir tu pedido W-0012");
    expect(mensajeMasTiempo(p, { etapa: "confirmado", hasta: EN(24) }, AHORA)).toContain("hasta mañana a las 15:00");
    for (const etapa of ["reabierto", "por_confirmar", "confirmado", "pagado"] as const) {
      expect(mensajeMasTiempo(p, { etapa, hasta: EN(24) }, AHORA)).toMatch(/^¡Hola Ana! /);
      expect(mensajeMasTiempo(p, { etapa, hasta: EN(24) }, AHORA)).not.toMatch(/bienvenida|clienta|socia/i);
    }
  });
});

describe("reabrir: lo que dice la base, sin ofrecer lo que rechazaría", () => {
  it("un vencido que la base deja reabrir; uno que se lee vencido sin cerrarse todavía, también", () => {
    expect(reabrir({ estado: "vencido", venceEn: null, noSeReabre: null }, AHORA)).toEqual({ puede: true });
    expect(reabrir({ estado: "por_confirmar", venceEn: EN(-1), noSeReabre: null }, AHORA)).toEqual({ puede: true });
  });
  it("no: vigente, anulado, una base que no lo dice, con cupón devuelto o viejo (estos dos, con su porqué)", () => {
    expect(reabrir({ estado: "por_confirmar", venceEn: EN(1), noSeReabre: "no_vencido" }, AHORA)).toEqual({ puede: false, porque: null });
    expect(reabrir({ estado: "anulado", venceEn: null, noSeReabre: "no_vencido" }, AHORA)).toEqual({ puede: false, porque: null });
    expect(reabrir({ estado: "vencido", venceEn: null, noSeReabre: "sin_base" }, AHORA)).toEqual({ puede: false, porque: null });
    expect(reabrir({ estado: "vencido", venceEn: null, noSeReabre: "cupon" }, AHORA)).toEqual({ puede: false, porque: porQueNoSeReabre("cupon") });
    expect(reabrir({ estado: "vencido", venceEn: null, noSeReabre: "viejo" }, AHORA)).toEqual({ puede: false, porque: porQueNoSeReabre("viejo") });
  });
});

describe("la lista y el detalle leen los plazos de la base (con el tiempo extra)", () => {
  it("el detalle trae pagar_hasta, recoger_hasta, la historia y si se reabre; sin ellos (base de antes) no ofrece reabrir", () => {
    const d = leerDetalle({
      pedido_id: "p",
      codigo: "W-1",
      estado: "vencido",
      pagar_hasta: null,
      recoger_hasta: null,
      no_se_reabre: null,
      prorrogas: [{ que: "aplazar", etapa: "por_confirmar", horas: 24, vence_en: EN(1), persona: "Felipe", creado_en: EN(-2) }, { que: "x" }],
    })!;
    expect(d.noSeReabre).toBeNull();
    expect(d.prorrogas).toHaveLength(1);
    expect(d.prorrogas[0]).toMatchObject({ que: "aplazar", horas: 24, persona: "Felipe" });
    expect("pagarHasta" in d).toBe(true);
    const viejo = leerDetalle({ pedido_id: "p", codigo: "W-1", estado: "vencido" })!;
    expect(viejo.noSeReabre).toBe("sin_base");
    expect("pagarHasta" in viejo).toBe(false);
  });

  it("un confirmado sin pago se anula cuando dice la base (con su extra), no a las 48 h de confirmarlo", () => {
    const t = leerTablero({
      plazos: { horas_para_confirmar: 24, horas_aviso_sin_pagar: 48, dias_aviso_sin_recoger: 7 },
      pedidos: [{ pedido_id: "a", codigo: "W-2", estado: "confirmado", total: 100, pagado: 0, falta: 100, confirmado_en: EN(-47), pagar_hasta: EN(25), recoger_hasta: null }],
    });
    const p = t.pedidos[0] as PedidoDeLista;
    expect(p.pagarHasta).toBe(EN(25));
    // Sin el extra (confirmado hace 47 h), se anularía en 1 h; con él, en 25 h.
    expect(relojDeFila(p, t.plazos, AHORA).texto).toBe("Sin pago, se anula en 25 h");
    expect(cifrasDe({ ...t, cobradoHoy: 0 }, AHORA).proximoAnulaEnMs).toBe(25 * 3_600_000);
  });

  it("sin pagar_hasta en la lista (una base de antes), se cuenta como siempre desde que se confirmó", () => {
    const t = leerTablero({
      plazos: { horas_para_confirmar: 24, horas_aviso_sin_pagar: 48, dias_aviso_sin_recoger: 7 },
      pedidos: [{ pedido_id: "a", codigo: "W-2", estado: "confirmado", total: 100, pagado: 0, falta: 100, confirmado_en: EN(-47) }],
    });
    expect(relojDeFila(t.pedidos[0]!, t.plazos, AHORA).texto).toBe("Sin pago, se anula en 1 h");
  });
});
