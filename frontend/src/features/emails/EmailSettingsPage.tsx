import { type FormEvent, useEffect, useState } from "react";
import { api, messageFrom } from "../../api";
import "./emails.css";

type Delivery = { name: string; day: string; status: "sent" | "failed" | "sending"; error: string | null };
type Settings = {
  planningEnabled: boolean;
  planningTime: string;
  planningDays: number[];
  holidays: string[];
  excludedProfileIds: string[];
  revision: number;
  smtpConfigured: boolean;
  people: { id: string; name: string }[];
  deliveries: Delivery[];
};

const DAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const STATUS = { sent: "Enviado", failed: "Falhou", sending: "Enviando" };

const brazilian = (day: string) => day.split("-").reverse().join("/");

export default function EmailSettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [holiday, setHoliday] = useState("");
  const [preview, setPreview] = useState<{ subject: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => { api<Settings>("/email-settings").then(setSettings).catch((caught) => setError(messageFrom(caught))); }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); }
    catch (caught) { setError(messageFrom(caught)); }
    finally { setBusy(false); }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    const { planningEnabled, planningTime, planningDays, holidays, excludedProfileIds, revision } = settings;
    void run(async () => {
      setSettings(await api<Settings>("/email-settings", { method: "PUT", body: JSON.stringify({ planningEnabled, planningTime, planningDays, holidays, excludedProfileIds, revision }) }));
      setNotice("Configuração salva.");
    });
  }

  if (!settings) return <section className="panel page-panel email-settings">{error ? <p role="alert" className="email-error">{error}</p> : <p>Carregando…</p>}</section>;

  const change = (values: Partial<Settings>) => { setNotice(""); setSettings({ ...settings, ...values }); };
  const toggle = <T,>(list: T[], item: T) => list.includes(item) ? list.filter((value) => value !== item) : [...list, item];

  return <section className="panel page-panel email-settings">
    <div className="panel-head"><div><h3>Suporte de Planejamento</h3><p className="panel-help">Cada pessoa com demandas em aberto recebe, no e-mail de cadastro, o que está atrasado, o que vence hoje, o que está em andamento e o que vence nos próximos 3 dias úteis.</p></div></div>
    {!settings.smtpConfigured && <p className="email-warning" role="note">O envio ainda não está configurado no servidor. Preencha <code>APP_SMTP_USERNAME</code> e <code>APP_SMTP_PASSWORD</code> no <code>.env</code>. A prévia já funciona.</p>}
    <form onSubmit={save}>
      <label className="email-check"><input type="checkbox" checked={settings.planningEnabled} onChange={(event) => change({ planningEnabled: event.target.checked })} />Enviar automaticamente</label>
      <label className="email-field">Horário (Brasília)<input type="time" required value={settings.planningTime} onChange={(event) => change({ planningTime: event.target.value })} /></label>
      <fieldset><legend>Dias</legend>{DAYS.map((label, day) => <label key={label} className="email-check"><input type="checkbox" checked={settings.planningDays.includes(day)} onChange={() => change({ planningDays: toggle(settings.planningDays, day) })} />{label}</label>)}</fieldset>
      <fieldset><legend>Feriados e pausas</legend>
        <input type="date" value={holiday} onChange={(event) => setHoliday(event.target.value)} aria-label="Data sem envio" />
        <button type="button" className="small-button" disabled={!holiday || settings.holidays.includes(holiday)} onClick={() => { change({ holidays: [...settings.holidays, holiday].sort() }); setHoliday(""); }}>Adicionar</button>
        {settings.holidays.map((day) => <button type="button" key={day} className="email-chip" onClick={() => change({ holidays: toggle(settings.holidays, day) })} aria-label={`Remover ${brazilian(day)}`}>{brazilian(day)} ×</button>)}
      </fieldset>
      <fieldset><legend>Quem recebe</legend>{settings.people.map((person) => <label key={person.id} className="email-check"><input type="checkbox" checked={!settings.excludedProfileIds.includes(person.id)} onChange={() => change({ excludedProfileIds: toggle(settings.excludedProfileIds, person.id) })} />{person.name}</label>)}</fieldset>
      <div className="email-actions">
        <button type="submit" className="primary compact" disabled={busy}>Salvar</button>
        <button type="button" className="small-button" disabled={busy} onClick={() => void run(async () => setPreview(await api("/email-settings/preview")))}>Ver minha prévia</button>
        <button type="button" className="small-button" disabled={busy || !settings.smtpConfigured} onClick={() => void run(async () => { const sent = await api<{ sentTo: string }>("/email-settings/test", { method: "POST" }); setNotice(`Teste enviado para ${sent.sentTo}.`); })}>Enviar teste para mim</button>
      </div>
    </form>
    {error && <p role="alert" className="email-error">{error}</p>}
    {notice && <p role="status" className="email-notice">{notice}</p>}
    {preview && <article className="email-preview"><h4>{preview.subject}</h4><pre>{preview.text}</pre></article>}
    {settings.deliveries.length > 0 && <div className="table-wrap"><table><thead><tr><th>Pessoa</th><th>Dia</th><th>Situação</th></tr></thead><tbody>{settings.deliveries.map((item) => <tr key={`${item.name}-${item.day}`}><td>{item.name}</td><td>{brazilian(item.day)}</td><td>{STATUS[item.status]}{item.error && <small className="table-subtitle">{item.error}</small>}</td></tr>)}</tbody></table></div>}
  </section>;
}
