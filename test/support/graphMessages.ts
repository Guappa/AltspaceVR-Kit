import { elapsed } from "./fakeRoom.ts";

export interface GraphMessage {
  id: string;
  data: unknown;
  at: number;
}

// the app's side of SendToVisualScripting: every message a page sends its scene's graphs, in order, with when
export const recordGraphMessages =
  (sent: GraphMessage[]) =>
  (id: string, data: unknown): Promise<void> => {
    sent.push({ id, data, at: elapsed() });
    return Promise.resolve();
  };
