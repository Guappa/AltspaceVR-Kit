import { toQuaternion } from "../sdk/bsValues.ts";
import { moveTo } from "../sdk/placement.ts";

// a fifth of a second to come round, so walking past turns the menu smoothly rather than whipping it after the camera
const ORBIT_SMOOTHING = 0.2;

// Where a menu belongs: the centre of what it serves, and the pose the scene gave it, which sets its distance and height.
export interface Spot {
  centre: BS.VectorValue;
  home: Pick<BS.TransformValue, "position" | "rotation">;
  // the panel hangs past the centre from the viewer, for a centre a player walks right up to (a sign), so it never fills the view
  beyond?: boolean;
}

export interface SpotMenuPlacement {
  // `orbit` (the default): round the centre about the vertical, always facing each viewer; false: at the scene's pose
  orbit?: boolean;
}

export interface SpotMenu {
  place(spot: Spot): void;
}

// Orbits the spot's centre facing each viewer, readable and pressable from any side; the app turns the pivot by the camera's position, never its rotation.
export function spotMenu(holder: BS.GameObject, placement: SpotMenuPlacement = {}): SpotMenu {
  if (placement.orbit === false) {
    return {
      place({ home }) {
        moveTo(holder, home.position);
        holder.SetRotation(toQuaternion(home.rotation));
      },
    };
  }
  const pivot = new BS.GameObject("SpotMenuOrbit");
  void pivot.AddComponent(
    new BS.Billboard({ smoothing: ORBIT_SMOOTHING, enableXAxis: false, enableYAxis: true, enableZAxis: false }),
  );
  void holder.SetParent(pivot, false);
  // the billboard points the pivot away from the viewer, and a panel reads from behind its forward axis, so it keeps the pivot's turn
  holder.SetLocalRotation(new BS.Quaternion(0, 0, 0, 1));
  return {
    place({ centre, home, beyond }) {
      const reach = Math.hypot(home.position.x - centre.x, home.position.z - centre.z);
      moveTo(pivot, { x: centre.x, y: home.position.y, z: centre.z });
      holder.SetLocalPosition(new BS.Vector3(0, 0, beyond ? reach : -reach));
    },
  };
}
