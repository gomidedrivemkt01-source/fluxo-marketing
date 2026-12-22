/** A small, safe reading of the assistant's markdown. Nothing is rendered as HTML. */

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "card"; text: string; cardId: string };

export type Block =
  | { kind: "heading"; content: Inline[] }
  | { kind: "paragraph"; content: Inline[] }
  | { kind: "list"; ordered: boolean; items: Inline[][] };

const TOKEN = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
const CARD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only links to a card of this platform become clickable. */
export function cardIdOf(url: string): string | null {
  try {
    const parsed = new URL(url, "http://fluxo.invalid");
    const card = parsed.pathname === "/demands" ? parsed.searchParams.get("card") : null;
    return card && CARD_ID.test(card) ? card : null;
  } catch {
    return null;
  }
}

export function inline(source: string): Inline[] {
  const parts: Inline[] = [];
  let last = 0;
  for (const match of source.matchAll(TOKEN)) {
    if (match.index > last) parts.push({ kind: "text", text: source.slice(last, match.index) });
    const [whole, label, url, bold] = match;
    if (bold !== undefined) parts.push({ kind: "bold", text: bold });
    else {
      const cardId = cardIdOf(url!);
      parts.push(cardId ? { kind: "card", text: label!.replace(/\*\*/g, ""), cardId } : { kind: "text", text: label! });
    }
    last = match.index + whole.length;
  }
  if (last < source.length) parts.push({ kind: "text", text: source.slice(last) });
  return parts;
}

export function blocks(answer: string): Block[] {
  const result: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) result.push({ kind: "paragraph", content: inline(paragraph.join(" ")) });
    paragraph = [];
  };
  for (const raw of answer.split("\n")) {
    const line = raw.trim();
    const item = /^(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line) flush();
    else if (heading) {
      flush();
      result.push({ kind: "heading", content: inline(heading[1]!) });
    } else if (item) {
      flush();
      const ordered = item[1] !== undefined;
      const previous = result[result.length - 1];
      if (previous?.kind === "list" && previous.ordered === ordered) previous.items.push(inline(item[2]!));
      else result.push({ kind: "list", ordered, items: [inline(item[2]!)] });
    } else paragraph.push(line);
  }
  flush();
  return result;
}
