export const ASKS_PER_SKILL: number;
export interface KitFeature {
  entry: string;
  area: string;
}
export interface Ask {
  ask: string;
  skill: string;
  feature?: string;
  entry?: string;
  area?: string;
}
export function kitFeatures(root?: string): Map<string, KitFeature>;
export function asksProblems(
  registry: Record<string, { ask: string; feature?: string }[]>,
  skills: { name: string }[],
  features: Map<string, KitFeature>,
): string[];
export function readAsks(skills: { name: string }[], root?: string): Ask[];
