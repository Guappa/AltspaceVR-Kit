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

// For what one player's own app notices and the host must hear exactly once: the host answers each, and a lost one is sent again.
export function wireHostNotices<Notice extends object>(
  scene: BS.Scene,
  room: HostedRoom,
  { tag, read, heard }: HostNoticeOptions<Notice>,
): HostNotices<Notice> {
  // `run` counts up, so one sent again is never carried out twice
  type Numbered = Notice & { run: number };
  const answerTag = `${tag}:answer`;
  const answeredRuns = new Map<string, number>();
  let lastRun = 0;
  const answeredRun = (): number => answeredRuns.get(room.me() ?? "") ?? 0;
  const requests = wireRequests<Numbered>(scene, room, {
    tag,
    read(message) {
      const notice = read(message);
      return notice === null || !isCount(message.run) ? null : { ...notice, run: message.run };
    },
    answered: ({ run }) => answeredRun() >= run,
  });
  requests.serve((notice, by) => {
    const { run } = notice;
    if ((answeredRuns.get(by) ?? 0) < run) heard(notice, by);
    answeredRuns.set(by, run);
    void scene
      .OneShot({ tag: answerTag, uid: by, run })
      .catch((error: unknown) => console.warn(TEXT.hostNotices.answerUnheard(errorCode(error))));
  });
  const hearAnswer = ({ detail }: CustomEvent<BS.OneShotDetail>): void => {
    const answer = fromRoomHost(scene, room, detail, answerTag)?.message;
    if (answer && typeof answer.uid === "string" && isCount(answer.run)) answeredRuns.set(answer.uid, answer.run);
  };
  scene.On("one-shot", hearAnswer);
  return {
    tell(notice) {
      lastRun = Math.max(lastRun + 1, Date.now());
      requests.send({ ...notice, run: lastRun });
    },
    isWaiting: () => lastRun > answeredRun(),
    dispose() {
      scene.Off("one-shot", hearAnswer);
      requests.dispose();
    },
  };
}
