import { describe, expect, it } from "vitest";
import { addBookingNotification } from "@/lib/booking-notifications";

const booking = { id: "booking-1", customer_name: "Maria Silva", service_name: "Design simples", starts_at: "2026-11-28T12:00:00-03:00" };

describe("notificações de novos agendamentos", () => {
  it("adiciona um novo agendamento como não lido", () => {
    const result = addBookingNotification([], booking);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: "booking-1", customerName: "Maria Silva", serviceName: "Design simples", read: false });
  });

  it("não duplica o mesmo agendamento recebido novamente", () => {
    const first = addBookingNotification([], booking);
    expect(addBookingNotification(first, booking)).toBe(first);
    expect(first).toHaveLength(1);
  });
});

import { buildBookingPushData, shouldPushBooking } from "@/lib/booking-notifications";

describe("avisos no celular de novos agendamentos", () => {
  const now = new Date("2026-12-01T13:00:00Z").getTime();
  it("avisa um agendamento novo e pendente feito pelo site", () => {
    expect(shouldPushBooking({ status: "pending", created_at: "2026-12-01T12:59:30Z" }, now)).toBe(true);
  });
  it("não avisa agendamentos antigos ou que não estão pendentes", () => {
    expect(shouldPushBooking({ status: "pending", created_at: "2026-12-01T12:30:00Z" }, now)).toBe(false);
    expect(shouldPushBooking({ status: "confirmed", created_at: "2026-12-01T12:59:30Z" }, now)).toBe(false);
  });
  it("o aviso mostra cliente, serviço e horário e abre o agendamento", () => {
    const data = buildBookingPushData({ id: "booking-1", customer_name: "Maria Silva", service_name: "Design simples" }, "28/11 09:00");
    expect(data.title).toBe("Novo agendamento realizado");
    expect(data.body).toContain("Maria Silva");
    expect(data.body).toContain("Design simples");
    expect(data.body).toContain("28/11 09:00");
    expect(data.url).toBe("/admin?booking=booking-1");
    expect(data.tag).toBe("booking-booking-1");
  });
});
