"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.financingRoutes = financingRoutes;
const financing_controller_1 = require("./financing.controller");
const verify_jwt_1 = require("../../middlewares/verify-jwt");
async function financingRoutes(app) {
    app.addHook('onRequest', verify_jwt_1.verifyJWT);
    app.get('/', financing_controller_1.FinancingController.list);
    app.get('/summary', financing_controller_1.FinancingController.summary);
    app.get('/:id', financing_controller_1.FinancingController.getById);
    app.post('/', financing_controller_1.FinancingController.create);
    app.put('/:id', financing_controller_1.FinancingController.update);
    app.delete('/:id', financing_controller_1.FinancingController.delete);
    app.post('/:id/pay-installment', financing_controller_1.FinancingController.payInstallment);
}
