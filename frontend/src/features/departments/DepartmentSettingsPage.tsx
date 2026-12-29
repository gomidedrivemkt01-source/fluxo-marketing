import { type FormEvent, useEffect, useState } from "react";
import { api, messageFrom } from "../../api";
import { ROLES, TABS, type Department, type MemberRole, type Tab } from "./model";
import "./departments.css";

type Form = { id: string | null; name: string; description: string; active: boolean; tabs: Tab[]; revision: number; members: Record<string, MemberRole> };

const blank: Form = { id: null, name: "", description: "", active: true, tabs: ["calendar", "posts", "approvals", "brands"], revision: 0, members: {} };
const toForm = (item: Department): Form => ({ id: item.id, name: item.name, description: item.description ?? "", active: item.active, tabs: item.tabs, revision: item.revision, members: Object.fromEntries((item.members ?? []).map((member) => [member.profileId, member.role])) });

export default function DepartmentSettingsPage({ departments, onSaved }: { departments: Department[]; onSaved: () => Promise<void> }) {
  const [people, setPeople] = useState<{ profileId: string; name: string }[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => { api<{ profileId: string; name: string }[]>("/departments/people").then(setPeople).catch((caught) => setError(messageFrom(caught))); void onSaved().catch((caught) => setError(messageFrom(caught))); }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setBusy(true); setError(""); setNotice("");
    const { id, revision, members, ...values } = form;
    const body = { ...values, description: values.description || null, members: Object.entries(members).map(([profileId, role]) => ({ profileId, role })), ...(id ? { revision } : {}) };
    try {
      await api<Department>(id ? `/departments/${id}` : "/departments", { method: id ? "PUT" : "POST", body: JSON.stringify(body) });
      await onSaved(); setForm(null); setNotice("Departamento salvo.");
    } catch (caught) { setError(messageFrom(caught)); }
    finally { setBusy(false); }
  }

  const change = (values: Partial<Form>) => setForm((current) => current && { ...current, ...values });
  function member(profileId: string, role: string) {
    if (!form) return;
    const members = { ...form.members };
    if (role) members[profileId] = role as MemberRole; else delete members[profileId];
    change({ members });
  }

  return <section className="panel page-panel dept-page">
    <div className="panel-head"><div><h3>Departamentos</h3><p className="panel-help">Cada departamento aparece no menu apenas para as pessoas marcadas. Administradores veem todos.</p></div><button type="button" className="small-button" onClick={() => { setForm(blank); setNotice(""); }}>+ Novo departamento</button></div>
    {error && <p role="alert" className="dept-error dept-pad">{error}</p>}
    {notice && <p role="status" className="dept-pad">{notice}</p>}
    <div className="table-wrap"><table><thead><tr><th>Departamento</th><th>Pessoas</th><th>Situação</th><th>Ação</th></tr></thead><tbody>{departments.map((item) => <tr key={item.id}><td><strong>{item.name}</strong><small>{item.description}</small></td><td>{item.members?.length ? item.members.map((entry) => entry.name).join(", ") : "Só administradores"}</td><td>{item.active ? "Ativo" : "Desativado"}</td><td><button type="button" className="table-action" onClick={() => { setForm(toForm(item)); setNotice(""); }}>Editar</button></td></tr>)}</tbody></table></div>
    {form && <form className="dept-form" onSubmit={save}>
      <h4>{form.id ? "Editar departamento" : "Novo departamento"}</h4>
      <div className="post-row"><label>Nome<input required minLength={2} maxLength={80} value={form.name} onChange={(event) => change({ name: event.target.value })} /></label><label>Descrição<input maxLength={300} value={form.description} onChange={(event) => change({ description: event.target.value })} /></label></div>
      <fieldset><legend>Abas do departamento</legend>{(Object.keys(TABS) as Tab[]).map((tab) => <label key={tab} className="dept-check"><input type="checkbox" checked={form.tabs.includes(tab)} onChange={(event) => change({ tabs: event.target.checked ? [...form.tabs, tab] : form.tabs.filter((item) => item !== tab) })} />{TABS[tab]}</label>)}</fieldset>
      <fieldset className="dept-people"><legend>Quem tem acesso</legend>{people.map((person) => <label key={person.profileId}><span>{person.name}</span><select value={form.members[person.profileId] ?? ""} onChange={(event) => member(person.profileId, event.target.value)}><option value="">Sem acesso</option>{Object.entries(ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>)}</fieldset>
      <label className="dept-check"><input type="checkbox" checked={form.active} onChange={(event) => change({ active: event.target.checked })} />Departamento ativo</label>
      <div className="post-actions"><button className="primary action-primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</button><button type="button" className="small-button" onClick={() => setForm(null)}>Cancelar</button></div>
    </form>}
  </section>;
}
