import type { RestoredSave } from "../src/core/requests.ts";
import type { BackedUpSave, Backup } from "./backupFiles.ts";

export type Chosen = { everyone: true } | { player: string };

function accountFor({ tables }: Backup, wanted: string): string {
  if (tables.saves.some(({ player }) => player === wanted)) return wanted;
  const matches = tables.save_names.filter(({ name }) => name.toLowerCase() === wanted.toLowerCase()).map(({ player }) => player);
  if (matches.length === 1) return matches[0]!;
  throw new Error(
    matches.length === 0
      ? `Nobody called "${wanted}" is in this backup. Check the spelling on the world's board, or pick another backup with --from.`
      : `${matches.length} players are called "${wanted}". Run it again with one of these account ids: ${matches.join(", ")}`,
  );
}

export function chosenSaves(backup: Backup, chosen: Chosen): BackedUpSave[] {
  if ("everyone" in chosen) return backup.tables.saves;
  const account = accountFor(backup, chosen.player);
  return backup.tables.saves.filter(({ player }) => player === account);
}

export function savesToRestore(backup: Backup, chosen: Chosen): RestoredSave[] {
  const names = new Map(backup.tables.save_names.map(({ player, name }) => [player, name]));
  return chosenSaves(backup, chosen).map(({ player, slot, data, spare }) => ({
    player,
    slot,
    data,
    name: names.get(player) ?? "",
    spare: JSON.parse(spare) as Record<string, number>,
  }));
}

export function inBatches(saves: readonly RestoredSave[], mostBytes: number): RestoredSave[][] {
  const batches: RestoredSave[][] = [];
  let room = 0;
  for (const save of saves) {
    const size = Buffer.byteLength(JSON.stringify(save)) + 1;
    if (batches.length === 0 || size > room) {
      batches.push([]);
      room = mostBytes;
    }
    batches.at(-1)!.push(save);
    room -= size;
  }
  return batches;
}
