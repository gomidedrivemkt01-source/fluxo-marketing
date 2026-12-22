import { useEffect } from "react";
import { InterfaceIcon } from "../../components/InterfaceIcon";
import { ChatThread } from "./ChatThread";
import { useAssistant } from "./useAssistant";

export default function AssistantPage({ showSetup, onOpenCard }: { showSetup: boolean; onOpenCard: (id: string) => void }) {
  const assistant = useAssistant();
  const { conversationId, history, busy, load, refreshHistory, reset, remove } = assistant;

  useEffect(() => {
    void refreshHistory();
    const linked = new URLSearchParams(window.location.search).get("conversa");
    if (linked) void load(linked);
  }, [load, refreshHistory]);

  return <section className="panel assistant-page" aria-label="Assistente do Fluxo">
    <aside className="assistant-sidebar">
      <button type="button" className="primary compact" onClick={reset} disabled={busy}>+ Nova conversa</button>
      <h2>Conversas</h2>
      <ul>
        {history.map((item) => <li key={item.id} className={item.id === conversationId ? "active" : undefined}>
          <button type="button" onClick={() => void load(item.id)} disabled={busy}>{item.title}</button>
          <button type="button" className="icon-button" onClick={() => void remove(item.id)} disabled={busy} aria-label={`Apagar conversa ${item.title}`}><InterfaceIcon name="close" /></button>
        </li>)}
        {!history.length && <li className="assistant-empty">Nenhuma conversa salva ainda.</li>}
      </ul>
    </aside>
    <div className="assistant-main">
      <header><strong>Assistente <span className="beta-chip">Beta</span></strong><small>Pergunte sobre demandas, prazos e desempenho</small></header>
      <ChatThread assistant={assistant} showSetup={showSetup} onOpenCard={onOpenCard} />
    </div>
  </section>;
}
