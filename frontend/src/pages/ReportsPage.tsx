import { useEffect, useMemo, useState } from "react";
import { api, messageFrom } from "../api";
import type { Person } from "../WorkspaceApp";
import { useViewState } from "../features/focus/viewState";
import { InterfaceIcon } from "../components/InterfaceIcon";
import {
  cohortLabels,
  dayLabel,
  dimensions,
  duration,
  emptyFilters,
  hoursLabel,
  paceLabels,
  priorityLabels,
  riskLabels,
  withPick,
  type AnalyticsReport,
  type Dimension,
  type Filters,
  type Pace,
  type PrioritySignal,
  type Risk,
} from "../features/reports/analytics";
import { DeadlineRisk, FunctionBottlenecks, TimeAllocation } from "../features/reports/ReportCharts";
import { DeliveryTrend } from "../features/reports/DeliveryTrend";
import {
  CardList,
  PeoplePerformance,
  PriorityPressure,
  QueueHeatmap,
} from "../features/reports/OperationsPanels";
import "../features/reports/reports.css";
import "../features/reports/exploration.css";

function defaultRange() {
  const end = new Date(),
    start = new Date();
  start.setDate(end.getDate() - 29);
  const iso = (d: Date) =>
    [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join(
      "-",
    );
  return { start: iso(start), end: iso(end) };
}

export default function ReportsPage({
  onOpen,
  canViewTeam,
  people,
  profileId,
}: {
  onOpen: (id: string) => void;
  canViewTeam: boolean;
  people: Person[];
  profileId: string;
}) {
  const [view, setView] = useViewState(profileId, "analytical-reports", {
    ...emptyFilters,
    ...defaultRange(),
    period: "30",
    metric: "individual",
  });
  const [draft, setDraft] = useState({ start: view.start, end: view.end });
  const [result, setResult] = useState<{ query: string; person: string; data: AnalyticsReport } | null>(null);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0);
  const person = canViewTeam ? view.person : "team";
  const update = (changes: Partial<typeof view>) => setView((current) => ({ ...current, ...changes }));
  const pick = (changes: Partial<Filters>) => setView((current) => withPick(current, changes));
  const query = new URLSearchParams(
    view.period === "custom" ? { startDate: view.start, endDate: view.end } : { days: view.period },
  );
  if (canViewTeam && person !== "team") query.set("assigneeId", person);
  for (const key of dimensions) if (view[key]) query.set(key, view[key]);
  const search = query.toString();
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    api<AnalyticsReport>("/reports/analytics?" + search, { signal: controller.signal })
      .then((data) => {
        if (active) setResult({ query: search, person, data });
      })
      .catch((e) => {
        if (active) setError(messageFrom(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [search, person, attempt]);
  const report = result?.person === person && (!error || result.query === search) ? result.data : null;
  const pending = result?.query !== search;
  const colors = useMemo(() => {
    const ids = [
      ...new Set([...people.map((p) => p.id), ...(report?.trendPeople.map((p) => p.id) ?? [])]),
    ].sort();
    return new Map(ids.map((id, i) => [id, i]));
  }, [people, report?.trendPeople]);
  const personName = people.find((p) => p.id === person)?.name ?? report?.scopeProfileName ?? "Colaborador";
  const selected = dimensions.filter((key) => view[key]);
  const labels: Record<Dimension, string> = {
    category: view.categoryLabel || "Categoria",
    function: view.functionLabel || "Função",
    risk: riskLabels(report?.warningDays ?? 7)[view.risk as Risk],
    cohort: cohortLabels[view.cohort] ?? "Cards",
    priority: priorityLabels[view.priority as PrioritySignal],
    pace: paceLabels[view.pace as Pace],
    day: dayLabel(view.day),
    unassigned: "Sem responsável",
    closer: "Conclusão por " + view.closerLabel,
  };
  const clear = (key: Dimension) =>
    update({
      [key]: "",
      ...(key === "category"
        ? { categoryLabel: "" }
        : key === "function"
          ? { functionLabel: "" }
          : key === "closer"
            ? { closerLabel: "" }
            : {}),
    });
  return (
    <div className="analytics-dashboard" aria-busy={loading}>
      <header className="analytics-toolbar">
        <div>
          <h2>
            {canViewTeam
              ? person === "team"
                ? "Visão consolidada da equipe"
                : "Participação de " + personName
              : "Minha participação nas entregas"}
          </h2>
          <p>Selecione um valor nos gráficos para cruzar função, categoria, pessoa e situação.</p>
        </div>
        <div className="analytics-toolbar-actions">
          {canViewTeam ? (
            <label className="capsule-select">
              <select
                aria-label="Pessoa do relatório"
                value={person}
                onChange={(e) => update({ person: e.target.value, unassigned: "" })}
              >
                <option value="team">Toda a equipe</option>
                {person !== "team" && !people.some((p) => p.id === person) && (
                  <option value={person}>{personName}</option>
                )}
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <InterfaceIcon name="chevron" />
            </label>
          ) : (
            <span className="analytics-private">Somente meus dados</span>
          )}
          <label className="capsule-select">
            <select
              aria-label="Período do relatório"
              value={view.period}
              onChange={(e) => update({ period: e.target.value, day: "" })}
            >
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="180">Últimos 180 dias</option>
              <option value="365">Últimos 12 meses</option>
              <option value="custom">Período personalizado</option>
            </select>
            <InterfaceIcon name="chevron" />
          </label>
          <button className="quiet-control" disabled={loading} onClick={() => setAttempt((n) => n + 1)}>
            Atualizar
          </button>
        </div>
      </header>
      {view.period === "custom" && (
        <form
          className="analytics-date-range"
          onSubmit={(e) => {
            e.preventDefault();
            update({ ...draft, day: "" });
          }}
        >
          <label>
            Data inicial
            <input
              type="date"
              required
              max={draft.end}
              value={draft.start}
              onChange={(e) => setDraft({ ...draft, start: e.target.value })}
            />
          </label>
          <label>
            Data final
            <input
              type="date"
              required
              min={draft.start}
              value={draft.end}
              onChange={(e) => setDraft({ ...draft, end: e.target.value })}
            />
          </label>
          <button className="primary compact">Aplicar período</button>
        </form>
      )}
      {(selected.length > 0 || person !== "team") && (
        <div className="report-filters" aria-label="Filtros aplicados">
          <InterfaceIcon name="filter" />
          {person !== "team" && (
            <button aria-label={"Remover pessoa " + personName} onClick={() => update({ person: "team" })}>
              {personName}
              <InterfaceIcon name="close" />
            </button>
          )}
          {selected.map((key) => (
            <button key={key} aria-label={"Remover filtro " + labels[key]} onClick={() => clear(key)}>
              {labels[key]}
              <InterfaceIcon name="close" />
            </button>
          ))}
          <button className="clear-report" onClick={() => update(emptyFilters)}>
            Limpar filtros
          </button>
          <span aria-live="polite">
            {pending && loading ? "Atualizando…" : report ? report.matchedCount + " cards no recorte" : ""}
          </span>
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
          <button className="chart-link" onClick={() => setAttempt((n) => n + 1)}>
            Tentar novamente
          </button>
        </div>
      )}
      {!report && !error && (
        <section className="panel feature-loading">
          <span className="loader" />
          <p>Consolidando o histórico…</p>
        </section>
      )}
      {report && (
        <div className="report-results" inert={pending} aria-busy={pending}>
          <section className="analytics-kpis">
            {[
              {
                title: "Entregas individuais confirmadas",
                value: report.summary.confirmedDeliveries,
                group: "confirmed",
                hint: "Uma por pessoa e card concluído",
              },
              {
                title: "Aguardando conclusão do fluxo",
                value: report.summary.awaitingFinal,
                group: "awaiting",
                hint: "Participações já entregues",
              },
              {
                title: "Cards concluídos",
                value: report.summary.completedCards,
                group: "completed",
                hint: "Cards distintos encerrados no período",
              },
              {
                title: "Tempo registrado",
                value: duration(report.summary.trackedMinutes),
                group: "timed",
                hint: "Apontamentos encerrados no período",
              },
            ].map((k) => (
              <button
                key={k.group}
                aria-pressed={view.cohort === k.group}
                onClick={() => pick({ cohort: k.group })}
              >
                <span>{k.title}</span>
                <strong>{k.value}</strong>
                <small>{k.hint}</small>
              </button>
            ))}
          </section>
          <div className="analytics-grid">
            <DeliveryTrend
              report={report}
              pick={pick}
              metric={view.metric}
              setMetric={(metric) => update({ metric })}
              personColors={colors}
            />
            <DeadlineRisk report={report} pick={pick} />
            <FunctionBottlenecks report={report} pick={pick} />
            <TimeAllocation report={report} pick={pick} />
            <QueueHeatmap report={report} pick={pick} />
            <PriorityPressure report={report} pick={pick} />
            <PeoplePerformance report={report} pick={pick} onOpen={onOpen} />
            <section className="analytics-panel analytics-cycle">
              <header>
                <div>
                  <h2>Conclusão e previsibilidade</h2>
                  <p>Do cadastro do card ao encerramento, em horas corridas.</p>
                </div>
              </header>
              <dl>
                {[
                  {
                    label: "Ciclo mediano",
                    value: hoursLabel(report.summary.medianCycleHours),
                    group: "completed",
                  },
                  { label: "Ciclo P90", value: hoursLabel(report.summary.p90CycleHours), group: "completed" },
                  {
                    label: "Dentro do prazo final",
                    value: report.summary.onTimeRate === null ? "Sem base" : report.summary.onTimeRate + "%",
                    group: "onTime",
                    note: report.summary.measuredDeadlines + " prazos históricos medidos",
                  },
                  {
                    label: "Avanços registrados",
                    value: report.summary.stageAdvances,
                    group: "advanced",
                    note: report.summary.advancedCards + " cards distintos",
                  },
                ].map((k) => (
                  <div key={k.label}>
                    <dt>{k.label}</dt>
                    <dd>
                      <button onClick={() => pick({ cohort: k.group })}>{k.value}</button>
                    </dd>
                    {k.note && <small>{k.note}</small>}
                  </div>
                ))}
              </dl>
            </section>
            <section className="analytics-panel analytics-attention">
              <header>
                <div>
                  <h2>{selected.length ? "Demandas do recorte" : "O que precisa de atenção"}</h2>
                  <p>
                    {selected.length
                      ? report.matchedCount + " cards que correspondem aos filtros"
                      : "Carteira atual com prazo próximo, atraso, retenção, folga negativa ou sem prazo."}
                  </p>
                </div>
              </header>
              <CardList
                key={search}
                cards={selected.length ? report.matchedCards : report.attention}
                onOpen={onOpen}
                empty="Nenhuma demanda nesta seleção."
              />
            </section>
          </div>
          <details className="analytics-quality">
            <summary>Critérios e cobertura dos dados</summary>
            <div>
              <p>
                A confirmação individual exige um avanço registrado e a conclusão da última etapa. Cada pessoa
                recebe uma entrega por card, mesmo após vários avanços. Reabrir o card suspende a confirmação.
              </p>
              <p>
                {report.quality.completedWithoutFinalEvidence} encerramentos sem conclusão final comprovada ·{" "}
                {report.quality.inferredVisitsExcluded} visitas inferidas ·{" "}
                {report.quality.openTimersExcluded} timers abertos na seleção.
              </p>
              <p>
                A permanência usa horas corridas. A folga é o tempo até o prazo final menos a duração prevista
                restante das etapas, ajustada pelo tempo já decorrido. Só há estimativa com previsões e
                entrada conhecidas.
              </p>
              <p>
                Os filtros recortam os cards dos painéis. Uma função restringe também as passagens, os timers
                identificáveis e a fila atual dessa função. O mapa e o termômetro mostram a carteira de agora.
              </p>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
