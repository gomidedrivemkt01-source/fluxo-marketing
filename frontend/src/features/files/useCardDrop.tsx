import { type DragEvent, useEffect, useRef, useState } from "react";
import { uploadDemandFiles } from "./media";
import "./card-media.css";

export function useCardDrop(demandId: string, canUpload: boolean, onUploaded: () => void | Promise<void>) {
  const depth = useRef(0);
  const queue = useRef(Promise.resolve());
  const mounted = useRef(false);
  const [over, setOver] = useState(false);
  const [notice, setNotice] = useState("");

  function reset() {
    depth.current = 0;
    setOver(false);
  }

  useEffect(() => {
    mounted.current = true;
    window.addEventListener("dragend", reset);
    window.addEventListener("drop", reset);
    window.addEventListener("blur", reset);
    return () => {
      mounted.current = false;
      window.removeEventListener("dragend", reset);
      window.removeEventListener("drop", reset);
      window.removeEventListener("blur", reset);
    };
  }, []);

  function accepts(event: DragEvent) {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return false;
    event.preventDefault();
    event.dataTransfer.dropEffect = canUpload ? "copy" : "none";
    return canUpload;
  }

  function onDrop(event: DragEvent) {
    reset();
    if (!accepts(event)) return;
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) return;
    queue.current = queue.current.then(async () => {
      if (mounted.current) setNotice("Enviando arquivos…");
      const { created, failures } = await uploadDemandFiles(demandId, files);
      if (!mounted.current) return;
      const count = created.length;
      const summary = count === 1 ? "1 arquivo adicionado às mídias." : count + " arquivos adicionados às mídias.";
      setNotice([count > 0 ? summary : "", ...failures].filter(Boolean).join(" · "));
      if (count) await onUploaded();
    }).catch(() => {
      if (mounted.current) setNotice("Confira as mídias do card e tente novamente.");
    });
  }

  return {
    handlers: {
      onDragEnter(event: DragEvent) {
        if (!accepts(event)) return;
        depth.current++;
        setOver(true);
      },
      onDragOver: accepts,
      onDragLeave() {
        if (depth.current > 0 && --depth.current === 0) setOver(false);
      },
      onDrop,
    },
    feedback: <>
      {over && <div className="card-drop-overlay" role="status"><strong>Solte para adicionar às mídias</strong></div>}
      {notice && <div className="card-upload-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Fechar aviso de upload">×</button></div>}
    </>,
  };
}
