import { describe, expect, it } from "vitest";
import type { CalendarCard } from "./delivery";
import { ganttRows } from "./gantt";

const zone = "America/Sao_Paulo";
const days = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
function card(id: string, createdAt: string, deadlineAt: string | null): CalendarCard {
  return {
    id, publicId: id, title: id, primaryCompanyId: null, companyName: null, categoryId: null,
    categoryName: null, assigneeId: null, assigneeName: null, stageName: null, priority: "NORMAL",
    status: "WAITING_EXECUTION", hasStarted: false, createdAt, deadlineAt,
  };
}

describe("ganttRows", () => {
  it("runs each bar from creation to deadline in the profile time zone", () => {
    const [row] = ganttRows([card("a", "2026-12-03T15:00:00Z", "2026-12-10T02:00:00Z")], days, zone);
    // 02:00 UTC on the 10th is still the 9th in São Paulo.
    expect(row).toMatchObject({ from: 2, to: 8, clipped: false });
  });

  it("clips bars that started before the month and skips cards without deadline", () => {
    const rows = ganttRows(
      [card("old", "2026-10-20T12:00:00Z", "2026-12-05T12:00:00Z"), card("none", "2026-12-01T12:00:00Z", null)],
      days,
      zone,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ from: 0, to: 4, clipped: true });
  });

  it("keeps a one-day bar when the card was created after its deadline and orders by start", () => {
    const rows = ganttRows(
      [card("late", "2026-12-20T12:00:00Z", "2026-12-08T12:00:00Z"), card("early", "2026-12-02T12:00:00Z", "2026-12-04T12:00:00Z")],
      days,
      zone,
    );
    expect(rows.map((row) => [row.card.id, row.from, row.to])).toEqual([["early", 1, 3], ["late", 7, 7]]);
  });
});
