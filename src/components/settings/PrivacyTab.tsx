import { Link } from "react-router-dom";
import { Mail, Shield } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConsentManager } from "./ConsentManager";
import { ExportDataDialog } from "./ExportDataDialog";
import { DeleteAccountDialog } from "./DeleteAccountDialog";

export function PrivacyTab() {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Exportar meus dados</CardTitle>
          <CardDescription>
            Exerça o direito à portabilidade (LGPD, art. 18, V). Geramos um pacote com todos os seus dados
            tratados pela plataforma.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ExportDataDialog />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Gerenciar consentimentos</CardTitle>
          <CardDescription>
            Ative ou desative consentimentos opcionais a qualquer momento. As escolhas se aplicam à sua
            conta.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ConsentManager />
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-destructive">Excluir minha conta</CardTitle>
          <CardDescription>
            Direito à eliminação (LGPD, art. 18, VI). A ação é irreversível, exceto pelos dados que precisamos
            reter por obrigação legal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteAccountDialog />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Encarregado pelo Tratamento de Dados (DPO)
          </CardTitle>
          <CardDescription>
            Para solicitações que não puderem ser resolvidas pelos controles acima, fale com nosso
            Encarregado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="flex items-center gap-2 text-foreground">
            <Mail className="h-4 w-4 text-muted-foreground" />
            <a href="mailto:dpo@finintelligence.com.br" className="text-primary underline">
              dpo@finintelligence.com.br
            </a>
            <span className="text-xs text-muted-foreground">[REVISAR COM JURÍDICO]</span>
          </p>
          <p className="text-xs text-muted-foreground">
            Saiba mais na{" "}
            <Link to="/privacidade" className="text-primary underline">
              Política de Privacidade
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
