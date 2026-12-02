import { useState } from "react";
import { InterfaceIcon } from "../../components/InterfaceIcon";
import { minuteLabel, type PersonalPerformance } from "./performance";

type Band = keyof PersonalPerformance["temperature"]["counts"];
export function PersonalThermometer({
  data,
  onOpen,
}: {
  data: PersonalPerformance["temperature"];
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Band | null>(null);
  const [limit, setLimit] = useState(6);
  const labels: Record<Band, string> = {
    overdue: "Em atraso",
    dueSoon: "Prazo próximo",
    later: "Prazo mais distante",
    undated: "Sem prazo",
  };
  const bands: Band[] = ["overdue", "dueSoon", "later", "undated"];
  const { counts, total, warningDays } = data;
  const level = counts.overdue
    ? "overdue"
    : counts.dueSoon
      ? "dueSoon"
      : counts.undated
        ? "undated"
        : "later";
  const next = data.cards.find((c) => c.band === level);
  const hint: Record<Band, string> = {
    overdue: "Revise os cards vencidos e combine o próximo avanço.",
    dueSoon: "Confira a próxima entrega e o tempo que resta até o prazo.",
    undated: "Defina prazos para conseguir acompanhar a urgência.",
    later: "Os prazos conhecidos estão fora da janela de alerta.",
  };
  const caption: Record<Band, string> = {
    overdue: "Prazos vencidos",
    dueSoon: "Entregas próximas",
    undated: "Prazos a definir",
    later: "Prazos em dia",
  };
  const rows = data.cards.filter((c) => !filter || c.band === filter);
  const choose = (band: Band) => {
    setFilter(filter === band ? null : band);
    setLimit(6);
  };
  return (
    <section className="performance-panel personal-thermometer">
      <header>
        <div>
          <h2>Termômetro da minha carteira</h2>
          <p>
            Seus {total} cards ativos agora · alerta a menos de {warningDays} dias da entrega.
          </p>
        </div>
        <span className={"temperature-status tone-" + level}>
          {total ? caption[level] : "Carteira vazia"}
        </span>
      </header>
      {total > 0 && (
        <>
          <div className="personal-meter">
            {bands
              .filter((b) => counts[b] > 0)
              .map((b) => (
                <button
                  key={b}
                  className={"band-" + b}
                  style={{ flex: counts[b] }}
                  aria-label={labels[b] + " · " + counts[b]}
                  onClick={() => choose(b)}
                />
              ))}
          </div>
          <div className="meter-legend">
            {bands.map((b) => (
              <button key={b} aria-pressed={filter === b} onClick={() => choose(b)}>
                <i className={"band-" + b} />
                {labels[b]}
                <b>{counts[b]}</b>
              </button>
            ))}
          </div>
          <div className="meter-next">
            <span>{hint[level]}</span>
            {next && (
              <button onClick={() => onOpen(next.id)}>
                <strong>{next.title}</strong>
                <InterfaceIcon name="arrow" />
              </button>
            )}
          </div>
          {filter && (
            <div className="meter-cards">
              {rows.length ? (
                rows.slice(0, limit).map((c) => (
                  <button key={c.id} onClick={() => onOpen(c.id)}>
                    <strong>{c.title}</strong>
                    <small>
                      {c.deadlineAt ? new Date(c.deadlineAt).toLocaleDateString("pt-BR") : "Sem prazo"}
                    </small>
                  </button>
                ))
              ) : (
                <p>Nenhum card nesta faixa.</p>
              )}
              {limit < rows.length && <button onClick={() => setLimit(limit + 10)}>Mostrar mais</button>}
            </div>
          )}
        </>
      )}
    </section>
  );
}

const tracks = [
  { key: "recordedMinutes", name: "Tempo lançado", format: minuteLabel },
  { key: "timerStarts", name: "Timers iniciados", format: String },
  { key: "stageAdvances", name: "Avanços de etapa", format: String },
  { key: "deliveredCards", name: "Cards entregues", format: String },
  { key: "returns", name: "Retornos", format: String },
] as const;

export function PersonalJournal({
  report,
  day,
  select,
  onOpen,
}: {
  report: PersonalPerformance;
  day: string;
  select: (day: string) => void;
  onOpen: (id: string) => void;
}) {
  const activity = report.cadence.filter((e) => e.date === day).sort((a, b) => a.at.localeCompare(b.at));
  const [limit, setLimit] = useState(10);
  const formatter = new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
  return (
    <div className="personal-journal">
      <div className="journal-scroll" tabIndex={0} role="region" aria-label="Diário de métricas por dia">
        <table>
          <caption>Diário de entregas</caption>
          <thead>
            <tr>
              <th scope="col">Métrica</th>
              {report.days.map((d) => (
                <th scope="col" key={d.date}>
                  <button aria-pressed={day === d.date} onClick={() => select(d.date)}>
                    {formatter.format(new Date(d.date + "T12:00:00"))}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tracks.map((t) => {
              const peak = Math.max(1, ...report.days.map((d) => d[t.key]));
              return (
                <tr key={t.key}>
                  <th scope="row">{t.name}</th>
                  {report.days.map((d) => (
                    <td key={d.date}>
                      <button
                        data-mark={d[t.key] === 0 ? "empty" : d[t.key] >= peak * 0.67 ? "high" : "low"}
                        aria-label={d.date + " · " + t.name + " · " + t.format(d[t.key])}
                        aria-pressed={day === d.date}
                        onClick={() => select(d.date)}
                      >
                        <i />
                        {t.format(d[t.key])}
                      </button>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="journal-events">
        <h3>
          Movimentos de {day.slice(8, 10)}/{day.slice(5, 7)}
        </h3>
        {activity.length ? (
          activity.slice(0, limit).map((e, i) => (
            <button key={e.id + e.at + i} disabled={!e.canOpen} onClick={() => onOpen(e.id)}>
              <i className={e.kind} />
              <time>
                {new Intl.DateTimeFormat("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                  timeZone: report.timezone,
                }).format(new Date(e.at))}
              </time>
              <span>
                <strong>{e.title}</strong>
                <small>
                  {e.kind === "advance" ? "Etapa entregue" : "Retorno"} · {e.stageName}
                </small>
              </span>
              <InterfaceIcon name="arrow" />
            </button>
          ))
        ) : (
          <p>Nenhum avanço ou retorno registrado neste dia.</p>
        )}
        {limit < activity.length && <button onClick={() => setLimit(limit + 20)}>Ver mais movimentos</button>}
      </div>
    </div>
  );
}
