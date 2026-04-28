import { useEffect } from "react";

interface Props {
  original: string;
  draft: string;
  streaming: boolean;
  error?: string;
  onAccept: () => void;
  onCancel: () => void;
}

/**
 * Side-by-side preview of an AI rewrite. Streaming text fills the right column
 * as tokens arrive. ✓ inserts the new version into the editor as ai-pending
 * (per PRD §5.2 — the in-editor confirmation comes after).
 */
export function DiffModal({
  original,
  draft,
  streaming,
  error,
  onAccept,
  onCancel,
}: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
        return;
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.stopPropagation();
        if (!streaming && draft) onAccept();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [draft, streaming, onAccept, onCancel]);

  return (
    <div className="modal-overlay" onMouseDown={onCancel}>
      <div
        className="modal"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>重写预览</h3>
          {streaming && <span className="modal-streaming">生成中…</span>}
        </div>
        <div className="diff">
          <div className="diff-col">
            <div className="diff-label">原文</div>
            <div className="diff-text">{original}</div>
          </div>
          <div className="diff-col">
            <div className="diff-label">新文</div>
            <div className="diff-text diff-text-new">
              {draft || (streaming ? "" : "（无输出）")}
            </div>
          </div>
        </div>
        {error && <div className="modal-error">{error}</div>}
        <div className="modal-buttons">
          <button onClick={onCancel}>取消 (Esc)</button>
          <button
            onClick={onAccept}
            disabled={streaming || !draft.trim()}
            className="primary"
          >
            接受 (Cmd+Enter)
          </button>
        </div>
      </div>
    </div>
  );
}
