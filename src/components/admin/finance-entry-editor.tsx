import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cents, EXPENSE_CATEGORIES, type Attendance, type FinancialEntry } from '@/lib/finance';
import { saveFinancialEntry } from '@/lib/finance.functions';
import { localDay } from '@/lib/booking-rules';
import { fieldClass,useRefreshManagement } from './management-shared';

export function FinanceEntryEditor({entry,kind,bookings,ready,onClose}:{entry?:FinancialEntry;kind:FinancialEntry['kind'];bookings:Attendance[];ready:boolean;onClose:()=>void}) {
 const [description,setDescription]=useState(entry?.description??'');const [customer,setCustomer]=useState(entry?.customer_name??'');const [service,setService]=useState(entry?.service_name??'');
 const [amount,setAmount]=useState(entry?String(entry.amount_cents/100):'');const [date,setDate]=useState(entry?.occurred_on??'');
 const [category,setCategory]=useState(entry?.category??'Outros');const [note,setNote]=useState(entry?.note??'');const [bookingId,setBookingId]=useState(entry?.booking_id??'');
 const [confirmed,setConfirmed]=useState(false);const save=useServerFn(saveFinancialEntry);const refresh=useRefreshManagement();
 const mutation=useMutation({mutationFn:save,onSuccess:async()=>{await refresh();toast.success('Lançamento salvo.');onClose();},onError:e=>toast.error(e.message)});
 function choose(id:string){setBookingId(id);const b=bookings.find(b=>b.id===id);if(b){setCustomer(b.customer_name);setService(b.service_name);setDescription(b.service_name);setAmount(String(b.total_cents/100));setCategory(b.category);}}
 function submit(e:FormEvent){e.preventDefault();try{mutation.mutate({data:{...(entry?{id:entry.id}:{}),kind,description,customer_name:customer,service_name:service,amount_cents:cents(amount),occurred_on:date,category,note,booking_id:bookingId||null}});}catch(e){toast.error(e instanceof Error?e.message:'Confira os campos.');}}
 return <form onSubmit={submit} className="grid gap-4"><fieldset disabled={!ready||mutation.isPending} className="grid gap-4">
 {kind==='revenue'&&<><label className="grid gap-1 text-sm">Atendimento concluído (opcional)<select className={fieldClass} value={bookingId} disabled={!!entry} onChange={e=>choose(e.target.value)}><option value="">Receita avulsa</option>{bookings.filter(b=>b.status==='completed'&&Date.parse(b.starts_at)<=Date.now()).map(b=><option value={b.id} key={b.id}>{b.customer_name} · {b.service_name}</option>)}</select></label><label className="grid gap-1 text-sm">Nome do cliente<input className={fieldClass} value={customer} maxLength={100} onChange={e=>setCustomer(e.target.value)}/></label><label className="grid gap-1 text-sm">Serviço realizado<input className={fieldClass} value={service} maxLength={200} onChange={e=>setService(e.target.value)}/></label></>}
 <label className="grid gap-1 text-sm">{kind==='expense'?'Nome da despesa':'Descrição'}<input required className={fieldClass} value={description} maxLength={500} onChange={e=>setDescription(e.target.value)}/></label>
 <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-sm">Valor (R$)<input className={fieldClass} required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label className="grid gap-1 text-sm">{kind==='revenue'?'Data do recebimento':'Data'}<input className={fieldClass} required type="date" max={localDay(new Date())} value={date} onChange={e=>setDate(e.target.value)}/></label></div>
 {kind==='expense'&&<label className="grid gap-1 text-sm">Categoria<select className={fieldClass} value={category} onChange={e=>setCategory(e.target.value)}>{EXPENSE_CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>}
 <label className="grid gap-1 text-sm">Observação (opcional)<textarea className={fieldClass} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></label>
 {kind==='revenue'&&<label className="flex items-center gap-2 text-sm"><input required type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo o recebimento integral nesta data, incluindo o sinal.</label>}
 {kind==='refund'&&<p className="text-sm text-muted-foreground">Registro gerencial de saída. Não solicita devolução no Mercado Pago.</p>}
 {entry?.origin==='automatic'&&<p className="text-sm text-muted-foreground">Sua correção manual terá prioridade: novas confirmações de recebimento não sobrescreverão este lançamento.</p>}
 <p className="text-xs text-muted-foreground">Não altera valores ou dados do agendamento original.</p></fieldset>
 <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Voltar</Button><Button type="submit" disabled={!ready||mutation.isPending||(kind==='revenue'&&!confirmed)}>Salvar lançamento</Button></div></form>;
}
