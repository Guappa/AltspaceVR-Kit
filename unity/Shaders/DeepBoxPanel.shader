// A flat panel that shows a deep box behind it, worked out per eye. It marks its pixels in the stencil buffer for
// AltspaceVR-Kit/Deep Box Object. Made for Unity's Quad: its scale is the opening, and the box runs along its forward axis.
Shader "AltspaceVR-Kit/Deep Box Panel"
{
    Properties
    {
        _BoxDepth ("Box Depth (metres)", Float) = 4
        _WallMap ("Wall Map (tiles per metre)", 2D) = "white" {}
        [HDR] _WallColor ("Wall Color", Color) = (0.02, 0.015, 0.06, 1)
        [NoScaleOffset] _BackMap ("Back Map (once over the back wall)", 2D) = "white" {}
        [HDR] _BackColor ("Back Color", Color) = (0.05, 0.05, 0.1, 1)
        [HDR] _GridColor ("Grid Color", Color) = (0.3, 0.2, 0.9, 1)
        _GridSpacing ("Grid Spacing (metres)", Float) = 0.2
        _GridWidth ("Grid Line Width (metres, 0 for none)", Float) = 0.006
        _GridSoftness ("Grid Line Softness (metres)", Float) = 0.008
        [HDR] _FarColor ("Far Color", Color) = (0, 0, 0, 1)
        _FarFade ("Fade To Far Color", Range(0, 1)) = 0.6
        [IntRange] _StencilRef ("Stencil Number (one per box)", Range(1, 15)) = 1
    }

    SubShader
    {
        Tags
        {
            "RenderType" = "Opaque"
            "RenderPipeline" = "UniversalPipeline"
            "Queue" = "AlphaTest+10"
            "IgnoreProjector" = "True"
            "DisableBatching" = "True"
        }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        CBUFFER_START(UnityPerMaterial)
            float4 _WallMap_ST;
            half4 _WallColor;
            half4 _BackColor;
            half4 _GridColor;
            half4 _FarColor;
            float _BoxDepth;
            float _GridSpacing;
            float _GridWidth;
            float _GridSoftness;
            half _FarFade;
        CBUFFER_END
        ENDHLSL

        Pass
        {
            Name "DeepBoxPanel"
            Tags { "LightMode" = "UniversalForward" }
            Cull Back
            ZWrite On
            ZTest LEqual

            Stencil
            {
                Ref [_StencilRef]
                ReadMask 15
                WriteMask 15
                Comp Always
                Pass Replace
            }

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex DeepBoxPanelVertex
            #pragma fragment DeepBoxPanelFragment
            #pragma multi_compile_instancing
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"

            TEXTURE2D(_WallMap);
            SAMPLER(sampler_WallMap);
            TEXTURE2D(_BackMap);
            SAMPLER(sampler_BackMap);

            struct Attributes
            {
                float4 positionOS : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionBox : TEXCOORD0;
                float3 eyeBox : TEXCOORD1;
                float2 halfOpening : TEXCOORD2;
                float3 positionWS : TEXCOORD3;
                half fogFactor : TEXCOORD4;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            struct WallHit
            {
                float2 position;
                float2 perPixelX;
                float2 perPixelY;
                float depth;
            };

            float3 PanelScale()
            {
                float4x4 toWorld = GetObjectToWorldMatrix();
                return float3(length(toWorld._m00_m10_m20), length(toWorld._m01_m11_m21), length(toWorld._m02_m12_m22));
            }

            Varyings DeepBoxPanelVertex(Attributes input)
            {
                Varyings output = (Varyings)0;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);

                // metres along the panel's own axes, so a scaled quad keeps its box and grid in proportion
                float3 scale = PanelScale();
                output.positionWS = TransformObjectToWorld(input.positionOS.xyz);
                output.positionCS = TransformWorldToHClip(output.positionWS);
                output.positionBox = input.positionOS.xyz * scale;
                output.eyeBox = TransformWorldToObject(GetCameraPositionWS()) * scale;
                output.halfOpening = 0.5 * scale.xy;
                output.fogFactor = ComputeFogFactor(output.positionCS.z);
                return output;
            }

            // each wall takes its rate of change from its own plane, so no seam shows where two walls meet
            WallHit HitOn(float2 position, float depth)
            {
                WallHit hit;
                hit.position = position;
                hit.perPixelX = ddx(position);
                hit.perPixelY = ddy(position);
                hit.depth = depth;
                return hit;
            }

            half GridCoverage(WallHit hit)
            {
                float2 toLine = abs(frac(hit.position / _GridSpacing + 0.5) - 0.5) * _GridSpacing;
                float2 pixel = abs(hit.perPixelX) + abs(hit.perPixelY);
                float2 edge = max(max(pixel, _GridSoftness), 0.00001);
                float2 drawnWidth = max(_GridWidth, pixel);
                float2 coverage = saturate((0.5 * (drawnWidth + edge) - toLine) / edge) * (_GridWidth / max(drawnWidth, 0.00001));
                // lines closer together than a pixel become their average, or they shimmer as the head moves
                coverage = lerp(coverage, _GridWidth / _GridSpacing, saturate(2.0 * pixel / _GridSpacing - 1.0));
                return saturate(coverage.x + coverage.y - coverage.x * coverage.y);
            }

            half3 WallColour(WallHit hit)
            {
                float2 uv = hit.position * _WallMap_ST.xy + _WallMap_ST.zw;
                return SAMPLE_TEXTURE2D_GRAD(_WallMap, sampler_WallMap, uv,
                    hit.perPixelX * _WallMap_ST.xy, hit.perPixelY * _WallMap_ST.xy).rgb * _WallColor.rgb;
            }

            half3 BackColour(WallHit hit, float2 halfOpening)
            {
                float2 opening = 2.0 * halfOpening;
                return SAMPLE_TEXTURE2D_GRAD(_BackMap, sampler_BackMap, hit.position / opening + 0.5,
                    hit.perPixelX / opening, hit.perPixelY / opening).rgb * _BackColor.rgb;
            }

            half3 BoxColour(float3 eye, float3 ray, float2 halfOpening)
            {
                float2 across = float2(abs(ray.x) < 0.00001 ? 0.00001 : ray.x, abs(ray.y) < 0.00001 ? 0.00001 : ray.y);
                float2 walls = float2(across.x > 0.0 ? halfOpening.x : -halfOpening.x, across.y > 0.0 ? halfOpening.y : -halfOpening.y);
                float2 toWalls = (walls - eye.xy) / across;
                float toBack = (_BoxDepth - eye.z) / max(ray.z, 0.00001);

                float3 onSide = eye + ray * toWalls.x;
                float3 onFloor = eye + ray * toWalls.y;
                float3 onBack = eye + ray * toBack;
                WallHit side = HitOn(onSide.zy, onSide.z);
                WallHit floorOrCeiling = HitOn(onFloor.xz, onFloor.z);
                WallHit back = HitOn(onBack.xy, _BoxDepth);

                bool hitsBack = toBack < min(toWalls.x, toWalls.y);
                WallHit hit = floorOrCeiling;
                if (toWalls.x < toWalls.y) hit = side;
                if (hitsBack) hit = back;

                half3 colour = hitsBack ? BackColour(back, halfOpening) : WallColour(hit);
                if (!hitsBack) colour = lerp(colour, _GridColor.rgb, GridCoverage(hit) * _GridColor.a);
                return lerp(colour, _FarColor.rgb, saturate(hit.depth / _BoxDepth) * _FarFade);
            }

            half4 DeepBoxPanelFragment(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                half3 colour = BoxColour(input.eyeBox, input.positionBox - input.eyeBox, input.halfOpening);
                return half4(MixFog(colour, InitializeInputDataFog(float4(input.positionWS, 1.0), input.fogFactor)), 1);
            }
            ENDHLSL
        }

        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode" = "DepthOnly" }
            Cull Back
            ZWrite On
            ColorMask R

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex PanelDepthVertex
            #pragma fragment PanelDepthFragment
            #pragma multi_compile_instancing

            struct Attributes
            {
                float4 positionOS : POSITION;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            Varyings PanelDepthVertex(Attributes input)
            {
                Varyings output = (Varyings)0;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);
                output.positionCS = TransformObjectToHClip(input.positionOS.xyz);
                return output;
            }

            half PanelDepthFragment(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                return input.positionCS.z;
            }
            ENDHLSL
        }
    }

    FallBack "Hidden/Universal Render Pipeline/FallbackError"
}
