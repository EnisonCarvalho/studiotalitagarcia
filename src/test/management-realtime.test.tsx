import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const mock=vi.hoisted(()=>({event:undefined as (()=>void)|undefined,status:undefined as ((s:string)=>void)|undefined,channel:vi.fn(),remove:vi.fn()}));
vi.mock('@/lib/finance.functions',()=>({getFinancePage:vi.fn()}));
vi.mock('@tanstack/react-start',()=>({useServerFn:(f:unknown)=>f}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{channel:mock.channel,removeChannel:mock.remove}}));
import { useManagementRealtime } from '@/components/admin/management-shared';
afterEach(()=>{cleanup();vi.useRealTimers();vi.clearAllMocks();});
function Viewer(){useManagementRealtime('admin-test',true);return null;}
describe('integração dos módulos por eventos privados',()=>{
 it('agrupa eventos, atualiza todos os módulos e remove a assinatura sem verificações periódicas',async()=>{
  vi.useFakeTimers();
  const channel={on:vi.fn((_type:unknown,_filter:unknown,fn:()=>void)=>{mock.event=fn;return channel;}),subscribe:vi.fn((fn:(s:string)=>void)=>{mock.status=fn;return channel;})};
  mock.channel.mockReturnValue(channel);
  const qc=new QueryClient();const invalidate=vi.spyOn(qc,'invalidateQueries');
  const view=render(<QueryClientProvider client={qc}><Viewer/></QueryClientProvider>);
  expect(mock.channel).toHaveBeenCalledWith('studio-management:admin-test',{config:{private:true}});
  await act(async()=>{mock.event?.();mock.event?.();mock.event?.();vi.advanceTimersByTime(100);});
  expect(invalidate.mock.calls.map(c=>c[0]?.queryKey?.[0])).toEqual(['management-data','admin-bookings','slots','admin-audit','finance-audit']);
  await act(async()=>{vi.advanceTimersByTime(60000);});expect(invalidate).toHaveBeenCalledTimes(5);
  view.unmount();expect(mock.remove).toHaveBeenCalledWith(channel);
 });
});
