import { Link } from "react-router-dom";
import { CHAT_RETENTION_DAYS } from "@/hooks/useChat";

/** Aviso fixo de transparência (LGPD): o assistente pode errar e os dados passam por provedores de IA. */
export function ChatNotice() {
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      O assistente pode errar: confira valores importantes. Suas perguntas e os dados consultados são processados por provedores de IA e o
      histórico fica guardado por {CHAT_RETENTION_DAYS} dias; você pode apagá-lo quando quiser.{" "}
      <Link to="/settings?tab=privacy" className="underline underline-offset-2">
        Privacidade
      </Link>
    </p>
  );
}
