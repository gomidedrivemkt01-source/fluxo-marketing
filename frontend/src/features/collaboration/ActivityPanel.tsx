import { ActionMenu } from "../../components/ActionMenu";
import { CommentComposer } from "./CommentComposer";
import { previewUrl } from "../files/media";
import { useEffect, useMemo, useRef, useState } from "react";

import { api, messageFrom } from "../../api";

type ActivityItem = {
  id: string;
  itemType: "comment" | "event";
  images: { id: string; name: string }[];
  kind: string;
  summary: string;
  content: string | null;
  actorId: string;
  actorName: string;
  actorAvatarUrl: string | null;
  revision: number | null;
  editedAt: string | null;
  deletedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
};

type ActivityPage = { items: ActivityItem[]; nextCursor: string | null; nextId: string | null };
type Watcher = {
  id: string;
  name: string;
  avatarUrl: string | null;
  addedAt: string;
  isCurrentUser: boolean;
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function ActivityAvatar({ name, url }: { name: string; url: string | null }) {
  return (
    <span className="activity-avatar" aria-label={name} title={name}>
      {url ? <img src={url} alt="" /> : initials(name)}
    </span>
  );
}

function activityDate(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function ActivityPanel({ demandId, canComment, compact = false, onView, onMediaChanged, removedFiles }: {
  demandId: string; canComment: boolean; compact?: boolean; onView: (id: string) => void;
  onMediaChanged: () => void; removedFiles: ReadonlySet<string>;
}) {
  const request = useRef(0);
  const [activity, setActivity] = useState<ActivityPage | null>(null);
  const [watchers, setWatchers] = useState<Watcher[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ActivityItem | null>(null);
  const [mode, setMode] = useState<"comments" | "history">(compact ? "comments" : "history");

  const following = useMemo(
    () => watchers?.some((watcher) => watcher.isCurrentUser) ?? false,
    [watchers],
  );
  const feedUrl = "/demands/" + demandId + "/activity?itemType=" + (mode === "comments" ? "comment" : "event");

  async function load() {
    const token = ++request.current;
    setError("");
    try {
      const [activityPage, watcherList] = await Promise.all([
        api<ActivityPage>(feedUrl),
        api<Watcher[]>(`/demands/${demandId}/watchers`),
      ]);
      if (token !== request.current) return;
      setActivity(activityPage);
      setWatchers(watcherList);
    } catch (caught) {
      if (token === request.current) setError(messageFrom(caught));
    }
  }

  useEffect(() => {
    setActivity(null);
    setEditing(null);
    void load();
    return () => { request.current++; };
  }, [feedUrl]);

  async function publish(text: string, images: File[], requestId: string, item?: ActivityItem) {
    setBusy(true);
    setError("");
    const token = request.current;
    try {
      const path = "/demands/" + demandId + "/comments" + (item ? "/" + item.id : "");
      let body: FormData | string;
      if (images.length) {
        body = new FormData();
        body.set("content", text);
        body.set("requestId", requestId);
        if (item) body.set("expectedRevision", String(item.revision));
        for (const image of images) body.append("images", image);
      } else {
        body = JSON.stringify({ content: text, expectedRevision: item?.revision });
      }
      const saved = await api<ActivityItem>(path + (images.length ? "/with-images" : ""), {
        method: item ? "PUT" : "POST", body,
      });
      if (request.current !== token) return true;
      setActivity((page) => {
        if (!page) return page;
        const exists = page.items.some((entry) => entry.id === saved.id && entry.itemType === "comment");
        return { ...page, items: exists ? page.items.map((entry) => entry.id === saved.id ? saved : entry) : [saved, ...page.items] };
      });
      setEditing(null);
      if (images.length) onMediaChanged();
      return true;
    } catch (caught) {
      setError(messageFrom(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function removeComment(item: ActivityItem) {
    if (!item.revision || !window.confirm("Remover este comentário da atividade?")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/demands/${demandId}/comments/${item.id}`, {
        method: "DELETE",
        body: JSON.stringify({ expectedRevision: item.revision }),
      });
      await load();
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFollowing() {
    setBusy(true);
    setError("");
    try {
      await api(`/demands/${demandId}/watchers/me`, {
        method: following ? "DELETE" : "PUT",
      });
      await load();
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!activity?.nextCursor) return;
    const token = request.current;
    setBusy(true);
    setError("");
    try {
      const page = await api<ActivityPage>(
        feedUrl + "&before=" + encodeURIComponent(activity.nextCursor) + (activity.nextId ? "&beforeId=" + activity.nextId : ""),
      );
      if (request.current !== token) return;
      setActivity((current) => {
        if (!current) return page;
        const known = new Set(current.items.map((item) => `${item.itemType}:${item.id}`));
        return {
          items: [...current.items, ...page.items.filter((item) => !known.has(`${item.itemType}:${item.id}`))],
          nextCursor: page.nextCursor,
          nextId: page.nextId,
        };
      });
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!activity || !watchers) {
    return (
      <section className={`${compact ? "overview-block compact-activity" : "panel"} activity-panel activity-loading`}>
        {error ? (
          <div className="feature-preview">
            <span>!</span>
            <h3>Não foi possível carregar a atividade</h3>
            <p>{error}</p>
            <button className="secondary compact" onClick={() => void load()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <span className="loader" aria-label="Carregando atividade" />
        )}
      </section>
    );
  }

  return (
    <section className={`${compact ? "overview-block compact-activity" : "panel"} activity-panel`}>
      <header className="activity-head">
        <div>
          <h3>{compact ? "Conversa e histórico" : "Atividade da demanda"}</h3>
          {!compact && <p>Comentários e alterações importantes permanecem no mesmo histórico.</p>}
        </div>
        <div className="watcher-control">
          <div className="watcher-stack" aria-label={`${watchers.length} acompanhantes`}>
            {watchers.slice(0, 4).map((watcher) => (
              <ActivityAvatar key={watcher.id} name={watcher.name} url={watcher.avatarUrl} />
            ))}
            {watchers.length > 4 && <span className="watcher-more">+{watchers.length - 4}</span>}
          </div>
          <button
            className={following ? "secondary compact following" : "secondary compact"}
            disabled={busy || !canComment}
            onClick={() => void toggleFollowing()}
          >
            {following ? "Acompanhando" : "Acompanhar"}
          </button>
        </div>
      </header>

      <div className="activity-mode compact-activity-navigation"><ActionMenu label="Visualização da atividade" disabled={busy} items={[
        { label: "Comentários", selected: mode === "comments", onSelect: () => setMode("comments") },
        { label: "Histórico", selected: mode === "history", onSelect: () => setMode("history") },
      ]}>{mode === "comments" ? "Comentários" : "Histórico"}</ActionMenu></div>

      {canComment && mode === "comments" && (
        <CommentComposer busy={busy} onPublish={publish} />
      )}

      {error && <div className="activity-error">{error}</div>}

      <div className="activity-feed">
        {!activity.items.length ? (
          <div className="activity-empty">
            <span>◌</span>
            <strong>Nenhuma atividade registrada</strong>
            <p>{mode === "comments" ? "O primeiro comentário da demanda aparecerá aqui." : "A próxima alteração importante aparecerá aqui."}</p>
          </div>
        ) : (
          activity.items.map((item) => (
            <article
              className={item.itemType === "comment" ? "activity-item comment-item" : "activity-item event-item"}
              key={`${item.itemType}:${item.id}`}
            >
              {item.itemType === "comment" ? (
                <ActivityAvatar name={item.actorName} url={item.actorAvatarUrl} />
              ) : (
                <span className="event-icon">↻</span>
              )}
              <div className="activity-body">
                <div className="activity-meta">
                  <strong>{item.actorName}</strong>
                  <time>{activityDate(item.createdAt)}</time>
                  {item.editedAt && !item.deletedAt && <em>Editado</em>}
                </div>
                {editing?.id === item.id ? (
                  <CommentComposer key={item.id} initialText={item.content ?? ""} busy={busy}
                    hasImages={item.images.some((image) => !removedFiles.has(image.id))}
                    onCancel={() => setEditing(null)} onPublish={(text, images, id) => publish(text, images, id, item)} />
                ) : item.itemType === "comment" ? (
                  <p className={item.deletedAt ? "comment-deleted" : "comment-text"}>
                    {item.deletedAt ? "Comentário removido." : item.content || (item.images.some((image) => !removedFiles.has(image.id)) ? null : "Imagem removida das mídias.")}
                  </p>
                ) : (
                  <p className="event-summary">{item.summary}</p>
                )}
                {!item.deletedAt && item.images.some((image) => !removedFiles.has(image.id)) && <div className="comment-images">
                  {item.images.filter((image) => !removedFiles.has(image.id)).map((image) => <div className="comment-image" key={image.id}>
                    <button type="button" className="comment-image-open" onClick={() => onView(image.id)} aria-label={"Visualizar " + image.name}>
                      <img src={previewUrl(demandId, image.id)} alt={image.name} loading="lazy" decoding="async" />
                    </button>
                  </div>)}
                </div>}
                {item.itemType === "comment" && !item.deletedAt && editing?.id !== item.id && (
                  (item.canEdit || item.canDelete) && <div className="comment-actions"><ActionMenu label={`Opções do comentário de ${item.actorName}`} disabled={busy} items={[
                    ...(item.canEdit ? [{ label: "Editar comentário", onSelect: () => setEditing(item) }] : []),
                    ...(item.canDelete ? [{ label: "Remover comentário", danger: true, onSelect: () => void removeComment(item) }] : []),
                  ]}>Opções</ActionMenu></div>
                )}
              </div>
            </article>
          ))
        )}
      </div>

      {activity.nextCursor && (
        <button className="activity-more" disabled={busy} onClick={() => void loadMore()}>
          {busy ? "Carregando…" : mode === "comments" ? "Carregar comentários anteriores" : "Carregar atividades anteriores"}
        </button>
      )}
    </section>
  );
}
