import { coherenceCheck } from "@mindmark/agent-core";
import type { CoherenceIssue } from "@mindmark/protocol";
import { useCallback, useEffect, useState } from "react";
import { CoherenceReport } from "./components/CoherenceReport.js";
import { Editor } from "./components/Editor.js";
import { MetaPanel } from "./components/MetaPanel.js";
import { OnboardingModal } from "./components/OnboardingModal.js";
import { OutlinePanel } from "./components/OutlinePanel.js";
import { SettingsModal } from "./components/SettingsModal.js";
import { openMarkdownFile, saveMarkdownFile } from "./file-io.js";
import { useDocumentStore } from "./stores/document.js";
import { useSettingsStore } from "./stores/settings.js";

export default function App() {
  const filename = useDocumentStore((s) => s.filename);
  const dirty = useDocumentStore((s) => s.dirty);
  const documentId = useDocumentStore((s) => s.document.id);
  const reloadVersion = useDocumentStore((s) => s.reloadVersion);
  const meta = useDocumentStore((s) => s.document.meta);
  const outline = useDocumentStore((s) => s.document.outline);
  const bodyMarkdown = useDocumentStore((s) => s.bodyMarkdown);
  const fileHandle = useDocumentStore((s) => s.fileHandle);
  const streamState = useDocumentStore((s) => s.streamState);
  const loadFromText = useDocumentStore((s) => s.loadFromText);
  const setFileHandle = useDocumentStore((s) => s.setFileHandle);
  const markSaved = useDocumentStore((s) => s.markSaved);
  const serializeForSave = useDocumentStore((s) => s.serializeForSave);

  const apiKey = useSettingsStore((s) => s.apiKey);
  const route = useSettingsStore((s) => s.route);

  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [coherence, setCoherence] = useState<{
    open: boolean;
    loading: boolean;
    error: string | null;
    issues: CoherenceIssue[];
  }>({ open: false, loading: false, error: null, issues: [] });

  const onOpen = useCallback(async () => {
    const result = await openMarkdownFile();
    if (!result) return;
    loadFromText(result.filename, result.text);
    setFileHandle(result.handle);
  }, [loadFromText, setFileHandle]);

  const onSave = useCallback(async () => {
    const text = serializeForSave();
    const handle = await saveMarkdownFile(
      text,
      filename ?? "untitled.md",
      fileHandle,
    );
    if (handle) setFileHandle(handle);
    markSaved();
  }, [filename, fileHandle, markSaved, serializeForSave, setFileHandle]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === "s") {
        e.preventDefault();
        void onSave();
        return;
      }
      if (mod && e.key === ",") {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        void runCoherence();
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // runCoherence has stable deps via useCallback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSave]);

  const runCoherence = useCallback(async () => {
    if (!apiKey) {
      setCoherence({
        open: true,
        loading: false,
        error: "缺少 VITE_OPENROUTER_API_KEY",
        issues: [],
      });
      return;
    }
    if (!bodyMarkdown.trim()) {
      setCoherence({
        open: true,
        loading: false,
        error: "文档为空，没什么可体检的。",
        issues: [],
      });
      return;
    }
    setCoherence({ open: true, loading: true, error: null, issues: [] });
    try {
      const r = route("large");
      const issues = await coherenceCheck({
        apiKey,
        model: r.model,
        body: bodyMarkdown,
        metaSummary: meta
          .filter((m) => m.origin !== "ai-pending")
          .map((m) => `${m.key}: ${m.value}`)
          .join("\n"),
        outlineSummary: outline
          .map((s) => `${s.title} — ${s.intent}`)
          .join("\n"),
        ...(r.tools && { tools: r.tools }),
      });
      setCoherence({ open: true, loading: false, error: null, issues });
    } catch (err) {
      setCoherence({
        open: true,
        loading: false,
        error: err instanceof Error ? err.message : String(err),
        issues: [],
      });
    }
  }, [bodyMarkdown, meta, outline, apiKey, route]);

  return (
    <div className="app">
      <div className="toolbar">
        <button onClick={() => setOnboardingOpen(true)}>新建</button>
        <button onClick={onOpen}>打开…</button>
        <button onClick={onSave} title="Cmd/Ctrl+S">保存</button>
        <button onClick={runCoherence} title="全文体检（Cmd/Ctrl+Shift+L）">
          体检
        </button>
        <button
          className="toolbar-settings"
          onClick={() => setSettingsOpen(true)}
          title="设置（Cmd/Ctrl+,）"
        >
          ⚙ 设置
        </button>
        {streamState.kind !== "idle" && (
          <span
            className={`status ${streamState.kind === "streaming" ? "streaming" : ""} ${
              streamState.kind === "error" ? "error" : ""
            }`}
          >
            {streamState.kind === "streaming" &&
              (streamState.label === "rewrite" ? "AI 重写中" : "AI 续写中")}
            {streamState.kind === "error" && streamState.message}
          </span>
        )}
        {!apiKey && (
          <span className="api-warning" onClick={() => setSettingsOpen(true)}>
            未配置 API Key →
          </span>
        )}
        <span className="filename">
          <span className={dirty ? "dirty" : ""}>{filename}</span>
        </span>
      </div>
      <div className="workspace">
        <OutlinePanel />
        <Editor contentKey={`${documentId}-${reloadVersion}`} />
        <MetaPanel />
      </div>
      <OnboardingModal
        open={onboardingOpen}
        onClose={() => setOnboardingOpen(false)}
      />
      <CoherenceReport
        open={coherence.open}
        loading={coherence.loading}
        error={coherence.error}
        issues={coherence.issues}
        onClose={() => setCoherence((c) => ({ ...c, open: false }))}
      />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
