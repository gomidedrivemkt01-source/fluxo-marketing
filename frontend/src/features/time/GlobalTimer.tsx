import { useEffect, useRef, useState } from "react";
import { api, messageFrom } from "../../api";
import pauseActionIcon from "../../assets/actions/pause.svg";
import playActionIcon from "../../assets/actions/play.svg";
import { ActionIcon } from "../../components/ActionIcon";

type TimerEntry = {
  id: string;
  state: "RUNNING" | "PAUSED";
  startedAt: string;
  durationMinutes: number | null;
  revision: number;
};
type ActiveTimer = {
  demandId: string;
  demandPublicId: string;
  demandTitle: string;
  timer: TimerEntry;
};
type CurrentDemand = { id: string; publicId: string; title: string } | null;

const MINIMIZED_KEY = "fluxo:timers-minimized";

function storedMinimized(): boolean {
  try { return window.localStorage.getItem(MINIMIZED_KEY) === "1"; }
  catch { return false; }
}

function StopwatchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <rect x="9.2" y="0.8" width="5.6" height="2.2" rx="0.7" />
      <rect x="11" y="2.5" width="2" height="2.5" />
      <rect x="17.6" y="3.9" width="3.6" height="2.2" rx="0.5" transform="rotate(45 19.4 5)" />
      <circle cx="12" cy="14" r="8.6" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <path d="M12 14V8.6A5.4 5.4 0 1 1 6.6 14Z" />
    </svg>
  );
}

function clockLabel(timer: TimerEntry | null, now: number): string {
  const seconds =
    (timer?.durationMinutes ?? 0) * 60 +
    (timer?.state === "RUNNING"
      ? Math.max(
          0,
          Math.floor((now - new Date(timer.startedAt).getTime()) / 1000),
        )
      : 0);
  return [
    Math.floor(seconds / 3600),
    Math.floor((seconds % 3600) / 60),
    seconds % 60,
  ]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export function GlobalTimer({
  currentDemand,
  canTrack,
  hasStageDock,
  inDrawer,
  onOpenDemand,
}: {
  currentDemand: CurrentDemand;
  canTrack: boolean;
  hasStageDock: boolean;
  inDrawer: boolean;
  onOpenDemand: (id: string) => void;
}) {
  const [active, setActive] = useState<ActiveTimer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [minimized, setMinimized] = useState(storedMinimized);
  const [now, setNow] = useState(Date.now());
  const stackRef = useRef<HTMLElement>(null);
  const requestBusy = useRef(false);
  const requestSequence = useRef(0);
  async function load() {
    const sequence = ++requestSequence.current;
    try {
      const data = await api<ActiveTimer[]>("/time/active-timers");
      if (sequence === requestSequence.current) setActive(data);
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setLoaded(true);
    }
  }
  async function start(demandId: string) {
    if (requestBusy.current) return;
    requestBusy.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/demands/${demandId}/time/timer/start`, {
        method: "POST",
        body: JSON.stringify({ note: null }),
      });
      window.dispatchEvent(new Event("fluxo:timer-changed"));
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      await load();
      requestBusy.current = false;
      setBusy(false);
    }
  }
  async function change(
    item: ActiveTimer,
    action: "pause" | "resume" | "stop",
  ) {
    if (requestBusy.current) return;
    requestBusy.current = true;
    setBusy(true);
    setError("");
    try {
      await api(`/demands/${item.demandId}/time/timer/${action}`, {
        method: "POST",
        body: JSON.stringify({ expectedRevision: item.timer.revision }),
      });
      window.dispatchEvent(new Event("fluxo:timer-changed"));
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      await load();
      requestBusy.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    const listener = () => void load();
    const startListener = (event: Event) => {
      const id = (event as CustomEvent<{ demandId?: string }>).detail?.demandId;
      if (id) void start(id);
    };
    const focus = () => {
      if (!document.hidden) void load();
    };
    const poll = window.setInterval(focus, 15000);
    window.addEventListener("fluxo:timer-changed", listener);
    window.addEventListener("fluxo:timer-start-request", startListener);
    window.addEventListener("focus", focus);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("fluxo:timer-changed", listener);
      window.removeEventListener("fluxo:timer-start-request", startListener);
      window.removeEventListener("focus", focus);
    };
  }, []);
  const running = active.some((item) => item.timer.state === "RUNNING");
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [running]);
  const idleDemand =
    currentDemand &&
    canTrack &&
    !active.some((item) => item.demandId === currentDemand.id)
      ? currentDemand
      : null;
  const visible = loaded && Boolean(active.length || idleDemand || error);
  // Only open timers can be tucked away, and a warning always brings the list back.
  const collapsed = minimized && active.length > 0 && !error;
  function minimize(value: boolean) {
    setMinimized(value);
    try { window.localStorage.setItem(MINIMIZED_KEY, value ? "1" : "0"); }
    catch { /* The choice still holds until the page is reloaded. */ }
  }
  useEffect(() => {
    const stack = stackRef.current;
    const shell = stack?.closest<HTMLElement>(".app-shell");
    if (inDrawer || !visible || !stack || !shell) return;
    const measure = () => shell.style.setProperty("--card-timer-inset",
      Math.ceil(window.innerHeight - stack.getBoundingClientRect().top) + "px");
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stack);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      shell.style.removeProperty("--card-timer-inset");
    };
  }, [visible, hasStageDock, inDrawer, collapsed]);
  if (!visible) return null;
  if (collapsed)
    return (
      <aside
        className={`global-timer-stack minimized${hasStageDock ? " with-stage-dock" : ""}`}
        ref={stackRef}
        aria-label="Meus timers"
      >
        <button
          className="timer-minimized"
          type="button"
          onClick={() => minimize(false)}
          aria-label={`Mostrar timers (${active.length} ${active.length === 1 ? "aberto" : "abertos"})`}
          title="Mostrar timers"
        >
          <StopwatchIcon />
          {active.length > 1 && <span aria-hidden="true">{active.length}</span>}
        </button>
      </aside>
    );
  return (
    <aside
      className={`global-timer-stack${hasStageDock ? " with-stage-dock" : ""}`}
      ref={stackRef}
      aria-label="Meus timers"
    >
      {error && (
        <div className="timer-stack-error" role="alert">
          {error}
          <button
            onClick={() => setError("")}
            aria-label="Fechar aviso do timer"
          >
            ×
          </button>
        </div>
      )}
      {active.length > 0 && (
        <button className="timer-minimize" type="button" onClick={() => minimize(true)}>
          Minimizar timers
        </button>
      )}
      {active.length > 1 && (
        <small className="timer-parallel-note">
          {active.length} timers abertos · tempos contabilizados por demanda
        </small>
      )}
      {active.map((item) => (
        <div className="global-timer active" key={item.timer.id}>
          <button
            className={`timer-orb ${item.timer.state === "RUNNING" ? "running" : ""}`}
            type="button"
            disabled={busy || !canTrack}
            onClick={() =>
              void change(
                item,
                item.timer.state === "RUNNING" ? "pause" : "resume",
              )
            }
            aria-label={`${item.timer.state === "RUNNING" ? "Pausar" : "Continuar"} timer de ${item.demandTitle}`}
          >
            <ActionIcon
              src={
                item.timer.state === "RUNNING"
                  ? pauseActionIcon
                  : playActionIcon
              }
            />
          </button>
          <div className="global-timer-copy">
            <strong>{clockLabel(item.timer, now)}</strong>
            <span title={item.demandTitle}>
              {item.demandPublicId} ·{" "}
              {item.timer.state === "RUNNING" ? "Em andamento" : "Pausado"}
            </span>
            <small className="timer-demand-title" title={item.demandTitle}>
              {item.demandTitle}
            </small>
          </div>
          <button
            className="timer-finish"
            type="button"
            disabled={busy || !canTrack}
            onClick={() => void change(item, "stop")}
            aria-label={`Concluir timer de ${item.demandTitle}`}
          >
            ✓
          </button>
          {currentDemand?.id !== item.demandId && (
            <button
              className="timer-open-card"
              type="button"
              onClick={() => onOpenDemand(item.demandId)}
            >
              Abrir card
            </button>
          )}
        </div>
      ))}
      {idleDemand && (
        <div className="global-timer">
          <button
            className="timer-orb"
            type="button"
            disabled={busy}
            onClick={() => void start(idleDemand.id)}
            aria-label={`Iniciar timer de ${idleDemand.title}`}
          >
            <ActionIcon src={playActionIcon} />
          </button>
          <div className="global-timer-copy">
            <strong>00:00:00</strong>
            <span>
              {idleDemand.publicId} ·{" "}
              Pronto para iniciar
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
