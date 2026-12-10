import { TEXT } from "../../text.ts";

export type PluralForm = Intl.LDMLPluralRule;
// a plain row reads alike for every count; a plural row has a form for each the language tells apart, chosen by `count`
export type MessageRow = string | Readonly<Partial<Record<PluralForm, string>>>;
export type MessageTable<Key extends string = string> = Readonly<Record<Key, MessageRow>>;
// language tag to that language's rows, one data file per language the world supplies
export type MessageCatalog<Key extends string = string> = Readonly<Record<string, MessageTable<Key>>>;

// a name in braces, such as {count} or {name}
export const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

const rowTexts = (row: MessageRow): string[] =>
  typeof row === "string" ? [row] : Object.values(row).filter((text) => text !== undefined);

export const placeholdersOf = (row: MessageRow): string[] =>
  [...new Set(rowTexts(row).flatMap((text) => [...text.matchAll(PLACEHOLDER)].map((match) => match[1]!)))].sort();

function isLanguageTag(language: string): boolean {
  try {
    return Intl.getCanonicalLocales(language).length === 1;
  } catch {
    return false;
  }
}

const formsOf = (language: string): PluralForm[] => new Intl.PluralRules(language).resolvedOptions().pluralCategories;

function rowProblems(language: string, key: string, row: MessageRow, expected: readonly string[]): string[] {
  const problems: string[] = [];
  const found = placeholdersOf(row);
  if (found.join() !== expected.join()) problems.push(TEXT.words.placeholdersDiffer(language, key, expected, found));
  if (typeof row !== "string") {
    const missing = formsOf(language).filter((form) => row[form] === undefined);
    if (missing.length > 0) problems.push(TEXT.words.formsMissing(language, key, missing));
  }
  return problems;
}

// Every key of the fallback language in every other one, with the same placeholders and the plural forms each language needs.
export function catalogProblems(catalog: MessageCatalog, fallback: string): string[] {
  const reference = Object.hasOwn(catalog, fallback) ? catalog[fallback]! : null;
  if (!reference) return [TEXT.words.noFallback(fallback)];
  return Object.entries(catalog).flatMap(([language, table]) => {
    if (!isLanguageTag(language)) return [TEXT.words.notALanguage(language)];
    const missing = Object.keys(reference)
      .filter((key) => !Object.hasOwn(table, key))
      .map((key) => TEXT.words.keyMissing(language, key));
    const extra = Object.keys(table)
      .filter((key) => !Object.hasOwn(reference, key))
      .map((key) => TEXT.words.keyExtra(language, key, fallback));
    const rows = Object.entries(table)
      .filter(([key]) => Object.hasOwn(reference, key))
      .flatMap(([key, row]) => rowProblems(language, key, row, placeholdersOf(reference[key]!)));
    return [...missing, ...extra, ...rows];
  });
}
