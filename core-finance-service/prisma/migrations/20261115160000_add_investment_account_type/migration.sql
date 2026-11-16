-- Tipo de conta "investimento" (caixa de uma conta de investimentos; as posicoes ficam no wealth-service).
-- Aditiva. Atencao ao rollback: uma imagem antiga do servico nao le contas com este valor.
ALTER TYPE "account_type" ADD VALUE 'investment';
