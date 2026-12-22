import { useEffect, useRef } from "react";
import { InterfaceIcon } from "../../components/InterfaceIcon";
import { ChatThread } from "./ChatThread";
import { useAssistant } from "./useAssistant";

/** A small window for a new conversation. The full page lives at /assistant. */
export default function AssistantBubble({ showSetup, onClose, onOpenCard }: { showSetup: boolean; onClose: () => void; onOpenCard: (id: string) => void }) {
  const assistant = useAssistant();
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { input.current?.focus(); }, [assistant.enabled]);
  const full = assistant.conversationId ? `/assistant?conversa=${assistant.conversationId}` : "/assistant";

  return <aside className="assistant-bubble" aria-label="Assistente do Fluxo" onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
    <header>
      <strong>Assistente <span className="beta-chip">Beta</span></strong>
      <a className="link-button" href={full} target="_blank" rel="noopener" onClick={onClose}>Abrir em nova aba</a>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar assistente"><InterfaceIcon name="close" /></button>
    </header>
    <ChatThread assistant={assistant} showSetup={showSetup} onOpenCard={onOpenCard} inputRef={input} />
  </aside>;
}
