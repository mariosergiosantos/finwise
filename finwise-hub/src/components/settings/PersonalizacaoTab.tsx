import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CategoryPanel } from "./CategoryPanel";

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
    </div>
  );
}
