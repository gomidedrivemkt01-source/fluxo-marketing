import { type FormEvent, type KeyboardEvent, type RefObject, useEffect, useRef } from "react";
import { blocks, type Inline } from "./answer";
import type { Assistant } from "./useAssistant";
import "./assistant.css";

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

export function ChatThread({ assistant, showSetup, onOpenCard, inputRef }: {
  assistant: Assistant;
  showSetup: boolean;
  onOpenCard: (id: string) => void;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
}) {
  const { enabled, messages, draft, setDraft, busy, error, send } = assistant;
  const end = useRef<HTMLDivElement>(null);
  const preview = enabled === false;
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages]);

  function submit(event: FormEvent) { event.preventDefault(); void send(draft); }
  function keys(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft); }
  }

  return <div className="assistant-thread">
    <div className="assistant-messages" aria-live="polite">
      {preview && <div className="assistant-preview" role="note">
        <strong>Em breve</strong>
        <p>O assistente está em modo de visualização. Ele vai responder sobre suas demandas, prazos, andamento e desempenho.</p>
        {showSetup && <p className="assistant-setup">Para liberar as respostas, defina <code>APP_ANTHROPIC_API_KEY</code> no <code>.env</code> do servidor e recrie o serviço. Passo a passo em <code>docs/chat-interno.md</code>.</p>}
      </div>}
      {!messages.length && <div className="assistant-suggestions">{SUGGESTIONS.map((suggestion) => <button type="button" key={suggestion} disabled={!enabled} onClick={() => void send(suggestion)}>{suggestion}</button>)}</div>}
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
      <textarea ref={inputRef} value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={keys} rows={2} maxLength={4000} disabled={!enabled} placeholder={preview ? "Disponível em breve" : "Escreva sua pergunta"} aria-label="Sua pergunta" />
      <button type="submit" className="primary compact" disabled={!enabled || busy || !draft.trim()}>Enviar</button>
    </form>
    <p className="assistant-notice">{preview ? "Recurso em beta. Nenhum dado é enviado enquanto estiver em visualização." : "Respostas geradas por IA: confira os dados importantes. Perguntas e dados consultados são enviados à Anthropic."}</p>
  </div>;
}
