// floating products such as 15 * (2 / 3) land a hair above a whole count, which would ask one round too many
const SHARE_SLACK = 1e-9;

export interface RoundsHeldHere {
  // a round of `game` finished while this page was in it; answers how many of that game's rounds this page has seen finish
  roundDone(game: string | number, round: number): number;
  count(): number;
  // whether this page saw at least `share` (0 to 1) of a game's `rounds` finish, so a reward for the whole game may pay here
  heldShare(rounds: number, share: number): boolean;
}

// Rounds this page saw finish in the current game (a new `game` id or a lower round starts over), for whole-game rewards.
export function roundsHeldHere(): RoundsHeldHere {
  let currentGame: string | number | null = null;
  let rounds = new Set<number>();
  return {
    roundDone(game, round) {
      if (game !== currentGame || round < Math.max(...rounds)) rounds = new Set();
      currentGame = game;
      rounds.add(round);
      return rounds.size;
    },
    count: () => rounds.size,
    heldShare: (total, share) => rounds.size >= Math.ceil(total * share - SHARE_SLACK),
  };
}
