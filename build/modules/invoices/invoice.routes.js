"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.invoiceRoutes = invoiceRoutes;
const invoice_controller_1 = require("./invoice.controller");
/**
 * Rotas de importação de faturas.
 *
 * Endpoint PÚBLICO (sem JWT) — apenas parse + IA, sem persistência no BD do backend.
 * O frontend salva as transações no Supabase após revisão do usuário.
 */
async function invoiceRoutes(app) {
    app.post('/parse', invoice_controller_1.InvoiceController.parse);
}
