import type { Vec3 } from "../../math/geometry.ts";
import { errorCode } from "../../sdk/errors.ts";
import { TEXT } from "../../text.ts";

// the words the page and unity/Editor/Bots.cs share; a test holds both sides to them
export const BOT_WORDS = {
  look: "bots:look",
  between: ";",
  under: "|",
  clear: "1",
} as const;

export interface Sightline {
  from: Vec3;
  to: Vec3;
}

export interface Look {
  // heads of the players in the room, by uid
  players: ReadonlyMap<string, Vec3>;
  // the bodies' own origins, at their feet, by their names in the scene
  bodies: ReadonlyMap<string, Vec3>;
  // whether nothing stands in the way, for each line asked about
  clear: readonly boolean[];
}

export interface Eyes {
  // asks the scene's graph once; an answer to an earlier question is passed over
  look(lines: readonly Sightline[]): void;
  dispose(): void;
}

const PLACED = /^\((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\) (.+)$/;
// where the app says a player's head is until their body exists
const isPlaced = ({ x, y, z }: Vec3): boolean => x !== 0 || y !== 0 || z !== 0;

function readPlaces(text: string): Map<string, Vec3> {
  const places = new Map<string, Vec3>();
  for (const entry of text.split(BOT_WORDS.between)) {
    const [, x, y, z, name] = PLACED.exec(entry) ?? [];
    if (name !== undefined) places.set(name, { x: Number(x), y: Number(y), z: Number(z) });
  }
  return places;
}

const lineText = ({ from, to }: Sightline): string =>
  [from.x, from.y, from.z, to.x, to.y, to.z].map((metres) => metres.toFixed(2)).join(" ");

// The one graph that tells the page where everyone is and which lines are clear, as only the scene knows both.
export function openEyes(
  scene: Pick<BS.Scene, "SendToVisualScripting">,
  holder: BS.GameObject,
  seen: (look: Look) => void,
): Eyes {
  let asked = 0;
  const hear = ({ detail }: CustomEvent<string>): void => {
    const [number, clear = "", players = "", bodies = ""] = detail.split(BOT_WORDS.under);
    if (number !== String(asked)) return;
    seen({
      players: new Map([...readPlaces(players)].filter(([, head]) => isPlaced(head))),
      bodies: readPlaces(bodies),
      clear: [...clear].map((mark) => mark === BOT_WORDS.clear),
    });
  };
  holder.On("browser-message", hear);
  return {
    look(lines) {
      asked += 1;
      void scene
        .SendToVisualScripting(BOT_WORDS.look, [asked, ...lines.map(lineText)].join(BOT_WORDS.between))
        .catch((error: unknown) => console.warn(TEXT.bots.eyesUnreached(errorCode(error))));
    },
    dispose: () => holder.Off("browser-message", hear),
  };
}
