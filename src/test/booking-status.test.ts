// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  booking: { id: "00000000-0000-4000-8000-000000000001", status: "expired", mp_payment_id: "123", deposit_cents: 900 },
  search: vi.fn(), payment: vi.fn(), rpc: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  const builder = { inputValidator: () => builder, handler: (handler: unknown) => handler };
  return builder;
} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: mocks.booking }) }) }) }),
  rpc: mocks.rpc,
} }));
vi.mock("@/lib/mercadopago.server", () => ({ mpSearchByReference: mocks.search, mpGetPayment: mocks.payment }));
import { getBookingStatus } from "@/lib/booking.functions";

// The server builder is replaced only in this isolated test; no requests or charges.
const status = getBookingStatus as unknown as (args: { data: { id: string } }) => Promise<unknown>;
beforeEach(() => {
  mocks.booking.status = "expired";
  mocks.search.mockResolvedValue([{ id: 123, status: "approved" }]);
  mocks.payment.mockResolvedValue({ id: 123, status: "approved", external_reference: mocks.booking.id, transaction_amount: 9 });
  mocks.rpc.mockImplementation((name: string) => name === "get_booking_public" ? { maybeSingle: async () => ({ data: { status: "confirmed" } }) } : Promise.resolve({ error: null }));
});
afterEach(() => vi.clearAllMocks());
describe("reconciliação de status sem novas cobranças", () => {
  it("recupera um expirado com sinal realmente aprovado de R$ 9,00", async () => {
    expect(await status({ data: { id: mocks.booking.id } })).toEqual({ status: "confirmed" });
    expect(mocks.rpc).toHaveBeenCalledWith("apply_payment_status", { _booking_id: mocks.booking.id, _payment_id: "123", _mp_status: "approved" });
  });
  it("consulta a confirmação real também quando o sinal está pendente", async () => {
    mocks.booking.status = "pending";
    await status({ data: { id: mocks.booking.id } });
    expect(mocks.payment).toHaveBeenCalledWith("123");
  });
  it("não confirma sinal de valor diferente do registrado", async () => {
    mocks.payment.mockResolvedValue({ id: 123, status: "approved", external_reference: mocks.booking.id, transaction_amount: 8 });
    await status({ data: { id: mocks.booking.id } });
    expect(mocks.rpc).not.toHaveBeenCalledWith("apply_payment_status", expect.anything());
  });
  it("não usa pagamento de outra reserva", async () => {
    mocks.payment.mockResolvedValue({ id: 123, status: "approved", external_reference: "outra-reserva", transaction_amount: 9 });
    await status({ data: { id: mocks.booking.id } });
    expect(mocks.rpc).not.toHaveBeenCalledWith("apply_payment_status", expect.anything());
  });
  it.each(["confirmed", "completed", "cancelled"])("preserva o agendamento %s sem reabrir pagamento", async (value) => {
    mocks.booking.status = value;
    await status({ data: { id: mocks.booking.id } });
    expect(mocks.search).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalledWith("apply_payment_status", expect.anything());
  });
});
it('confere o identificador original quando a busca do provedor não retorna resultados', async()=>{
 mocks.search.mockResolvedValue([]);
 await status({data:{id:mocks.booking.id}});
 expect(mocks.payment).toHaveBeenCalledWith('123');
 expect(mocks.rpc).toHaveBeenCalledWith('apply_payment_status',expect.objectContaining({_mp_status:'approved'}));
});
it('não grava um expirado cujo Pix foi cancelado pelo provedor',async()=>{
 mocks.payment.mockResolvedValue({id:123,status:'cancelled',external_reference:mocks.booking.id,transaction_amount:9});
 await status({data:{id:mocks.booking.id}});
 expect(mocks.rpc).not.toHaveBeenCalledWith('apply_payment_status',expect.anything());
});
