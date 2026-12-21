import { dayKey } from "../overview/overview";
import type { CalendarCard } from "./delivery";

export type GanttRow = { card: CalendarCard; from: number; to: number; clipped: boolean };

// Each bar runs from the day the card was created to its deadline, clipped to the month.
export function ganttRows(
  cards: CalendarCard[],
  dayKeys: string[],
  timeZone: string,
): GanttRow[] {
  const first = dayKeys[0];
  const last = dayKeys[dayKeys.length - 1];
  if (!first || !last) return [];
  const rows: (GanttRow & { start: string; end: string })[] = [];
  for (const card of cards) {
    if (!card.deadlineAt) continue;
    const end = dayKey(new Date(card.deadlineAt), timeZone);
    const created = card.createdAt ? dayKey(new Date(card.createdAt), timeZone) : end;
    const start = created < end ? created : end;
    if (end < first || start > last) continue;
    const from = start < first ? 0 : dayKeys.indexOf(start);
    const to = end > last ? dayKeys.length - 1 : dayKeys.indexOf(end);
    if (from < 0 || to < 0) continue;
    rows.push({ card, from, to, clipped: start < first, start, end });
  }
  rows.sort(
    (a, b) =>
      a.start.localeCompare(b.start) ||
      a.end.localeCompare(b.end) ||
      a.card.publicId.localeCompare(b.card.publicId),
  );
  return rows.map(({ card, from, to, clipped }) => ({ card, from, to, clipped }));
}
