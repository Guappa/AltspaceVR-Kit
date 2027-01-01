import { errorCode } from "../../sdk/errors.ts";
import { findObject } from "../../sdk/objects.ts";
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
  // tries once more where the app refused the last time
  retry(): void;
}

// Hangs the joints of one set on this page's own player, where the app shows them to everyone else.
export function hungJoints(scene: BS.Scene, name: string): HungJoints {
  const hung = new Map<string, BS.AttachedObject>();
  let wanted = new Map<string, BS.AvatarBone>();
  let work = Promise.resolve();
  let hasFailed = false;
  let isWarned = false;

  const attach = async (joint: string, bone: BS.AvatarBone): Promise<void> => {
    const object = await findObject(scene, joint, TEXT.wardrobe.jointPurpose(name));
    if (!object) return;
    const attached = await object.AddComponent(
      new BS.AttachedObject({
        avatarAttachmentPoint: BS.AvatarBoneName[bone],
        attachmentPosition: new BS.Vector3(0, 0, 0),
        autoSync: true,
      }),
    );
    await attached.Attach("me");
    hung.set(joint, attached);
  };
  const settle = async (): Promise<void> => {
    for (const [joint, attached] of hung) {
      if (wanted.has(joint)) continue;
      await attached.Detach("me");
      hung.delete(joint);
    }
    for (const [joint, bone] of wanted) if (!hung.has(joint)) await attach(joint, bone);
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
