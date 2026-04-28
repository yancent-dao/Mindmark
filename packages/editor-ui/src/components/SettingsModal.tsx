import { type FormEvent, useEffect, useState } from "react";
import { ALL_MODEL_IDS, POPULAR_MODELS } from "../lib/openrouter-models.js";
import { useSettingsStore } from "../stores/settings.js";

const CUSTOM = "__custom__";

interface ModelPickerProps {
  value: string;
  onChange: (next: string) => void;
}

function ModelPicker({ value, onChange }: ModelPickerProps) {
  const isPopular = ALL_MODEL_IDS.includes(value);
  const [mode, setMode] = useState<"preset" | "custom">(
    isPopular || !value ? "preset" : "custom",
  );

  const onSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const v = e.target.value;
    if (v === CUSTOM) {
      setMode("custom");
      return;
    }
    setMode("preset");
    onChange(v);
  };

  return (
    <div className="model-picker">
      <select value={mode === "custom" ? CUSTOM : value} onChange={onSelect}>
        {POPULAR_MODELS.map((group) => (
          <optgroup key={group.provider} label={group.provider}>
            {group.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={CUSTOM}>自定义…</option>
      </select>
      {mode === "custom" && (
        <input
          type="text"
          placeholder="provider/model-id"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
}

interface Draft {
  apiKey: string;
  modelMedium: string;
  modelSmall: string;
  modelLarge: string;
  ghostEnabled: boolean;
  ghostIdleMs: number;
  webSearchEnabled: boolean;
}

export function SettingsModal({ open, onClose }: Props) {
  const setSettings = useSettingsStore((s) => s.set);

  const [draft, setDraft] = useState<Draft>(() => {
    const s = useSettingsStore.getState();
    return {
      apiKey: s.apiKey,
      modelMedium: s.modelMedium,
      modelSmall: s.modelSmall,
      modelLarge: s.modelLarge,
      ghostEnabled: s.ghostEnabled,
      ghostIdleMs: s.ghostIdleMs,
      webSearchEnabled: s.webSearchEnabled,
    };
  });

  useEffect(() => {
    if (!open) return;
    const s = useSettingsStore.getState();
    setDraft({
      apiKey: s.apiKey,
      modelMedium: s.modelMedium,
      modelSmall: s.modelSmall,
      modelLarge: s.modelLarge,
      ghostEnabled: s.ghostEnabled,
      ghostIdleMs: s.ghostIdleMs,
      webSearchEnabled: s.webSearchEnabled,
    });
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSettings(draft);
    onClose();
  };

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal settings" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>设置</h3>
        </div>
        <form className="settings-body" onSubmit={submit}>
          <label className="settings-field">
            <span>OpenRouter API Key</span>
            <input
              type="password"
              value={draft.apiKey}
              placeholder="sk-or-..."
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
            />
            <small>
              本地保存（localStorage）。Tauri 集成（P6）后将迁移到系统钥匙串。
            </small>
          </label>

          <fieldset className="settings-models">
            <legend>模型</legend>
            <label className="settings-field">
              <span>Medium（续写 / 重写 / 大纲 / 元信息）</span>
              <ModelPicker
                value={draft.modelMedium}
                onChange={(v) => setDraft({ ...draft, modelMedium: v })}
              />
            </label>
            <label className="settings-field">
              <span>Small（Ghost 提示）</span>
              <ModelPicker
                value={draft.modelSmall}
                onChange={(v) => setDraft({ ...draft, modelSmall: v })}
              />
            </label>
            <label className="settings-field">
              <span>Large（全文体检）</span>
              <ModelPicker
                value={draft.modelLarge}
                onChange={(v) => setDraft({ ...draft, modelLarge: v })}
              />
            </label>
          </fieldset>

          <fieldset className="settings-ghost">
            <legend>Ghost 设置</legend>
            <label className="settings-checkbox">
              <input
                type="checkbox"
                checked={draft.ghostEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, ghostEnabled: e.target.checked })
                }
              />
              <span>开启自动 Ghost 续写</span>
            </label>
            <label className="settings-field">
              <span>触发延迟（毫秒）</span>
              <input
                type="number"
                min={500}
                max={5000}
                step={100}
                value={draft.ghostIdleMs}
                onChange={(e) =>
                  setDraft({ ...draft, ghostIdleMs: Number(e.target.value) })
                }
              />
            </label>
          </fieldset>

          <fieldset className="settings-ghost">
            <legend>联网搜索</legend>
            <label className="settings-checkbox">
              <input
                type="checkbox"
                checked={draft.webSearchEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, webSearchEnabled: e.target.checked })
                }
              />
              <span>启用网页搜索（OpenRouter :online）</span>
            </label>
            <small style={{ fontSize: 12, color: "var(--muted)" }}>
              开启后所有 AI 调用会附加 <code>:online</code> 后缀，由 OpenRouter
              自动接入网页搜索（背后用 Exa）。在模型本身计费之外按搜索结果数收费，约
              $4 / 1000 结果。
            </small>
          </fieldset>

          <div className="modal-buttons">
            <button type="button" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="primary">
              保存
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
