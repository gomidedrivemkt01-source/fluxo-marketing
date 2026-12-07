import { describe, expect, it } from "vitest";

import { demandCategoryOptions, matchesDemandCategory } from "./categoryFilter";

describe("demand category filter", () => {
  it("lists catalog entries and categories still in use, keeping one option per ID", () => {
    const options = demandCategoryOptions(
      [{ id: "p", name: "Post" }, { id: "b", name: "Blog" }],
      [
        { categoryId: "p", categoryName: "Nome anterior" },
        { categoryId: "c", categoryName: "Carrossel" },
        { categoryId: "c", categoryName: "Carrossel" },
        { categoryId: null, categoryName: null },
      ],
    );
    expect(options).toEqual([["b", "Blog"], ["c", "Carrossel"], ["p", "Post"]]);
  });

  it("distinguishes all cards, uncategorized cards and a selected category", () => {
    const cards = ["post", null, "video", undefined];
    expect(cards.filter((id) => matchesDemandCategory(id, "ALL"))).toEqual(cards);
    expect(cards.filter((id) => matchesDemandCategory(id, "UNASSIGNED"))).toEqual([null, undefined]);
    expect(cards.filter((id) => matchesDemandCategory(id, "post"))).toEqual(["post"]);
  });
});
