import { describe, expect, it } from "vitest";

import { editedStart, hadPauses, localDateTimeValue } from "./entryEdit";

const start = "2026-12-20T12:34:56.789Z";

describe("edição de apontamento", () => {
  it("mantém o início exato quando o campo não muda", () => {
    expect(editedStart(start, localDateTimeValue(new Date(start)))).toBe(start);
  });

  it("envia o novo início quando a pessoa escolhe outro", () => {
    const field = localDateTimeValue(new Date("2026-12-19T09:00:00.000Z"));
    expect(editedStart(start, field)).toBe("2026-12-19T09:00:00.000Z");
  });

  it("reconhece o timer que teve pausas", () => {
    const entry = { source: "TIMER" as const, startedAt: start, endedAt: "2026-12-20T12:44:56.789Z" };
    expect(hadPauses({ ...entry, durationMinutes: 190 })).toBe(true);
    expect(hadPauses({ ...entry, durationMinutes: 10 })).toBe(false);
    expect(hadPauses({ ...entry, source: "MANUAL", durationMinutes: 190 })).toBe(false);
  });
});
