import { isCount } from "../math/readers.ts";
import { TEXT } from "../text.ts";
import type { DeviceStorage } from "./deviceStorage.ts";

// the settings version a world starts at; it raises it in `resetAt` only to reset a field whose default stayed the same
const FIRST_VERSION = 1;

export interface SavedChoicesOptions<Fields extends object> {
  storage: DeviceStorage;
  key: string;
  defaults: Fields;
  // a field's version here outranks every choice of it saved under an older version, for a field whose meaning changed
  resetAt?: Partial<Record<keyof Fields & string, number>>;
  // reads a save made before settings carried a version into the fields whose values still read right
  unversioned?: (saved: unknown) => Readonly<Record<string, unknown>>;
}

export interface SavedChoices<Fields extends object> {
  // the fields this player chose that still stand, as kept on the device: the caller checks each value
  chosen(): Readonly<Record<string, unknown>>;
  choose(changed: Partial<Fields>): void;
}

interface SavedChoice {
  value: unknown;
  against: unknown;
}

type ResetAt = Readonly<Record<string, number | undefined>>;

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const sameSaved = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);

const resetSince = (resetAt: ResetAt, field: string, savedVersion: number): boolean =>
  (resetAt[field] ?? FIRST_VERSION) > savedVersion;

// a choice stands while the world's default for it is the one it was chosen against, or it had none and still has none, and no reset came after it
function standingChoices(saved: unknown, defaults: Readonly<Record<string, unknown>>, resetAt: ResetAt): Record<string, unknown> {
  if (!isFields(saved) || !isCount(saved.version) || !isFields(saved.chosen)) return {};
  const standing: Record<string, unknown> = {};
  for (const [field, choice] of Object.entries(saved.chosen)) {
    if (!isFields(choice) || !Object.hasOwn(choice, "value")) continue;
    if (resetSince(resetAt, field, saved.version) || !sameSaved(choice.against, defaults[field])) continue;
    standing[field] = choice.value;
  }
  return standing;
}

// a save from before versions kept every field, so only a value away from today's default is the player's choice
function unversionedChoices(
  fields: Readonly<Record<string, unknown>>,
  defaults: Readonly<Record<string, unknown>>,
  resetAt: ResetAt,
): Record<string, unknown> {
  const standing: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(fields)) {
    if (!Object.hasOwn(defaults, field) || resetSince(resetAt, field, FIRST_VERSION) || sameSaved(value, defaults[field])) {
      continue;
    }
    standing[field] = value;
  }
  return standing;
}

function settingsVersion(key: string, resetAt: ResetAt): number {
  for (const [field, version] of Object.entries(resetAt)) {
    if (version !== undefined && !isCount(version)) throw new Error(TEXT.savedChoices.resetNotCount(key, field, version));
  }
  return Math.max(FIRST_VERSION, ...Object.values(resetAt).filter(isCount));
}

// Each choice is kept with the default it was chosen against, so a default the world changes reaches players who only left it alone.
export function savedChoices<Fields extends object>(options: SavedChoicesOptions<Fields>): SavedChoices<Fields> {
  const defaults = options.defaults as Readonly<Record<string, unknown>>;
  const resetAt: ResetAt = options.resetAt ?? {};
  const version = settingsVersion(options.key, resetAt);
  const keep = (chosen: Readonly<Record<string, unknown>>): void => {
    const saved: Record<string, SavedChoice> = {};
    for (const [field, value] of Object.entries(chosen)) saved[field] = { value, against: defaults[field] };
    options.storage.write(options.key, { version, chosen: saved });
  };
  const saved = options.storage.read(options.key);
  const fromBeforeVersions = saved !== null && !(isFields(saved) && Object.hasOwn(saved, "version"));
  let chosen = Object.freeze(
    fromBeforeVersions
      ? unversionedChoices(options.unversioned?.(saved) ?? {}, defaults, resetAt)
      : standingChoices(saved, defaults, resetAt),
  );
  if (fromBeforeVersions) keep(chosen);
  return {
    chosen: () => chosen,
    choose(changed) {
      chosen = Object.freeze({ ...chosen, ...changed });
      keep(chosen);
    },
  };
}
