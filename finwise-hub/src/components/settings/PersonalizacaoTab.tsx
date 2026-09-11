import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryPanel } from "./CategoryPanel";
import { InstitutionPanel } from "./InstitutionPanel";

export function PersonalizacaoTab() {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Categorias</CardTitle>
          <CardDescription>
            Crie categorias próprias com hierarquia e oculte as do sistema que não usa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CategoryPanel />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Instituições</CardTitle>
          <CardDescription>
            Gerencie as instituições financeiras usadas em investimentos e financiamentos.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <InstitutionPanel />
        </CardContent>
      </Card>
    </div>
  );
}
