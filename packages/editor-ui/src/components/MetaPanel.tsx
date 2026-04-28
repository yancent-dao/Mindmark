import { proposeMetaFields } from "@mindmark/agent-core";
import { type FormEvent, useState } from "react";
import { META_FIELD_CAP, useDocumentStore } from "../stores/document.js";
import { useSettingsStore } from "../stores/settings.js";
import { ReferencesPanel } from "./ReferencesPanel.js";

export function MetaPanel() {
  const meta = useDocumentStore((s) => s.document.meta);
  const excludedKeys = useDocumentStore((s) => s.document.excludedMetaKeys);
  const bodyMarkdown = useDocumentStore((s) => s.bodyMarkdown);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const route = useSettingsStore((s) => s.route);
  const upsertUserMeta = useDocumentStore((s) => s.upsertUserMeta);
  const removeMeta = useDocumentStore((s) => s.removeMeta);
  const proposeMeta = useDocumentStore((s) => s.proposeMeta);
  const acceptProposedMeta = useDocumentStore((s) => s.acceptProposedMeta);
  const rejectProposedMeta = useDocumentStore((s) => s.rejectProposedMeta);

  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [proposing, setProposing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persistedCount = meta.filter((m) => m.origin !== "ai-pending").length;
  const atCap = persistedCount >= META_FIELD_CAP;

  const onAdd = (e: FormEvent) => {
    e.preventDefault();
    if (!newKey.trim() || !newValue.trim()) return;
    upsertUserMeta(newKey, newValue);
    setNewKey("");
    setNewValue("");
  };

  const onPropose = async () => {
    if (!apiKey) {
      setError("缺少 VITE_OPENROUTER_API_KEY");
      return;
    }
    if (atCap) {
      setError(`字段已达上限 (${META_FIELD_CAP})`);
      return;
    }
    setError(null);
    setProposing(true);
    try {
      const r = route("medium");
      const fields = await proposeMetaFields({
        apiKey,
        model: r.model,
        documentExcerpt: bodyMarkdown.slice(0, 2000),
        existingKeys: meta.map((m) => m.key),
        excludedKeys,
        maxProposals: 3,
        ...(r.tools && { tools: r.tools }),
      });
      if (fields.length === 0) {
        setError("AI 暂时没有新的字段建议。");
      } else {
        proposeMeta(fields);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProposing(false);
    }
  };

  return (
    <aside className="meta-panel">
      <div className="meta-header">
        <h3>元信息</h3>
        <span className="meta-count">
          {persistedCount}/{META_FIELD_CAP}
        </span>
      </div>

      <ul className="meta-list">
        {meta.length === 0 && (
          <li className="meta-empty">暂无字段，添加文档目的、读者、风格等。</li>
        )}
        {meta.map((m) => (
          <li key={m.key} className={`meta-item meta-${m.origin}`}>
            <div className="meta-row">
              <div className="meta-key">{m.key}</div>
              {m.origin === "ai-pending" ? (
                <div className="meta-actions">
                  <button
                    title="接受"
                    onClick={() => acceptProposedMeta(m.key)}
                  >
                    ✓
                  </button>
                  <button
                    title="拒绝（不再提议此字段）"
                    onClick={() => rejectProposedMeta(m.key)}
                  >
                    ✗
                  </button>
                </div>
              ) : (
                <button
                  className="meta-remove"
                  title="删除"
                  onClick={() => removeMeta(m.key)}
                >
                  ×
                </button>
              )}
            </div>
            {m.origin === "ai-pending" ? (
              <div className="meta-value meta-value-pending">{m.value}</div>
            ) : (
              <input
                className="meta-value"
                value={m.value}
                onChange={(e) => upsertUserMeta(m.key, e.target.value)}
              />
            )}
          </li>
        ))}
      </ul>

      <form className="meta-add" onSubmit={onAdd}>
        <input
          placeholder="字段名（如 audience）"
          value={newKey}
          disabled={atCap}
          onChange={(e) => setNewKey(e.target.value)}
        />
        <input
          placeholder="值"
          value={newValue}
          disabled={atCap}
          onChange={(e) => setNewValue(e.target.value)}
        />
        <button type="submit" disabled={atCap || !newKey.trim() || !newValue.trim()}>
          添加
        </button>
      </form>

      <button
        className="meta-propose"
        onClick={onPropose}
        disabled={proposing || atCap}
      >
        {proposing ? "AI 思考中…" : "AI 提议字段"}
      </button>
      {error && <div className="meta-error">{error}</div>}

      <div className="meta-divider">参考资料</div>
      <ReferencesPanel />
    </aside>
  );
}
