export type {
  AIContext,
  Block,
  BlockType,
  Document,
  MetaField,
  Origin,
  ProposedBy,
  Reference,
  Section,
} from "./document.js";
export type { Patch } from "./patches.js";
export type { CoherenceIssue, Event } from "./events.js";
export type { Command } from "./commands.js";
export type { Dispatcher, QueryKey, Unsubscribe } from "./dispatcher.js";
export { assertDocumentShape } from "./validate.js";
