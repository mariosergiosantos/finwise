"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.transactionRoutes = transactionRoutes;
const transaction_controller_1 = require("./transaction.controller");
const verify_jwt_1 = require("../../middlewares/verify-jwt");
async function transactionRoutes(app) {
    // Configura interceptação via Owner-Only access
    app.addHook('onRequest', verify_jwt_1.verifyJWT);
    app.get('/', transaction_controller_1.TransactionController.list);
    app.post('/upload', transaction_controller_1.TransactionController.upload);
    app.get('/dashboard/stats', transaction_controller_1.TransactionController.stats);
}
