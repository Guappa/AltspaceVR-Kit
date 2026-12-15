import { freeMount, type MountRecord, type MountRequest } from "./record.ts";

export interface MountTiming {
  // the rider's page tells the room it still rides this often
  beatSeconds: number;
  // a rider's page heard from for none of this long (a closed app, a headset taken off) loses the mount
  silentReleaseAfterSeconds: number;
  // a mount nobody has ridden for this long goes back to its home marker
  homeAfterSeconds: number;
  // the host writes every mount's record again this often, as the app may give up on a write; well under the silent release
  resendSeconds?: number;
}

export const MOUNT_TIMING: Required<MountTiming> = {
  beatSeconds: 5,
  silentReleaseAfterSeconds: 20,
  homeAfterSeconds: 90,
  resendSeconds: 10,
};

const SECOND_MS = 1000;

// The record a request leads to, or null when the host turns it down: each names the ride it means, so a repeat is stale.
export function servedMount(record: MountRecord, request: MountRequest, by: string, ridesAnother: boolean): MountRecord | null {
  if (request.want === "leave") return record.rider === by && request.ride === record.ride ? freeMount(record.ride) : null;
  if (record.rider !== null || ridesAnother || request.ride !== record.ride + 1) return null;
  return { ride: request.ride, rider: by };
}

export interface RiderFacts {
  present: boolean;
  silentMs: number;
}

// Whether the host frees a ridden mount: its rider left the world or their page went quiet.
export function releaseDue(record: MountRecord, facts: RiderFacts, timing: MountTiming): boolean {
  if (record.rider === null) return false;
  return !facts.present || facts.silentMs >= timing.silentReleaseAfterSeconds * SECOND_MS;
}

export interface IdleFacts {
  freeForMs: number;
  // the ride after which this host last sent the mount home, so one idle stretch sends it once
  sentHomeAfter: number | null;
}

// Whether the host sends a free mount home: ridden at least once, then left long enough, and not sent since that ride.
export function homeDue(record: MountRecord, facts: IdleFacts, timing: MountTiming): boolean {
  if (record.rider !== null || record.ride === 0 || facts.sentHomeAfter === record.ride) return false;
  return facts.freeForMs >= timing.homeAfterSeconds * SECOND_MS;
}
