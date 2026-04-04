"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRoutes = authRoutes;
const auth_controller_1 = require("./auth.controller");
async function authRoutes(app) {
    app.post('/register', auth_controller_1.AuthController.register);
    app.post('/login', auth_controller_1.AuthController.login);
}
