import assert from "node:assert/strict";
import { it } from "node:test";
import { wireAmbience, wireAssignedGrabbable, wireFollowingPanel } from "../src/features/index.ts";

function graphScene(): { sent: [string, unknown][]; scene: Pick<BS.Scene, "SendToVisualScripting"> } {
  const sent: [string, unknown][] = [];
  return {
    sent,
    scene: {
      async SendToVisualScripting(id, value) {
        sent.push([id, value]);
      },
    },
  };
}

it("summons, pins and dismisses through the graph and revokes queued permission", async () => {
  const { sent, scene } = graphScene();
  let allowed = true;
  const panel = await wireFollowingPanel(scene, { graph: "panel", allowed: () => allowed });
  assert.equal(await panel.pin(), false);
  assert.equal(await panel.summon(), true);
  assert.equal(await panel.pin(), true);
  assert.equal(panel.mode(), "pinned");
  const waiting = panel.summon();
  allowed = false;
  assert.equal(await waiting, false);
  assert.equal(panel.mode(), "dismissed");
  assert.equal(await panel.summon(), false);
  allowed = true;
  await panel.summon();
  allowed = false;
  await panel.refreshPermission();
  await panel.dispose();
  assert.equal(await panel.summon(), false);
  assert.deepEqual(sent.slice(0, 3), [
    ["panel:mode", "dismissed"],
    ["panel:mode", "following"],
    ["panel:mode", "pinned"],
  ]);
  assert.ok(sent.every(([id]) => id === "panel:mode"));
});

it("sends ambience content gains without receiving or polling player poses", async () => {
  const { sent, scene } = graphScene();
  const ambience = await wireAmbience(scene, [{ name: "area", graph: "areaAudio", gain: 0.6 }]);
  await ambience.set("area", 0.6, true);
  await ambience.restore();
  await ambience.set("area", 0.4);
  await assert.rejects(ambience.set("missing", 0.5), /unknown/);
  await ambience.dispose();
  await ambience.set("area", 1);
  assert.deepEqual(sent, [
    ["areaAudio:level", 0.6],
    ["areaAudio:level", 0],
    ["areaAudio:level", 0],
    ["areaAudio:level", 0.4],
    ["areaAudio:level", 0],
  ]);
});

it("grants a native grab only to its assignee and rechecks before respawning", async () => {
  const { sent, scene } = graphScene();
  let assigned = "visitor";
  const prop = await wireAssignedGrabbable(scene, { graph: "prop", me: () => "visitor", assignedTo: () => assigned });
  assert.equal(await prop.respawn(), true);
  const waiting = prop.respawn();
  assigned = "another";
  assert.equal(await waiting, false);
  await prop.refresh();
  assert.equal(await prop.respawn(), false);
  await prop.dispose();
  assigned = "visitor";
  assert.equal(await prop.respawn(), false);
  assert.deepEqual(sent, [
    ["prop:allowed", true],
    ["prop:home", true],
    ["prop:allowed", false],
    ["prop:allowed", false],
  ]);
});
