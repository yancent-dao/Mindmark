import type { CoherenceIssue } from "@mindmark/protocol";
import { useEffect } from "react";

interface Props {
  open: boolean;
  loading: boolean;
  error: string | null;
  issues: CoherenceIssue[];
  onClose: () => void;
}

const TYPE_LABEL: Record<CoherenceIssue["type"], string> = {
  "tone-drift": "风格漂移",
  "argument-conflict": "论点冲突",
  "outline-deviation": "偏离大纲",
  "meta-mismatch": "违反元信息",
};

export function CoherenceReport({ open, loading, error, issues, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal coherence" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>全文体检</h3>
          {loading && <span className="modal-streaming">分析中</span>}
        </div>
        <div className="coherence-body">
          {error && <div className="modal-error">{error}</div>}
          {!loading && !error && issues.length === 0 && (
            <p className="coherence-empty">未发现明显问题。</p>
          )}
          {issues.length > 0 && (
            <ul className="coherence-list">
              {issues.map((issue, i) => (
                <li key={i} className={`coherence-item type-${issue.type}`}>
                  <div className="coherence-row">
                    <span className="coherence-tag">{TYPE_LABEL[issue.type]}</span>
                    {issue.blockId !== "unknown" && (
                      <span className="coherence-block">{issue.blockId}</span>
                    )}
                  </div>
                  <div className="coherence-message">{issue.message}</div>
                  {issue.suggestedFix && (
                    <div className="coherence-fix">建议：{issue.suggestedFix}</div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="modal-buttons">
          <button onClick={onClose}>关闭 (Esc)</button>
        </div>
      </div>
    </div>
  );
}
