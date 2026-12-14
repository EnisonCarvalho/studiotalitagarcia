import { describe, expect, it } from 'vitest';
import { clientOptions } from '@/lib/clients';

describe('paginação e ordenação de clientes', () => {
  it('consulta todo o histórico em páginas de 50 sem saltar clientes', () => {
    expect(clientOptions('count', 1)).toEqual({ sort: 'count', offset: 0 });
    expect(clientOptions('paid', 2)).toEqual({ sort: 'paid', offset: 50 });
  });
  it('mantém uma ordenação válida e uma página positiva para URLs inválidas', () => {
    expect(clientOptions('invalid', -2)).toEqual({ sort: 'last', offset: 0 });
    expect(clientOptions('last', NaN)).toEqual({ sort: 'last', offset: 0 });
  });
});