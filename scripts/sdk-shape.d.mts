export type PackageFiles = Map<string, string>;

export interface DeclaredMember {
  kind: "method" | "field";
  static: boolean;
  optional: boolean;
  params?: number;
  required?: number;
  promise?: boolean;
}

export interface Declarations {
  classes: Map<
    string,
    { members: Map<string, DeclaredMember>; events: { event: string; fields: string[] }[]; base: string | null }
  >;
  values: Map<string, { kind: "value" | "function"; members: string[] | null }>;
}

export interface SdkShape {
  resolve(path: string): { kind: string; values?: Map<string, number | string> } | null;
  memberOf(
    classPath: string,
    member: string,
  ): { kind: string; params?: number; required?: number; async?: boolean; static?: boolean } | null;
  hasEvent(event: string): boolean;
  eventNear(event: string, field: string): boolean;
  documentedEnum(name: string): Map<string, number>;
}

export interface Assumption {
  id: string;
  page: string;
  text: string;
  where: string;
}

export interface Expectations {
  declared: Declarations;
  required: string[];
  assumptions: Assumption[];
}

export interface Findings {
  mismatches: string[];
  unconfirmed: string[];
}

export function declarationsOf(source: string): Declarations;
export function skipBalanced(text: string, open: number): number;
export function sdkShapeOf(files: PackageFiles): SdkShape;
export function compareWithSdk(declared: Declarations, shape: SdkShape, required?: readonly string[]): Findings;
export function shapeChanges(declared: Declarations, before: SdkShape, after: SdkShape): string[];
export function assumptionProblems(assumptions: readonly Assumption[], files: PackageFiles): string[];
export function capabilityPaths(source: string): string[];
export function readFolder(root: string): PackageFiles;
export function kitExpectations(root?: string): Expectations;
export function checkPackage(files: PackageFiles, expectations: Expectations): Findings;
