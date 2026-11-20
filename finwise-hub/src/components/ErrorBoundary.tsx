import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Quando muda (ex.: o caminho da página), o erro é limpo e a tela tenta renderizar de novo. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Pega o erro de renderização de uma tela e mostra uma saída em vez de deixar o app em branco.
 * Não exibe o texto técnico do erro à pessoa (vai só para o console).
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Erro ao renderizar a tela:", error, info.componentStack);
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.hasError && previous.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div role="alert" className="flex min-h-[50vh] flex-col items-center justify-center px-4 py-10 text-center">
        <AlertTriangle className="h-6 w-6 text-muted-foreground" aria-hidden />
        <h1 className="mt-3 font-heading text-lg font-semibold text-foreground">Algo deu errado</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Não foi possível exibir esta tela. Tente de novo ou volte ao início.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button onClick={() => this.setState({ hasError: false })}>Tentar de novo</Button>
          <Button variant="outline" onClick={() => window.location.reload()}>Recarregar a página</Button>
          <Button asChild variant="ghost">
            <Link to="/dashboard">Voltar ao início</Link>
          </Button>
        </div>
      </div>
    );
  }
}

/** O ErrorBoundary das rotas: trocar de página limpa o erro. Precisa ficar dentro do Router. */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <ErrorBoundary resetKey={pathname}>{children}</ErrorBoundary>;
}
