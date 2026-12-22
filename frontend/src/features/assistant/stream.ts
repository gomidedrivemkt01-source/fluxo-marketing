export type ChatEvent =
  | { type: "text"; text: string }
  | { type: "tool"; label: string }
  | { type: "done"; conversationId: string; title: string }
  | { type: "error"; message: string };

/** Split complete server-sent events from the buffer; keep the unfinished tail. */
export function readEvents(buffer: string): { events: ChatEvent[]; rest: string } {
  const chunks = buffer.split("\n\n");
  const rest = chunks.pop() ?? "";
  const events = chunks
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => JSON.parse(chunk.slice(6)) as ChatEvent);
  return { events, rest };
}

function csrfToken(): string {
  const found = document.cookie.split("; ").find((part) => part.startsWith("fm_csrf="));
  return found ? decodeURIComponent(found.slice("fm_csrf=".length)) : "";
}

export async function askAssistant(
  text: string,
  conversationId: string | null,
  onEvent: (event: ChatEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const response = await fetch("/api/v1/assistant/messages", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() },
    body: JSON.stringify({ text, conversationId }),
    signal,
  });
  if (!response.ok || !response.body) {
    const detail = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(detail?.message ?? "Não foi possível falar com o assistente.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const read = readEvents(buffer + decoder.decode(value, { stream: true }));
    buffer = read.rest;
    for (const event of read.events) {
      finished ||= event.type === "done" || event.type === "error";
      onEvent(event);
    }
  }
  if (!finished) throw new Error("A conexão caiu antes do fim da resposta.");
}
