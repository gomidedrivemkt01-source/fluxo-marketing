import { type FormEvent, useEffect, useState } from "react";
import { api, messageFrom } from "../../api";
import { ACTIONS, CHANNELS, FORMATS, HISTORY, STATUS, applyBrand, dateTimeLabel, limitWarnings, localInput, type Brand, type Media, type Post, type PostAction } from "./model";

export type Company = { id: string; name: string; color: string };
type Card = { id: string; title: string };

type Draft = {
  title: string; companyId: string; demandId: string; channels: string[]; format: string; caption: string;
  channelCaptions: Record<string, string>; firstComment: string; labels: string; mediaFileIds: string[]; scheduledAt: string;
};

function toDraft(post: Post | null, day?: string): Draft {
  return {
    title: post?.title ?? "", companyId: post?.companyId ?? "", demandId: post?.demandId ?? "",
    channels: post?.channels ?? ["instagram"], format: post?.format ?? "feed", caption: post?.caption ?? "",
    channelCaptions: post?.channelCaptions ?? {}, firstComment: post?.firstComment ?? "", labels: post?.labels.join(", ") ?? "",
    mediaFileIds: post?.media.map((item) => item.id) ?? [], scheduledAt: post ? localInput(post.scheduledAt) : day ? `${day}T09:00` : "",
  };
}

export function MediaThumb({ demandId, media }: { demandId: string | null; media?: Media }) {
  if (!media || !demandId) return <span className="post-thumb empty">Sem mídia</span>;
  if (!media.contentType.startsWith("image/")) return <span className="post-thumb empty">Vídeo</span>;
  return <img className="post-thumb" src={`/api/v1/demands/${demandId}/files/${media.id}/preview`} alt={media.name} loading="lazy" />;
}

export default function PostEditor({ slug, postId, day, companies, canCreate, onClose, onChanged, onOpenCard }: {
  slug: string; postId: string | null; day?: string; companies: Company[]; canCreate: boolean;
  onClose: () => void; onChanged: () => void; onOpenCard: (id: string) => void;
}) {
  const [post, setPost] = useState<Post | null>(null);
  const [draft, setDraft] = useState<Draft | null>(postId ? null : toDraft(null, day));
  const [dirty, setDirty] = useState(false);
  const [cards, setCards] = useState<Card[]>([]);
  const [files, setFiles] = useState<Media[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [channel, setChannel] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = `/departments/${slug}/posts`;

  function load(next: Post) { setPost(next); setDraft(toDraft(next)); setDirty(false); }
  useEffect(() => { if (postId) api<Post>(`${base}/${postId}`).then(load).catch((caught) => setError(messageFrom(caught))); }, [postId]);
  useEffect(() => { api<Brand[]>(`/departments/${slug}/brands`).then(setBrands).catch(() => setBrands([])); }, [slug]);
  useEffect(() => { api<Card[]>("/demands").then(setCards).catch(() => setCards([])); }, []);
  useEffect(() => {
    setFiles([]);
    if (draft?.demandId) api<Media[]>(`/demands/${draft.demandId}/files`).then((items) => setFiles(items.filter((item) => /^(image|video)\//.test(item.contentType)))).catch(() => setFiles([]));
  }, [draft?.demandId]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  });

  function close() { if (!dirty || window.confirm("Descartar o que não foi salvo?")) onClose(); }
  const editable = post ? post.canEdit : canCreate;
  const change = (values: Partial<Draft>) => { setDirty(true); setDraft((current) => current && { ...current, ...values }); };

  function changeCompany(companyId: string) {
    const find = (id: string) => brands.find((item) => item.companyId === id);
    setDirty(true);
    setDraft((current) => current && applyBrand({ ...current, companyId }, find(current.companyId), find(companyId), !post));
  }

  async function run(action: () => Promise<Post | null>) {
    setBusy(true); setError("");
    try { const next = await action(); if (next) load(next); onChanged(); if (!next) onClose(); }
    catch (caught) { setError(messageFrom(caught)); }
    finally { setBusy(false); }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const body = {
      ...draft, companyId: draft.companyId || null, demandId: draft.demandId || null,
      labels: draft.labels.split(",").map((item) => item.trim()).filter(Boolean),
      scheduledAt: draft.scheduledAt ? new Date(draft.scheduledAt).toISOString() : null,
      ...(post ? { revision: post.revision } : {}),
    };
    void run(() => api<Post>(post ? `${base}/${post.id}` : base, { method: post ? "PUT" : "POST", body: JSON.stringify(body) }));
  }

  function act(action: PostAction) {
    if (!post) return;
    if (action === "request_changes" && !note.trim()) { setError("Descreva o ajuste necessário no campo de observação."); return; }
    void run(async () => { const next = await api<Post>(`${base}/${post.id}/actions`, { method: "POST", body: JSON.stringify({ action, note: note.trim() || null, revision: post.revision }) }); setNote(""); return next; });
  }

  function duplicate() {
    if (!post) return;
    void run(() => api<Post>(`${base}/${post.id}/duplicate`, { method: "POST" }));
  }

  function remove() {
    if (!post || !window.confirm(`Excluir a publicação “${post.title}”?`)) return;
    void run(async () => { await api(`${base}/${post.id}?revision=${post.revision}`, { method: "DELETE" }); return null; });
  }

  const shown = draft?.channels.includes(channel) ? channel : draft?.channels[0] ?? "";
  const caption = draft ? draft.channelCaptions[shown] || draft.caption : "";
  const limit = CHANNELS[shown]?.limit;
  const selected = draft ? draft.mediaFileIds.map((id) => files.find((file) => file.id === id) ?? post?.media.find((file) => file.id === id)).filter((item): item is Media => Boolean(item)) : [];
  const company = companies.find((item) => item.id === draft?.companyId);
  const warnings = draft ? limitWarnings(draft, selected) : [];

  return <div className="modal-backdrop"><section className="form-modal post-modal" role="dialog" aria-modal="true" aria-label="Publicação">
    <header className="modal-head"><div><span className="eyebrow dark">{post ? STATUS[post.status] : "Nova publicação"}</span><h2>{post?.title ?? "Planejar conteúdo"}</h2></div><button type="button" className="icon-button" onClick={close} aria-label="Fechar">×</button></header>
    {!draft ? <div className="modal-form">{error ? <p role="alert" className="dept-error">{error}</p> : <p>Carregando…</p>}</div> : <div className="post-editor">
      <form onSubmit={save} className="post-form">
        <fieldset disabled={!editable || busy}>
          <label>Título interno<input required maxLength={200} value={draft.title} onChange={(event) => change({ title: event.target.value })} /></label>
          <div className="post-row">
            <label>Marca / empresa<select value={draft.companyId} onChange={(event) => changeCompany(event.target.value)}><option value="">Sem empresa</option>{companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Formato<select value={draft.format} onChange={(event) => change({ format: event.target.value })}>{Object.entries(FORMATS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <label>Data e hora<input type="datetime-local" value={draft.scheduledAt} onChange={(event) => change({ scheduledAt: event.target.value })} /></label>
          </div>
          <div className="post-group" role="group" aria-label="Redes"><span>Redes</span>{Object.entries(CHANNELS).map(([value, item]) => <button type="button" key={value} aria-pressed={draft.channels.includes(value)} onClick={() => change({ channels: draft.channels.includes(value) ? draft.channels.filter((entry) => entry !== value) : [...draft.channels, value] })}>{item.label}</button>)}</div>
          <label>Legenda (vale para todas as redes)<textarea rows={5} maxLength={10000} value={draft.caption} onChange={(event) => change({ caption: event.target.value })} /></label>
          {draft.channels.length > 1 && shown && <label>Legenda só para {CHANNELS[shown]!.label} (opcional; troque a rede na prévia)<textarea rows={3} maxLength={10000} value={draft.channelCaptions[shown] ?? ""} onChange={(event) => change({ channelCaptions: { ...draft.channelCaptions, [shown]: event.target.value } })} /></label>}
          <label>Primeiro comentário<input maxLength={2200} value={draft.firstComment} onChange={(event) => change({ firstComment: event.target.value })} /></label>
          <label>Etiquetas (separadas por vírgula)<input value={draft.labels} onChange={(event) => change({ labels: event.target.value })} /></label>
          <label>Card vinculado (de onde vêm as imagens e vídeos)<select value={draft.demandId} onChange={(event) => change({ demandId: event.target.value, mediaFileIds: [] })}><option value="">Sem card</option>{draft.demandId && !cards.some((item) => item.id === draft.demandId) && <option value={draft.demandId}>{post?.demandTitle ?? "Card atual"}</option>}{cards.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
          {draft.demandId && <div className="post-group post-media" role="group" aria-label="Mídias"><span>Mídias do card, na ordem escolhida</span>{files.length ? files.map((file) => { const order = draft.mediaFileIds.indexOf(file.id); return <button type="button" key={file.id} title={file.name} aria-pressed={order >= 0} onClick={() => change({ mediaFileIds: order >= 0 ? draft.mediaFileIds.filter((id) => id !== file.id) : [...draft.mediaFileIds, file.id] })}><MediaThumb demandId={draft.demandId} media={file} />{order >= 0 && <b>{order + 1}</b>}</button>; }) : <small>Este card não tem imagens nem vídeos. Anexe no card e volte aqui.</small>}</div>}
        </fieldset>
        {error && <p role="alert" className="dept-error">{error}</p>}
        <div className="post-actions">
          {editable && <button className="primary action-primary" disabled={busy || (Boolean(post) && !dirty)}>{busy ? "Salvando…" : post ? "Salvar" : "Criar rascunho"}</button>}
          {draft.demandId && <button type="button" className="small-button" onClick={() => { if (!dirty || window.confirm("Descartar o que não foi salvo?")) { onClose(); onOpenCard(draft.demandId); } }}>Abrir card</button>}
          {post && canCreate && <button type="button" className="small-button" disabled={busy || dirty} title="Cria uma cópia em rascunho, sem data" onClick={duplicate}>Duplicar</button>}
          {post?.canEdit && <button type="button" className="small-button danger-text" disabled={busy} onClick={remove}>Excluir</button>}
        </div>
        {dirty && post && ["approved", "in_review"].includes(post.status) && <small className="dept-hint">Mudar o conteúdo devolve a publicação para rascunho e pede nova aprovação.</small>}
      </form>
      <aside className="post-side">
        <div className="post-preview">
          <div className="post-preview-tabs">{draft.channels.map((value) => <button type="button" key={value} aria-pressed={value === shown} onClick={() => setChannel(value)}>{CHANNELS[value]!.short}</button>)}</div>
          <header><i style={{ background: company?.color ?? "var(--muted)" }} /><strong>{company?.name ?? "Sem empresa"}</strong><span>{FORMATS[draft.format]}</span></header>
          {draft.format !== "text" && <div className={`post-frame ${["reels", "stories"].includes(draft.format) ? "tall" : draft.format === "video" ? "wide" : ""}`}><MediaThumb demandId={draft.demandId} media={selected[0]} />{selected.length > 1 && <b>1/{selected.length}</b>}</div>}
          <p>{caption || "A legenda aparece aqui."}</p>
          {draft.firstComment && <p className="post-comment">{draft.firstComment}</p>}
          {limit && <small className={caption.length > limit ? "dept-error" : "dept-hint"}>{caption.length} de {limit} caracteres em {CHANNELS[shown]!.label}</small>}
        </div>
        {warnings.length > 0 && <div className="post-warnings" role="status"><strong>Confira antes de publicar</strong><ul>{warnings.map((text) => <li key={text}>{text}</li>)}</ul></div>}
        {post && post.actions.length > 0 && <div className="post-approval">
          {post.actions.some((item) => item === "approve" || item === "request_changes") && <label>Observação<textarea rows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.target.value)} /></label>}
          <div className="post-actions">{post.actions.map((action) => <button type="button" key={action} className={action === "approve" || action === "submit" ? "primary action-primary" : "small-button"} disabled={busy || dirty} onClick={() => act(action)}>{ACTIONS[action]}</button>)}</div>
          {dirty && <small className="dept-hint">Salve antes de mudar a etapa.</small>}
        </div>}
        {post?.history && <ol className="post-history">{[...post.history].reverse().map((item, index) => <li key={index}><strong>{item.name ?? "Pessoa removida"}</strong> {HISTORY[item.action]?.toLocaleLowerCase("pt-BR") ?? item.action} · {dateTimeLabel(item.at)}{item.note && <q>{item.note}</q>}</li>)}</ol>}
      </aside>
    </div>}
  </section></div>;
}
