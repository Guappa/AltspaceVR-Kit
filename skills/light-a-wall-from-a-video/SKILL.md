---
name: light-a-wall-from-a-video
description: "Use when the glow round a TV or video screen should follow the colours of the video that is playing (a live ambilight, bias lighting that changes with the picture): the browser's live texture handed to the scene, a small averaged map of the picture, and a shader that draws the light as one even strip. Also when such a glow flickers with subtitles or credits, shows separate blobs instead of an even strip, is too strong, stays dark beside black bars or ends in a hard line. A backlight of one fixed colour is baked instead: light-a-world."
metadata:
  category: "lighting"
  sdk-checked: "4.0.50"
  sdk-checked-on: "2026-12-26"
---

# Light a wall from a video

The wall behind a screen takes the colours of the picture's nearest edge, as from an LED strip on the back of a real
set. No light is added: the wall's own shader adds the glow to its baked light. A backlight that keeps one colour needs
none of this; bake it ([light-a-world](../light-a-world/lights.md), Lights).

**What is tested.** In the editor's Play mode, with real videos: films with black bars, subtitles, scrolling credits and
an upright phone video. In the app on a computer, a first version that read single points of the picture, where its
flicker showed. **Needs an app test:** the averaged map below (a Custom Render Texture), whose calm is measured in Play
mode only. Nothing here has been seen or measured on a headset: not whether the map steps there, how the glow looks in
both eyes, or what it costs. Tell the creator so, and measure on the lowest headset the world is for before keeping it
([measure-performance](../measure-performance/SKILL.md)).

## How it fits together

1. **The page** puts the browser's live texture on a tiny quad nobody sees.
2. **A graph** hands that texture to the material that keeps the map, about twice a second.
3. **The map**, a 36 x 18 Custom Render Texture, averages the picture every frame and eases towards it.
4. **The wall's shader** reads the map per vertex and adds the glow to the wall's baked light.

A browser's reference is known only while the world runs, so it can't be typed into the scene ([browser
textures](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/textures.md)). The graph is there because a
page's BS Material brings its own shader, and the wall must keep its shader and lightmap.

## Handing the picture over

In the scene, `VideoPicture` is a 1 cm quad with a BS Object Id and a Mesh Renderer, active, behind the wall and facing
away from the room. The page gives it the picture, and again whenever it builds the screen's browser anew:

```ts
const material = await holder.AddComponent(new BS.Material({ shaderName: "Unlit/Diffuse" }));
await browser.Async(); // unityId is set once Unity has linked the browser
material.texture = `asset_browser_${browser.unityId}`;
```

The graph sits on the wall, with two Object variables: `Picture`, the quad's Mesh Renderer, and `PictureMap`, the map's
material asset. On Start (Coroutine on) a While loop that never ends reads the renderer's `sharedMaterial`, then its
`mainTexture`, calls `SetTexture("_Picture", ...)` on the map's material and waits 0.5 seconds. Looking again and again
matters, as a new browser or a resized page brings a new texture. Hand over an empty texture too, so the glow goes out
with the screen. [author-creator-graphs](../author-creator-graphs/SKILL.md) has the wiring.

## The map of the picture

Reading the picture itself at a few points makes the wall flicker, because letters hit and miss those points. The live
texture has no mipmaps to blur with, so the map averages every pixel into 32 x 18 cells. The biggest change of the glow
between two frames, against its average, in Play mode:

| Video | Single points | The map |
| --- | --- | --- |
| Scrolling credits | 236 % | 4 % |
| Dark scene with subtitles | 334 % | 16 % |
| Bright film | 174 % | 10 % |

What makes it calm:

- **Average the square root of the colour, and square it again on the wall.** A few white letters on black then count
  little. A bright film's glow comes out 6 to 23 % weaker than from single points.
- **Ease over 0.3 seconds**, by the frame's own time, so it is alike at every frame rate.
- **Find the black bars and leave them out**, or a wide film lights nothing above and below. They settle over 2 seconds,
  so a dark scene doesn't move them. Subtitles often lie in the lower bar, so only its two ends are looked at.
- **Give every step a least size.** At a high frame rate the eased steps get too small for a half float to hold, and the
  map stops short of its goal.

Create the texture as an asset: a Custom Render Texture of 36 x 18, format `R16G16B16A16_SFloat`, Double Buffered,
Update Mode Realtime, Initialization Mode OnLoad with black, Bilinear, Clamp, no mipmaps ([Custom Render
Textures](https://docs.unity3d.com/6000.0/Documentation/Manual/class-CustomRenderTexture.html)). Eight bits per colour
lose the last steps of an easing. Its material uses this shader:

```hlsl
Shader "World/Picture Map"
{
    Properties
    {
        [NoScaleOffset] _Picture("Picture", 2D) = "black" {}
        _Ease("Seconds the glow takes to follow", Float) = 0.3
        _BarsEase("Seconds the black bars take to settle", Float) = 2
    }
    SubShader
    {
        Lighting Off Blend Off ZWrite Off ZTest Always Cull Off

        Pass
        {
            Name "Step"

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex CustomRenderTextureVertexShader
            #pragma fragment Fragment
            // declared again at full precision, as phones read a plain sampler2D too coarsely for small steps
            #define _SelfTexture2D _SelfTexture2D_low
            #include "UnityCustomRenderTexture.cginc"
            #undef _SelfTexture2D
            #include "PictureMap.hlsl"

            // a reading between four pixels takes in all four, so this many cover a cell of a picture 1280 wide
            #define READINGS 20
            #define SPOTS 12
            // in shares of the picture
            #define BAR_STEP 0.0125
            #define MOST_BARS_BESIDE 28
            #define MOST_BARS_ABOVE 16
            #define BLACK 0.01
            // the smallest change that a half holds at every brightness from 0 to 1
            #define LEAST_STEP 0.0005

            sampler2D _Picture;
            sampler2D_float _SelfTexture2D;
            float _Ease;
            float _BarsEase;

            float3 At(float2 onPicture)
            {
                return tex2Dlod(_Picture, float4(onPicture, 0, 0)).rgb;
            }

            float Brightest(float2 onPicture)
            {
                float3 colour = At(onPicture);
                return max(colour.r, max(colour.g, colour.b));
            }

            // The root keeps a few white letters on black from counting as much as a grey area; the glow squares it again.
            float3 CellRoot(float2 cell)
            {
                float3 sum = 0;
                UNITY_LOOP
                for (int row = 0; row < READINGS; row++)
                    UNITY_LOOP
                    for (int column = 0; column < READINGS; column++)
                        sum += sqrt(max(0, At((cell + (float2(column, row) + 0.5) / READINGS) / MAP_CELLS)));
                return sum / (READINGS * READINGS);
            }

            // The black left and right, then above and below, or below 0 where the picture is too dark to tell.
            float2 Bars()
            {
                float2 found = -1;
                UNITY_LOOP
                for (int beside = MOST_BARS_BESIDE; beside >= 0; beside--)
                {
                    float past = (beside + 0.5) * BAR_STEP;
                    float light = 0;
                    UNITY_LOOP
                    for (int spot = 0; spot < SPOTS; spot++)
                    {
                        float along = (spot + 0.5) / SPOTS;
                        light = max(light, max(Brightest(float2(past, along)), Brightest(float2(1 - past, along))));
                    }
                    if (light > BLACK) found.x = beside * BAR_STEP;
                }
                UNITY_LOOP
                for (int above = MOST_BARS_ABOVE; above >= 0; above--)
                {
                    float past = (above + 0.5) * BAR_STEP;
                    float light = 0;
                    UNITY_LOOP
                    for (int spot = 0; spot < SPOTS; spot++)
                    {
                        float along = (spot + 0.5) / SPOTS;
                        // subtitles often lie in the lower bar, so only its ends count
                        float atEnds = along < 0.5 ? along * 0.12 : 1 - (1 - along) * 0.12;
                        light = max(light, max(Brightest(float2(along, 1 - past)), Brightest(float2(atEnds, past))));
                    }
                    if (light > BLACK) found.y = above * BAR_STEP;
                }
                return found;
            }

            float Share(float seconds)
            {
                return 1 - exp(-unity_DeltaTime.x / max(seconds, 0.001));
            }

            // Many frames a second make each eased step too small for the map to hold, which would stop it short of its goal.
            float3 Follow(float3 was, float3 goal, float seconds)
            {
                float3 way = goal - was;
                return was + sign(way) * max(abs(way) * Share(seconds), min(abs(way), LEAST_STEP));
            }

            float4 Fragment(v2f_customrendertexture input) : SV_Target
            {
                float2 texel = floor(input.localTexcoord.xy * MAP_TEXELS);
                float3 was = tex2Dlod(_SelfTexture2D, float4((texel + 0.5) / MAP_TEXELS, 0, 0)).rgb;
                UNITY_BRANCH
                if (texel.x < MAP_CELLS.x) return float4(Follow(was, CellRoot(texel), _Ease), 1);
                UNITY_BRANCH
                if (any(abs(texel - BARS_TEXEL) > 0.5)) return 0;
                float2 bars = Bars();
                return float4(Follow(was, float3(bars < 0 ? was.xy : bars, 0), _BarsEase), 1);
            }
            ENDHLSL
        }
    }
}
```

`PictureMap.hlsl`, beside it, is shared with the wall. The columns past the picture's cells hold how wide the bars are:

```hlsl
#ifndef PICTURE_MAP_INCLUDED
#define PICTURE_MAP_INCLUDED

#define MAP_CELLS float2(32, 18)
#define MAP_TEXELS float2(36, 18)
#define BARS_TEXEL float2(34, 9)

// keeps the blend between texels inside the picture's own cells
float2 MapPoint(float2 onPicture)
{
    return clamp(onPicture * MAP_CELLS, 0.5, MAP_CELLS - 0.5) / MAP_TEXELS;
}

float2 BarsPoint()
{
    return (BARS_TEXEL + 0.5) / MAP_TEXELS;
}

#endif
```

`READINGS` suits a picture 1280 pixels wide. A larger page needs more to count every pixel, and the cost grows with its
square.

## The wall

Give the wall behind the screen a mesh and a material of its own. Copy the shader the wall already uses, keep its
lightmap and Meta pass, include `PictureMap.hlsl` in its forward pass and add the code below there. Declare `_Set`,
`_Ends`, `_Fade`, `_Idle`, `_Reach`, `_Strength` and `_Saturation` in the material's constant buffer, and set
`_PictureMap` to the Custom Render Texture. Then:

- In the vertex function, `output.glow = PictureGlow(world.xy);`, and pass `world.xy` on as `onWall`.
- In the fragment function, `albedo * (baked + input.glow * WithinEnds(input.onWall))`. Anything that dims the room's
  baked light is applied to `baked` alone, so the glow stays when the lights go down.

```hlsl
// each point of the strip averages this many cells to each side and this many deep, about one reading for each cell of the map
#define CELLS 96
#define WINDOW 8
#define DEPTHS 4

TEXTURE2D(_PictureMap);

// Metres clockwise round the frame from its top left corner.
float Along(float2 edge, float2 extent)
{
    float2 past = abs(edge) - extent;
    if (past.y >= past.x) return edge.y > 0 ? edge.x + extent.x : 3 * extent.x + 2 * extent.y - edge.x;
    return edge.x > 0 ? 2 * extent.x + extent.y - edge.y : 4 * extent.x + 3 * extent.y + edge.y;
}

// The point of the picture `deep` metres in from the frame at `along`.
float2 Beside(float along, float deep, float2 extent)
{
    float2 across = extent * 2;
    if (along < across.x) return float2(along - extent.x, extent.y - deep);
    along -= across.x;
    if (along < across.y) return float2(extent.x - deep, extent.y - along);
    along -= across.y;
    if (along < across.x) return float2(extent.x - along, deep - extent.y);
    along -= across.x;
    return float2(deep - extent.x, along - extent.y);
}

half3 StripColour(float along, float2 extent)
{
    const float deepest = 0.45;
    float round = 4 * (extent.x + extent.y);
    float cell = round / CELLS;
    float middle = floor(along / cell);
    float3 sum = 0;
    float weights = 0;
    // films carry black bars, and the strip belongs to what lies between them
    float2 lit = 1 - 2 * SAMPLE_TEXTURE2D_LOD(_PictureMap, sampler_LinearClamp, BarsPoint(), 0).xy;
    UNITY_LOOP
    for (int step = -WINDOW; step <= WINDOW; step++)
    {
        UNITY_LOOP
        for (int depth = 0; depth < DEPTHS; depth++)
        {
            // each row is shifted along, so a small bright spot meets one reading at most
            float at = (middle + step + frac(0.25 + depth * 0.382)) * cell;
            float off = (at - along) / (WINDOW * cell);
            float weight = exp(-3.5 * off * off);
            float2 beside = Beside(at - floor(at / round) * round, (depth + 0.5) / DEPTHS * deepest, extent);
            sum += weight * SAMPLE_TEXTURE2D_LOD(_PictureMap, sampler_LinearClamp, MapPoint(0.5 + 0.5 * lit * beside / extent), 0).rgb;
            weights += weight;
        }
    }
    float3 root = sum / weights;
    return root * root;
}

// worked out per corner of a fine grid, which costs a headset next to nothing
half3 PictureGlow(float2 world)
{
    const float hidden = 0.3;
    // the strip sits a little way in behind the frame
    const float inset = 0.06;
    float2 at = world - _Set.xy;
    float2 extent = _Set.zw;
    if (all(abs(at) < extent - hidden)) return 0;
    float2 edge = clamp(at, -extent, extent);
    float away = (distance(at, edge) + inset) / _Reach;
    half3 light = StripColour(Along(edge, extent), extent) + _Idle.rgb;
    return max(0, lerp(Luminance(light).xxx, light, _Saturation)) * _Strength / (1 + away * away);
}

// nothing beside the wall takes this light, so a glow still there at the wall's edge ends in a hard line
half WithinEnds(float2 onWall)
{
    float2 left = saturate((_Ends.zw - abs(onWall - _Ends.xy)) / _Fade.xy);
    float2 share = left * left * (3 - 2 * left);
    return share.x * share.y;
}
```

- **It works per vertex, so the mesh carries the detail.** About 8 cm between vertices beside the frame, and about 25 cm
  behind the screen and far out from it. Per pixel the same loop would run dozens of readings for every pixel of the
  wall.
- **It assumes a wall across the world's x axis, seen looking along +z.** For any other wall, pass metres to the
  viewer's right and up in place of `world.xy`, or left and right swap.
- **One strip, never separate lamps.** Lamps that each take a few pixels' colour light the wall in patches. Here every
  point takes the average beside the nearest point of the frame and fades with distance alone, so a flat picture gives
  an even band.
- **End the glow before the wall ends.** Nothing beside the wall takes this light, so a glow that is still there at a
  curtain, beam or stage stops in a hard line. `WithinEnds` fades it out first.
- **Keep the wall round the screen empty**, as a speaker or shelf there stays unlit, and bake no lamp behind the screen,
  which would light the wall twice.

## Settings to start from

These suited a 4 x 2.25 m picture on a dark cloth wall. Scale the lengths with the screen and judge the strength in the
room as players see it, with the lights at their level during a video.

| Property | Value | What it does |
| --- | --- | --- |
| `_Set` | middle x, y, half width, half height | The outside of the frame, in metres. |
| `_Ends` | middle x, y, half width, half height | Where the glow is gone: just inside the wall's visible edges. |
| `_Fade` | 0.7 across, 0.35 up | Metres it takes to go. |
| `_Reach` | 0.28 | How far it spreads: half the light is left this many metres from the strip, which sits 0.06 m in from the frame. |
| `_Strength` | 5 | Lower it first when the glow is too strong; a paler wall needs less. |
| `_Saturation` | 1.35 | Above 1 makes up for what averaging greys out. |
| `_Idle` | 0.05, 0.05, 0.06 | A faint glow for a black picture. |

## Checking it

1. Play a single flat colour: the band is even all round, with no blobs and no straight edge from any seat.
2. Play a picture that is one colour on the left and another on the right, and one split top and bottom: each colour
   lights its own side.
3. Play a film with black bars and subtitles, then scrolling credits: the glow holds still while letters come and go.
4. Play an upright video. A logo in the black beside it can count as picture, and then only the wall above and below the
   video glows.
5. Close the screen and open it again: the glow goes down to `_Idle` and comes back.
6. A flashing video now fills more of the view, as the wall flashes along. Play one, and turn `_Strength` to 0 for
   players who chose steady lights ([design-for-comfort-and-access](../design-for-comfort-and-access/SKILL.md)).
7. Compare the frame's cost with the wall's plain material on the headset. Every frame the map reads the picture about
   230,000 times, whatever the wall's size. If it costs too much, lower `READINGS` first and repeat the subtitle test,
   or bake a fixed backlight for the headset and keep this one for PC
   ([build-for-each-device](../build-for-each-device/SKILL.md)).

## SDK docs

The SDK's own pages are the source of truth for component fields, limits and APIs; read the page before relying on an API fact here.

- [browser/textures.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/textures.md)
- [browser/bs-browser.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/browser/bs-browser.md)
- [reference/performance.md](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/reference/performance.md)
