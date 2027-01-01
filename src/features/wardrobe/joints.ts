import { errorCode } from "../../sdk/errors.ts";
import { lookUp } from "../../sdk/objects.ts";
import { TEXT } from "../../text.ts";

type Joints = readonly (readonly [joint: string, bone: BS.AvatarBone])[];

// named as unity/Editor/Wardrobe.cs names them; a test holds both sides to them
export const HEAD_JOINTS: Joints = [["Head", "HEAD"]];
export const BODY_JOINTS: Joints = [
  ["Hips", "HIPS"],
  ["Chest", "CHEST"],
  ["LeftUpperArm", "LEFTARM_UPPER"],
  ["LeftLowerArm", "LEFTARM_LOWER"],
  ["LeftHand", "LEFTARM_HAND"],
  ["LeftUpperLeg", "LEFTLEG_UPPER"],
  ["LeftLowerLeg", "LEFTLEG_LOWER"],
  ["LeftFoot", "LEFTLEG_FOOT"],
  ["RightUpperArm", "RIGHTARM_UPPER"],
  ["RightLowerArm", "RIGHTARM_LOWER"],
  ["RightHand", "RIGHTARM_HAND"],
  ["RightUpperLeg", "RIGHTLEG_UPPER"],
  ["RightLowerLeg", "RIGHTLEG_LOWER"],
  ["RightFoot", "RIGHTLEG_FOOT"],
];

export interface HungJoints {
  // the joints of this set this page's player is to carry, whatever they carried before
  carry(set: number, joints: Joints): void;
  // tries once more where something failed the last time
  retry(): void;
}

// Hangs the joints of one set on this page's own player, where the app shows them to everyone else.
export function hungJoints(scene: BS.Scene, name: string): HungJoints {
  // one on each joint for good: a second would pull at the same object
  const attachments = new Map<string, BS.AttachedObject>();
  const hung = new Set<string>();
  let wanted = new Map<string, BS.AvatarBone>();
  let work = Promise.resolve();
  let hasFailed = false;
  let isWarned = false;

  const attachmentOf = async (joint: string, bone: BS.AvatarBone): Promise<BS.AttachedObject> => {
    const made = attachments.get(joint);
    if (made) return made;
    const object = await lookUp(scene, joint);
    if (!object) throw new Error(TEXT.wardrobe.jointMissing(joint));
    const attachment = await object.AddComponent(
      new BS.AttachedObject({
        avatarAttachmentPoint: BS.AvatarBoneName[bone],
        attachmentPosition: new BS.Vector3(0, 0, 0),
        autoSync: true,
      }),
    );
    attachments.set(joint, attachment);
    return attachment;
  };
  const letGo = async (joint: string): Promise<void> => {
    await attachments.get(joint)?.Detach("me");
    hung.delete(joint);
  };
  const attach = async (joint: string, bone: BS.AvatarBone): Promise<void> => {
    const attachment = await attachmentOf(joint, bone);
    await attachment.Attach("me");
    hung.add(joint);
  };
  // one joint the app refuses keeps none of the others waiting
  const settle = async (): Promise<void> => {
    const failures: unknown[] = [];
    const attempt = (step: Promise<void>): Promise<void> => step.catch((error: unknown) => void failures.push(error));
    for (const joint of [...hung]) if (!wanted.has(joint)) await attempt(letGo(joint));
    for (const [joint, bone] of wanted) if (!hung.has(joint)) await attempt(attach(joint, bone));
    if (failures.length > 0) throw failures[0];
  };
  // one at a time, so a quick change never attaches a joint another call is letting go
  const queue = (): void => {
    hasFailed = false;
    work = work.then(settle).then(
      () => {
        isWarned = false;
      },
      (error: unknown) => {
        hasFailed = true;
        if (!isWarned) console.warn(TEXT.wardrobe.hangsWrong(name, errorCode(error)));
        isWarned = true;
      },
    );
  };
  return {
    carry(set, joints) {
      wanted = new Map(joints.map(([joint, bone]) => [`${name} ${set} ${joint}`, bone]));
      queue();
    },
    retry() {
      if (hasFailed) queue();
    },
  };
}
