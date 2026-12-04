import { ValidatedForm } from "../../components/ValidatedForm";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";

import { api, messageFrom } from "../../api";
import playActionIcon from "../../assets/actions/play.svg";
import { ActionIcon } from "../../components/ActionIcon";

import { type DemandFile, previewUrl, uploadDemandFiles } from "./media";

type SignedFile = { url: string; expiresAt: string };

const acceptedTypes = [
  ".pdf",
  ".png",
  ".jpg",
  ".jpeg",
  ".tif",
  ".tiff",
  ".webp",
  ".gif",
  ".txt",
  ".md",
  ".csv",
  ".docx",
  ".xlsx",
  ".pptx",
  ".mp3",
  ".wav",
  ".m4a",
  ".mp4",
  ".webm",
  ".mov",
].join(",");

function fileDate(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function fileSize(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIcon(contentType: string) {
  if (contentType.startsWith("image/")) return "▧";
  if (contentType.startsWith("video/")) return <ActionIcon src={playActionIcon} className="file-play-icon" />;
  if (contentType.startsWith("audio/")) return "♪";
  if (contentType === "application/pdf") return "PDF";
  return "DOC";
}

type FilesPanelProps = {
  demandId: string;
  canManage: boolean;
  compact?: boolean;
  viewerOnly?: boolean;
  refreshKey: number;
  viewerId: string | null;
  onView: (id: string | null) => void;
  onFilesChanged: () => void | Promise<void>;
  onFileRemoved: (id: string) => void;
};

export function FilesPanel({ demandId, canManage, compact = false, viewerOnly = false, refreshKey,
  viewerId, onView, onFilesChanged, onFileRemoved }: FilesPanelProps) {
  const [files, setFiles] = useState<DemandFile[] | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState({ completed: 0, total: 0 });
  const [busy, setBusy] = useState("");
  const loadToken = useRef(0);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const imageFiles = files?.filter((item) => item.contentType.startsWith("image/")) ?? [];
  const viewerIndex = imageFiles.findIndex((file) => file.id === viewerId);
  const currentImage = imageFiles[viewerIndex];

  async function load() {
    const token = ++loadToken.current;
    setError("");
    try {
      const loaded = await api<DemandFile[]>(`/demands/${demandId}/files`);
      if (loadToken.current === token) setFiles(loaded);
    } catch (caught) {
      if (loadToken.current === token) setError(messageFrom(caught));
    }
  }

  useEffect(() => {
    void load();
    return () => { loadToken.current++; };
  }, [demandId, refreshKey]);

  useEffect(() => {
    if (!currentImage) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onView(null);
      if (event.key === "ArrowLeft") navigate(-1);
      if (event.key === "ArrowRight") navigate(1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [viewerId, currentImage, imageFiles.length]);

  function openViewer(item: DemandFile) {
    onView(item.id);
  }

  function navigate(direction: -1 | 1) {
    if (imageFiles.length > 1) onView(imageFiles[(viewerIndex + direction + imageFiles.length) % imageFiles.length]?.id ?? null);
  }

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    setSelectedFiles(Array.from(event.target.files ?? []));
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pendingFiles = Array.from(inputRef.current?.files ?? []);
    if (!pendingFiles.length) return;
    const form = event.currentTarget;
    setBusy("upload");
    setError("");
    setUploadProgress({ completed: 0, total: pendingFiles.length });
    try {
      const { created, failures } = await uploadDemandFiles(demandId, pendingFiles, (completed) =>
        setUploadProgress({ completed, total: pendingFiles.length }));
      if (created.length) {
        setFiles((current) => [...created.reverse(), ...(current ?? [])]);
        await onFilesChanged?.();
      }
      form.reset();
      setSelectedFiles([]);
      if (failures.length) setError(`${failures.length} arquivo${failures.length === 1 ? " não foi enviado" : "s não foram enviados"}: ${failures.join(" · ")}`);
    } finally {
      setBusy("");
      setUploadProgress({ completed: 0, total: 0 });
    }
  }

  const selectedLabel = selectedFiles.length === 0
    ? "Anexar"
    : selectedFiles.length === 1
      ? selectedFiles[0]?.name ?? "1 arquivo selecionado"
      : `${selectedFiles.length} arquivos selecionados`;
  const uploadLabel = busy === "upload"
    ? `Enviando ${Math.min(uploadProgress.completed + 1, uploadProgress.total)} de ${uploadProgress.total}…`
    : selectedFiles.length > 1
      ? "Enviar arquivos"
      : "Enviar arquivo";

  async function download(item: DemandFile) {
    setBusy(item.id);
    setError("");
    try {
      const signed = await api<SignedFile>(`/demands/${demandId}/files/${item.id}/download`, {
        method: "POST",
      });
      const anchor = document.createElement("a");
      anchor.href = signed.url;
      anchor.download = item.name;
      anchor.rel = "noopener";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setBusy("");
    }
  }

  async function remove(item: DemandFile) {
    if (!window.confirm(`Remover “${item.name}” desta demanda?`)) return;
    setBusy(item.id);
    setError("");
    try {
      await api(`/demands/${demandId}/files/${item.id}`, {
        method: "DELETE",
        body: JSON.stringify({ expectedRevision: item.revision }),
      });
      setFiles((current) => current?.filter((file) => file.id !== item.id) ?? []);
      onFileRemoved(item.id);
      if (currentImage?.id === item.id) {
        const remaining = imageFiles.filter((image) => image.id !== item.id);
        onView(remaining[Math.min(viewerIndex, remaining.length - 1)]?.id ?? null);
      }
      await onFilesChanged?.();
    } catch (caught) {
      setError(messageFrom(caught));
      await load();
    } finally {
      setBusy("");
    }
  }

  async function setCover(item: DemandFile) {
    setBusy(item.id);
    setError("");
    try {
      const updated = await api<DemandFile>(`/demands/${demandId}/files/${item.id}/cover`, {
        method: "POST",
        body: JSON.stringify({ expectedRevision: item.revision }),
      });
      setFiles((current) => current?.map((file) => file.id === item.id ? updated : { ...file, isCover: false }) ?? []);
      await onFilesChanged?.();
    } catch (caught) {
      setError(messageFrom(caught));
      await load();
    } finally {
      setBusy("");
    }
  }

  if (!files) {
    return (
      <section className="panel files-panel files-loading">
        {error ? (
          <div className="feature-preview">
            <span>!</span>
            <h3>Não foi possível carregar os arquivos</h3>
            <p>{error}</p>
            <button className="secondary compact" onClick={() => void load()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <span className="loader" aria-label="Carregando arquivos" />
        )}
      </section>
    );
  }

  const viewer = currentImage ? (
    <div className="file-viewer-backdrop" onClick={() => onView(null)}>
      <section className="file-viewer" role="dialog" aria-modal="true" aria-label={`Visualização de ${currentImage.name}`} onClick={(event) => event.stopPropagation()}>
        <header>
          <div><strong>{currentImage.name}</strong><span>Imagem {viewerIndex + 1} de {imageFiles.length}</span></div>
          <button type="button" onClick={() => onView(null)} aria-label="Fechar visualização">×</button>
        </header>
        <div className="file-viewer-stage">
          {imageFiles.length > 1 && <button type="button" className="file-viewer-nav previous" onClick={() => navigate(-1)} aria-label="Imagem anterior">‹</button>}
          <img key={currentImage.id} src={previewUrl(demandId, currentImage.id)} alt={currentImage.name} />
          {imageFiles.length > 1 && <button type="button" className="file-viewer-nav next" onClick={() => navigate(1)} aria-label="Próxima imagem">›</button>}
        </div>
        <footer>
          <div><strong>{fileSize(currentImage.sizeBytes)}</strong><span>{currentImage.uploaderName} · {fileDate(currentImage.createdAt)}</span></div>
          <div>
            {canManage && currentImage.canSetCover && <button type="button" className="file-viewer-cover" disabled={busy === currentImage.id || currentImage.isCover} onClick={() => void setCover(currentImage)}>{currentImage.isCover ? "✓ Capa atual" : "Usar como capa"}</button>}
            {currentImage.canDelete && <button type="button" className="file-viewer-delete" disabled={busy === currentImage.id} onClick={() => void remove(currentImage)}>Excluir arquivo</button>}
            <button type="button" className="file-viewer-download" disabled={busy === currentImage.id} onClick={() => void download(currentImage)}>{busy === currentImage.id ? "Preparando…" : "↓ Download"}</button>
          </div>
        </footer>
      </section>
    </div>
  ) : null;

  if (viewerOnly) return viewer ?? (
    <div className="activity-error" role="status">{error || "Esta imagem foi removida das mídias."} <button type="button" onClick={() => onView(null)}>Fechar</button></div>
  );

  if (compact) {
    return (
      <><section className="inline-files">
        <header><div><strong>Arquivos e mídias</strong><span>{files.length ? `${files.length} anexado${files.length === 1 ? "" : "s"}` : "Nenhum anexo"}</span></div>{canManage && <ValidatedForm onSubmit={upload}><label className="inline-file-add"><input ref={inputRef} type="file" accept={acceptedTypes} multiple disabled={busy === "upload"} onChange={chooseFiles} required /><span>＋</span>{selectedLabel}</label>{selectedFiles.length > 0 && <button disabled={busy === "upload"}>{busy === "upload" ? `${uploadProgress.completed}/${uploadProgress.total}` : "Enviar"}</button>}</ValidatedForm>}</header>
        {error && <div className="activity-error">{error}</div>}
        {files.length > 0 && <div className="inline-file-grid">{files.map((item) => { const image = item.contentType.startsWith("image/"); return <button type="button" key={item.id} onClick={() => image ? openViewer(item) : void download(item)} title={image ? `Visualizar ${item.name}` : `Baixar ${item.name}`}><span>{image ? <img src={previewUrl(demandId, item.id)} alt="" loading="lazy" /> : fileIcon(item.contentType)}</span><small>{item.name}</small></button>; })}</div>}
      </section>{viewer}</>
    );
  }

  return (
    <><section className="panel files-panel">
      <header className="files-head">
        <div>
          <span className="eyebrow dark">Documentos e mídias</span>
          <h3>Arquivos da demanda</h3>
          <p>Os anexos ficam em um bucket privado e cada download usa um link temporário.</p>
        </div>
        <span>{files.length} {files.length === 1 ? "arquivo" : "arquivos"}</span>
      </header>

      {canManage && (
        <ValidatedForm className="file-uploader" onSubmit={upload}>
          <label className="file-picker">
            <input
              ref={inputRef}
              type="file"
              name="file"
              accept={acceptedTypes}
               multiple
              disabled={busy === "upload"}
               onChange={chooseFiles}
              required
            />
            <span>＋</span>
            <strong>{selectedFiles.length ? selectedLabel : "Escolher arquivos"}</strong>
            <small>Selecione um ou vários arquivos · até 25 MB por arquivo</small>
          </label>
          <button className="primary action-primary" disabled={!selectedFiles.length || busy === "upload"}>
            {uploadLabel}
          </button>
        </ValidatedForm>
      )}

      {error && <div className="activity-error">{error}</div>}

      {!files.length ? (
        <div className="files-empty">
          <span>◫</span>
          <strong>Nenhum arquivo anexado</strong>
          <p>Briefings, artes, planilhas e entregas podem ser reunidos aqui.</p>
        </div>
      ) : (
        <div className="file-list">
          {files.map((item) => (
            <article key={item.id}>
              {item.contentType.startsWith("image/") ? <button type="button" className="file-icon file-open" onClick={() => openViewer(item)} title={`Visualizar ${item.name}`}><img src={previewUrl(demandId, item.id)} alt="" loading="lazy" /></button> : <span className="file-icon">{fileIcon(item.contentType)}</span>}
              <div className="file-copy">
                <strong title={item.name}>{item.name}</strong>
                <span>{fileSize(item.sizeBytes)} · {item.uploaderName} · {fileDate(item.createdAt)}{item.sourceLabel ? ` · Origem ${item.sourceLabel}` : ""}</span>
                <small title={item.sha256}>SHA-256 {item.sha256.slice(0, 16)}…</small>
              </div>
              <div className="file-actions">
                <button
                  className="secondary compact"
                  disabled={busy === item.id}
                  onClick={() => void download(item)}
                >
                  {busy === item.id ? "Preparando…" : "Baixar"}
                </button>
                {item.canDelete && (
                  <button
                    className="file-remove"
                    disabled={busy === item.id}
                    onClick={() => void remove(item)}
                  >
                    Remover
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>{viewer}</>
  );
}
