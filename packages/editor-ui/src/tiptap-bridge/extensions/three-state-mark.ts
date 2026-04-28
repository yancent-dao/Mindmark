import { Mark, mergeAttributes } from "@tiptap/core";

export type OriginState = "user" | "ai-pending" | "ai-accepted";

/**
 * Three-state mark per ARCHITECTURE §5.2. Applied as inline span attributes
 * (`data-origin="..."`) so CSS can render the purple/accented look.
 *
 * `user` is the implicit default — text without this mark is treated as user.
 */
export const ThreeStateMark = Mark.create({
  name: "origin",
  inclusive: false,
  spanning: true,

  addAttributes() {
    return {
      state: {
        default: "user" as OriginState,
        parseHTML: (el) => el.getAttribute("data-origin") ?? "user",
        renderHTML: (attrs) => ({ "data-origin": attrs.state }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-origin]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },
});
