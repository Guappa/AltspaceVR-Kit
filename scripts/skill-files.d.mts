export const kitRoot: string;
export type SkillPage = { relative: string; text: string };
export function skillPages(folder: string): SkillPage[];
export function readSkills(): { name: string; description: string; relative: string; category: string; pages: SkillPage[] }[];
