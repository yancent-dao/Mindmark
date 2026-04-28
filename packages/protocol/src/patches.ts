import type { Block, Origin, ProposedBy, Section } from "./document.js";

export type Patch =
  | { op: "block.insert"; afterBlockId: string; block: Block }
  | {
      op: "block.replace-content";
      blockId: string;
      newContent?: string;
      newOrigin?: Origin;
      asPending: boolean;
    }
  | {
      op: "meta.set";
      key: string;
      value: string;
      label?: string;
      origin?: Origin;
      proposedBy?: ProposedBy;
    }
  | { op: "meta.remove"; key: string }
  | { op: "outline.replace"; sections: Section[] };
