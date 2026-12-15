export function wordsOf(text: string): string[];
export function skillsFor(
  ask: string,
  skills: { name: string; description: string }[],
): { name: string; matched: string[]; score: number }[];
