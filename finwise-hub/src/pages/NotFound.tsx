import { useLocation } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="text-center">
        <h1 className="num text-5xl font-semibold tracking-tight">404</h1>
        <p className="mt-3 text-base text-muted-foreground">Oops! Página não encontrada</p>
        <a href="/" className="mt-6 inline-block text-sm text-primary underline underline-offset-4 hover:text-primary/90">
          Voltar para a página inicial
        </a>
      </div>
    </div>
  );
};

export default NotFound;
