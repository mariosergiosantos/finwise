# Acompanhamento da auditoria de QA — 2026-11-21

Planilha de registro dos 56 achados de `qa-audit-2026-11-21.md`. A coluna **Status** é a fonte do andamento; atualize-a quando um achado for corrigido (e o PR entrar na main). Leva 1: PRs #131 a #134; leva 2: PRs #136 a #142 (o #142 reúne os ajustes das revisões); testes de integração em paralelo: PR #143; leva 3: PRs #146 a #150 (TX-06, WEA-03, ajustes das revisões, PLAN-06 e PLAN-07, dois achados novos). Também existe em CSV (`qa-audit-2026-11-21-acompanhamento.csv`) para abrir no Excel.

## Resumo por status e severidade

| Status | Crítica | Alta | Média | Baixa | Total |
|---|---|---|---|---|---|
| Corrigido na main (leva 1) | 2 | 4 | 8 | 4 | 18 |
| Corrigido na main (leva 2) | 0 | 4 | 17 | 13 | 34 |
| Corrigido na main (leva 3) | 0 | 0 | 3 | 1 | 4 |
| Pendente | 0 | 0 | 0 | 0 | 0 |
| **Total** | 2 | 8 | 28 | 18 | 56 |

## Por grupo

| Grupo | Corrigidos | Pendentes |
|---|---|---|
| G1 Autenticação | 8 | 0 |
| G2 Billing | 6 | 0 |
| G3 Lançamentos | 9 | 0 |
| G4 Importação | 8 | 0 |
| G5 Planejamento | 7 | 0 |
| G6 Patrimônio | 6 | 0 |
| G7 IA e mensageria | 4 | 0 |
| G8 Administração | 8 | 0 |

## Todos os achados

| ID | Severidade | Grupo | Evidência | Tema | Status | Achado | Observações |
|---|---|---|---|---|---|---|---|
| ADM-01 | Crítica | G8 Administração | ao vivo | Segurança de sessão | Corrigido (PR #131) | O refresh token do admin (30 dias) é aceito como access token e sobrevive ao logout |  |
| BIL-01 | Crítica | G2 Billing | ao vivo | Cotas e limites do plano | Corrigido (PR #133) | Com `PAYMENTS_ENABLED=false`, qualquer usuário vira PRO ou Família de graça |  |
| ADM-02 | Alta | G8 Administração | código | Segurança de sessão | Corrigido (PR #131) | Desativar, rebaixar ou redefinir a senha de um admin não encerra as sessões dele |  |
| ADM-03 | Alta | G8 Administração | ao vivo | Admin e cupons | Corrigido (PR #136) | A tela Usuários do admin-hub quebra ao exibir uma assinatura (contrato divergente) |  |
| ADM-04 | Alta | G8 Administração | código | Admin e cupons | Corrigido (PR #136) | Não há como ativar uma promoção pelo admin-hub, então os cupons nunca funcionam |  |
| BIL-02 | Alta | G2 Billing | código | Pagamentos | Corrigido (PR #137) | Webhook de pagamento que falhou nunca é reprocessado |  |
| BIL-03 | Alta | G2 Billing | código | Pagamentos | Corrigido (PR #137) | Checkout liberado para quem já tem assinatura paga: cobrança dupla | O PlanTab ainda oferece upgrade a quem já paga (recebe 409); falta o fluxo de troca de plano pago |
| IMP-01 | Alta | G4 Importação | código | Importação | Corrigido (PR #134) | CSV com colunas Débito e Crédito separadas: os débitos somem e os créditos viram despesa |  |
| IMP-02 | Alta | G4 Importação | ao vivo | Importação | Corrigido (PR #134) | A importação pelo hub nunca roda a detecção de transferências |  |
| TX-01 | Alta | G3 Lançamentos | ao vivo | PUT parcial e validações | Corrigido (PR #132) | PUT parcial reseta campos com default: cartão vira "other", lançamento pendente vira confirmado, meta "quitar dívida" vira "poupança", financiamento quitado reabre zerado e investimento resgatado volta a ativo |  |
| ADM-05 | Média | G8 Administração | ao vivo | Admin e cupons | Corrigido (PR #136) | O formulário de promoção não segue o contrato do admin-service |  |
| ADM-06 | Média | G8 Administração | código | Admin e cupons | Corrigido (PR #136) | Cupom aplicado pelo admin ignora metade das regras de elegibilidade |  |
| ADM-07 | Média | G8 Administração | código | Admin e cupons | Corrigido (PR #136) | O 401 do login no admin-hub passa pelo fluxo de refresh |  |
| AUTH-01 | Média | G1 Autenticação | código | Segurança de sessão | Corrigido (PR #131) | "Alterar senha" não encerra as outras sessões |  |
| AUTH-02 | Média | G1 Autenticação | código | Conta e LGPD | Corrigido (PR #139) | E-mail sensível a maiúsculas: login falha e permite conta duplicada | O curinga do _ e do % no e-mail foi corrigido no PR #142. A migration não cria o índice se houver e-mail duplicado por caixa; conferir pg_indexes depois do deploy |
| AUTH-03 | Média | G1 Autenticação | código | Conta e LGPD | Corrigido (PR #139) | Falha passageira do billing rebaixa o pagante para FREE por 2 minutos |  |
| AUTH-04 | Média | G1 Autenticação | código | Conta e LGPD | Corrigido (PR #139) | Excluir a conta não tira a pessoa do grupo familiar | Deploy: billing antes do auth (o auth tolera 404 da rota nova) |
| BIL-04 | Média | G2 Billing | ao vivo | Cotas e limites do plano | Corrigido (PR #133) | A cota mensal de lançamentos do FREE é burlada pelo PUT |  |
| BIL-05 | Média | G2 Billing | ao vivo | Cotas e limites do plano | Corrigido (PR #133) | Limites de contas, metas e orçamentos do FREE burlados por desarquivar e por orçamento retroativo |  |
| BIL-06 | Média | G2 Billing | código | Admin e cupons | Corrigido (PR #136) | Cupom: a rota legada consome o cupom sem dar desconto, e o checkout não reconfere `maxUses` | A corrida na reserva do cupom de uso limitado segue como risco conhecido (só vale com pagamentos ligados) |
| IA-01 | Média | G7 IA e mensageria | código | IA e notificações | Corrigido (PR #141) | Chat: pergunta que falha depois de chamar a IA devolve a cota, e um `scope` inválido dá IA sem limite diário | Deploy: core antes do ai-service (o ai tolera 404 da rota nova) |
| IA-02 | Média | G7 IA e mensageria | código | IA e notificações | Corrigido (PR #141) | Retry da entrega de notificação sem atraso: uma queda curta do SMTP perde o e-mail |  |
| IMP-03 | Média | G4 Importação | código | Importação | Corrigido (PR #134) | O sinal do CSV e do PDF segue sempre a convenção de fatura, e o extrato de conta corrente entra invertido |  |
| IMP-04 | Média | G4 Importação | código | Importação | Corrigido (PR #134) | Data `dd/mm` sem ano recebe o ano corrente e pode cair no futuro |  |
| IMP-05 | Média | G4 Importação | código | Importação | Corrigido (PR #134) | "1.500" (milhar sem centavos) vira R$ 1,50 |  |
| IMP-06 | Média | G4 Importação | código | Cotas e limites do plano | Corrigido (PR #133) | Desconectar o banco mantendo os dados joga o histórico na cota do plano |  |
| IMP-07 | Média | G4 Importação | código | IA e notificações | Corrigido (PR #141) | `/invoices/parse` sem rate limit, com categorização por IA de todas as linhas | O limite de 10 arquivos por hora também conta tentativas com erro (decisão de produto) |
| PLAN-01 | Média | G5 Planejamento | ao vivo | Metas, orçamentos e patrimônio | Corrigido (PR #140) | Excluir o aporte não reverte a meta concluída: ela fica "concluída" com 0% | A reabertura da meta não confere o limite goals_active do plano |
| PLAN-02 | Média | G5 Planejamento | código | Metas, orçamentos e patrimônio | Corrigido (PR #140) | O orçamento usa o mês do relógio do servidor (UTC), não o do Brasil |  |
| PLAN-06 | Média | G5 Planejamento | código | Metas, orçamentos e patrimônio | Corrigido (PR #149) | Aporte em meta com origem em conta investment contava o mesmo dinheiro duas vezes no Futuro | Achado novo da revisão do WEA-03: aporte em meta com origem em conta investment contava o dinheiro duas vezes no Futuro; agora 400, e a conta investment segue valendo como destino |
| TX-02 | Média | G3 Lançamentos | ao vivo | PUT parcial e validações | Corrigido (PR #132) | Valor e data do lançamento sem validação: valor negativo inverte os totais, 31/02 vira 03/03, data inválida dá 500 |  |
| TX-03 | Média | G3 Lançamentos | ao vivo | Lançamentos e categorias | Corrigido (PR #138) | Categoria inexistente ou de outro usuário, no lote ou no PUT, apaga a categoria em silêncio |  |
| TX-04 | Média | G3 Lançamentos | ao vivo | Lançamentos e categorias | Corrigido (PR #138) | Excluir uma categoria própria que já teve orçamento dá 500, e a categoria fica impossível de excluir |  |
| TX-05 | Média | G3 Lançamentos | código | Lançamentos e categorias | Corrigido (PR #138) | Editar qualquer campo de um lançamento importado recalcula o `billingDate` e o tira da fatura |  |
| TX-06 | Média | G3 Lançamentos | código | Lançamentos e categorias | Corrigido (PR #146) | Conta conectada aceita lançamento manual, e a sincronização depois duplica | Decisão do usuário: bloquear (409 com code CONNECTED_ACCOUNT_MANUAL_ENTRY). Regras recorrentes que já existiam em conta conectada são pausadas (PR #148); regra parcelada pausada não tem como reativar |
| WEA-01 | Média | G6 Patrimônio | ao vivo | Metas, orçamentos e patrimônio | Corrigido (PR #140) | Movimentos de investimento simultâneos perdem atualização |  |
| WEA-02 | Média | G6 Patrimônio | ao vivo | Metas, orçamentos e patrimônio | Corrigido (PR #140) | Conta `investment` com posições pode trocar de tipo e ser excluída sem o 409 |  |
| WEA-03 | Média | G6 Patrimônio | código | Metas, orçamentos e patrimônio | Corrigido (PR #147) | O fluxo manual com corretora conta o mesmo dinheiro duas vezes no patrimônio | Decisão do usuário: aporte pode sair do caixa da conta investment. O caixa pode ficar negativo (o hub avisa); criar a posição usando o caixa não foi implementado |
| ADM-08 | Baixa | G8 Administração | ao vivo | PUT parcial e validações | Corrigido (PR #132) | Promoção aceita desconto acima de 100% e datas invertidas, e override com `expiresAt` nunca expira |  |
| AUTH-05 | Baixa | G1 Autenticação | código | Segurança de sessão | Corrigido (PR #131) | Rotação do refresh não é atômica e o upload renova o token fora da fila |  |
| AUTH-06 | Baixa | G1 Autenticação | código | Conta e LGPD | Corrigido (PR #139) | A confirmação de e-mail mostra "Código inválido" para qualquer erro |  |
| AUTH-07 | Baixa | G1 Autenticação | código | Conta e LGPD | Corrigido (PR #139) | Exportação LGPD promete um aviso que não existe, e a lista não se atualiza |  |
| AUTH-08 | Baixa | G1 Autenticação | código | Conta e LGPD | Corrigido (PR #139) | Cadastro simultâneo com o mesmo e-mail devolve 500 |  |
| IA-03 | Baixa | G7 IA e mensageria | código | IA e notificações | Corrigido (PR #141) | E-mail duplicado quando o banco falha logo depois de um envio bem-sucedido |  |
| IA-04 | Baixa | G7 IA e mensageria | código | IA e notificações | Corrigido (PR #141) | Em conversa longa, o histórico mostra as 200 mensagens mais antigas e a resposta nova "some" |  |
| IMP-08 | Baixa | G4 Importação | código | Lançamentos e categorias | Corrigido (PR #138) | `/transactions/bulk` aceita `importedFileId` de outro usuário |  |
| PLAN-03 | Baixa | G5 Planejamento | código | Metas, orçamentos e patrimônio | Corrigido (PR #140) | A meta aparece "vencida há 0 dia(s)" no próprio dia do prazo |  |
| PLAN-04 | Baixa | G5 Planejamento | código | Metas, orçamentos e patrimônio | Corrigido (PR #140) | Aportes e orçamentos não invalidam a Análise, e excluir a ponta não invalida as metas |  |
| PLAN-05 | Baixa | G5 Planejamento | ao vivo | PUT parcial e validações | Corrigido (PR #132) | Meta aceita prazo anterior à data de início |  |
| PLAN-07 | Baixa | G5 Planejamento | ao vivo | Metas, orçamentos e patrimônio | Corrigido (PR #150) | Ao editar uma meta, o prazo aparecia como 30T00:00:00.000Z/11/2027 (a API devolve o DateTime completo) | Achado do usuário ao testar o hub: ao editar a meta o prazo aparecia como 30T00:00:00.000Z/11/2027; o DateInput agora aceita o timestamp da API |
| TX-07 | Baixa | G3 Lançamentos | código | Lançamentos e categorias | Corrigido (PR #138) | O saldo das contas não se atualiza depois de criar, editar ou excluir um lançamento |  |
| TX-08 | Baixa | G3 Lançamentos | ao vivo | Lançamentos e categorias | Corrigido (PR #138) | Descrição sem limite de tamanho ou só com espaços, e `%` na busca casa com tudo |  |
| TX-09 | Baixa | G3 Lançamentos | suspeita | Lançamentos e categorias | Corrigido (PR #138) | "Ajustar saldo" sem trava (corrida teórica) |  |
| WEA-04 | Baixa | G6 Patrimônio | código | Metas, orçamentos e patrimônio | Corrigido (PR #140) | O front trata valor atual 0 como "sem valor" e grava rendimento errado |  |
| WEA-05 | Baixa | G6 Patrimônio | código | Metas, orçamentos e patrimônio | Corrigido (PR #140) | Não dá para limpar a data final de investimento ou financiamento |  |
| WEA-06 | Baixa | G6 Patrimônio | ao vivo | PUT parcial e validações | Corrigido (PR #132) | Financiamento aceita parcelas pagas acima do total, e o resumo fica negativo |  |
