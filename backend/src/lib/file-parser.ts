const pdf = require('pdf-parse');
let logger: any = null;

function getLogger() {
  if (!logger) {
    try {
      const { createServiceLogger } = require('./logger-instance');
      logger = createServiceLogger('FileParser');
    } catch {
      return null;
    }
  }
  return logger;
}

export class FileParser {
  static async extractTextFromBuffer(buffer: Buffer, originalName: string): Promise<string> {
    const extension = originalName.split('.').pop()?.toLowerCase();

    getLogger()?.debug({ fileName: originalName, extension, size: buffer.length }, 'Extracting text from file');

    try {
      if (extension === 'pdf') {
        const data = await pdf(buffer);
        getLogger()?.info({ fileName: originalName, pages: data.numpages, textLength: data.text.length }, 'PDF extraction successful');
        return data.text;
      }

      if (extension === 'csv') {
        const text = buffer.toString('utf-8');
        getLogger()?.info({ fileName: originalName, textLength: text.length }, 'CSV extraction successful');
        return text;
      }

      // Default to plain text
      const text = buffer.toString('utf-8');
      getLogger()?.info({ fileName: originalName, extension, textLength: text.length }, 'Text extraction successful (default)');
      return text;
    } catch (error: any) {
      getLogger()?.error({ fileName: originalName, extension, error: error.message }, 'File extraction failed');
      throw error;
    }
  }
}
