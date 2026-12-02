import { useId, useState, type PointerEvent } from "react";
import { chartColor, dayLabel, type ChartProps, type Filters, type TrendPerson } from "./analytics";

export function DeliveryTrend({
  report,
  pick,
  metric,
  setMetric,
  personColors,
}: ChartProps & {
  metric: string;
  setMetric: (value: string) => void;
  personColors: Map<string, number>;
}) {
  const description = useId();
  const [cursor, setCursor] = useState("");
  const dates = report.trend.map((d) => d.date);
  const col = metric === "closed" ? 0 : 1;
  const data = report.trendPeople.filter((p) => Object.values(p.days).some((v) => v[col] > 0));
  const index = Math.max(0, dates.includes(cursor) ? dates.indexOf(cursor) : dates.length - 1);
  const date = dates[index] ?? "";
  const width = 740,
    height = 214,
    left = 36,
    right = 15,
    top = 12,
    floor = 177;
  const max = data.reduce((peak, p) => Object.values(p.days).reduce((n, v) => Math.max(n, v[col]), peak), 1);
  const x = (i: number) =>
    dates.length === 1
      ? (width + left - right) / 2
      : left + ((width - left - right) * i) / Math.max(1, dates.length - 1);
  const y = (n: number) => floor - ((floor - top) * n) / max;
  const value = (person: TrendPerson, d: string) => person.days[d]?.[col] ?? 0;
  const color = (id: string) => chartColor(personColors.get(id) ?? 0);
  const selection = (person?: TrendPerson, d?: string) => {
    const filter: Partial<Filters> = { cohort: col === 0 ? "completed" : "confirmed" };
    if (d) filter.day = d;
    if (person && report.scope === "team") {
      if (col === 0) {
        filter.closer = person.id;
        filter.closerLabel = person.name;
      } else filter.person = person.id;
    }
    pick(filter);
  };
  const nearest = (event: PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>) => {
    const svg = event.currentTarget,
      transform = svg.getScreenCTM();
    if (!transform) return null;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse());
    const ix = Math.max(
      0,
      Math.min(
        dates.length - 1,
        Math.round(((point.x - left) / (width - left - right)) * (dates.length - 1)),
      ),
    );
    const d = dates[ix];
    if (!d) return null;
    const p = data.reduce<TrendPerson | undefined>(
      (best, item) =>
        !best || Math.abs(point.y - y(value(item, d))) < Math.abs(point.y - y(value(best, d))) ? item : best,
      undefined,
    );
    return { d, p: p && Math.abs(point.y - y(value(p, d))) <= 14 ? p : undefined };
  };
  const ticks = Array.from(new Set([0, Math.ceil(max / 2), max]));
  const labels = new Set(
    Array.from({ length: Math.min(6, dates.length) }, (_, i) =>
      Math.round((i * (dates.length - 1)) / Math.max(1, Math.min(6, dates.length) - 1)),
    ),
  );
  return (
    <section className="analytics-panel analytics-trend">
      <header>
        <div>
          <h2>Entregas ao longo do tempo</h2>
          <p>
            {col === 0
              ? report.scope === "team"
                ? "Um card por conclusão, na linha de quem entregou a etapa final."
                : "Conclusões dos cards com participação no fluxo selecionado."
              : "Uma entrega por pessoa e card, confirmada no dia da conclusão final."}
          </p>
        </div>
        <div className="chart-switch" role="group" aria-label="Métrica da evolução diária">
          <button aria-pressed={col === 1} onClick={() => setMetric("individual")}>
            Entregas individuais
          </button>
          <button aria-pressed={col === 0} onClick={() => setMetric("closed")}>
            Cards concluídos
          </button>
        </div>
      </header>
      {data.length ? (
        <>
          <div className="series-legend" aria-label="Linhas por colaborador">
            {data.map((p) => (
              <button key={p.id} onClick={() => selection(p)}>
                <i style={{ background: color(p.id) }} />
                {p.name}
              </button>
            ))}
          </div>
          <div className="analytics-svg-wrap">
            <svg
              viewBox={"0 0 " + width + " " + height}
              role="img"
              aria-labelledby={description}
              onPointerMove={(event) => {
                const result = nearest(event);
                if (result) setCursor(result.d);
              }}
              onClick={(event) => {
                const result = nearest(event);
                if (result) selection(result.p, result.d);
              }}
            >
              <title id={description}>
                Entregas diárias por colaborador. Os valores por dia também estão disponíveis nos controles
                abaixo.
              </title>
              {ticks.map((n) => (
                <g key={n}>
                  <line
                    x1={left}
                    x2={width - right}
                    y1={y(n)}
                    y2={y(n)}
                    stroke="var(--line)"
                    strokeDasharray="3 4"
                  />
                  <text x={left - 9} y={y(n) + 4} textAnchor="end">
                    {n}
                  </text>
                </g>
              ))}
              {dates.map(
                (d, i) =>
                  labels.has(i) && (
                    <text
                      key={d}
                      x={x(i)}
                      y={height - 10}
                      textAnchor={i === 0 ? "start" : i === dates.length - 1 ? "end" : "middle"}
                    >
                      {dayLabel(d)}
                    </text>
                  ),
              )}
              <line
                x1={x(index)}
                x2={x(index)}
                y1={top}
                y2={floor}
                stroke="var(--subtle)"
                strokeDasharray="2 4"
              />
              {data.map((p, line) => (
                <g key={p.id}>
                  <path
                    d={dates
                      .map((d, i) => (i ? "L" : "M") + x(i).toFixed(2) + " " + y(value(p, d)).toFixed(2))
                      .join(" ")}
                    fill="none"
                    stroke={color(p.id)}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    strokeDasharray={line % 3 === 1 ? "6 2" : line % 3 === 2 ? "2 2" : undefined}
                  />
                  <circle
                    cx={x(index)}
                    cy={y(value(p, date))}
                    r="4"
                    fill={color(p.id)}
                    stroke="var(--surface)"
                    strokeWidth="1.5"
                  />
                </g>
              ))}
            </svg>
          </div>
          <div className="trend-readout">
            <label>
              Dados de{" "}
              <select
                aria-label="Ler entregas do dia"
                value={date ?? ""}
                onChange={(e) => setCursor(e.target.value)}
              >
                {dates.map((d) => (
                  <option key={d} value={d}>
                    {dayLabel(d)}/{d.slice(0, 4)}
                  </option>
                ))}
              </select>
            </label>
            <button className="chart-link" onClick={() => selection(undefined, date)}>
              Filtrar dia
            </button>
          </div>
          <div className="trend-values">
            {data.map((p) => (
              <button key={p.id} onClick={() => selection(p, date)}>
                <i style={{ background: color(p.id) }} />
                <span>{p.name}</span>
                <b>{value(p, date)}</b>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="analytics-empty">Nenhuma entrega confirmada para esta métrica e seleção.</p>
      )}
    </section>
  );
}
