import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientsTab } from '@/components/admin/clients-tab';
const mocks = vi.hoisted(() => ({ update: vi.fn(), fetch: vi.fn(), search: {} as Record<string, string> }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/lib/clients.functions', () => ({ getClients: mocks.fetch }));
vi.mock('@/lib/finance.functions', () => ({ getFinancePage: vi.fn() }));
vi.mock('@/components/admin/management-shared', async importOriginal => ({ ...await importOriginal<typeof import('@/components/admin/management-shared')>(), useManagementSearch: () => ({ search: mocks.search, update: mocks.update }) }));
const row = { id: 'phone:1', name: 'Ana Teste', attendance_count: 2, paid_cents: 12999, last_attendance: '2001-01-01T10:00:00Z', services: [{ name: 'Cílios', quantity: 2 }], bookings: [{id:'original-a',service_name:'Cílios',starts_at:'2001-01-01T10:00:00Z',status:'completed'}] };
afterEach(() => { cleanup(); vi.clearAllMocks(); mocks.search = {}; });
function show() {
 mocks.fetch.mockResolvedValue({ rows: [row], total: 1 });
 const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
 render(<QueryClientProvider client={client}><ClientsTab /></QueryClientProvider>);
 return client;
}
describe('Clientes no painel', () => {
 it('usa todo o histórico, abre a cliente e mantém filtros na URL', async () => {
  show();
  await screen.findByRole('button', { name: 'Ana Teste' });
  expect(mocks.fetch).toHaveBeenCalledWith({ data: { query: '', sort: 'last', offset: 0 } });
  fireEvent.click(screen.getByRole('button', { name: 'Ana Teste' }));
  expect(mocks.update).toHaveBeenCalledWith({ clientId: 'phone:1' });
  fireEvent.change(screen.getByRole('textbox', { name: 'Pesquisar por nome' }), { target: { value: 'Ana' } });
  expect(mocks.update).toHaveBeenCalledWith({ clientQuery: 'Ana', clientPage: '1', clientId: '' });
  fireEvent.change(screen.getByRole('combobox', { name: 'Ordenar clientes' }), { target: { value: 'paid' } });
  expect(mocks.update).toHaveBeenCalledWith({ clientSort: 'paid', clientPage: '1', clientId: '' });
 });
 it('mostra os registros individuais e abre o agendamento original', async () => {
  mocks.search = { clientId: row.id };show();
  const open=await screen.findByRole('button',{name:'Abrir agendamento'});
  expect(screen.getByText('original-a')).toBeInTheDocument();fireEvent.click(open);
  expect(mocks.update).toHaveBeenCalledWith({ booking:'original-a',clientId:'' });
 });
 it('reconsulta após as invalidações administrativas existentes', async () => {
  const client = show();
  await screen.findByRole('button', { name: 'Ana Teste' });
  mocks.fetch.mockResolvedValue({ rows: [{ ...row, attendance_count: 1, paid_cents: 9999 }], total: 1 });
  await client.invalidateQueries({ queryKey: ['management-data'] });
  await waitFor(() => expect(screen.getByRole('cell', { name: /^1$/ })).toBeInTheDocument());
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
 });
});
