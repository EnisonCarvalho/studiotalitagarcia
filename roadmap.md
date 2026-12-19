- [x] Agendamento online com reserva temporária e sem conflitos
- [x] Melhorar login e recuperação: mostrar senha, link dedicado, validação do link, confirmação de sucesso; nove testes passaram sem trocar a senha real
- [x] Solicitar publicação do fluxo seguro de senha e /admin; confirmação de e-mail obrigatória verificada, link de recuperação enviado
- [x] Convidar talitasw277@gmail.com e preparar transferência administrativa por identificação autorizada; acesso efetivo antigo bloqueado, usuário e dados preservados
- [x] Confirmação registrada no e-mail correto; função administrativa ativada e função antiga removida sem excluir usuários
- [x] Verificar acesso e agenda real como talitasw277@gmail.com; serviços e horários disponíveis, sem modificar agendamentos ou pagamentos
- [x] Completar painel existente: cadastro manual, reagendamento que preserva pagamentos, status real armazenado e auditoria
- [x] Painel existente de agenda, serviços, adicionais, horários, bloqueios e ajustes; acesso não confirmado corretamente bloqueado
- [x] E-mail opcional; animação de aproximação nas fotos dos serviços
- [x] Checkout transparente: Pix (QR na página) e cartão (Payment Brick), sem redirecionar nem exigir conta no Mercado Pago
- [x] Webhook com assinatura e confirmação só após aprovação
- [x] Atualizar Access Token e Public Key com formulário seguro; consulta somente leitura à conta retorna HTTP 200
- [x] Revisar pagamentos de produção: API oficial sem sandbox, webhook canônico no Pix/cartão, identificação tokenizada, validação do valor e repetição segura do mesmo cartão; 13 testes passam
- [x] Webhook publicado responde HTTP 401 a assinatura inválida; assinatura existente preservada
- [ ] Verificar conclusão da publicação solicitada; confirmação das credenciais e cadastro/assinatura no Mercado Pago dependem da proprietária
- [ ] Pagamento real de baixo valor com Pix e cartão — depende de autorização e ação da proprietária; não cobrar automaticamente
- [x] Automatizar status “Concluído” ao fim dos atendimentos confirmados, preservando os demais status
- [x] Adicionar notificações em tempo real de novos agendamentos no painel, com não lidas e acesso direto
- [x] Avisos no celular (Web Push/PWA) para novos agendamentos, com permissão, abertura do agendamento e sem duplicidade; envio real depende da publicação
- [x] Agendamento manual com opção de sinal pago, desconto do restante ou valor integral sem sinal, sem cobrança automática

- [x] Corrigir expiração sem afetar pagamentos aprovados ou manuais; verificar e restaurar registros com confirmação real, incluindo 22 e 23 de dezembro

- [x] Priorizar os quatro agendamentos pagos pelo site e cancelar somente os manuais conflitantes, conforme autorização
- [x] Adicionar e verificar camada decorativa independente na página inicial, com movimento reduzido e cliques preservados.

- [x] Financeiro e Atendimentos: preparar cálculos, filtros, formulários, histórico e exportações; 31 testes direcionados passaram, interfaces verificadas em desktop/celular com acesso simulado, PDF/Excel gerados com dados fictícios isolados.
- [x] Aplicar estrutura aditiva aprovada e ativar os módulos; 81 agendamentos preservados integralmente, confirmado por comparação antes/depois. Backup recente não confirmado.
- [x] Conferir ativação, cálculos e bloqueio de acesso público dos módulos: 32 testes passaram; tabelas e ações rejeitam visitantes; painel protegido e seleção pública verificados no computador/celular; build OK.
- [x] Validar conclusão/recebimento e reabertura no painel com conta e atendimento temporários; atualização por eventos entre abas passou. Deduplicação, recuperação e conflitos passaram em testes transacionais revertidos; nenhum agendamento real usado como teste.
- [x] Completar operações administrativas e prioridade manual com exclusão recuperável: edição de concluídos e dados das clientes na estrutura atual; cancelamento, conclusão, reabertura, exclusão e recuperação auditados. Migração aditiva e testes transacionais isolados passaram, sem mudar os 81 agendamentos existentes.
- [x] Atualizar indicadores, relatórios, catálogo, disponibilidade e auditorias após operações administrativas; proteger correções manuais no financeiro. 39 testes passaram e telas verificadas no computador/celular com dados simulados e gravações bloqueadas.
- [x] Clientes: consulta protegida, histórico consolidado por contato, pesquisa, ordenação, páginas e serviços realizados; pagamentos comprovados sem duplicar receitas/sinais; testes de cálculos e atualização, telas desktop/celular com dados simulados. Consulta real somente leitura: 34 clientes e 81 agendamentos preservados. Sessão administrativa real indisponível.
- [x] Corrigir identificação por contatos compartilhados, mostrar registros individuais e somente clientes com concluídos.
- [x] Recuperar Amanda 17/12 com confirmação real e conferir todos os status e pagamentos históricos.
- [x] Atualizar módulos por eventos e validar regressões sem cobranças, com dados temporários revertidos.
- [x] Identificar clientes por UUID permanente, com seleção/criação/correção no formulário manual e testes direcionados; 87 agendamentos preservados e vinculados.
- [x] Temas Festivos em Ajustes: Original/Natalino persistidos, decoração reutilizada; quatro testes novos e alternância real por eventos aprovados no computador/celular, incluindo movimento reduzido. Original restaurado e 87 agendamentos com fingerprint intacto; acesso temporário removido.

- [x] Aprimorar a estilização do Natalino conforme referência; Original restaurado em testes, fotos/textos/posições preservados, computador/celular e quatro testes do controle aprovados; sem alterações em dados.
