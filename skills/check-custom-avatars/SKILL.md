---
name: check-custom-avatars
description: "Use when checking a wearable custom avatar prefab before upload. Also when the Avatars tab is missing, Builder suggests a pickup collider, gaze or blinking looks wrong, accessories differ between variants, or another player can't see my avatar, hat or effects."
metadata:
  category: "models"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-25"
---

# Check a custom avatar

Ask **"Is this the avatar and variant you want to check?"** A variant is a version of the same avatar.
Keep this check read-only. Don't fix, reorder, save, reimport, change accounts or settings, build,
upload, replace or remove anything. Give the creator one next check at a time.

## Before trusting the checklist

1. **Match the target.** Compare the intended project folder, prefab asset path, root and variant with the actual
   selection. With [a Unity bridge](../drive-unity-with-mcp/SKILL.md), verify the connected project first; never
   retarget it. Without one, use the saved files and ask the creator to read back the selection. If two roots
   fit or any target differs or is unclear, stop and ask which to use. A matching name isn't enough.
2. **Check the installed SDK.** Compare the requested package, what the project resolved and the actual package
   source, including dependencies. Even with the same version, compare revisions or the relevant files. For a
   missing type, compare the first compiler error's caller with the dependency it actually got. Read
   [Custom Avatars](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md)
   from that copy before assuming the feature is present.
3. **Confirm the destination.** Even with an upload button, have the creator verify the intended account and
   [avatar slot](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md#making-one).
   Missing Avatars tab or button? Check documented eligibility. If the header says signed in but Inventory
   asks for sign-in, ask them to reopen just Builder and compare again. Leave sign-in to them. Don't inspect
   credentials or guess the cause. Stop if the account or destination is wrong or still unclear.
4. **Read the avatar checklist for each variant.** Check the rig, root, alignment since the last export,
   components and device budgets against the [avatar guide](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md).
   Separate blockers from warnings. A pickup collider hint? Recheck the asset kind; don't apply inventory advice
   to an avatar. If a shader row wraps or a confirmation seems missing, ask the creator to widen Builder and
   read back the selection and confirmation state. Don't count a hidden check as passed.

## Compare the same action across variants

1. **Match controls by what they do.** For each variant note the label, order, starting state and actual part
   each control drives. Does "Hat" show the hat, not the glasses? Compare the same off, on, off sequence from
   the same pose. Flag missing, duplicate or swapped targets and unexpected order changes; don't assume order
   decides behaviour. Recheck the selected asset and its revision before reporting. If a prefab, variant or
   binding changed, repeat its checks even if the labels stayed the same.
2. **Trace what follows what.** From a moving accessory follow each constraint back through its sources and
   parents. Flag missing sources or a path back to itself. Compare the longest chain with the
   [constraint checks](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md#limits).
   Ask for a slow head turn and return. Watch for drift or clipping with each accessory alone and together.
   Try every combination for a small set; for larger sets name the pairs tested and what remains unchecked.
3. **Watch the face in preview.** Where supported, start looking straight ahead, look left, right and back.
   Do both eyes follow together? Blink at centre and to each side. Check both lids close and reopen without
   moving the mouth. Then [preview speech](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md#talking)
   and check that the mouth changes shape and returns to rest. Check the wearer's view for obstructions too.
4. **Walk it in preview.** Walk, turn, crouch and jump with the walk style each variant is set to. Does an avatar that
   carries its own walk clips move with the style instead? That is expected: the app no longer plays own walk clips, so
   report them as unused, not broken ([how it walks](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md)).

## Only one player sees a problem?

For an avatar already in use, ask a willing observer to watch the wearer repeat the action in the same world.
Check the active world and avatar revisions on both sides. If either differs or is unknown, report the
observations separately, not as a shared pass. Record each device and the variant actually seen.
Compare a working control on that same variant before blaming the whole avatar.

- **Grey or in a different shader:** ask whether the world turns avatars grey; it does so per screen, and draws own
  shaders with a built-in one meanwhile
  ([scene settings](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md#one-setting-the-spawn-point-the-sky)).
- **Wrong look or missing avatar:** compare [what other players see](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md#what-other-players-see)
  with the world's avatar policy, the viewer's friend or general setting, individual hiding, available variants
  and device memory. Compare desktop and headset results separately. Don't ask anyone to raise trust.
- **Right look, missing effect:** check [world permission for avatar scripts](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md#scripts)
  and [what each copy may run](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/scripts.md).
  For a shared toggle, did the wearer's copy send the change, did the viewer's copy receive it, and did it
  drive the matching part? Stop at the first missing observation. Don't infer a sync fault from appearance alone.

Report **pass, fail or unknown** separately for local checks, delivery, activation, self-view and each observer
on each device. Give the evidence or say what's missing. If the wearer sees the hat but a viewer who should
see it doesn't, that viewer's check failed even if the cause is unknown.

## SDK docs

- [building-in-unity/custom-avatars.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/building-in-unity/custom-avatars.md)
- [javascript-api/scene-settings.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-settings.md)
- [safety-levels/scripts.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/safety-levels/scripts.md)
