import type { MetaField } from "./document.js";
import type { Patch } from "./patches.js";

export interface CoherenceIssue {
  type: "tone-drift" | "argument-conflict" | "outline-deviation" | "meta-mismatch";
  blockId: string;
  message: string;
  suggestedFix?: string;
}

export type Event =
  | { type: "patch"; patches: Patch[] }
  | { type: "stream-token"; commandId: string; token: string }
  | { type: "stream-end"; commandId: string }
  | { type: "error"; commandId: string; message: string }
  | { type: "coherence-report"; issues: CoherenceIssue[] }
  | { type: "meta-field-proposed"; field: MetaField; reason: string };
