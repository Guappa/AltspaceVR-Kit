import type { Vec3 } from "../math/geometry.ts";
import { toVector3 } from "./bsValues.ts";
import { TEXT } from "../text.ts";

export interface FaceCorners {
  bottomLeft: Vec3;
  bottomRight: Vec3;
  topLeft: Vec3;
}

export function quadClicks(face: BS.GameObject, press: (corners: FaceCorners, point: Vec3) => void): void {
  const transform = face.GetComponentAsync(BS.Unity.Transform);
  const read = async (): Promise<FaceCorners | null> => {
    try {
      const handle = await transform;
      if (!handle) throw new Error(TEXT.pageScreens.noTransform);
      const [bottomLeft, bottomRight, topLeft] = await Promise.all(
        [
          { x: -0.5, y: -0.5, z: 0 },
          { x: 0.5, y: -0.5, z: 0 },
          { x: -0.5, y: 0.5, z: 0 },
        ].map((point) => handle.TransformPoint(toVector3(point))),
      );
      return { bottomLeft: bottomLeft!, bottomRight: bottomRight!, topLeft: topLeft! };
    } catch (reason) {
      console.warn(TEXT.pageScreens.unavailable(face.name ?? "", String(reason)));
      return null;
    }
  };
  // a parent's move or scale can change the corners at any time, so each press reads them afresh
  face.On("click", async (event) => {
    const current = await read();
    if (current) press(current, event.detail.point);
  });
}
