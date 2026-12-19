import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { getClients } from '@/lib/clients.functions';
import { clientOptions } from '@/lib/clients';
import { brl, fmtDateTime } from '@/lib/booking-rules';
import { Table, fieldClass, useManagementSearch } from './management-shared';

export function ClientsTab() {
  const { search, update } = useManagementSearch();
  const options = clientOptions(search.clientSort, Number(search.clientPage ?? 1));
  const query = (search.clientQuery ?? '').slice(0, 100);
  const fetch = useServerFn(getClients);
  const q = useQuery({ queryKey: ['management-data', 'clients', query, options.sort, options.offset], queryFn: () => fetch({ data: { query, ...options } }), staleTime: 0 });
  const selected = q.data?.rows.find(c => c.id === search.clientId);
  const page = options.offset / 50 + 1;
  return <section className="space-y-5">
    <div><h1 className="font-serif text-3xl">Clientes</h1><p className="mt-1 text-sm text-muted-foreground">Todo o histórico · atendimentos concluídos e pagamentos comprovados.</p></div>
    <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Pesquisar por nome<input className={fieldClass} maxLength={100} value={query} onChange={e => update({ clientQuery: e.target.value, clientPage: '1', clientId: '' })}/></label>
      <label className="grid gap-1 text-sm">Ordenar clientes<select className={fieldClass} value={options.sort} onChange={e => update({ clientSort: e.target.value, clientPage: '1', clientId: '' })}><option value="last">Último atendimento (mais recente)</option><option value="count">Quantidade de atendimentos (maior primeiro)</option><option value="paid">Valor pago (maior primeiro)</option></select></label>
    </div>
    <p className="text-xs text-muted-foreground">Somente clientes com atendimentos concluídos e não excluídos. Cada histórico usa um identificador permanente da cliente; nomes iguais, telefones ou e-mails compartilhados não unem cadastros. Vínculos ambíguos permanecem separados e podem ser corrigidos no agendamento. Valores consideram receitas ativas ou sinais comprovadamente pagos, nunca ambos, menos devoluções registradas. Receitas excluídas não são substituídas pelo sinal. Lançamentos sem atendimento vinculado só são atribuídos quando o nome identifica uma única cliente.</p>
    {q.isPending && <p role="status">Carregando clientes…</p>}
    {q.isError && <p role="alert" className="text-destructive">Não foi possível consultar os clientes. <Button variant="ghost" size="sm" onClick={() => q.refetch()}>Tentar novamente</Button></p>}
    {q.data && <><Table headers={['Nome do cliente', 'Atendimentos realizados', 'Valor total efetivamente pago', 'Último atendimento']}>
      {q.data.rows.map(c => <tr key={c.id}><td><Button variant="link" className="h-auto whitespace-normal p-0 text-left" onClick={() => update({ clientId: c.id })}>{c.name}</Button></td><td>{c.attendance_count}</td><td className="whitespace-nowrap">{brl(c.paid_cents)}</td><td className="whitespace-nowrap">{c.last_attendance ? fmtDateTime(c.last_attendance) : 'Nenhum atendimento realizado'}</td></tr>)}
    </Table>{!q.data.rows.length && <p className="text-sm text-muted-foreground">Nenhum cliente encontrado.</p>}
    <div className="flex flex-wrap items-center gap-3"><p className="text-sm text-muted-foreground">{q.data.total} clientes · Página {page}</p><Button size="sm" variant="outline" disabled={page === 1} onClick={() => update({ clientPage: String(page - 1), clientId: '' })}>Anterior</Button><Button size="sm" variant="outline" disabled={options.offset + q.data.rows.length >= q.data.total} onClick={() => update({ clientPage: String(page + 1), clientId: '' })}>Próxima</Button></div></>}
    <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open) update({ clientId: '' }); }}><DialogContent><DialogHeader><DialogTitle>{selected?.name}</DialogTitle><DialogDescription>Quantidade de atendimentos concluídos por serviço, em todo o histórico.</DialogDescription></DialogHeader>
      <Table headers={['Serviço', 'Atendimentos realizados']}>{selected?.services.map(s => <tr key={s.name}><td>{s.name}</td><td>{s.quantity}</td></tr>)}</Table>
      {selected?.services.length === 0 && <p className="text-sm text-muted-foreground">Nenhum atendimento concluído.</p>}
      <h3 className="font-medium">Registros que compõem a contagem</h3>
      <div className="max-h-72 overflow-y-auto"><Table headers={['Data', 'Serviço', 'Registro']}>
        {selected?.bookings?.map(b => <tr key={b.id}><td className="whitespace-nowrap">{fmtDateTime(b.starts_at)}</td><td>{b.service_name}</td><td><Button variant="link" className="h-auto p-0" onClick={() => update({ booking: b.id, clientId: '' })}>Abrir agendamento</Button><p className="text-xs text-muted-foreground break-all">{b.id}</p></td></tr>)}
      </Table></div>
    </DialogContent></Dialog>
  </section>;
}