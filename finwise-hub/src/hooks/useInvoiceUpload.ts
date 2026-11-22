import { useState, useCallback } from 'react';
import { useAuth } from './useAuth';
import { api } from '@/lib/api';

export interface ParsedTransaction {
  description: string;
  amount: number;
  date: string;
  type: 'income' | 'expense';
  categoryId: string;
  subCategoryId: string;
  category: string;
  subCategory?: string;
  confidence: number;
  /** `rule`: regra que você ensinou; `ai`: sugestão da IA; `null`: nada categorizou. */
  categorySource?: 'ai' | 'rule' | null;
  status: 'review';
}

interface UploadResult {
  fileName: string;
  totalFound: number;
  transactions: ParsedTransaction[];
}

/** O que acompanha o arquivo: o tipo da conta decide o sinal do extrato no servidor. */
export interface InvoiceUploadOptions {
  accountId?: string;
  /** Mês (1-12) e ano da fatura: o servidor usa para o ano das datas sem ano (dd/mm). */
  referenceMonth?: number;
  referenceYear?: number;
}

interface UseInvoiceUploadReturn {
  upload: (file: File, options?: InvoiceUploadOptions) => Promise<void>;
  isUploading: boolean;
  parsedTransactions: ParsedTransaction[];
  fileName: string | null;
  error: string | null;
  reset: () => void;
}

export function useInvoiceUpload(): UseInvoiceUploadReturn {
  const { user } = useAuth();
  const [isUploading, setIsUploading] = useState(false);
  const [parsedTransactions, setParsedTransactions] = useState<ParsedTransaction[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(async (file: File, options: InvoiceUploadOptions = {}) => {
    if (!user) {
      setError('Você precisa estar autenticado para fazer upload de faturas.');
      return;
    }

    setIsUploading(true);
    setError(null);
    setParsedTransactions([]);
    setFileName(null);

    try {
      const fields: Record<string, string> = {};
      if (options.accountId) fields.accountId = options.accountId;
      if (options.referenceMonth && options.referenceYear) {
        fields.referenceMonth = String(options.referenceMonth);
        fields.referenceYear = String(options.referenceYear);
      }
      const result = await api.upload<UploadResult>('/invoices/parse', file, fields);
      setParsedTransactions(result.transactions);
      setFileName(result.fileName);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido ao processar o arquivo.';
      setError(message);
    } finally {
      setIsUploading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setParsedTransactions([]);
    setFileName(null);
    setError(null);
    setIsUploading(false);
  }, []);

  return { upload, isUploading, parsedTransactions, fileName, error, reset };
}
