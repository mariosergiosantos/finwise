"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyJWT = verifyJWT;
const supabase_1 = require("../lib/supabase");
async function verifyJWT(request, reply) {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return reply.status(401).send({ message: 'Unauthorized. Missing token.' });
    }
    const token = authHeader.split(' ')[1];
    try {
        const { data: { user }, error } = await supabase_1.supabase.auth.getUser(token);
        if (error || !user) {
            console.log(error);
            return reply.status(401).send({ message: 'Unauthorized. Invalid session.' });
        }
        // Define o usuário no request para uso posterior nos controllers
        request.user = {
            sub: user.id,
            token: token
        };
    }
    catch (err) {
        return reply.status(401).send({ message: 'Unauthorized. Request error.' });
    }
}
