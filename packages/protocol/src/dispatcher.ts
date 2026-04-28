import type { Command } from "./commands.js";
import type { Event } from "./events.js";

export type Unsubscribe = () => void;

export type QueryKey = "implicit-preferences" | "session-stats";

export interface Dispatcher {
  send(cmd: Command): Promise<{ commandId: string }>;
  stream(cmd: Command): AsyncIterable<Event>;
  on<T extends Event["type"]>(
    type: T,
    handler: (e: Extract<Event, { type: T }>) => void,
  ): Unsubscribe;
  query(key: QueryKey): Promise<unknown>;
}
