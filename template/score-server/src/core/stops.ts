import { STILL_THERE_MINUTES, type StopSteps, stopStepsProblem } from "../kit/math/stopCounts.ts";
import { bearerMatches, usableAdminSecret } from "./access.ts";
import { isRefused, refuse } from "./refusals.ts";
import { readStopRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";
import { createTables, type SqlDatabase } from "./store.ts";

export type StopDefinitions = Readonly<Record<string, StopSteps>>;

export interface StopCount {
  stops: string;
  edition: string;
  step: string;
  // 0 for visits that reached the step, else those still on it after so many minutes
  minutes: number;
  visits: number;
}

export interface StopStore {
  count(stop: Omit<StopCount, "visits">): void;
  counts(): StopCount[];
}

export function sqlStops(database: SqlDatabase): StopStore {
  createTables(database);
  return {
    count({ stops, edition, step, minutes }) {
      database.run(
        "INSERT INTO stop_counts (stops, edition, step, minutes, visits) VALUES (?, ?, ?, ?, 1) ON CONFLICT (stops, edition, step, minutes) DO UPDATE SET visits = visits + 1",
        stops,
        edition,
        step,
        minutes,
      );
    },
    counts: () =>
      database.rows("SELECT stops, edition, step, minutes, visits FROM stop_counts ORDER BY rowid").map((row) => ({
        stops: String(row.stops),
        edition: String(row.edition),
        step: String(row.step),
        minutes: Number(row.minutes),
        visits: Number(row.visits),
      })),
  };
}

export function stopsProblem(definitions: StopDefinitions): string | null {
  for (const [name, stops] of Object.entries(definitions)) {
    const problem = stopStepsProblem(name, stops);
    if (problem) return problem.replace(/\.$/, "");
  }
  return null;
}

export interface StopRoutesSetup {
  stops: StopDefinitions;
  store: StopStore;
  // the backups' secret, which the creator's computer already holds
  secret: string | undefined;
}

// The token only shows that a player sent it: neither who they are nor when is kept.
export function stopRoutes({ stops, store, secret }: StopRoutesSetup, who: Identify): Record<string, Route> {
  const minutesCounted: ReadonlySet<number> = new Set([0, ...STILL_THERE_MINUTES]);
  return {
    "/stops": async (body) => {
      const request = readStopRequest(body);
      if (isRefused(request)) return request;
      const { token, ...stop } = request;
      const defined = definedAs(stops, stop.stops);
      if (!defined) return refuse("unknown-stops");
      if (!defined.steps.includes(stop.step)) return refuse("bad-request", "step");
      if (!minutesCounted.has(stop.minutes)) return refuse("bad-request", "minutes");
      const identity = await who(token);
      if (isRefused(identity)) return identity;
      // those who build and run the world play it unlike anyone else, and a page from before a rebalance counts for neither side
      const counts = identity.role === "visitor" && !identity.staff && stop.edition === defined.edition;
      if (counts) store.count(stop);
      return { counted: counts };
    },
    "/stops/read": async (_body, headers) => {
      if (!usableAdminSecret(secret)) return refuse("backup-unset");
      if (!(await bearerMatches(headers.get("authorization"), secret))) return refuse("backup-refused");
      return { counts: store.counts() };
    },
  };
}
