"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.investmentRoutes = investmentRoutes;
const investment_controller_1 = require("./investment.controller");
const verify_jwt_1 = require("../../middlewares/verify-jwt");
async function investmentRoutes(app) {
    app.addHook('onRequest', verify_jwt_1.verifyJWT);
    app.get('/', investment_controller_1.InvestmentController.list);
    app.get('/summary', investment_controller_1.InvestmentController.summary);
    app.get('/:id', investment_controller_1.InvestmentController.getById);
    app.post('/', investment_controller_1.InvestmentController.create);
    app.put('/:id', investment_controller_1.InvestmentController.update);
    app.delete('/:id', investment_controller_1.InvestmentController.delete);
}
