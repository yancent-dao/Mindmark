import { refineSection } from "@mindmark/agent-core";
import type { Section } from "@mindmark/protocol";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useDocumentStore } from "../stores/document.js";
import { useSettingsStore } from "../stores/settings.js";

interface Props {
  section: Section;
  siblings: Section[];
  onClose: () => void;
}

const PRESETS = [
  { label: "更具体", instruction: "把意图与要点写得更具体、更可执行" },
  { label: "改风格", instruction: "用问答式或案例式重新表达本节" },
  { label: "缩短", instruction: "把字数估算减半，要点合并" },
  { label: "扩充", instruction: "扩充本节，增加 1-2 个新的要点与论据" },
];

export function SectionRefinePopover({ section, siblings, onClose }: Props) {
  const replaceSection = useDocumentStore((s) => s.replaceSection);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const route = useSettingsStore((s) => s.route);

  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const node = containerRef.current;
      if (node && !node.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const submit = async (instr: string) => {
    if (!apiKey) {
      setError("缺少 API Key");
      return;
    }
    if (!instr.trim()) {
      setError("请填写或选择指令");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const r = route("medium");
      const next = await refineSection({
        apiKey,
        model: r.model,
        currentSection: section,
        siblings: siblings.map((s) => ({ title: s.title, intent: s.intent })),
        instruction: instr.trim(),
        ...(r.tools && { tools: r.tools }),
      });
      if (!next) {
        setError("AI 没有返回可用的章节。");
        return;
      }
      replaceSection(section.id, next);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(instruction);
  };

  return (
    <div className="section-refine-pop" ref={containerRef}>
      <div className="section-refine-presets">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={busy}
            onClick={() => void submit(p.instruction)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <form onSubmit={onFormSubmit}>
        <input
          autoFocus
          value={instruction}
          placeholder="自定义指令（Enter 提交）"
          disabled={busy}
          onChange={(e) => setInstruction(e.target.value)}
        />
      </form>
      {busy && <div className="section-refine-busy">AI 生成中…</div>}
      {error && <div className="section-refine-error">{error}</div>}
    </div>
  );
}
