import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { checkFinanceAdmin } from '@/lib/finance-access.server';

function client(admin: boolean, confirmed: boolean) {
 return {
  rpc: async () => ({ data: admin, error: null }),
  auth: { getUser: async () => ({ data: { user: { email_confirmed_at: confirmed ? '2026-12-12T00:00:00Z' : null } }, error: null }) },
 } as unknown as SupabaseClient<Database>;
}

describe('Acesso aos módulos gerenciais', () => {
 it('permite a administradora com titularidade confirmada', async () => {
  await expect(checkFinanceAdmin(client(true, true), 'admin')).resolves.toBeUndefined();
 });
 it('bloqueia quem não tem permissão administrativa', async () => {
  await expect(checkFinanceAdmin(client(false, true), 'visitor')).rejects.toThrow('Acesso restrito');
 });
 it('bloqueia administradora sem confirmação de titularidade', async () => {
  await expect(checkFinanceAdmin(client(true, false), 'unverified')).rejects.toThrow('Acesso restrito');
 });
});