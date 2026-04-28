import { type KeyboardEvent, useState } from "react";
import { useDocumentStore } from "../stores/document.js";
import { RefineOutlineModal } from "./RefineOutlineModal.js";
import { SectionRefinePopover } from "./SectionRefinePopover.js";

function outlineToMarkdownBody(
  outline: { title: string; intent: string; keyPoints: string[] }[],
): string {
  if (outline.length === 0) return "";
  return outline
    .map((s) => {
      const parts = [`## ${s.title.trim() || "新章节"}`];
      parts.push("");
      return parts.join("\n\n");
    })
    .join("\n\n");
}

interface InlineFieldProps {
  value: string;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  onCommit: (next: string) => void;
}

function InlineField({
  value,
  placeholder,
  className,
  multiline,
  onCommit,
}: InlineFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  const commit = () => {
    setEditing(false);
    if (draft.trim() !== value.trim()) onCommit(draft.trim());
  };

  if (!editing) {
    return (
      <button
        type="button"
        className={`inline-field ${className ?? ""} ${value ? "" : "empty"}`}
        onClick={() => {
          setDraft(value);
          setEditing(true);
        }}
      >
        {value || placeholder || "点击编辑"}
      </button>
    );
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setDraft(value);
      setEditing(false);
      return;
    }
    if (e.key === "Enter" && !multiline) {
      e.preventDefault();
      commit();
    }
    if (e.key === "Enter" && multiline && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      commit();
    }
  };

  if (multiline) {
    return (
      <textarea
        autoFocus
        className={`inline-input ${className ?? ""}`}
        value={draft}
        rows={2}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    );
  }
  return (
    <input
      autoFocus
      className={`inline-input ${className ?? ""}`}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
  );
}

interface WordsFieldProps {
  value?: number;
  onCommit: (next: number | undefined) => void;
}

function WordsField({ value, onCommit }: WordsFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value?.toString() ?? "");

  if (!editing) {
    return (
      <button
        type="button"
        className="outline-words-btn"
        title="点击修改字数估算"
        onClick={() => {
          setDraft(value?.toString() ?? "");
          setEditing(true);
        }}
      >
        {value ? `${value}字` : "字数"}
      </button>
    );
  }

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      if (value !== undefined) onCommit(undefined);
      return;
    }
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return;
    if (n !== value) onCommit(Math.round(n));
  };

  return (
    <input
      autoFocus
      type="number"
      min={0}
      max={100000}
      className="outline-words-input"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setEditing(false);
        }
      }}
    />
  );
}

export function OutlinePanel() {
  const outline = useDocumentStore((s) => s.document.outline);
  const updateSection = useDocumentStore((s) => s.updateSection);
  const removeSection = useDocumentStore((s) => s.removeSection);
  const addSection = useDocumentStore((s) => s.addSection);
  const setBodyAndReload = useDocumentStore((s) => s.setBodyAndReload);
  const bodyMarkdown = useDocumentStore((s) => s.bodyMarkdown);

  const [refineWholeOpen, setRefineWholeOpen] = useState(false);
  const [refiningSectionId, setRefiningSectionId] = useState<string | null>(null);

  const onImport = () => {
    const md = outlineToMarkdownBody(outline);
    if (!md) return;
    if (
      bodyMarkdown.trim() &&
      !window.confirm("当前编辑器有内容，导入大纲会覆盖。继续？")
    )
      return;
    setBodyAndReload(md);
  };

  const totalWords = outline.reduce(
    (sum, s) => sum + (s.estimatedWords ?? 0),
    0,
  );

  const updateKeyPoint = (sectionId: string, idx: number, next: string) => {
    const section = outline.find((s) => s.id === sectionId);
    if (!section) return;
    const trimmed = next.trim();
    let nextPoints: string[];
    if (!trimmed) {
      // Empty commit removes the point.
      nextPoints = section.keyPoints.filter((_, i) => i !== idx);
    } else {
      nextPoints = section.keyPoints.map((p, i) => (i === idx ? trimmed : p));
    }
    updateSection(sectionId, { keyPoints: nextPoints });
  };

  const removeKeyPoint = (sectionId: string, idx: number) => {
    const section = outline.find((s) => s.id === sectionId);
    if (!section) return;
    updateSection(sectionId, {
      keyPoints: section.keyPoints.filter((_, i) => i !== idx),
    });
  };

  const addKeyPoint = (sectionId: string) => {
    const section = outline.find((s) => s.id === sectionId);
    if (!section) return;
    updateSection(sectionId, {
      keyPoints: [...section.keyPoints, "新要点"],
    });
  };

  return (
    <aside className="outline-panel">
      <div className="outline-header">
        <h3>大纲</h3>
        {totalWords > 0 && (
          <span className="outline-total">≈{totalWords} 字</span>
        )}
      </div>

      {outline.length === 0 ? (
        <p className="outline-empty">点击「新建」让 AI 起一份带意图的大纲。</p>
      ) : (
        <>
          <div className="outline-actions">
            <button
              type="button"
              className="outline-import"
              onClick={onImport}
              title="将大纲转换为 H2 标题写入编辑器"
            >
              ↪ 导入到编辑器
            </button>
            <button
              type="button"
              className="outline-refine"
              onClick={() => setRefineWholeOpen(true)}
              title="让 AI 优化整份大纲"
            >
              ✨ AI 优化整体
            </button>
          </div>
          <ol className="outline-list">
            {outline.map((s, i) => {
              const siblings = outline.filter((o) => o.id !== s.id);
              return (
                <li key={s.id} className="outline-item">
                  <div className="outline-row">
                    <span className="outline-num">{i + 1}.</span>
                    <InlineField
                      value={s.title}
                      placeholder="章节标题"
                      className="outline-title"
                      onCommit={(v) => updateSection(s.id, { title: v })}
                    />
                    <WordsField
                      {...(s.estimatedWords !== undefined && {
                        value: s.estimatedWords,
                      })}
                      onCommit={(n) =>
                        updateSection(s.id, { estimatedWords: n })
                      }
                    />
                    <button
                      type="button"
                      className="section-refine-btn"
                      title="AI 优化此节"
                      onClick={() =>
                        setRefiningSectionId(
                          refiningSectionId === s.id ? null : s.id,
                        )
                      }
                    >
                      ✨
                    </button>
                    <button
                      type="button"
                      className="outline-remove"
                      title="删除"
                      onClick={() => removeSection(s.id)}
                    >
                      ×
                    </button>
                  </div>
                  <InlineField
                    value={s.intent}
                    placeholder="点击描述本节意图"
                    className="outline-intent"
                    multiline
                    onCommit={(v) => updateSection(s.id, { intent: v })}
                  />
                  <ul className="outline-points">
                    {s.keyPoints.map((p, j) => (
                      <li key={j} className="outline-point-item">
                        <InlineField
                          value={p}
                          placeholder="点击描述要点"
                          className="outline-point"
                          onCommit={(v) => updateKeyPoint(s.id, j, v)}
                        />
                        <button
                          type="button"
                          className="point-remove"
                          title="删除此要点"
                          onClick={() => removeKeyPoint(s.id, j)}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                    <li>
                      <button
                        type="button"
                        className="point-add"
                        onClick={() => addKeyPoint(s.id)}
                      >
                        + 要点
                      </button>
                    </li>
                  </ul>
                  {refiningSectionId === s.id && (
                    <SectionRefinePopover
                      section={s}
                      siblings={siblings}
                      onClose={() => setRefiningSectionId(null)}
                    />
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      <button type="button" className="outline-add" onClick={addSection}>
        + 添加章节
      </button>

      <RefineOutlineModal
        open={refineWholeOpen}
        onClose={() => setRefineWholeOpen(false)}
      />
    </aside>
  );
}
