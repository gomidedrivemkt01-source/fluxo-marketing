import { type CSSProperties, useEffect, useId, useMemo, useRef, useState } from "react";
import { useViewState } from "../features/focus/viewState";
import { demandCategoryOptions, matchesDemandCategory } from "../features/focus/categoryFilter";
import { dayKey } from "../features/overview/overview";
import {
  deliveryLabels,
  deliveryTone,
  nextClockTick,
  type CalendarCard,
  type DeliveryTone,
} from "../features/calendar/delivery";
import { useCalendarCards } from "../features/calendar/useCalendarCards";
import { ganttRows } from "../features/calendar/gantt";
import "../features/calendar/calendar.css";
import calendarIcon from "../assets/navigation/calendar.svg";
import listViewIcon from "../assets/views/list.svg";
import ganttViewIcon from "../assets/views/gantt.svg";
import type { Category, Company, Person } from "../WorkspaceApp";

const statusNames: Record<string, string> = {
  WAITING_EXECUTION: "Aguardando execução",
  IN_PROGRESS: "Em andamento",
  WAITING_INFORMATION: "Aguardando informação",
  WAITING_APPROVAL: "Aguardando aprovação",
  BLOCKED: "Bloqueada",
  SCHEDULED: "Agendada",
  COMPLETED: "Concluída",
};
const priorityNames: Record<string, string> = {
  LOW: "Baixa",
  NORMAL: "Normal",
  HIGH: "Alta",
  URGENT: "Urgente",
};

function ThemeIcon({ src, className }: { src: string; className: string }) {
  return (
    <span
      className={className}
      style={{ "--icon-source": `url("${src}")` } as CSSProperties}
      aria-hidden="true"
    />
  );
}

function AvatarView({ name, url }: { name: string; url?: string | null }) {
  return (
    <span className="avatar avatar-normal">
      {url ? (
        <img src={url} alt="" loading="lazy" decoding="async" />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </span>
  );
}

type CalendarMode = "month" | "agenda" | "gantt";
const calendarModes: CalendarMode[] = ["month", "agenda", "gantt"];

function calendarDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function CalendarEvent({
  card,
  tone,
  time,
  onOpen,
}: {
  card: CalendarCard;
  tone: DeliveryTone;
  time?: string;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      className="calendar-event"
      data-delivery={tone}
      onClick={() => onOpen(card.id)}
      title={card.title + " · " + deliveryLabels[tone]}
    >
      <i aria-hidden="true" />
      <span>
        <strong>{card.title}</strong>
        <small>
          {time && time + " · "}
          {card.companyName ?? "Sem empresa"}
        </small>
        <span className="calendar-delivery-label">{deliveryLabels[tone]}</span>
      </span>
    </button>
  );
}

function CalendarGantt({
  days,
  cards,
  todayKey,
  timeZone,
  now,
  time,
  onOpen,
}: {
  days: Date[];
  cards: CalendarCard[];
  todayKey: string;
  timeZone: string;
  now: number;
  time: (card: CalendarCard) => string | undefined;
  onOpen: (id: string) => void;
}) {
  const dayKeys = useMemo(() => days.map(calendarDateKey), [days]);
  const rows = useMemo(() => ganttRows(cards, dayKeys, timeZone), [cards, dayKeys, timeZone]);
  const weekday = new Intl.DateTimeFormat("pt-BR", { weekday: "narrow" });
  const dayClass = (date: Date, key: string) =>
    `${date.getDay() === 0 || date.getDay() === 6 ? " weekend" : ""}${key === todayKey ? " today" : ""}`;
  return (
    <div className="calendar-gantt-scroll">
      <div className="calendar-gantt" style={{ "--gantt-days": days.length } as CSSProperties}>
        <div className="calendar-gantt-head">
          <span className="calendar-gantt-label">Material</span>
          <div className="calendar-gantt-track">
            {days.map((date, index) => (
              <span className={"calendar-gantt-day" + dayClass(date, dayKeys[index]!)} key={index}>
                <strong>{date.getDate()}</strong>
                <small>{weekday.format(date)}</small>
              </span>
            ))}
          </div>
        </div>
        {rows.length ? (
          rows.map(({ card, from, to, clipped }) => {
            const tone = deliveryTone(card, now);
            const due = time(card);
            return (
              <div className="calendar-gantt-row" key={card.id}>
                <button
                  type="button"
                  className="calendar-gantt-label"
                  onClick={() => onOpen(card.id)}
                >
                  <strong>{card.title}</strong>
                  <small>
                    {card.companyName ?? "Sem empresa"} · {card.assigneeName ?? "Sem responsável"}
                  </small>
                </button>
                <div className="calendar-gantt-track">
                  {days.map((date, index) => (
                    <span
                      className={"calendar-gantt-cell" + dayClass(date, dayKeys[index]!)}
                      key={index}
                      style={{ gridColumn: index + 1 }}
                      aria-hidden="true"
                    />
                  ))}
                  <button
                    type="button"
                    className={`calendar-gantt-bar${clipped ? " clipped" : ""}`}
                    data-delivery={tone}
                    style={{ gridColumn: `${from + 1} / ${to + 2}` }}
                    onClick={() => onOpen(card.id)}
                    title={`${card.title} · ${deliveryLabels[tone]}${due ? " · prazo " + due : ""}`}
                  >
                    <span>{deliveryLabels[tone]}</span>
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <p className="calendar-day-empty calendar-gantt-empty">
            Nenhuma demanda com prazo neste mês.
          </p>
        )}
      </div>
    </div>
  );
}

export default function CalendarPage({
  profileId,
  timeZone: profileZone,
  covered,
  companies,
  categories,
  people,
  onOpen,
}: {
  profileId: string;
  timeZone: string;
  covered: boolean;
  companies: Company[];
  categories: Category[];
  people: Person[];
  onOpen: (id: string) => void;
}) {
  const [mode, setMode] = useState<CalendarMode>(() => {
    const saved = window.localStorage.getItem("fluxo.calendar-mode");
    return calendarModes.find((item) => item === saved) ?? "month";
  });
  const [now, setNow] = useState(Date.now);
  const timeFormat = useMemo(() => {
    const options = { hour: "2-digit", minute: "2-digit" } as const;
    try {
      return new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: profileZone });
    } catch {
      return new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: "America/Sao_Paulo" });
    }
  }, [profileZone]);
  const timeZone = timeFormat.resolvedOptions().timeZone;
  const todayKey = dayKey(new Date(now), timeZone);
  const today = new Date(todayKey + "T12:00:00");
  const [filters, setFilters] = useViewState(profileId, "calendar", {
    month: new Date(today.getFullYear(), today.getMonth(), 1).getTime(),
    query: "",
    company: "ALL",
    category: "ALL",
    assignee: "ALL",
    status: "ALL",
    priority: "ALL",
  });
  const cursor = new Date(filters.month);
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const leadingDays = (firstDay.getDay() + 6) % 7;
  const cellCount = leadingDays + lastDay.getDate() > 35 ? 42 : 35;
  const gridDays = Array.from(
    { length: cellCount },
    (_, i) => new Date(year, month, 1 - leadingDays + i),
  );
  const gridEnd = new Date(year, month, 1 - leadingDays + cellCount);
  const {
    cards: demands,
    loading,
    error,
    retry,
  } = useCalendarCards(
    calendarDateKey(new Date(year, month, 1 - leadingDays)),
    calendarDateKey(gridEnd),
    covered,
  );
  const monthDays = gridDays.filter((date) => date.getMonth() === month);
  const avatarUrls = useMemo(
    () => new Map(people.map((person) => [person.id, person.avatarUrl])),
    [people],
  );
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const handle = window.setTimeout(
      refresh,
      Math.max(1, nextClockTick(demands, now) - Date.now()),
    );
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(handle);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [demands, now]);
  const { query, company, category, assignee, status, priority } = filters;
  const setCursor = (value: Date | ((date: Date) => Date)) =>
    setFilters((current) => ({
      ...current,
      month: (typeof value === "function" ? value(new Date(current.month)) : value).getTime(),
    }));
  const setQuery = (query: string) => setFilters((current) => ({ ...current, query }));
  const setCompany = (company: string) => setFilters((current) => ({ ...current, company }));
  const setCategory = (category: string) => setFilters((current) => ({ ...current, category }));
  const setAssignee = (assignee: string) => setFilters((current) => ({ ...current, assignee }));
  const setStatus = (status: string) => setFilters((current) => ({ ...current, status }));
  const setPriority = (priority: string) => setFilters((current) => ({ ...current, priority }));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const filtersRef = useRef<HTMLDivElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const categoryOptions = useMemo(() => demandCategoryOptions(categories, demands), [categories, demands]);
  const filtered = useMemo(
    () =>
      demands.filter((demand) => {
        const needle = query.trim().toLocaleLowerCase("pt-BR");
        const matchesCompany =
          company === "ALL" ||
          (company === "UNASSIGNED"
            ? !demand.primaryCompanyId
            : demand.primaryCompanyId === company);
        const matchesAssignee =
          assignee === "ALL" ||
          (assignee === "UNASSIGNED" ? !demand.assigneeId : demand.assigneeId === assignee);
        const matchesText =
          !needle ||
          `${demand.publicId} ${demand.title} ${demand.companyName ?? ""} ${demand.assigneeName ?? ""} ${demand.categoryName ?? ""}`
            .toLocaleLowerCase("pt-BR")
            .includes(needle);
        return (
          matchesCompany &&
          matchesDemandCategory(demand.categoryId, category) &&
          matchesAssignee &&
          (status === "ALL" ||
            (status === "OPEN" ? demand.status !== "COMPLETED" : demand.status === status)) &&
          (priority === "ALL" || demand.priority === priority) &&
          matchesText
        );
      }),
    [demands, query, company, category, assignee, status, priority],
  );
  const monthPrefix = calendarDateKey(firstDay).slice(0, 7);
  const { byDay, undated, finished, scheduledCount } = useMemo(() => {
    const byDay = new Map<string, CalendarCard[]>();
    const undated: CalendarCard[] = [];
    let finished = 0;
    let scheduledCount = 0;
    for (const card of filtered) {
      if (!card.deadlineAt) {
        undated.push(card);
        continue;
      }
      const key = dayKey(new Date(card.deadlineAt), timeZone);
      const group = byDay.get(key);
      if (group) group.push(card);
      else byDay.set(key, [card]);
      if (key.startsWith(monthPrefix)) {
        scheduledCount++;
        if (card.status === "COMPLETED") finished++;
      }
    }
    return { byDay, undated, finished, scheduledCount };
  }, [filtered, monthPrefix, timeZone]);
  const rawTitle = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(cursor);
  const title = `${rawTitle.charAt(0).toLocaleUpperCase("pt-BR")}${rawTitle.slice(1)}`;
  useEffect(() => {
    window.localStorage.setItem("fluxo.calendar-mode", mode);
  }, [mode]);
  useEffect(() => {
    if (!filtersOpen) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !filtersRef.current?.contains(event.target))
        setFiltersOpen(false);
    }
    function dismissEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setFiltersOpen(false);
        filtersButtonRef.current?.focus();
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [filtersOpen]);
  function moveMonth(amount: number) {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  }
  function clearFilters() {
    setQuery("");
    setCompany("ALL");
    setCategory("ALL");
    setAssignee("ALL");
    setStatus("ALL");
    setPriority("ALL");
  }
  function closeFilters() {
    setFiltersOpen(false);
    filtersButtonRef.current?.focus();
  }
  const time = (card: CalendarCard) =>
    card.deadlineAt ? timeFormat.format(new Date(card.deadlineAt)) : undefined;
  const activeFilters =
    Number(Boolean(query.trim())) +
    Number(company !== "ALL") +
    Number(category !== "ALL") +
    Number(assignee !== "ALL") +
    Number(status !== "ALL") +
    Number(priority !== "ALL");
  return (
    <section className="calendar-workspace">
      <header className="calendar-toolbar">
        <div className="calendar-heading">
          <h2>{title}</h2>
          <p aria-live="polite">
            {loading
              ? "Carregando agenda…"
              : !error && (
                  <>
                    {scheduledCount} {scheduledCount === 1 ? "demanda no mês" : "demandas no mês"} ·{" "}
                    {finished} {finished === 1 ? "concluída" : "concluídas"} ·{" "}
                    {scheduledCount - finished} em aberto
                  </>
                )}
          </p>
        </div>
        <div className="calendar-toolbar-actions">
          <div
            className="calendar-mode-switch"
            role="group"
            aria-label="Visualização do calendário"
          >
            <button
              className={mode === "month" ? "active" : ""}
              aria-pressed={mode === "month"}
              onClick={() => setMode("month")}
            >
              <ThemeIcon src={calendarIcon} className="view-icon" />
              Mês
            </button>
            <button
              className={mode === "agenda" ? "active" : ""}
              aria-pressed={mode === "agenda"}
              onClick={() => setMode("agenda")}
            >
              <ThemeIcon src={listViewIcon} className="view-icon" />
              Agenda por dia
            </button>
            <button
              className={mode === "gantt" ? "active" : ""}
              aria-pressed={mode === "gantt"}
              onClick={() => setMode("gantt")}
            >
              <ThemeIcon src={ganttViewIcon} className="view-icon" />
              Gantt
            </button>
          </div>
          <div className="calendar-navigation">
            <button onClick={() => moveMonth(-1)} aria-label="Mês anterior">
              ‹
            </button>
            <button
              onClick={() => {
                setCursor(new Date(today.getFullYear(), today.getMonth(), 1));
              }}
            >
              Hoje
            </button>
            <button onClick={() => moveMonth(1)} aria-label="Próximo mês">
              ›
            </button>
          </div>
          <div
            className="calendar-filter-control"
            ref={filtersRef}
            onBlur={(event) => {
              if (
                event.relatedTarget instanceof Node &&
                !event.currentTarget.contains(event.relatedTarget)
              )
                setFiltersOpen(false);
            }}
          >
            <button
              className={`calendar-filter-toggle${filtersOpen || activeFilters ? " active" : ""}`}
              type="button"
              ref={filtersButtonRef}
              aria-expanded={filtersOpen}
              aria-controls={filtersId}
              aria-haspopup="dialog"
              aria-label={`Filtros do calendário${activeFilters ? `, ${activeFilters} ativos` : ""}`}
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 3h18l-7.23 10.6v4.35l-3.54 2.75V13.6Z" />
              </svg>
              <span>Filtros</span>
              {activeFilters > 0 && <b aria-hidden="true">{activeFilters}</b>}
            </button>
            {filtersOpen && (
              <div
                id={filtersId}
                className="calendar-filter-popover"
                role="dialog"
                aria-labelledby={`${filtersId}-title`}
              >
                <header>
                  <strong id={`${filtersId}-title`}>Filtrar calendário</strong>
                  <button type="button" onClick={closeFilters} aria-label="Fechar filtros">
                    ×
                  </button>
                </header>
                <div className="calendar-filters">
                  <label className="calendar-search">
                    <span>Buscar</span>
                    <input
                      autoFocus
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Demanda, código, empresa ou pessoa"
                    />
                  </label>
                  <label className="calendar-category">
                    <span>Categoria</span>
                    <select
                      aria-label="Categoria"
                      value={category}
                      onChange={(event) => setCategory(event.target.value)}
                    >
                      <option value="ALL">Todas as categorias</option>
                      <option value="UNASSIGNED">Sem categoria</option>
                      {categoryOptions.map(([id, name]) => (
                        <option value={id} key={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Responsável</span>
                    <select
                      aria-label="Responsável"
                      value={assignee}
                      onChange={(event) => setAssignee(event.target.value)}
                    >
                      <option value="ALL">Todos os usuários</option>
                      <option value="UNASSIGNED">Sem responsável</option>
                      {people.map((person) => (
                        <option value={person.id} key={person.id}>
                          {person.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Empresa</span>
                    <select
                      aria-label="Empresa"
                      value={company}
                      onChange={(event) => setCompany(event.target.value)}
                    >
                      <option value="ALL">Todas as empresas</option>
                      <option value="UNASSIGNED">Sem empresa</option>
                      {companies.map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.shortName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Situação</span>
                    <select
                      aria-label="Situação"
                      value={status}
                      onChange={(event) => setStatus(event.target.value)}
                    >
                      <option value="ALL">Todas</option>
                      <option value="OPEN">Em aberto</option>
                      {Object.entries(statusNames).map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Prioridade</span>
                    <select
                      aria-label="Prioridade"
                      value={priority}
                      onChange={(event) => setPriority(event.target.value)}
                    >
                      <option value="ALL">Todas</option>
                      {Object.entries(priorityNames).map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <footer>
                  <button
                    className="calendar-clear-filters"
                    type="button"
                    disabled={!activeFilters}
                    onClick={clearFilters}
                  >
                    Limpar filtros
                  </button>
                  <button className="calendar-show-results" type="button" onClick={closeFilters}>
                    Ver resultados
                  </button>
                </footer>
              </div>
            )}
          </div>
        </div>
      </header>
      <ul className="calendar-legend" aria-label="Cores das demandas">
        {(Object.keys(deliveryLabels) as DeliveryTone[]).map((tone) => (
          <li key={tone} data-delivery={tone}>
            <i aria-hidden="true" />
            {deliveryLabels[tone]}
          </li>
        ))}
      </ul>
      {error && (
        <div role="alert" className="calendar-load-error">
          {error}{" "}
          <button type="button" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      )}
      {!loading &&
        (!error || demands.length > 0) &&
        (mode === "month" ? (
          <div className="calendar-month">
            <div className="calendar-weekdays">
              {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
            <div className="calendar-month-grid">
              {gridDays.map((date) => {
                const key = calendarDateKey(date);
                const items = byDay.get(key) ?? [];
                const outside = date.getMonth() !== month;
                return (
                  <article
                    className={`calendar-day${outside ? " outside" : ""}${key === todayKey ? " today" : ""}`}
                    key={key}
                  >
                    <header>
                      <time dateTime={key}>{date.getDate()}</time>
                      {items.length > 0 && <span>{items.length}</span>}
                    </header>
                    <div>
                      {items.map((card) => (
                        <CalendarEvent
                          key={card.id}
                          card={card}
                          tone={deliveryTone(card, now)}
                          time={time(card)}
                          onOpen={onOpen}
                        />
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : mode === "gantt" ? (
          <CalendarGantt
            days={monthDays}
            cards={filtered}
            todayKey={todayKey}
            timeZone={timeZone}
            now={now}
            time={time}
            onOpen={onOpen}
          />
        ) : (
          <div className="calendar-agenda-scroll">
            <div className="calendar-agenda">
              <div className="calendar-agenda-head">
                <span>Data</span>
                <div>
                  <span>Material</span>
                  <span>Empresa</span>
                  <span>Responsável</span>
                  <span>Etapa</span>
                  <span>Situação</span>
                  <span>Prazo</span>
                </div>
              </div>
              {monthDays.map((date) => {
                const key = calendarDateKey(date);
                const items = byDay.get(key) ?? [];
                const weekend = date.getDay() === 0 || date.getDay() === 6;
                return (
                  <section
                    className={`calendar-agenda-day${weekend ? " weekend" : ""}${key === todayKey ? " today" : ""}`}
                    key={key}
                  >
                    <header>
                      <strong>{String(date.getDate()).padStart(2, "0")}</strong>
                      <span>
                        {new Intl.DateTimeFormat("pt-BR", {
                          weekday: "long",
                        }).format(date)}
                      </span>
                      <small>
                        {new Intl.DateTimeFormat("pt-BR", {
                          month: "short",
                        }).format(date)}
                      </small>
                    </header>
                    <div>
                      {items.length ? (
                        items.map((demand) => {
                          const tone = deliveryTone(demand, now);
                          const progress =
                            demand.status === "IN_PROGRESS" || demand.status === "WAITING_EXECUTION"
                              ? deliveryLabels[demand.hasStarted ? "started" : "pending"]
                              : (statusNames[demand.status] ?? demand.status);
                          return (
                            <button
                              className="calendar-material"
                              data-delivery={tone}
                              key={demand.id}
                              onClick={() => onOpen(demand.id)}
                            >
                              <span className="calendar-material-title">
                                <i aria-hidden="true" />
                                <span>
                                  <strong>{demand.title}</strong>
                                  <small>
                                    {demand.publicId} · {demand.categoryName ?? "Sem categoria"}
                                  </small>
                                </span>
                              </span>
                              <span>{demand.companyName ?? "Sem empresa"}</span>
                              <span>
                                {demand.assigneeName ? (
                                  <>
                                    <AvatarView
                                      name={demand.assigneeName}
                                      url={
                                        demand.assigneeId ? avatarUrls.get(demand.assigneeId) : null
                                      }
                                    />
                                    {demand.assigneeName}
                                  </>
                                ) : (
                                  "Sem responsável"
                                )}
                              </span>
                              <span>{demand.stageName ?? "Sem etapa"}</span>
                              <span className="calendar-material-state">
                                <b className="calendar-delivery-label">{deliveryLabels[tone]}</b>
                                {progress !== deliveryLabels[tone] && <small>{progress}</small>}
                              </span>
                              <span className="calendar-material-deadline">
                                <strong>{time(demand)}</strong>
                                <small>{priorityNames[demand.priority] ?? demand.priority}</small>
                              </span>
                            </button>
                          );
                        })
                      ) : (
                        <p className="calendar-day-empty">
                          Nenhuma demanda prevista para esta data.
                        </p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        ))}
      {undated.length > 0 && (
        <details className="calendar-undated">
          <summary>
            Sem prazo <span>{undated.length}</span>
          </summary>
          <div>
            {undated.map((card) => (
              <CalendarEvent
                key={card.id}
                card={card}
                tone={deliveryTone(card, now)}
                onOpen={onOpen}
              />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
