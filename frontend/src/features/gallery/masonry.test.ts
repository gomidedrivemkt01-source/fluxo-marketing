import { describe, expect, it } from "vitest";
import { masonryPlacement } from "./MasonryGallery";

describe("masonryPlacement", () => {
  it("drops each card into the shortest column so no row gaps remain", () => {
    // Tall card in column 0: the 4th card fills column 1, then column 2, not a new row.
    const { placed, height } = masonryPlacement([400, 200, 200, 200, 200], 3, 10);
    expect(placed).toEqual([
      { column: 0, top: 0 },
      { column: 1, top: 0 },
      { column: 2, top: 0 },
      { column: 1, top: 210 },
      { column: 2, top: 210 },
    ]);
    expect(height).toBe(410);
  });

  it("handles a single column and an empty gallery", () => {
    expect(masonryPlacement([100, 50], 1, 8).placed.map((spot) => spot.top)).toEqual([0, 108]);
    expect(masonryPlacement([], 3, 8).height).toBe(0);
  });
});
