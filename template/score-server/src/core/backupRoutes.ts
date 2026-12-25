import { bearerMatches, usableAdminSecret } from "./access.ts";
import type { BackupStore } from "./backupStore.ts";
import { isRefused, type Refused, refuse } from "./refusals.ts";
import { readBackupPageRequest, readRestoreRequest } from "./requests.ts";
import type { Route } from "./route.ts";
import type { ScoreStore } from "./store.ts";

export interface BackupSetup {
  backups: BackupStore;
  store: ScoreStore;
  // from the host's environment; without one the backup routes answer nothing
  secret: string | undefined;
  now(): number;
}

// The creator's own maintenance: every save, account id and balance goes through here, so nothing but the host's secret opens it.
export function backupRoutes({ backups, store, secret, now }: BackupSetup): Record<string, Route> {
  const refusal = async (headers: Headers): Promise<Refused | null> => {
    if (!usableAdminSecret(secret)) return refuse("backup-unset");
    return (await bearerMatches(headers.get("authorization"), secret)) ? null : refuse("backup-refused");
  };
  return {
    "/backup/tables": async (_body, headers) => (await refusal(headers)) ?? { tables: backups.tables(), now: now() },
    "/backup/export": async (body, headers) => {
      const refused = await refusal(headers);
      if (refused) return refused;
      const request = readBackupPageRequest(body);
      if (isRefused(request)) return request;
      if (!backups.tables().includes(request.table)) return refuse("bad-request", "table");
      return { ...backups.page(request.table, request.after) };
    },
    "/backup/restore": async (body, headers) => {
      const refused = await refusal(headers);
      if (refused) return refused;
      const saves = readRestoreRequest(body);
      if (isRefused(saves)) return saves;
      // dated now, not when it was made, so a page still open on the save it replaces can't claim the time between
      const restoredAt = now();
      for (const { player, slot, data, name, spare } of saves)
        store.keepSave(player, slot, data, restoredAt, store.savedName(player) || name, spare);
      return { restored: saves.length, restoredAt };
    },
  };
}
