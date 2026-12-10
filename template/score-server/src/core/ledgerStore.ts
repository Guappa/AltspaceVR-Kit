import type { HeldStake, LedgerAccount } from "./ledger.ts";
import { createTables, firstText, type SqlDatabase } from "./store.ts";

// a settled round is kept this long, so a settle sent again days later still answers as before and never pays twice
export const ROUND_MEMORY_MS = 30 * 24 * 60 * 60_000;

export interface LedgerStore {
  account(player: string): LedgerAccount | null;
  stake(game: string, round: string, player: string): HeldStake | null;
  outcome(game: string, round: string): string | null;
  keepAccount(player: string, account: LedgerAccount): void;
  // the debit and the stake land together or not at all
  keepStake(game: string, round: string, player: string, stake: HeldStake, account: LedgerAccount): void;
  keepOutcome(game: string, round: string, outcome: string, now: number): void;
  // the payout and the stake marked paid land together, so a restart never pays a round twice
  keepSettlement(game: string, round: string, player: string, stake: HeldStake, account: LedgerAccount, now: number): void;
}

export function sqlLedger(database: SqlDatabase): LedgerStore {
  createTables(database);
  const keepAccount = (player: string, account: LedgerAccount): void =>
    database.run(
      "INSERT INTO ledger_accounts (player, account) VALUES (?, ?) ON CONFLICT (player) DO UPDATE SET account = excluded.account",
      player,
      JSON.stringify(account),
    );
  // a round goes only once none of its stakes waits to settle, so a late settle still finds the outcome it was staked on
  const forgetOld = (now: number): void => {
    const before = now - ROUND_MEMORY_MS;
    database.run("DELETE FROM ledger_stakes WHERE settled_at IS NOT NULL AND settled_at < ?", before);
    database.run(
      "DELETE FROM ledger_rounds WHERE drawn_at < ? AND NOT EXISTS (SELECT 1 FROM ledger_stakes WHERE ledger_stakes.game = ledger_rounds.game AND ledger_stakes.round = ledger_rounds.round)",
      before,
    );
  };
  return {
    account(player) {
      const account = firstText(database.rows("SELECT account FROM ledger_accounts WHERE player = ?", player), "account");
      return account === null ? null : (JSON.parse(account) as LedgerAccount);
    },
    stake(game, round, player) {
      const query = "SELECT stake FROM ledger_stakes WHERE game = ? AND round = ? AND player = ?";
      const stake = firstText(database.rows(query, game, round, player), "stake");
      return stake === null ? null : (JSON.parse(stake) as HeldStake);
    },
    outcome(game, round) {
      return firstText(database.rows("SELECT outcome FROM ledger_rounds WHERE game = ? AND round = ?", game, round), "outcome");
    },
    keepAccount,
    keepStake(game, round, player, stake, account) {
      database.inTransaction(() => {
        keepAccount(player, account);
        database.run(
          "INSERT INTO ledger_stakes (game, round, player, stake) VALUES (?, ?, ?, ?)",
          game,
          round,
          player,
          JSON.stringify(stake),
        );
      });
    },
    keepOutcome(game, round, outcome, now) {
      database.inTransaction(() => {
        forgetOld(now);
        database.run("INSERT INTO ledger_rounds (game, round, outcome, drawn_at) VALUES (?, ?, ?, ?)", game, round, outcome, now);
      });
    },
    keepSettlement(game, round, player, stake, account, now) {
      database.inTransaction(() => {
        keepAccount(player, account);
        database.run(
          "UPDATE ledger_stakes SET stake = ?, settled_at = ? WHERE game = ? AND round = ? AND player = ?",
          JSON.stringify(stake),
          now,
          game,
          round,
          player,
        );
      });
    },
  };
}
