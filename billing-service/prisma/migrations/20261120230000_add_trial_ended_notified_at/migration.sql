-- Aviso "seu teste grátis terminou". Coluna nova e anulável: migration aditiva, a versão
-- anterior do serviço continua lendo a tabela sem saber dela.
ALTER TABLE "user_subscriptions" ADD COLUMN "trial_ended_notified_at" TIMESTAMP(3);
