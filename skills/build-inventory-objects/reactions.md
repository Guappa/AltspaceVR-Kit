# Items that react

- A reaction to the player (a sound when it is picked up, a sound and particles when it is knocked) is the object's one
  graph, the Script Machine on the prefab's root, and each copy runs its graph on its own:
  - A pickup: **On Grab** needs the SDK's BS Held Events on the object and fires only on the grabbing player's copy. For
    the whole room to hear it, the owner's copy watches the holder each frame (the holder is the same on every device)
    and, on a new pickup, sets a synced value every copy plays from
    ([inventory objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md),
    [VR interaction](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/components/vr-interaction.md)).
  - A press: a click reaches only colliders on the UI or Menu layer, and an object's layers are cleared when it spawns,
    so **On Click** never fires on an item ([layers](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/layers.md)).
    A desktop player sets it off by grabbing it with the grab key; a VR player can point and pull the trigger from a
    distance, which is a grab too. A BS Grab Handle needs its collider on its own object.
  - A knock: **On Collision Enter** never reaches an object's graph in the app, and the app replaces the Rigidbody on
    spawn, so a saved reference to it is empty. The owner's copy finds a knock from its own motion each physics step,
    with speed worked out from its position: moving at about 0.5 m/s or more and losing about 40 % of that speed in one
    step is a knock (measured in the app), with a short cooldown, sent to every copy the same way.
  - A shake: each frame, take the object's own Transform position minus the holder's head position (**Holder Pose**),
    so a jump, a walk or a teleport cancels out and only the hand's motion is left; from the world position alone a
    jump set the shake off and a real hand shake didn't. Only the holder's own copy has that pose
    ([scripts in objects](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/scripts.md)): while someone else
    holds the item, **Has Pose** is false on the owner's copy and nothing cancels their jump or walk. Work out the speed from the distance moved that frame, capped
    so a teleport isn't a shake, then how fast that speed changes, capped so the jolt of a pickup stays under the line,
    and smooth it (a lerp of about 0.15 a frame). A smoothed change above about 18 is a deliberate shake, where a hand
    shaking about 10 cm three times a second averages about 23 (measured on SDK 4.0.47). Run the detection on the
    owner's copy (**Is Owner**) whenever anyone holds the item: it follows the holder's hand on every screen, so the
    owner's copy sees another player's shake and shares what it shows with everyone, while the holder's own copy only
    gives its own player feedback (a haptic buzz), so nobody gets two different results. Give it a cooldown as long as
    what it shows stays up, so each message is read before the next, and offer a button as well (**On Primary Down**)
    for players who can't shake.
  - The owner's copy sees a remote holder's hand through the network, slightly smoothed, so a gentle shake can fall
    under the line there; a shake seen from a remote holder takes a lower threshold. *Needs an app test:* the right
    value for it.
  - The owner's copy never sees another player's button presses, so a button (On Primary Down, a trigger) reaches the
    room only when the owner holds the item; anything everyone should see from another holder needs a trigger the
    owner's copy can see, such as the item's motion.
  - In the editor's Play mode nothing tells **Is Held By Me** or **Holder Pose** about a grab, so they read false and
    zero there whatever happens; to test a held reaction in Play mode, also keep a graph variable that **On Grab** and
    **On Release** set, and test the head-relative motion in the app.
  - Graph reactions run on other players' copies only at Balanced and Full Trust, and scripts in objects are not
    switched on for everyone yet; the Safe version stays silent.
- Synced values ([your copy and everyone else's](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/inventory-objects.md#your-copy-and-everyone-elses)) carry
  what one copy decided to every copy, with three traps:
  - **On Synced Value Changed** fires only when the value changes, so setting the value it already holds shows nothing.
    An object that picks a random message never picks the one showing (or adds a counter), or the second shake in a
    row does nothing.
  - Let one value drive everything one event does (the message, its particles, its sound): with a second key for the
    sound, set in the same flow, the sound never played in Play mode (measured on SDK 4.0.47).
  - Only the owner's copy sets values, so the owner's copy makes every choice the room sees, also for something
    another player did to the item; another holder's copy never picks a result of its own.
- One particle system can serve both everyday motion and a burst, which matters where other players' copies keep only
  one ([safety levels](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/overview.md)): in the same flow, set the burst's start speed multiplier and shape (position,
  radius), **Emit** the burst, then set them back, so the steady emission carries on unchanged. A Limit Velocity
  dampen of about 0.02 lets the burst's swirl last a second or two before it settles.
