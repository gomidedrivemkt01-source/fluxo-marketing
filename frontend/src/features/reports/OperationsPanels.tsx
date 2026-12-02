import { useState } from "react";
import {
  duration,
  hoursLabel,
  paceLabels,
  priorityLabels,
  type ChartProps,
  type Filters,
  type Pace,
  type PrioritySignal,
  type ReportCard,
} from "./analytics";

export function QueueHeatmap({ report, pick }: ChartProps) {
  const [metric, setMetric] = useState<"stalled" | "count">("stalled");
  const cells = report.queue.heat;
  const functions = new Map(cells.map((cell) => [cell.functionId, cell.functionName]));
  const people = new Map(cells.map((cell) => [cell.personId, cell.personName]));
  const matrix = new Map(cells.map((cell) => [cell.functionId + "|" + cell.personId, cell]));
  const peak = Math.max(1, ...cells.map((c) => c[metric]));
  return (
    <section className="analytics-panel analytics-heat">
      <header>
        <div>
          <h2>Onde a fila está retida</h2>
          <p>
            {report.queue.stalled} de {report.summary.activeCards} cards ativos têm sinal de retenção agora.
          </p>
        </div>
        <div className="chart-switch" role="group" aria-label="Mapa de calor">
          <button aria-pressed={metric === "stalled"} onClick={() => setMetric("stalled")}>
            Retidos
          </button>
          <button aria-pressed={metric === "count"} onClick={() => setMetric("count")}>
            Todos os ativos
          </button>
        </div>
      </header>
      {cells.length ? (
        <div className="heat-scroll" role="region" aria-label="Fila por função e pessoa" tabIndex={0}>
          <table className="heat-table">
            <thead>
              <tr>
                <th scope="col">Função</th>
                {Array.from(people, ([id, name]) => (
                  <th scope="col" key={id}>
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from(functions, ([id, name]) => (
                <tr key={id}>
                  <th scope="row">
                    <button onClick={() => pick({ function: id, functionLabel: name })}>{name}</button>
                  </th>
                  {Array.from(people, ([who, person]) => {
                    const cell = matrix.get(id + "|" + who),
                      value = cell?.[metric] ?? 0;
                    const context: Partial<Filters> = {
                      function: id,
                      functionLabel: name,
                      cohort: metric === "stalled" ? "stalled" : "active",
                    };
                    if (report.canViewTeam) {
                      context.person = who === "unassigned" ? "team" : who;
                      context.unassigned = who === "unassigned" ? "true" : "";
                    }
                    const label =
                      name + " · " + person + " · " + value + (metric === "stalled" ? " retidos" : " ativos");
                    return (
                      <td key={who}>
                        <button
                          disabled={!value}
                          aria-label={label}
                          title={
                            label +
                            (cell
                              ? " · " +
                                cell.overdue +
                                " em atraso · permanência mediana " +
                                hoursLabel(cell.medianAgeHours)
                              : "")
                          }
                          data-heat={value ? Math.max(1, Math.ceil((value / peak) * 4)) : 0}
                          onClick={() => pick(context)}
                        >
                          {value}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="analytics-empty">Nenhum card ativo nesta seleção.</p>
      )}
      <footer>
        Retenção considera bloqueio registrado, prazo da etapa vencido ou permanência acima do SLA. Sem SLA,
        usamos o P90 da função com pelo menos oito saídas nos últimos 90 dias.
      </footer>
    </section>
  );
}

export function PriorityPressure({ report, pick }: ChartProps) {
  return (
    <section className="analytics-panel analytics-priorities">
      <header>
        <div>
          <h2>Mudanças de prioridade</h2>
          <p>Cards distintos no período selecionado</p>
        </div>
      </header>
      <div className="priority-counts">
        {(Object.keys(priorityLabels) as PrioritySignal[]).map((key) => (
          <button key={key} onClick={() => pick({ priority: key })}>
            <span>{priorityLabels[key]}</span>
            <b>{report.priorities[key]}</b>
          </button>
        ))}
      </div>
      <footer>
        “Passaram à frente” exige um avanço registrado enquanto um card de prioridade menor, já na fila da
        mesma pessoa, ainda aguardava. Um card pode aparecer em mais de um grupo.
      </footer>
    </section>
  );
}

export function PeoplePerformance({ report, pick, onOpen }: ChartProps & { onOpen: (id: string) => void }) {
  const [limit, setLimit] = useState(20);
  const selectPerson = (id: string): Partial<Filters> => (report.canViewTeam ? { person: id } : {});
  const indicators = [
    ["Confirmadas", "confirmedDeliveries", "confirmed"],
    ["Aguardando fim", "awaitingFinal", "awaiting"],
    ["Avanços", "stageAdvances", "advanced"],
    ["Ativas", "activeCards", "active"],
    ["Em atraso", "overdueCards", "overdue"],
    ["Tempo", "trackedMinutes", "timed"],
  ] as const;
  const comparisons = [...report.paceDetails].sort(
    (a, b) => Number(b.state === "above") - Number(a.state === "above") || b.minutes - a.minutes,
  );
  return (
    <section className="analytics-panel analytics-people">
      <header>
        <div>
          <h2>{report.scope === "team" ? "Mapa de performance da equipe" : "Sua participação"}</h2>
          <p>Avanços, fila atual e esforço registrado em demandas comparáveis.</p>
        </div>
      </header>
      {report.people.length ? (
        <div className="analytics-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Pessoa</th>
                {indicators.map(([label]) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.people.map((p) => (
                <tr key={p.profileId}>
                  <td>
                    {report.canViewTeam ? (
                      <button onClick={() => pick(selectPerson(p.profileId))}>{p.name}</button>
                    ) : (
                      <strong>{p.name}</strong>
                    )}
                  </td>
                  {indicators.map(([label, field, group]) => (
                    <td key={field} data-label={label}>
                      <button
                        className="metric-link"
                        onClick={() =>
                          pick({
                            ...selectPerson(p.profileId),
                            ...(group === "overdue" ? { risk: "overdue" } : { cohort: group }),
                          })
                        }
                      >
                        {field === "trackedMinutes" ? duration(p[field]) : p[field]}
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="analytics-empty">Nenhum apontamento, avanço ou card ativo nesta seleção.</p>
      )}
      {!!report.people.length && (
        <div className="pace-map">
          <h3>Tempo por card frente à média pessoal</h3>
          <p>
            Cards concluídos no período e carteira atual. Compare o tempo lançado com outros cards da mesma
            pessoa, categoria e funções.
          </p>
          <div className="pace-legend">
            {(Object.keys(paceLabels) as Pace[]).map((s) => (
              <button key={s} onClick={() => pick({ pace: s })}>
                <i className={"pace-" + s} />
                {paceLabels[s]}
              </button>
            ))}
          </div>
          {report.people.map((p) => (
            <div className="pace-person" key={p.profileId}>
              <strong>{p.name}</strong>
              <div className="pace-strip">
                {(Object.keys(paceLabels) as Pace[])
                  .filter((s) => p.pace[s] > 0)
                  .map((s) => (
                    <button
                      key={s}
                      className={"pace-" + s}
                      style={{ flex: p.pace[s] }}
                      title={p.name + " · " + paceLabels[s] + ": " + p.pace[s]}
                      aria-label={p.name + " · " + paceLabels[s] + " · " + p.pace[s]}
                      onClick={() => pick({ ...selectPerson(p.profileId), pace: s })}
                    >
                      {p.pace[s]}
                    </button>
                  ))}
              </div>
            </div>
          ))}
          <details className="pace-details">
            <summary>Comparar tempos por demanda ({comparisons.length})</summary>
            {comparisons.slice(0, limit).map((c) => (
              <button
                className="pace-detail"
                key={c.cardId + c.personId}
                disabled={!c.canOpen}
                onClick={() => onOpen(c.cardId)}
              >
                <span>
                  <strong>{c.title}</strong>
                  <small>
                    {c.name} · {c.finished ? "Concluída" : "Ativa"} · {paceLabels[c.state]}
                  </small>
                </span>
                <span>
                  {duration(c.minutes)}
                  <small>
                    {c.referenceMinutes === null
                      ? "Base em formação"
                      : "Média " + duration(c.referenceMinutes)}{" "}
                    · {c.sample} anteriores
                  </small>
                </span>
              </button>
            ))}
            {limit < comparisons.length && (
              <button className="chart-link" onClick={() => setLimit(limit + 30)}>
                Mostrar mais comparações
              </button>
            )}
          </details>
        </div>
      )}
      <footer>
        A referência exige oito outros cards concluídos nos 90 dias anteriores. Destacamos tempos a partir de
        1,5× a média e até ⅔ da média. A faixa abaixo da média só vale após a conclusão.
      </footer>
    </section>
  );
}

export function CardList({
  cards,
  onOpen,
  empty,
}: {
  cards: ReportCard[];
  onOpen: (id: string) => void;
  empty: string;
}) {
  const [limit, setLimit] = useState(20);
  if (!cards.length) return <p className="analytics-empty">{empty}</p>;
  return (
    <>
      <div className="analytics-attention-list">
        {cards.slice(0, limit).map((c) => (
          <button key={c.id} disabled={!c.canOpen} onClick={() => onOpen(c.id)}>
            <span>
              <strong title={c.title}>{c.title}</strong>
              <small>{[c.publicId, c.companyName, c.functionName].filter(Boolean).join(" · ")}</small>
            </span>
            <b className={c.risk === "overdue" ? "analytics-late" : ""}>
              {c.reason ?? (c.risk === "later" ? "Dentro do prazo" : "")}
            </b>
            <span className="time-remaining">
              <strong>
                {c.dueHours === null
                  ? c.deadlineAt
                    ? new Date(c.deadlineAt).toLocaleDateString("pt-BR")
                    : "Sem prazo"
                  : hoursLabel(Math.abs(c.dueHours)) + (c.dueHours < 0 ? " de atraso" : " restantes")}
              </strong>
              {c.slackHours !== null && <small>Folga {hoursLabel(c.slackHours)}</small>}
            </span>
          </button>
        ))}
      </div>
      {limit < cards.length && (
        <button className="list-more" onClick={() => setLimit(limit + 30)}>
          Mostrar mais ({cards.length - limit})
        </button>
      )}
    </>
  );
}
