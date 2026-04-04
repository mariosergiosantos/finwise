"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const app_1 = require("./app");
const env_1 = require("./config/env");
async function bootstrap() {
    try {
        await app_1.app.listen({ port: env_1.env.PORT, host: '0.0.0.0' });
        console.log(`🚀 HTTP Server running on http://localhost:${env_1.env.PORT}`);
    }
    catch (err) {
        app_1.app.log.error(err);
        process.exit(1);
    }
}
bootstrap();
