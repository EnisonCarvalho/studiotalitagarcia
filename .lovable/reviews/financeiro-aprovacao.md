# Alterações propostas para Financeiro e Atendimentos

As interfaces estão sendo preparadas. Nenhuma alteração no banco de dados foi executada. Não foi possível confirmar a existência de backup recente.

## O que será acrescentado

- **Confirmações de recebimento integral:** um registro por atendimento, com o valor realmente recebido, data do recebimento e identificação da administradora que confirmou. Separado do sinal e dos dados originais do agendamento.
- **Lançamentos financeiros:** receitas, despesas e estornos/devoluções manuais, com data, valor em centavos, descrição, categoria, origem e observação. Exclusão lógica recuperável, sem apagar o atendimento.
- **Proteção de acesso:** somente administradoras autorizadas com e-mail confirmado poderão ler ou alterar os novos dados. Visitantes não terão acesso.
- **Receita única:** impedir duplicidades por atendimento mesmo em operações repetidas ou simultâneas. Uma receita excluída não será recriada automaticamente.
- **Operações administrativas:** concluir atendimento, confirmar ou corrigir recebimento integral e reabrir atendimento com verificação de conflito de horário. As operações serão transacionais e registrarão histórico.
- **Integração por evento:** quando um atendimento for concluído e houver confirmação explícita do recebimento integral, criar sua receita. Conclusão automática sozinha nunca gerará receita. Não haverá nova rotina periódica.
- **Histórico de alterações:** aproveitar a auditoria existente para os novos lançamentos e confirmações.

## O que não será alterado

Nenhuma tabela ou registro existente será apagado, recriado, renomeado ou sobrescrito. Não haverá mudanças em clientes, catálogo, preços, durações, sinal, pagamentos do Mercado Pago, horários, expiração, notificações, automações ou site público. Não serão criadas cobranças.

A alteração acrescenta duas tabelas, suas regras de acesso, índices, funções e gatilhos. Um gatilho adicional observará a conclusão em `bookings`; a rotina de conclusão automática atual permanece intacta. Agendamentos só mudarão de status quando a administradora usar as novas ações.

## Aproveitamento do histórico

Os 81 agendamentos existentes serão consultados sem atualização em massa. Os concluídos aparecerão no histórico, usando os valores originais dos agendamentos e a categoria disponível no catálogo (não há categoria histórica gravada em cada agendamento).

Nos registros consultados, não há comprovação separada do recebimento integral: todos têm saldo registrado maior que zero. Isso não prova ausência de recebimento, mas impede contabilização automática segura. Sinais aprovados não serão tratados como quitação. A administradora poderá confirmar o valor e a data real dos recebimentos históricos.

## Comportamentos importantes

- Corrigir o recebimento integral pode atualizar a receita automática ativa correspondente. Receitas manuais e receitas excluídas serão preservadas; a edição financeira não altera o agendamento.
- Reabrir mantém os recebimentos e lançamentos já registrados, pois dinheiro efetivamente recebido não desaparece. Se necessário, a administradora poderá corrigir ou excluir o lançamento no Financeiro. O atendimento sai da contagem de concluídos enquanto estiver reaberto.
- Se o horário de término de um atendimento reaberto já passou, a rotina atual pode concluí-lo novamente. Nenhuma rotina atual será desativada.
- Estornos/devoluções serão saídas manuais gerenciais, sem solicitar devolução no Mercado Pago.
- O saldo acumulado do fluxo começa em zero no período filtrado, mantendo consistência com receitas menos despesas do mesmo período.

## Verificações após aprovação

Aplicar somente a alteração aditiva e testar permissões, conclusão e recebimento, duplicidade, recuperação de exclusões, relatórios e preservação dos registros. Os testes com gravação nos novos módulos ficam pendentes até a aprovação. Backup recente continua não confirmado.
