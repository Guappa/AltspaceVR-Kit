export type Arm = "Left" | "Right";

export interface RestingArms {
  // the arms of this page's player that hang at their side while their unseen hands are elsewhere
  now(): readonly Arm[];
  dispose(): void;
}

// On a flat screen the avatar raises an arm only to hold something; in a headset both arms follow the hands.
export function restingArms(isHeadset: boolean, carried: readonly BS.GameObject[]): RestingArms {
  const holding = new Map<Arm, BS.GameObject>();
  const armOf = (side: number): Arm => (side === BS.HandSide.LEFT ? "Left" : "Right");
  const listeners = carried.map((object) => {
    const grab = ({ detail }: CustomEvent<{ side: number }>): void => {
      holding.set(armOf(detail.side), object);
    };
    const drop = ({ detail }: CustomEvent<{ side: number }>): void => {
      if (holding.get(armOf(detail.side)) === object) holding.delete(armOf(detail.side));
    };
    object.On("grab", grab);
    object.On("drop", drop);
    return () => {
      object.Off("grab", grab);
      object.Off("drop", drop);
    };
  });
  return {
    now: () => (isHeadset ? [] : (["Left", "Right"] as const).filter((arm) => !holding.has(arm))),
    dispose() {
      for (const stop of listeners) stop();
    },
  };
}
