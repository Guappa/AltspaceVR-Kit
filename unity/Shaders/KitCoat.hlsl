#ifndef ALTSPACEVR_KIT_COAT_INCLUDED
#define ALTSPACEVR_KIT_COAT_INCLUDED

// Set by the environment graph from a preset's shaderFloats and shaderColours; one no preset names stays zero, so zero
// means no coat, and a colour's alpha is how much of it applies.
float _KitSnowAmount;
float _KitSnowSoftness;
float _KitSnowNoise;
float4 _KitSnowColour;
float _KitWetness;
float4 _KitTint;
float _KitGlow;
float4 _KitBakedTint;

// a zero-width edge would divide by zero in smoothstep
#define KIT_COAT_MIN_SOFTNESS 0.01
#define KIT_WET_DARKENING 0.55
#define KIT_WET_SMOOTHNESS 0.9
#define KIT_SNOW_SMOOTHNESS 0.25

// noise01 is 0.5 without a noise texture; weather is the material's own reach, 0 under a roof
float KitSnowCover(float3 normalWS, float noise01, float weather)
{
    float amount = saturate(_KitSnowAmount) * saturate(weather);
    float softness = max(_KitSnowSoftness, KIT_COAT_MIN_SOFTNESS);
    float edge = 1.0 - amount * (1.0 + softness);
    float facing = normalWS.y + (noise01 - 0.5) * _KitSnowNoise * amount;
    return smoothstep(edge, edge + softness, facing);
}

void KitApplyCoat(float3 normalWS, float noise01, float weather, inout float3 albedo, inout float smoothness,
    inout float metallic, inout float3 emission)
{
    float snow = KitSnowCover(normalWS, noise01, weather);
    float wet = saturate(_KitWetness) * saturate(weather) * (1.0 - snow);
    albedo *= lerp(1.0, KIT_WET_DARKENING, wet);
    smoothness = lerp(smoothness, max(smoothness, KIT_WET_SMOOTHNESS), wet);

    float3 snowColour = lerp(float3(1.0, 1.0, 1.0), _KitSnowColour.rgb, _KitSnowColour.a);
    albedo = lerp(albedo, snowColour, snow);
    smoothness = lerp(smoothness, KIT_SNOW_SMOOTHNESS, snow);
    metallic *= 1.0 - snow;

    albedo = lerp(albedo, albedo * _KitTint.rgb, _KitTint.a);
    emission *= (1.0 + max(_KitGlow, 0.0)) * (1.0 - snow);
}

// lightmaps and probes alike, so a world baked for day reads as night
float3 KitTintBakedLight(float3 bakedGI)
{
    return lerp(bakedGI, bakedGI * _KitBakedTint.rgb, _KitBakedTint.a);
}

// Shader Graph's Custom Function node, in File mode, calls these by the names KitCoat and KitBakedTint
void KitCoat_float(float3 NormalWS, float Noise, float Weather, float3 Albedo, float Smoothness, float Metallic,
    float3 Emission, out float3 AlbedoOut, out float SmoothnessOut, out float MetallicOut, out float3 EmissionOut)
{
    AlbedoOut = Albedo;
    SmoothnessOut = Smoothness;
    MetallicOut = Metallic;
    EmissionOut = Emission;
    KitApplyCoat(normalize(NormalWS), Noise, Weather, AlbedoOut, SmoothnessOut, MetallicOut, EmissionOut);
}

void KitCoat_half(half3 NormalWS, half Noise, half Weather, half3 Albedo, half Smoothness, half Metallic,
    half3 Emission, out half3 AlbedoOut, out half SmoothnessOut, out half MetallicOut, out half3 EmissionOut)
{
    float3 albedo = Albedo;
    float smoothness = Smoothness;
    float metallic = Metallic;
    float3 emission = Emission;
    KitApplyCoat(normalize((float3)NormalWS), Noise, Weather, albedo, smoothness, metallic, emission);
    AlbedoOut = (half3)albedo;
    SmoothnessOut = (half)smoothness;
    MetallicOut = (half)metallic;
    EmissionOut = (half3)emission;
}

void KitBakedTint_float(float3 BakedGI, out float3 Out)
{
    Out = KitTintBakedLight(BakedGI);
}

void KitBakedTint_half(half3 BakedGI, out half3 Out)
{
    Out = (half3)KitTintBakedLight(BakedGI);
}

#endif
