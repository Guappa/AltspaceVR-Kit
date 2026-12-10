import { add, rotate, type Vec3 } from "../math/geometry.ts";
import { TEXT } from "../text.ts";
import { toQuaternion, toVector3 } from "./bsValues.ts";
import { errorCode } from "./errors.ts";
import { watchTransform } from "./transformWatch.ts";

// Moves `object` to a world point and logs why when the app refuses, for a move nothing waits on.
export function moveTo(object: BS.GameObject, position: Vec3): void {
  object
    .SetPosition(toVector3(position))
    .catch((error: unknown) => console.warn(TEXT.placement.moveFailed(object.name ?? "", errorCode(error))));
}

// Holds `object` at `offset` in `anchor`'s own frame (metres, before its scale), turned as the anchor is; it moves only when the anchor does.
export function placeBeside(object: BS.GameObject, anchor: BS.GameObject, offset: Vec3): void {
  watchTransform(anchor, [BS.PN.position, BS.PN.rotation], ({ position, rotation }) => {
    moveTo(object, add(position, rotate(rotation, offset)));
    object.SetRotation(toQuaternion(rotation));
  });
}
