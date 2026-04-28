import { Extension } from "@tiptap/core";

export interface PendingRange {
  from: number;
  to: number;
}

export interface AIContinueOptions {
  /**
   * Trigger streaming continuation. Returns the start position the caller
   * should anchor at; tokens are inserted by the caller into the editor.
   */
  onContinue: () => Promise<void> | void;
  onAccept: () => void;
  onReject: () => void;
}

/**
 * Wires keyboard shortcuts for the continue/accept/reject flow.
 * Streaming insertion is delegated to the host so the React component owns
 * the in-flight state (pending range, abort controller, dirty flag, ...).
 *
 *  Tab            → onContinue
 *  Mod-Enter      → onAccept
 *  Escape         → onReject
 */
export const AIContinue = Extension.create<AIContinueOptions>({
  name: "aiContinue",

  addOptions() {
    return {
      onContinue: () => {},
      onAccept: () => {},
      onReject: () => {},
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        void this.options.onContinue();
        return true;
      },
      "Mod-Enter": () => {
        this.options.onAccept();
        return true;
      },
      Escape: () => {
        this.options.onReject();
        return true;
      },
    };
  },
});
