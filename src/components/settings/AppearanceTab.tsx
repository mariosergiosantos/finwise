import { useTheme } from "next-themes";
import { Sun, Moon, Monitor } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";

type ThemeOption = {
  value: string;
  label: string;
  icon: LucideIcon;
  description?: string;
};

const themes: ThemeOption[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  {
    value: "system",
    label: "Sistema",
    icon: Monitor,
    description: "Segue as configurações do seu dispositivo",
  },
];

export function AppearanceTab() {
  const { theme, setTheme } = useTheme();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Aparência</CardTitle>
        <CardDescription>Escolha como o FinWise Hub deve aparecer.</CardDescription>
      </CardHeader>
      <CardContent>
        <RadioGroup value={theme ?? "system"} onValueChange={setTheme} className="gap-3">
          {themes.map(({ value, label, icon: Icon, description }) => (
            <label
              key={value}
              htmlFor={`theme-${value}`}
              className="flex cursor-pointer items-center gap-4 rounded-lg border border-border p-4 hover:bg-muted/50 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
            >
              <RadioGroupItem value={value} id={`theme-${value}`} />
              <Icon className="h-5 w-5 text-muted-foreground" />
              <div>
                <Label htmlFor={`theme-${value}`} className="cursor-pointer font-medium">
                  {label}
                </Label>
                {description && (
                  <p className="text-xs text-muted-foreground">{description}</p>
                )}
              </div>
            </label>
          ))}
        </RadioGroup>
      </CardContent>
    </Card>
  );
}
