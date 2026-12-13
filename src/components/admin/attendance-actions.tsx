import { useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription } from '@/components/ui/dialog';
import { attendanceAction } from '@/lib/finance.functions';
import { FINANCE_SCHEMA_READY, cents, type Attendance } from '@/lib/finance';
import { brl, localDay } from '@/lib/booking-rules';
import { fieldClass,useRefreshManagement } from './management-shared';

type Action='complete'|'receive'|'reopen';
export function AttendanceActions({booking,ready=FINANCE_SCHEMA_READY}:{booking:Pick<Attendance,'id'|'status'|'service_name'|'customer_name'|'total_cents'|'ends_at'> & Partial<Attendance>;ready?:boolean}) {
 const [action,setAction]=useState<Action|null>(null);const [received,setReceived]=useState(false);const [confirmed,setConfirmed]=useState(false);
 const [amount,setAmount]=useState('');const [date,setDate]=useState('');const save=useServerFn(attendanceAction);const refresh=useRefreshManagement();
 const mutation=useMutation({mutationFn:save,onSuccess:async()=>{await refresh();setAction(null);toast.success('Atendimento atualizado. Nenhuma cobrança foi gerada.');},onError:e=>toast.error(e instanceof Error?e.message:'Não foi possível atualizar.')});
 function open(value:Action){setAction(value);setReceived(value==='receive');setConfirmed(false);setAmount(((booking.received_cents??booking.total_cents)/100).toFixed(2));setDate(booking.received_on??'');}
 function submit(e:FormEvent){e.preventDefault();if(!action||!confirmed)return;try{mutation.mutate({data:{id:booking.id,action,received:action!=='reopen'&&received,amountCents:action!=='reopen'&&received?cents(amount):null,receivedOn:action!=='reopen'&&received?date:null}});}catch(e){toast.error(e instanceof Error?e.message:'Confira o valor informado.');}}
 return <><div className="flex flex-wrap gap-2">
 {booking.status==='confirmed'&&<Button variant="outline" size="sm" disabled={!ready} onClick={()=>open('complete')}>Concluir atendimento</Button>}
 {booking.status==='completed'&&<><Button variant="outline" size="sm" disabled={!ready} onClick={()=>open('receive')}>{booking.received_on?'Corrigir recebimento':'Confirmar recebimento'}</Button><Button variant="ghost" size="sm" disabled={!ready} onClick={()=>open('reopen')}>Reabrir atendimento</Button></>}
 </div><Dialog open={action!==null} onOpenChange={v=>{if(!v&&!mutation.isPending)setAction(null);}}><DialogContent><DialogHeader><DialogTitle>{action==='complete'?'Concluir atendimento':action==='reopen'?'Reabrir atendimento':'Confirmar recebimento integral'}</DialogTitle><DialogDescription>{booking.customer_name} · {booking.service_name} · Valor original {brl(booking.total_cents)}</DialogDescription></DialogHeader>
 <form onSubmit={submit} className="grid gap-4">
 {action==='reopen'?<p className="text-sm text-muted-foreground">O horário precisa estar livre. Os recebimentos já registrados serão preservados. Se o horário de término já passou, a conclusão automática poderá ocorrer novamente.</p>:<><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={received} onChange={e=>setReceived(e.target.checked)} required={action==='receive'}/>Pagamento integral recebido</label>{received&&<><label className="grid gap-1 text-sm">Valor total efetivamente recebido (R$)<input className={fieldClass} type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} required/></label><label className="grid gap-1 text-sm">Data do recebimento<input className={fieldClass} type="date" max={localDay(new Date())} value={date} onChange={e=>setDate(e.target.value)} required/></label><p className="text-sm text-muted-foreground">Informe o total recebido, incluindo o sinal, sem lançá-lo separadamente. Não será feita nenhuma cobrança.</p>{booking.revenue_deleted&&<p className="text-sm text-destructive">A receita foi excluída. Esta confirmação não a recriará; recupere o lançamento em Financeiro.</p>}</>}</>}
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo {action==='reopen'?'a reabertura':action==='complete'?'a conclusão do atendimento':'o recebimento integral informado'}</label>
 <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={mutation.isPending} onClick={()=>setAction(null)}>Voltar</Button><Button type="submit" disabled={!ready||!confirmed||mutation.isPending}>Confirmar</Button></div></form>
 </DialogContent></Dialog></>;
}
