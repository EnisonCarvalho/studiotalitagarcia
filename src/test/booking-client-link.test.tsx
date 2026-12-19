import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BookingEditor } from '@/components/admin/booking-editor';

const mocks = vi.hoisted(() => ({ save: vi.fn(), clients: vi.fn(), close: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/admin-booking.functions', () => ({ saveAdminBooking: mocks.save }));
vi.mock('@/lib/clients.functions', () => ({ getAdminClientOptions: mocks.clients }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => ({ select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: table === 'services' ? [{ id: '11111111-1111-4111-8111-111111111111', name: 'Cílios', price_cents: 10000, duration_min: 150, allows_addons: false }] : [], error: null }) }) }) }) } }));
const first = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Ana Mesma', phone: '85999991111', email: 'primeira@example.test' };
const second = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Ana Mesma', phone: '85999991111', email: 'segunda@example.test' };
const booking = { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', client_id: first.id, customer_name: first.name, customer_phone: first.phone, customer_email: first.email, starts_at: '2001-01-01T11:00:00Z', service_id: null, service_name: 'Cílios', duration_min: 150, total_cents: 10000 };

afterEach(() => { cleanup(); vi.clearAllMocks(); });
function show(existing = false) {
 mocks.save.mockResolvedValue({ id: existing ? booking.id : 'novo-agendamento' });
 mocks.clients.mockResolvedValue({ rows: [first, second], total: 2 });
 const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
 render(<QueryClientProvider client={client}><BookingEditor {...(existing ? { booking } : {})} onClose={mocks.close} /></QueryClientProvider>);
}
async function chooseService() {
 await screen.findByRole('option', { name: /Cílios ·/ });
 fireEvent.change(screen.getByRole('combobox', { name: 'Serviço' }), { target: { value: '11111111-1111-4111-8111-111111111111' } });
}

describe('Vínculo permanente no formulário manual', () => {
 it('seleciona uma cliente cadastrada sem criar outra tela', async () => {
  show(); await chooseService();
  await screen.findByRole('option', { name: /Ana Mesma.*aaaaaaaa/ });
  fireEvent.change(screen.getByRole('combobox', { name: 'Cliente' }), { target: { value: first.id } });
  expect(screen.getByRole('textbox', { name: 'Nome da cliente' })).toHaveValue(first.name);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: expect.objectContaining({ clientId: first.id, createClient: false, paidDepositCents: 0 }) }));
 });
 it('cadastra automaticamente uma nova cliente no agendamento manual', async () => {
  show(); await chooseService();
  fireEvent.change(screen.getByRole('textbox', { name: 'Nome da cliente' }), { target: { value: 'Cliente Nova' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'WhatsApp' }), { target: { value: '85999992222' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: expect.objectContaining({ clientId: null, createClient: true }) }));
 });
 it('permite corrigir o vínculo sem alterar valores ou pagamentos', async () => {
  show(true);
  await screen.findByRole('option', { name: /Ana Mesma.*bbbbbbbb/ });
  fireEvent.change(screen.getByRole('combobox', { name: 'Cliente' }), { target: { value: second.id } });
  expect(screen.getByRole('textbox', { name: 'E-mail (opcional)' })).toHaveValue(second.email);
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ data: expect.objectContaining({ id: booking.id, clientId: second.id, createClient: false, paidDepositCents: 0 }) }));
 });
});
