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
- [ ] Validar gravações de conclusão/recebimento, deduplicação concorrente e recuperação com sessão administrativa real — sessão indisponível; não criar contas nem alterar agendamentos reais para testes.
