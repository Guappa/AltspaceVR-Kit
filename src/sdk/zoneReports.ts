import { TEXT } from "../text.ts";

export interface ZoneReports {
  report(name: unknown, inside: unknown): void;
  listen(name: string, handler: (inside: boolean) => void): () => void;
  dispose(): void;
}

export function zoneReports(names: readonly string[]): ZoneReports {
  const allowed = new Set(names);
  const last = new Map<string, boolean>();
  const handlers = new Map<string, Set<(inside: boolean) => void>>();
  let disposed = false;
  return {
    report(name, inside) {
      if (disposed || typeof name !== "string" || !allowed.has(name)) return;
      if (inside !== true && inside !== false && inside !== 0 && inside !== 1) return;
      const value = inside === true || inside === 1;
      if (last.get(name) === value) return;
      last.set(name, value);
      for (const handler of [...(handlers.get(name) ?? [])]) handler(value);
    },
    listen(name, handler) {
      if (disposed || !allowed.has(name)) return () => {};
      const listeners = handlers.get(name) ?? new Set();
      handlers.set(name, listeners);
      listeners.add(handler);
      const value = last.get(name);
      if (value !== undefined) handler(value);
      return () => listeners.delete(handler);
    },
    dispose() {
      disposed = true;
      handlers.clear();
      last.clear();
    },
  };
}

export function installZoneReports(target: object, callback: string, names: readonly string[]): ZoneReports {
  const previous = Object.getOwnPropertyDescriptor(target, callback);
  if (previous && !previous.configurable) throw new Error(TEXT.presence.callbackTaken(callback));
  const reports = zoneReports(names);
  const installed = reports.report;
  Object.defineProperty(target, callback, { configurable: true, value: installed });
  return {
    ...reports,
    dispose() {
      reports.dispose();
      if (Object.getOwnPropertyDescriptor(target, callback)?.value !== installed) return;
      if (previous) Object.defineProperty(target, callback, previous);
      else Reflect.deleteProperty(target, callback);
    },
  };
}
