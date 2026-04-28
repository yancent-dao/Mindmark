/**
 * Compile-time guards for discriminated unions.
 * If a variant is added without updating these switches, tsc errors with
 * "Type 'X' is not assignable to type 'never'." This file emits no runtime code.
 */
import type { Command } from "./commands.js";
import type { Event } from "./events.js";
import type { Patch } from "./patches.js";

const _patch = (p: Patch): never => {
  switch (p.op) {
    case "block.insert":
    case "block.replace-content":
    case "meta.set":
    case "meta.remove":
    case "outline.replace":
      throw new Error("compile-time only");
    default: {
      const _exhaust: never = p;
      return _exhaust;
    }
  }
};

const _command = (c: Command): never => {
  switch (c.type) {
    case "continue":
    case "rewrite":
    case "ghost":
    case "coherence-check":
    case "propose-meta-fields":
    case "init-outline":
    case "refine-outline":
    case "import-reference":
      throw new Error("compile-time only");
    default: {
      const _exhaust: never = c;
      return _exhaust;
    }
  }
};

const _event = (e: Event): never => {
  switch (e.type) {
    case "patch":
    case "stream-token":
    case "stream-end":
    case "error":
    case "coherence-report":
    case "meta-field-proposed":
      throw new Error("compile-time only");
    default: {
      const _exhaust: never = e;
      return _exhaust;
    }
  }
};

export const __exhaustive_guards = { _patch, _command, _event };
