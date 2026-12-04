import { type ClipboardEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { createClientId } from "../../clientId";
import { ValidatedForm } from "../../components/ValidatedForm";

type DraftImage = { file: File; url: string };
const extensions: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp",
  "image/gif": "gif", "image/tiff": "tiff", "image/x-tiff": "tiff",
};

export function CommentComposer({ initialText = "", hasImages = false, busy, onCancel, onPublish }: {
  initialText?: string;
  hasImages?: boolean;
  busy: boolean;
  onCancel?: () => void;
  onPublish: (text: string, images: File[], requestId: string) => Promise<boolean>;
}) {
  const [text, setText] = useState(initialText);
  const [images, setImages] = useState<DraftImage[]>([]);
  const [error, setError] = useState("");
  const urls = useRef(new Set<string>());
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);

  useEffect(() => {
    const allocated = urls.current;
    return () => { for (const url of allocated) URL.revokeObjectURL(url); allocated.clear(); };
  }, []);

  function release(url: string) {
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }

  function paste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const clipboard = event.clipboardData;
    const files = Array.from(clipboard.files);
    if (!files.length) {
      for (const item of Array.from(clipboard.items)) {
        const file = item.kind === "file" ? item.getAsFile() : null;
        if (file) files.push(file);
      }
    }
    const pictures = files.filter((file) => file.type.startsWith("image/"));
    if (!pictures.length) return;
    event.preventDefault();
    if (busy) return;
    const draft: DraftImage[] = [];
    let unsupported = false;
    for (const picture of pictures) {
      const ext = extensions[picture.type.toLowerCase()];
      if (!ext) { unsupported = true; continue; }
      const file = /\.[a-z\d]+$/i.test(picture.name) ? picture :
        new File([picture], (picture.name || "imagem-colada") + "." + ext, { type: picture.type });
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      draft.push({ file, url });
    }
    setError(unsupported ? "Use uma imagem PNG, JPEG, GIF, WebP ou TIFF." : "");
    setImages((current) => [...current, ...draft]);
    const plain = clipboard.getData("text/plain");
    if (plain) {
      const field = event.currentTarget;
      const next = field.value.slice(0, field.selectionStart) + plain + field.value.slice(field.selectionEnd);
      setText(next.slice(0, 5000));
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || submitting.current || (!text.trim() && !images.length && !hasImages)) return;
    submitting.current = true;
    try {
      requestId.current ??= createClientId();
      if (await onPublish(text.trim(), images.map((image) => image.file), requestId.current)) {
        images.forEach((image) => release(image.url));
        setImages([]); setText(""); setError(""); requestId.current = null;
      }
    } finally {
      submitting.current = false;
    }
  }

  return <ValidatedForm className={onCancel ? "comment-edit" : "comment-composer"} onSubmit={submit}>
    <textarea name="content" rows={onCancel ? 4 : 3} maxLength={5000}
      aria-label={onCancel ? "Editar comentário" : "Novo comentário"}
      placeholder="Escreva um comentário ou cole uma imagem…"
      required={!images.length && !hasImages} disabled={busy} value={text}
      onChange={(event) => setText(event.target.value)} onPaste={paste} />
    {images.length > 0 && <div className="comment-images" aria-label="Imagens para publicar">
      {images.map(({ file, url }) => <div className="comment-image" key={url}>
        <img src={url} alt={file.name} />
        <button type="button" disabled={busy} className="comment-image-remove" aria-label={"Remover " + file.name}
          onClick={() => { release(url); setImages((current) => current.filter((item) => item.url !== url)); }}>×</button>
      </div>)}
    </div>}
    {error && <div className="activity-error" role="alert">{error}</div>}
    <footer>
      {onCancel && <button type="button" disabled={busy} className="secondary compact" onClick={onCancel}>Cancelar</button>}
      <button className="primary action-primary" disabled={busy || (!text.trim() && !images.length && !hasImages)}>
        {busy ? "Salvando…" : onCancel ? "Salvar edição" : "Comentar"}
      </button>
    </footer>
  </ValidatedForm>;
}
