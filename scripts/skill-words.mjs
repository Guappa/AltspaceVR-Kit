// Splits text into stemmed content words and ranks skills by them; imports nothing, so a world's hooks can load it.
const STOP_WORDS = new Set(
  "a add after an and are as at be by can do does for from get how i i'm in into is it it's its make me my need of on or our so some something that the their them then there they this to too up use want we what when where which who why will with you your".split(
    " ",
  ),
);

const stem = (word) =>
  word
    .replace(/'s$/, "")
    .replace(/ies$/, "y")
    .replace(/(?<=(?:s|x|ch|sh))es$/, "")
    .replace(/(?<=\w{2}[^s])s$/, "")
    .replace(/(?<=\w{3})(?:ing|ed)$/, "")
    .replace(/(?<=\w{2})e$/, "");

// a quote run trimmed by index, as a /'+$/ pattern backtracks on a long run of quotes
const trimQuotes = (word) => {
  let start = 0;
  let end = word.length;
  while (start < end && word[start] === "'") start += 1;
  while (end > start && word[end - 1] === "'") end -= 1;
  return word.slice(start, end);
};

export function wordsOf(text) {
  const words = text
    .toLowerCase()
    .replace(/[’]/g, "'")
    .split(/[^a-z0-9']+/)
    .map(trimQuotes)
    .filter((word) => word && !STOP_WORDS.has(word));
  return [...new Set(words.map(stem))];
}

// Skills ranked by the ask's words in their description, each word weighted by how few descriptions hold it.
export function skillsFor(ask, skills) {
  const described = skills.map((skill) => ({ name: skill.name, words: new Set(wordsOf(skill.description)) }));
  const rarity = (word) => {
    const holding = described.filter((skill) => skill.words.has(word)).length;
    return holding === 0 ? 0 : Math.log(described.length / holding);
  };
  const askWords = wordsOf(ask);
  return described
    .map(({ name, words }) => {
      const matched = askWords.filter((word) => words.has(word));
      return { name, matched, score: matched.reduce((sum, word) => sum + rarity(word), 0) };
    })
    .filter((ranked) => ranked.score > 0)
    .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name));
}
