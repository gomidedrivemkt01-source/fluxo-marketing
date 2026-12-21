import { describe, expect, it } from "vitest";
import { deliveryTone, nextClockTick, type CalendarCard } from "./delivery";

const now = Date.parse("2026-12-02T15:00:00Z");
const day = 86_400_000;
function card(
  offset: number | null,
  hasStarted = false,
  status = "WAITING_EXECUTION",
): CalendarCard {
  return {
    id: "card",
    publicId: "DMD-42",
    title: "Calendário",
    primaryCompanyId: null,
    companyName: null,
    categoryId: null,
    categoryName: null,
    assigneeId: null,
    assigneeName: null,
    stageName: null,
    priority: "NORMAL",
    deadlineAt: offset === null ? null : new Date(now + offset).toISOString(),
    createdAt: new Date(now - 10 * day).toISOString(),
    hasStarted,
    status,
  };
}

describe("calendar delivery highlights", () => {
  it("keeps completed cards green even after their deadline or without a date", () => {
    for (const deadline of [-1, 0, 2 * day, 6 * day, null])
      expect(deliveryTone(card(deadline, true, "COMPLETED"), now)).toBe("completed");
  });
  it.each([
    [-1, "overdue"],
    [0, "imminent"],
    [3 * day - 1, "imminent"],
    [3 * day, "soon"],
    [7 * day - 1, "soon"],
    [7 * day, "started"],
  ] as const)("uses the actual remaining time at offset %s", (offset, tone) => {
    expect(deliveryTone(card(offset, true), now)).toBe(tone);
  });
  it("shows start evidence for distant or undated cards and gives deadlines precedence", () => {
    for (const offset of [null, 7 * day, 10 * day]) {
      expect(deliveryTone(card(offset), now)).toBe("pending");
      expect(deliveryTone(card(offset, true), now)).toBe("started");
    }
    expect(deliveryTone(card(day), now)).toBe("imminent");
  });
  it("recolors an open calendar as a card crosses any boundary", () => {
    for (const offset of [0, 3 * day, 7 * day]) {
      const task = card(offset + 8000);
      const next = nextClockTick([task, card(100, true, "COMPLETED")], now);
      expect(next).toBe(now + 8001);
      expect(deliveryTone(task, next)).not.toBe(deliveryTone(task, now));
    }
  });
});
