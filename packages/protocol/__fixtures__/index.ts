import type { Document } from "../src/index.js";
import emptyDoc from "./empty-doc.json" with { type: "json" };
import minimalBlog from "./minimal-blog.json" with { type: "json" };
import withPendingBlock from "./with-pending-block.json" with { type: "json" };
import withAcceptedBlock from "./with-accepted-block.json" with { type: "json" };
import excludedMeta from "./excluded-meta.json" with { type: "json" };

export const fixtures = {
  emptyDoc: emptyDoc as Document,
  minimalBlog: minimalBlog as Document,
  withPendingBlock: withPendingBlock as Document,
  withAcceptedBlock: withAcceptedBlock as Document,
  excludedMeta: excludedMeta as Document,
} as const;

export const persistedFixtures = {
  emptyDoc: fixtures.emptyDoc,
  minimalBlog: fixtures.minimalBlog,
  withAcceptedBlock: fixtures.withAcceptedBlock,
  excludedMeta: fixtures.excludedMeta,
} as const;
