import assert from "node:assert/strict";
import { it } from "node:test";
import { releaseStatusDisplay, versionStatus, type VersionWords } from "../src/features/versionBoard.ts";
import { pageSlider, pageTransport } from "../src/ui/pageBoards/index.ts";
import { pageDocument, type PageElement } from "./support/pageDom.ts";

it("uses a labelled native range and quantizes both browser input and projected screen presses", (context) => {
  pageDocument(context);
  const changed: number[] = [];
  const slider = pageSlider({
    action: "level",
    label: "Volume",
    min: 0,
    max: 1,
    step: 0.1,
    valueText: (value) => `${Math.round(value * 100)}%`,
    change: (value) => changed.push(value),
  });
  assert.equal(slider.input.type, "range");
  assert.equal(slider.input.getAttribute("aria-label"), "Volume");
  slider.press("level", 0.71);
  assert.equal(slider.input.getAttribute("aria-valuetext"), "70%");
  slider.press("level", -1);
  assert.equal(changed.at(-1), 0);
  slider.set(0.5, true);
  assert.equal(slider.press("level", 1), false);
  slider.set(0.5);
  slider.input.value = "0.9";
  (slider.input as unknown as PageElement).oninput!();
  assert.equal(changed.at(-1), 0.9);
  slider.dispose();
  assert.equal(slider.press("level", 1), false);
  assert.equal(slider.input.oninput, null);
});

it("transport buttons share native and projected actions and disable unavailable controls", (context) => {
  pageDocument(context);
  const pressed: string[] = [];
  const controls = pageTransport({
    actionPrefix: "player",
    label: "Playback",
    words: { previous: "Previous", play: "Play", pause: "Pause", next: "Next" },
    press: (action) => pressed.push(action),
  });
  assert.equal(controls.root.getAttribute("role"), "group");
  assert.equal(controls.press("player:pause"), false);
  assert.equal(controls.press("player:play"), true);
  controls.set(true);
  assert.equal(controls.press("player:play"), false);
  const buttons = (controls.root as unknown as PageElement).children;
  buttons[2]!.onclick!();
  assert.deepEqual(pressed, ["play", "pause"]);
  controls.set(true, true);
  assert.equal(controls.press("player:next"), false);
  controls.dispose();
  assert.ok(buttons.every((button) => button.disabled && button.onclick === null));
});

it("release display follows the existing status, escapes words and unsubscribes", (context) => {
  pageDocument(context);
  const words: VersionWords = {
    title: (version) => `Version ${version}`,
    note: (line) => line,
    afterGame: (version) => `After game ${version}`,
    rejoin: (version) => `Rejoin for ${version}`,
    sceneBehind: "Rejoin for the scene",
  };
  const status = versionStatus(words);
  assert.equal(status.playsOn(), true);
  const display = releaseStatusDisplay({
    version: "1.0.1",
    notes: { "1.0": { notes: ["<script>plain text</script>"] } },
    words,
    status,
  });
  const root = display.root as unknown as PageElement;
  assert.equal(root.children[1]!.children[0]!.textContent, "<script>plain text</script>");
  assert.equal(root.children[1]!.children[0]!.children.length, 0);
  assert.equal(root.children[2]!.getAttribute("role"), "status");
  status.follow({ kind: "compatible", version: "1.1.0", buildId: "minor" });
  assert.equal(status.playsOn(), true, "a compatible build leaves the page playing, so its notice can be dismissed");
  status.follow({ kind: "incompatible", version: "2.0.0", buildId: "next" });
  assert.equal(status.playsOn(), false, "an incompatible build leaves the page only watching");
  assert.equal(root.children[1]!.hidden, true);
  assert.equal(root.children[2]!.textContent, "Rejoin for 2.0.0");
  display.dispose();
  status.holdForScene();
  assert.equal(root.children[2]!.textContent, "Rejoin for 2.0.0");
  status.dispose();
});
