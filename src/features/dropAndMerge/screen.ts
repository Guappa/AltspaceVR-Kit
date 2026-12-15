import type { SheetSize } from "../pageScreens/sheet.ts";
import { type DropAndMergeRules, type DropAndMergeState, type DropInput, FINE_UNITS } from "./game.ts";

export interface DropAndMergeLook {
  // one CSS colour per piece size, smallest first
  fills: readonly string[];
  background: string;
  line: string;
  // the next piece waiting at the top, drawn where it would drop
  waitingAlpha: number;
}

export type ContainerCanvas = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "globalAlpha"
  | "fillRect"
  | "beginPath"
  | "arc"
  | "fill"
  | "moveTo"
  | "lineTo"
  | "stroke"
>;

export interface DropAndMergeScreen {
  canvas: HTMLCanvasElement;
  // `aim` is where along the width the player points, 0..1, or null to show no waiting piece
  draw(state: DropAndMergeState | null, aim: number | null): void;
}

const FULL_TURN = Math.PI * 2;

// Where a press `across` the container (0..1, as wireScreenClicks gives it) drops the next piece.
export const dropAt = (rules: DropAndMergeRules, across: number): DropInput =>
  Math.round(Math.max(0, Math.min(1, across)) * rules.width);

function circle(canvas: ContainerCanvas, centreX: number, centreY: number, radius: number, fill: string): void {
  canvas.fillStyle = fill;
  canvas.beginPath();
  canvas.arc(centreX, centreY, radius, 0, FULL_TURN);
  canvas.fill();
}

// Draws the container in design pixels: y runs down the canvas, while the game's runs up from the floor.
export function drawContainer(
  canvas: ContainerCanvas,
  size: SheetSize,
  rules: DropAndMergeRules,
  look: DropAndMergeLook,
  state: DropAndMergeState | null,
  aim: number | null,
): void {
  const scale = size.width / rules.width;
  const down = (height: number): number => size.height - height * scale;
  canvas.globalAlpha = 1;
  canvas.fillStyle = look.background;
  canvas.fillRect(0, 0, size.width, size.height);
  canvas.strokeStyle = look.line;
  canvas.lineWidth = Math.max(1, scale * 2);
  canvas.beginPath();
  canvas.moveTo(0, down(rules.lineHeight));
  canvas.lineTo(size.width, down(rules.lineHeight));
  canvas.stroke();
  if (!state) return;
  for (const body of state.world.bodies) {
    const fill = look.fills[body.kind] ?? look.line;
    circle(canvas, (body.x / FINE_UNITS) * scale, down(body.y / FINE_UNITS), (body.radius / FINE_UNITS) * scale, fill);
  }
  if (aim === null || state.over) return;
  const radius = rules.sizes[state.next]!.radius;
  const dropX = Math.max(radius, Math.min(rules.width - radius, dropAt(rules, aim)));
  canvas.globalAlpha = look.waitingAlpha;
  circle(canvas, dropX * scale, down(rules.height - radius), radius * scale, look.fills[state.next] ?? look.line);
  canvas.globalAlpha = 1;
}

// A canvas the size of the screen's design, marked with `action` so wireScreenClicks reports presses on it.
export function dropAndMergeScreen(
  area: HTMLElement,
  size: SheetSize,
  rules: DropAndMergeRules,
  look: DropAndMergeLook,
  action: string,
): DropAndMergeScreen {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.dataset.act = action;
  area.append(canvas);
  const context = canvas.getContext("2d");
  return {
    canvas,
    draw(state, aim) {
      if (context) drawContainer(context, size, rules, look, state, aim);
    },
  };
}
