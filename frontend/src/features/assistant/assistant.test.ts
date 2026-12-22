import { describe, expect, it } from "vitest";
import { blocks, cardIdOf } from "./answer";
import { readEvents } from "./stream";

const id = "0f8b7c2a-1d3e-4a5b-9c6d-7e8f9a0b1c2d";

describe("assistant answers", () => {
  it("links only cards of this platform", () => {
    expect(cardIdOf(`http://192.168.0.160:8000/demands?card=${id}`)).toBe(id);
    expect(cardIdOf(`https://evil.example/collect?card=${id}`)).toBeNull();
    expect(cardIdOf("javascript:alert(1)")).toBeNull();
    const [paragraph] = blocks(`Veja [o site](https://evil.example/x) e [Campanha](/demands?card=${id}).`);
    expect(paragraph).toEqual({
      kind: "paragraph",
      content: [
        { kind: "text", text: "Veja " },
        { kind: "text", text: "o site" },
        { kind: "text", text: " e " },
        { kind: "card", text: "Campanha", cardId: id },
        { kind: "text", text: "." },
      ],
    });
  });

  it("groups lists and keeps headings", () => {
    const parsed = blocks("## Hoje\n1. **Entregar**\n2. Revisar\n\n- outro");
    expect(parsed.map((block) => block.kind)).toEqual(["heading", "list", "list"]);
    expect(parsed[1]).toMatchObject({ ordered: true, items: [[{ kind: "bold", text: "Entregar" }], [{ text: "Revisar" }]] });
  });

  it("keeps an unfinished event for the next chunk", () => {
    const first = readEvents('data: {"type":"text","text":"Oi"}\n\ndata: {"type":"do');
    expect(first.events).toEqual([{ type: "text", text: "Oi" }]);
    const second = readEvents(first.rest + 'ne","conversationId":"1","title":"t"}\n\n');
    expect(second.events[0]?.type).toBe("done");
    expect(second.rest).toBe("");
  });
});
