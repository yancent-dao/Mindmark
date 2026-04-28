import type { Editor as TiptapEditor } from "@tiptap/react";
import { type FormEvent, useEffect, useRef, useState } from "react";

interface Props {
  editor: TiptapEditor;
  /** Called when user picks a preset. */
  onPreset: (preset: "concise" | "detailed") => void;
  /** Called when user submits a custom instruction. */
  onCustom: (instruction: string) => void;
  /** When true, hide the menu (e.g., a rewrite is already in flight). */
  hidden?: boolean;
}

interface Pos {
  top: number;
  left: number;
}

export function SelectionMenu({ editor, onPreset, onCustom, hidden }: Props) {
  const [pos, setPos] = useState<Pos | null>(null);
  const [editing, setEditing] = useState(false);
  const [customText, setCustomText] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  // Mirror `editing` so the long-lived editor event handlers see the latest value.
  const editingRef = useRef(false);
  useEffect(() => {
    editingRef.current = editing;
  }, [editing]);

  useEffect(() => {
    const update = () => {
      // While the user is typing a custom instruction, the input has stolen
      // focus from the editor — keep the bubble pinned where it was.
      if (editingRef.current) return;
      if (hidden) {
        setPos(null);
        return;
      }
      const { from, empty } = editor.state.selection;
      if (empty) return;
      const c = editor.view.coordsAtPos(from);
      // Clamp top so the menu never escapes the viewport when the selection is
      // near the document start.
      const top = Math.max(8, c.top - 48);
      const left = Math.max(8, Math.min(window.innerWidth - 320, c.left));
      setPos({ top, left });
    };
    const hide = () => {
      // Delay so a click on a bubble button still registers before blur teardown.
      setTimeout(() => {
        if (editingRef.current) return;
        setPos(null);
      }, 150);
    };
    editor.on("selectionUpdate", update);
    editor.on("focus", update);
    editor.on("blur", hide);
    return () => {
      editor.off("selectionUpdate", update);
      editor.off("focus", update);
      editor.off("blur", hide);
    };
  }, [editor, hidden]);

  useEffect(() => {
    if (hidden) {
      setPos(null);
      setEditing(false);
    }
  }, [hidden]);

  // Click-outside closes the bubble (only relevant during edit mode).
  useEffect(() => {
    if (!editing) return;
    const onDown = (e: MouseEvent) => {
      const node = containerRef.current;
      if (node && !node.contains(e.target as Node)) {
        setEditing(false);
        setCustomText("");
        setPos(null);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [editing]);

  if (!pos) return null;

  const submitCustom = (e: FormEvent) => {
    e.preventDefault();
    const text = customText.trim();
    if (!text) return;
    setCustomText("");
    setEditing(false);
    onCustom(text);
  };

  return (
    <div
      ref={containerRef}
      className="bubble"
      style={{ position: "fixed", top: pos.top, left: pos.left }}
      onMouseDown={(e) => {
        // Preserve editor focus + selection only when interacting with the
        // preset buttons. The custom-instruction input MUST be allowed to take
        // focus, so don't preventDefault on the input itself.
        const target = e.target as HTMLElement;
        if (target.tagName !== "INPUT") e.preventDefault();
      }}
    >
      {!editing ? (
        <>
          <button onClick={() => onPreset("concise")}>更简洁</button>
          <button onClick={() => onPreset("detailed")}>更详细</button>
          <button onClick={() => setEditing(true)}>自定义…</button>
        </>
      ) : (
        <form onSubmit={submitCustom}>
          <input
            autoFocus
            value={customText}
            placeholder="例如：翻译成英文 / 用更口语化的语气"
            onChange={(e) => setCustomText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                setCustomText("");
              }
            }}
          />
          <button type="submit">应用</button>
        </form>
      )}
    </div>
  );
}
