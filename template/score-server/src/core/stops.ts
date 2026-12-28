import { STILL_THERE_MINUTES, type StopSteps, stopStepsProblem } from "../kit/math/stopCounts.ts";
import { bearerMatches, usableAdminSecret } from "./access.ts";
import { isRefused, refuse } from "./refusals.ts";
import { type CountRequest, readStopRequest } from "./requests.ts";
import { definedAs, type Identify, type Route } from "./route.ts";
import { createTables, type SqlDatabase } from "./store.ts";

export type StopDefinitions = Readonly<Record<string, StopSteps>>;

export interface StopCount {
  step: string;
  // 0 for visits that reached the step, else those still on it after so many minutes
  minutes: number;
  visits: number;
}

export interface CountedStops extends StopSteps {
  stops: string;
  counts: StopCount[];
}

export interface StopStore {
  count(stops: string, defined: StopSteps, counts: readonly CountRequest[]): void;
  // every edition with its own steps, as the world may list others by now
  counted(): CountedStops[];
}

export function sqlStops(database: SqlDatabase): StopStore {
  createTables(database);
  return {
    count(stops, { edition, steps }, counts) {
      database.inTransaction(() => {
        database.run(
          "INSERT INTO stop_editions (stops, edition, steps) VALUES (?, ?, ?) ON CONFLICT (stops, edition) DO UPDATE SET steps = excluded.steps WHERE steps <> excluded.steps",
          stops,
          edition,
          JSON.stringify(steps),
        );
        for (const [step, minutes] of counts)
          database.run(
            "INSERT INTO stop_counts (stops, edition, step, minutes, visits) VALUES (?, ?, ?, ?, 1) ON CONFLICT (stops, edition, step, minutes) DO UPDATE SET visits = visits + 1",
            stops,
            edition,
            step,
            minutes,
          );
      });
    },
    counted: () =>
      database.rows("SELECT stops, edition, steps FROM stop_editions ORDER BY rowid").map(({ stops, edition, steps }) => ({
        stops: String(stops),
        edition: String(edition),
        steps: JSON.parse(String(steps)) as string[],
        counts: database
          .rows("SELECT step, minutes, visits FROM stop_counts WHERE stops = ? AND edition = ? ORDER BY step, minutes", String(stops), String(edition))
          .map((row) => ({ step: String(row.step), minutes: Number(row.minutes), visits: Number(row.visits) })),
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
      const { token, stops: name, edition, counts } = request;
      const defined = definedAs(stops, name);
      if (!defined) return refuse("unknown-stops");
      if (counts.some(([step, minutes]) => !defined.steps.includes(step) || !minutesCounted.has(minutes)))
        return refuse("bad-request", "counts");
      if (new Set(counts.map(String)).size < counts.length) return refuse("bad-request", "counts");
      const identity = await who(token);
      if (isRefused(identity)) return identity;
      // those who build and run the world play it unlike anyone else, and a page from before a rebalance counts for neither side
      const isCounted = identity.role === "visitor" && !identity.staff && edition === defined.edition;
      if (isCounted) store.count(name, defined, counts);
      return { counted: isCounted };
    },
    "/stops/read": async (_body, headers) => {
      if (!usableAdminSecret(secret)) return refuse("backup-unset");
      if (!(await bearerMatches(headers.get("authorization"), secret))) return refuse("backup-refused");
      return { editions: store.counted() };
    },
  };
}
