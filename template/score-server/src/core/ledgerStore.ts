import type { HeldStake, LedgerAccount } from "./ledger.ts";
import { createTables, firstText, type SqlDatabase } from "./store.ts";

// a round and every stake on it, unsettled ones' credits included, are kept this long after its stakes close
export const ROUND_MEMORY_MS = 30 * 24 * 60 * 60_000;
// rounds one host may hold open at once, so nobody fills the server with rounds
export const MOST_OPEN_ROUNDS = 8;

export interface IssuedRound {
  // the account that started the round
  host: string;
  // stakes are taken before this and the round settles from it on
  closesAt: number;
  // null until the round's first settle draws it
  outcome: string | null;
}

export interface LedgerStore {
  account(player: string): LedgerAccount | null;
  stake(game: string, round: string, player: string): HeldStake | null;
  round(game: string, round: string): IssuedRound | null;
  openRounds(host: string, now: number): number;
  // what the player has on rounds not yet settled for them
  openStakes(player: string): number;
  keepAccount(player: string, account: LedgerAccount): void;
  // the debit and the stake land together or not at all
  keepStake(game: string, round: string, player: string, stake: HeldStake, account: LedgerAccount): void;
  startRound(game: string, round: string, issued: Omit<IssuedRound, "outcome">, now: number): void;
  keepOutcome(game: string, round: string, outcome: string): void;
  // the payout and the stake marked paid land together, so a restart never pays a round twice
  keepSettlement(game: string, round: string, player: string, stake: HeldStake, account: LedgerAccount, now: number): void;
}

const readRound = (row: Record<string, unknown> | undefined): IssuedRound | null =>
  row === undefined
    ? null
    : {
        host: String(row.host),
        closesAt: Number(row.closes_at),
        outcome: typeof row.outcome === "string" ? row.outcome : null,
      };

export function sqlLedger(database: SqlDatabase): LedgerStore {
  createTables(database);
  const keepAccount = (player: string, account: LedgerAccount): void =>
    database.run(
      "INSERT INTO ledger_accounts (player, account) VALUES (?, ?) ON CONFLICT (player) DO UPDATE SET account = excluded.account",
      player,
      JSON.stringify(account),
    );
  // a closed round nobody staked on can take no stake, so it goes at once
  const forgetOld = (now: number): void => {
    database.run(
      "DELETE FROM ledger_stakes WHERE EXISTS (SELECT 1 FROM ledger_rounds WHERE ledger_rounds.game = ledger_stakes.game AND ledger_rounds.round = ledger_stakes.round AND ledger_rounds.closes_at < ?)",
      now - ROUND_MEMORY_MS,
    );
    database.run(
      "DELETE FROM ledger_rounds WHERE closes_at < ? AND NOT EXISTS (SELECT 1 FROM ledger_stakes WHERE ledger_stakes.game = ledger_rounds.game AND ledger_stakes.round = ledger_rounds.round)",
      now,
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
    round(game, round) {
      const query = "SELECT host, closes_at, outcome FROM ledger_rounds WHERE game = ? AND round = ?";
      return readRound(database.rows(query, game, round)[0]);
    },
    openRounds(host, now) {
      const query = "SELECT COUNT(*) AS open FROM ledger_rounds WHERE host = ? AND closes_at > ?";
      return Number(database.rows(query, host, now)[0]?.open ?? 0);
    },
    openStakes(player) {
      const rows = database.rows("SELECT stake FROM ledger_stakes WHERE player = ? AND settled_at IS NULL", player);
      return rows.reduce((sum, row) => sum + (JSON.parse(String(row.stake)) as HeldStake).amount, 0);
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
    startRound(game, round, issued, now) {
      database.inTransaction(() => {
        forgetOld(now);
        database.run(
          "INSERT INTO ledger_rounds (game, round, host, closes_at) VALUES (?, ?, ?, ?)",
          game,
          round,
          issued.host,
          issued.closesAt,
        );
      });
    },
    keepOutcome(game, round, outcome) {
      database.run("UPDATE ledger_rounds SET outcome = ? WHERE game = ? AND round = ?", outcome, game, round);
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
