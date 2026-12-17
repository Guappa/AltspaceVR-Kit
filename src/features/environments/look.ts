import { isNumber } from "../../math/readers.ts";
import { TEXT } from "../../text.ts";

// the order is the number each kind travels as; unity/Editor/EnvironmentGraph.cs's Channel enum holds the same
export const LOOK_CHANNEL_KINDS = [
  "fogColour",
  "fogDensity",
  "fogStart",
  "fogEnd",
  "ambientColour",
  "ambientIntensity",
  "sunColour",
  "sunIntensity",
  "sunRotation",
  "shaderFloat",
  "shaderColour",
  "sky",
  "particles",
] as const;

export type LookChannelKind = (typeof LOOK_CHANNEL_KINDS)[number];

// the text a look travels to the environment graph as, which unity/Editor/EnvironmentGraph.cs parses the same way
export const LOOK_PAYLOAD = {
  format: 1,
  headerTokens: 3,
  channelTokens: 10,
  separator: ",",
  lookMessage: "look",
  effectMessage: "effect",
} as const;

// a sky and a particle system can't blend, so each switches once, at the fade's midpoint
const STEPPED: ReadonlySet<LookChannelKind> = new Set(["sky", "particles"]);
const STEP_AT = 0.5;
const CHANNEL_SIZE = 4;
const PAYLOAD_DECIMALS = 5;
const SHADER_PROPERTY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEX_COLOUR = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

export interface Look {
  fog?: { colour?: string; density?: number; start?: number; end?: number };
  ambient?: { colour?: string; intensity?: number };
  // rotation in degrees about x, y and z, as Unity's Inspector shows it
  sun?: { colour?: string; intensity?: number; rotation?: readonly [number, number, number] };
  // one of the world's skies by name
  sky?: string;
  shaderFloats?: Readonly<Record<string, number>>;
  // `#rrggbb` or `#rrggbbaa`
  shaderColours?: Readonly<Record<string, string>>;
  particles?: Readonly<Record<string, boolean>>;
}

export interface PresetLook extends Look {
  fadeSeconds?: number;
  season?: string;
  weather?: string;
}

export interface EnvironmentState {
  readonly preset: string;
  readonly season: string | null;
  readonly weather: string | null;
}

// what the scene's environment graph holds, by name, in the order of its Skies and Particles lists
export interface LookScene {
  skies: readonly string[];
  particles: readonly string[];
}

export interface LookChannel {
  kind: LookChannelKind;
  // the shader property, sky list or particle system the channel drives
  name: string;
}

// every preset as one flat row of four numbers per channel, in the channels' order
export interface LookBook {
  channels: readonly LookChannel[];
  values: ReadonlyMap<string, readonly number[]>;
  fadeSeconds: ReadonlyMap<string, number>;
  states: ReadonlyMap<string, EnvironmentState>;
}

type ChannelValue = readonly [number, number, number, number];

const channelKey = (kind: LookChannelKind, name: string): string => `${kind}:${name}`;

function colourValue(text: unknown): ChannelValue | null {
  const match = typeof text === "string" ? HEX_COLOUR.exec(text) : null;
  if (!match) return null;
  const hex = `${match[1]}${match[2] ?? "ff"}`;
  const channel = (index: number): number => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16) / 255;
  return [channel(0), channel(1), channel(2), channel(3)];
}

// One look's channels, or a problem for each value no graph could show.
function lookEntries(look: Look, scene: LookScene, where: string, problems: string[]): Map<string, ChannelValue> {
  const entries = new Map<string, ChannelValue>();
  const number = (kind: LookChannelKind, value: unknown, name = ""): void => {
    if (value === undefined) return;
    if (isNumber(value)) entries.set(channelKey(kind, name), [value, 0, 0, 0]);
    else problems.push(TEXT.environments.badNumber(where, name || kind, value));
  };
  const colour = (kind: LookChannelKind, value: unknown, name = ""): void => {
    if (value === undefined) return;
    const parsed = colourValue(value);
    if (parsed) entries.set(channelKey(kind, name), parsed);
    else problems.push(TEXT.environments.badColour(where, name || kind, value));
  };
  const shaderName = (name: string): boolean => {
    if (SHADER_PROPERTY.test(name)) return true;
    problems.push(TEXT.environments.badShaderName(where, name));
    return false;
  };
  colour("fogColour", look.fog?.colour);
  number("fogDensity", look.fog?.density);
  number("fogStart", look.fog?.start);
  number("fogEnd", look.fog?.end);
  colour("ambientColour", look.ambient?.colour);
  number("ambientIntensity", look.ambient?.intensity);
  colour("sunColour", look.sun?.colour);
  number("sunIntensity", look.sun?.intensity);
  const rotation = look.sun?.rotation;
  if (rotation !== undefined) {
    if (rotation.length === 3 && rotation.every(isNumber)) entries.set(channelKey("sunRotation", ""), [...rotation, 0]);
    else problems.push(TEXT.environments.badNumber(where, "sunRotation", rotation));
  }
  for (const [name, value] of Object.entries(look.shaderFloats ?? {})) if (shaderName(name)) number("shaderFloat", value, name);
  for (const [name, value] of Object.entries(look.shaderColours ?? {})) if (shaderName(name)) colour("shaderColour", value, name);
  if (look.sky !== undefined) {
    const sky = scene.skies.indexOf(look.sky);
    if (sky >= 0) entries.set(channelKey("sky", ""), [sky, 0, 0, 0]);
    else problems.push(TEXT.environments.unknownName(where, "sky", look.sky, scene.skies));
  }
  for (const [name, on] of Object.entries(look.particles ?? {})) {
    const index = scene.particles.indexOf(name);
    if (index < 0) problems.push(TEXT.environments.unknownName(where, "particle system", name, scene.particles));
    else if (typeof on !== "boolean") problems.push(TEXT.environments.badSwitch(where, name, on));
    else entries.set(channelKey("particles", name), [index, on ? 1 : 0, 0, 0]);
  }
  return entries;
}

const fadeProblem = (where: string, seconds: unknown): string | null =>
  seconds === undefined || (isNumber(seconds) && seconds >= 0) ? null : TEXT.environments.badFade(where, seconds);

// Every preset over the base look, which names every channel the world changes; throws with each problem found.
export function compileLooks(
  base: Look,
  presets: Readonly<Record<string, PresetLook>>,
  scene: LookScene,
  defaultFadeSeconds: number,
): LookBook {
  const problems: string[] = [];
  const baseFade = fadeProblem("fadeSeconds", defaultFadeSeconds);
  if (baseFade) problems.push(baseFade);
  const baseEntries = lookEntries(base, scene, "base", problems);
  const channels = [...baseEntries.keys()]
    .map((key) => {
      const split = key.indexOf(":");
      return { kind: key.slice(0, split) as LookChannelKind, name: key.slice(split + 1) };
    })
    .sort((first, second) => LOOK_CHANNEL_KINDS.indexOf(first.kind) - LOOK_CHANNEL_KINDS.indexOf(second.kind));
  const values = new Map<string, readonly number[]>();
  const fadeSeconds = new Map<string, number>();
  const states = new Map<string, EnvironmentState>();
  for (const [preset, look] of Object.entries(presets)) {
    for (const field of ["season", "weather"] as const) {
      const label = look[field];
      if (label !== undefined && (typeof label !== "string" || label.trim().length === 0))
        problems.push(TEXT.environments.badLabel(preset, field));
    }
    states.set(preset, Object.freeze({ preset, season: look.season ?? null, weather: look.weather ?? null }));
    const entries = lookEntries(look, scene, preset, problems);
    for (const key of entries.keys()) if (!baseEntries.has(key)) problems.push(TEXT.environments.notInBase(preset, key));
    values.set(
      preset,
      channels.flatMap((channel) => {
        const key = channelKey(channel.kind, channel.name);
        return [...(entries.get(key) ?? baseEntries.get(key)!)];
      }),
    );
    const fade = fadeProblem(preset, look.fadeSeconds);
    if (fade) problems.push(fade);
    fadeSeconds.set(preset, look.fadeSeconds ?? defaultFadeSeconds);
  }
  if (values.size === 0) problems.push(TEXT.environments.noPresets);
  if (problems.length > 0) throw new Error(TEXT.environments.badLooks(problems));
  return { channels, values, fadeSeconds, states };
}

// the same angle as `target`, within half a turn of `from`, so a sun swinging past 360 degrees takes the short way
const nearAngle = (from: number, target: number): number => target + 360 * Math.round((from - target) / 360);

function towards(kind: LookChannelKind, from: number, target: number, component: number): number {
  return kind === "sunRotation" && component < 3 ? nearAngle(from, target) : target;
}

// Where a fade from one row to another stands at `progress` (0..1): blended, the sun the short way, skies and particles at the midpoint.
export function blendLook(
  channels: readonly LookChannel[],
  from: readonly number[],
  to: readonly number[],
  progress: number,
): number[] {
  if (progress >= 1) return [...to];
  const clamped = Math.max(0, progress);
  return channels.flatMap((channel, index) =>
    [...Array(CHANNEL_SIZE).keys()].map((component) => {
      const at = index * CHANNEL_SIZE + component;
      if (STEPPED.has(channel.kind)) return clamped >= STEP_AT ? to[at]! : from[at]!;
      const target = towards(channel.kind, from[at]!, to[at]!, component);
      return from[at]! + (target - from[at]!) * clamped;
    }),
  );
}

// a number as the graph's invariant parse reads it, never in exponent form
const token = (value: number): string => String(Number(value.toFixed(PAYLOAD_DECIMALS)) || 0);

// The text the environment graph fades by: header, then each channel's kind, name, from and to.
export function lookPayload(
  channels: readonly LookChannel[],
  from: readonly number[],
  to: readonly number[],
  seconds: number,
  progress: number,
): string {
  // the share of what is left at which skies and particles switch, so a late joiner switches when everyone else does
  const stepAt = progress >= STEP_AT ? 0 : (STEP_AT - progress) / (1 - progress);
  const header = [LOOK_PAYLOAD.format, Math.max(0, seconds), stepAt].map(token);
  const body = channels.flatMap((channel, index) => {
    const start = index * CHANNEL_SIZE;
    const name = channel.kind === "shaderFloat" || channel.kind === "shaderColour" ? channel.name : "";
    const fromValues = from.slice(start, start + CHANNEL_SIZE);
    const toValues = fromValues.map((value, component) => towards(channel.kind, value, to[start + component]!, component));
    return [String(LOOK_CHANNEL_KINDS.indexOf(channel.kind)), name, ...fromValues.map(token), ...toValues.map(token)];
  });
  return [...header, ...body].join(LOOK_PAYLOAD.separator);
}

export const lookRowLength = (channels: readonly LookChannel[]): number => channels.length * CHANNEL_SIZE;
