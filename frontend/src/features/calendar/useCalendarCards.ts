import { useEffect, useState } from "react";
import { api, messageFrom } from "../../api";
import type { CalendarCard } from "./delivery";

type Result = { range: string; cards: CalendarCard[]; error?: string };
const empty: CalendarCard[] = [];

export function useCalendarCards(start: string, end: string, covered: boolean) {
  const range = start + "/" + end;
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (covered) return;
    const controller = new AbortController();
    let inFlight = false;
    let refreshAgain = false;
    const load = async () => {
      if (inFlight) {
        refreshAgain = true;
        return;
      }
      inFlight = true;
      try {
        const cards = await api<CalendarCard[]>("/calendar/cards?start=" + start + "&end=" + end, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setResult({ range, cards });
      } catch (caught) {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            range,
            cards: previous?.range === range ? previous.cards : empty,
            error: messageFrom(caught),
          }));
      } finally {
        inFlight = false;
        if (refreshAgain && !controller.signal.aborted) {
          refreshAgain = false;
          void load();
        }
      }
    };
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("fluxo:timer-changed", onVisible);
    return () => {
      controller.abort();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("fluxo:timer-changed", onVisible);
    };
  }, [start, end, range, attempt, covered]);
  return {
    cards: result?.range === range ? result.cards : empty,
    error: result?.range === range ? result.error : undefined,
    loading: result?.range !== range,
    retry: () => setAttempt((value) => value + 1),
  };
}
