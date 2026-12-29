import { describe, expect, it } from "vitest";
import { dayKey, localInput, monthGrid, moveToDay, applyBrand, limitWarnings } from "./model";

describe("content calendar", () => {
  it("covers the month with whole weeks starting on Monday", () => {
    const grid = monthGrid(new Date(2026, 11, 15));
    expect(grid.length % 7).toBe(0);
    expect(grid[0]!.getDay()).toBe(1);
    expect(dayKey(grid[0]!)).toBe("2026-11-30");
    expect(grid.map(dayKey)).toContain("2026-12-31");
  });

  it("keeps the time when a publication changes day", () => {
    const moved = moveToDay(new Date(2026, 11, 3, 18, 45).toISOString(), "2026-12-10");
    expect(localInput(moved)).toBe("2026-12-10T18:45");
    expect(localInput(moveToDay(null, "2026-12-10"))).toBe("2026-12-10T09:00");
  });
});

describe("applyBrand", () => {
  const brand = (signature: string, labels: string[], channels: string[] = []) => ({ companyId: signature, channels, signature, labels, revision: 1 });
  const aurora = brand("Siga a Aurora", ["aurora"], ["linkedin"]);
  const boreal = brand("Siga a Boreal", ["boreal"]);

  it("fills a new publication and swaps the signature without losing the text", () => {
    const first = applyBrand({ channels: ["instagram"], caption: "", labels: "" }, undefined, aurora, true);
    expect(first).toMatchObject({ channels: ["linkedin"], labels: "aurora" });
    const written = { ...first, caption: `Novidade!\n\n${aurora.signature}` };
    expect(applyBrand(written, aurora, boreal, true)).toMatchObject({ caption: "Novidade!\n\nSiga a Boreal", labels: "boreal" });
  });

  it("keeps typed labels and the networks of a saved publication", () => {
    const draft = { channels: ["instagram"], caption: "Texto", labels: "promo" };
    expect(applyBrand(draft, undefined, aurora, false)).toEqual({ channels: ["instagram"], caption: "Texto\n\nSiga a Aurora", labels: "promo" });
  });
});

describe("limitWarnings", () => {
  const image = (sizeBytes = 1000) => ({ id: "1", name: "a.jpg", contentType: "image/jpeg", sizeBytes });
  const post = { channels: ["instagram"], format: "feed", caption: "Oi contato@example.com", channelCaptions: {} };

  it("is silent for a publication within the limits", () => {
    expect(limitWarnings(post, [image()])).toEqual([]);
  });

  it("names what the network would refuse", () => {
    const caption = "#tag ".repeat(31);
    expect(limitWarnings({ ...post, caption, format: "carousel" }, [image(9 * 1024 * 1024)])).toEqual([
      "Carrossel precisa de pelo menos 2 mídias.",
      "Instagram: no máximo 30 hashtags.",
      "Instagram: imagem acima de 8 MB.",
    ]);
    expect(limitWarnings({ ...post, channels: ["x"], caption: "a".repeat(281) }, [])).toEqual(["X: a legenda passa de 280 caracteres."]);
  });
});
