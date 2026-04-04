"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InvoiceController = void 0;
const invoice_parser_service_1 = require("./invoice.parser.service");
const transactions_ai_service_1 = require("../transactions/transactions.ai.service");
const categories_1 = require("../transactions/categories");
const parserService = new invoice_parser_service_1.InvoiceParserService();
const aiService = new transactions_ai_service_1.TransactionAIService();
class InvoiceController {
    /**
     * POST /invoices/parse
     *
     * Recebe um arquivo PDF ou CSV de fatura de cartão de crédito,
     * extrai as transações usando regex/pdf-parse, categoriza via Ollama,
     * e retorna o JSON das transações para revisão no frontend.
     *
     * Não salva nada no banco — o frontend salva no Supabase após revisão.
     */
    static async parse(request, reply) {
        let data;
        try {
            data = await request.file();
        }
        catch {
            return reply.status(400).send({ message: 'Nenhum arquivo enviado.' });
        }
        if (!data) {
            return reply.status(400).send({ message: 'Nenhum arquivo encontrado no campo "file".' });
        }
        const allowedMimetypes = [
            'application/pdf',
            'text/csv',
            'application/csv',
            'text/plain',
            'application/vnd.ms-excel',
            'application/octet-stream',
        ];
        const fileBuffer = await data.toBuffer();
        if (fileBuffer.length === 0) {
            return reply.status(400).send({ message: 'Arquivo vazio.' });
        }
        let extractedTransactions;
        try {
            extractedTransactions = await parserService.parse(fileBuffer, data.mimetype, data.filename);
        }
        catch (err) {
            request.log.error({ err }, 'Erro ao parsear arquivo');
            return reply.status(422).send({
                message: 'Não foi possível extrair transações do arquivo. Verifique o formato.',
                detail: err?.message
            });
        }
        if (extractedTransactions.length === 0) {
            return reply.status(422).send({
                message: 'Nenhuma transação encontrada no arquivo. Verifique se o formato é suportado.'
            });
        }
        // Categoriza cada transação via Ollama (em paralelo, com limite de concorrência pra não explodir a API)
        const CONCURRENCY = 3;
        const results = [];
        for (let i = 0; i < extractedTransactions.length; i += CONCURRENCY) {
            const batch = extractedTransactions.slice(i, i + CONCURRENCY);
            const batchResults = await Promise.all(batch.map(async (tx) => {
                const categorization = await aiService.categorizeTransaction(tx.rawDescription, tx.rawAmount, categories_1.DEFAULT_CATEGORIES);
                return {
                    description: tx.rawDescription,
                    amount: tx.rawAmount / 100, // converte centavos para reais
                    date: tx.date,
                    type: tx.type,
                    category: categorization.categoryName,
                    subCategory: categorization.subCategoryName,
                    confidence: categorization.confidence,
                    status: 'review',
                    account: 'Importado',
                };
            }));
            results.push(...batchResults);
        }
        return reply.status(200).send({
            fileName: data.filename,
            totalFound: results.length,
            transactions: results,
        });
    }
}
exports.InvoiceController = InvoiceController;
