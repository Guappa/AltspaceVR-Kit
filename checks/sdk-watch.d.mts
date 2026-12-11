import type { Readable } from "node:stream";

export interface Workaround {
  id: string;
  gap: string;
  workaround: string;
  where: string;
  recheck: string;
  reviewBy: string;
}

export interface DocsDiff {
  added: string[];
  removed: string[];
  changed: string[];
}

export type PackageFiles = Map<string, string>;
export type Usage = Map<string, string[]>;

export function pinnedVersion(manifest: unknown): string;
export function registryOf(manifest: unknown): string;
export function isNewer(candidate: string, pinned: string): boolean;
export function latestOf(packument: unknown): string;
export function readPackage(stream: Readable): Promise<PackageFiles>;
export function downloadPackage(dist: { tarball: string; integrity?: string }): Promise<PackageFiles>;
export function usageOf(kitRoot: string, scanDirs: readonly string[]): Usage;
export function contract(
  usage: Usage,
  pinned: PackageFiles,
  newer: PackageFiles,
): { broken: { name: string; where: string[] }[]; unchecked: string[] };
export function docsDiff(pinned: PackageFiles, newer: PackageFiles): DocsDiff;
export function workaroundsDue(workarounds: readonly Workaround[], today: string): (Workaround & { overdue: boolean })[];
export function report(parts: {
  pinned: string;
  latest: string;
  broken: { name: string; where: string[] }[];
  unchecked: string[];
  diff: DocsDiff;
  touched: ReturnType<typeof workaroundsDue>;
}): string;
