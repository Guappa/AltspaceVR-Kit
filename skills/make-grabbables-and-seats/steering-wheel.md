# A steering wheel the rider turns

A cart or a boat can steer from a wheel the rider grabs and turns instead of a stick; throttle stays on the scheme's
trigger or stick.

- The wheel is its own Rigidbody, a child of its column (below), on a Hinge Joint whose connected body is the body, with
  Auto Configure Connected Anchor on so it stays where it was built
  ([joints](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/joints.md)). Set the hinge's axis to the
  wheel's column, Use Limits on at -135 to 135 (any range under 180), and for a wheel that springs back to centre Use
  Spring on with the spring's strength, damper and a target of 0 set on the Hinge Joint in the Inspector: a page can
  only switch the spring on and off. A light wheel (about 1 kg) with some angular damping keeps it from pushing the
  body around.
- The column is an empty object fixed to the body at the wheel's centred rotation, and the wheel is its child, so the
  wheel's local rotation is its turn alone and the body turning never reads as steering. The one rule for the axis: the
  hinge's axis points along the column away from the rider, and the rim's top turning to their right steers right.
  Model the wheel facing the rider with its local +Z on that axis (or name another as `axis`). Give the wheel a BS
  Object Id so the page finds it.
- The grip is a BS Grab Handle on the wheel object itself, with a rim collider on the Grabbable layer: Soft holds
  wherever the hand touches, so one handle takes either hand or both
  ([VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)). The page
  hears `grab` and `drop` on that object, with the hand
  ([GameObject API](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/gameobject-api.md#gameobject-events)).
- The wheel has no Synced Object of its own, and the body's has `takeOwnershipOnGrab` off as well, so grabbing the
  wheel never hands the body to whoever grabbed it
  ([multiplayer overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/multiplayer/overview.md)). Other
  players' copies of the wheel aren't synced, so to show them the wheel turning, turn a visual-only wheel on every copy
  from the body's own turning, as the Animator's `Speed` is read from its motion.

```ts
import { wireSteeringWheels } from "altspacevr-kit/features";

const wheels = wireSteeringWheels({ mounts, wheels: [{ mount: 0, wheel: cartWheel }] });
```

- Only the rider's page reads the wheel: while its player rides that mount and a hand holds the wheel, it watches the
  wheel's local rotation, maps its turn to the `turn` intent (5° dead zone, full at 135°, in tenths;
  `shape` changes them, `axis` names a hinge axis other than +Z) and holds it with `mounts.holdTurn`. `wireMounts`
  sends one merged intent: while the wheel is held its turn replaces the desktop keys' turn, and throttle and buttons
  come from the keys, at the mounts' rate. In VR the drive graph reads the controller itself; the wheel's turn arrives
  as the page's `turn` intent, which the graph prefers whenever it is further from zero than the stick. Letting go
  hands steering back to the stick and keys, so a spring-centred wheel and a released stick both steer straight.
- A player who grabs the wheel without riding that mount is let go at once (`ReleaseGrab`, which acts on the local
  player only), and their grab steers nothing: the drive graph hears intents from its rider's own page alone
  ([space browser](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/space-browser.md)). A rider who gets
  off still holding the wheel lets go of it too, however they got off.
- Comfort: the wheel steers what the drive graph already eases, so the ride rules in [mounts.md](mounts.md) (Comfort and access) still hold. Nothing moves the
  rider's head or hands for them; the hinge's limits and spring are all the wheel pushes back with. A desktop or
  one-handed rider keeps the scheme's own steering, since the wheel only takes over while it is held.
- Testing: grab the wheel in Play mode (E, or G and H, on desktop), turn it, and check the turn intent reaches the graph
  in both directions and back to straight on release. In the app, check with both hands, a second player grabbing the
  wheel of a ridden mount (let go, no steering on the rider's mount) and the rider getting off mid-turn.
