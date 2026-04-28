import { type DragEvent, useState } from "react";
import { useReferencesStore } from "../stores/references.js";

const ACCEPT_EXTENSIONS = [".md", ".markdown", ".txt"];

function acceptable(filename: string): boolean {
  const lower = filename.toLowerCase();
  return ACCEPT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function ReferencesPanel() {
  const refs = useReferencesStore((s) => s.refs);
  const add = useReferencesStore((s) => s.add);
  const toggle = useReferencesStore((s) => s.toggle);
  const remove = useReferencesStore((s) => s.remove);

  const [dropping, setDropping] = useState(false);

  const onDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropping(false);
    const files = [...(e.dataTransfer.files ?? [])].filter((f) => acceptable(f.name));
    for (const file of files) {
      add(file.name, await file.text());
    }
  };

  const onPickFile = async () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ACCEPT_EXTENSIONS.join(",");
    input.multiple = true;
    input.onchange = async () => {
      for (const file of [...(input.files ?? [])]) {
        if (!acceptable(file.name)) continue;
        add(file.name, await file.text());
      }
    };
    input.click();
  };

  return (
    <div className="refs-section">
      <div
        className={`refs-drop ${dropping ? "active" : ""}`}
        onDragEnter={(e) => {
          e.preventDefault();
          setDropping(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => setDropping(false)}
        onDrop={onDrop}
      >
        拖入 .md / .txt 作为参考资料，或
        <button type="button" className="refs-pick" onClick={onPickFile}>
          选择文件
        </button>
      </div>
      {refs.length > 0 && (
        <ul className="refs-list">
          {refs.map((r) => (
            <li
              key={r.id}
              className={`refs-item ${r.enabled ? "" : "refs-disabled"}`}
            >
              <label className="refs-toggle">
                <input
                  type="checkbox"
                  checked={r.enabled}
                  onChange={() => toggle(r.id)}
                />
                <span className="refs-name">{r.filename}</span>
                <span className="refs-size">
                  {(r.content.length / 1024).toFixed(1)}k
                </span>
              </label>
              <button
                className="refs-remove"
                title="移除"
                onClick={() => remove(r.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
