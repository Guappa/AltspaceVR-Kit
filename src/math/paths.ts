import { type Vec3, add, dot, length, scale, subtract } from "./geometry.ts";
import { MATH_TEXT } from "./messages.ts";

export function nearestOnPath(point: Vec3, path: readonly Vec3[]): Vec3 | null {
  let nearest = path[0] ?? null;
  let shortest = nearest ? length(subtract(point, nearest)) : Infinity;
  for (let index = 1; index < path.length; index++) {
    const start = path[index - 1]!;
    const delta = subtract(path[index]!, start);
    const squared = dot(delta, delta);
    const along = squared === 0 ? 0 : Math.max(0, Math.min(1, dot(subtract(point, start), delta) / squared));
    const candidate = add(start, scale(delta, along));
    const distance = length(subtract(point, candidate));
    if (distance < shortest) {
      nearest = candidate;
      shortest = distance;
    }
  }
  return nearest ? { ...nearest } : null;
}

export function pointsAlongPath(path: readonly Vec3[], spacing: number, closed = false): Vec3[] {
  if (!Number.isFinite(spacing) || spacing <= 0) throw new Error(MATH_TEXT.badPathSpacing);
  if (path.length === 0) return [];
  const points = closed ? [...path, path[0]!] : path;
  const result = [{ ...points[0]! }];
  let untilNext = spacing;
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1]!;
    const delta = subtract(points[index]!, start);
    const distance = length(delta);
    for (let along = untilNext; along <= distance; along += spacing) {
      if (!closed || index !== points.length - 1 || along < distance) result.push(add(start, scale(delta, along / distance)));
    }
    untilNext = distance < untilNext ? untilNext - distance : spacing - ((distance - untilNext) % spacing);
  }
  const end = points.at(-1)!;
  if (!closed && length(subtract(result.at(-1)!, end)) > 0) result.push({ ...end });
  return result;
}
