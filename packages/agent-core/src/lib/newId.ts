// `crypto.randomUUID()` is a global in Node 19+ and all modern browsers; we
// declare it ambiently here to avoid pulling DOM/Node typings into agent-core
// (which must remain framework-agnostic per ARCHITECTURE §2.1).
declare const crypto: { randomUUID(): string };

export const newId = (): string => crypto.randomUUID();
