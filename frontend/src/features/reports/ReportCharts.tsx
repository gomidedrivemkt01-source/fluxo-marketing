import { useState } from "react";
import { chartColor, duration, hoursLabel, riskLabels, type ChartProps } from "./analytics";

export function DeadlineRisk({ report, pick }: ChartProps) {
  const labels = riskLabels(report.warningDays),
    total = report.summary.activeCards;
  return (
    <section className="analytics-panel analytics-risk">
      <header>
        <div>
          <h2>Temperatura das demandas</h2>
          <p>Carteira ativa agora</p>
        </div>
      </header>
      <div className="risk-total">
        <button onClick={() => pick({ cohort: "active" })}>
          <b>{total}</b> cards ativos
        </button>
        <div className="thermal-strip">
          {report.deadlineRisk
            .filter((b) => b.count > 0)
            .map((b) => (
              <button
                key={b.id}
                className={"band-" + b.id}
                style={{ flex: b.count }}
                aria-label={labels[b.id] + " · " + b.count}
                onClick={() => pick({ risk: b.id })}
              />
            ))}
        </div>
      </div>
      <div className="risk-stats">
        {report.deadlineRisk.map((b) => (
          <button key={b.id} onClick={() => pick({ risk: b.id })}>
            <i className={"band-" + b.id} />
            <span>{labels[b.id]}</span>
            <b>{b.count}</b>
          </button>
        ))}
      </div>
      <footer>
        <button className="chart-link" onClick={() => pick({ cohort: "noSlack" })}>
          {report.queue.noSlack} sem folga estimada
        </button>
        <span> · {report.queue.measuredSlack} com previsão calculável</span>
      </footer>
    </section>
  );
}

export function FunctionBottlenecks({ report, pick }: ChartProps) {
  const [mode, setMode] = useState("dwell");
  const rows = [...report.stages].sort((a, b) =>
    mode === "timer" ? b.trackedMinutes - a.trackedMinutes : (b.p90Hours ?? -1) - (a.p90Hours ?? -1),
  );
  const max = Math.max(
    1,
    ...rows.map((row) => (mode === "timer" ? row.trackedMinutes : (row.p90Hours ?? 0))),
  );
  return (
    <section className="analytics-panel analytics-bottlenecks">
      <header>
        <div>
          <h2>Onde o fluxo leva mais tempo</h2>
          <p>Etapas de diferentes workflows agrupadas pela função responsável.</p>
        </div>
        <div className="chart-switch" role="group" aria-label="Tempo por função">
          <button aria-pressed={mode === "dwell"} onClick={() => setMode("dwell")}>
            Permanência
          </button>
          <button aria-pressed={mode === "timer"} onClick={() => setMode("timer")}>
            Timer
          </button>
        </div>
      </header>
      {rows.length ? (
        <>
          {mode === "dwell" && (
            <div className="analytics-chart-legend">
              <span>
                <i className="chart-cards" />
                Mediana
              </span>
              <span>
                <i className="chart-range" />
                P90
              </span>
            </div>
          )}
          <div className="bottleneck-list">
            {rows.map((row) => (
              <button key={row.id} onClick={() => pick({ function: row.id, functionLabel: row.name })}>
                <span className="bottleneck-copy">
                  <strong>
                    {row.name}
                    <small>
                      {row.completedVisits} saídas · {row.workflowCount} fluxos
                    </small>
                  </strong>
                  <span>
                    {mode === "timer" ? duration(row.trackedMinutes) : hoursLabel(row.medianHours)}
                    <small>{mode === "timer" ? "registrados" : "P90 " + hoursLabel(row.p90Hours)}</small>
                  </span>
                </span>
                <span className="bottleneck-track">
                  {mode === "dwell" && (
                    <i className="range" style={{ width: ((row.p90Hours ?? 0) / max) * 100 + "%" }} />
                  )}
                  <i
                    className="median"
                    style={{
                      width:
                        ((mode === "timer" ? row.trackedMinutes : (row.medianHours ?? 0)) / max) * 100 + "%",
                    }}
                  />
                </span>
                <small className="bottleneck-detail">
                  {mode === "dwell" && row.completedVisits > 0 && hoursLabel(row.totalHours) + " acumuladas · "}
                  {row.returns} retornos ·{" "}
                  {row.slaRate === null ? "Sem SLA medido" : row.slaRate + "% dentro do SLA"}
                </small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="analytics-empty">Sem saídas ou apontamentos para as funções desta seleção.</p>
      )}
      <footer>
        {mode === "timer"
          ? "Atribuímos o apontamento quando o histórico identifica uma única função durante o intervalo. Os demais ficam em “Sem função identificada”."
          : "Mediana e P90 usam as durações individuais de todas as saídas registradas. No P90, 90% das passagens duraram até o valor indicado."}
      </footer>
    </section>
  );
}

function slicePath(start: number, share: number) {
  const point = (fraction: number, radius: number) => {
    const angle = fraction * Math.PI * 2 - Math.PI / 2;
    return 70 + radius * Math.cos(angle) + " " + (70 + radius * Math.sin(angle));
  };
  // Two arcs also represent a full circle when a selection contains one category.
  const mid = start + share / 2,
    end = start + share;
  return (
    "M " +
    point(start, 62) +
    " A 62 62 0 0 1 " +
    point(mid, 62) +
    " A 62 62 0 0 1 " +
    point(end, 62) +
    " L " +
    point(end, 45) +
    " A 45 45 0 0 0 " +
    point(mid, 45) +
    " A 45 45 0 0 0 " +
    point(start, 45) +
    " Z"
  );
}

export function TimeAllocation({ report, pick }: ChartProps) {
  const rows = report.timeAllocation.filter((r) => r.minutes > 0),
    total = rows.reduce((sum, r) => sum + r.minutes, 0);
  let offset = 0;
  return (
    <section className="analytics-panel analytics-time">
      <header>
        <div>
          <h2>Como o tempo foi distribuído</h2>
          <p>Selecione uma categoria para explorar os demais gráficos.</p>
        </div>
      </header>
      {total > 0 ? (
        <div className="time-allocation">
          <div className="time-donut">
            <svg viewBox="0 0 140 140" role="group" aria-label="Distribuição de tempo por categoria">
              {rows.map((r) => {
                const share = (r.minutes / total) * 100,
                  start = offset;
                offset += share;
                const choose = () => pick({ category: r.id, categoryLabel: r.label });
                return (
                  <path
                    key={r.id}
                    d={slicePath(start / 100, share / 100)}
                    fill={chartColor(r.colorIndex)}
                    role="button"
                    tabIndex={0}
                    aria-label={r.label + " · " + duration(r.minutes)}
                    onClick={choose}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        choose();
                      }
                    }}
                  >
                    <title>
                      {r.label} · {duration(r.minutes)} · {Math.round(share)}%
                    </title>
                  </path>
                );
              })}
            </svg>
            <span>
              <strong>{duration(total)}</strong>
              <small>tempo registrado</small>
            </span>
          </div>
          <div className="time-allocation-legend">
            {rows.map((r) => (
              <button key={r.id} onClick={() => pick({ category: r.id, categoryLabel: r.label })}>
                <i style={{ background: chartColor(r.colorIndex) }} />
                <span>{r.label}</span>
                <strong>{duration(r.minutes)}</strong>
                <small>{Math.round((r.minutes / total) * 100)}%</small>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="analytics-empty">Nenhum tempo encerrado para esta seleção.</p>
      )}
      <footer>
        O período usa a data de encerramento de cada apontamento. Timers simultâneos somam o tempo lançado em
        cada card.
      </footer>
    </section>
  );
}
