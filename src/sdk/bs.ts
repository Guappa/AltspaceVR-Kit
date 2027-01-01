// The SDK ships no type definitions, so these cover the part of its page API the kit and its worlds use.
declare global {
  namespace BS {
    class Vector2 {
      constructor(x: number, y: number);
    }

    class Vector3 {
      constructor(x: number, y: number, z: number);
    }

    class Vector4 {
      constructor(x: number, y: number, z: number, w: number);
      x: number;
      y: number;
      z: number;
      w: number;
    }

    class Quaternion {
      constructor(x: number, y: number, z: number, w: number);
    }

    interface VectorValue {
      x: number;
      y: number;
      z: number;
    }

    interface QuaternionValue extends VectorValue {
      w: number;
    }

    interface TransformValue {
      position: VectorValue;
      rotation: QuaternionValue;
      // present when watched for with PN.localRotation
      localRotation?: QuaternionValue;
    }

    interface PropertyName {
      readonly propertyName: unique symbol;
    }

    const PN: {
      readonly position: PropertyName;
      readonly rotation: PropertyName;
      readonly localRotation: PropertyName;
      readonly localScale: PropertyName;
    };

    interface ComponentTypes {
      readonly AudioSource: { readonly componentType: "AudioSource" };
      readonly Rigidbody: { readonly componentType: "Rigidbody" };
      readonly Light: { readonly componentType: "Light" };
      readonly SyncedObject: { readonly componentType: "SyncedObject" };
      readonly AssetBundle: { readonly componentType: "AssetBundle" };
      readonly KitItem: { readonly componentType: "KitItem" };
    }

    const CT: ComponentTypes;

    interface UserData {
      uid: string;
      id: string;
      name: string;
      isLocal: boolean;
      isSpaceAdmin?: boolean;
    }

    interface SpaceStateChange {
      path: string;
      value?: unknown;
      deleted: boolean;
    }

    interface SpaceStateDetail {
      // a whole snapshot: on joining, after a reconnect, when a value turns protected or public; it can come more than once
      full: boolean;
      changes: SpaceStateChange[];
    }

    // every value by its full dotted path
    interface SpaceStateMirror {
      public: Record<string, unknown>;
      protected: Record<string, unknown>;
    }

    interface LeavingDetail {
      isLastUser: boolean;
      waitUntil(work: Promise<unknown>): void;
    }

    interface OneShotDetail {
      data: string;
      fromId: string;
      // set by the app for the world's owner alone, so a page can trust it where a player's isSpaceAdmin can be faked
      fromAdmin: boolean;
    }

    // a key's Unity KeyCode number, from a physical keyboard, in the app and in Play mode
    interface KeyDetail {
      key: number;
    }

    // controller events reach the page in the app only, never in Play mode
    interface ButtonDetail {
      button: number;
      side: number;
    }

    interface StickDetail {
      hand: number;
      x: number;
      y: number;
    }

    interface TriggerDetail {
      hand: number;
      value: number;
    }

    interface PointerDetail {
      point: VectorValue;
      normal: VectorValue;
      side: number;
    }

    interface TeleportDetail {
      position: VectorValue;
      rotation: VectorValue;
      isSpawn: boolean;
    }

    // Unity's KeyCode names and numbers, and the controller's buttons and hands, each by its name
    const KeyCode: Readonly<Record<string, number>>;
    const ButtonType: Readonly<Record<string, number>>;
    const HandSide: { readonly LEFT: number; readonly RIGHT: number };
    // Unity's layer numbers by name; only objects on UI and Menu take a click
    const L: {
      readonly Default: number;
      readonly TransparentFX: number;
      readonly IgnoreRaycast: number;
      readonly UserLayer1: number;
      readonly Water: number;
      readonly UI: number;
      readonly UserLayer2: number;
      readonly UserLayer3: number;
      readonly UserLayer4: number;
      readonly UserLayer5: number;
      readonly UserLayer6: number;
      readonly UserLayer7: number;
      readonly UserLayer8: number;
      readonly UserLayer9: number;
      readonly UserLayer10: number;
      readonly UserLayer11: number;
      readonly UserLayer12: number;
      readonly UserLayer13: number;
      readonly UserLayer14: number;
      readonly UserLayer15: number;
      readonly Grabbable: number;
      readonly Invisible: number;
      readonly Menu: number;
      readonly CharacterColliders: number;
      readonly CharacterHandColliders: number;
    };
    const ForceMode: {
      readonly Force: number;
      readonly Impulse: number;
      readonly VelocityChange: number;
      readonly Acceleration: number;
    };

    interface ToastOptions {
      // seconds
      timeout?: number;
      delay?: number;
      // the card's accent, RGBA from 0 to 1; the app's own colour when left out
      color?: Vector4;
    }

    // an app service's push to the page: `command` names the service, `evt` what happened
    interface HostExtensionEvent {
      command: string;
      evt: string;
      data: unknown;
    }

    // a host extension's answer: `ok` false with an `error` code on a refusal or a timeout, the service's fields beside it
    interface HostExtensionReply {
      ok: boolean;
      error?: string;
      message?: string;
      [field: string]: unknown;
    }

    // "" until the room is joined
    type RoomKind = "public" | "private" | "event" | "";

    type InstanceAccess = "private" | "friends" | "friends_plus";

    // the same in a world's public instance and in every private or event instance of it
    interface WorldInfo {
      id: string;
      name: string;
      description: string;
      imageUrl: string | null;
      bannerUrl: string | null;
      // 1000 is public, anything lower restricted
      accessLevel: number;
      // the creator of a private instance is its admin, not the world's owner
      isOwner: boolean;
    }

    // also the `data` of the host-ext event `instances`/`room`, raised each time the player has joined a room
    interface RoomInfo {
      roomKind: RoomKind;
      isPrivateInstance: boolean;
      isEventInstance: boolean;
      // null in the public instance; names the instance and is no secret
      key: string | null;
      // 0 outside an event's instance
      eventsV2Id: number;
      access: InstanceAccess | null;
      // 0 when the app doesn't know
      maxOccupancy: number;
      canOverflow: boolean;
      canCreate: boolean;
      // a private instance's creator while inside it, and the world's owner and moderators everywhere: isSpaceAdmin
      isAdmin: boolean;
      // null outside a SideQuest world
      world: WorldInfo | null;
    }

    interface MatchSeat {
      uid: string;
      name: string;
      isHost: boolean;
      // a player who drops out keeps their seat for a while
      isPresent: boolean;
      isLocal: boolean;
    }

    interface Match {
      key: string;
      status: "lobby" | "inProgress" | "ended";
      seats: MatchSeat[];
    }

    type RoomInfoReply = ({ ok: true } & RoomInfo) | { ok: false; error: string; message?: string };

    interface RoleToken {
      token: string;
      role: "owner" | "moderator" | "staff" | "visitor";
      staff: boolean;
      expiresAt: string;
    }

    class Scene {
      static GetInstance(): Scene;
      // every scene object carrying an id, sent once as the scene loads, plus objects the page makes
      objects?: Record<string, GameObject | undefined>;
      localUser?: UserData;
      // the room's values as last heard, empty until the player has joined it
      spaceStateJson?: SpaceStateMirror;
      users: Record<string, UserData | undefined>;
      // null outside a matchmade game's match, in SDK Play mode too
      match?: Match | null;
      SetSettings(settings: SceneSettings): Promise<void>;
      On(event: "match-changed", handler: (event: CustomEvent<Match | null>) => void): void;
      On(event: "space-state" | "world-state", handler: (event: CustomEvent<SpaceStateDetail>) => void): void;
      // once Unity destroyed an object the page knew; the page has already dropped it from `objects`
      On(event: "object-removed", handler: (event: CustomEvent<{ unityId: number | string; object: GameObject }>) => void): void;
      On(event: "unity-loaded", handler: () => void): void;
      On(event: "user-joined" | "user-left", handler: (event: CustomEvent<UserData>) => void): void;
      On(event: "user-leaving", handler: (event: CustomEvent<LeavingDetail>) => void): void;
      On(event: "one-shot", handler: (event: CustomEvent<OneShotDetail>) => void): void;
      On(event: "key-press" | "key-release", handler: (event: CustomEvent<KeyDetail>) => void): void;
      On(event: "button-pressed" | "button-released", handler: (event: CustomEvent<ButtonDetail>) => void): void;
      On(event: "controller-axis-update", handler: (event: CustomEvent<StickDetail>) => void): void;
      On(event: "trigger-axis-update", handler: (event: CustomEvent<TriggerDetail>) => void): void;
      // the local player moved by a teleport of any kind: a script's, a portal's, a seat's, a respawn
      On(event: "player-teleported", handler: (event: CustomEvent<TeleportDetail>) => void): void;
      On(event: "host-ext", handler: (event: CustomEvent<HostExtensionEvent>) => void): void;
      // each stops the app using that control, while the page still hears it; a block stays until lifted
      SetBlockLeftThumbstick(blocked: boolean): Promise<void>;
      SetBlockRightThumbstick(blocked: boolean): Promise<void>;
      SetBlockRightPrimary(blocked: boolean): Promise<void>;
      SetBlockRightSecondary(blocked: boolean): Promise<void>;
      SetBlockLeftTrigger(blocked: boolean): Promise<void>;
      SetBlockRightTrigger(blocked: boolean): Promise<void>;
      // the left stick's click runs, the right one's recentres a seated player
      SetBlockLeftThumbstickClick(blocked: boolean): Promise<void>;
      SetBlockRightThumbstickClick(blocked: boolean): Promise<void>;
      // the app's toast, for the local player only; an app from before it has none
      ShowToast?(text: string, options?: ToastOptions): Promise<void>;
      // the app's own page for a group, world or event, shown only right after the player's click; an app from before them has none
      OpenGroup?(groupId: number): Promise<void>;
      OpenWorld?(worldId: number): Promise<void>;
      OpenEvent?(groupId: number, eventId: string): Promise<void>;
      // the settings named, leaving every other one as it is, where SetSettings sends them all
      SetSomeSettings(settings: Readonly<Record<string, number | boolean>>): Promise<void>;
      // the local player's own size, which everyone sees, and the avatars' colour on this screen alone; an app from before them has none
      SetPlayerScale?(scale: number): Promise<void>;
      SetPlayerHeight?(metres: number): Promise<void>;
      SetAvatarSaturation?(saturation: number, fadeSeconds?: number): Promise<void>;
      // holds players in the loading cage while the page builds, up to the app's own time limit
      SetWorldBuilding(building: boolean): Promise<void>;
      OneShot(message: object): Promise<void>;
      Find(name: string): Promise<GameObject | null>;
      // resolves once Unity reports the scene loaded, its objects carrying an id sent into `objects` before it
      WaitForUnityLoaded(): Promise<void>;
      // a hierarchy path, each object on it carrying a BS Object Id; a top-level object's path is its plain name
      FindByPath(path: string): Promise<GameObject | undefined>;
      SpaceStateGet(path: string): Promise<unknown>;
      SpaceStateSet(path: string, value: unknown): Promise<void>;
      // the local player's own user state, which nobody else can write and everyone can read
      UserStateSet(key: string, value: unknown): Promise<void>;
      // the local player's value, or another participant's with their uid
      UserStateGet(key: string, uid?: string): Promise<unknown>;
      // every public key at once, with the revision a later space-state event is newer than
      SpaceStateGetAll(): Promise<{ revision?: number; public: Record<string, unknown> }>;
      SpaceStateDelete(path: string): Promise<void>;
      // shared by the public instance and its overflows, app only: every call rejects while it is unavailable
      WorldStateGet(path: string): Promise<unknown>;
      WorldStateSet(path: string, value: unknown, options?: { protected?: boolean }): Promise<void>;
      WorldStateDelete(path: string, options?: { protected?: boolean }): Promise<void>;
      // the last values heard, kept while world state is unavailable
      worldStateJson?: { public: Record<string, unknown>; protected: Record<string, unknown> };
      // takes back a handler given to On, which it must be the same function as
      Off(event: string, handler: (event: never) => void): void;
      GetRoleToken(nonce?: string): Promise<RoleToken>;
      SetSpawnPoint(east: number, up: number, north: number, yaw: number): Promise<void>;
      // asks an app service (`xp`, `instances`, `match`); it resolves with `ok` false rather than rejecting
      HostExtension?(extension: string, command: string, data: object): Promise<HostExtensionReply>;
      // which room this is and its world; `ok` false with `app_unavailable` in SDK Play mode
      GetRoomInfo?(): Promise<RoomInfoReply>;
      // reaches a graph's On BullSchript Callback Received with this return id, on any object, with no object id needed
      SendToVisualScripting(returnId: string, data: unknown): Promise<void>;
      // offers a website in the player's menu browser, after a dialog; resolves once passed on, not once opened
      OpenPage(url: string): Promise<void>;
      // moves the local player, turned to `yaw` degrees, their own movement stopped when `stop` holds
      TeleportTo(position: Vector3, yaw: number, stop: boolean): Promise<void>;
      // null on a miss, or a command code, the hit object's id, the point and the normal, all joined by `¶`; the mask is Unity's, a bit per layer
      Raycast(origin: Vector3, direction: Vector3, distance: number, layerMask?: number): Promise<string | null>;
      // true in a headset, false on a flat screen
      IsVR(): Promise<boolean>;
      // pushes the local player, refused unless the world lets any script change physics
      AddPlayerForce(force: Vector3, mode: number): Promise<void>;
    }

    class GameObject {
      constructor(name?: string);
      name?: string;
      // the key in scene.objects, set once the object is linked to Unity; the bridge hands it over as a number
      unityId?: number | string;
      // the parent's unityId as a string, "0" at the top of the scene
      parent?: string;
      // the same on every player's copy, set before the SyncedObject is added
      SetNetworkId(id: string): Promise<void>;
      SetActive(active: boolean): Promise<void>;
      Destroy(): Promise<void>;
      SetPosition(position: Vector3): Promise<void>;
      SetRotation(rotation: Quaternion): Promise<void>;
      SetLocalPosition(position: Vector3): Promise<void>;
      SetLocalRotation(rotation: Quaternion): Promise<void>;
      WatchTransform(properties: PropertyName[], handler: (transform: TransformValue) => void): Promise<void>;
      AddComponent<T extends Component>(component: T): Promise<T>;
      SetLocalScale(scale: Vector3): Promise<void>;
      // a BS.L layer number
      SetLayer(layer: number): Promise<void>;
      // with `worldPositionStays` false the object keeps its local pose, now measured from the new parent
      SetParent(parent: GameObject, worldPositionStays: boolean): Promise<void>;
      // makes the local player let go of this object; false when they don't hold it, another player's grab included
      ReleaseGrab(): Promise<boolean>;
      GetComponent(type: ComponentTypes["AudioSource"]): AudioSource | null;
      GetComponent(type: ComponentTypes["Rigidbody"]): Rigidbody | null;
      GetComponent(type: ComponentTypes["Light"]): Light | null;
      GetComponent(type: ComponentTypes["SyncedObject"]): SyncedObject | null;
      GetComponent(type: ComponentTypes["AssetBundle"]): AssetBundle | null;
      GetComponent(type: ComponentTypes["KitItem"]): KitItem | null;
      // only components on objects that carry a BS Object Id come back
      GetComponentAsync<Kind>(type: abstract new () => Kind): Promise<Kind | null>;
      GetComponentsInChildrenAsync<Kind>(type: abstract new () => Kind, includeInactive: boolean): Promise<Kind[]>;
      // needs a ColliderEvents on the object; `tag` names what came in, a BS.PlayerTag for a part of the local player
      On(
        event: "trigger-enter" | "trigger-exit",
        handler: (event: CustomEvent<{ user?: UserData; tag?: string; name?: string }>) => void,
      ): void;
      // a player's hand takes the object or lets it go
      On(event: "grab" | "drop", handler: (event: CustomEvent<{ point?: VectorValue; side: number }>) => void): void;
      On(event: "world-option", handler: (event: CustomEvent<{ isOn: boolean }>) => void): void;
      On(event: "click", handler: (event: CustomEvent<{ point: VectorValue }>) => void): void;
      // the laser or mouse on a UI-layer collider of this object, at most once a frame and only once it has moved
      On(event: "pointer-enter" | "pointer-move", handler: (event: CustomEvent<PointerDetail>) => void): void;
      On(event: "pointer-exit", handler: (event: CustomEvent<{ side: number }>) => void): void;
      // a graph's Send Page Message aimed at this object, its text as sent
      On(event: "browser-message", handler: (event: CustomEvent<string>) => void): void;
      Off(event: string, handler: (event: never) => void): void;
    }

    class Component {}

    // changes the local player's movement while enabled, by the settings' keys; disabling it puts the world's own back
    class PlayerPhysics extends Component {
      constructor(options: { changes: MovementChanges });
      changes: MovementChanges;
    }

    // settings by the keys the SDK's Every Setting page lists, such as `physics_move_speed`
    type MovementChanges = Readonly<Record<string, number | boolean>>;

    // The SDK's component bridge ships undocumented: a page reads what the app has of it with `readCapabilities` first.
    namespace Unity {
      class AudioStream {
        SetUrl(url: string): Promise<void>;
        SetLoop(loop: boolean): Promise<void>;
        SetPlayOnEnable(enabled: boolean): Promise<void>;
        Play(): Promise<void>;
        Stop(): Promise<void>;
        GetState(): Promise<number>;
        GetFailureReason(): Promise<string>;
      }
      const BSAudioStreamState: {
        readonly Playing: number;
        readonly Stopped: number;
        readonly Failed: number;
      };
      class Transform {
        TransformPoint(point: Vector3): Promise<VectorValue>;
      }
      class Animator {
        SetBool(name: string, value: boolean): Promise<void>;
        // `offset` is seconds into the state, so every page lands the same frame of a shared clock
        CrossFadeInFixedTime(state: string, duration: number, layer: number, offset: number): Promise<void>;
      }

      interface Colour {
        r: number;
        g: number;
        b: number;
        a: number;
      }

      // a colour goes into the renderer's own property block, so it never touches a shared material
      class Renderer {
        SetMaterialColor(name: string, colour: Colour): Promise<void>;
        ClearMaterialProperties(): Promise<void>;
      }

      // sends any event key through the scene's Grant XP component; its Minimum Seconds counts every key together
      class GrantXP {
        GrantKey(key: string): Promise<void>;
      }

      // Stop ends the emission and lets the pieces already out live out their life
      class ParticleSystem {
        Play(): Promise<void>;
        Stop(): Promise<void>;
      }
    }

    class AudioSource extends Component {
      volume: number;
      Play(): void;
      PlayOneShot(index: number): void;
    }

    // a scene light's colour and brightness; writing either reaches only this player's view
    class Light extends Component {
      color: Vector4;
      intensity: number;
    }

    class Rigidbody extends Component {
      velocity: Vector3;
      angularVelocity: Vector3;
      useGravity: boolean;
      isKinematic: boolean;
      MovePosition(position: Vector3): Promise<void>;
      MoveRotation(rotation: Quaternion): Promise<void>;
    }

    // windows, osx, linux, android, ios and visionOS urls; an empty url skips that platform
    class AssetBundle extends Component {
      constructor(
        windowsUrl?: string,
        osxUrl?: string,
        linuxUrl?: string,
        androidUrl?: string,
        iosUrl?: string,
        vosUrl?: string,
        isScene?: boolean,
        legacyShaderFix?: boolean,
      );
      windowsUrl: string;
      androidUrl: string;
      isScene: boolean;
      legacyShaderFix: boolean;
      On(event: "progress", handler: (event: CustomEvent<{ progress: number }>) => void): void;
    }

    // instantiates a prefab from a loaded bundle by its path, `*` for the bundle's first
    class KitItem extends Component {
      constructor(path?: string, resetTransform?: boolean);
      path: string;
      resetTransform: boolean;
      // true after a failed load too
      isLoaded: boolean;
    }

    // the page's <bs-snippet> element
    interface SnippetElement extends HTMLElement {
      // set once the asset's object exists, back to null once it is removed
      gameObject?: GameObject | null;
    }

    interface SnippetContext {
      element: HTMLElement;
      name: string;
      // the element's own object, placed from its attributes; destroyed with everything under it after unmount
      root: GameObject;
    }

    interface SnippetHandlers {
      mount(element: HTMLElement, context: SnippetContext): void | Promise<void>;
      unmount?(element: HTMLElement, context: SnippetContext): void | Promise<void>;
    }

    const snippets: {
      register(name: string, handlers: SnippetHandlers): void;
      // in the page's script, on no docs page
      isRegistered(name: string): boolean;
    };

    class BoxCollider extends Component {
      constructor(options?: { isTrigger?: boolean; center?: Vector3; size?: Vector3 });
      isTrigger: boolean;
      center: Vector3;
      size: Vector3;
    }

    // shares the object's pose with every player, one of them its owner at a time; an interface, so a world's own declaration merges into it
    interface SyncedObject extends Component {
      // the app reads these once, a frame after the object starts; the position is shared whatever syncPosition says
      syncPosition: boolean;
      syncRotation: boolean;
      takeOwnershipOnCollision: boolean;
      takeOwnershipOnGrab: boolean;
      kinematicIfNotOwned: boolean;
      // in the script with a default of -1, on no docs page
      resetAfterSeconds: number;
      takeOwnershipOnProximity: boolean;
      // with takeOwnershipOnGrab, a hand closing on it takes it from its holder; read at each hand-over, so it can change any time
      takeFromHand: boolean;
      // does nothing in SDK Play mode without local multiplayer, and nothing while another player holds the object
      TakeOwnership(): Promise<void>;
      // false always in SDK Play mode without local multiplayer
      DoIOwn(): Promise<boolean>;
    }
    const SyncedObject: new (options?: Partial<Omit<SyncedObject, "TakeOwnership" | "DoIOwn">>) => SyncedObject;

    type AvatarSide = "LEFT" | "RIGHT";
    type AvatarBone =
      | "HEAD"
      | "HIPS"
      | "CHEST"
      | `${AvatarSide}ARM_${"UPPER" | "LOWER" | "HAND"}`
      | `${AvatarSide}LEG_${"UPPER" | "LOWER" | "FOOT"}`;
    const AvatarBoneName: Readonly<Record<AvatarBone, number>>;

    // streams a .rigs Gaussian splat from an https address; an empty url ends the stream
    class Splat extends Component {
      constructor(options?: { url?: string });
      url: string;
    }

    // pins its object to the local player, whatever uid it is given; `autoSync` shows it on the wearer to everyone else
    class AttachedObject extends Component {
      constructor(options: {
        avatarAttachmentPoint: number;
        attachmentPosition: Vector3;
        attachmentRotation?: Quaternion;
        autoSync?: boolean;
      });
      Attach(uid: string): Promise<void>;
      Detach(uid: string): Promise<void>;
    }

    // sends the object's collisions and trigger contacts to the page as events on it
    class ColliderEvents extends Component {}

    // the local player's own parts, as a trigger or collision event's `tag` names them
    const PlayerTag: {
      readonly HEAD: string;
      readonly BODY: string;
      readonly LEFT_HAND: string;
      readonly RIGHT_HAND: string;
      readonly FEET: string;
    };
    function IsPlayerTag(tag: string): boolean;

    // what the space lets the local player do and hear; a setting left unset goes out at its default, and altvr.app's win
    class SceneSettings {
      VoiceDistanceMultiplier: number;
    }

    // turns its object to each viewer's camera position, the forward axis pointing away from them; the app runs it per viewer
    class Billboard extends Component {
      constructor(options: { smoothing: number; enableXAxis: boolean; enableYAxis: boolean; enableZAxis: boolean });
    }

    class WorldOption extends Component {
      constructor(options: { slot: number; label: string; isToggle: boolean; isOn: boolean });
    }

    class UIPanel extends Component {
      constructor(options: { resolution: Vector2 });
      SetBackgroundColor(colour: Vector4): void;
    }

    type UIStyles = { [property: string]: string | number | undefined };

    class UIElement {
      style: UIStyles;
      SetStyles(styles: UIStyles): void;
      Destroy(): void;
    }

    class UIVisualElement extends UIElement {
      constructor(panel: UIPanel, parent?: UIElement);
      // on each concrete element, not on their UIElement base
      AddClass(name: string): void;
      OnClick(handler: () => void): void;
    }

    class UIKitText extends UIElement {
      constructor(panel: UIPanel, parent?: UIElement);
      AddClass(name: string): void;
      text: string;
      variant: string;
      wrap: boolean;
    }

    class UIKitButton extends UIElement {
      constructor(panel: UIPanel, parent?: UIElement);
      AddClass(name: string): void;
      text: string;
      variant: string;
      size: string;
      OnClick(handler: () => void): void;
    }

    // the app reports a player's change only, never one the page set, with the control's new value
    interface UIChange {
      value: unknown;
    }

    class UIKitToggle extends UIElement {
      constructor(panel: UIPanel, parent?: UIElement);
      AddClass(name: string): void;
      checked: boolean;
      label: string;
      OnChange(handler: (event: UIChange) => void): void;
    }

    class UIKitSlider extends UIElement {
      constructor(panel: UIPanel, parent?: UIElement);
      AddClass(name: string): void;
      value: number;
      minValue: number;
      maxValue: number;
      step: number;
      showValue: boolean;
      valueFormat: string;
      label: string;
      tone: string;
      OnChange(handler: (event: UIChange) => void): void;
    }

    class UIKitProgressBar extends UIElement {
      constructor(panel: UIPanel, parent?: UIElement);
      AddClass(name: string): void;
      value: number;
      tone: string;
      size: string;
    }

    class UIKitCard extends UIElement {
      constructor(panel: UIPanel, parent?: UIElement);
      AddClass(name: string): void;
      image: string;
      title: string;
      subtitle: string;
      stats: string;
      badges: string;
      actionText: string;
      OnClick(handler: () => void): void;
      OnChange(handler: (event: { value: string }) => void): void;
    }
  }
}

export {};
