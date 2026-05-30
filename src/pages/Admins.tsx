import { useState } from "react";
import { toast } from "sonner";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAdmins, useCreateAdmin, useUpdateAdmin, useResetAdminPassword, type AdminRecord } from "@/hooks/useAdmins";
import { useAdminAuth } from "@/hooks/useAdminAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, KeyRound } from "lucide-react";

const createSchema = z.object({
  email: z.string().email("E-mail inválido"),
  password: z.string().min(8, "Mínimo 8 caracteres"),
  role: z.enum(["SUPERADMIN", "SUPPORT"]),
});

const resetSchema = z.object({
  newPassword: z.string().min(8, "Mínimo 8 caracteres"),
});

function CreateAdminDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const createMutation = useCreateAdmin();
  const { register, handleSubmit, formState: { errors }, setValue, reset } = useForm<z.infer<typeof createSchema>>({
    resolver: zodResolver(createSchema),
    defaultValues: { role: "SUPPORT" },
  });

  const onSubmit = async (data: z.infer<typeof createSchema>) => {
    try {
      await createMutation.mutateAsync(data);
      toast.success("Administrador criado");
      reset();
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar administrador");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Novo Administrador</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1">
            <Label>E-mail</Label>
            <Input type="email" {...register("email")} />
            {errors.email && <p className="text-xs text-negative">{errors.email.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Senha inicial</Label>
            <Input type="password" {...register("password")} />
            {errors.password && <p className="text-xs text-negative">{errors.password.message}</p>}
          </div>
          <div className="space-y-1">
            <Label>Role</Label>
            <Select defaultValue="SUPPORT" onValueChange={v => setValue("role", v as "SUPERADMIN" | "SUPPORT")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="SUPPORT">SUPPORT</SelectItem>
                <SelectItem value="SUPERADMIN">SUPERADMIN</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={createMutation.isPending}>Criar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  admin,
  onClose,
}: {
  admin: AdminRecord | undefined;
  onClose: () => void;
}) {
  const resetMutation = useResetAdminPassword(admin?.id ?? "");
  const { register, handleSubmit, formState: { errors }, reset } = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
  });

  const onSubmit = async (data: z.infer<typeof resetSchema>) => {
    try {
      await resetMutation.mutateAsync(data.newPassword);
      toast.success("Senha redefinida");
      reset();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao redefinir senha");
    }
  };

  return (
    <Dialog open={!!admin} onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Redefinir Senha — {admin?.email}</DialogTitle></DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1">
            <Label>Nova Senha</Label>
            <Input type="password" {...register("newPassword")} />
            {errors.newPassword && <p className="text-xs text-negative">{errors.newPassword.message}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={resetMutation.isPending}>Redefinir</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminsPage() {
  const { data: admins, isLoading } = useAdmins();
  const { admin: currentAdmin } = useAdminAuth();
  const [createOpen, setCreateOpen] = useState(false);
  const [resetAdmin, setResetAdmin] = useState<AdminRecord | undefined>();
  const [toggleAdmin, setToggleAdmin] = useState<AdminRecord | undefined>();

  const updateMutation = useUpdateAdmin(toggleAdmin?.id ?? "");

  const handleToggle = async () => {
    if (!toggleAdmin) return;
    try {
      await updateMutation.mutateAsync({ isActive: !toggleAdmin.isActive });
      toast.success(toggleAdmin.isActive ? "Administrador desativado" : "Administrador ativado");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar status");
    }
    setToggleAdmin(undefined);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-heading font-semibold">Administradores</h1>
        <Button onClick={() => setCreateOpen(true)} size="sm" className="gap-2">
          <Plus size={16} /> Novo Admin
        </Button>
      </div>

      {isLoading ? (
        <p className="text-muted-foreground text-sm">Carregando...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>E-mail</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Último Login</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {admins?.map(a => (
              <TableRow key={a.id}>
                <TableCell className="text-sm font-medium">
                  {a.email}
                  {a.id === currentAdmin?.id && (
                    <Badge variant="outline" className="ml-2 text-xs">Você</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={a.role === "SUPERADMIN" ? "default" : "secondary"}>{a.role}</Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={a.isActive ? "default" : "destructive"}>
                    {a.isActive ? "Ativo" : "Inativo"}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString("pt-BR") : "Nunca"}
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setResetAdmin(a)}
                      className="gap-1 text-xs"
                      disabled={a.id === currentAdmin?.id}
                    >
                      <KeyRound size={13} /> Senha
                    </Button>
                    <Switch
                      checked={a.isActive}
                      onCheckedChange={() => setToggleAdmin(a)}
                      disabled={a.id === currentAdmin?.id}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <CreateAdminDialog open={createOpen} onOpenChange={setCreateOpen} />
      <ResetPasswordDialog admin={resetAdmin} onClose={() => setResetAdmin(undefined)} />

      <AlertDialog open={!!toggleAdmin} onOpenChange={open => !open && setToggleAdmin(undefined)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {toggleAdmin?.isActive ? "Desativar administrador?" : "Ativar administrador?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {toggleAdmin?.isActive
                ? `${toggleAdmin?.email} perderá acesso ao painel.`
                : `${toggleAdmin?.email} poderá acessar o painel novamente.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleToggle}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
