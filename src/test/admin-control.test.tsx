import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AttendanceActions } from '@/components/admin/attendance-actions';
import { attendanceReport, financeReport, type FinancialEntry } from '@/lib/finance';
import { shouldAutoComplete } from '@/lib/booking-rules';
const mocks=vi.hoisted(()=>({save:vi.fn(async()=>({ok:true})),refresh:vi.fn(async()=>{})}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock('@/lib/finance.functions',()=>({attendanceAction:mocks.save}));
vi.mock('@/components/admin/management-shared',()=>({fieldClass:'',useRefreshManagement:()=>mocks.refresh}));
vi.mock('@/components/admin/booking-editor',()=>({BookingEditor:()=>null}));
const booking={id:'00000000-0000-4000-8000-000000000001',status:'completed',service_name:'Teste isolado',customer_name:'Cliente teste',total_cents:12999,ends_at:'2001-01-01T12:00:00Z',starts_at:'2001-01-01T11:00:00Z',duration_min:60};
function show(changes:Partial<typeof booking> & {deleted_at?:string}={}){render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}})}><AttendanceActions booking={{...booking,...changes}} allowEdit/></QueryClientProvider>);}
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe('Prioridade e operações administrativas',()=>{
 it('permite cancelar um atendimento concluído, sem enviar cobrança ou estorno',async()=>{
  show();fireEvent.click(screen.getByRole('button',{name:'Cancelar agendamento'}));
  fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));
  await waitFor(()=>expect(mocks.save).toHaveBeenCalledWith({data:{id:booking.id,action:'cancel',received:false,amountCents:null,receivedOn:null}},expect.objectContaining({client:expect.any(QueryClient)})));
  await waitFor(()=>expect(mocks.refresh).toHaveBeenCalled());
 });
 it('exige confirmação antes de excluir e registra exclusão recuperável',async()=>{
  show();fireEvent.click(screen.getByRole('button',{name:'Excluir atendimento'}));
  expect(screen.getByRole('button',{name:'Confirmar'})).toBeDisabled();
  expect(mocks.save).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));
  await waitFor(()=>expect(mocks.save).toHaveBeenCalledWith({data:{id:booking.id,action:'delete',received:false,amountCents:null,receivedOn:null}},expect.objectContaining({client:expect.any(QueryClient)})));
 });
 it('recupera um excluído somente por ação explícita, sem mudar o recebimento',async()=>{
  show({status:'cancelled',deleted_at:'2001-01-02T00:00:00Z'});
  expect(screen.queryByRole('button',{name:'Excluir atendimento'})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Recuperar atendimento'}));fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'Confirmar'}));
  await waitFor(()=>expect(mocks.save).toHaveBeenCalledWith({data:{id:booking.id,action:'restore',received:false,amountCents:null,receivedOn:null}},expect.objectContaining({client:expect.any(QueryClient)})));
 });
 it('não infere conclusão automática depois de uma decisão manual',()=>{
  const now=Date.parse('2001-01-02T00:00:00Z');
  expect(shouldAutoComplete('confirmed',booking.ends_at,now,true)).toBe(false);
  expect(shouldAutoComplete('confirmed',booking.ends_at,now,false)).toBe(true);
 });
 it('retira excluídos e reabertos dos atendimentos sem apagar receitas já recebidas',()=>{
  const rows=[{...booking,service_id:null,category:'Teste',origin:'Site',received_cents:12999,received_on:'2001-01-01',revenue_deleted:false},
   {...booking,id:'excluded',deleted_at:'2001-01-02T00:00:00Z',service_id:null,category:'Teste',origin:'Site',received_cents:12999,received_on:'2001-01-01',revenue_deleted:false},
   {...booking,id:'reopened',status:'confirmed',service_id:null,category:'Teste',origin:'Administrador',received_cents:12999,received_on:'2001-01-01',revenue_deleted:false}];
  expect(attendanceReport(rows,{from:'',to:'',client:'',service:'',category:''}).total).toBe(1);
  const entry:FinancialEntry={id:'receipt',booking_id:'reopened',kind:'revenue',description:'Teste',customer_name:'Teste',service_name:'Teste',amount_cents:12999,occurred_on:'2001-01-01',category:'Teste',note:'',origin:'automatic',deleted_at:null,created_at:'2001-01-01T00:00:00Z',updated_at:'2001-01-01T00:00:00Z'};
  expect(financeReport([entry],{from:'',to:''}).revenue).toBe(12999);
 });
});
