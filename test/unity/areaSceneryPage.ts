import { wireAreaTravel } from "../../src/features/index.ts";
import { createStore } from "../../src/sdk/store.ts";
import { vec } from "../../src/math/index.ts";

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const say = (text: string) => console.log(`[AREAPAGE] ${Math.round(performance.now())} ${text}`);
window.addEventListener("bs-loaded", async () => {
  const scene = BS.Scene.GetInstance();
  await scene.WaitForUnityLoaded();
  await sleep(3000);
  const find = async (name: string) => {
    const found = await scene.Find(name);
    if (!found) say(`missing ${name}`);
    return found as BS.GameObject;
  };
  const marker = await find("Marker");
  const step = (at: number) => marker.SetLocalPosition(new BS.Vector3(at, -50, 0));
  const areas = {
    hall: { arrival: { point: vec(0, 0.1, 0), yaw: 0 }, zone: await find("HallZone"), scenery: await find("HallScenery") },
    yard: { arrival: { point: vec(300, 0.1, 0), yaw: 0 }, zone: await find("YardZone"), scenery: await find("YardScenery") },
  };
  const room = {
    host: "me",
    watchOnly: false,
    me: () => "me",
    isHost: () => true,
    room: () => new Set(["me"]),
    nameOf: () => "me",
  };
  const wire = () =>
    wireAreaTravel(scene, createStore(scene), room as never, {
      path: "probe.area",
      tag: "probe",
      areas,
      initial: "hall",
      settleMs: 500,
    });
  await step(1); // everything on
  await sleep(6000);
  await step(0);
  const travel = await wire();
  await sleep(3000);
  say(`standing ${JSON.stringify(travel.view())}`);
  await step(2); // only the hall on
  await sleep(6000);
  await step(3); // hops by decision
  for (let hop = 0; hop < 12; hop++) {
    const to = hop % 2 ? "hall" : "yard";
    say(`decide ${to} ${travel.decide(to, { carry: true })}`);
    await sleep(1500);
    say(`arrived ${JSON.stringify(travel.view())}`);
  }
  await step(4); // the world itself moves the player while the room stays in the hall
  for (let hop = 0; hop < 3; hop++) {
    await travel.ready("yard");
    await scene.TeleportTo(new BS.Vector3(300, 0.1, 0), 0, true);
    await sleep(1500);
    say(`moved ${JSON.stringify(travel.view())}`);
    await scene.TeleportTo(new BS.Vector3(0, 0.1, 0), 0, true);
    await sleep(1500);
  }
  await step(5); // no waiting: a jump into an area that is off, as an app portal does
  for (let hop = 0; hop < 3; hop++) {
    await scene.TeleportTo(new BS.Vector3(300, 0.1, 0), 0, true);
    await sleep(1500);
    say(`unannounced ${JSON.stringify(travel.view())}`);
    await scene.TeleportTo(new BS.Vector3(0, 0.1, 0), 0, true);
    await sleep(1500);
  }
  await step(6);
  await scene.TeleportTo(new BS.Vector3(150, 0.1, 0), 0, true); // between areas
  await sleep(1500);
  say(`between ${JSON.stringify(travel.view())}`);
  await step(7);
  travel.dispose();
  await sleep(1500);
  await step(9);
});
