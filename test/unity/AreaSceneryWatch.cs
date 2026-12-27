#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;
using UnityEngine.Profiling;
using Debug = UnityEngine.Debug;

[DefaultExecutionOrder(-30000)]
public class AreaSceneryWatch : MonoBehaviour
{
    readonly Stopwatch clock = Stopwatch.StartNew();
    readonly List<double> frames = new();
    double last, lastRender;
    int step = -1;
    Transform marker, head;
    Camera eye;
    Vector3 lastHead;
    double worst;
    float lowest = 99;

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Begin()
    {
        if (!Application.isBatchMode || !GameObject.Find("HallScenery")) return;
        foreach (var root in new[] { "HallScenery", "YardScenery" }) GameObject.Find(root).AddComponent<AreaScenerySpy>();
        new GameObject("Watch").AddComponent<AreaSceneryWatch>();
    }

    // the page's view waits for the end of a frame, which a batch editor never reaches
    void OpenView()
    {
        foreach (var view in FindObjectsByType<MonoBehaviour>(FindObjectsSortMode.None).Where(each => each.GetType().Name == "OraView"))
            view.GetType().GetField("initialised", BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)?.SetValue(view, true);
    }

    void Start()
    {
        Invoke(nameof(OpenView), 4);
        QualitySettings.vSyncCount = 0;
        Application.targetFrameRate = -1;
        AudioListener.volume = 0;
        marker = GameObject.Find("Marker").transform;
        eye = new GameObject("Eye").AddComponent<Camera>();
        eye.targetTexture = new RenderTexture(1920, 1080, 24);
        eye.farClipPlane = 1500;
        eye.enabled = false;
        EditorApplication.update += Tick;
    }
    void OnDestroy() => EditorApplication.update -= Tick;
    static void Tick() => EditorApplication.QueuePlayerLoopUpdate();

    void Update()
    {
        var now = clock.Elapsed.TotalMilliseconds;
        var took = now - last;
        last = now;
        frames.Add(took);
        worst = Math.Max(worst, took);
        if (!head) head = GameObject.FindWithTag("BSLocalCharacterHead")?.transform;
        if (head)
        {
            lowest = Mathf.Min(lowest, head.position.y);
            if (Vector3.Distance(head.position, lastHead) > 50) { Debug.Log($"[AREA] frame {Time.frameCount} player at {head.position} worst frame since last move {worst:0.0} ms, lowest head {lowest:0.00}"); worst = 0; lowest = 99; }
            lastHead = head.position;
            eye.transform.position = head.position;
        }
        eye.Render();
        var at = Mathf.RoundToInt(marker.localPosition.x);
        if (clock.Elapsed.TotalSeconds > 150) EditorApplication.Exit(2);
        if (at == step) return;
        Report();
        step = at;
        frames.Clear();
        if (step == 9) { Debug.Log("[AREA] DONE"); EditorApplication.Exit(0); }
    }

    void Report()
    {
        var settled = frames.Skip(frames.Count / 4).OrderBy(each => each).ToArray();
        if (settled.Length < 10) return;
        Debug.Log($"[AREA] step {step} frames {settled.Length} median {settled[settled.Length / 2]:0.00} ms mean {settled.Average():0.00} memory {Profiler.GetTotalAllocatedMemoryLong() >> 20} MB graphics {Profiler.GetAllocatedMemoryForGraphicsDriver() >> 20} MB managed {Profiler.GetMonoUsedSizeLong() >> 20} MB");
    }
}
#endif
