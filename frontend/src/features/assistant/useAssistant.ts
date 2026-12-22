import { useCallback, useEffect, useRef, useState } from "react";
import { api, messageFrom } from "../../api";
import { askAssistant } from "./stream";

export type Message = { role: "user" | "assistant"; text: string; tools: string[]; failed?: boolean };
export type Summary = { id: string; title: string };

/** One conversation and its history. `enabled` is null while the server status is unknown. */
export function useAssistant() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<Summary[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    api<{ enabled: boolean }>("/assistant/status").then((status) => setEnabled(status.enabled)).catch(() => setEnabled(false));
    return () => request.current?.abort();
  }, []);

  const reset = useCallback(() => {
    if (request.current && !request.current.signal.aborted) request.current.abort();
    setConversationId(null); setMessages([]); setDraft(""); setError("");
  }, []);

  const refreshHistory = useCallback(async () => {
    try { setHistory(await api<Summary[]>("/assistant/conversations")); }
    catch (caught) { setError(messageFrom(caught)); }
  }, []);

  const load = useCallback(async (id: string) => {
    setError("");
    try {
      const found = await api<{ messages: Message[] }>(`/assistant/conversations/${encodeURIComponent(id)}`);
      setConversationId(id); setMessages(found.messages);
    } catch (caught) { setError(messageFrom(caught)); }
  }, []);

  async function remove(id: string) {
    setError("");
    try {
      await api(`/assistant/conversations/${id}`, { method: "DELETE" });
      setHistory((items) => items.filter((item) => item.id !== id));
      if (id === conversationId) reset();
    } catch (caught) { setError(messageFrom(caught)); }
  }

  async function send(question: string): Promise<void> {
    const text = question.trim();
    if (!text || busy || !enabled) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setError(""); setDraft("");
    setMessages((items) => [...items, { role: "user", text, tools: [] }, { role: "assistant", text: "", tools: [] }]);
    const update = (change: (answer: Message) => Message) =>
      setMessages((items) => items.length ? [...items.slice(0, -1), change(items[items.length - 1]!)] : items);
    // A failed turn is not saved by the server, so the question goes back to the box.
    const fail = (message: string) => {
      update((answer) => ({ ...answer, failed: true }));
      setError(message); setDraft(text);
    };
    try {
      await askAssistant(text, conversationId, (event) => {
        if (controller.signal.aborted) return;
        if (event.type === "text") update((answer) => ({ ...answer, text: answer.text + event.text }));
        else if (event.type === "tool") update((answer) => ({ ...answer, tools: [...answer.tools, event.label] }));
        else if (event.type === "done") { setConversationId(event.conversationId); void refreshHistory(); }
        else fail(event.message);
      }, controller.signal);
    } catch (caught) {
      if (!controller.signal.aborted) fail(messageFrom(caught));
    } finally { setBusy(false); }
  }

  return { enabled, conversationId, messages, history, draft, setDraft, busy, error, reset, refreshHistory, load, remove, send };
}

export type Assistant = ReturnType<typeof useAssistant>;
