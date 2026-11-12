/**
 * Servicos autorizados a pedir notificacoes — vale tanto para o stream de pedidos
 * (`notifications.requests`, caminho principal) quanto para o endpoint HTTP interno.
 * Chamadores reais: core-finance-service, billing-service, auth-service e
 * admin-service (e-mails de recuperacao de senha de admins).
 */
export const NOTIFICATION_SENDERS = ['core-finance-service', 'billing-service', 'auth-service', 'admin-service'];
