import {
  continueWriting,
  ghostWrite,
  rewriteText,
  stripInlineMarkdown,
  type RewritePreset,
} from "@mindmark/agent-core";
import Placeholder from "@tiptap/extension-placeholder";
import { type Editor as TiptapEditor, EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDocumentStore } from "../stores/document.js";
import { useReferencesStore } from "../stores/references.js";
import { useSettingsStore } from "../stores/settings.js";
import { AIContinue } from "../tiptap-bridge/extensions/ai-continue.js";
import { GhostText, ghostKey } from "../tiptap-bridge/extensions/ghost-text.js";
import { ThreeStateMark } from "../tiptap-bridge/extensions/three-state-mark.js";
import { htmlToMarkdown, markdownToHtml } from "../tiptap-bridge/markdown.js";
import { DiffModal } from "./DiffModal.js";
import { SelectionMenu } from "./SelectionMenu.js";

interface Props {
  contentKey: string | null;
}

interface PendingRange {
  from: number;
  to: number;
}

interface RewriteState {
  active: boolean;
  range: PendingRange;
  original: string;
  draft: string;
  streaming: boolean;
  error?: string;
  preset: RewritePreset;
  customInstruction?: string;
}

const GHOST_MIN_CONTEXT = 12;

const blankRewrite = (): RewriteState => ({
  active: false,
  range: { from: 0, to: 0 },
  original: "",
  draft: "",
  streaming: false,
  preset: "concise",
});

export function Editor({ contentKey }: Props) {
  const initialMarkdown = useDocumentStore((s) => s.bodyMarkdown);
  const setBodyMarkdown = useDocumentStore((s) => s.setBodyMarkdown);
  const setStreamState = useDocumentStore((s) => s.setStreamState);
  const apiKey = useSettingsStore((s) => s.apiKey);
  const route = useSettingsStore((s) => s.route);
  const ghostEnabled = useSettingsStore((s) => s.ghostEnabled);
  const ghostIdleMs = useSettingsStore((s) => s.ghostIdleMs);
  const referencesContext = useReferencesStore((s) => s.combinedContext);

  const pendingRef = useRef<PendingRange | null>(null);
  const continueAbortRef = useRef<AbortController | null>(null);
  const rewriteAbortRef = useRef<AbortController | null>(null);
  const ghostAbortRef = useRef<AbortController | null>(null);
  const ghostTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handlersRef = useRef<{
    continue: () => void;
    accept: () => void;
    reject: () => void;
  }>({ continue: () => {}, accept: () => {}, reject: () => {} });

  const [rewrite, setRewrite] = useState<RewriteState>(blankRewrite);

  const scheduleGhostRef = useRef<() => void>(() => {});

  const editor = useEditor({
    extensions: [
      StarterKit,
      ThreeStateMark,
      GhostText,
      Placeholder.configure({ placeholder: "开始写作（Tab 触发 AI 续写）…" }),
      AIContinue.configure({
        onContinue: () => handlersRef.current.continue(),
        onAccept: () => handlersRef.current.accept(),
        onReject: () => handlersRef.current.reject(),
      }),
    ],
    content: markdownToHtml(initialMarkdown),
    onUpdate: ({ editor: e }) => {
      // Skip Zustand sync while AI is streaming — we'd hammer the store on
      // every token AND trigger cross-component renders mid-loop. We catch
      // up once at stream-end / accept / reject.
      if (continueAbortRef.current || rewriteAbortRef.current) return;
      setBodyMarkdown(htmlToMarkdown(e.getHTML()));
      scheduleGhostRef.current();
    },
  });

  useEffect(() => {
    if (import.meta.env.DEV && editor) {
      (window as unknown as { __mindmarkEditor?: TiptapEditor }).__mindmarkEditor =
        editor;
    }
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    pendingRef.current = null;
    continueAbortRef.current?.abort();
    rewriteAbortRef.current?.abort();
    setRewrite(blankRewrite());
    setStreamState({ kind: "idle" });
    editor.commands.setContent(markdownToHtml(initialMarkdown));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentKey, editor]);

  const flushBodyMarkdown = useCallback(() => {
    if (!editor) return;
    setBodyMarkdown(htmlToMarkdown(editor.getHTML()));
  }, [editor, setBodyMarkdown]);

  // ── Ghost text (debounced inline suggestion) ─────────────────────────────

  const scheduleGhost = useCallback(() => {
    if (!editor || !apiKey || !ghostEnabled) return;
    if (ghostTimerRef.current) clearTimeout(ghostTimerRef.current);
    ghostAbortRef.current?.abort();
    ghostAbortRef.current = null;
    // Hide any existing ghost the moment user types
    const data = ghostKey.getState(editor.state);
    if (data?.visible) {
      editor.view.dispatch(editor.state.tr.setMeta(ghostKey, { type: "hide" }));
    }

    ghostTimerRef.current = setTimeout(async () => {
      if (!editor) return;
      if (continueAbortRef.current || rewriteAbortRef.current) return;
      const { from, empty } = editor.state.selection;
      if (!empty) return;
      const context = editor.state.doc.textBetween(0, from, "\n\n", " ");
      if (context.trim().length < GHOST_MIN_CONTEXT) return;

      const ctrl = new AbortController();
      ghostAbortRef.current = ctrl;
      try {
        const ghostRoute = route("small");
        const raw = await ghostWrite({
          apiKey,
          model: ghostRoute.model,
          context,
          signal: ctrl.signal,
        });
        const text = stripInlineMarkdown(raw);
        if (ctrl.signal.aborted || !text) return;
        // Cursor may have moved; verify before showing
        const { from: nowFrom, empty: stillEmpty } = editor.state.selection;
        if (!stillEmpty || nowFrom !== from) return;
        editor.view.dispatch(
          editor.state.tr.setMeta(ghostKey, {
            type: "show",
            text,
            pos: from,
          }),
        );
      } catch {
        // ignore — ghost is best-effort
      } finally {
        if (ghostAbortRef.current === ctrl) ghostAbortRef.current = null;
      }
    }, ghostIdleMs);
  }, [editor, apiKey, ghostEnabled, ghostIdleMs, route]);

  scheduleGhostRef.current = scheduleGhost;

  useEffect(() => {
    return () => {
      if (ghostTimerRef.current) clearTimeout(ghostTimerRef.current);
      ghostAbortRef.current?.abort();
    };
  }, []);

  // ── Continue (Tab) handlers ──────────────────────────────────────────────

  const reject = useCallback(() => {
    continueAbortRef.current?.abort();
    continueAbortRef.current = null;
    const range = pendingRef.current;
    if (!editor || !range) {
      setStreamState({ kind: "idle" });
      return;
    }
    editor.chain().focus().deleteRange(range).run();
    pendingRef.current = null;
    setStreamState({ kind: "idle" });
    flushBodyMarkdown();
  }, [editor, flushBodyMarkdown, setStreamState]);

  const accept = useCallback(() => {
    continueAbortRef.current?.abort();
    continueAbortRef.current = null;
    const range = pendingRef.current;
    if (!editor || !range) {
      setStreamState({ kind: "idle" });
      return;
    }
    editor
      .chain()
      .focus()
      .setTextSelection(range)
      .unsetMark("origin")
      .setMark("origin", { state: "ai-accepted" })
      .setTextSelection(range.to)
      .run();
    pendingRef.current = null;
    setStreamState({ kind: "idle" });
    flushBodyMarkdown();
  }, [editor, flushBodyMarkdown, setStreamState]);

  const startContinue = useCallback(async () => {
    if (!editor) return;
    if (!apiKey) {
      setStreamState({
        kind: "error",
        message: "缺少 VITE_OPENROUTER_API_KEY，请在 .env.local 配置。",
      });
      return;
    }
    if (continueAbortRef.current || rewriteAbortRef.current) return;
    if (pendingRef.current) accept();

    const { from } = editor.state.selection;
    const docContext = editor.state.doc.textBetween(0, from, "\n\n", " ");
    if (docContext.trim().length < 1) {
      setStreamState({ kind: "error", message: "先写点东西，AI 才能往下接。" });
      return;
    }
    const refsContext = referencesContext();
    const context = refsContext
      ? `${refsContext}\n\n---\n\n${docContext}`
      : docContext;

    const ctrl = new AbortController();
    continueAbortRef.current = ctrl;
    setStreamState({ kind: "streaming", label: "continue" });
    pendingRef.current = { from, to: from };

    const prevChar = editor.state.doc.textBetween(Math.max(0, from - 1), from);
    const needsSpace = prevChar && !/\s/.test(prevChar);

    let cursor = from;
    let firstToken = true;

    const r = route("medium");
    try {
      for await (const token of continueWriting({
        apiKey,
        model: r.model,
        context,
        signal: ctrl.signal,
        ...(r.tools && { tools: r.tools }),
      })) {
        if (ctrl.signal.aborted) return;
        const insert = firstToken && needsSpace ? ` ${token}` : token;
        firstToken = false;
        editor
          .chain()
          .insertContentAt(cursor, [
            {
              type: "text",
              text: insert,
              marks: [{ type: "origin", attrs: { state: "ai-pending" } }],
            },
          ])
          .run();
        cursor += insert.length;
        pendingRef.current = { from, to: cursor };
      }
      // Post-stream cleanup: strip any markdown markers the model emitted despite
      // the explicit "plain text only" instruction.
      const range = pendingRef.current;
      if (range) {
        const raw = editor.state.doc.textBetween(range.from, range.to);
        const cleaned = stripInlineMarkdown(raw);
        if (cleaned !== raw && cleaned.length > 0) {
          editor
            .chain()
            .focus()
            .setTextSelection(range)
            .deleteSelection()
            .insertContent([
              {
                type: "text",
                text: cleaned,
                marks: [{ type: "origin", attrs: { state: "ai-pending" } }],
              },
            ])
            .run();
          pendingRef.current = { from: range.from, to: range.from + cleaned.length };
        }
      }
      setStreamState({ kind: "idle" });
      flushBodyMarkdown();
    } catch (err) {
      if ((err as DOMException).name === "AbortError") {
        setStreamState({ kind: "idle" });
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      setStreamState({ kind: "error", message });
    } finally {
      continueAbortRef.current = null;
    }
  }, [editor, accept, flushBodyMarkdown, setStreamState, apiKey, route, referencesContext]);

  // ── Rewrite handlers ─────────────────────────────────────────────────────

  const startRewrite = useCallback(
    async (preset: RewritePreset, customInstruction?: string) => {
      if (!editor) return;
      if (!apiKey) {
        setRewrite((r) => ({
          ...r,
          active: true,
          error: "缺少 VITE_OPENROUTER_API_KEY",
          streaming: false,
        }));
        return;
      }
      const { from, to, empty } = editor.state.selection;
      if (empty) return;
      const original = editor.state.doc.textBetween(from, to, "\n\n", " ");
      if (!original.trim()) return;

      const ctrl = new AbortController();
      rewriteAbortRef.current?.abort();
      rewriteAbortRef.current = ctrl;

      setStreamState({ kind: "streaming", label: "rewrite" });
      const initial: RewriteState = {
        active: true,
        range: { from, to },
        original,
        draft: "",
        streaming: true,
        preset,
        ...(customInstruction !== undefined && { customInstruction }),
      };
      setRewrite(initial);

      const rRewrite = route("medium");
      try {
        for await (const token of rewriteText({
          apiKey,
          model: rRewrite.model,
          original,
          preset,
          ...(customInstruction !== undefined && { customInstruction }),
          signal: ctrl.signal,
          ...(rRewrite.tools && { tools: rRewrite.tools }),
        })) {
          if (ctrl.signal.aborted) return;
          setRewrite((r) =>
            r.active ? { ...r, draft: r.draft + token } : r,
          );
        }
        setRewrite((r) => (r.active ? { ...r, streaming: false } : r));
        setStreamState({ kind: "idle" });
      } catch (err) {
        if ((err as DOMException).name === "AbortError") {
          setStreamState({ kind: "idle" });
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        setRewrite((r) =>
          r.active ? { ...r, streaming: false, error: message } : r,
        );
        setStreamState({ kind: "error", message });
      } finally {
        rewriteAbortRef.current = null;
      }
    },
    [editor, setStreamState, apiKey, route],
  );

  const cancelRewrite = useCallback(() => {
    rewriteAbortRef.current?.abort();
    rewriteAbortRef.current = null;
    setRewrite(blankRewrite());
    setStreamState({ kind: "idle" });
  }, [setStreamState]);

  const acceptRewrite = useCallback(() => {
    if (!editor) return;
    rewriteAbortRef.current?.abort();
    rewriteAbortRef.current = null;
    if (!rewrite.active || !rewrite.draft.trim()) return;
    const { from, to } = rewrite.range;
    const draft = rewrite.draft;
    editor
      .chain()
      .focus()
      .setTextSelection({ from, to })
      .deleteSelection()
      .insertContent([
        {
          type: "text",
          text: draft,
          marks: [{ type: "origin", attrs: { state: "ai-pending" } }],
        },
      ])
      .run();
    pendingRef.current = { from, to: from + draft.length };
    setStreamState({ kind: "idle" });
    setRewrite(blankRewrite());
    flushBodyMarkdown();
  }, [editor, rewrite, flushBodyMarkdown, setStreamState]);

  // Refresh extension closures each render
  handlersRef.current = {
    continue: () => void startContinue(),
    accept,
    reject,
  };

  return (
    <>
      {editor && !rewrite.active && (
        <SelectionMenu
          editor={editor}
          onPreset={(preset) => void startRewrite(preset)}
          onCustom={(instr) => void startRewrite("custom", instr)}
        />
      )}
      <div className="editor-shell">
        <div className="editor">
          <EditorContent editor={editor} />
        </div>
      </div>
      {rewrite.active && (
        <DiffModal
          original={rewrite.original}
          draft={rewrite.draft}
          streaming={rewrite.streaming}
          {...(rewrite.error !== undefined && { error: rewrite.error })}
          onAccept={acceptRewrite}
          onCancel={cancelRewrite}
        />
      )}
    </>
  );
}
