import { refineOutline } from "@mindmark/agent-core";
import { type FormEvent, useEffect, useState } from "react";
import { useDocumentStore } from "../stores/document.js";
import { useSettingsStore } from "../stores/settings.js";

interface Props {
  open: boolean;
  onClose: () => void;
}

const PRESETS: { label: string; instruction: string }[] = [
  { label: "更详细", instruction: "整体扩充，每节增加更多 key points 与意图细节" },
  { label: "更精简", instruction: "整体收敛，合并相近章节，去掉冗余内容" },
  { label: "调整顺序", instruction: "按读者认知路径重排章节顺序，使叙述更顺畅" },
  { label: "加一节实战", instruction: "新增一节实战案例或具体落地步骤" },
];

export function RefineOutlineModal({ open, onClose }: Props) {
  const outline = useDocumentStore((s) => s.document.outline);
  const setOutline = useDocumentStore((s) => s.setOutline);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const route = useSettingsStore((s) => s.route);

  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setInstruction("");
    setError(null);
    setBusy(false);
  }, [open]);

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

  const submit = async (instr: string) => {
    if (!apiKey) {
      setError("缺少 API Key");
      return;
    }
    if (!instr.trim()) {
      setError("请填写或选择优化指令");
      return;
    }
    if (outline.length === 0) {
      setError("当前没有大纲可优化。先生成或新增一些章节。");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const r = route("medium");
      const next = await refineOutline({
        apiKey,
        model: r.model,
        currentOutline: outline,
        instruction: instr.trim(),
        ...(r.tools && { tools: r.tools }),
      });
      if (next.length === 0) {
        setError("AI 没有返回可用的大纲。");
        return;
      }
      setOutline(next);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(instruction);
  };

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal refine" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>AI 优化大纲</h3>
          {busy && <span className="modal-streaming">生成中</span>}
        </div>
        <form className="onboarding-body" onSubmit={onSubmit}>
          <div className="refine-presets">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="tpl-btn"
                disabled={busy}
                onClick={() => void submit(p.instruction)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <label className="onboarding-field">
            <span>或自定义指令</span>
            <textarea
              autoFocus
              rows={3}
              value={instruction}
              placeholder="例如：把第 3 节合并到第 2 节；增加成本与团队规模的章节…"
              disabled={busy}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </label>
          {error && <div className="modal-error">{error}</div>}
          <div className="modal-buttons">
            <button type="button" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "AI 生成中…" : "应用"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
