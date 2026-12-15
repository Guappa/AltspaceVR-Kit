import { isCount } from "../../math/readers.ts";

// one mount's rider lock as the host keeps it: the ride counts up on every mounting, so a request names the ride it means
export interface MountRecord {
  ride: number;
  rider: string | null;
}

export type MountWant = "ride" | "leave";

export interface MountRequest {
  mount: number;
  want: MountWant;
  ride: number;
}

const WANTS: readonly MountWant[] = ["ride", "leave"];
const RIDER_LENGTH_LIMIT = 128;

export const freeMount = (ride = 0): MountRecord => ({ ride, rider: null });

export function readMountRecord(value: unknown): MountRecord | null {
  if (value === null || typeof value !== "object") return null;
  const { ride, rider } = value as Record<string, unknown>;
  if (!isCount(ride)) return null;
  // space state drops a null leaf, so a free mount's record arrives without a rider
  if (rider === undefined || rider === null) return freeMount(ride);
  return typeof rider === "string" && rider.length > 0 && rider.length <= RIDER_LENGTH_LIMIT ? { ride, rider } : null;
}

export function readMountRequest(message: Record<string, unknown>, mounts: number): MountRequest | null {
  const { mount, want, ride } = message;
  if (!isCount(mount) || mount >= mounts || !WANTS.includes(want as MountWant) || !isCount(ride)) return null;
  return { mount, want: want as MountWant, ride };
}

export interface AskerFacts {
  me: string | undefined;
  ridesAnother: boolean;
  // the record's rider is still in the room; one who left is about to be freed, so the host's refusal is no answer yet
  riderPresent: boolean;
}

// whether the record shows what the request asked for, or the host's lasting refusal, so the page stops sending it
export function mountAnswered(
  request: MountRequest,
  record: MountRecord,
  { me, ridesAnother, riderPresent }: AskerFacts,
): boolean {
  if (request.want === "leave") return record.ride !== request.ride || record.rider !== me;
  return ridesAnother || record.ride >= request.ride || (record.rider !== null && record.rider !== me && riderPresent);
}
