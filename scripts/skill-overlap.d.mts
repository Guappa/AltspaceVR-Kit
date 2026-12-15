export function overlapsOf(
  skills: { relative: string; text: string }[],
): { share: number; one: { skill: string; line: number }; two: { skill: string; line: number } }[];
