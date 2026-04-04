const pdf = require('pdf-parse');

export class FileParser {
  static async extractTextFromBuffer(buffer: Buffer, originalName: string): Promise<string> {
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
