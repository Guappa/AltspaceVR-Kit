using UnityEngine;

public class AreaScenerySpy : MonoBehaviour
{
    void OnEnable() => Debug.Log($"[AREA] frame {Time.frameCount} {name} on");
    void OnDisable() => Debug.Log($"[AREA] frame {Time.frameCount} {name} off");
}
