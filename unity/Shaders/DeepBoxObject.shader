// An object inside a deep box: drawn only where the box's AltspaceVR-Kit/Deep Box Panel shows, in front of the thin body
// that would hide it. It has no depth passes, which run before the panel marks its pixels and would draw it outside the opening.
Shader "AltspaceVR-Kit/Deep Box Object"
{
    Properties
    {
        [MainTexture] _BaseMap ("Base Map", 2D) = "white" {}
        [MainColor][HDR] _BaseColor ("Base Color", Color) = (1, 1, 1, 1)
        _TopLight ("Shade From Above (0 glows evenly)", Range(0, 1)) = 0
        [Header(The box)]
        _PanelPosition ("Panel Position (world)", Vector) = (0, 0, 0, 0)
        _PanelForward ("Panel Forward (world, into the box)", Vector) = (0, 0, 1, 0)
        _BoxDepth ("Box Depth (metres, as the panel's)", Float) = 4
        _Lift ("Lift (metres in front of the panel)", Range(0.001, 0.05)) = 0.01
        [IntRange] _StencilRef ("Stencil Number (as the panel's)", Range(1, 15)) = 1
        [Header(Blending)]
        [Enum(UnityEngine.Rendering.BlendMode)] _SrcBlend ("Source", Float) = 1
        [Enum(UnityEngine.Rendering.BlendMode)] _DstBlend ("Destination", Float) = 0
        [ToggleUI] _ZWrite ("Depth Write", Float) = 1
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
    }

    SubShader
    {
        Tags
        {
            "RenderType" = "Opaque"
            "RenderPipeline" = "UniversalPipeline"
            "Queue" = "AlphaTest+20"
            "IgnoreProjector" = "True"
        }

        Pass
        {
            Name "DeepBoxObject"
            Tags { "LightMode" = "UniversalForward" }
            Cull [_Cull]
            ZWrite [_ZWrite]
            ZTest LEqual
            Blend [_SrcBlend] [_DstBlend]

            Stencil
            {
                Ref [_StencilRef]
                ReadMask 15
                WriteMask 0
                Comp Equal
            }

            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex DeepBoxObjectVertex
            #pragma fragment DeepBoxObjectFragment
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include_with_pragmas "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Fog.hlsl"
            #include "DeepBox.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float4 _BaseMap_ST;
                half4 _BaseColor;
                float4 _PanelPosition;
                float4 _PanelForward;
                float _BoxDepth;
                float _Lift;
                half _TopLight;
            CBUFFER_END

            TEXTURE2D(_BaseMap);
            SAMPLER(sampler_BaseMap);

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float2 texcoord : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 liftedWS : TEXCOORD1;
                half shade : TEXCOORD2;
                half fogFactor : TEXCOORD3;
                UNITY_VERTEX_OUTPUT_STEREO
            };

            Varyings DeepBoxObjectVertex(Attributes input)
            {
                Varyings output = (Varyings)0;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(output);

                DeepBoxPanel panel;
                panel.position = _PanelPosition.xyz;
                panel.inward = _PanelForward.xyz;
                panel.boxDepth = _BoxDepth;
                panel.lift = _Lift;
                DeepBoxVertex lifted = DeepBoxLift(TransformObjectToWorld(input.positionOS.xyz), panel);

                output.positionCS = lifted.positionCS;
                output.liftedWS = lifted.liftedWS;
                output.uv = TRANSFORM_TEX(input.texcoord, _BaseMap);
                half fromAbove = 0.5 * TransformObjectToWorldNormal(input.normalOS).y + 0.5;
                output.shade = lerp(half(1), fromAbove, _TopLight);
                output.fogFactor = ComputeFogFactor(TransformWorldToHClip(lifted.liftedWS).z);
                return output;
            }

            half4 DeepBoxObjectFragment(Varyings input) : SV_Target
            {
                UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(input);
                half4 colour = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, input.uv) * _BaseColor;
                colour.rgb *= input.shade;
                colour.rgb = MixFog(colour.rgb, InitializeInputDataFog(float4(input.liftedWS, 1.0), input.fogFactor));
                return colour;
            }
            ENDHLSL
        }
    }

    FallBack "Hidden/Universal Render Pipeline/FallbackError"
}
