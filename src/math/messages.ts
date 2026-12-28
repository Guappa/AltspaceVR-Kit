// The maths' own sentences, kept apart from src/text.ts so `altspacevr-kit/math` imports nothing outside math.
export const MATH_TEXT = {
  badPathSpacing:
    "Path: emitter spacing must be a finite distance above zero. Set the world's spacing in metres before placing emitters.",
  badBound: (bound: number): string =>
    `Random: asked for a number below ${bound}, which isn't a whole number from 1 to 2^32, so there is nothing to pick from fairly. Pass the count of choices, such as a list's length.`,
  wordsNeverFair: (draws: number, unfair: number, bound: number): string =>
    `Random: the word source given drew ${draws} words in a row from the top ${unfair} that can't be shared fairly among ${bound} choices, so it never gives a fair pick. Give a source that fills its words with random bits, or leave it out for the platform's own.`,
  noDay: (milliseconds: number): string =>
    `Daily seed: ${milliseconds} isn't a time in milliseconds, so it has no UTC day. Pass Date.now(), or a time read from a shared record that holds a number.`,
  badRepeat: (everySeconds: number): string =>
    `Shared event: a repeat every ${everySeconds} seconds has no runs to count, since the period must be a number of seconds above 0. Pass how far apart the runs start, such as 600 for every ten minutes.`,
  runsOverlap: (lastsSeconds: number, everySeconds: number): string =>
    `Shared event: a run lasts ${lastsSeconds} seconds but a new one starts every ${everySeconds}, so each run would cut the last one short. Repeat it no more often than it lasts, or shorten its timeline.`,
  notANumber:
    "Big number: the value is NaN, the result of sums such as 0/0 or Infinity - Infinity, so it has no digits to show. Find where the game's number first went NaN; a count read off the wire passes isNumber first.",
  notWholeText: (text: string): string =>
    `Big number: "${text}" isn't a whole number written in digits, so it can't be read without losing it. Pass a string of digits such as "12500" (a leading minus is fine), a BigInt, or a number.`,
  stops: {
    badName: (name: string): string =>
      `Stop counts: "${name}" can't name a set, an edition or a step; use letters, digits, _ and -, 40 at most.`,
    badLength: (name: string, most: number): string => `Stop counts: "${name}" needs 1 to ${most} steps.`,
    stepTwice: (name: string): string => `Stop counts: "${name}" lists a step twice; give each step a name of its own.`,
  },
  items: {
    refusals: {
      full: "There is no room for it. Make some and try again.",
      atLimit: "You can't carry more of these.",
      notAccepted: "That doesn't go there.",
      notEnough: "There isn't enough left.",
      nothingThere: "There is nothing there now. Someone may have got to it first.",
    },
    unknownKind: (kind: string): string =>
      `Items: there is no kind "${kind}", so nothing changed. Name it in the kinds of the item rules, spelled the same.`,
    unknownContainer: (container: string): string =>
      `Items: there is no container "${container}", so nothing changed. Name it in the containers of the item rules, spelled the same.`,
    unknownSlot: (container: string, slot: string): string =>
      `Items: "${container}" has no slot ${slot}, so nothing changed. Slots count from 0 up to its number of slots.`,
    unnamedPlace: (change: string): string =>
      `Items: a place in ${change} has no holder or container name, so nothing changed. Check what the action takes from the player's details.`,
    badCount: (count: string): string => `Items: a count of ${count} isn't a whole number of 1 or more, so nothing changed.`,
    badNumber: (what: string, value: string): string =>
      `${what} is ${value}; give it a whole number of 1 or more, or leave it out.`,
    badShared: `shared has an empty name, one name twice, or "me", which is always the player who asks; give each shared holder a name of its own.`,
    startsForNobody: (holder: string): string =>
      `starts gives things to "${holder}", who is neither "me" nor in shared; use "me" for what each player begins with, or add the holder to shared.`,
    partnerWithoutAction: (action: string): string =>
      `partners names "${action}", but there is no such action; spell it as in actions, or leave it out.`,
    outOfReach: (action: string): string =>
      `Items: "${action}" changes what someone else holds, so nothing changed. Name the detail that says who in partners, or the holder in shared.`,
    unknownAction: (action: string): string =>
      `Items: there is no action "${action}", so nothing changed. Name it in actions, spelled the same.`,
    detailsTooLong: (action: string, bytes: number, limit: number): string =>
      `Items: the details of "${action}" take ${bytes} bytes, over the ${limit} one request may carry, so it wasn't sent. Send a slot or a name and let the action look up the rest.`,
    turnedDown: "That can't be done now. Look again at what you have and try once more.",
    actionFailed: (action: string, reason: string): string =>
      `Items: the action "${action}" threw an error (${reason}), so it was turned down. Check that it handles an empty slot, a missing detail and a holder with nothing.`,
  },
};
