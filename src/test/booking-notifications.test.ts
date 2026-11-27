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
