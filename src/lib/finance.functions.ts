import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@/integrations/supabase/types';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { FINANCE_SCHEMA_READY, type FinanceData } from './finance';

type FinanceDatabase = Omit<Database,'public'> & { public: Omit<Database['public'],'Functions'|'Tables'> & {
 Tables: Database['public']['Tables'] & { finance_entries: {
 Row: import('./finance').FinancialEntry;
 Insert: Omit<import('./finance').FinancialEntry,'id'|'created_at'|'updated_at'|'deleted_at'> & { id?: string; deleted_at?: string | null };
 Update: Partial<import('./finance').FinancialEntry>; Relationships: [];
 } };
 Functions: Database['public']['Functions'] & {
 finance_page: { Args: {_offset: number}; Returns: Json };
 admin_attendance_action: {Args: {_id:string;_action:string;_received:boolean;_amount_cents:number|null;_received_on:string|null};Returns:undefined};
 };
} };
const entrySchema=z.object({
 id:z.string().uuid().optional(),kind:z.enum(['revenue','expense','refund']),description:z.string().trim().min(1).max(500),
 customer_name:z.string().trim().max(100),service_name:z.string().trim().max(200),
 amount_cents:z.number().int().positive().max(2147483647),occurred_on:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
 category:z.string().trim().min(1).max(100),note:z.string().trim().max(2000),booking_id:z.string().uuid().nullable(),
});
export const getFinancePage=createServerFn({method:'GET'}).middleware([requireSupabaseAuth])
 .inputValidator((v)=>z.object({offset:z.number().int().min(0)}).parse(v))
 .handler(async({data,context}):Promise<FinanceData & {ready:boolean}>=>{
 const {checkFinanceAdmin}=await import('./finance-access.server');
 await checkFinanceAdmin(context.supabase,context.userId);
 if(!FINANCE_SCHEMA_READY) return {ready:false,entries:[],bookings:[]};
 const client=context.supabase as SupabaseClient<FinanceDatabase>;
 const {data:page,error}=await client.rpc('finance_page',{_offset:data.offset});
 if(error) throw new Error('Não foi possível carregar os registros.');
 return {...page as unknown as FinanceData,ready:true};
 });
export const saveFinancialEntry=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((v)=>entrySchema.parse(v)).handler(async({data,context})=>{
 const {checkFinanceAdmin}=await import('./finance-access.server');
 await checkFinanceAdmin(context.supabase,context.userId);
 if(!FINANCE_SCHEMA_READY) throw new Error('As alterações nos dados aguardam aprovação.');
 const client=context.supabase as SupabaseClient<FinanceDatabase>;
 const {id,...fields}=data;
 const result=id?await client.from('finance_entries').update(fields).eq('id',id):await client.from('finance_entries').insert({...fields,origin:'manual'});
 if(result.error) throw new Error('Não foi possível salvar. Verifique o valor, a data e o atendimento selecionado.');
 return {ok:true};
 });
export const changeFinancialEntry=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((v)=>z.object({id:z.string().uuid(),restore:z.boolean()}).parse(v)).handler(async({data,context})=>{
 const {checkFinanceAdmin}=await import('./finance-access.server');
 await checkFinanceAdmin(context.supabase,context.userId);
 if(!FINANCE_SCHEMA_READY) throw new Error('As alterações nos dados aguardam aprovação.');
 const client=context.supabase as SupabaseClient<FinanceDatabase>;
 const {error}=await client.from('finance_entries').update({deleted_at:data.restore?null:new Date().toISOString()}).eq('id',data.id);
 if(error) throw new Error('Não foi possível atualizar o lançamento.');
 return {ok:true};
 });
export const attendanceAction=createServerFn({method:'POST'}).middleware([requireSupabaseAuth])
 .inputValidator((v)=>z.object({id:z.string().uuid(),action:z.enum(['complete','receive','reopen']),received:z.boolean(),amountCents:z.number().int().positive().max(2147483647).nullable(),receivedOn:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()}).parse(v))
 .handler(async({data,context})=>{
 const {checkFinanceAdmin}=await import('./finance-access.server');
 await checkFinanceAdmin(context.supabase,context.userId);
 if(!FINANCE_SCHEMA_READY) throw new Error('As alterações nos dados aguardam aprovação.');
 const client=context.supabase as SupabaseClient<FinanceDatabase>;
 const {error}=await client.rpc('admin_attendance_action',{_id:data.id,_action:data.action,_received:data.received,_amount_cents:data.amountCents,_received_on:data.receivedOn});
 if(error) {
  if(error.code==='23P01') throw new Error('Não é possível reabrir: existe outro atendimento neste horário.');
  if(error.message.includes('future_attendance')) throw new Error('Não é possível concluir um atendimento futuro.');
  throw new Error('Não foi possível atualizar. Confira o status, o valor e a data do recebimento.');
 }
 return {ok:true};
 });
