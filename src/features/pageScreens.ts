import type { PagePoint, PageSheet, SheetSize } from "./pageScreens/sheet.ts";
export * from "./pageScreens/sheet.ts";
export * from "./pageScreens/pacer.ts";
import { AIM_SMOOTHING, type AimSmoothing, aimFilter } from "../math/aimFilter.ts";
import { dot, subtract, type Vec3 } from "../math/geometry.ts";
import { quadAim, quadClicks, type FaceCorners } from "../sdk/quadClicks.ts";

export type { FaceCorners } from "../sdk/quadClicks.ts";

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScreenPress {
  action: string;
  across: number;
}

export function scaledScreen(rect: ScreenRect, scale: number): ScreenRect {
  return { x: rect.x * scale, y: rect.y * scale, width: rect.width * scale, height: rect.height * scale };
}

export function scaledSheet(size: SheetSize, scale: number): SheetSize {
  return { width: size.width * scale, height: size.height * scale };
}

export function screenArea(sheet: HTMLElement, rect: ScreenRect, design: SheetSize = rect): HTMLElement {
  const area = document.createElement("div");
  Object.assign(area.style, {
    position: "absolute",
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${design.width}px`,
    height: `${design.height}px`,
    transformOrigin: "0 0",
    transform: `scale(${rect.width / design.width}, ${rect.height / design.height})`,
  });
  sheet.append(area);
  return area;
}

export function pagePointOf(face: FaceCorners, rect: ScreenRect, point: Vec3): { x: number; y: number } | null {
  const right = subtract(face.bottomRight, face.bottomLeft);
  const up = subtract(face.topLeft, face.bottomLeft);
  const offset = subtract(point, face.bottomLeft);
  const rightSquared = dot(right, right);
  const upSquared = dot(up, up);
  const skew = dot(right, up);
  const determinant = rightSquared * upSquared - skew * skew;
  if (determinant <= 0) return null;
  const across = (dot(offset, right) * upSquared - dot(offset, up) * skew) / determinant;
  const above = (dot(offset, up) * rightSquared - dot(offset, right) * skew) / determinant;
  // Bridge coordinates lose a few float bits at transformed edges.
  const tolerance = 0.000001;
  if (across < -tolerance || across > 1 + tolerance || above < -tolerance || above > 1 + tolerance) return null;
  return {
    x: rect.x + Math.max(0, Math.min(1, across)) * rect.width,
    y: rect.y + (1 - Math.max(0, Math.min(1, above))) * rect.height,
  };
}

export function wireScreenClicks(
  face: BS.GameObject,
  rect: ScreenRect,
  press: (pressed: ScreenPress) => void,
  sheet: Pick<PageSheet, "toClient">,
): void {
  quadClicks(face, (corners, hit) => {
    const point = pagePointOf(corners, rect, hit);
    if (!point) return;
    const client = sheet.toClient(point);
    const target = actionAt(client);
    if (!target) return;
    const bounds = target.getBoundingClientRect();
    const across = bounds.width > 0 ? (client.x - bounds.left) / bounds.width : 0;
    press({ action: target.dataset.act!, across: Math.max(0, Math.min(1, across)) });
  });
}

// Where a laser aims on the screen in sheet pixels, smoothed of the hand's shake; null once it leaves or points off the region. The returned function stops it.
export function wireScreenAim(
  face: BS.GameObject,
  rect: ScreenRect,
  aim: (point: PagePoint | null) => void,
  smoothing: AimSmoothing = AIM_SMOOTHING,
  clock: () => number = () => performance.now(),
): () => void {
  const filter = aimFilter(smoothing);
  return quadAim(face, (corners, hit) => {
    const point = hit && pagePointOf(corners, rect, hit);
    if (!point) {
      filter.reset();
      aim(null);
      return;
    }
    aim(filter.next(point, clock()));
  });
}

function actionAt(point: PagePoint): HTMLElement | null {
  return document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-act]") ?? null;
}
