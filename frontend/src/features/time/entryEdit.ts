export function localDateTimeValue(date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** Início a enviar na edição: o campo só tem minutos, então sem mudança vai o valor original. */
export function editedStart(originalStart: string, field: string): string {
  return field === localDateTimeValue(new Date(originalStart)) ? originalStart : new Date(field).toISOString();
}

type TimedEntry = {
  source: "MANUAL" | "TIMER";
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
};

/** Num timer pausado o período gravado é menor que a duração: o início é o da última retomada. */
export function hadPauses(entry: TimedEntry): boolean {
  if (entry.source !== "TIMER" || !entry.endedAt || !entry.durationMinutes) return false;
  const spanMinutes = (new Date(entry.endedAt).getTime() - new Date(entry.startedAt).getTime()) / 60_000;
  return entry.durationMinutes > spanMinutes + 1;
}
