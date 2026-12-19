import { useEffect, useState, type ReactNode } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { getFinancePage } from '@/lib/finance.functions';
import { FINANCE_SCHEMA_READY, PERIODS, periodRange, type FinanceData } from '@/lib/finance';
import { exportReport, type ReportSheet } from '@/lib/finance-exports';

export const fieldClass='w-full rounded-md border border-input bg-background px-3 py-2 text-sm';
export function useManagementData() {
 const fetch=useServerFn(getFinancePage);
 return useQuery({queryKey:['management-data'],queryFn:async()=>{
 const result:FinanceData & {ready:boolean}={entries:[],bookings:[],ready:false};
 if(!FINANCE_SCHEMA_READY) return result;
 for(let offset=0;;offset+=500){const page=await fetch({data:{offset}});result.ready=page.ready;result.entries.push(...page.entries);result.bookings.push(...page.bookings);if(!page.ready||(page.entries.length<500&&page.bookings.length<500))break;}
 return result;
 },staleTime:30000});
}
export function useManagementSearch() {
 const route=getRouteApi('/_authenticated/admin');const search=route.useSearch();const navigate=route.useNavigate();
 const update=(values:Partial<typeof search>)=>navigate({search:prev=>({...prev,...values})});
 return {search,update,period:periodRange(search.preset??'month',{from:search.from??'',to:search.to??''})};
}
export function useRefreshManagement() {
 const qc=useQueryClient();return ()=>Promise.all(['management-data','admin-bookings','slots','admin-audit','finance-audit'].map(key=>qc.invalidateQueries({queryKey:[key]})));
}
export function useManagementRealtime(userId: string, enabled: boolean) {
 const qc=useQueryClient();
 useEffect(()=>{
  if (!enabled) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let subscribed=false;
  const refresh=()=>{
   if (timer) clearTimeout(timer);
   timer=setTimeout(()=>{for(const key of ['management-data','admin-bookings','slots','admin-audit','finance-audit']) void qc.invalidateQueries({queryKey:[key]});},100);
  };
  const channel=supabase.channel(`studio-management:${userId}`,{config:{private:true}})
   .on('broadcast',{event:'changed'},refresh)
   .subscribe(status=>{
    if(status!=='SUBSCRIBED') return;
    const stale=qc.getQueryCache().findAll().some(q=>['management-data','admin-bookings'].includes(String(q.queryKey[0])) && q.state.fetchStatus!=='fetching' && Date.now()-q.state.dataUpdatedAt>10000);
    if(subscribed || stale) refresh();
    subscribed=true;
   });
  return ()=>{if(timer) clearTimeout(timer);void supabase.removeChannel(channel);};
 },[qc,userId,enabled]);
}
export function ManagementFilters({children}:{children?:ReactNode}) {
 const {search,update}=useManagementSearch();
 return <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-3">
 <label className="grid gap-1 text-sm">Período<select className={fieldClass} value={search.preset??'month'} onChange={e=>update({preset:e.target.value})}>{PERIODS.map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
 {search.preset==='custom'&&<><label className="grid gap-1 text-sm">Data inicial<input className={fieldClass} type="date" value={search.from??''} onChange={e=>update({from:e.target.value})}/></label><label className="grid gap-1 text-sm">Data final<input className={fieldClass} type="date" value={search.to??''} onChange={e=>update({to:e.target.value})}/></label></>}{children}
 {(search.from&&search.to&&search.preset==='custom'&&search.from>search.to)&&<p role="alert" className="text-destructive">A data final deve ser igual ou posterior à inicial.</p>}
 </div>;
}
export function ExportButtons({sheets,ready,name}:{sheets:ReportSheet[];ready:boolean;name:string}) {
 const [busy,setBusy]=useState(false);const {period}=useManagementSearch();
 async function run(format:'pdf'|'xlsx'){setBusy(true);try{await exportReport(format,sheets,`${period.from||'Início'} a ${period.to||'hoje'} · America/Fortaleza`,name);}catch{toast.error('Não foi possível exportar. Tente novamente.');}finally{setBusy(false);}}
 return <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={!ready||busy} onClick={()=>run('pdf')}>Exportar PDF</Button><Button variant="outline" size="sm" disabled={!ready||busy} onClick={()=>run('xlsx')}>Exportar Excel</Button></div>;
}
export function PendingSchema() {return <p role="status" className="rounded-xl border border-border bg-blush/40 p-4 text-sm">Interfaces preparadas. O registro de movimentações e as ações de atendimento aguardam sua aprovação das alterações aditivas nos dados. Nenhum registro existente foi alterado.</p>;}
export function Table({headers,children}:{headers:string[];children:ReactNode}){return <div className="overflow-x-auto rounded-xl border border-border bg-card"><table className="w-full text-left text-sm"><thead className="bg-muted/50"><tr>{headers.map(h=><th key={h} scope="col" className="whitespace-nowrap p-3 font-medium">{h}</th>)}</tr></thead><tbody className="[&_td]:p-3 [&_tr]:border-t [&_tr]:border-border">{children}</tbody></table></div>;}
export function Bars({title,items,money=false}:{title:string;items:{name:string;value:number}[];money?:boolean}) {
 const max=Math.max(1,...items.map(e=>Math.abs(e.value)));
 return <section className="rounded-xl border border-border bg-card p-5"><h3 className="mb-4 font-serif text-xl">{title}</h3>{!items.length?<p className="text-sm text-muted-foreground">Sem registros no período.</p>:<div className="space-y-3">{items.map(e=><div key={e.name}><div className="mb-1 flex justify-between gap-3 text-sm"><span>{e.name}</span><span>{money?(e.value/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):e.value}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:`${Math.max(2,Math.abs(e.value)/max*100)}%`}}/></div></div>)}</div>}</section>;
}
