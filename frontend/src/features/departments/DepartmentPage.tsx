import { useEffect, useRef, useState } from "react";
import { api, messageFrom } from "../../api";
import { useViewState } from "../focus/viewState";
import BrandsTab from "./BrandsTab";
import PostEditor, { MediaThumb, type Company } from "./PostEditor";
import { CHANNELS, FORMATS, STATUS, TABS, dateTimeLabel, dayKey, monthGrid, moveToDay, type Department, type Post, type Status, type Tab } from "./model";
import "./departments.css";

const WEEK = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export default function DepartmentPage({ department, profileId, canCreate, onOpenCard, openPostId, onPostOpened }: { department: Department; profileId: string; canCreate: boolean; onOpenCard: (id: string) => void; openPostId: string | null; onPostOpened: () => void }) {
  const [view, setView] = useViewState(profileId, `department:${department.slug}`, { tab: "", company: "", channel: "", status: "" });
  const tab = (department.tabs.includes(view.tab as Tab) ? view.tab : (["calendar", "posts", "approvals", "brands"] as Tab[]).find((item) => department.tabs.includes(item))) as Tab | undefined;
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [editing, setEditing] = useState<{ id: string | null; day?: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const request = useRef(0);
  const days = monthGrid(month);
  const edits = canCreate && (department.myRole === "manager" || department.myRole === "member");

  // A publication chosen in the bell opens here, even if this page was already on screen.
  useEffect(() => { if (openPostId) { setEditing({ id: openPostId }); onPostOpened(); } }, [openPostId]);
  useEffect(() => { api<Company[]>("/catalogs/companies").then(setCompanies).catch(() => setCompanies([])); }, []);
  useEffect(() => {
    if (!tab || tab === "brands") return;
    const current = ++request.current;
    const query = new URLSearchParams();
    if (tab === "calendar") {
      const last = days[days.length - 1]!;
      query.set("start", days[0]!.toISOString());
      query.set("end", new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).toISOString());
      query.set("undated", "true");
    }
    if (view.company) query.set("companyId", view.company);
    setError("");
    api<Post[]>(`/departments/${department.slug}/posts?${query}`)
      .then((items) => { if (current === request.current) setPosts(items); })
      .catch((caught) => { if (current === request.current) setError(messageFrom(caught)); });
  }, [department.slug, tab, month, view.company, version]);

  if (!tab) return <section className="panel page-panel dept-page"><div className="panel-head"><div><h3>{department.name}</h3><p className="panel-help">Este departamento ainda não tem funções ativas.</p></div></div></section>;

  const visible = (posts ?? []).filter((post) => !view.channel || post.channels.includes(view.channel));
  const reload = () => setVersion((value) => value + 1);

  async function drop(postId: string, day: string) {
    const post = posts?.find((item) => item.id === postId);
    if (!post?.canEdit) return;
    try { await api(`/departments/${department.slug}/posts/${post.id}/schedule`, { method: "PATCH", body: JSON.stringify({ scheduledAt: moveToDay(post.scheduledAt, day), revision: post.revision }) }); reload(); }
    catch (caught) { setError(messageFrom(caught)); }
  }

  const chip = (post: Post) => <button type="button" key={post.id} className={`post-chip status-${post.status}`} draggable={post.canEdit} onDragStart={(event) => event.dataTransfer.setData("text/plain", post.id)} onClick={() => setEditing({ id: post.id })} title={`${post.title} · ${STATUS[post.status]}`}>
    <MediaThumb demandId={post.demandId} media={post.media[0]} />
    <span><strong>{post.title}</strong><small>{post.scheduledAt ? new Date(post.scheduledAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) + " · " : ""}{post.channels.map((item) => CHANNELS[item]!.short).join(" ")}</small><em>{STATUS[post.status]}</em></span>
    <i style={{ background: post.companyColor ?? "transparent" }} />
  </button>;

  const row = (post: Post) => <tr key={post.id}>
    <td><button type="button" className="post-link" onClick={() => setEditing({ id: post.id })}><MediaThumb demandId={post.demandId} media={post.media[0]} /><span><strong>{post.title}</strong><small>{post.caption.slice(0, 90)}</small></span></button></td>
    <td>{post.companyName ?? "—"}</td>
    <td>{post.channels.map((item) => CHANNELS[item]!.label).join(", ") || "—"}<small>{FORMATS[post.format]}</small></td>
    <td>{dateTimeLabel(post.scheduledAt)}</td>
    <td><span className={`post-status status-${post.status}`}>{STATUS[post.status]}</span></td>
  </tr>;
  const table = (items: Post[]) => <div className="table-wrap"><table><thead><tr><th>Publicação</th><th>Marca</th><th>Redes e formato</th><th>Data</th><th>Situação</th></tr></thead><tbody>{items.map(row)}</tbody></table></div>;

  const listed = visible.filter((post) => !view.status || post.status === view.status);
  const queues: { title: string; status: Status; empty: string }[] = [
    { title: "Aguardando aprovação", status: "in_review", empty: "Nada aguardando aprovação." },
    { title: "Ajustes pedidos", status: "changes_requested", empty: "Nenhum ajuste pendente." },
    { title: "Aprovadas, ainda não publicadas", status: "approved", empty: "Nenhuma publicação aprovada na fila." },
  ];

  return <section className="panel page-panel dept-page">
    <div className="panel-head"><div><h3>{department.name}</h3><p className="panel-help">{department.description}</p></div>{edits && <button type="button" className="primary compact action-primary" onClick={() => setEditing({ id: null })}>+ Nova publicação</button>}</div>
    <div className="dept-bar">
      <div className="dept-tabs" role="tablist">{(Object.keys(TABS) as Tab[]).filter((item) => department.tabs.includes(item)).map((item) => <button type="button" role="tab" key={item} aria-selected={item === tab} onClick={() => { if (item !== tab) { setPosts(null); setView({ ...view, tab: item }); } }}>{TABS[item]}</button>)}</div>
      {tab !== "brands" && <div className="dept-filters">
        <select aria-label="Marca" value={view.company} onChange={(event) => setView({ ...view, company: event.target.value })}><option value="">Todas as marcas</option>{companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <select aria-label="Rede" value={view.channel} onChange={(event) => setView({ ...view, channel: event.target.value })}><option value="">Todas as redes</option>{Object.entries(CHANNELS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}</select>
        {tab === "posts" && <select aria-label="Situação" value={view.status} onChange={(event) => setView({ ...view, status: event.target.value })}><option value="">Todas as situações</option>{Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}
      </div>}
    </div>
    {error && <p role="alert" className="dept-error dept-pad">{error}</p>}
    {tab === "brands" ? <BrandsTab slug={department.slug} companies={companies} canEdit={edits} /> : !posts ? <p className="dept-pad">Carregando…</p> : tab === "calendar" ? <>
      <div className="dept-month"><button type="button" className="small-button" aria-label="Mês anterior" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button><strong>{month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</strong><button type="button" className="small-button" aria-label="Próximo mês" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button><button type="button" className="small-button" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Hoje</button></div>
      <div className="content-calendar-scroll"><div className="content-calendar">
        {WEEK.map((label) => <span key={label} className="content-weekday">{label}</span>)}
        {days.map((date) => { const key = dayKey(date); return <div key={key} className={`content-day${date.getMonth() !== month.getMonth() ? " outside" : ""}${key === dayKey(new Date()) ? " today" : ""}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void drop(event.dataTransfer.getData("text/plain"), key); }}>
          <div><span>{date.getDate()}</span>{edits && <button type="button" aria-label={`Nova publicação em ${date.toLocaleDateString("pt-BR")}`} onClick={() => setEditing({ id: null, day: key })}>+</button>}</div>
          {visible.filter((post) => post.scheduledAt && dayKey(post.scheduledAt) === key).map(chip)}
        </div>; })}
      </div></div>
      {visible.some((post) => !post.scheduledAt) && <div className="content-undated"><h4>Sem data (arraste para um dia)</h4><div>{visible.filter((post) => !post.scheduledAt).map(chip)}</div></div>}
    </> : tab === "posts" ? listed.length ? table(listed) : <div className="empty-state"><h3>Nenhuma publicação</h3><p>Crie a primeira em “Nova publicação”.</p></div>
      : queues.map((queue) => { const items = visible.filter((post) => post.status === queue.status); return <div key={queue.status} className="approval-queue"><h4>{queue.title} <b>{items.length}</b></h4>{items.length ? table(items) : <p className="dept-hint dept-pad">{queue.empty}</p>}</div>; })}
    {editing && <PostEditor slug={department.slug} postId={editing.id} day={editing.day} companies={companies} canCreate={edits} onClose={() => setEditing(null)} onChanged={reload} onOpenCard={onOpenCard} />}
  </section>;
}
