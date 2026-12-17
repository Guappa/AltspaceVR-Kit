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
};
