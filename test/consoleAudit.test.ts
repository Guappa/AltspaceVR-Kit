import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  auditConsole,
  auditConsoleFile,
  consoleStatus,
  editorLogPath,
  readConsoleTail,
  warningId,
} from "../checks/console-audit.ts";

describe("console audit shared classifications", () => {
  const platformMessages = [
    "Warning: texture asset_browser_world is not ready",
    "Serialized reference type mismatch: field '_grappleLines' expects 'LineRenderer' but the stored reference is a 'Transform'.",
    "Serialization depth limit 10 exceeded at 'UnityEngine.Events.ArgumentCache.m_ObjectArgument'.",
    "Serialization depth limit 10 exceeded.\nSerialization hierarchy:\n11: UnityEngine.Events.ArgumentCache",
    "Burst error BC1028: Ora.Audio.AudioMixJob uses a managed type",
    "Burst error BC1028: managed type is not supported\nOra.Audio.AudioMixJob:Execute ()",
    "Ora speaker warning: using managed audio processing",
    "BSStarterUpper not found, adding one.",
    "[Banter] Warning: internal service unavailable",
  ];
  for (const message of platformMessages) {
    it(`classifies SDK/app noise without hiding Assets code: ${message}`, () => {
      const log = `${message}\nUnityEngine.Debug:LogWarning (object)\n`;
      const platform = auditConsole(log);
      assert.equal(platform.length, 1);
      assert.equal(platform[0]?.category, "knownNoise");
      assert.ok(platform[0]?.reason);
      assert.equal(auditConsole(`${log}World:Start () (at Assets/Game.cs:12)\n`)[0]?.category, "ours");
    });
  }

  it("leaves similar non-platform diagnostics unknown", () => {
    for (const message of [
      "Warning: texture asset_browser_world_copy is not ready",
      "Serialized reference type mismatch: field '_otherLines' expects 'LineRenderer' but the stored reference is a 'Transform'.",
      "Serialization depth limit 10 exceeded at 'GameCache.m_ObjectArgument'.",
      "Burst error BC1028: Game.Audio.AudioMixJob uses a managed type",
      "Ora speaker warning: disconnected",
      "BSStarterUpper failed to load the page.",
      "Warning: an object named [Banter] failed",
    ])
      assert.equal(auditConsole(`${message}\nUnityEngine.Debug:LogWarning (object)\n`)[0]?.category, "unknown", message);
  });

  it("keeps multiline warning context, ignores normal logs and does not audit its own report", () => {
    const groups = auditConsole(
      "Missing widget\nDetails for item 12\nUnityEngine.Debug:LogWarning (object)\nWorld:Start () (at Assets/Game.cs:12)\n\nNo errors here\nUnityEngine.Debug:Log (object)\n\nConsole audit since last domain reload\n- ours error: old\nUnityEngine.Debug:Log (object)\n\nError: new failure\n",
    );
    assert.equal(groups.length, 2);
    assert.match(groups[0]?.message ?? "", /Missing widget\nDetails/);
    assert.equal(groups[0]?.category, "ours");
    assert.equal(groups[1]?.category, "unknown");
    assert.equal(
      auditConsole("InvalidOperationException: This cannot be used during play mode\nBS.WorldLinkStamp:Refresh ()\n")[0]
        ?.category,
      "knownNoise",
    );
  });
  it("discards earlier domains, counts repeated messages and attributes warning stacks", () => {
    const groups = auditConsole(
      "Warning: old error\nBegin MonoManager ReloadAssembly\nMissing item 12\nUnityEngine.Debug:LogWarning (object)\nWorld:Start () (at Assets/Game.cs:12)\n\nMissing item 44\nUnityEngine.Debug:LogWarning (object)\nWorld:Start () (at Assets/Other.cs:44)\n",
    );
    assert.equal(groups.length, 1);
    assert.equal(groups[0]?.category, "ours");
    assert.equal(groups[0]?.count, 2);
    assert.equal(groups[0]?.severity, "warning");
  });

  it("reads a long block of lines without stacks once", () => {
    const log = "asset imported\n".repeat(20_000);
    const started = performance.now();
    assert.deepEqual(auditConsole(log), []);
    assert.ok(performance.now() - started < 5_000, "the time grows with the log, not with its square");
  });

  it("keeps ours out of platform noise, and unknown warnings visible", () => {
    const groups = auditConsole(
      "Warning: harmless platform notice\nWarning: harmless platform notice Assets/World.cs\nError: unexplained native failure\n",
      [],
      [],
      [{ pattern: "harmless platform notice", reason: "Verified editor-only notice", docs: "https://example.test/docs" }],
    );
    assert.deepEqual(
      groups.map((group) => group.category),
      ["knownNoise", "ours", "unknown"],
    );
  });

  it("accepts groups only with a reason, from either world file", () => {
    const message = "Warning: Assets/Game.cs item 42";
    const accepted = [
      { rule: "console-warning", scene: "", id: warningId(message), reason: "Fixture deliberately exercises this" },
    ];
    assert.equal(auditConsole(message, [], accepted)[0]?.category, "accepted");
    assert.equal(auditConsole(message, [{ pattern: "item", reason: "Expected preview" }])[0]?.category, "accepted");
    assert.equal(auditConsole(message, [{ pattern: "item", reason: "" }])[0]?.category, "ours");
    assert.equal(warningId("Warning: C:/World/Assets/Other.cs item 7"), warningId(message));
  });

  it("uses documented OS locations and reports a missing log without throwing", () => {
    assert.equal(editorLogPath("linux", "/home/test"), path.join("/home/test", ".config/unity3d/Editor.log"));
    assert.equal(editorLogPath("darwin", "/home/test"), path.join("/home/test", "Library/Logs/Unity/Editor.log"));
    assert.equal(editorLogPath("win32", "C:/Users/test", "C:/Local"), path.join("C:/Local", "Unity/Editor/Editor.log"));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "console-audit-"));
    try {
      assert.match(consoleStatus(root, path.join(root, "missing.log")), /Editor.log missing/);
      const log = path.join(root, "Editor.log");
      fs.writeFileSync(log, "Warning: Assets/Thing.cs missing item\n");
      assert.equal(readConsoleTail(log, 8).partial, true);
      fs.writeFileSync(log, "irrelevant prefix\nBegin MonoManager ReloadAssembly\nWarning: Assets/Thing.cs missing item\n");
      assert.equal(readConsoleTail(log, 78).partial, false);
      assert.match(consoleStatus(root, log), /1 new warning\/error groups, ours 1/);
      fs.mkdirSync(path.join(root, "ProjectSettings"));
      fs.writeFileSync(
        path.join(root, "ProjectSettings/AltspaceVRKitKnownWarnings.json"),
        JSON.stringify({ patterns: [{ pattern: "missing item", reason: "Preview fixture" }] }),
      );
      assert.match(consoleStatus(root, log), /0 new warning\/error groups, ours 0, known noise 0, accepted 1/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("app log audit", () => {
  const samples = [
    ["[BSShaderResolver] Shader 'World/Board' was not found. Falling back to 'Unlit/Diffuse'.", "warning"],
    ["Falling back to 'Unlit/Diffuse'", "warning"],
    ["[Ora JS] Error: board initialization stopped", "error"],
    ["[Ora JS] Uncaught TypeError: Cannot read properties of undefined", "error"],
    ["Unhandled promise rejection: missing board", "error"],
    ["Page script error: board initialization stopped", "error"],
    ["TypeError: Failed to fetch", "error"],
    ["[Banter] Fetch failed: https://example.test/board.json", "error"],
    ["Failed to load resource: net::ERR_NAME_NOT_RESOLVED", "error"],
    ["Could not get texture: asset_browser_world", "error"],
  ];
  for (const [message, severity] of samples) {
    it(`reports our app diagnostic even from a normal log call: ${message}`, () => {
      for (const suffix of ["", "\nUnityEngine.Debug:Log (object)\n"]) {
        const groups = auditConsole(`${message}${suffix}`, [], [], undefined, "app");
        assert.equal(groups.length, 1);
        assert.equal(groups[0]?.category, "ours");
        assert.equal(groups[0]?.severity, severity);
      }
    });
  }

  it("keeps missing resources visible, skips ordinary page logs and keeps the full run across reloads", () => {
    const groups = auditConsole(
      "[Ora JS] page ready\nUnityEngine.Debug:Log (object)\n\nAsset 'panel' was not found\nBegin MonoManager ReloadAssembly\nFalling back to 'Unlit/Diffuse'\nFalling back to 'Unlit/Diffuse'\n",
      [],
      [],
      undefined,
      "app",
    );
    assert.equal(groups.length, 2);
    assert.equal(groups[0]?.category, "unknown");
    assert.equal(groups[1]?.category, "ours");
    assert.equal(groups[1]?.count, 2);
    assert.deepEqual(auditConsole("Falling back to 'Unlit/Diffuse'"), []);
  });

  it("retains shared noise and acceptance rules and never calls a truncated app log complete", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "app-audit-"));
    try {
      const file = path.join(root, "Player.log");
      fs.writeFileSync(file, "older lines\nBegin MonoManager ReloadAssembly\nFalling back to 'Unlit/Diffuse'\n");
      assert.equal(readConsoleTail(file, 64, "app").partial, true);
      assert.equal(auditConsoleFile(root, file, "app").partial, false);
      assert.equal(auditConsoleFile(root, file, "app").groups[0]?.category, "ours");
      fs.mkdirSync(path.join(root, "ProjectSettings"));
      fs.writeFileSync(
        path.join(root, "ProjectSettings/AltspaceVRKitKnownWarnings.json"),
        JSON.stringify({
          patterns: [{ pattern: "Falling back", reason: "Deliberate fixture fallback" }],
        }),
      );
      assert.equal(auditConsoleFile(root, file, "app").groups[0]?.category, "accepted");
      assert.equal(
        auditConsole("Warning: texture asset_browser_world is not ready", [], [], undefined, "app")[0]?.category,
        "knownNoise",
      );
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
