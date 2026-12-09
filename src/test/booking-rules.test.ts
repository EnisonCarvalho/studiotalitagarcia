import { describe, expect, it } from "vitest";
import { depositSplit, isValidDuration, manualPayment, shouldAutoComplete, totals } from "@/lib/booking-rules";

describe("sinal de 50%", () => {
  it("R$ 24,99 → sinal R$ 12,50 e saldo R$ 12,49", () => {
    expect(depositSplit(2499, 50)).toEqual({ deposit: 1250, balance: 1249 });
  });
  it("R$ 99,99 → sinal R$ 50,00 e saldo R$ 49,99", () => {
    expect(depositSplit(9999, 50)).toEqual({ deposit: 5000, balance: 4999 });
  });
  it("sinal + saldo sempre igual ao total", () => {
    for (const t of [999, 2499, 5499, 12345]) {
      const { deposit, balance } = depositSplit(t, 50);
      expect(deposit + balance).toBe(t);
    }
  });
});

describe("sinal informado no agendamento manual", () => {
  it("mantém o valor integral a pagar quando a cliente não pagou o sinal", () => {
    expect(manualPayment(8999, 0)).toEqual({ depositCents: 0, balanceCents: 8999, paymentStatus: "manual_unpaid" });
  });

  it("desconta do total o sinal pago informado pela administradora", () => {
    expect(manualPayment(8999, 2700)).toEqual({ depositCents: 2700, balanceCents: 6299, paymentStatus: "manual_paid" });
  });

  it("não aceita sinal negativo, fracionado em centavos ou acima do total", () => {
    expect(() => manualPayment(8999, -1)).toThrow("invalid_deposit");
    expect(() => manualPayment(8999, 10.5)).toThrow("invalid_deposit");
    expect(() => manualPayment(8999, 9000)).toThrow("invalid_deposit");
  });
});

describe("conclusão automática no horário de Fortaleza", () => {
  it("conclui um confirmado cujo término já passou", () => {
    const now = new Date("2026-11-27T15:00:01-03:00").getTime();
    expect(shouldAutoComplete("confirmed", "2026-11-27T15:00:00-03:00", now)).toBe(true);
  });

  it("mantém confirmados futuros ou ainda em andamento", () => {
    const now = new Date("2026-11-27T15:30:00-03:00").getTime();
    expect(shouldAutoComplete("confirmed", "2026-11-28T10:00:00-03:00", now)).toBe(false);
    expect(shouldAutoComplete("confirmed", "2026-11-27T16:00:00-03:00", now)).toBe(false);
  });

  it("preserva um agendamento cancelado mesmo após o término", () => {
    const now = new Date("2026-11-27T15:00:01-03:00").getTime();
    expect(shouldAutoComplete("cancelled", "2026-11-27T15:00:00-03:00", now)).toBe(false);
  });
});

describe("limite de 150 minutos", () => {
  it("serviço + adicionais acima de 120 min é bloqueado", () => {
    expect(totals({ price_cents: 9999, duration_min: 150 }, [{ price_cents: 499, duration_min: 10 }]).withinLimit).toBe(false);
  });
  it("exatamente 150 min é permitido", () => {
    expect(totals({ price_cents: 6999, duration_min: 120 }, [{ price_cents: 999, duration_min: 20 }, { price_cents: 499, duration_min: 10 }]).withinLimit).toBe(true);
  });
  it("adicionais somam ao preço", () => {
    expect(totals({ price_cents: 4999, duration_min: 60 }, [{ price_cents: 999, duration_min: 15 }]).price).toBe(5998);
  });
  it("durações editáveis só entre 1 e 150", () => {
    expect(isValidDuration(0)).toBe(false);
    expect(isValidDuration(151)).toBe(false);
    expect(isValidDuration(150)).toBe(true);
  });
});
