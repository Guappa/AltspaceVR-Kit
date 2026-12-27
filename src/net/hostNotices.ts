import { isCount } from "../math/readers.ts";
import { errorCode } from "../sdk/errors.ts";
import { TEXT } from "../text.ts";
import { fromRoomHost } from "./owned.ts";
import { wireRequests } from "./requests.ts";
import type { HostedRoom } from "./room.ts";

export interface HostNoticeOptions<Notice extends object> {
  // the one-shot tag notices travel under
  tag: string;
  read(message: Record<string, unknown>): Notice | null;
  // the host's: each notice once, also when it had to be sent again
  heard(notice: Notice, by: string): void;
}

export interface HostNotices<Notice extends object> {
  tell(notice: Notice): void;
  // this page's last notice is on its way and the host hasn't said it heard it
  isWaiting(): boolean;
  dispose(): void;
}

// more than a page sends within the time one can be sent again
const REMEMBERED = 100;

// For what one player's own app notices and the host must hear exactly once: the host answers each, and a lost one is sent again.
export function wireHostNotices<Notice extends object>(
  scene: BS.Scene,
  room: HostedRoom,
  { tag, read, heard }: HostNoticeOptions<Notice>,
): HostNotices<Notice> {
  // `run` counts up, so one sent again is never carried out twice
  type Numbered = Notice & { run: number };
  const answerTag = `${tag}:answer`;
  // the latest of each player's, as one page can have several on their way at once and they arrive in any order
  const answeredRuns = new Map<string, readonly number[]>();
  let lastRun = 0;
  const isAnswered = (uid: string, run: number): boolean => answeredRuns.get(uid)?.includes(run) === true;
  const noteAnswered = (uid: string, run: number): void => {
    if (!isAnswered(uid, run)) answeredRuns.set(uid, [...(answeredRuns.get(uid) ?? []), run].slice(-REMEMBERED));
  };
  const requests = wireRequests<Numbered>(scene, room, {
    tag,
    read(message) {
      const notice = read(message);
      return notice === null || !isCount(message.run) ? null : { ...notice, run: message.run };
    },
    answered: ({ run }) => isAnswered(room.me() ?? "", run),
  });
  requests.serve((notice, by) => {
    const { run } = notice;
    if (!isAnswered(by, run)) heard(notice, by);
    noteAnswered(by, run);
    void scene
      .OneShot({ tag: answerTag, uid: by, run })
      .catch((error: unknown) => console.warn(TEXT.hostNotices.answerUnheard(errorCode(error))));
  });
  const hearAnswer = ({ detail }: CustomEvent<BS.OneShotDetail>): void => {
    const answer = fromRoomHost(scene, room, detail, answerTag)?.message;
    if (answer && typeof answer.uid === "string" && isCount(answer.run)) noteAnswered(answer.uid, answer.run);
  };
  scene.On("one-shot", hearAnswer);
  return {
    tell(notice) {
      lastRun = Math.max(lastRun + 1, Date.now());
      requests.send({ ...notice, run: lastRun });
    },
    isWaiting: () => lastRun > 0 && !isAnswered(room.me() ?? "", lastRun),
    dispose() {
      scene.Off("one-shot", hearAnswer);
      requests.dispose();
    },
  };
}
