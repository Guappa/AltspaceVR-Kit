import { TEXT } from "../../text.ts";
import { fittedPageText, type MeasurePageText, type PageTextStyle } from "../pageBoards/textFit.ts";
import { type MessageCatalog, type MessageRow, PLACEHOLDER } from "./catalog.ts";
import { browserLanguages, chooseLanguage } from "./language.ts";

export type WordValues = Readonly<Record<string, string | number>>;

export interface PageWordsOptions {
  // the language whose file holds every key, used for a player whose language the world doesn't offer
  fallback: string;
  // what the app says the player speaks (a scene graph's Get Local User Language), a name such as "English" or a tag
  appLanguage?: string;
  // left out, the browser's own
  browserLanguages?: readonly string[];
}

export interface PageWords<Key extends string = string> {
  readonly language: string;
  // the row in this player's language with its placeholders filled; a number is formatted for the language, and `count` picks a plural form
  say(key: Key, values?: WordValues): string;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  // for the app's language arriving after the page started: true when the words change
  useLanguage(appLanguage: string | undefined): boolean;
  // a writer that says the row into the element and fits it with the board's text fit
  fitted(
    element: HTMLElement,
    style: PageTextStyle | (() => PageTextStyle),
    measure: MeasurePageText,
  ): (key: Key, values?: WordValues) => void;
}

interface Speaking {
  language: string;
  plurals: Intl.PluralRules;
  numbers: Intl.NumberFormat;
}

const speaking = (language: string): Speaking => ({
  language,
  plurals: new Intl.PluralRules(language),
  numbers: new Intl.NumberFormat(language),
});

// Keyed rows from the world's language files, in the player's language from the app or the browser, else the fallback.
export function pageWords<Key extends string>(catalog: MessageCatalog<Key>, options: PageWordsOptions): PageWords<Key> {
  const available = Object.keys(catalog);
  const browser = options.browserLanguages ?? browserLanguages();
  const pick = (appLanguage: string | undefined): string =>
    chooseLanguage(available, [appLanguage, ...browser], options.fallback);
  let current = speaking(pick(options.appLanguage));
  const warned = new Set<string>();
  const warnOnce = (key: string, line: string): void => {
    if (!warned.has(key)) console.warn(line);
    warned.add(key);
  };

  const fallbackPlurals = new Intl.PluralRules(options.fallback);

  // a row read from the fallback picks its plural form by the fallback's rules, the language its forms are written for
  const rowOf = (key: Key): { row: MessageRow; plurals: Intl.PluralRules } | null => {
    const own = catalog[current.language];
    if (own && Object.hasOwn(own, key)) return { row: own[key], plurals: current.plurals };
    const fallback = catalog[options.fallback];
    return fallback && Object.hasOwn(fallback, key) ? { row: fallback[key], plurals: fallbackPlurals } : null;
  };

  const formOf = (row: Exclude<MessageRow, string>, plurals: Intl.PluralRules, count: unknown): string => {
    const form = typeof count === "number" ? plurals.select(count) : "other";
    return row[form] ?? row.other ?? Object.values(row).find((text) => text !== undefined) ?? "";
  };

  const say = (key: Key, values: WordValues = {}): string => {
    const found = rowOf(key);
    if (found === null) {
      warnOnce(`row:${key}`, TEXT.words.missingRow(key, current.language));
      return key;
    }
    const { row, plurals } = found;
    const text = typeof row === "string" ? row : formOf(row, plurals, values.count);
    return text.replace(PLACEHOLDER, (whole, name: string) => {
      const value = Object.hasOwn(values, name) ? values[name] : undefined;
      if (value === undefined) {
        warnOnce(`value:${key}:${name}`, TEXT.words.missingValue(key, name));
        return whole;
      }
      return typeof value === "number" ? current.numbers.format(value) : value;
    });
  };

  return {
    get language() {
      return current.language;
    },
    say,
    number: (value, numberOptions) =>
      numberOptions ? new Intl.NumberFormat(current.language, numberOptions).format(value) : current.numbers.format(value),
    useLanguage(appLanguage) {
      const next = pick(appLanguage);
      if (next === current.language) return false;
      current = speaking(next);
      return true;
    },
    fitted(element, style, measure) {
      const write = fittedPageText(element, style, measure);
      return (key, values) => write(say(key, values));
    },
  };
}
