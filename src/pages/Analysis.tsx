import { AppLayout } from "@/components/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTransactions } from "@/hooks/useTransactions";
import { formatCurrency, categories as mockCategories } from "@/lib/mock-data";
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  PieChart, Pie, Cell, Legend 
} from "recharts";
import { useState, useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { TrendingDown, PieChart as PieChartIcon, Landmark, Layers } from "lucide-react";

const COLORS = [
  'hsl(217, 71%, 25%)', // Primary/Dark
  'hsl(160, 84%, 39%)', // Positive
  'hsl(215, 25%, 27%)', // Secondary
  'hsl(25, 95%, 53%)',  // Warning/Orange
  'hsl(350, 80%, 60%)', // Negative/Red
  'hsl(280, 65%, 60%)', // Purple
  'hsl(190, 80%, 45%)', // Blue
  'hsl(45, 90%, 50%)',  // Yellow
];

export default function Analysis() {
  const { data: transactions, isLoading } = useTransactions();
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().getMonth().toString());
  const [selectedYear, setSelectedYear] = useState<string>(new Date().getFullYear().toString());

  const filteredTransactions = useMemo(() => {
    if (!transactions) return [];
    return transactions.filter(tx => {
      const date = new Date(tx.transaction_date);
      return date.getMonth().toString() === selectedMonth && 
             date.getFullYear().toString() === selectedYear;
    });
  }, [transactions, selectedMonth, selectedYear]);

  // Data processing for charts
  const categoryData = useMemo(() => {
    const groups: Record<string, number> = {};
    filteredTransactions.forEach(tx => {
      if (tx.type === 'expense') {
        groups[tx.category] = (groups[tx.category] || 0) + Number(tx.amount);
      }
    });
    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions]);

  const subCategoryData = useMemo(() => {
    const groups: Record<string, number> = {};
    filteredTransactions.forEach(tx => {
      if (tx.type === 'expense' && tx.sub_category) {
        groups[tx.sub_category] = (groups[tx.sub_category] || 0) + Number(tx.amount);
      }
    });
    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8); // Top 8 subcategories
  }, [filteredTransactions]);

  const institutionData = useMemo(() => {
    const groups: Record<string, number> = {};
    filteredTransactions.forEach(tx => {
      if (tx.type === 'expense') {
        const bank = tx.account || 'Outros';
        groups[bank] = (groups[bank] || 0) + Number(tx.amount);
      }
    });
    return Object.entries(groups)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [filteredTransactions]);

  const totalExpenses = categoryData.reduce((sum, item) => sum + item.value, 0);

  return (
    <AppLayout title="Análise Financeira" subtitle="Insights detalhados dos seus gastos e instituições">
      <div className="space-y-6">
        
        {/* Filters */}
        <Card className="border-primary/20 bg-primary/3">
          <CardContent className="p-4 flex flex-col sm:flex-row items-end gap-4">
            <div className="space-y-1.5 flex-1 max-w-[200px]">
              <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Mês</Label>
              <Select value={selectedMonth} onValueChange={setSelectedMonth}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'].map((m, i) => (
                    <SelectItem key={i} value={i.toString()}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 flex-1 max-w-[120px]">
              <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Ano</Label>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger className="h-9 bg-background">
                  <SelectValue placeholder="Ano" />
                </SelectTrigger>
                <SelectContent>
                  {[2024, 2025, 2026].map(y => (
                    <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="ml-auto text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-0.5">Total de Gastos no Período</p>
              <p className="text-2xl font-heading font-bold text-negative">{formatCurrency(totalExpenses)}</p>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          
          {/* Categories Chart */}
          <Card className="animate-fade-in shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base font-heading flex items-center gap-2">
                  <PieChartIcon className="h-4 w-4 text-primary" /> Gastos por Categoria
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full">
                {isLoading ? (
                  <div className="h-full w-full bg-secondary/20 animate-pulse rounded-lg" />
                ) : categoryData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categoryData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                      >
                        {categoryData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip 
                        formatter={(value: number) => formatCurrency(value)}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Legend verticalAlign="bottom" height={36}/>
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                    Nenhum gasto encontrado neste período
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Subcategories Chart */}
          <Card className="animate-fade-in shadow-sm transition-all" style={{ animationDelay: '0.1s' }}>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base font-heading flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" /> Top Subcategorias
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full">
                {isLoading ? (
                  <div className="h-full w-full bg-secondary/20 animate-pulse rounded-lg" />
                ) : subCategoryData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={subCategoryData} margin={{ left: 40, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="hsl(var(--muted)/0.3)" />
                      <XAxis type="number" hide />
                      <YAxis 
                        dataKey="name" 
                        type="category" 
                        tick={{ fontSize: 11 }} 
                        width={100}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip 
                        formatter={(value: number) => formatCurrency(value)}
                        cursor={{ fill: 'hsl(var(--primary)/0.05)' }}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Bar dataKey="value" fill="hsl(217, 71%, 25%)" radius={[0, 4, 4, 0]} barSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                    Nenhuma subcategoria identificada
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Institutions Chart */}
          <Card className="animate-fade-in shadow-sm lg:col-span-2" style={{ animationDelay: '0.2s' }}>
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-base font-heading flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-primary" /> Gastos por Instituição
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <div className="h-[250px] w-full">
                {isLoading ? (
                  <div className="h-full w-full bg-secondary/20 animate-pulse rounded-lg" />
                ) : institutionData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={institutionData} margin={{ top: 20, right: 20, bottom: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--muted)/0.3)" />
                      <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12 }} tickFormatter={(v) => `${(v/1000).toFixed(1)}k`} />
                      <Tooltip 
                        formatter={(value: number) => formatCurrency(value)}
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                      />
                      <Bar dataKey="value" fill="hsl(160, 84%, 39%)" radius={[4, 4, 0, 0]} barSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                    Dados de instituição indisponíveis
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

        </div>
      </div>
    </AppLayout>
  );
}
