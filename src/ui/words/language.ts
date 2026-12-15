// the language the names below are read in, as the app reports a player's language by its English name
const NAMES_IN = "en";

const baseOf = (tag: string): string => tag.toLowerCase().split("-")[0]!;

export function isLanguageTag(language: string): boolean {
  try {
    return Intl.getCanonicalLocales(language).length === 1;
  } catch {
    return false;
  }
}

function canonical(wanted: string): string | null {
  try {
    return Intl.getCanonicalLocales(wanted)[0] ?? null;
  } catch {
    return null;
  }
}

// "English", "Brazilian Portuguese" or "svenska": a name in English or in the language itself, matched to a tag offered
function byName(available: readonly string[], name: string): string | null {
  const wanted = name.trim().toLowerCase();
  const english = new Intl.DisplayNames([NAMES_IN], { type: "language" });
  const named = (tag: string): string[] =>
    [english.of(tag), english.of(baseOf(tag)), new Intl.DisplayNames([tag], { type: "language" }).of(tag)]
      .filter((text) => text !== undefined)
      .map((text) => text.toLowerCase());
  return available.find((tag) => isLanguageTag(tag) && named(tag).includes(wanted)) ?? null;
}

function matchOne(available: readonly string[], wanted: string): string | null {
  const tag = canonical(wanted);
  const exact = tag ? available.find((offered) => offered.toLowerCase() === tag.toLowerCase()) : undefined;
  const sameLanguage = tag ? available.find((offered) => baseOf(offered) === baseOf(tag)) : undefined;
  return exact ?? sameLanguage ?? byName(available, wanted);
}

// The first wanted language the world has words for, exact tag first, then the same language of another region, else the fallback.
export function chooseLanguage(available: readonly string[], wanted: readonly (string | undefined)[], fallback: string): string {
  for (const language of wanted) {
    if (!language) continue;
    const found = matchOne(available, language);
    if (found) return found;
  }
  return fallback;
}

// the languages the player's browser asks for, best first; empty where the page has no navigator
export const browserLanguages = (): readonly string[] =>
  typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
