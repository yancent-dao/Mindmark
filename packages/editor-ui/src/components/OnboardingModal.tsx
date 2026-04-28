import { initOutline } from "@mindmark/agent-core";
import { type FormEvent, useEffect, useState } from "react";
import { useDocumentStore } from "../stores/document.js";
import { useSettingsStore } from "../stores/settings.js";

interface Props {
  open: boolean;
  onClose: () => void;
}

const TEMPLATES: { id: string; label: string; docType: string }[] = [
  { id: "blog", label: "博客", docType: "技术博客" },
  { id: "prd", label: "PRD", docType: "产品需求文档" },
  { id: "note", label: "笔记", docType: "学习笔记" },
  { id: "wechat", label: "公众号", docType: "公众号文章" },
  { id: "blank", label: "空白", docType: "" },
];

export function OnboardingModal({ open, onClose }: Props) {
  const newBlankDocument = useDocumentStore((s) => s.newBlankDocument);
  const setOutline = useDocumentStore((s) => s.setOutline);
  const upsertUserMeta = useDocumentStore((s) => s.upsertUserMeta);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const route = useSettingsStore((s) => s.route);

  const [template, setTemplate] = useState<string>("blog");
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTemplate("blog");
    setTopic("");
    setAudience("");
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

  const isBlank = template === "blank";
  const tpl = TEMPLATES.find((t) => t.id === template);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBlank) {
      newBlankDocument();
      onClose();
      return;
    }
    if (!topic.trim() || !audience.trim()) {
      setError("请填写主题与读者");
      return;
    }
    if (!apiKey) {
      setError("缺少 VITE_OPENROUTER_API_KEY");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const r = route("medium");
      const sections = await initOutline({
        apiKey,
        model: r.model,
        topic: topic.trim(),
        docType: tpl?.docType ?? "通用",
        audience: audience.trim(),
        ...(r.tools && { tools: r.tools }),
      });
      newBlankDocument();
      setOutline(sections);
      upsertUserMeta("topic", topic.trim());
      upsertUserMeta("audience", audience.trim());
      if (tpl?.docType) upsertUserMeta("doc_type", tpl.docType);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div
        className="modal onboarding"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>新建文档</h3>
        </div>
        <form className="onboarding-body" onSubmit={submit}>
          <div className="onboarding-templates">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tpl-btn ${template === t.id ? "active" : ""}`}
                onClick={() => setTemplate(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {!isBlank && (
            <>
              <label className="onboarding-field">
                <span>主题</span>
                <input
                  autoFocus
                  value={topic}
                  placeholder="例如：AI 协作的最佳实践"
                  onChange={(e) => setTopic(e.target.value)}
                />
              </label>
              <label className="onboarding-field">
                <span>读者</span>
                <input
                  value={audience}
                  placeholder="例如：5-10 年经验的技术管理者"
                  onChange={(e) => setAudience(e.target.value)}
                />
              </label>
              <p className="onboarding-hint">
                AI 会根据这些信息生成大纲（带每节意图与字数估算）。
              </p>
            </>
          )}
          {error && <div className="modal-error">{error}</div>}
          <div className="modal-buttons">
            <button type="button" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? "AI 生成大纲中…" : isBlank ? "创建空白" : "生成大纲"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
