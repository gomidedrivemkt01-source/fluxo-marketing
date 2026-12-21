import type { Demand } from "../../WorkspaceApp";

export type CalendarCard = Pick<
  Demand,
  | "id"
  | "publicId"
  | "title"
  | "primaryCompanyId"
  | "companyName"
  | "categoryId"
  | "categoryName"
  | "assigneeId"
  | "assigneeName"
  | "stageName"
  | "status"
  | "priority"
  | "deadlineAt"
  | "createdAt"
> & { hasStarted: boolean };

export const deliveryLabels = {
  completed: "Concluída",
  overdue: "Em atraso",
  imminent: "Menos de 3 dias",
  soon: "Menos de 7 dias",
  started: "Iniciada",
  pending: "Não iniciada",
} as const;
export type DeliveryTone = keyof typeof deliveryLabels;
const DAY = 86_400_000;

export function deliveryTone(
  card: Pick<CalendarCard, "status" | "deadlineAt" | "hasStarted">,
  now: number,
): DeliveryTone {
  if (card.status === "COMPLETED") return "completed";
  if (card.deadlineAt) {
    const remaining = Date.parse(card.deadlineAt) - now;
    if (remaining < 0) return "overdue";
    if (remaining < 3 * DAY) return "imminent";
    if (remaining < 7 * DAY) return "soon";
  }
  return card.hasStarted ? "started" : "pending";
}

// All three cutoffs are strict. At the deadline itself the card is still on time.
export function nextClockTick(cards: CalendarCard[], now: number): number {
  let next = now + 60_000;
  for (const card of cards) {
    if (!card.deadlineAt || card.status === "COMPLETED") continue;
    const due = Date.parse(card.deadlineAt);
    for (const at of [due - 7 * DAY + 1, due - 3 * DAY + 1, due + 1]) {
      if (at > now && at < next) next = at;
    }
  }
  return next;
}
