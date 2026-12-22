import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { api, messageFrom } from "../../api";
import { InterfaceIcon } from "../../components/InterfaceIcon";
import { blocks, type Inline } from "./answer";
import { askAssistant } from "./stream";
import "./assistant.css";

type Message = { role: "user" | "assistant"; text: string; tools: string[]; failed?: boolean };
type Summary = { id: string; title: string };

const SUGGESTIONS = [
  "Como está o meu dia? O que devo atacar primeiro?",
  "Quais das minhas demandas estão atrasadas?",
  "Como foi meu desempenho nos últimos sete dias?",
  "Quais prazos da equipe caem nesta semana?",
];

function Rich({ content, onOpenCard }: { content: Inline[]; onOpenCard: (id: string) => void }) {
  return <>{content.map((part, index) => {
    if (part.kind === "bold") return <strong key={index}>{part.text}</strong>;
    if (part.kind === "card") return <button key={index} type="button" className="assistant-card-link" onClick={() => onOpenCard(part.cardId)}>{part.text}</button>;
    return <span key={index}>{part.text}</span>;
  })}</>;
}

function Answer({ text, onOpenCard }: { text: string; onOpenCard: (id: string) => void }) {
  return <>{blocks(text).map((block, index) => {
    if (block.kind === "heading") return <h3 key={index}><Rich content={block.content} onOpenCard={onOpenCard} /></h3>;
    if (block.kind === "paragraph") return <p key={index}><Rich content={block.content} onOpenCard={onOpenCard} /></p>;
    const Tag = block.ordered ? "ol" : "ul";
    return <Tag key={index}>{block.items.map((item, position) => <li key={position}><Rich content={item} onOpenCard={onOpenCard} /></li>)}</Tag>;
  })}</>;
}

export default function AssistantPanel({ open, onClose, onOpenCard }: { open: boolean; onClose: () => void; onOpenCard: (id: string) => void }) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<Summary[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, open]);

  function reset() {
    setConversationId(null); setMessages([]); setError(""); setShowHistory(false);
    input.current?.focus();
  }

  async function toggleHistory() {
    if (showHistory) { setShowHistory(false); return; }
    setError("");
    try { setHistory(await api<Summary[]>("/assistant/conversations")); setShowHistory(true); }
    catch (caught) { setError(messageFrom(caught)); }
  }

  async function load(id: string) {
    setError("");
    try {
      const found = await api<{ messages: Message[] }>(`/assistant/conversations/${id}`);
      setConversationId(id); setMessages(found.messages); setShowHistory(false);
    } catch (caught) { setError(messageFrom(caught)); }
  }

  async function remove(id: string) {
    setError("");
    try {
      await api(`/assistant/conversations/${id}`, { method: "DELETE" });
      setHistory((items) => items.filter((item) => item.id !== id));
      if (id === conversationId) { setConversationId(null); setMessages([]); }
    } catch (caught) { setError(messageFrom(caught)); }
  }

  async function send(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError(""); setDraft(""); setShowHistory(false);
    setMessages((items) => [...items, { role: "user", text, tools: [] }, { role: "assistant", text: "", tools: [] }]);
    const update = (change: (answer: Message) => Message) =>
      setMessages((items) => [...items.slice(0, -1), change(items[items.length - 1]!)]);
    // A failed turn is not saved by the server, so the question goes back to the box.
    const fail = (message: string) => {
      update((answer) => ({ ...answer, failed: true }));
      setError(message); setDraft(text);
    };
    try {
      await askAssistant(text, conversationId, (event) => {
        if (event.type === "text") update((answer) => ({ ...answer, text: answer.text + event.text }));
        else if (event.type === "tool") update((answer) => ({ ...answer, tools: [...answer.tools, event.label] }));
        else if (event.type === "done") setConversationId(event.conversationId);
        else fail(event.message);
      }, controller.signal);
    } catch (caught) {
      if (!controller.signal.aborted) fail(messageFrom(caught));
    } finally { setBusy(false); }
  }

  function submit(event: FormEvent) { event.preventDefault(); void send(draft); }
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); }
  }

  return <aside className="assistant-panel" hidden={!open} aria-label="Assistente do Fluxo" onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
    <header>
      <div><strong>Assistente</strong><small>Pergunte sobre demandas, prazos e desempenho</small></div>
      <button type="button" className="link-button" onClick={() => void toggleHistory()} aria-expanded={showHistory} disabled={busy}>Histórico</button>
      <button type="button" className="link-button" onClick={reset} disabled={busy}>Nova</button>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar assistente"><InterfaceIcon name="close" /></button>
    </header>
    {showHistory && <ul className="assistant-history">
      {history.map((item) => <li key={item.id}>
        <button type="button" onClick={() => void load(item.id)}>{item.title}</button>
        <button type="button" className="icon-button" onClick={() => void remove(item.id)} aria-label={`Apagar conversa ${item.title}`}><InterfaceIcon name="close" /></button>
      </li>)}
      {!history.length && <li className="assistant-empty">Nenhuma conversa salva.</li>}
    </ul>}
    <div className="assistant-messages" aria-live="polite">
      {!messages.length && <div className="assistant-suggestions">{SUGGESTIONS.map((suggestion) => <button type="button" key={suggestion} onClick={() => void send(suggestion)}>{suggestion}</button>)}</div>}
      {messages.map((message, index) => message.role === "user"
        ? <div key={index} className="assistant-question">{message.text}</div>
        : <div key={index} className={`assistant-answer${message.failed ? " failed" : ""}`}>
            {message.tools.length > 0 && <small className="assistant-tools">Consultou: {[...new Set(message.tools)].join(", ")}</small>}
            <Answer text={message.text} onOpenCard={onOpenCard} />
            {busy && index === messages.length - 1 && <span className="assistant-thinking" role="status">{message.text ? "Escrevendo…" : "Consultando…"}</span>}
          </div>)}
      <div ref={end} />
    </div>
    {error && <p className="assistant-error" role="alert">{error}</p>}
    <form onSubmit={submit}>
      <textarea ref={input} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={keys} rows={2} maxLength={4000} placeholder="Escreva sua pergunta" aria-label="Sua pergunta" />
      <button type="submit" className="primary compact" disabled={busy || !draft.trim()}>Enviar</button>
    </form>
    <p className="assistant-notice">Respostas geradas por IA: confira os dados importantes. Perguntas e dados consultados são enviados à Anthropic.</p>
  </aside>;
}
