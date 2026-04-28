export type Origin = "user" | "ai-pending" | "ai-accepted";

export type ProposedBy = "onboarding" | "behavior" | "writing";

export interface MetaField {
  key: string;
  /** Display-only; UI derives from key when absent. Not persisted. */
  label?: string;
  value: string;
  origin: Origin;
  proposedBy?: ProposedBy;
}

export interface Section {
  id: string;
  title: string;
  intent: string;
  keyPoints: string[];
  estimatedWords?: number;
  blockIds: string[];
  parentId?: string;
}

export type BlockType =
  | "paragraph"
  | "heading"
  | "list"
  | "code"
  | "quote"
  | "mermaid";

export interface AIContext {
  prompt: string;
  modelId: string;
  generatedAt: number;
}

export interface Block {
  id: string;
  type: BlockType;
  content: string;
  origin: Origin;
  sectionId: string;
  aiContext?: AIContext;
}

export interface Reference {
  id: string;
  filename: string;
  filePath: string;
  content: string;
  importedAt: number;
}

export interface Document {
  id: string;
  meta: MetaField[];
  outline: Section[];
  blocks: Block[];
  references: Reference[];
  excludedMetaKeys: string[];
  createdAt: number;
  updatedAt: number;
}
