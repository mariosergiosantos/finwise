"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FileParser = void 0;
const pdf = require('pdf-parse');
class FileParser {
    static async extractTextFromBuffer(buffer, originalName) {
        const extension = originalName.split('.').pop()?.toLowerCase();
        if (extension === 'pdf') {
            const data = await pdf(buffer);
            return data.text;
        }
        if (extension === 'csv') {
            return buffer.toString('utf-8');
        }
        // Default to plain text
        return buffer.toString('utf-8');
    }
}
exports.FileParser = FileParser;
