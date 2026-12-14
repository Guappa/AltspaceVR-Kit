import type { SaveDefinition } from "./saveRules.ts";

// The world's save slots the server checks, by slot name; a slot not listed keeps whatever the page sends.
export const SAVES: Readonly<Record<string, SaveDefinition>> = {};
