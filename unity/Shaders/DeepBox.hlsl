#ifndef ALTSPACEVR_KIT_DEEP_BOX_INCLUDED
#define ALTSPACEVR_KIT_DEEP_BOX_INCLUDED

struct DeepBoxPanel
{
    float3 position;
    float3 inward;
    float boxDepth;
    float lift;
};

struct DeepBoxVertex
{
    float4 positionCS;
    float3 liftedWS;
};

// Moves a point's depth, never its place on screen, to just in front of the panel, so the thin body and the wall behind
// it don't hide what the box holds. The mapping is projective, so flat faces stay flat and keep their order in depth.
DeepBoxVertex DeepBoxLift(float3 positionWS, DeepBoxPanel panel)
{
    const float FarShareOfLift = 0.2;
    float3 eye = GetCameraPositionWS();
    float3 inward = normalize(panel.inward);
    float eyeDistance = max(dot(panel.position - eye, inward), 0.001);
    float behindPanel = dot(positionWS - panel.position, inward);
    // a face closer to the panel than the lift would otherwise have the box drawn behind the eye
    float lift = min(panel.lift, 0.5 * eyeDistance);

    float stretchAtPanel = eyeDistance / (eyeDistance - lift);
    float stretchAtBack = (eyeDistance + panel.boxDepth) / (eyeDistance - FarShareOfLift * lift);
    float stretch = lerp(stretchAtPanel, stretchAtBack, behindPanel / panel.boxDepth);

    DeepBoxVertex output;
    output.positionCS = TransformWorldToHClip(positionWS);
    output.positionCS.z += mul(UNITY_MATRIX_VP, float4(eye, 1.0)).z * (stretch - 1.0);
    output.liftedWS = eye + (positionWS - eye) / stretch;
    return output;
}

#endif
