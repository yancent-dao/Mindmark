import { create } from "zustand";

export interface Reference {
  id: string;
  filename: string;
  content: string;
  enabled: boolean;
  importedAt: number;
}

interface ReferencesStore {
  refs: Reference[];
  add: (filename: string, content: string) => void;
  toggle: (id: string) => void;
  remove: (id: string) => void;
  clear: () => void;
  /** Concatenate enabled refs into a single context string for prompts. */
  combinedContext: () => string;
}

export const useReferencesStore = create<ReferencesStore>((set, get) => ({
  refs: [],
  add: (filename, content) =>
    set((state) => ({
      refs: [
        ...state.refs,
        {
          id: globalThis.crypto.randomUUID(),
          filename,
          content,
          enabled: true,
          importedAt: Date.now(),
        },
      ],
    })),
  toggle: (id) =>
    set((state) => ({
      refs: state.refs.map((r) => (r.id === id ? { ...r, enabled: !r.enabled } : r)),
    })),
  remove: (id) =>
    set((state) => ({ refs: state.refs.filter((r) => r.id !== id) })),
  clear: () => set({ refs: [] }),
  combinedContext: () => {
    const enabled = get().refs.filter((r) => r.enabled);
    if (enabled.length === 0) return "";
    return enabled
      .map(
        (r) =>
          `### Reference: ${r.filename}\n${r.content.slice(0, 4000)}`,
      )
      .join("\n\n");
  },
}));
