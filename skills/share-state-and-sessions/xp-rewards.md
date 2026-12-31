# XP rewards

A world sends only an event key, and a rule on altvr.app decides what it pays
([XP](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/xp.md)). App only: SDK Play mode never
loads a status. The altvr.app admin page offers, per key, the XP, the period, the payouts and the title of the toast
players see when it pays, so the page shows no toast of its own for the payout.

**Wiring the keys in the world is only half of it.** A key pays nothing until an admin on the platform's side links XP
hooks to the world and writes a rule for that key; until then its status `state` is `"none"` and `canEarn(key)` stays
false. Send the platform team the world and its key list, and check every key reads other than `"none"` in the app
before relying on it.

- The page uses `wireXpRewards(scene, room, keys, { onWeeklyLimitReached })` (`altspacevr-kit/features`) with every key
  the world grants. It names them all to the app, keeps the newest status (a status event outranks the first reply),
  and gives `grant(key)`, `canEarn(key)`, `status()` and `onStatus`. A page that only watches sends nothing.
- XP goes to the player whose client sends the grant: a personal reward on the page of the player who did it, a shared
  moment on every page present. A reward for finishing a whole game pays only players present for a share of it:
  `roundsHeldHere()` counts the rounds this page saw finish in the current game.
- Players see each key as its own line on altvr.app, so we recommend a few clear goals (a round won, a game finished, a
  secret found) rather than many near-identical keys.
- The scene holds one Grant XP for every key: `Tools/AltspaceVR-Kit/Add the XP rewards holder`, or
  `AltspaceVRKit.XpRewardsHolder.Add()` through MCP, adds it with a BS Object Id. Its cooldown counts every key the
  component sends together, so a second key at the same moment would be dropped; the tool sets it to 0 and the page
  holds each key apart from its own last grant instead.
- Show a reward only while `canEarn` holds, and say so when the weekly limit is reached rather than paying nothing.
- Tell each player where they stand from their own status: each key's `state` and `resetsAt` say whether it pays now,
  is used up until a time (`"claimed"`), or pays only later (`"not_yet"`), and the weekly limit says when they have
  earned all they can this week:

  ```ts
  rewards.onStatus((status) => {
    if (status.xpLimitReached) return say(TEXT.xp.weekDone);
    const found = status.keys.found_secret;
    if (found?.state === "claimed") say(TEXT.xp.foundAlready(found.resetsAt));
  });
  ```

  The app's own toast suits these lines, and nudges as a player nears a reward: `scene.ShowToast(text, { timeout,
  delay, color })` shows on the calling player's page only
  ([Showing a Toast](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/javascript-api/scene-api.md#showing-a-toast)).
