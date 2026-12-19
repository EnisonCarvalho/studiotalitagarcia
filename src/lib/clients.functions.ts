import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { ClientOptionsPage, ClientsPage } from './clients';

export const getClients = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator(v => z.object({ query: z.string().max(100), sort: z.enum(['count', 'paid', 'last']), offset: z.number().int().min(0) }).parse(v))
  .handler(async ({ data, context }): Promise<ClientsPage> => {
    const { checkFinanceAdmin } = await import('./finance-access.server');
    await checkFinanceAdmin(context.supabase, context.userId);
    const { data: result, error } = await context.supabase.rpc('admin_clients', { _query: data.query, _sort: data.sort, _offset: data.offset });
    if (error) throw new Error('Não foi possível consultar os clientes.');
    return result as unknown as ClientsPage;
  });

export const getAdminClientOptions = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth])
  .inputValidator(v => z.object({ query: z.string().max(100), includeId: z.string().uuid().nullable() }).parse(v))
  .handler(async ({ data, context }): Promise<ClientOptionsPage> => {
    const { checkFinanceAdmin } = await import('./finance-access.server');
    await checkFinanceAdmin(context.supabase, context.userId);
    const { data: result, error } = await context.supabase.rpc('admin_client_options', { _query: data.query, _include_id: data.includeId as string });
    if (error) throw new Error('Não foi possível consultar os clientes cadastrados.');
    return result as unknown as ClientOptionsPage;
  });