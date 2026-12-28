import { describe, expect, it } from "vitest";
import { dayKey, localInput, monthGrid, moveToDay } from "./model";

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
