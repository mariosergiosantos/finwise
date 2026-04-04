import { useState, useCallback } from 'react';

export interface ParsedTransaction {
  description: string;
  amount: number;
  date: string;
  type: 'income' | 'expense';
  category: string;
  subCategory?: string;
  confidence: number;
  status: 'review';
  account: string;
}

interface UploadResult {
  fileName: string;
  totalFound: number;
  transactions: ParsedTransaction[];
}

interface UseInvoiceUploadReturn {
  upload: (file: File) => Promise<void>;
  isUploading: boolean;
  parsedTransactions: ParsedTransaction[];
  fileName: string | null;
  error: string | null;
  reset: () => void;
}

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:3333';

export function useInvoiceUpload(): UseInvoiceUploadReturn {
  const [isUploading, setIsUploading] = useState(false);
  const [parsedTransactions, setParsedTransactions] = useState<ParsedTransaction[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(async (file: File) => {
    setIsUploading(true);
    setError(null);
    setParsedTransactions([]);
    setFileName(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`${BACKEND_URL}/invoices/parse`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { message?: string };
        throw new Error(body?.message ?? `Erro ${response.status} ao processar o arquivo.`);
      }

      const result = await response.json() as UploadResult;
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
