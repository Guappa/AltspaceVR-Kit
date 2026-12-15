import type { Vec3 } from "../math/geometry.ts";
import { toVector3 } from "./bsValues.ts";
import { TEXT } from "../text.ts";

export interface FaceCorners {
  bottomLeft: Vec3;
  bottomRight: Vec3;
  topLeft: Vec3;
}

function cornerReader(face: BS.GameObject): () => Promise<FaceCorners | null> {
  const transform = face.GetComponentAsync(BS.Unity.Transform);
  return async () => {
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
}

export function quadClicks(face: BS.GameObject, press: (corners: FaceCorners, point: Vec3) => void): void {
  const read = cornerReader(face);
  // read as the pointer arrives, so a press acts at once; each visit reads afresh, as a parent may move between visits
  let corners: Promise<FaceCorners | null> | null = null;
  face.On("pointer-enter", () => {
    corners = read();
  });
  face.On("pointer-exit", () => {
    corners = null;
  });
  face.On("click", async (event) => {
    const current = await (corners ?? read());
    if (current) press(current, event.detail.point);
  });
}

// Where the laser or mouse points on the face, null once it leaves; the corners are read once per visit, as a move comes every frame. The returned function stops it.
export function quadAim(face: BS.GameObject, aim: (corners: FaceCorners, point: Vec3 | null) => void): () => void {
  const read = cornerReader(face);
  let corners: Promise<FaceCorners | null> | null = null;
  // a move can come with no enter before it (the page started under the laser), so the first one reads them
  const follow = (point: Vec3 | null): void => {
    corners ??= read();
    void corners.then((current) => {
      if (current) aim(current, point);
    });
  };
  const entered = (event: CustomEvent<BS.PointerDetail>): void => {
    corners = read();
    follow(event.detail.point);
  };
  const moved = (event: CustomEvent<BS.PointerDetail>): void => follow(event.detail.point);
  const left = (): void => {
    follow(null);
    corners = null;
  };
  face.On("pointer-enter", entered);
  face.On("pointer-move", moved);
  face.On("pointer-exit", left);
  return () => {
    face.Off("pointer-enter", entered);
    face.Off("pointer-move", moved);
    face.Off("pointer-exit", left);
  };
}
