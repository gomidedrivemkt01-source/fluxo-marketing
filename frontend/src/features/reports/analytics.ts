export type Risk = "overdue" | "dueSoon" | "later" | "undated";
export type Pace = "above" | "typical" | "below" | "inProgress" | "noBase";
export type PrioritySignal = "newHigh" | "raised" | "overtook";
export type ReportCard = {
  id: string;
  publicId: string;
  title: string;
  canOpen: boolean;
  companyName: string | null;
  deadlineAt: string | null;
  risk: Risk | null;
  dueHours: number | null;
  slackHours: number | null;
  reason: string | null;
  functionName: string | null;
  ageHours: number | null;
};
export type TrendPerson = { id: string; name: string; days: Record<string, [number, number]> };
export type HeatCell = {
  functionId: string;
  functionName: string;
  personId: string;
  personName: string;
  count: number;
  stalled: number;
  overdue: number;
  medianAgeHours: number | null;
};
export type AnalyticsReport = {
  periodStartedAt: string;
  periodEndedAt: string;
  periodDays: number;
  generatedAt: string;
  scope: "team" | "person";
  scopeProfileId: string | null;
  scopeProfileName: string | null;
  canViewTeam: boolean;
  warningDays: number;
  summary: {
    confirmedDeliveries: number;
    awaitingFinal: number;
    completedCards: number;
    advancedCards: number;
    stageAdvances: number;
    activeCards: number;
    overdueCards: number;
    dueSoon: number;
    trackedMinutes: number;
    medianCycleHours: number | null;
    p90CycleHours: number | null;
    onTimeRate: number | null;
    measuredDeadlines: number;
  };
  people: {
    profileId: string;
    name: string;
    confirmedDeliveries: number;
    awaitingFinal: number;
    advancedCards: number;
    stageAdvances: number;
    activeCards: number;
    overdueCards: number;
    trackedMinutes: number;
    pace: Record<Pace, number>;
  }[];
  trend: {
    date: string;
    cardsCompleted: number;
    confirmedContributions: number;
    stageAdvances: number;
    trackedMinutes: number;
  }[];
  trendPeople: TrendPerson[];
  stages: {
    id: string;
    name: string;
    stageCount: number;
    workflowCount: number;
    completedVisits: number;
    medianHours: number | null;
    p90Hours: number | null;
    totalHours: number;
    trackedMinutes: number;
    returns: number;
    slaRate: number | null;
    measuredSla: number;
  }[];
  timeAllocation: { id: string; label: string; colorIndex: number; minutes: number }[];
  deadlineRisk: { id: Risk; count: number }[];
  queue: { heat: HeatCell[]; stalled: number; noSlack: number; measuredSlack: number };
  priorities: Record<PrioritySignal, number>;
  paceDetails: {
    cardId: string;
    personId: string;
    name: string;
    title: string;
    canOpen: boolean;
    minutes: number;
    referenceMinutes: number | null;
    sample: number;
    finished: boolean;
    state: Pace;
  }[];
  attention: ReportCard[];
  matchedCards: ReportCard[];
  matchedCount: number;
  quality: {
    inferredVisitsExcluded: number;
    completedWithoutFinalEvidence: number;
    undatedActive: number;
    unassignedActive: number;
    verifiedCompletedCards: number;
    openTimersExcluded: number;
  };
};

export const dimensions = [
  "category",
  "function",
  "risk",
  "cohort",
  "priority",
  "pace",
  "day",
  "unassigned",
  "closer",
] as const;
export type Dimension = (typeof dimensions)[number];
export type Filters = Record<Dimension, string> & {
  person: string;
  categoryLabel: string;
  functionLabel: string;
  closerLabel: string;
};
export type PickFilters = (changes: Partial<Filters>) => void;
export type ChartProps = { report: AnalyticsReport; pick: PickFilters };
export const emptyFilters: Filters = {
  category: "",
  categoryLabel: "",
  function: "",
  functionLabel: "",
  risk: "",
  cohort: "",
  priority: "",
  pace: "",
  day: "",
  unassigned: "",
  closer: "",
  closerLabel: "",
  person: "team",
};
export const paceLabels: Record<Pace, string> = {
  above: "Acima da média",
  typical: "Na faixa habitual",
  below: "Abaixo da média",
  inProgress: "Em andamento",
  noBase: "Sem comparação",
};
export const priorityLabels: Record<PrioritySignal, string> = {
  newHigh: "Criadas com prioridade alta ou urgente",
  raised: "Prioridade elevada",
  overtook: "Passaram à frente na fila",
};
export const cohortLabels: Record<string, string> = {
  active: "Cards ativos",
  advanced: "Com avanço de etapa",
  confirmed: "Entregas confirmadas",
  awaiting: "Aguardando conclusão",
  completed: "Cards concluídos",
  timed: "Com tempo lançado",
  onTime: "Concluídos no prazo",
  stalled: "Retidos na etapa",
  noSlack: "Sem folga estimada",
};
export function riskLabels(days: number): Record<Risk, string> {
  return {
    overdue: "Em atraso",
    dueSoon: "Vencem em menos de " + days + " dias",
    later: "Prazo mais distante",
    undated: "Sem prazo",
  };
}
export function duration(minutes: number) {
  const rounded = Math.round(minutes),
    hours = Math.floor(rounded / 60),
    rest = rounded % 60;
  return hours ? hours + "h" + (rest ? " " + rest + "min" : "") : rest + "min";
}
export function hoursLabel(value: number | null) {
  return value === null ? "Sem base" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "h";
}
export function dayLabel(date: string) {
  return date.slice(8, 10) + "/" + date.slice(5, 7);
}

// Catalog slots are assigned before any drill-down, so slice and legend colors stay paired.
const colors = [
  "#057D84",
  "#B65B1C",
  "#7761BD",
  "#36834B",
  "#B34572",
  "#3277BB",
  "#9C7A1A",
  "#8A5988",
  "#47786F",
  "#C75D4E",
  "#5466A0",
  "#79903D",
];
export function chartColor(index: number): string {
  return colors[index] ?? "hsl(" + ((index * 137.508) % 360).toFixed(2) + " 58% 46%)";
}
export function withPick<T extends Filters>(current: T, changes: Partial<Filters>): T {
  const keys = (Object.keys(changes) as (keyof Filters)[]).filter(
    (key) => key !== "categoryLabel" && key !== "functionLabel" && key !== "closerLabel",
  );
  const toggleOff = keys.length > 0 && keys.every((key) => current[key] === changes[key]);
  return toggleOff
    ? {
        ...current,
        ...Object.fromEntries(Object.keys(changes).map((k) => [k, emptyFilters[k as keyof Filters]])),
      }
    : { ...current, ...changes };
}
