import { localDay } from './booking-rules';

// Enable only after explicit approval and successful additive migration.
export const FINANCE_SCHEMA_READY = true;

export type FinancialEntry = {
 id: string; booking_id: string | null; kind: 'revenue' | 'expense' | 'refund'; description: string;
 customer_name: string; service_name: string; amount_cents: number; occurred_on: string; category: string;
 note: string; origin: 'manual' | 'automatic'; deleted_at: string | null; created_at: string; updated_at: string;
 admin_edited?: boolean;
};
export type Attendance = {
 id: string; service_id: string | null; service_name: string; customer_name: string; category: string;
 starts_at: string; ends_at: string; total_cents: number; status: string; origin: string;
 received_cents: number | null; received_on: string | null; revenue_deleted: boolean;
 customer_phone?: string; customer_email?: string; duration_min?: number; client_id?: string | null;
 deleted_at?: string | null; admin_status_override?: boolean;
};
export type FinanceData = { entries: FinancialEntry[]; bookings: Attendance[] };
export type Period = { from: string; to: string };
export const PERIODS = [['today','Hoje'],['yesterday','Ontem'],['week','Esta semana'],['month','Este mês'],['previous','Mês anterior'],['year','Este ano'],['all','Todo o período'],['custom','Período personalizado']] as const;
export const EXPENSE_CATEGORIES = ['Materiais','Equipamentos','Aluguel','Energia','Água','Internet','Marketing','Taxas','Manutenção','Outros'];
export function periodRange(preset: string, custom: Period, now = new Date()): Period {
 const day = localDay(now); const base = new Date(`${day}T12:00:00-03:00`);
 const shifted = (n: number) => localDay(new Date(base.getTime()+n*864e5));
 const [y='2026', m='01'] = day.split('-');
 if(preset==='today') return {from:day,to:day};
 if(preset==='yesterday') return {from:shifted(-1),to:shifted(-1)};
 if(preset==='week') return {from:shifted(-((base.getUTCDay()+6)%7)),to:day};
 if(preset==='month') return {from:`${y}-${m}-01`,to:day};
 if(preset==='previous') { const end = new Date(`${y}-${m}-01T12:00:00-03:00`); end.setUTCDate(0); const last=localDay(end); return {from:last.slice(0,7)+'-01',to:last}; }
 if(preset==='year') return {from:`${y}-01-01`,to:day};
 if(preset==='custom') return custom;
 return {from:'',to:''};
}
export function inPeriod(day: string, period: Period) { return (!period.from || day>=period.from) && (!period.to || day<=period.to); }
export function cents(value: string): number {
 if (!/^\d+(?:[.,]\d{1,2})?$/.test(value.trim())) throw new Error('Informe um valor positivo com até duas casas decimais.');
 const [whole='0',decimal=''] = value.trim().replace(',','.').split('.');
 const n=Number(whole)*100+Number(decimal.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n<=0||n>2147483647) throw new Error('Informe um valor válido maior que zero.');
 return n;
}
export function financeReport(entries: FinancialEntry[],period: Period) {
 const rows=entries.filter(e=>!e.deleted_at&&inPeriod(e.occurred_on,period)).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on)||a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
 let revenue=0,expenses=0,balance=0;
 const months=new Map<string,{month:string;revenue:number;expenses:number;profit:number}>();
 const categories=new Map<string,number>();
 const cash=rows.map(e=>{const incoming=e.kind==='revenue'?e.amount_cents:0; const outgoing=e.kind!=='revenue'?e.amount_cents:0;
 revenue+=incoming;expenses+=outgoing;balance+=incoming-outgoing;
 const month=e.occurred_on.slice(0,7);const item=months.get(month)??{month,revenue:0,expenses:0,profit:0};item.revenue+=incoming;item.expenses+=outgoing;item.profit=item.revenue-item.expenses;months.set(month,item);
 if(outgoing) categories.set(e.kind==='refund'?'Estornos / devoluções':e.category,(categories.get(e.kind==='refund'?'Estornos / devoluções':e.category)??0)+outgoing);
 return {...e,incoming,outgoing,balance};});
 return {rows,revenue,expenses,profit:revenue-expenses,cash,months:[...months.values()],categories:[...categories].map(([name,value])=>({name,value}))};
}
export type AttendanceFilters = Period & { client: string; service: string; category: string };
export function attendanceReport(bookings: Attendance[],filters: AttendanceFilters,now=Date.now()) {
 const rows=bookings.filter(b=>!b.deleted_at&&b.status==='completed'&&Date.parse(b.starts_at)<=now&&inPeriod(localDay(new Date(b.starts_at)),filters)&&b.customer_name.toLocaleLowerCase('pt-BR').includes(filters.client.toLocaleLowerCase('pt-BR'))&&(!filters.service||b.service_name===filters.service)&&(!filters.category||b.category===filters.category)).sort((a,b)=>b.starts_at.localeCompare(a.starts_at));
 const group=(key: 'category'|'service_name')=>{const map=new Map<string,number>();rows.forEach(b=>map.set(b[key],(map.get(b[key])??0)+1));return [...map].map(([name,value])=>({name,value})).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name));};
 const months=new Map<string,number>();rows.forEach(b=>{const month=localDay(new Date(b.starts_at)).slice(0,7);months.set(month,(months.get(month)??0)+1);});
 return {rows,total:rows.length,categories:group('category'),services:group('service_name'),months:[...months].sort(([a],[b])=>a.localeCompare(b)).map(([name,value])=>({name,value}))};
}
