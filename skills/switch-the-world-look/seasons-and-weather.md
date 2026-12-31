# Seasons, weather and subscriptions

Use the same `wireEnvironment` for a season/weather changer. Put optional `season` and `weather` names on each
preset beside its look channels; names, combinations and durations belong to the world. Nothing parses the preset's
name or assumes a calendar, climate or list of seasons. A preset without a label reports `null` for that field,
including after one that had it. Every combination is one preset, switched through the same owner permissions and
schedule as any other look. For example, inside the presets of the example in [coat.md](coat.md):

```ts
dry: { season: "warm", weather: "clear" },
rain: { season: "warm", weather: "rain", shaderFloats: { _KitWetness: 0.8 }, fadeSeconds: 30 },
snow: { season: "cold", weather: "snow", shaderFloats: { _KitSnowAmount: 0.55 }, particles: { snowfall: true }, fadeSeconds: 20 },
```

`look.view()` includes `season` and `weather`. `look.subscribe(listener, field?)` delivers immutable
`EnvironmentState` values `{ preset, season, weather }`; the listener receives `(current, previous)`. It runs
immediately with the current state and `previous: null`, so a late joiner or a system wired later initializes
without waiting for a change. Then it runs only when `field` changes: `"preset"` by default (every look change),
`"season"` for season-changed events, or `"weather"` for weather-changed events. Each call returns its own unsubscribe;
`look.dispose()` clears all subscriptions, and subscribing after disposal does nothing. A throwing listener is
reported and does not stop other listeners or the look. These are state updates, never a replay of past events.

```ts
const stopSeason = look.subscribe((current) => {
  void scene.SendToVisualScripting("ground:frozen", current.season === "cold");
}, "season");
const stopWeather = look.subscribe((current) => {
  void scene.SendToVisualScripting("ambience:raining", current.weather === "rain");
}, "weather");
// When those systems are removed:
stopSeason();
stopWeather();
```

Wire after `unity-loaded`: the SDK's **On BullSchript Callback Received** listens for these Return IDs, with a
boolean arriving as `true` or `false` text
([visual-scripting/javascript.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/javascript.md)).
The SDK provides this bridge and shared values; the kit adds preset labels and subscriptions over its existing
record. A listener sends a decision once; its graph carries physics, movement, sound fades or visual transitions.
Keep snow, wetness, fog and particles in `EnvironmentGraph` and Coat Lit ([environment-graph.md](environment-graph.md), [coat.md](coat.md)). There is no second weather record,
page polling loop or page-driven fade.

Labels describe the **target preset as soon as its record is followed**, not the blend halfway through a fade.
The graph still fades from the current blend and switches particles at its midpoint; a subscriber must not start
those same particles. For a dependent effect that must align with the fade, extend the scene graph using its look
payload timing. Grants, effects, duplicate records and fade progress cause no subscription calls. Subscriptions
inherit the shared record's host-handover limits ([SKILL.md](SKILL.md)), so they are not proof for rewards or access decisions.
*Needs an app test:* wire a world's dependent graphs, switch season and weather separately, interrupt a fade, join
mid-fade and hand over the host; verify each graph initializes and changes alongside the existing look.
