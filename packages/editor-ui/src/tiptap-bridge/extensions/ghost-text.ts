import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

interface GhostState {
  visible: boolean;
  text: string;
  pos: number;
}

type GhostMeta =
  | { type: "show"; text: string; pos: number }
  | { type: "hide" };

export const ghostKey = new PluginKey<GhostState>("mindmark-ghost");

const initialState: GhostState = { visible: false, text: "", pos: 0 };

export interface GhostTextOptions {
  onAccept?: (text: string) => void;
}

/**
 * Cursor-style inline ghost text. The decoration is a widget — purely visual,
 * not part of the document. Show via `editor.view.dispatch(tr.setMeta(ghostKey,
 * { type: 'show', text, pos }))`. Tab accepts (real text inserted), Esc hides,
 * any doc edit / selection change auto-hides.
 */
export const GhostText = Extension.create<GhostTextOptions>({
  name: "ghostText",
  priority: 200, // higher than AIContinue (100 default) so Tab here goes first

  addOptions() {
    return { onAccept: () => {} };
  },

  addProseMirrorPlugins() {
    const onAccept = this.options.onAccept;
    return [
      new Plugin<GhostState>({
        key: ghostKey,
        state: {
          init: () => initialState,
          apply: (tr, value) => {
            const meta = tr.getMeta(ghostKey) as GhostMeta | undefined;
            if (meta?.type === "show") {
              return { visible: true, text: meta.text, pos: meta.pos };
            }
            if (meta?.type === "hide") {
              return initialState;
            }
            // Any document or selection change invalidates the suggestion.
            if ((tr.docChanged || tr.selectionSet) && value.visible) {
              return initialState;
            }
            return value;
          },
        },
        props: {
          decorations: (state) => {
            const data = ghostKey.getState(state);
            if (!data?.visible) return DecorationSet.empty;
            const span = document.createElement("span");
            span.className = "ghost-text";
            span.textContent = data.text;
            return DecorationSet.create(state.doc, [
              Decoration.widget(data.pos, span, { side: 1 }),
            ]);
          },
          handleKeyDown(view, event) {
            const state = ghostKey.getState(view.state);
            if (!state?.visible) return false;
            if (event.key === "Tab") {
              event.preventDefault();
              const tr = view.state.tr.insertText(state.text, state.pos);
              tr.setMeta(ghostKey, { type: "hide" });
              view.dispatch(tr);
              onAccept?.(state.text);
              return true;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              view.dispatch(view.state.tr.setMeta(ghostKey, { type: "hide" }));
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});
