import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
export async function checkFinanceAdmin(client: SupabaseClient<Database>,userId:string) {
 const {data,error}=await client.rpc('has_role',{_user_id:userId,_role:'admin'});
 const {data:user,error: userError}=await client.auth.getUser();
 if(error||userError||data!==true||!user.user?.email_confirmed_at) throw new Error('Acesso restrito à administradora autorizada.');
}
