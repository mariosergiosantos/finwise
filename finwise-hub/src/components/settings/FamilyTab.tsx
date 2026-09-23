import { useState } from "react";
import { Crown, LogOut, Mail, UserMinus, Users } from "lucide-react";
import type { User } from "@/hooks/useAuth";
import {
  familyMemberLabel,
  useAcceptFamilyInvite,
  useDeclineFamilyInvite,
  useFamilyGroup,
  useFamilyInvites,
  useInviteFamilyMember,
  useLeaveFamily,
  useRemoveFamilyMember,
  type FamilyMember,
} from "@/hooks/useFamily";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

interface FamilyTabProps {
  user: User | null;
}

function PendingInvites() {
  const { data: invites = [] } = useFamilyInvites();
  const accept = useAcceptFamilyInvite();
  const decline = useDeclineFamilyInvite();

  if (invites.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="h-5 w-5" />
          Convites recebidos
        </CardTitle>
        <CardDescription>
          Ao aceitar, você passa a usar o plano Família e pode escolher o que compartilhar com o grupo.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {invites.map((invite) => (
          <div key={invite.memberId} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border p-3">
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{invite.ownerName ?? invite.ownerEmail ?? "Um usuário do FinWise"}</p>
              <p className="text-xs text-muted-foreground">
                convidou você em {new Date(invite.invitedAt).toLocaleDateString("pt-BR")}
              </p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => accept.mutate(invite.memberId)} disabled={accept.isPending}>
                Aceitar
              </Button>
              <Button size="sm" variant="outline" onClick={() => decline.mutate(invite.memberId)} disabled={decline.isPending}>
                Recusar
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function MemberRow({ member, canRemove }: { member: FamilyMember; canRemove: boolean }) {
  const remove = useRemoveFamilyMember();
  const label = familyMemberLabel(member);

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
      <div className="min-w-0">
        <p className="text-sm font-medium truncate flex items-center gap-2">
          {label}
          {member.role === "OWNER" && <Crown className="h-3.5 w-3.5 text-amber-500" aria-label="Dono do grupo" />}
        </p>
        {member.email && <p className="text-xs text-muted-foreground truncate">{member.email}</p>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {member.status === "PENDING" && <Badge variant="outline">Convite pendente</Badge>}
        {canRemove && member.memberId && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="icon" variant="ghost" aria-label={`Remover ${label}`}>
                <UserMinus className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remover {label} do grupo?</AlertDialogTitle>
                <AlertDialogDescription>
                  A pessoa perde o plano Família herdado e o grupo deixa de ver os dados compartilhados por ela.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => remove.mutate(member.memberId as string)}>Remover</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
    </div>
  );
}

function InviteForm({ remainingSlots }: { remainingSlots: number }) {
  const [email, setEmail] = useState("");
  const invite = useInviteFamilyMember();

  async function handleInvite() {
    await invite.mutateAsync(email.trim());
    setEmail("");
  }

  if (remainingSlots <= 0) {
    return <p className="text-sm text-muted-foreground">O grupo atingiu o limite de membros do plano.</p>;
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="family-invite-email">Convidar por e-mail</Label>
      <div className="flex flex-col sm:flex-row gap-2">
        <Input
          id="family-invite-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="email@exemplo.com"
        />
        <Button onClick={handleInvite} disabled={!email.includes("@") || invite.isPending}>
          {invite.isPending ? "Enviando..." : "Enviar convite"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        A pessoa precisa ter conta no FinWise. {remainingSlots} vaga{remainingSlots === 1 ? "" : "s"} disponíve{remainingSlots === 1 ? "l" : "is"}.
      </p>
    </div>
  );
}

export function FamilyTab({ user }: FamilyTabProps) {
  const { data: group, isLoading } = useFamilyGroup();
  const leave = useLeaveFamily();
  const isFamilyPlan = user?.currentPlan?.planType === "FAMILY";

  return (
    <div className="space-y-6">
      <PendingInvites />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Grupo familiar
          </CardTitle>
          <CardDescription>
            Veja as finanças da família em conjunto ou de cada pessoa separadamente. Cada membro escolhe o que
            compartilhar: só aparecem para o grupo as contas, orçamentos, metas, investimentos e financiamentos
            marcados como <strong>compartilhados com a família</strong>. Dados de outras pessoas são somente leitura.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isLoading && <Skeleton className="h-24 w-full" />}

          {!isLoading && !group && !isFamilyPlan && (
            <p className="text-sm text-muted-foreground">
              Você ainda não faz parte de um grupo familiar. Assine o plano Família na aba Plano para convidar até 3
              pessoas, ou aceite um convite recebido.
            </p>
          )}

          {!isLoading && !group && isFamilyPlan && <InviteForm remainingSlots={3} />}

          {group && (
            <>
              {!group.isActive && (
                <p className="text-sm rounded-md bg-muted p-3">
                  O plano Família do dono do grupo não está ativo. Nada é compartilhado até que ele seja reativado.
                </p>
              )}

              <div className="space-y-2">
                {group.members.map((member) => (
                  <MemberRow
                    key={member.memberId ?? member.userId}
                    member={member}
                    canRemove={group.isOwner && member.role === "MEMBER"}
                  />
                ))}
              </div>

              {group.isOwner && group.isActive && (
                <InviteForm remainingSlots={group.maxMembers - group.members.length} />
              )}

              {!group.isOwner && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" className="text-destructive">
                      <LogOut className="h-4 w-4 mr-2" />
                      Sair do grupo
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Sair do grupo familiar?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Você perde o plano Família herdado e o grupo deixa de ver os dados que você compartilhou.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => leave.mutate()}>Sair do grupo</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
