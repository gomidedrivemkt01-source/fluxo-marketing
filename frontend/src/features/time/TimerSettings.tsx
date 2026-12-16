import { useEffect, useState, type FormEvent } from "react";
import { api, messageFrom } from "../../api";
import { ValidatedForm } from "../../components/ValidatedForm";

type TimerPolicy = { maxOpenTimers: number | null; revision: number };

export function TimerSettings() {
  const [policy, setPolicy] = useState<TimerPolicy | null>(null);
  const [unlimited, setUnlimited] = useState(true);
  const [limit, setLimit] = useState("2");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setBusy(true);
    setError("");
    try {
      const saved = await api<TimerPolicy>("/time/timer-policy");
      setPolicy(saved);
      setUnlimited(saved.maxOpenTimers === null);
      setLimit(String(saved.maxOpenTimers ?? 2));
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!policy) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const saved = await api<TimerPolicy>("/time/timer-policy", {
        method: "PUT",
        body: JSON.stringify({
          maxOpenTimers: unlimited ? null : Number(limit),
          expectedRevision: policy.revision,
        }),
      });
      setPolicy(saved);
      setSuccess(saved.maxOpenTimers === null
        ? "Timers simultâneos sem limite para toda a equipe."
        : `Limite de ${saved.maxOpenTimers} timers abertos por pessoa salvo.`);
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(false);
    }
  }
  return <article className="governance-card">
    <div className="governance-card-head"><div>
      <h4>Timers simultâneos</h4>
      <p>Defina quantos timers cada pessoa pode manter abertos em demandas diferentes.</p>
    </div></div>
    {error && <div className="notice error" role="alert">{error}<button type="button" className="secondary compact" disabled={busy} onClick={() => void load()}>Recarregar configuração</button></div>}
    {success && <div className="notice success" role="status">{success}</div>}
    {policy ? <ValidatedForm className="notification-policy-form" onSubmit={save}>
      <label className="field"><span>Modo de uso</span>
        <select aria-label="Modo de uso dos timers" disabled={busy} value={unlimited ? "unlimited" : "limited"} onChange={event => { setUnlimited(event.target.value === "unlimited"); setSuccess(""); }}>
          <option value="unlimited">Sem limite</option>
          <option value="limited">Definir limite por pessoa</option>
        </select>
      </label>
      {!unlimited && <label className="field"><span>Máximo de timers abertos por pessoa</span>
        <input name="maxOpenTimers" aria-label="Máximo de timers abertos por pessoa" type="number" min="1" max="2147483647" step="1" required disabled={busy} value={limit} onChange={event => { setLimit(event.target.value); setSuccess(""); }} />
      </label>}
      <p className="helper">A regra vale para toda a equipe. Timers em andamento e pausados ocupam vagas. Cada demanda mantém um timer aberto por pessoa.</p>
      <p className="helper">Ao reduzir o limite, os timers existentes podem ser retomados e concluídos. Para iniciar outra demanda, a pessoa deve ficar abaixo do novo limite.</p>
      <button className="primary action-primary compact" disabled={busy}>{busy ? "Salvando…" : "Salvar configuração de timers"}</button>
    </ValidatedForm> : !error && <p className="helper">Carregando configuração…</p>}
  </article>;
}
