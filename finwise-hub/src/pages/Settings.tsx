import { useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/AppLayout";
import { useAuth } from "@/hooks/useAuth";
import { useUpdateProfile, useChangePassword, useUploadAvatar } from "@/hooks/useProfile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Camera, User, Lock, Shield, Paintbrush, SlidersHorizontal, CreditCard, Bell, Users } from "lucide-react";
import { PrivacyTab } from "@/components/settings/PrivacyTab";
import { NotificationsTab } from "@/components/settings/NotificationsTab";
import { AppearanceTab } from "@/components/settings/AppearanceTab";
import { PersonalizacaoTab } from "@/components/settings/PersonalizacaoTab";
import { PlanTab } from "@/components/settings/PlanTab";
import { FamilyTab } from "@/components/settings/FamilyTab";

const SETTINGS_TABS = ["profile", "security", "plan", "family", "privacy", "notifications", "appearance", "personalization"];

export default function Settings() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const initialTab = requestedTab && SETTINGS_TABS.includes(requestedTab) ? requestedTab : "profile";

  const initials = user?.email
    ? user.email.split("@")[0].substring(0, 2).toUpperCase()
    : "??";

  // --- Aba Perfil ---
  const [displayName, setDisplayName] = useState(
    user?.profile?.displayName ?? ""
  );
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    user?.profile?.avatarUrl ?? null
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateProfile = useUpdateProfile();
  const uploadAvatar = useUploadAvatar();

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  async function handleSaveProfile() {
    if (avatarFile) {
      await uploadAvatar.mutateAsync(avatarFile);
      setAvatarFile(null);
    }
    await updateProfile.mutateAsync({ displayName: displayName || undefined });
  }

  // --- Aba Segurança ---
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const changePassword = useChangePassword();

  async function handleChangePassword() {
    setPasswordError("");
    // Mesma regra do auth-service: avisar aqui evita que a pessoa só descubra no envio.
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPasswordError("A nova senha deve ter no mínimo 8 caracteres, com letra e número.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("As senhas não coincidem.");
      return;
    }
    await changePassword.mutateAsync({ currentPassword, newPassword });
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  const isSavingProfile = updateProfile.isPending || uploadAvatar.isPending;
  const isSavingPassword = changePassword.isPending;

  return (
    <AppLayout title="Configurações" subtitle="Gerencie seus dados pessoais">
      <div className="max-w-4xl mx-auto">
        <Tabs defaultValue={initialTab}>
          <TabsList className="mb-6 w-full overflow-x-auto">
            <TabsTrigger value="profile" className="flex items-center gap-2">
              <User className="h-4 w-4" />
              Perfil
            </TabsTrigger>
            <TabsTrigger value="security" className="flex items-center gap-2">
              <Lock className="h-4 w-4" />
              Segurança
            </TabsTrigger>
            <TabsTrigger value="plan" className="flex items-center gap-2">
              <CreditCard className="h-4 w-4" />
              Plano
            </TabsTrigger>
            <TabsTrigger value="family" className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              Família
            </TabsTrigger>
            <TabsTrigger value="privacy" className="flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Privacidade e Dados
            </TabsTrigger>
            <TabsTrigger value="notifications" className="flex items-center gap-2">
              <Bell className="h-4 w-4" />
              Notificações
            </TabsTrigger>
            <TabsTrigger value="appearance" className="flex items-center gap-2">
              <Paintbrush className="h-4 w-4" />
              Aparência
            </TabsTrigger>
            <TabsTrigger value="personalization" className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4" />
              Personalização
            </TabsTrigger>
          </TabsList>

          {/* Aba Perfil */}
          <TabsContent value="profile">
            <Card>
              <CardHeader>
                <CardTitle>Informações do perfil</CardTitle>
                <CardDescription>
                  Atualize seu nome de exibição e foto de perfil.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Avatar */}
                <div className="flex items-center gap-5">
                  <div className="relative">
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt="Avatar"
                        className="h-20 w-20 rounded-full object-cover border-2 border-border"
                      />
                    ) : (
                      <div className="h-20 w-20 rounded-full bg-muted flex items-center justify-center text-foreground text-2xl font-semibold border-border">
                        {initials}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute bottom-0 right-0 h-7 w-7 rounded-full bg-secondary border border-border flex items-center justify-center hover:bg-muted transition-colors"
                      title="Alterar foto"
                    >
                      <Camera className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div>
                    <p className="text-sm font-medium">Foto de perfil</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      JPEG, PNG, GIF ou WebP — máx. 2 MB
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Alterar foto
                    </Button>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    className="hidden"
                    onChange={handleFileChange}
                    data-testid="avatar-file-input"
                  />
                </div>

                {/* Nome de exibição */}
                <div className="space-y-2">
                  <Label htmlFor="displayName">Nome de exibição</Label>
                  <Input
                    id="displayName"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Como você quer ser chamado"
                  />
                </div>

                {/* E-mail (somente leitura) */}
                <div className="space-y-2">
                  <Label htmlFor="email">E-mail</Label>
                  <Input
                    id="email"
                    value={user?.email ?? ""}
                    readOnly
                    className="bg-muted text-muted-foreground cursor-default"
                  />
                </div>

                <Button
                  onClick={handleSaveProfile}
                  disabled={isSavingProfile}
                  className="w-full sm:w-auto"
                >
                  {isSavingProfile ? "Salvando..." : "Salvar perfil"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Aba Segurança */}
          <TabsContent value="security">
            <Card>
              <CardHeader>
                <CardTitle>Alterar senha</CardTitle>
                <CardDescription>
                  Use uma senha forte com pelo menos 8 caracteres, com letra e número.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="currentPassword">Senha atual</Label>
                  <Input
                    id="currentPassword"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Digite sua senha atual"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="newPassword">Nova senha</Label>
                  <Input
                    id="newPassword"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres, com letra e número"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirmar nova senha</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a nova senha"
                  />
                </div>

                {passwordError && (
                  <p className="text-sm text-destructive">{passwordError}</p>
                )}

                <Button
                  onClick={handleChangePassword}
                  disabled={isSavingPassword || !currentPassword || !newPassword || !confirmPassword}
                  className="w-full sm:w-auto"
                >
                  {isSavingPassword ? "Alterando..." : "Alterar senha"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="plan">
            <PlanTab user={user} />
          </TabsContent>

          <TabsContent value="family">
            <FamilyTab user={user} />
          </TabsContent>

          {/* Aba Privacidade e Dados */}
          <TabsContent value="privacy">
            <PrivacyTab />
          </TabsContent>

          {/* Aba Notificações */}
          <TabsContent value="notifications">
            <NotificationsTab />
          </TabsContent>

          {/* Aba Aparência */}
          <TabsContent value="appearance">
            <AppearanceTab />
          </TabsContent>

          {/* Aba Personalização */}
          <TabsContent value="personalization">
            <PersonalizacaoTab />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
