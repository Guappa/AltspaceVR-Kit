import { TEXT } from "../text.ts";

// What the kit and its worlds call on the SDK's page API by what a player loses without it; `Scene#Find` is a prototype method.
export const CAPABILITIES = {
  vectors: ["Vector2", "Vector3", "Vector4", "Quaternion"],
  roomEvents: ["Scene.GetInstance", "Scene#On"],
  sceneObjects: ["Scene#Find"],
  objectPaths: ["Scene#FindByPath"],
  spaceState: ["Scene#SpaceStateGet", "Scene#SpaceStateSet"],
  spaceStateListing: ["Scene#SpaceStateGetAll", "Scene#SpaceStateDelete", "Scene#Off"],
  userState: ["Scene#UserStateSet", "Scene#UserStateGet"],
  oneShots: ["Scene#OneShot"],
  roleToken: ["Scene#GetRoleToken"],
  roomInfo: ["Scene#GetRoomInfo"],
  teleport: ["Scene#TeleportTo"],
  spawnPoint: ["Scene#SetSpawnPoint"],
  graphMessages: ["Scene#SendToVisualScripting"],
  toasts: ["Scene#ShowToast"],
  xpGrants: ["Unity.GrantXP#GrantKey"],
  xpStatus: ["Scene#HostExtension"],
  inputNames: ["KeyCode.Space", "ButtonType.PRIMARY", "HandSide.LEFT"],
  inputBlocking: [
    "Scene#SetBlockLeftThumbstick",
    "Scene#SetBlockRightThumbstick",
    "Scene#SetBlockRightPrimary",
    "Scene#SetBlockRightSecondary",
    "Scene#SetBlockLeftTrigger",
    "Scene#SetBlockRightTrigger",
    "Scene#SetBlockLeftThumbstickClick",
    "Scene#SetBlockRightThumbstickClick",
  ],
  objectPlacement: [
    "GameObject#SetActive",
    "GameObject#SetPosition",
    "GameObject#SetRotation",
    "GameObject#SetLocalPosition",
    "GameObject#SetLocalRotation",
    "GameObject#SetLocalScale",
    "GameObject#SetParent",
    "GameObject#WatchTransform",
    "PN.position",
    "PN.rotation",
  ],
  grabRelease: ["GameObject#ReleaseGrab"],
  clickTargets: ["GameObject#SetLayer", "L.UI", "BoxCollider"],
  syncedOwnership: ["CT.SyncedObject", "SyncedObject#DoIOwn"],
  objectComponents: ["GameObject#AddComponent", "GameObject#GetComponent", "CT.AudioSource", "CT.Rigidbody"],
  lights: ["CT.Light"],
  objectEvents: ["GameObject#On"],
  componentLookup: ["GameObject#GetComponentAsync", "GameObject#GetComponentsInChildrenAsync"],
  screenTransforms: ["Unity.Transform#TransformPoint", "PN.localScale"],
  rendererColours: ["Unity.Renderer#SetMaterialColor", "Unity.Renderer#ClearMaterialProperties"],
  particleStops: ["Unity.ParticleSystem#Play", "Unity.ParticleSystem#Stop"],
  animatorBools: ["Unity.Animator#SetBool"],
  animatorFades: ["Unity.Animator#CrossFadeInFixedTime"],
  sounds: ["AudioSource#PlayOneShot", "AudioSource#Play"],
  audioStreams: [
    "Unity.AudioStream#SetUrl",
    "Unity.AudioStream#SetLoop",
    "Unity.AudioStream#SetPlayOnEnable",
    "Unity.AudioStream#Play",
    "Unity.AudioStream#Stop",
    "Unity.AudioStream#GetState",
    "Unity.AudioStream#GetFailureReason",
    "Unity.BSAudioStreamState.Playing",
    "Unity.BSAudioStreamState.Stopped",
    "Unity.BSAudioStreamState.Failed",
  ],
  playerPhysics: ["PlayerPhysics"],
  bodies: ["Rigidbody#MovePosition", "Rigidbody#MoveRotation"],
  headAttachments: ["AttachedObject#Attach", "AvatarBoneName.HEAD"],
  headWear: [
    "AttachedObject#Attach",
    "AttachedObject#Detach",
    "AvatarBoneName.HEAD",
    "ColliderEvents",
    "IsPlayerTag",
    "PlayerTag.HEAD",
  ],
  bodyWear: [
    "AttachedObject#Attach",
    "AttachedObject#Detach",
    "AvatarBoneName.HIPS",
    "AvatarBoneName.LEFTARM_UPPER",
    "Scene#IsVR",
  ],
  sceneSettings: ["SceneSettings", "Scene#SetSettings"],
  billboards: ["Billboard"],
  worldOptions: ["WorldOption"],
  // looked for on the element the kit builds: the app defines AddClass on each concrete element, not on their UIElement base
  panels: [
    "UIPanel",
    "UIPanel#SetBackgroundColor",
    "UIVisualElement",
    "UIVisualElement#AddClass",
    "UIVisualElement#SetStyles",
    "UIVisualElement#OnClick",
    "UIVisualElement#Destroy",
  ],
  panelWidgets: [
    "UIKitText",
    "UIKitButton#OnClick",
    "UIKitToggle#OnChange",
    "UIKitSlider#OnChange",
    "UIKitProgressBar",
    "UIKitCard#OnChange",
    "UIKitCard#OnClick",
  ],
} as const satisfies Record<string, readonly string[]>;

export type Capability = keyof typeof CAPABILITIES;

export interface CapabilityReport {
  present: Capability[];
  missing: { capability: Capability; members: string[] }[];
}

function stepInto(value: unknown, key: string): unknown {
  return (typeof value === "object" && value !== null) || typeof value === "function" ? Reflect.get(value, key) : undefined;
}

function memberAt(sdk: unknown, path: string): unknown {
  const [owner = "", method] = path.split("#");
  const holder = owner.split(".").reduce(stepInto, sdk);
  if (method === undefined) return holder;
  return stepInto(typeof holder === "function" ? holder.prototype : undefined, method);
}

// a class or method must be callable; a value (a component type, a bone) only has to be there
function isThere(sdk: unknown, path: string): boolean {
  const value = memberAt(sdk, path);
  return path.includes("#") || /^[A-Z]\w*$/.test(path) ? typeof value === "function" : value !== undefined;
}

// What this app's page API holds of every capability, read at boot so a page never calls what isn't there.
export function readCapabilities(sdk: unknown = Reflect.get(globalThis, "BS")): CapabilityReport {
  const report: CapabilityReport = { present: [], missing: [] };
  for (const capability of Object.keys(CAPABILITIES) as Capability[]) {
    const absent = CAPABILITIES[capability].filter((path) => !isThere(sdk, path));
    if (absent.length === 0) report.present.push(capability);
    else report.missing.push({ capability, members: absent });
  }
  return report;
}

export const hasCapability = (report: CapabilityReport, capability: Capability): boolean => report.present.includes(capability);

// One line for the app's log with everything there and missing, then what a player loses for each one missing.
export function reportCapabilities(report: CapabilityReport): void {
  console.log(
    TEXT.capabilities.line(
      report.present,
      report.missing.map(({ capability }) => capability),
    ),
  );
  for (const { capability, members } of report.missing) {
    console.warn(TEXT.capabilities.missing(capability, members, TEXT.capabilities.without[capability]));
  }
}
