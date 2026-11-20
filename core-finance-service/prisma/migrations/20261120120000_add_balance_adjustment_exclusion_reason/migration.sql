-- Motivo de exclusao "ajuste de saldo": a transacao que acerta o saldo de uma conta manual (saldo
-- informado no cadastro ou pelo botao "Ajustar saldo"). Fica fora dos totais e da cota do plano.
-- Aditiva. Atencao ao rollback: uma imagem antiga do servico nao le linhas com este valor.
ALTER TYPE "exclusion_reason" ADD VALUE 'balance_adjustment';
