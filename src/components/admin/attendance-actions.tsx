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
import { BookingEditor } from './booking-editor';

type Action='complete'|'receive'|'reopen'|'cancel'|'delete'|'restore';
const titles:Record<Action,string>={complete:'Concluir atendimento',receive:'Confirmar recebimento integral',reopen:'Reabrir atendimento',cancel:'Cancelar agendamento',delete:'Excluir atendimento',restore:'Recuperar atendimento'};
export function AttendanceActions({booking,ready=FINANCE_SCHEMA_READY,allowEdit=false,onChanged}:{booking:Pick<Attendance,'id'|'status'|'service_name'|'customer_name'|'total_cents'|'ends_at'> & Partial<Attendance>;ready?:boolean;allowEdit?:boolean;onChanged?:()=>void}) {
 const [action,setAction]=useState<Action|null>(null);const [received,setReceived]=useState(false);const [confirmed,setConfirmed]=useState(false);const [editing,setEditing]=useState(false);
 const [amount,setAmount]=useState('');const [date,setDate]=useState('');const save=useServerFn(attendanceAction);const refresh=useRefreshManagement();
 const mutation=useMutation({mutationFn:save,onSuccess:async()=>{await refresh();setAction(null);onChanged?.();toast.success('Atendimento atualizado. Pagamentos preservados; nenhuma cobrança ou devolução foi gerada.');},onError:e=>toast.error(e instanceof Error?e.message:'Não foi possível atualizar.')});
 function open(value:Action){setAction(value);setReceived(value==='receive');setConfirmed(false);setAmount(((booking.received_cents??booking.total_cents)/100).toFixed(2));setDate(booking.received_on??'');}
 const handlesReceipt=action==='complete'||action==='receive';
 function submit(e:FormEvent){e.preventDefault();if(!action||!confirmed)return;try{mutation.mutate({data:{id:booking.id,action,received:handlesReceipt&&received,amountCents:handlesReceipt&&received?cents(amount):null,receivedOn:handlesReceipt&&received?date:null}});}catch(e){toast.error(e instanceof Error?e.message:'Confira o valor informado.');}}
 return <><div className="flex flex-wrap gap-2">
 {booking.deleted_at?<Button variant="outline" size="sm" disabled={!ready} onClick={()=>open('restore')}>Recuperar atendimento</Button>:<>
 {allowEdit&&booking.starts_at&&booking.duration_min!==undefined&&<Button variant="outline" size="sm" disabled={!ready} onClick={()=>setEditing(true)}>Editar / reagendar</Button>}
 {booking.status!=='completed'&&<Button variant="outline" size="sm" disabled={!ready} onClick={()=>open('complete')}>Concluir atendimento</Button>}
 {booking.status==='completed'&&<Button variant="outline" size="sm" disabled={!ready} onClick={()=>open('receive')}>{booking.received_on?'Corrigir recebimento':'Confirmar recebimento'}</Button>}
 {['completed','cancelled','expired'].includes(booking.status)&&<Button variant="ghost" size="sm" disabled={!ready} onClick={()=>open('reopen')}>Reabrir atendimento</Button>}
 {booking.status!=='cancelled'&&<Button variant="ghost" size="sm" disabled={!ready} onClick={()=>open('cancel')}>Cancelar agendamento</Button>}
 <Button variant="ghost" size="sm" disabled={!ready} onClick={()=>open('delete')}>Excluir atendimento</Button>
 </>}
 </div><Dialog open={action!==null} onOpenChange={v=>{if(!v&&!mutation.isPending)setAction(null);}}><DialogContent><DialogHeader><DialogTitle>{action?titles[action]:''}</DialogTitle><DialogDescription>{booking.customer_name} · {booking.service_name} · Valor original {brl(booking.total_cents)}</DialogDescription></DialogHeader>
 <form onSubmit={submit} className="grid gap-4">
 {handlesReceipt?<><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={received} onChange={e=>setReceived(e.target.checked)} required={action==='receive'}/>Pagamento integral recebido</label>{received&&<><label className="grid gap-1 text-sm">Valor total efetivamente recebido (R$)<input className={fieldClass} type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} required/></label><label className="grid gap-1 text-sm">Data do recebimento<input className={fieldClass} type="date" max={localDay(new Date())} value={date} onChange={e=>setDate(e.target.value)} required/></label><p className="text-sm text-muted-foreground">Informe o total recebido, incluindo o sinal, sem lançá-lo separadamente. Não será feita nenhuma cobrança. Correções manuais no Financeiro não serão sobrescritas.</p>{booking.revenue_deleted&&<p className="text-sm text-destructive">A receita foi excluída. Esta confirmação não a recriará; recupere o lançamento em Financeiro.</p>}</>}</>:<p className="text-sm text-muted-foreground">{action==='delete'?'O atendimento sairá das listas e dos indicadores de atendimentos, mas continuará recuperável na Agenda, em Excluídos.':action==='cancel'?'O horário será liberado e o atendimento sairá da contagem de concluídos.':'O horário precisa estar livre. A decisão manual será mantida: a automação não concluirá novamente este atendimento.'} Os pagamentos, recebimentos, lançamentos financeiros e históricos serão preservados. Nenhum estorno será solicitado.</p>}
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmo {action?titles[action].toLocaleLowerCase('pt-BR'):''}</label>
 <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={mutation.isPending} onClick={()=>setAction(null)}>Voltar</Button><Button type="submit" disabled={!ready||!confirmed||mutation.isPending}>Confirmar</Button></div></form>
 </DialogContent></Dialog>
 <Dialog open={editing} onOpenChange={setEditing}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Editar / reagendar</DialogTitle><DialogDescription>Corrija os dados da cliente e o horário, preservando o valor e os pagamentos originais.</DialogDescription></DialogHeader>{editing&&booking.starts_at&&booking.duration_min!==undefined&&<BookingEditor booking={{id:booking.id,customer_name:booking.customer_name,customer_phone:booking.customer_phone??'',customer_email:booking.customer_email??'',starts_at:booking.starts_at,service_id:booking.service_id??null,client_id:booking.client_id??null,service_name:booking.service_name,duration_min:booking.duration_min,total_cents:booking.total_cents}} onClose={()=>setEditing(false)}/>}</DialogContent></Dialog>
 </>;
}
