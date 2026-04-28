export type Command =
  | { type: "continue"; blockId: string }
  | { type: "rewrite"; blockId: string; instruction: string }
  | { type: "ghost"; blockId: string; cursorOffset: number }
  | { type: "coherence-check" }
  | { type: "propose-meta-fields" }
  | {
      type: "init-outline";
      topic: string;
      docType: string;
      audience: string;
    }
  | { type: "refine-outline"; userMessage: string }
  | { type: "import-reference"; filePath: string };
