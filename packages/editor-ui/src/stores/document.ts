import {
  parseDocument,
  serializeDocument,
} from "@mindmark/agent-core";
import type { Document, MetaField, Section } from "@mindmark/protocol";
import { create } from "zustand";

export const META_FIELD_CAP = 10;

export type StreamState =
  | { kind: "idle" }
  | { kind: "streaming"; label: "continue" | "rewrite" }
  | { kind: "error"; message: string };

interface DocumentStore {
  document: Document;
  filename: string;
  fileHandle: FileSystemFileHandle | null;
  bodyMarkdown: string;
  dirty: boolean;
  streamState: StreamState;

  loadFromText: (filename: string, text: string) => void;
  setBodyMarkdown: (md: string) => void;
  serializeForSave: () => string;
  setFileHandle: (handle: FileSystemFileHandle | null) => void;
  markSaved: () => void;
  newBlankDocument: () => void;
  setStreamState: (s: StreamState) => void;

  upsertUserMeta: (key: string, value: string) => void;
  removeMeta: (key: string) => void;
  proposeMeta: (fields: { key: string; value: string }[]) => void;
  acceptProposedMeta: (key: string) => void;
  rejectProposedMeta: (key: string) => void;

  setOutline: (sections: Section[]) => void;
  updateSection: (
    id: string,
    patch: {
      title?: string;
      intent?: string;
      keyPoints?: string[];
      /** Pass `undefined` to clear the field. */
      estimatedWords?: number | undefined;
    },
  ) => void;
  replaceSection: (id: string, next: Section) => void;
  removeSection: (id: string) => void;
  addSection: () => void;

  /** Bumped when the editor content should be reloaded from `bodyMarkdown`. */
  reloadVersion: number;
  /** Replace editor body with `markdown`, keeping document id/meta/outline. */
  setBodyAndReload: (markdown: string) => void;
}

const blankDocument = (): Document => ({
  id: globalThis.crypto.randomUUID(),
  meta: [],
  outline: [],
  blocks: [],
  references: [],
  excludedMetaKeys: [],
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

const documentBodyToMarkdown = (doc: Document): string =>
  doc.blocks
    .filter((b) => b.origin !== "ai-pending")
    .map((b) => b.content.trimEnd())
    .join("\n\n");

export const useDocumentStore = create<DocumentStore>((set, get) => ({
  document: blankDocument(),
  filename: "untitled.md",
  fileHandle: null,
  bodyMarkdown: "",
  dirty: false,
  streamState: { kind: "idle" },
  reloadVersion: 0,

  loadFromText: (filename, text) => {
    const doc = parseDocument(text);
    set((state) => ({
      document: doc,
      filename,
      bodyMarkdown: documentBodyToMarkdown(doc),
      dirty: false,
      reloadVersion: state.reloadVersion + 1,
    }));
  },

  setBodyMarkdown: (md) => {
    const current = get().bodyMarkdown;
    if (current === md) return;
    set({ bodyMarkdown: md, dirty: true });
  },

  serializeForSave: () => {
    const { document, bodyMarkdown } = get();
    const synthetic = `---\nid: ${document.id}\n---\n\n${bodyMarkdown}\n`;
    const reparsedBody = parseDocument(synthetic);
    const merged: Document = {
      ...document,
      blocks: reparsedBody.blocks,
      updatedAt: Date.now(),
    };
    return serializeDocument(merged);
  },

  setFileHandle: (handle) => set({ fileHandle: handle }),

  markSaved: () => set({ dirty: false }),

  newBlankDocument: () => {
    const doc = blankDocument();
    set((state) => ({
      document: doc,
      filename: "untitled.md",
      fileHandle: null,
      bodyMarkdown: "",
      dirty: false,
      streamState: { kind: "idle" },
      reloadVersion: state.reloadVersion + 1,
    }));
  },

  setStreamState: (s) => set({ streamState: s }),

  upsertUserMeta: (key, value) => {
    const k = key.trim();
    if (!k) return;
    set((state) => {
      const doc = state.document;
      const idx = doc.meta.findIndex((m) => m.key === k);
      let nextMeta: MetaField[];
      if (idx >= 0) {
        nextMeta = doc.meta.map((m, i) =>
          i === idx ? { ...m, value, origin: "user" as const } : m,
        );
      } else {
        const persistedCount = doc.meta.filter(
          (m) => m.origin !== "ai-pending",
        ).length;
        if (persistedCount >= META_FIELD_CAP) return state;
        nextMeta = [
          ...doc.meta,
          { key: k, value, origin: "user" as const },
        ];
      }
      return { ...state, document: { ...doc, meta: nextMeta }, dirty: true };
    });
  },

  removeMeta: (key) => {
    set((state) => ({
      ...state,
      document: {
        ...state.document,
        meta: state.document.meta.filter((m) => m.key !== key),
      },
      dirty: true,
    }));
  },

  proposeMeta: (fields) => {
    set((state) => {
      const doc = state.document;
      const existing = new Set(doc.meta.map((m) => m.key));
      const excluded = new Set(doc.excludedMetaKeys);
      const persistedCount = doc.meta.filter(
        (m) => m.origin !== "ai-pending",
      ).length;
      let slots = META_FIELD_CAP - persistedCount;
      const additions: MetaField[] = [];
      for (const f of fields) {
        if (slots <= 0) break;
        const key = f.key.trim();
        if (!key || existing.has(key) || excluded.has(key)) continue;
        existing.add(key);
        additions.push({
          key,
          value: f.value,
          origin: "ai-pending",
          proposedBy: "writing",
        });
        slots--;
      }
      if (additions.length === 0) return state;
      return {
        ...state,
        document: { ...doc, meta: [...doc.meta, ...additions] },
      };
    });
  },

  acceptProposedMeta: (key) => {
    set((state) => {
      const doc = state.document;
      const idx = doc.meta.findIndex(
        (m) => m.key === key && m.origin === "ai-pending",
      );
      if (idx < 0) return state;
      const nextMeta = doc.meta.map((m, i) =>
        i === idx ? { ...m, origin: "ai-accepted" as const } : m,
      );
      return {
        ...state,
        document: { ...doc, meta: nextMeta },
        dirty: true,
      };
    });
  },

  rejectProposedMeta: (key) => {
    set((state) => ({
      ...state,
      document: {
        ...state.document,
        meta: state.document.meta.filter(
          (m) => !(m.key === key && m.origin === "ai-pending"),
        ),
        excludedMetaKeys: state.document.excludedMetaKeys.includes(key)
          ? state.document.excludedMetaKeys
          : [...state.document.excludedMetaKeys, key],
      },
      dirty: true,
    }));
  },

  setOutline: (sections) => {
    set((state) => ({
      ...state,
      document: { ...state.document, outline: sections },
      dirty: true,
    }));
  },

  updateSection: (id, patch) => {
    set((state) => ({
      ...state,
      document: {
        ...state.document,
        outline: state.document.outline.map((s) => {
          if (s.id !== id) return s;
          const next: Section = { ...s };
          if (patch.title !== undefined) next.title = patch.title;
          if (patch.intent !== undefined) next.intent = patch.intent;
          if (patch.keyPoints !== undefined) next.keyPoints = patch.keyPoints;
          if ("estimatedWords" in patch) {
            if (patch.estimatedWords === undefined) {
              delete next.estimatedWords;
            } else {
              next.estimatedWords = patch.estimatedWords;
            }
          }
          return next;
        }),
      },
      dirty: true,
    }));
  },

  replaceSection: (id: string, next: Section) => {
    set((state) => ({
      ...state,
      document: {
        ...state.document,
        outline: state.document.outline.map((s) =>
          s.id === id ? { ...next, id } : s,
        ),
      },
      dirty: true,
    }));
  },

  removeSection: (id) => {
    set((state) => ({
      ...state,
      document: {
        ...state.document,
        outline: state.document.outline.filter((s) => s.id !== id),
      },
      dirty: true,
    }));
  },

  addSection: () => {
    set((state) => ({
      ...state,
      document: {
        ...state.document,
        outline: [
          ...state.document.outline,
          {
            id: globalThis.crypto.randomUUID(),
            title: "新章节",
            intent: "",
            keyPoints: [],
            blockIds: [],
          },
        ],
      },
      dirty: true,
    }));
  },

  setBodyAndReload: (markdown) => {
    set((state) => ({
      ...state,
      bodyMarkdown: markdown,
      dirty: true,
      reloadVersion: state.reloadVersion + 1,
    }));
  },
}));
